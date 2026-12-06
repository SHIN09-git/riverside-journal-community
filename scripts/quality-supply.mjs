// Only measured windows can be added. A clock boundary or an open menu does not prove engagement.
function ranges(rows,from,to) {
  const clipped=rows.filter(row=>Number.isFinite(row.start) && Number.isFinite(row.end))
    .map(row=>[Math.max(from,row.start),Math.min(to,row.end)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
  const merged=[];
  for(const [start,end] of clipped) {
    const last=merged.at(-1);
    if(last && start<=last[1]) last[1]=Math.max(last[1],end);
    else merged.push([start,end]);
  }
  return merged;
}

const elapsed=(start,end)=>Number.isFinite(start) && Number.isFinite(end) && end>=start ? end-start : null;
const sum=ranges=>ranges.reduce((ms,[a,b])=>ms+b-a,0);
const usableWindow=row=>['field_action','decision','reading','performance','combat'].includes(row.kind) && row.evidence;

export function sceneRouteReadings({target,jobs,states,results,observation}) {
  const verifiedSession=observation?.target?.worldId===target.worldId && observation.target?.branchId===target.branchId;
  return jobs.filter(job=>job.arrival && job.hash).map(job=>{
    const state=states.find(s=>s.id===job.jobId),result=results.find(r=>r.rootEventId===job.chapterId && r.regionId===job.regionId &&
      job.outcomes.some(outcome=>r.causeEventIds.includes(outcome.id)));
    const source=verifiedSession?observation.operator:null;
    const route=job.choices.map(c=>({nodeId:c.nodeId,option:c.option,eventId:c.id}));
    const duration=elapsed(job.arrival.at,result?.at);
    const reviewed=verifiedSession && duration!=null && observation.windows?.filter(w=>w.chapterRoot===job.chapterId && w.region===job.regionId && usableWindow(w));
    const measured=reviewed?.length?sum(ranges(reviewed,job.arrival.at,result.at)):null;
    const human=source==='human' && observation.reviewedRoutes?.some(r=>r.contentHash===job.hash && r.resultEventId===result?.id && r.completeCoverage && r.evidence);
    return {requestId:job.requestId,contentHash:job.hash,name:job.name,region:job.regionId,chapterRoot:job.chapterId,
      scope:state?.play?.delivery?.scope ?? null,kit:state?.play?.sceneKit ?? null,route,
      designTarget:state?.play?.delivery?.targetSeconds ?? null,designRoutes:state?.play?.delivery?.routes ?? [],
      actualEntryAt:job.arrival.at,outcomeAt:result?.at ?? null,outcomeEventId:result?.id ?? null,rawElapsedMs:duration,
      observedActivityMs:measured,sceneMeaningfulPlayMs:human?measured:null,observationSource:source,
      humanEvidence:human?'reviewed_route':'not_observed',ordinaryRouteUnder300s:human && measured!=null?measured<300000:null,
      elapsedUnder300s:duration==null?null:duration<300000};
  });
}

export function supplyReadings({target,states,jobs,calls,events,handoffs,observation,invalidations=new Map()}) {
  const sameSession=observation?.target?.worldId===target.worldId && observation.target?.branchId===target.branchId;
  const rows=sameSession && Array.isArray(observation.windows) ? observation.windows : [];
  return states.filter(state=>state.request.upcoming).map(state=>{
    const plan=state.request.upcoming,t=state.times ?? {},job=jobs.find(j=>j.jobId===state.id);
    const selected=events.find(e=>e.eventId===plan.selectedAtEventId);
    const ended=events.find(e=>e.kind==='chapter_transition' && e.payload.rootEventId===plan.parentChapterRoot && ['completed','failed','abandoned'].includes(e.payload.state));
    const requestCalls=calls.filter(c=>c.jobId===state.id);
    const authorTurns=(state.attempts ?? []).flatMap(a=>[a,a.storyReview])
      .filter(turn=>Number.isFinite(turn?.turnStarted))
      .map(turn=>({start:turn.turnStarted,end:turn.turnCompleted ?? turn.generated}))
      .sort((a,b)=>a.start-b.start);
    const authorStart=authorTurns[0]?.start ?? t.turnStarted ?? (state.source==='mock'?t.authoring:null) ?? null;
    if(!authorTurns.length && Number.isFinite(t.turnStarted) && Number.isFinite(t.turnCompleted))
      authorTurns.push({start:t.turnStarted,end:t.turnCompleted});
    const priorJob=jobs.find(j=>j.chapterId===plan.parentChapterRoot && j.arrival && j.regionId===plan.sourceRegion) ??
      jobs.find(j=>j.chapterId===plan.parentChapterRoot && j.arrival);
    const entered=priorJob?.arrival?.at ?? null, end=ended?.recordedAt ?? null;
    const sourceRegion=priorJob?.regionId ?? plan.sourceRegion;
    const seen=rows.filter(w=>w.chapterRoot===plan.parentChapterRoot && w.region===sourceRegion && usableWindow(w));
    const observed=seen.length && entered!=null && end!=null?ranges(seen,entered,end):null;
    const production=ranges(authorTurns,-Infinity,Infinity);
    const intersect=observed && production.length?observed.flatMap(([a,b])=>production.map(([c,d])=>({start:Math.max(a,c),end:Math.min(b,d)}))):null;
    const handoff=handoffs.find(h=>h.jobId===state.id),nextPlayable=handoff?.actuallyPlayableAt ?? t.actuallyPlayable ?? null;
    const firstEntered=job?.arrival?.at ?? null;
    const demand=t.demand ?? firstEntered;
    const invalidated=['cancelled','stale','superseded'].includes(state.stage) || state.deliveryState==='declined';
    const discarded=invalidations.get(state.id) ?? [];
    const affected=invalidated?requestCalls:requestCalls.filter(call=>Number.isFinite(call.started) && call.started<=discarded.at(-1)?.at);
    const measuredWait=sameSession && observation.operator==='human' ? rows.filter(w=>w.planId===plan.planId && w.kind==='forced_wait' && w.evidence):[];
    return {planId:plan.planId,revision:plan.revision,parentChapterRoot:plan.parentChapterRoot,selectedAtEventId:plan.selectedAtEventId,
      requestId:state.production?.requestId ?? state.id,jobId:state.id,target,contentHash:job?.hash ?? null,stage:state.stage,
      currentRegionEnteredAt:entered,nextPlanAcceptedAt:plan.acceptedAt ?? selected?.acceptedAt ?? null,nextAuthorStartedAt:authorStart,
      parentOutcomeAt:end,preparedAt:t.prepared ?? null,bindingAt:t.binding ?? null,transitionDemandAt:demand,
      demandSource:t.demand!=null?'player_request':firstEntered!=null?'actual_crossing':null,nextPlayableAt:nextPlayable,firstEnteredAt:firstEntered,
      authorStartedBeforeParentOutcome:authorStart==null || end==null?null:authorStart<end,
      productiveOverlapMs:intersect?sum(ranges(intersect,-Infinity,Infinity)):null,overlapBasis:intersect?'observed_activity_during_author_turns':null,
      observedActionMs:observed?sum(observed):null,rawElapsedMs:elapsed(entered,end),
      sceneMeaningfulPlayMs:observed && observation.operator==='human' && observation.reviewedRoutes?.some(r=>r.contentHash===priorJob.hash &&
        r.resultEventId===ended?.eventId && r.completeCoverage && r.evidence)?sum(observed):null,
      observationSource:observed?observation.operator:null,workWindows:seen,
      supplyGapMs:demand==null || nextPlayable==null?null:Math.max(0,nextPlayable-demand),
      boundaryToPlayableMs:end==null || nextPlayable==null?null:Math.max(0,nextPlayable-end),
      observedForcedWaitMs:measuredWait.length?sum(ranges(measuredWait,-Infinity,Infinity)):null,
      queuedMs:state.production?.upcomingTiming?.queuedMs ?? null,
      activeProductionMs:state.production?.upcomingTiming?.activeProductionMs ?? null,
      bindingMs:state.production?.upcomingTiming?.bindingMs ?? null,
      preparedResidenceMs:state.production?.upcomingTiming?.preparedResidenceMs ?? elapsed(t.prepared,t.binding),
      invalidatedWork:invalidated || discarded.length?{stage:invalidated?state.stage:'replanned',reason:state.failureDetail ?? state.error ?? discarded.at(-1)?.reason ?? null,
        drafts:discarded.map(event=>({at:event.at,sha256:event.preparedArtifactHash,reason:event.reason})),reusedParts:null,
        calls:affected.length,outputTokens:affected.length && affected.every(c=>Number.isFinite(c.usage?.output_tokens))?affected.reduce((s,c)=>s+c.usage.output_tokens,0):null}:null};
  }).sort((a,b)=>(a.nextPlanAcceptedAt ?? Infinity)-(b.nextPlanAcceptedAt ?? Infinity));
}
