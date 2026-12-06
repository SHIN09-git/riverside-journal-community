import path from 'node:path';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {worldTarget} from '../src/contracts/candidate.ts';
import {isNewsInquiry} from '../src/contracts/observation.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {runtimeDir} from '../src/server/local.mjs';
import {readStageTimings} from '../src/server/generation-timing.mjs';
import {groupRequestJobs} from './request-lineage.mjs';
import {sceneRouteReadings,supplyReadings} from './quality-supply.mjs';

const json=async file=>JSON.parse(await readFile(file,'utf8'));
async function entries(dir) {
  try {return await readdir(dir,{withFileTypes:true});}
  catch(error) {if(error.code==='ENOENT') return [];throw error;}
}
const matches=(a,b)=>a?.worldId===b.worldId && a?.branchId===b.branchId;
const stamp=e=>e?{id:e.eventId,kind:e.kind,at:e.recordedAt ?? null,acceptedAt:e.acceptedAt,
  ...(e.checkpointBranch && {checkpointBranch:e.checkpointBranch})}:null;
const causeIdsFor=job=>job.candidate?.causeEventIds ?? job.request.causeEventIds ?? (job.request.letterEventId?[job.request.letterEventId]:[]);
const caseKinds=new Set(['clue_found','clues_compared','combat_evaded','combat_resolved','choice_committed','world_reacted']);

export function caseEventsForJob(job,events) {
  if(!job.hash || !job.regionId || !job.activation?.id || !job.arrival?.id) return [];
  const branch=[...new Map(events.filter(event=>matches(event,job.target)).map(event=>[event.eventId,event])).values()]
    .sort((a,b)=>a.eventSeq-b.eventSeq);
  const activation=branch.find(event=>event.eventId===job.activation.id && event.kind==='package_activated' &&
    event.payload.contentHash===job.hash && event.targetIds[0]===job.regionId);
  const arrival=branch.find(event=>event.eventId===job.arrival.id && event.kind==='region_entered' &&
    event.origin==='player' && event.payload.to===job.regionId);
  if(!activation || !arrival || activation.eventSeq>=arrival.eventSeq) return [];
  const local=[];
  let atSite=true;
  for(const event of branch) {
    if(event.eventSeq>activation.eventSeq && event.kind==='package_activated' &&
        event.targetIds[0]===job.regionId && event.payload.contentHash!==job.hash) break;
    if(event.eventSeq<=arrival.eventSeq) continue;
    if(event.kind==='region_entered') atSite=event.payload.to===job.regionId;
    if(!atSite || !caseKinds.has(event.kind)) continue;
    if(['choice_committed','world_reacted'].includes(event.kind) && event.payload.opportunityId!==job.regionId) continue;
    if(['combat_resolved','combat_evaded'].includes(event.kind) && !event.targetIds.includes(job.regionId)) continue;
    local.push({...stamp(event),sequence:event.eventSeq,origin:event.origin,targetIds:event.targetIds,payload:event.payload,
      causeEventIds:event.causeEventIds,factsChanged:event.factsChanged});
    if(event.kind==='combat_resolved' && event.payload.rescued && event.factsChanged.includes('player.region')) atSite=false;
  }
  return local;
}

async function readAccepted(dir,files,target,include) {
  const events=new Map();
  for(const file of files) if(file.name.startsWith('batch-') && file.name.endsWith('.json')) {
    const batch=await json(path.join(dir,file.name));
    for(const e of batch.events) if(matches(e,target) && (!include || include(e))) events.set(e.eventId,{...e,acceptedAt:batch.receivedAt});
  }
  return events;
}

async function checkpointCauses(branch,target,requested) {
  const causes=new Map();
  if(!requested.size) return causes;
  let ancestry;
  try {ancestry=await json(path.join(branch,'ancestry.json'));}
  catch(error) {if(error.code==='ENOENT') return causes;throw error;}
  for(const {branchId,throughEventSeq} of ancestry) {
    const parent={worldId:target.worldId,branchId};
    if(!worldTarget.safeParse(parent).success || branchId===target.branchId || !Number.isSafeInteger(throughEventSeq) || throughEventSeq<0) continue;
    if(![...requested].some(id=>id.startsWith(branchId+':'))) continue;
    const dir=path.join(path.dirname(branch),branchId);
    const records=await readAccepted(dir,await entries(dir),parent,e=>requested.has(e.eventId) &&
      e.eventId===branchId+':'+e.eventSeq && e.eventSeq<=throughEventSeq);
    for(const [id,e] of records) causes.set(id,{...e,checkpointBranch:branchId});
  }
  return causes;
}

async function lastTarget(root) {
  const base=path.join(root,'observations');
  let selected,latest=-1;
  for(const world of await entries(base)) if(world.isDirectory()) {
    for(const branch of await entries(path.join(base,world.name))) if(branch.isDirectory()) {
      const target={worldId:world.name,branchId:branch.name};
      if(!worldTarget.safeParse(target).success) continue;
      const dir=path.join(base,world.name,branch.name),file=path.join(dir,'latest.json');
      let snapshot;
      try {snapshot=await json(file);} catch(error) {if(error.code==='ENOENT') continue;throw error;}
      let lastSeen=snapshot.observedAt;
      for(const f of await entries(dir)) if(f.name.startsWith('clock-') && f.name.endsWith('.json'))
        lastSeen=Math.max(lastSeen,(await json(path.join(dir,f.name))).sampledAt);
      if(lastSeen>latest) {selected=target;latest=lastSeen;}
    }
  }
  if(!selected) throw Error('此运行目录还没有接收过游玩记录。');
  return selected;
}

function clientReadyTiming(job,activation,arrival) {
  const {times,clientTiming:samples = {}} = job, production=job.production;
  const startedAt=times.received ?? null, endedAt=times.safeToActivate ?? null;
  if (!production || !job.hash || [startedAt,endedAt,times.ready,activation?.recordedAt].every(at=>!at)) return;
  const sameClock=samples.received?.clientTimingId && samples.received.clientTimingId===samples.safeToActivate?.clientTimingId;
  const points=[['received',times.received],['ready',times.ready],['safeToActivate',times.safeToActivate]].flatMap(([name,at])=>
    at==null?[]:[{name,at,source:'client_receipt',evidence:samples[name] ?? null}]);
  if (activation) points.push({name:'activated',at:activation.recordedAt,source:'world_event',eventId:activation.eventId});
  if (arrival) points.push({name:'entered',at:arrival.recordedAt,source:'world_event',eventId:arrival.eventId});
  if (times.activationAcknowledged) points.push({name:'activationAcknowledged',at:times.activationAcknowledged,source:'server_receipt'});
  return {stage:'client_ready',source:'client_and_world_receipts',requestId:production.requestId,unitId:production.unitId,
    intentRevision:production.intentRevision,jobId:job.id,attemptId:job.attempts?.at(-1)?.token ?? null,
    startedAt,endedAt,durationMs:sameClock?(samples.safeToActivate.monotonicSinceReceivedMs ?? null):null,
    outcome:startedAt==null?'missing_start':endedAt==null?'missing_end':'complete',points};
}

// Publication, durable activation, hearing about a place, and acting at it can occur minutes apart.
function jobReport(job,events,byId,checkpoint,serverTiming) {
  const candidate=job.candidate,t=job.times,hash=job.hash;
  const p=job.production;
  const causeIds=causeIdsFor(job);
  const eventFor=id=>byId.get(id) ?? checkpoint.get(id);
  const planEvent=eventFor(job.request.triggerEventId ?? job.request.letterEventId ?? (causeIds.length===1?causeIds[0]:undefined));
  // A deferred consequence may cite both an earlier deed and the new action that made its result possible.
  const ancestors=planEvent?[planEvent]:[],visited=new Set();
  let trigger;
  for(let i=0;i<ancestors.length;i++) {
    const e=ancestors[i];
    if(visited.has(e.eventId)) continue;
    visited.add(e.eventId);
    if(e.origin==='player') {
      if(!isNewsInquiry(e.kind) && !['opportunity_seen','goal_tracked'].includes(e.kind) && (!trigger || trigger.eventSeq<e.eventSeq)) trigger=e;
    } else for(const id of e.causeEventIds) {
      const parent=eventFor(id);if(parent) ancestors.push(parent);
    }
  }
  const activated=hash && events.find(e=>e.kind==='package_activated' && e.payload.contentHash===hash);
  const region=activated?.targetIds[0];
  const belongs=e=>!!region && (e.payload.opportunityId===region || e.targetIds.includes(region));
  const related=activated?events.filter(e=>e.eventSeq>=activated.eventSeq):[];
  const heard=related.find(e=>e.origin==='player' && (e.kind==='news_heard' || e.kind==='opportunity_seen') && e.payload.contentHash===hash);
  // Early mechanism packages also announced their arrival as a terminal story beat. Physical operation has its own receipts.
  const isArrivalCaption=e=>candidate?.payload.handler==='interaction/v1' && e.payload.nodeId==='arrival' && e.payload.terminal &&
    e.causeEventIds.some(id=>{const cause=eventFor(id);return cause?.kind==='region_entered' && cause.payload.to===region;});
  const outcomes=related.filter(e=>belongs(e) && (e.kind==='world_reacted' ? !isArrivalCaption(e) :
    ['choice_committed','opportunity_declined','mechanism_adjusted','mechanism_crossed'].includes(e.kind)));
  const proofs=new Set(outcomes.filter(e=>e.kind==='world_reacted').flatMap(e=>e.causeEventIds));
  const played=e=>e.origin==='player' && e.kind!=='region_entered' && (
    (proofs.has(e.eventId) && !isNewsInquiry(e.kind) && !['opportunity_seen','goal_tracked'].includes(e.kind)) ||
    (belongs(e) && ['landmark_reached','choice_committed','opportunity_declined','mechanism_adjusted','mechanism_crossed'].includes(e.kind)));
  const arrival=related.find(e=>e.origin==='player' && e.kind==='region_entered' && e.payload.to===region);
  const firstAction=related.find(played);
  const firsthand=related.find(e=>e===arrival || e===firstAction);
  const committed=outcomes.filter(e=>e.kind==='choice_committed');
  const choices=committed.map(e=>({...stamp(e),sequence:e.eventSeq,nodeId:e.payload.nodeId,option:e.payload.option,terminal:e.payload.terminal ?? null}));
  const fixtureActions=committed.filter(e=>e.payload.fixtureReceipt).map(e=>({...stamp(e),receipt:e.payload.fixtureReceipt}));
  const firstAttemptTime=key=>(job.attempts ?? []).find(a=>Number.isFinite(a[key]))?.[key] ?? t[key] ?? null;
  const times={
    actionCommitted:trigger?.recordedAt ?? null,observationAccepted:trigger?.acceptedAt ?? null,
    planStarted:t.submitted,authorStarted:firstAttemptTime('turnStarted'),firstDelta:firstAttemptTime('firstDelta'),
    firstArtifact:t.firstArtifact ?? null,
    draftComplete:t.generated ?? null,validated:t.validated ?? null,offered:t.published ?? null,
    clientReceived:t.received ?? null,clientReady:t.ready ?? null,safeToActivate:t.safeToActivate ?? null,
    activated:activated?.recordedAt ?? null,activationAcknowledged:t.activationAcknowledged ?? null,
    firstDemand:t.demand ?? null,actuallyPlayable:t.actuallyPlayable ?? null,
    heard:heard?.recordedAt ?? null,encountered:firsthand?.recordedAt ?? null,outcomeCommitted:outcomes[0]?.recordedAt ?? null
  };
  const clientTiming=clientReadyTiming(job,activated,arrival);
  const timing=serverTiming && clientTiming ? {...serverTiming,spans:[...serverTiming.spans,clientTiming]} :
    serverTiming ?? (clientTiming?{spans:[clientTiming],restarts:[],damagedRecords:[]}:null);
  const report={jobId:job.id,candidateId:candidate?.candidateId ?? null,target:job.request.target,
    requestId:p?.requestId ?? null,unitId:p?.unitId ?? null,previousJobId:job.previousJobId ?? job.request.retryOfJobId ?? null,
    intentRevision:p?.intentRevision ?? null,
    name:job.name ?? null,stage:job.stage,deliveryState:job.deliveryState ?? null,error:job.failureDetail ?? job.error ?? null,
    buildId:job.buildId,authorRuntimeRevision:job.authorRuntimeRevision ?? null,
    supplyClass:job.request.supplyClass ?? null,
    intentEventId:job.request.journey?.intentEventId ?? job.request.letterEventId ?? null,
    journeyKind:job.request.journey?.kind ?? null,journeyDepth:job.request.journey?.depth ?? null,
    author:job.source,model:job.model ?? null,source:candidate?.provenance.mode ?? (job.source==='mock'?'mock':null),
    chapterId:job.request.journey?.rootEventId ?? job.request.chainRoot ?? null,
    chapterInquiry:job.request.journey?.kind==='chapter' && job.request.journey.depth===1 && job.play?.newSite &&
      job.play.anchor===job.request.journey.anchorId ? {subject:job.request.journey.intentEventId,anchor:job.play.anchor}:null,
    entryCondition:activated?.payload.entryCondition ?? (job.request.journey?.kind==='opening'?'open-gate':null),writingScope:job.request.writingScope ?? null,
    production:p?{scope:p.scope,profile:p.budget.profile,approvedMs:p.budget.approvedProductionLimitMs,
      requestStartedAt:p.budget.requestStartedAt,usedMs:p.budget.productionBudgetUsedMs,
      unitMs:p.budget.productionBudgetUsedMs-p.budget.unitStartedAtMs,plannedUnits:p.budget.plannedUnits,
      settledUnits:p.budget.settledUnits,extensions:p.budget.extensions,pausedMs:p.pausedMs ?? 0,
      phaseUsedMs:p.phaseUsedMs ?? {},stop:p.stop ?? null,runIdentity:p.runIdentity ?? null}:null,
    deadline:{kind:job.budgetKind ?? null,budgetMs:job.budgetMs ?? null,at:job.deadlineAt ?? null,timedOut:t.timedOut ?? null},
    payload:candidate?.payload.kind ?? null,protocol:candidate?.payload.handler ?? candidate?.requiredCapabilities ?? null,
    hash:hash ?? null,causes:causeIds.map(id=>stamp(eventFor(id)) ?? {id,at:null,acceptedAt:null}),planEvent:stamp(planEvent),trigger:stamp(trigger),
    times,timing,actionToReadyMs:times.clientReady!==null && times.actionCommitted!==null?Math.max(0,times.clientReady-times.actionCommitted):null,
    regionId:region ?? null,activation:stamp(activated),
    firsthand:stamp(firsthand),arrival:stamp(arrival),firstAction:stamp(firstAction),outcomes:outcomes.map(stamp),choices,fixtureActions,
    attempts:(job.attempts ?? []).map(a=>({number:a.number,attemptId:a.token ?? null,kind:a.kind ?? null,
      parentAttemptId:a.parentAttemptId ?? null,authorRuntimeRevision:a.authorRuntimeRevision ?? null,runIdentity:a.runIdentity ?? null,
      session:a.sessionId ?? null,turn:a.sessionTurn ?? null,
      reuse:a.sessionTurn==null?null:a.sessionTurn>1,submitted:a.turnSubmitted ?? null,started:a.turnStarted ?? null,
      firstDelta:a.firstDelta ?? null,completed:a.turnCompleted ?? null,generated:a.generated ?? null,validated:a.validated ?? null,
      artifactHash:a.artifact?.sha256 ?? null,parentArtifactHash:a.artifact?.parentArtifactHash ?? a.parentArtifactHash ?? null,
      patchHash:a.patch?.sha256 ?? null,validationHash:a.validation?.sha256 ?? null,basisRepair:a.basisRepair ?? null,
      error:a.error ?? null,usage:a.usage ?? null,storyReview:a.storyReview ?? null}))};
  return {...report,caseEvents:caseEventsForJob(report,events)};
}

function firstPersonalReply(jobs,subject,askedAt) {
  if(askedAt==null) return;
  const related=new Set([subject]);
  let first;
  for(const job of jobs) {
    const at=job.times.activated;
    if(!job.hash || at==null || !job.causes.some(c=>related.has(c.id))) continue;
    for(const outcome of job.outcomes) related.add(outcome.id);
    if(at>=askedAt && (!first || at<first.times.activated)) first=job;
  }
  return first;
}

export function newsInquiries(events,jobs) {
  const visits=events.filter(e=>e.kind==='news_inquired').map(ask=>{
    const heard=events.find(e=>e.kind==='news_heard' && e.payload.inquiryId===ask.eventId &&
      e.eventSeq>ask.eventSeq && e.targetIds[0]===ask.targetIds[0]);
    return {ask,heard,proof:ask.payload.availableHash?ask:heard};
  });
  return visits.map(({ask,heard},index)=>{
    const {subjectEventId:subject,localRegion,availableHash}=ask.payload;
    // A later visit can confirm local news by that time. The first visitor did not necessarily hear it.
    const localProof=localRegion?visits.slice(index).find(({ask:later,proof})=>proof && later.targetIds[0]===ask.targetIds[0] &&
      later.payload.localRegion===localRegion && later.payload.subjectEventId===subject)?.proof:undefined;
    const localHash=localProof?.payload.availableHash ?? localProof?.payload.contentHash;
    // Personal news remains available once a related package is active. A road answer also needs a local, open goal.
    const firstResponse=localRegion || availableHash?undefined:firstPersonalReply(jobs,subject,ask.recordedAt);
    const activated=firstResponse?.times.activated;
    const waits=events.filter(e=>e.kind==='news_wait_started' && e.payload.inquiryId===ask.eventId).map(start=>{
      const end=events.find(e=>e.kind==='news_wait_ended' && e.payload.waitId===start.eventId);
      return {start:start.payload.beganAt,end:end?.payload.endedAt ?? null,reason:end?.payload.reason ?? null,
        durationMs:end?.payload.durationMs ?? null};
    });
    const endSeq=Math.min(visits[index+1]?.ask.eventSeq ?? Infinity,heard?.eventSeq ?? Infinity);
    const otherActions=availableHash?[]:events.filter(e=>e.eventSeq>ask.eventSeq && e.eventSeq<endSeq &&
      e.origin==='player' && !isNewsInquiry(e.kind) && e.recordedAt!=null && (activated==null || e.recordedAt<activated));
    return {id:ask.eventId,person:ask.targetIds[0],subjectEventId:subject,askedAt:ask.recordedAt ?? null,
      ...(localRegion && {localRegion,localAvailabilityBy:localProof?
        {eventId:localProof.eventId,at:localProof.recordedAt ?? null,contentHash:localHash}:null}),
      alreadyAvailable:!!availableHash,firstAvailableHash:availableHash ?? firstResponse?.hash ?? null,
      answeredBy:heard?.payload.contentHash ?? availableHash ?? localHash ?? firstResponse?.hash ?? null,
      heardAt:heard?.recordedAt ?? null,
      ...(heard?.payload.witnessEventId && {witnessEventId:heard.payload.witnessEventId}),
      untilAvailableMs:availableHash?0:activated!=null && ask.recordedAt!=null?Math.max(0,activated-ask.recordedAt):null,
      waits,confirmedWaitMs:waits.reduce((n,w)=>n+(w.durationMs ?? 0),0),unfinishedWaits:waits.filter(w=>w.end===null).length,
      otherActions:otherActions.map(e=>({id:e.eventId,kind:e.kind,at:e.recordedAt}))};
  });
}

export async function readPlayReport(root=runtimeDir,requested,observation) {
  const target=requested?worldTarget.parse(requested):await lastTarget(root);
  const branch=path.join(root,'observations',target.worldId,target.branchId);
  const latest=await json(path.join(branch,'latest.json')),files=await entries(branch),pages=[];
  const byId=await readAccepted(branch,files,target);
  for(const file of files) if(file.name.startsWith('clock-') && file.name.endsWith('.json')) pages.push(await json(path.join(branch,file.name)));
  pages.sort((a,b)=>a.startedAt-b.startedAt);
  const screenTime=pages.length?{fieldMs:0,dialogueMs:0,menuMs:0,unclosedPages:0,pages}:null;
  if(screenTime) for(const p of pages) {
    screenTime.fieldMs+=p.fieldMs;
    screenTime.dialogueMs+=p.dialogueMs;
    screenTime.menuMs+=p.menuMs;
    if(!p.closed) screenTime.unclosedPages++;
  }
  if(screenTime) for(const field of ['tutorialMs','readbackMs','waitMs']) {
    const observed=pages.filter(page=>Number.isFinite(page[field]));
    screenTime[field]=observed.length?observed.reduce((total,page)=>total+page[field],0):null;
    (screenTime.unknownPages ??= {})[field]=pages.length-observed.length;
  }
  const events=[...byId.values()].sort((a,b)=>a.eventSeq-b.eventSeq),states=[];
  const dir=path.join(root,'journeys');
  for(const entry of await entries(dir)) if(entry.isDirectory()) {
    let job;
    try {job=await json(path.join(dir,entry.name,'state.json'));} catch(error) {if(error.code==='ENOENT') continue;throw error;}
    if(matches(job.request.target,target)) states.push(job);
  }
  const missing=new Set(states.flatMap(j=>[...causeIdsFor(j),j.request.triggerEventId,j.request.letterEventId]).filter(id=>id && !byId.has(id)));
  const checkpoint=await checkpointCauses(branch,target,missing);
  const jobs=await Promise.all(states.map(async job=>jobReport(job,events,byId,checkpoint,await readStageTimings(path.join(dir,job.id)))));
  const invalidations=new Map();
  await Promise.all(states.filter(job=>job.request.upcoming).map(async job=>{
    const log=await readFile(path.join(dir,job.id,'events.jsonl'),'utf8').catch(error=>{
      if(error.code==='ENOENT') return '';throw error;
    });
    const rows=log.split('\n').flatMap(line=>{
      try {const {event}=JSON.parse(line);return event?.kind==='upcoming_binding_stale'?[event]:[];}
      catch {return [];}
    });
    invalidations.set(job.id,rows);
  }));
  jobs.sort((a,b)=>a.times.planStarted-b.times.planStarted);
  const calls=[],usageDir=path.join(root,'author-usage',target.worldId,target.branchId);
  for(const file of await entries(usageDir)) if(file.name.endsWith('.json')) {
    const c=await json(path.join(usageDir,file.name));
    calls.push({id:c.id,jobId:c.jobId ?? null,purpose:c.purpose,stage:c.stage,model:c.model,session:c.sessionId,runIdentity:c.runIdentity ?? null,
      turn:c.turn,started:c.started,ended:c.ended ?? null,usage:c.usage ?? null});
  }
  calls.sort((a,b)=>a.started-b.started);
  const play=events.filter(e=>e.origin==='player' && !isNewsInquiry(e.kind));
  const inquiries=newsInquiries(events,jobs);
  const gateId=latest.worldSummary.world?.frontier?.victory;
  const gateEvent=events.find(e=>e.eventId===gateId || e.kind==='combat_resolved' && e.payload.hpAfter===0 && e.targetIds.includes(white.gate));
  const gate=gateEvent ?? (gateId && (await checkpointCauses(branch,target,new Set([gateId]))).get(gateId));
  const handoffs=jobs.map(job=>handoffReading(job,inquiries,gate?.recordedAt,calls));
  const requests=requestReadings(jobs,handoffs);
  const journeyIntents=events.filter(e=>e.kind==='intent_expressed' && e.origin==='player')
    .map(e=>({...stamp(e),sequence:e.eventSeq,words:e.payload.words,inputSource:e.payload.inputSource ?? null,
      chapter:e.payload.chapter ?? null,retryOf:e.payload.retryOf ?? null,causeEventIds:e.causeEventIds}));
  const chapterResults=events.filter(e=>e.kind==='chapter_transition' && e.payload.state!=='goal_declined')
    .map(e=>({...stamp(e),sequence:e.eventSeq,rootEventId:e.payload.rootEventId,state:e.payload.state,
      regionId:e.targetIds[0] ?? null,causeEventIds:e.causeEventIds}));
  const totalTokens=field=>calls.length && calls.every(c=>Number.isFinite(c.usage?.[field]))
    ? calls.reduce((total,c)=>total+c.usage[field],0) : null;
  return {target,build:latest.buildId,acceptedEvents:events.length,snapshotAt:latest.observedAt,gameTick:latest.worldSummary.gameTick,
    play:{first:stamp(play[0]),last:stamp(play.at(-1)),screenTime,actionsByKind:Object.fromEntries([...new Set(play.map(e=>e.kind))].map(k=>[k,play.filter(e=>e.kind===k).length]))},
    supply:supplyReadings({target,states,jobs,calls,events,handoffs,observation,invalidations}),
    sceneRoutes:sceneRouteReadings({target,states,jobs,results:chapterResults,observation}),
    jobs,inquiries,handoffs,requests,journeyIntents,chapterResults,cost:{calls:calls.length,
      unreported:calls.filter(c=>c.usage?.input_tokens==null || c.usage?.output_tokens==null).length,
      inputTokens:totalTokens('input_tokens'),outputTokens:totalTokens('output_tokens'),records:calls}};
}

export function handoffReading(job,inquiries,gateAt,calls) {
  const {hash,times}=job;
  const related=new Set(job.causes.map(c=>c.id));
  const visits=inquiries.filter(q=> q.firstAvailableHash===hash && hash ||
    !q.firstAvailableHash && !q.answeredBy && related.has(q.subjectEventId) && q.askedAt>=times.planStarted);
  const atChapterEntrance=q=>!!job.chapterInquiry && q.person===job.chapterInquiry.anchor && q.subjectEventId===job.chapterInquiry.subject;
  const requested=visits.filter(q=>q.person===white.gate || q.waits.length || atChapterEntrance(q));
  // A successful entry tells us when the player acted. It cannot tell us when they first wanted to leave.
  // Only the open gate has an independent time-stamped prerequisite. For other episodes
  // the client can confirm a reachable action at installation, without dating its prerequisites.
  const eligible=job.entryCondition==='open-gate'?gateAt ?? null:null;
  const demandTimes=[...requested.map(q=>q.askedAt), times.firstDemand].filter(Number.isFinite);
  const opening=job.entryCondition==='open-gate';
  const gateKnownOpenAt=eligible ?? times.actuallyPlayable;
  const wanted=Math.min(...demandTimes.filter(at=>!opening || gateKnownOpenAt!=null && at>=gateKnownOpenAt));
  const early=eligible==null?[]:demandTimes.filter(at=>at<eligible);
  const observedBy=job.entryCondition==='available-action'?requested.find(atChapterEntrance)?.askedAt ?? null:null;
  const playable=times.actuallyPlayable ?? (times.activated==null?null:job.entryCondition==='open-gate' && eligible!=null
    ? Math.max(times.activated,eligible):job.entryCondition==='available-action'?times.activated:null);
  const attempts=calls.filter(call=>call.jobId===job.jobId);
  const reported=attempts.length>0 && attempts.every(c=>Number.isFinite(c.usage?.input_tokens) && Number.isFinite(c.usage?.output_tokens));
  const windows=requested.flatMap(q=>q.waits);
  const lowerBound=job.entryCondition==='open-gate'?eligible:observedBy ?? times.planStarted;
  const spans=windows.filter(w=>w.end!=null && lowerBound!=null).map(w=>[Math.max(w.start,lowerBound),Math.min(w.end,playable ?? w.end)])
    .filter(([start,end])=>end>start).sort((a,b)=>a[0]-b[0]);
  let total=0,lastEnd=-Infinity;
  for(const [start,end] of spans) {total+=Math.max(0,end-Math.max(start,lastEnd));lastEnd=Math.max(lastEnd,end);}
  const knownWait=playable!=null && Number.isFinite(wanted) && (playable<=wanted ||
    windows.length && windows.every(w=>w.end!=null) && (eligible!=null || observedBy!=null));
  return {buildId:job.buildId,authorRuntimeRevision:job.authorRuntimeRevision ?? null,intentEventId:job.intentEventId ?? null,
    isMock:job.author==='mock',supplyClass:job.supplyClass ?? null,provider:job.author,model:job.model,worldId:job.target.worldId,branchId:job.target.branchId,
    scope:job.writingScope ?? null,firstArtifactAt:times.firstArtifact ?? null,validDraftAt:times.validated ?? null,
    chapterId:job.chapterId,requestId:job.requestId ?? null,unitId:job.unitId ?? null,
    jobId:job.jobId,contentHash:hash,causeEventIds:[...related],requestedAt:times.planStarted,
    stagedAt:times.offered ?? null,
    resourcesReadyAt:times.clientReady,activatedAt:times.activated,nonGenerationPrerequisitesMetAt:eligible,
    ...(observedBy!=null && {nonGenerationPrerequisitesObservedBy:observedBy}),
    playerFirstWantedNextAt:Number.isFinite(wanted)?wanted:null,preGateInquiryAt:early.length?Math.min(...early):null,
    actuallyPlayableAt:playable,enteredAt:job.arrival?.at ?? null,firstActionAt:job.firstAction?.at ?? null,
    forcedIdleDueToGenerationMs:knownWait?total:null,explicitWaitWindows:windows,status:job.stage,
    failureReason:job.attempts.at(-1)?.error ?? job.error,attempts:job.attempts.length,authorCalls:attempts.length,
    inputTokens:reported?attempts.reduce((n,c)=>n+c.usage.input_tokens,0):null,
    outputTokens:reported?attempts.reduce((n,c)=>n+c.usage.output_tokens,0):null,usageUnknown:!reported,
    playerAlternativeChosen:visits.flatMap(q=>q.otherActions ?? []).at(0) ?? null};
}

export function requestReadings(jobs,handoffs) {
  const byJob=new Map(handoffs.map(row=>[row.jobId,row]));
  const earliest=values=>values.filter(Number.isFinite).sort((a,b)=>a-b)[0] ?? null;
  const since=(start,end)=>start==null || end==null?null:Math.max(0,end-start);
  return groupRequestJobs(jobs).map(({requestId,lineageJobId=null,identity,jobs:lineage})=>{
    const entries=lineage.map(job=>byJob.get(job.jobId)).filter(Boolean);
    const first=lineage[0],last=lineage.at(-1);
    const submittedAt=first.production?.requestStartedAt ?? first.times.planStarted;
    const requestedAt=first.times.actionCommitted ?? submittedAt;
    const stagedAt=earliest(entries.map(row=>row.stagedAt));
    const resourcesReadyAt=earliest(entries.map(row=>row.resourcesReadyAt));
    const actuallyPlayableAt=earliest(entries.map(row=>row.actuallyPlayableAt));
    const firstNeedAt=earliest(entries.map(row=>row.playerFirstWantedNextAt));
    const plannedUnits=last.production?.plannedUnits ?? 1;
    const stagedHashes=[...new Set(entries.filter(row=>row.stagedAt!=null && row.contentHash).map(row=>row.contentHash))];
    const waits=entries.flatMap(row=>row.explicitWaitWindows).filter(window=>window.end!=null)
      .sort((a,b)=>a.start-b.start);
    let confirmedWaitMs=0,end=-Infinity;
    for(const wait of waits) {
      confirmedWaitMs+=Math.max(0,wait.end-Math.max(wait.start,end));
      end=Math.max(end,wait.end);
    }
    const activityBeforePlay=entries.flatMap(row=>row.playerAlternativeChosen?[row.playerAlternativeChosen]:[])
      .filter(action=>actuallyPlayableAt==null || action.at<actuallyPlayableAt);
    return {requestId,lineageJobId,identity,target:first.target,jobIds:lineage.map(job=>job.jobId),plannedUnits,stagedHashes,
      allUnitsStaged:stagedHashes.length>=plannedUnits,requestedAt,submittedAt,resourcesReadyAt,firstNeedAt,actuallyPlayableAt,
      stagedAt,requestToStagedMs:since(requestedAt,stagedAt),
      requestToResourcesReadyMs:since(requestedAt,resourcesReadyAt),requestToActuallyPlayableMs:since(requestedAt,actuallyPlayableAt),
      firstNeedToActuallyPlayableMs:since(firstNeedAt,actuallyPlayableAt),productionBudgetUsedMs:last.production?.usedMs ?? null,
      confirmedWaitMs:waits.length?confirmedWaitMs:null,unknownWait:entries.some(row=>row.forcedIdleDueToGenerationMs==null),
      activityBeforePlay,attempts:entries.reduce((count,row)=>count+row.attempts,0),
      authorCalls:entries.reduce((count,row)=>count+row.authorCalls,0),status:last.stage,
      failures:entries.filter(row=>row.status!=='published').map(row=>({jobId:row.jobId,status:row.status,reason:row.failureReason}))};
  });
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const {values}=parseArgs({options:{runtime:{type:'string'},save:{type:'string'},observations:{type:'string'}}});
    const save=values.save && await json(values.save);
    const target=save?{worldId:save.worldId,branchId:save.branchId}:undefined;
    console.log(JSON.stringify(await readPlayReport(values.runtime ?? runtimeDir,target,values.observations && await json(values.observations)),null,2));
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
