import path from 'node:path';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { actionDelivery, checkpointDelivery, observationBatch, playerEvent, playReading } from '../contracts/observation.ts';
import { replaceSnapshot, runtimeDir } from './local.mjs';
import { ObservationProtocolError } from './observation-pages.mjs';

export const branchKey = t => t.worldId + '/' + t.branchId;
const branches = new Map();
const archives = new Map();
const directoryFor = target => path.join(runtimeDir, 'observations', target.worldId, target.branchId);

class EventArchive {
  events=new Map();
  byTarget=new Map();
  add(event) {
    if(this.events.has(event.eventId)) return;
    this.events.set(event.eventId,event);
    const targets=new Set(event.targetIds);
    if(event.payload.questId) targets.add(event.payload.questId);
    if(event.kind==='package_activated') targets.add(event.payload.contentHash);
    for(const id of targets) {
      const list=this.byTarget.get(id) ?? [];
      list.push(event);
      this.byTarget.set(id,list);
    }
  }
  *matching(targets,after,through) {
    for(const id of targets) for(const event of this.byTarget.get(id) ?? []) {
      if(event.eventSeq>after && event.eventSeq<=through) yield event;
    }
  }
}

async function readArchive(target, files) {
  const directory = directoryFor(target), archive = new EventArchive();
  if (!files) {
    try { files = await readdir(directory); }
    catch (error) { if (error.code === 'ENOENT') return archive; throw error; }
  }
  for (const file of files.filter(f => f.startsWith('batch-') && f.endsWith('.json'))) {
    const batch = JSON.parse(await readFile(path.join(directory,file),'utf8'));
    for (const event of batch.events) if (branchKey(event)===branchKey(target) && event.eventId===target.branchId+':'+event.eventSeq) archive.add(event);
  }
  return archive;
}
function archiveFor(target, files) {
  const key = branchKey(target);
  if (!archives.has(key)) {
    const pending = readArchive(target,files);
    archives.set(key,pending);
    void pending.catch(()=>archives.delete(key));
  }
  return archives.get(key);
}
async function atomicJSON(file, value) {
  const tmp = file + '.tmp';
  await writeFile(tmp, JSON.stringify(value), { flush: true });
  await replaceSnapshot(tmp, file);
}

class Observations {
  events = new Map();
  sequences = new Map();
  readings = new Map();
  playing = false;
  departures = new Map();
  presenceAt = 0;
  confirmedAt = 0;
  lastIntentAt = 0;
  confirmations = new Set();
  leave(clientId) {
    this.departures.set(clientId,Date.now());
    if(this.clientId===clientId) {
      this.playing=false;
      this.requestedDestination=undefined;
      this.requestedUpcomingPlan=undefined;
    }
  }
  fresh() {
    const age=Number(process.env.RIVERSIDE_OBSERVATION_MAX_AGE_MS ?? 20000);
    return !this.conflict && this.confirmedAt>0 && Date.now()-this.confirmedAt <= (Number.isFinite(age) && age>0 ? age : 20000);
  }
  async waitForCurrent(signal,onSync) {
    await this.tail;
    signal.throwIfAborted();
    if (this.fresh()) return;
    // Register the waiter in the same turn: a heartbeat may arrive while the
    // caller persists its paused production clock.
    onSync?.();
    const pending = Promise.withResolvers();
    const abort = () => pending.reject(signal.reason);
    this.confirmations.add(pending.resolve);
    signal.addEventListener('abort',abort,{once:true});
    try { await pending.promise; } finally {
      this.confirmations.delete(pending.resolve);
      signal.removeEventListener('abort',abort);
    }
  }
  constructor(target) {
    this.target = target;
    this.directory = directoryFor(target);
    this.ready = this.load();
    this.tail = this.ready;
  }
  remember(event) {
    this.archive.add(event);
    this.sequences.set(event.eventSeq, event.eventId);
    if(['upcoming_plan_selected','upcoming_plan_derived','upcoming_plan_cancelled','trip_ended'].includes(event.kind))
      this.latestPlanDecisionSeq=Math.max(this.latestPlanDecisionSeq ?? 0,event.eventSeq);
  }
  async setAncestry(ancestry, persist) {
    if (!ancestry) return;
    if (this.ancestry) {
      if (!isDeepStrictEqual(this.ancestry,ancestry)) throw new ObservationProtocolError('同一分支不能更改存档来源。');
      return;
    }
    const floor=ancestry.at(-1)?.throughEventSeq ?? 0;
    if([...this.sequences.keys()].some(sequence=>sequence<=floor))
      throw new ObservationProtocolError('行动编号与存档来源相冲突。');
    const parents = new Map();
    let after=0;
    for (const {branchId,throughEventSeq} of ancestry) {
      const archive=await archiveFor({worldId:this.target.worldId,branchId});
      parents.set(branchId,{archive,after,throughEventSeq});
      after=throughEventSeq;
    }
    if (persist) await atomicJSON(path.join(this.directory,'ancestry.json'),ancestry);
    this.parents = parents;
    this.ancestry = ancestry;
  }
  inheritedEvent(id) {
    const branchId = id.slice(0,id.lastIndexOf(':'));
    const parent=this.parents?.get(branchId),event=parent?.archive.events.get(id);
    if(event && event.eventSeq>parent.after && event.eventSeq<=parent.throughEventSeq) return event;
  }
  visibleEvent(id) {
    const event=this.events.get(id);
    if(event && event.eventSeq<=(this.latest?.snapshotEventSeq ?? 0)) return event;
  }
  *visibleEvents() {
    const through=this.latest?.snapshotEventSeq ?? 0;
    for(const event of this.events.values()) if(event.eventSeq<=through) yield event;
  }
  *eventsForTargets(targets) {
    for(const parent of this.parents?.values() ?? [])
      yield* parent.archive.matching(targets,parent.after,parent.throughEventSeq);
    yield* this.archive.matching(targets,this.ancestry?.at(-1)?.throughEventSeq ?? 0,this.latest.snapshotEventSeq);
  }
  async load() {
    await mkdir(this.directory, {recursive: true});
    const files = await readdir(this.directory);
    this.archive=await archiveFor(this.target,files);
    this.events=this.archive.events;
    for (const event of this.events.values()) this.remember(event);
    if (files.includes('ancestry.json'))
      await this.setAncestry(JSON.parse(await readFile(path.join(this.directory,'ancestry.json'),'utf8')),false);
    for (const f of files.filter(f => f.startsWith('clock-') && f.endsWith('.json'))) {
      const reading = playReading.parse(JSON.parse(await readFile(path.join(this.directory,f),'utf8')));
      this.readings.set(reading.pageId,reading);
    }
    if (files.includes('latest.json')) this.latest = JSON.parse(await readFile(path.join(this.directory, 'latest.json'), 'utf8'));
    if (files.includes('revision-conflict.json')) {
      const conflict = JSON.parse(await readFile(path.join(this.directory, 'revision-conflict.json'), 'utf8'));
      this.conflict = !this.latest || conflict.snapshotStateRevision >= this.latest.snapshotStateRevision;
    }
  }
  enqueue(write) {
    const work = this.tail.then(write);
    this.tail = work.catch(() => this.ready);
    return work;
  }
  async storeReadings(readings) {
    const ack=[];
    for (const reading of readings) {
      const saved=this.readings.get(reading.pageId);
      if (saved && saved.startedAt!==reading.startedAt) continue;
      if (!saved || reading.sequence>saved.sequence) {
        if (saved && (saved.closed || reading.fieldMs<saved.fieldMs || reading.dialogueMs<saved.dialogueMs || reading.menuMs<saved.menuMs)) continue;
        await atomicJSON(path.join(this.directory,'clock-'+reading.pageId+'.json'),reading);
        this.readings.set(reading.pageId,reading);
      } else if (reading.sequence===saved.sequence && !isDeepStrictEqual(saved,reading)) continue;
      ack.push({pageId:reading.pageId,sequence:this.readings.get(reading.pageId).sequence});
    }
    return ack;
  }
  async storeEvents(batch, after, through, observedAt) {
    const added = new Map(), sequences = new Map(), duplicateEventIds = [], rejected = [];
    for (const raw of batch) {
      const p = playerEvent.safeParse(raw);
      if (!p.success || branchKey(p.data) !== branchKey(this.target) || p.data.eventSeq > through ||
          p.data.eventSeq <= after || p.data.eventId !== this.target.branchId+':'+p.data.eventSeq) {
        rejected.push({eventId: String(raw?.eventId ?? '').slice(0,200), reason:'事件字段、序号或分支与观察不符。'});
        continue;
      }
      const e = p.data, old = added.get(e.eventId) ?? this.events.get(e.eventId);
      if (old) {
        if (isDeepStrictEqual(old, e)) duplicateEventIds.push(e.eventId);
        else rejected.push({eventId:e.eventId, reason:'同一事件编号收到不同内容。'});
      } else if (this.sequences.has(e.eventSeq) || sequences.has(e.eventSeq)) {
        rejected.push({eventId:e.eventId, reason:'同一分支的事件序号冲突。'});
      } else { added.set(e.eventId, e); sequences.set(e.eventSeq, e.eventId); }
    }
    if (added.size) {
      const events = [...added.values()];
      await atomicJSON(path.join(this.directory, 'batch-' + randomUUID() + '.json'), {receivedAt:Date.now(), observedAt, events});
      for (const e of events) this.remember(e);
      if(events.some(e=>e.origin==='player' && (e.kind==='intent_expressed' || e.kind==='water_allocated')))
        this.lastIntentAt=Date.now();
    }
    return {acceptedEventIds:[...added.keys()],duplicateEventIds,rejected};
  }
  async save(batch, buildId) {
    await this.setAncestry(batch.ancestry,true);
    const checkpoint=this.ancestry?.at(-1)?.throughEventSeq ?? 0;
    const ack=await this.storeEvents(batch.events,checkpoint,batch.snapshotEventSeq,batch.observedAt);
    const {snapshotStateRevision, snapshotEventSeq, worldSummary, observedAt} = batch;
    const latest = this.latest;
    if (!latest || (snapshotStateRevision > latest.snapshotStateRevision && snapshotEventSeq >= latest.snapshotEventSeq)) {
      const next = {snapshotStateRevision, snapshotEventSeq, worldSummary, observedAt, buildId,installedPlay:batch.installedPlay ?? latest?.installedPlay};
      await atomicJSON(path.join(this.directory, 'latest.json'), next);
      this.latest = next;
      this.conflict = false;
    } else if (snapshotStateRevision >= latest.snapshotStateRevision &&
      (snapshotEventSeq !== latest.snapshotEventSeq || !isDeepStrictEqual(worldSummary, latest.worldSummary) ||
        latest.installedPlay && batch.installedPlay && !isDeepStrictEqual(latest.installedPlay,batch.installedPlay))) {
      await atomicJSON(path.join(this.directory, 'revision-conflict.json'), {at:Date.now(), snapshotStateRevision, snapshotEventSeq, worldSummary});
      this.conflict = true;
    } else if (snapshotStateRevision===latest.snapshotStateRevision && !this.conflict &&
      (latest.buildId!==buildId || !latest.installedPlay && batch.installedPlay)) {
      const next={...latest,buildId,installedPlay:latest.installedPlay ?? batch.installedPlay};
      await atomicJSON(path.join(this.directory,'latest.json'),next);
      this.latest=next;
    }
    const current=!this.conflict && snapshotStateRevision===this.latest.snapshotStateRevision && snapshotEventSeq===this.latest.snapshotEventSeq;
    if (current && observedAt >= this.presenceAt && observedAt>(this.departures.get(batch.clientId) ?? 0)) {
      this.presenceAt = observedAt;
      this.playing = batch.playing;
      this.requestedDestination = batch.requestedDestination;
      this.requestedUpcomingPlan = batch.requestedUpcomingPlan;
      this.clientId = batch.clientId;
      if (batch.retryId) this.retryId = batch.retryId;
    }
    if (current && Math.abs(Date.now()-observedAt)<=20000) {
      this.confirmedAt=Math.max(this.confirmedAt,Math.min(Date.now(),observedAt));
      if(this.fresh()) for(const done of this.confirmations) done();
    }
    const clocks=batch.playReadings?.length ? {acknowledgedReadings:await this.storeReadings(batch.playReadings)} : {};
    return {...ack,...clocks,
      latestSnapshotEventSeq:this.latest.snapshotEventSeq, latestSnapshotStateRevision:this.latest.snapshotStateRevision,
      needsFullSync: Boolean(this.conflict)};
  }
}
function getBranch(target) {
  const k = branchKey(target);
  if (!branches.has(k)) {
    const b = new Observations(target);
    branches.set(k, b);
    void b.ready.catch(() => { if (branches.get(k) === b) branches.delete(k); });
  }
  return branches.get(k);
}
export function receiveObservations(raw, buildId) {
  const batch=observationBatch.parse(raw), branch=getBranch(batch.target);
  return branch.enqueue(()=>branch.save(batch,buildId));
}
export function receiveActions(raw) {
  const {target,events,afterEventSeq,throughEventSeq}=actionDelivery.parse(raw), branch=getBranch(target);
  return branch.enqueue(()=>{
    const floor=branch.ancestry?.at(-1)?.throughEventSeq ?? 0;
    if(branch.ancestry && floor!==afterEventSeq)
      throw new ObservationProtocolError('行动批次与存档来源不符。');
    return branch.storeEvents(events,afterEventSeq,throughEventSeq,Date.now());
  });
}
export async function receiveCheckpointEvents(raw) {
  const {target,restoredBranchId,events}=checkpointDelivery.parse(raw);
  const reader=getBranch({worldId:target.worldId,branchId:restoredBranchId});
  await reader.tail;
  const chain=reader.ancestry ?? [],index=chain.findIndex(p=>p.branchId===target.branchId);
  if(index<0) throw new ObservationProtocolError('这份存档没有继承该分支。');
  const source=getBranch(target);
  return source.enqueue(()=>{
    const after=Math.max(chain[index-1]?.throughEventSeq ?? 0,source.ancestry?.at(-1)?.throughEventSeq ?? 0);
    return source.storeEvents(events,after,chain[index].throughEventSeq,Date.now());
  });
}
export function receivePlayReadings(target,readings) {
  const branch=getBranch(target);
  return branch.enqueue(()=>branch.storeReadings(readings));
}
export function observedBranches() { return branches.values(); }
export function observationsFor(target) { return branches.get(branchKey(target)); }

import {z as transferSchema} from 'zod';
import {upcomingPlan,shortTrip} from '../contracts/chapter.ts';
const evidence=transferSchema.strictObject({
  worldId:transferSchema.uuid(),branches:transferSchema.array(transferSchema.strictObject({
    branchId:transferSchema.uuid(),throughEventSeq:transferSchema.int().nonnegative()
  })).min(1).max(1024),order:upcomingPlan.optional(),trip:shortTrip.optional(),
  fields:transferSchema.array(transferSchema.strictObject({eventId:transferSchema.string(),kind:transferSchema.string(),region:transferSchema.string(),
    result:transferSchema.string(),hash:transferSchema.string().regex(/^[0-9a-f]{64}$/)})).max(512)
});
export async function checkTransfer(packet){
  const {worldId,branches,order,trip,fields}=evidence.parse(packet),missing=[];
  const indexes=new Map();
  let after=0;
  for(const {branchId,throughEventSeq:through} of branches){
    if(indexes.has(branchId)||through<after)return {ok:false,missing:['ancestry']};
    indexes.set(branchId,{archive:await readArchive({worldId,branchId}),after,through});after=through;
  }
  const get=id=>{
    const row=indexes.get(id?.split(':')[0]),e=row?.archive.events.get(id);
    return e&&e.eventSeq>row.after&&e.eventSeq<=row.through?e:undefined;
  };
  if(trip?.state==='active'){
    const consent=get(trip.acceptedAt);
    if(!consent||!['upcoming_plan_selected','intent_expressed'].includes(consent.kind)||
       !isDeepStrictEqual(consent.payload.consent,trip.consent)||!get(trip.consent.triggerEventId)||
       !get(trip.consent.seenEventId)||trip.visits.some(v=>get(v.eventId)?.kind!=='region_entered'))missing.push('trip');
  }
  if(order&&['queued','binding'].includes(order.status)){
    const selected=get(order.selectedAtEventId);
    if(!selected||!['upcoming_plan_selected','upcoming_plan_derived'].includes(selected.kind)||
      ['planId','revision','parentChapterRoot','parentIntentEventId','words','source','profile'].some(k=>selected.payload[k]!==order[k])||
       !isDeepStrictEqual(order.derived,selected.payload.derived)||!get(order.parentIntentEventId)||
       order.status==='binding'&&(!get(order.parentResultEventId)||get(order.bindingEventId)?.payload.selectedAtEventId!==order.selectedAtEventId))
      missing.push('order');
  }
  for(const fact of fields){
    const action=get(fact.eventId);
    if(!action||action.kind!=='choice_committed'||action.payload.field?.kind!==fact.kind||
       action.payload.field?.hash!==fact.hash||action.payload.field?.result!==fact.result||!action.targetIds.includes(fact.region)){
      missing.push('field');continue;
    }
    const {archive,through}=indexes.get(action.branchId);
    if(!Array.from(archive.matching([fact.region],action.eventSeq,through)).some(e=>e.kind==='chapter_transition'&&e.payload.state==='completed'&&
      e.causeEventIds.includes(action.eventId)))missing.push('transition');
  }
  return {ok:missing.length===0,missing:[...new Set(missing)]};
}
