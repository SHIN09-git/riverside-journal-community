// This cache has no offer, job, actor, commitment or world writer. Its
// only reusable payload is a verified local floor plan and activity slots.
import path from 'node:path';
import {mkdir,readFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {coastGoals} from '../contracts/coast.ts';
import {coastSite} from './coast-sites.mjs';
import {tideLog} from './coast-scenes.mjs';
import {eventFor,observedFacts} from './candidates.mjs';
import {verifiedConsent,selectedUpcoming} from './upcoming-plans.mjs';
import {atomicGenerationJSON,hashJSON} from './generation-recovery.mjs';
import {runtimeDir} from './local.mjs';

const cache=new WeakMap();
// Only immutable, locally constructed plans enter this set. Recheck external
// data once on read and again at adoption. Ordinary movement needn't rebuild it.
const verifiedPlans=new WeakSet();
const enabled=()=>process.env.RIVERSIDE_BLUEPRINTS!=='off' && process.env.RIVERSIDE_TRIPS!=='off';
const slots={
  ice:{unknown:['permission','performance'],options:[['echo','clockwork'],['echo','circle','weave','curtain']]},
  stage:{unknown:['taughtRow','participation'],options:[['beacon','echo'],['clockwork','echo'],['call','answer']]}
};
const shelf=({worldId,branchId})=>path.join(runtimeDir,'blueprints',worldId,branchId,'single.json');
function trace(branch){
  const summary=branch.latest.worldSummary;
  const trip=summary.shortTrip,chapter=summary.world.chapter;
  if(trip?.state!=='active'||trip.branchId!==branch.target.branchId||trip.endedBy||!chapter||
      chapter.result && chapter.result.state!=='completed')return;
  const consent=eventFor(branch,trip.acceptedAt),term=verifiedConsent(branch,consent);
  if(!term || !isDeepStrictEqual(trip.consent,consent.payload.consent))return;
  const order=selectedUpcoming(branch),owner=chapter.orderedBy??chapter.intentEventId;
  const parked=!trip.visits.length && (order?.selection.eventId===trip.acceptedAt||
    owner===trip.acceptedAt && chapter.goal===coastGoals[term.first]);
  const near=trip.visits.length===1 && order?.plan.derived?.consentId===trip.acceptedAt && order.plan.words===coastGoals[term.last];
  if(!parked&&!near)return;
  const seen=eventFor(branch,trip.consent.seenEventId);
  const basis={version:1,...branch.target,build:branch.latest.buildId,issuerHash:seen.payload.contentHash,
    consentId:trip.acceptedAt,revision:trip.consent.revision,stop:term.last,through:term.through,
    root:seen.payload.parentIntentEventId,first:term.first,authorCalls:0};
  return {basis,parked,order:near?order.selection.eventId:undefined};
}
function planFor(basis) {
  const component=coastSite(basis.stop);
  const content={basis,componentHash:hashJSON(component),slots:slots[basis.stop],
    ...(basis.stop==='ice'&&{sealedTruthReference:hashJSON(tideLog)})};
  const plan={...content,id:hashJSON(content),component};
  verifiedPlans.add(plan);
  return plan;
}

async function update(branch,jobs) {
  if(!branch.latest||branch.conflict||branch.latestPlanDecisionSeq>branch.latest.snapshotEventSeq)return;
  const file=shelf(branch.target);
  const live=enabled() && trace(branch);
  let state=cache.get(branch);
  if(!state) {
    // Read only this world's own file. Forks may independently replan from
    // witnessed events but cannot inherit a blueprint from the old future.
    const raw=await readFile(file,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;});
    let data;
    try{data=raw && JSON.parse(raw);}catch{ /* A damaged local optimization cannot block play. */ }
    state={version:1,history:[],...(data?.version===1&&Array.isArray(data.history)&&{...data})};
    cache.set(branch,state);
  }
  if(!live&&!state.active)return;
  const active=state.active;
  const snapshot=branch.latest;
  const prepared=live && active && isDeepStrictEqual(active.basis,live.basis) &&
    (verifiedPlans.has(active)||isDeepStrictEqual(active,planFor(live.basis)));
  if(prepared){
    verifiedPlans.add(active);
    if(state.assignedTo===live.order)return;
  }
  const next={...state,history:[...state.history]};
  if(prepared&&live.order&&!next.assignedTo)next.assignedTo=live.order;
  if(active && (!prepared || next.assignedTo && next.assignedTo!==live.order)) {
    const used=jobs.find(j=>j.stage==='published' && j.request.coastProof?.id===active.id &&
      j.request.upcoming?.selectedAtEventId===next.assignedTo && j.coastUse?.componentHash===active.componentHash &&
      Object.values(observedFacts(branch).packages).includes(j.hash));
    next.history.push({id:active.id,at:Date.now(),order:next.assignedTo,componentHash:active.componentHash,
      result:used?'activated':'discarded',...(used&&{hash:used.hash,jobId:used.id})});
    delete next.active;delete next.assignedTo;delete next.createdAt;
  }
  if(!next.active && live?.parked && branch.fresh() && branch.playing &&
    !snapshot.worldSummary.world.chapter.paused && process.env.RIVERSIDE_AUTONOMY!=='off'){
    const plan=planFor(live.basis);
    if(!next.history.some(h=>h.id===plan.id)) {
      next.active=plan;
      next.createdAt=Date.now();
    }
  }
  if(isDeepStrictEqual(state,next))return;
  await mkdir(path.dirname(file),{recursive:true});
  await atomicGenerationJSON(file,next);
  cache.set(branch,next);
}

export function reconcileBlueprint(branch,jobs) {
  return branch.enqueue(()=>update(branch,jobs)).catch(error=>{
    cache.delete(branch);
    console.warn('跳过本地远期草图',error.code??error.name);
  });
}
export function applyBlueprint(branch,request) {
  if(!enabled()||!request.upcoming)return;
  const state=cache.get(branch),a=state?.active;
  if(!a || state.assignedTo!==request.upcoming.selectedAtEventId || coastGoals[a.basis.stop]!==request.journey.goal)return;
  const live=trace(branch);
  if(!live || live.order!==state.assignedTo || !isDeepStrictEqual(a,planFor(live.basis)))return;
  request.coastLayout=structuredClone(a.component);
  request.coastProof={version:1,id:a.id,componentHash:a.componentHash};
}

export function adoptedComponent(initial,request,draft){
  const proof=initial.coastProof;
  if(!proof || !isDeepStrictEqual(request.coastProof,proof))return;
  const {width,height,ground,patches,props}=draft.episode.site;
  const componentHash=hashJSON({width,height,ground,patches,props});
  if(componentHash===proof.componentHash)return {id:proof.id,componentHash};
}
