import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {upcomingIntentActor} from '../src/contracts/chapter.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {currentChapter} from '../src/world/chapters.ts';
import {WorldStore,face} from '../src/world/store.ts';
import {inReach} from '../content/seed/regions.ts';

const [sourceRuntime,saveFile,jobId]=process.argv.slice(2);
if(!sourceRuntime || !saveFile || !jobId) throw Error('用法 node --import tsx tests/replay-upcoming-intent.mjs <原运行目录> <存档> <任务编号>');
const save=JSON.parse(await readFile(saveFile,'utf8'));
const tmp=path.resolve(tmpdir());
const runtime=await mkdtemp(path.join(tmp,'riverside-intent-replay-'));
try {
  for(const dir of ['author-usage','generation-controls','journeys','observations','offer-decisions','offers','packages'])
    await cp(path.join(sourceRuntime,dir),path.join(runtime,dir),{recursive:true});
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_AUTHOR_MAX_CALLS:'0'});
  const {authorUsage}=await import('../src/server/author-usage.mjs');
  const {offersFor,packageFile}=await import('../src/server/packages.mjs');
  const server=await import('../src/server/journeys.mjs');
  const target={worldId:save.worldId,branchId:save.branchId};
  const obsDir=path.join(runtime,'observations',target.worldId,target.branchId);
  const readJSON=async root=>JSON.parse(await readFile(root,'utf8'));
  const readState=()=>readJSON(path.join(runtime,'journeys',jobId,'state.json'));
  const original=await readState();
  const latest=await readJSON(path.join(obsDir,'latest.json'));
  assert.equal(original.stage,'stale');
  assert.deepEqual(original.request.target,target);
  assert.equal(latest.snapshotStateRevision,save.stateRevision);
  assert.equal(latest.snapshotEventSeq,save.eventSeq);
  const usage=authorUsage(target);
  await usage.ready;
  const beforeUsage=usage.snapshot();
  assert.equal(beforeUsage.exhausted,true);
  const beforeOffers=await offersFor(target);
  await server.restoreJobs();
  const snapshot={...latest,schemaVersion:2,target,events:[],playing:false,observedAt:Date.now(),
    ancestry:save.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),
    requestedUpcomingPlan:save.upcomingPlan.selectedAtEventId};
  delete snapshot.buildId;
  await server.playerActivity(snapshot,save.buildId);
  let published;
  const limit=performance.now()+15000;
  do {
    published=await readState();
    if(published.stage==='published') break;
    await wait(25);
  } while(performance.now()<limit);
  assert.equal(published.stage,'published',published.replanUpcoming);
  assert.equal(published.production.requestId,original.production.requestId);
  assert.equal(published.production.unitId,original.production.unitId);
  assert.deepEqual(published.authorBasis,original.authorBasis);
  assert.deepEqual(published.attempts,original.attempts);
  assert.deepEqual(usage.snapshot(),beforeUsage);
  assert.ok(published.production.budget.productionBudgetUsedMs>=original.production.budget.productionBudgetUsedMs);
  assert.equal(published.production.budget.approvedProductionLimitMs,original.production.budget.approvedProductionLimitMs);
  const reads=published.candidate.readPredicates.filter(read=>read.kind==='intent' && read.actorId===upcomingIntentActor);
  assert.ok(reads.length && reads.every(read=>read.eventId===save.upcomingPlan.bindingEventId));
  assert.ok(published.candidate.causeEventIds.includes(save.upcomingPlan.selectedAtEventId));
  assert.ok(published.candidate.causeEventIds.includes(save.upcomingPlan.parentResultEventId));
  const offers=await offersFor(target,true);
  assert.equal(offers.length,beforeOffers.length+1);
  const offer=offers.find(value=>value.contentHash===published.hash);
  assert.ok(offer);
  await server.playerActivity({...snapshot,observedAt:Date.now()},save.buildId);
  assert.equal((await readState()).hash,published.hash);
  assert.deepEqual(await offersFor(target,true),offers);
  const load=async hash=>{
    const descriptor=await checkDescriptor(JSON.parse(await packageFile(hash,'descriptor.json')),hash);
    return checkPayload(descriptor,new Map(await Promise.all(descriptor.payloadFiles.map(async({path:entry})=>
      [entry,await packageFile(hash,entry)]))));
  };
  const {state,catalog}=await restoreWorld(save,save.buildId,load), events=[];
  const world=new WorldStore(state,catalog,async (_before,_after,batch)=>events.push(...batch));
  const pack=await load(published.hash), previousPosition=structuredClone(world.state.player);
  const activation=await world.activate(pack,async()=>{},offer);
  assert.equal(activation.phase,'active',activation.message);
  assert.equal((await world.activate(pack,async()=>{},offer)).phase,'active');
  assert.deepEqual(world.state.player,previousPosition);
  assert.equal(events.filter(event=>event.kind==='package_activated').length,1);
  assert.equal(currentChapter(world.state).rootEventId,save.upcomingPlan.bindingEventId);
  const entrance=world.catalog.locate(pack.descriptor.manifest.attachment.anchorId), current=world.state.player.region;
  assert.equal(entrance?.region.id,current);
  const steps=world.catalog.route(current,world.state.player,tile=>inReach(tile,entrance.place),world.catalog.get(current).exits);
  assert.ok(steps,'下一站入口应在现场可以抵达');
  for(const tile of steps) assert.equal(await world.perform(draft=>draft.step(face(draft.state.player,tile))),true);
  assert.equal((await world.perform(draft=>draft.takePassage(pack.region.id))).ok,true);
  assert.ok(events.some(event=>event.kind==='region_entered' && event.payload.to===pack.region.id));
  console.log(JSON.stringify({target,jobId,requestId:published.production.requestId,unitId:published.production.unitId,
    buildId:save.buildId,recovery:published.upcomingIntentRecovery,hash:published.hash,map:pack.region.name,entered:pack.region.id,
    attempts:published.attempts.length,activationEvents:events.filter(event=>event.kind==='package_activated').length,
    authorCallsBefore:beforeUsage.calls,authorCallsAfter:usage.snapshot().calls,allowedNewCalls:0,
    availableProductionLimitMs:published.production.budget.approvedProductionLimitMs,
    chargedBeforeMs:original.production.budget.productionBudgetUsedMs,chargedAfterMs:published.production.budget.productionBudgetUsedMs},null,2));
} finally {
  if(path.dirname(runtime)===tmp && path.basename(runtime).startsWith('riverside-intent-replay-'))
    await rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
