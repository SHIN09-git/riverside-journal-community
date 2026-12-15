import {scoped} from './install';
import { eventAck, observationAck, observationBodyLimit, snapshotPageAck, snapshotPageLimit, snapshotPageSize,
  type PlayerEventV2 } from '../contracts/observation';
import { supplyStatusFor } from '../contracts/story';
import {river} from '../../content/seed/water-day';
import type { World, WorldStore } from '../world/store';
import type { SaveCoordinator } from '../world/save';
import { authorWorld, authorExperiences, factsForCandidate } from '../world/episodes';
import {JourneyTrace} from './continuity';
import {PlayClock,type PlayScreen} from './play-clock';
import {currentChapter} from '../world/chapters';
import {availableActivities} from '../world/goals';
import type {UpcomingPlanStatus} from '../contracts/chapter';
import type {DeliveryTiming} from './packages';

export type Project = {
  id: string; number: number; stage: string; source: string; name?: string;
  chapterId?:string; journeyKind?:'opening'|'chapter'|'continuation';
  model?:string; intent?:string; attempt?:number; story?:{detail:string}; times?:Record<string,number>;
  requestId?:string; unitId?:string; productionStatus?:string; stopReason?:string; verifiedCompletionPercent?:number|null;
  entryState?:string; entryReason?:string|null; canPause?:boolean; canResume?:boolean; cancelState?:string;
  canReconcile?:boolean; canRetryStop?:boolean; canRecheck?:boolean; finalReview?:boolean; retryReading?:boolean; draftExhausted?:boolean;
  remoteRun?:{state:string;submissionState:string;providerSessionId?:string;providerTurnId?:string;checkedAt?:number|null;providerUsage?:unknown};
  budget?:{profile:string; remainingProductionMs:number; pureSyncMs?:number; reserveForReviewMs?:number; initialLimitMs:number; approvedProductionLimitMs:number; productionBudgetUsedMs:number; softExceeded:boolean};
  lastTransportEventAt?:number; lastAuthorActivityAt?:number; lastVerifiedArtifactAt?:number;
  hostActivity?:'configured'|'awaiting_claim'|'claimed'|'delivered'|'revoked'|'unknown';
  hostLastReportAt?:number|null; hostHandedOff?:boolean; providerStopped?:boolean|null;
  authorChanged?:boolean;nextAuthor?:string;
  lastMilestone?:{id:string;at:number;label:string}|null;
  checkpoint?:{draftRevision?:number;draftHash?:string;partial?:boolean;errors?:{code:string;pointer:string;message:string}[]};
  authorConfig?:Record<string,unknown>; runIdentity?:Record<string,unknown>; scope?:{profile:string;plannedUnits:number;goal:string};
  basis?: {kind: World['history'][number]['kind'] | 'walk' | 'talk'; text: string};
  possibility?: string; error?: string; hash?:string; triggerEventId?:string; causeEventIds?:string[]; topicEventIds?:string[]; deliveredCauseIds?:string[]; deliveryState?:string;
};
type Status = {enabled: boolean; instanceId?:string; mode?:string; budget?:{exhausted:boolean}; pendingSubjectEventId?:string; waitingForAuthorEventId?:string;
  upcomingPlan?:{planId:string;revision:number;status:UpcomingPlanStatus;jobId?:string;generation?:Project};
  timing?:{samples:number;lowMs?:number;highMs?:number;mockWriteMs?:number};
  continuationNotice?:{reason:'depth'|'attempts'|'capacity';eventId:string;text:string};
  total: number; latest: Project | null; activeGeneration?:Project | null; recent?:Project[]; stories?: Record<string, {id: string; stage: string}>};
type DeliveryTimingReceipt = Pick<DeliveryTiming,'hash'|'at'|'kind'> &
  Partial<Pick<DeliveryTiming,'clientTimingId'|'duration'>> & {eventId:string};
type Snapshot = {id:string;revision:number;sequence:number;data:string;next:number};
class SyncRejected extends Error {
  constructor(message:string,readonly eventId?:string) { super(message); }
}
function boundedBatch<T extends {events:PlayerEventV2[]}>(batch:T):{body:string;events:PlayerEventV2[]} {
  const events=[...batch.events];
  while (true) {
    const body=JSON.stringify({...batch,events});
    if(body.length<=observationBodyLimit) return {body,events};
    if(events.length<=1) throw new SyncRejected('单条行动或观察批次超出传输上限。',events[0]?.eventId);
    events.pop();
  }
}
class MissingSnapshot extends Error {}
async function postObservation(route:string,body:string) {
  const r=await fetch('/api/journey/'+route,{method:'POST',headers:{'Content-Type':'application/json'},
    body,signal:AbortSignal.timeout(8000)});
  if(r.ok) return r;
  if(r.status>=400 && r.status<500 && r.status!==408 && r.status!==429) {
    const message=await r.text();
    if(r.status===409 && route==='activity' && message==='snapshot-missing') throw new MissingSnapshot();
    throw new SyncRejected(route+' HTTP '+r.status+': '+message.slice(0,800));
  }
  throw Error(route+' HTTP '+r.status);
}
function confirmedIds(events:PlayerEventV2[],ack:ReturnType<typeof eventAck.parse>) {
  const ids=new Set([...ack.acceptedEventIds,...ack.duplicateEventIds]);
  return events.filter(e=>ids.has(e.eventId)).map(e=>e.eventId);
}

export class Director {
  status?: Status;
  syncProblem?: string;
  private connected = false;
  private retryId?: string;
  private requestedDestination?:string;
  private readonly clientId = crypto.randomUUID();
  private readonly timings = new Set<string>();
  private readonly readyReceipts=new Map<string,DeliveryTimingReceipt>();
  private readonly readyKey:string;
  private sendingReady=false;
  private polling=false;
  private controlledRevision=-1;
  private controlling?:Promise<void>;
  private readonly target;
  private readonly checkpoints:World['ancestry'];
  readonly clock:PlayClock;
  readonly trace:JourneyTrace;
  private timer?: number;
  private sending = false;
  private snapshot?:Snapshot;
  private refusedRevision?:number;
  private refusedEvent?:string;
  private refusedCheckpoint?:string;
  private forceSnapshot = true;
  private postedRevision = -1;
  private syncedConflict = -1;
  private postedPlaying?: boolean;
  private confirmedAt = -Infinity;
  private closed = false;
  constructor(private world: WorldStore, private saves: SaveCoordinator,
    private playing: () => boolean, private changed: () => void,private screen:()=>PlayScreen,private askedSubject:()=>string|undefined) {
    const { worldId, branchId } = world.state;
    this.target = { worldId, branchId };
    this.checkpoints=[...world.state.ancestry];
    this.clock=new PlayClock(this.target,this.clientId);
    this.trace=new JourneyTrace(world,this.clientId,()=>this.clock.sample());
    this.readyKey=scoped('riverside.ready.'+worldId+'.'+branchId);
    try {
      const pending=JSON.parse(localStorage.getItem(this.readyKey) ?? '[]');
      if(Array.isArray(pending)) for(const r of pending)
        if(r && /^[0-9a-f]{64}$/.test(r.hash) && Number.isSafeInteger(r.at) && typeof r.eventId==='string') {
          const kind=r.kind ?? 'ready';
          if (['received','ready','safeToActivate'].includes(kind)) this.readyReceipts.set(r.hash+':'+kind,{...r,kind});
        }
    } catch { /* Requests can still be retried during this visit. */ }
  }
  private registerAuthor() {
    if (this.world.state.directorPaused) return;
    void fetch('/api/journey/prepare', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: this.target, clientId: this.clientId })
    }).catch(() => {});
  }
  private leave = () => {
    this.requestedDestination=undefined;
    this.forceSnapshot=true;
    this.clock.show('away');
    this.clock.checkpoint(true);
    const data = JSON.stringify({target: this.target, clientId: this.clientId,playReadings:this.clock.readings()});
    navigator.sendBeacon('/api/journey/leave', new Blob([data], { type: 'application/json' }));
  };
  prepare() {
    if (!document.hidden) this.registerAuthor();
    const leaving=(event:PageTransitionEvent)=>{
      this.clock.checkpoint(true,!event.persisted);
      this.leave();
      if(!event.persisted) window.removeEventListener('pagehide',leaving);
    };
    window.addEventListener('pagehide',leaving);
  }
  start() {
    if(this.world.state.upcomingPlan?.status==='queued' && currentChapter(this.world.state)?.result)
      void this.world.perform(draft=>draft.restoreUpcomingBinding()).catch(error=>console.warn('未能保存新的出发记录',error));
    const restore = () => {
      if (document.hidden) { this.leave(); return; }
      this.clock.show(this.screen());
      this.registerAuthor();
      this.forceSnapshot = true;
      this.schedule();
      void this.poll();
    };
    this.world.onDeparture=(region,via)=>this.trace.demand(via,region);
    this.trace.availability();
    void this.trace.flush();
    const unsub = this.world.subscribe((s, change, events) => {
      this.trace.changed(s,change,events);
      if(s.directorPaused) this.requestedDestination=undefined;
      if(events?.some(e=>e.kind.startsWith('upcoming_plan_') || !s.directorPaused && e.kind==='intent_expressed')) {
        this.forceSnapshot=true;
        clearTimeout(this.timer);
        this.timer=undefined;
        void this.flush();
        return;
      }
      if (change !== 'move' && change !== 'enemy') this.schedule();
    });
    const interval = window.setInterval(() => {
      if (!document.hidden) { this.schedule(); void this.trace.flush(); void this.poll(); }
    }, 2000);
    window.addEventListener('online', restore);
    window.addEventListener('focus', restore);
    window.addEventListener('pageshow', restore);
    document.addEventListener('visibilitychange', restore);
    const close=(event:PageTransitionEvent)=>{
      if(event.persisted) return;
      this.closed = true;
      unsub(); clearInterval(interval); clearTimeout(this.timer);
      window.removeEventListener('online', restore);
      window.removeEventListener('focus', restore);
      window.removeEventListener('pageshow', restore);
      document.removeEventListener('visibilitychange', restore);
      window.removeEventListener('pagehide',close);
    };
    window.addEventListener('pagehide',close);
    this.schedule();
    void this.poll();
  }
  async poll() {
    if(this.polling || this.closed) return;
    this.polling=true;
    const subject=this.askedSubject();
    try {
      const params=new URLSearchParams(this.target);
      if(subject) params.set('subject',subject);
      const r = await fetch('/api/journey/director?' + params, {cache:'no-store', signal:AbortSignal.timeout(8000)});
      if (!r.ok) throw Error('未取得作者近况。');
      if(this.closed) return;
      const status:Status=await r.json();
      if(status.instanceId && status.instanceId!==this.status?.instanceId) {
        this.controlledRevision=-1;
        this.registerAuthor();
        this.forceSnapshot=true;
        this.schedule();
      }
      this.status=status;
      this.connected=true;
      void this.sendReady();
      this.changed();
    } catch {
      if(this.connected && !this.closed) {this.connected=false;this.changed();}
    } finally {
      this.polling=false;
      if(!this.closed && this.askedSubject() && this.askedSubject()!==subject) void this.poll();
    }
  }
  expectingNews(subjectEventId:string) {
    if(!this.connected || this.world.state.directorPaused) return false;
    if(this.status?.pendingSubjectEventId===subjectEventId) return true;
    return !!this.status?.recent?.some(job=>{
      if (job.id===this.world.state.generationControl?.jobId || job.deliveryState ||
        !['queued','running','validating','publishing','published'].includes(job.stage) ||
        this.world.state.activePackages.some(ref=>ref.contentHash===job.hash)) return false;
      const subjects=job.deliveredCauseIds ?? job.topicEventIds;
      return subjects ? subjects.includes(subjectEventId) : job.triggerEventId===subjectEventId || job.causeEventIds?.includes(subjectEventId);
    });
  }
  get failed() { return this.status?.latest?.cancelState!=='unknown' && ['failed', 'interrupted', 'timed_out'].includes(this.status?.latest?.stage ?? ''); }
  get isConnected() { return this.connected; }
  get activeGeneration() {
    const job=this.status?.activeGeneration;
    return job && job.id!==this.world.state.generationControl?.jobId &&
      !this.world.state.activePackages.some(pkg=>pkg.contentHash===job.hash) ? job : undefined;
  }
  get canChangeDestination() { return this.world.canChangeDestination; }
  get needsRetry() { return this.failed && !this.retryId && !this.status?.latest?.draftExhausted && !this.status?.budget?.exhausted; }
  canRetry(job:Pick<Project,'id'>|null|undefined) {
    return !!job && this.needsRetry && job.id===this.status?.latest?.id && job.id!==this.world.state.generationControl?.jobId;
  }
  async controlDraft(action:'pause'|'resume'|'query'|'retry-stop',job:Project,extensionMs?:number,useCurrentAuthor?:boolean) {
    const reconcile=action==='query'||action==='retry-stop';
    const response=await fetch('/api/journey/'+(reconcile?'reconcile':action),{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...this.target,jobId:job.id,...(reconcile?{stop:action==='retry-stop'}:{extensionMs,useCurrentAuthor})}),
      signal:AbortSignal.timeout(15000)});
    if(!response.ok) throw Error((await response.text()).slice(0,400));
    await this.poll();
  }
  async stopGeneration() {
    await this.world.perform(draft=>draft.stopGeneration(this.activeGeneration?.id));
    this.retryId=undefined;
    this.controlChanged();
  }
  async changeDestination(words:string) {
    const jobId=this.activeGeneration?.id;
    const result=await this.world.perform(draft=>draft.changeDestination(words,jobId));
    if(result.ok) this.destinationChanged();
    return result;
  }
  async answerInvitation(trigger:string,action:'now'|'follow'|'later'|'refused') {
    const before=currentChapter(this.world.state)?.intentEventId;
    const result=await this.world.perform(draft=>{
      // A fast click may beat the browser's first visible-intersection callback.
      if(!draft.state.invitations?.some(i=>i.triggerEventId===trigger)){
        const shown=draft.noteInvitation(trigger,'seen');
        if(!shown.ok)return shown;
      }
      return action==='now'||action==='follow'?draft.acceptInvitation(trigger,this.activeGeneration?.id,action==='follow'):draft.noteInvitation(trigger,action);
    });
    if(result.ok && before!==currentChapter(this.world.state)?.intentEventId)this.destinationChanged();
    return result;
  }
  async beginChapter(words:string,goalIndex?:number,originId?:string) {
    const result=await this.world.perform(draft=>draft.beginChapter(words,goalIndex,this.activeGeneration?.id,false,originId));
    if(result.ok) this.destinationChanged();
    return result;
  }
  async setChapterPaused(paused:boolean) {
    if(!paused) { await this.resume(); return; }
    await this.world.perform(draft=>draft.setDirectorPaused(true));
    this.forceSnapshot=true;
    this.schedule();
  }
  private destinationChanged() {
    this.retryId=undefined;
    const s=this.world.state;
    this.requestedDestination=currentChapter(s)?.intentEventId ?? s.intentEvents?.[river.elder];
    this.controlChanged();
    this.registerAuthor();
  }
  private controlChanged() {
    this.forceSnapshot=true;
    this.changed();
    this.schedule();
    void this.syncControl().then(()=>this.poll()).catch(()=>this.schedule());
  }
  private async syncControl() {
    while(this.controlling) await this.controlling;
    const control=this.world.state.generationControl;
    if(!control || control.revision<=this.controlledRevision) return;
    this.controlling=(async()=>{
      await postObservation('control',JSON.stringify({target:this.target,...control}));
      this.controlledRevision=control.revision;
    })();
    try { await this.controlling; }
    finally { this.controlling=undefined; }
  }
  async resume() {
    if (this.needsRetry) this.retryId = this.status!.latest!.id;
    await this.world.perform(draft => draft.setDirectorPaused(false));
    this.registerAuthor();
    this.forceSnapshot = true;
    this.schedule();
  }
  schedule() {
    if (this.closed || document.hidden || this.timer !== undefined || this.sending) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, 30);
  }
  private reportSync(message?:string) {
    if(this.syncProblem===message) return;
    this.syncProblem=message;
    this.changed();
  }
  private async sendPages(snapshot:Snapshot) {
    const pages=Math.ceil(snapshot.data.length/snapshotPageSize);
    if(pages>snapshotPageLimit) throw new SyncRejected('世界记录超出单次分页同步的容量。');
    // Finish this immutable version even if the player acts during upload.
    while(snapshot.next<pages && !this.closed && !document.hidden) {
      const index=snapshot.next;
      const response=await postObservation('snapshot-page',JSON.stringify({
        target:this.target,id:snapshot.id,index,pages,snapshotStateRevision:snapshot.revision,snapshotEventSeq:snapshot.sequence,
        data:snapshot.data.slice(index*snapshotPageSize,(index+1)*snapshotPageSize)
      }));
      const ack=snapshotPageAck.safeParse(await response.json());
      if(!ack.success || ack.data.next>pages || ack.data.next===index)
        throw new SyncRejected('观察页未收到有效回执。');
      snapshot.next=ack.data.next;
      if(snapshot.next<index) return false;
    }
    return snapshot.next===pages && !this.closed && !document.hidden;
  }
  private async flush() {
    if (this.sending || document.hidden || this.closed) return;
    this.sending = true;
    let again = false;
    const s=this.world.state;
    let phase:'snapshot'|'actions'|'checkpoint'='actions';
    let firstEventId:string|undefined;
    try {
      await this.syncControl();
      if(this.world.state.generationControl?.revision!==s.generationControl?.revision) {again=true;return;}
      const pending = await this.saves.pendingEvents(this.target,s.eventSeq);
      firstEventId=pending[0]?.eventId;
      if(pending.some(e=>e.eventId===this.refusedEvent)) return;
      if(pending.length) {
        const sent=await this.sendActions('actions',this.target,{target:this.target,events:pending,
          afterEventSeq:s.ancestry.at(-1)?.throughEventSeq ?? 0,throughEventSeq:s.eventSeq});
        if(sent<pending.length || pending.length===32) {again=true;return;}
      }
      if(this.world.state.stateRevision!==s.stateRevision) {again=true;return;}
      if(this.refusedRevision===s.stateRevision || this.closed || document.hidden) return;
      phase='snapshot';
      const playing = !document.hidden && this.playing() && !s.directorPaused;
      this.clock.show(this.screen());
      this.clock.checkpoint();
      const playReadings=this.clock.readings();
      if (!pending.length && !playReadings.length && !this.forceSnapshot && this.postedRevision === s.stateRevision && this.postedPlaying === playing &&
          performance.now()-this.confirmedAt<6000) return;
      if(!this.snapshot || this.snapshot.revision!==s.stateRevision || this.snapshot.sequence!==s.eventSeq) {
        const openingOrigin=s.whitebriar ? 'whitebriar' : 'town';
        const promise=s.whitebriar?.destination?.eventId ?? s.intentEvents?.[river.elder];
        const answered=new Set<string>();
        for (const p of s.activePackages) {
          const r = this.world.catalog.get(p.regionId);
          const origin=r.episodeOrigin ?? r.story?.origin;
          if (origin && (origin!==openingOrigin || !promise || r.causeEventIds?.includes(promise))) answered.add(origin);
        }
        const leads=this.world.storyLeads().filter(l=>!answered.has(l.origin));
        // Keep a newly chosen destination visible even when many older errands are open.
        const recentLeads=leads.length>12 && leads[0].origin===openingOrigin ? [leads[0],...leads.slice(-11)] : leads.slice(-12);
        const {experiences,resolvedHashes,installedPlay}=authorExperiences(s,this.world.catalog);
        const data=JSON.stringify({
          installedPlay,
          ancestry:s.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),
          worldSummary: {world: {...authorWorld(s, this.world.catalog),availableActivities:availableActivities(s,this.world.catalog)}, region: this.world.catalog.get(s.player.region).name,
            donated: s.facts.donated, quest: supplyStatusFor(s.quest),
            known: s.activePackages.slice(-8).map(p => this.world.catalog.get(p.regionId).name),
            leads:recentLeads,
            candidateFacts:factsForCandidate(s,this.world.catalog), experiences,resolvedHashes,
            ...(s.upcomingPlan && {upcomingPlan:s.upcomingPlan}),
            ...(s.shortTrip && {shortTrip:s.shortTrip}),
            position: {x:s.player.x,y:s.player.y}, gameTick:s.gameTick ?? 0 }});
        this.snapshot={id:crypto.randomUUID(),revision:s.stateRevision,sequence:s.eventSeq,data,next:0};
      }
      if(!await this.sendPages(this.snapshot)) return;
      this.forceSnapshot = false;
      const retryId=this.retryId;
      const body=JSON.stringify({schemaVersion:3, snapshotId:this.snapshot.id, clientId:this.clientId,
        target:this.target,events:[],snapshotEventSeq:s.eventSeq,snapshotStateRevision:s.stateRevision,
        observedAt:Date.now(),playing,retryId,
        requestedDestination:this.requestedDestination && !s.directorPaused && !document.hidden && document.hasFocus()
          ? this.requestedDestination : undefined,
        requestedUpcomingPlan:(s.upcomingPlan?.status==='queued' || s.upcomingPlan?.status==='binding') &&
          !s.directorPaused && !document.hidden && document.hasFocus() ? s.upcomingPlan.selectedAtEventId : undefined,
        playReadings});
      const r=await postObservation('activity',body);
      const result=observationAck.safeParse(await r.json());
      if(!result.success) throw new SyncRejected('世界记录未收到有效回执。');
      const ack=result.data;
      this.clock.acknowledge(ack.acknowledgedReadings ?? []);
      if(ack.latestSnapshotStateRevision>s.stateRevision || ack.latestSnapshotEventSeq>s.eventSeq)
        throw new SyncRejected('本机版本比已确认的世界记录更旧。');
      const resync = ack.needsFullSync && s.stateRevision === this.world.state.stateRevision &&
        s.stateRevision >= ack.latestSnapshotStateRevision && s.eventSeq >= ack.latestSnapshotEventSeq &&
        this.syncedConflict !== ack.latestSnapshotStateRevision;
      if (resync) {
        await this.world.perform(draft => draft.refreshObservation());
        this.syncedConflict = ack.latestSnapshotStateRevision;
      } else if(ack.needsFullSync && s.stateRevision===this.world.state.stateRevision) {
        throw new SyncRejected('同一世界版本的记录互相冲突。');
      }
      this.postedRevision = s.stateRevision;
      this.postedPlaying = playing;
      this.confirmedAt = performance.now();
      if(!ack.needsFullSync && this.retryId===retryId) this.retryId=undefined;
      phase='checkpoint';
      if (await this.sendCheckpointEvents()) this.forceSnapshot=true;
      if(!this.refusedCheckpoint) this.reportSync();
      again = playReadings.length===8 && !!ack.acknowledgedReadings?.length ||
        this.world.state.stateRevision !== s.stateRevision || this.forceSnapshot || resync;
    } catch (error) {
      this.forceSnapshot = true;
      if(error instanceof MissingSnapshot && this.snapshot) {
        this.snapshot.next=0;
      } else if(error instanceof SyncRejected) {
        if(phase==='actions') this.refusedEvent=error.eventId ?? firstEventId;
        else if(phase==='checkpoint') this.refusedCheckpoint=this.checkpoints.at(-1)?.branchId;
        else this.refusedRevision=s.stateRevision;
        this.reportSync('行记同步被拒，行动仍保存在本机。');
        console.warn('行记同步被拒',this.target,error.message);
      } else {
        this.reportSync('暂时连不上行记服务，稍后会重试。');
      }
    }
    finally { this.sending = false; if (again) this.schedule(); }
  }
  private async sendActions<T extends {events:PlayerEventV2[]}>(route:'actions'|'checkpoint-events',target:typeof this.target,batch:T) {
    const {body,events}=boundedBatch(batch);
    const response=await postObservation(route,body);
    const result=eventAck.safeParse(await response.json());
    if(!result.success) throw new SyncRejected('行动批次未收到有效回执。',events[0]?.eventId);
    const ack=result.data, confirmed=confirmedIds(events,ack);
    if(confirmed.length) await this.saves.acknowledge(target,confirmed);
    if(confirmed.length!==events.length)
      throw new SyncRejected(ack.rejected.map(e=>e.eventId+' '+e.reason).join('；') || '行动回执缺少已发送的事件。',events.find(e=>!confirmed.includes(e.eventId))?.eventId);
    return events.length;
  }
  private async sendCheckpointEvents() {
    // Receipts go to the original outbox, up to that checkpoint's cutoff.
    while(this.checkpoints.length && !this.closed) {
      const checkpoint=this.checkpoints[this.checkpoints.length-1];
      if(checkpoint.branchId===this.refusedCheckpoint) return false;
      const target={worldId:this.target.worldId,branchId:checkpoint.branchId};
      const pending=await this.saves.pendingEvents(target,checkpoint.throughEventSeq);
      if(!pending.length) {this.checkpoints.pop();continue;}
      const sent=await this.sendActions('checkpoint-events',target,{target,restoredBranchId:this.target.branchId,events:pending});
      if(pending.length<32 && sent===pending.length) this.checkpoints.pop();
      return this.checkpoints.length>0;
    }
    return false;
  }
  markPackageTiming(receipt:DeliveryTiming) {
    if(receipt.kind!=='received')this.trace.mark({kind:receipt.kind==='ready'?'packageLoaded':'safeToActivate',hash:receipt.hash},true);
    const key=receipt.hash+':'+receipt.kind;
    if (!this.readyReceipts.has(key)) {
      this.readyReceipts.set(key,{...receipt,eventId:crypto.randomUUID()});
      this.saveReady();
    }
    void this.sendReady();
  }
  markTiming(origin: string|undefined, kind: 'demand', detail: string) {
    const id = JSON.stringify([origin, kind]);
    if (this.timings.has(id)) return;
    this.timings.add(id);
    void fetch('/api/journey/event', {method:'POST', keepalive:true, headers:{'Content-Type':'application/json'},
      body:JSON.stringify({target:this.target, origin, kind, detail, at:Date.now(), eventId:crypto.randomUUID()})})
      .then(async r => { if (!r.ok || !(await r.json())?.times?.[kind]) this.timings.delete(id); })
      .catch(() => this.timings.delete(id));
  }
  private saveReady() {
    try {
      if(this.readyReceipts.size) localStorage.setItem(this.readyKey,JSON.stringify([...this.readyReceipts.values()]));
      else localStorage.removeItem(this.readyKey);
    } catch { /* The in-memory queue is retained if browser storage is unavailable. */ }
  }
  private async sendReady() {
    if(this.sendingReady || !this.readyReceipts.size || this.closed) return;
    this.sendingReady=true;
    try {
      for(const [key,r] of this.readyReceipts) {
        try {
          const response=await fetch('/api/journey/event',{method:'POST',headers:{'Content-Type':'application/json'},
            keepalive:true,signal:AbortSignal.timeout(8000),body:JSON.stringify({target:this.target,kind:r.kind,detail:r.hash,
              at:r.at,eventId:r.eventId,clientTimingId:r.clientTimingId,duration:r.duration})});
          if(!response.ok) continue;
          const ack=await response.json();
          if(ack?.hash===r.hash && ack.times?.[r.kind] && ack.target?.branchId===this.target.branchId && ack.target.worldId===this.target.worldId) {
            this.readyReceipts.delete(key);
            this.saveReady();
          }
        } catch { /* A missed receipt for one package does not block later packages. */ }
      }
    } finally {this.sendingReady=false;}
  }
}
