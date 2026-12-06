import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {currentChapter} from '../src/world/chapters.ts';
import {authorExperiences,authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';
import {forkWorld} from '../src/world/versions.ts';

async function until(read,accept,description) {
  const limit=performance.now()+15000;
  let last;
  do {
    last=await read();
    if(accept(last)) return last;
    await wait(20);
  } while(performance.now()<limit);
  assert.fail(`${description}\n${JSON.stringify(last)}`);
}

test('下一站私有准备跨重启保留预算，改意隔离旧稿，晋升引用真实结果',async t=>{
  const root=path.resolve(tmpdir());
  const runtime=await mkdtemp(path.join(root,'riverside-upcoming-'));
  t.after(()=>rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
  t.mock.method(Date,'now',Date.now.bind(Date));
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',
    RIVERSIDE_MOCK_MS:'30',RIVERSIDE_CONTENT_DEADLINE_MS:'3500'});
  let server=await import('../src/server/journeys.mjs');
  const {receiveActions}=await import('../src/server/observations.mjs');
  const {offersFor,packageFile}=await import('../src/server/packages.mjs');
  await server.restoreJobs();
  const build='test', seed=newAdventure(build);
  seed.whitebriar.victory=seed.branchId+':1';
  const events=[];
  const world=new WorldStore(seed,undefined,async (_before,_after,appended)=>{
    events.push(...appended.map(e=>({...e,recordedAt:Date.now()})));
  });
  const ivy=world.catalog.locate(white.ivy).place;
  Object.assign(seed.player,{x:ivy.x,y:ivy.y+1});
  const target={worldId:seed.worldId,branchId:seed.branchId};
  const sent=new Set();
  const pulse=async (playing=true,duplicate=false)=>{
    const s=world.state,c=world.catalog;
    const pending=events.filter(e=>duplicate || !sent.has(e.eventId));
    if(pending.length) {
      const ack=await receiveActions({target,afterEventSeq:0,throughEventSeq:s.eventSeq,events:pending});
      assert.deepEqual(ack.rejected,[]);
      for(const eventId of [...ack.acceptedEventIds,...ack.duplicateEventIds]) sent.add(eventId);
    }
    const {experiences,resolvedHashes,installedPlay}=authorExperiences(s,c);
    return server.playerActivity({target,schemaVersion:2,events:[],ancestry:[],installedPlay,playing,
      observedAt:Date.now(),snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,
      requestedUpcomingPlan:s.upcomingPlan?.selectedAtEventId,
      worldSummary:{world:authorWorld(s,c),region:c.get(s.player.region).name,quest:'available',donated:0,
        position:{x:s.player.x,y:s.player.y},gameTick:s.gameTick,known:[],leads:[],candidateFacts:factsForCandidate(s,c),
        upcomingPlan:s.upcomingPlan,experiences,resolvedHashes}},build);
  };
  const durable=id=>readFile(path.join(runtime,'journeys',id,'state.json'),'utf8').then(JSON.parse);
  const content=async hash=>{
    const descriptor=await checkDescriptor(JSON.parse(await packageFile(hash,'descriptor.json')),hash);
    return checkPayload(descriptor,new Map(await Promise.all(descriptor.payloadFiles.map(async({path:entry})=>
      [entry,await packageFile(hash,entry)]))));
  };
  const awaitUpcoming=(status)=>until(()=>server.directorFor(target).upcomingPlan,
    value=>value?.status===status,'下一站应变为 '+status);

  assert.equal((await world.perform(d=>d.chooseFirstStop('到旧哨所找送粮人'))).ok,true);
  const parent=currentChapter(world.state);
  await pulse();
  const first=await until(()=>server.directorFor(target).latest,job=>job?.stage==='published','先接入当前章');
  const initialPack=await content(first.hash);
  assert.equal((await world.activate(initialPack,async()=>{})).phase,'active');
  const activeCount=world.state.activePackages.length;
  const ledger=structuredClone(world.state.promiseLedger);
  await pulse();

  const music='去旅店听一场乐队演出';
  assert.equal((await world.perform(d=>d.reserveUpcomingPlan(music,white.ivy))).ok,true);
  const chosen=world.state.upcomingPlan;
  assert.equal((await world.perform(d=>d.reserveUpcomingPlan(music,white.ivy))).ok,true);
  assert.equal(world.state.upcomingPlan.selectedAtEventId,chosen.selectedAtEventId);
  assert.deepEqual(currentChapter(world.state),parent);
  assert.deepEqual(world.state.promiseLedger,ledger);
  await pulse(false);
  const ready=await awaitUpcoming('prepared');
  const privateJob=await until(()=>durable(ready.jobId),job=>job.stage==='prepared','私有准备应持久化');
  assert.deepEqual((await offersFor(target)).map(o=>o.contentHash),[first.hash]);
  await assert.rejects(packageFile(privateJob.prepared.contentHash,'descriptor.json'),{code:'ENOENT'});
  assert.equal(server.directorFor(target).recent.length,1);
  assert.equal(ready.generation.hash,undefined);
  assert.equal(ready.generation.name,undefined);
  assert.equal(world.state.activePackages.length,activeCount);
  assert.equal(events.filter(e=>e.kind==='package_activated').length,1);

  const originalTime=Date.now.bind(Date);
  t.mock.method(Date,'now',()=>originalTime()+8000);
  server=await import('../src/server/journeys.mjs?upcoming-restart');
  await server.restoreJobs();
  await pulse(false,true);
  const reopened=await awaitUpcoming('prepared');
  assert.equal(reopened.jobId,ready.jobId);
  assert.equal(reopened.generation.budget.productionBudgetUsedMs,privateJob.production.budget.productionBudgetUsedMs);
  assert.equal(reopened.generation.requestId,privateJob.production.requestId);
  assert.equal(reopened.generation.unitId,privateJob.production.unitId);
  const fork=forkWorld(world.state);
  assert.notEqual(fork.upcomingPlan.branchId,chosen.branchId);
  assert.equal(fork.upcomingPlan.selectedAtEventId,chosen.selectedAtEventId);
  assert.deepEqual(await offersFor({worldId:fork.worldId,branchId:fork.branchId}),[]);

  const mystery='查清到底是谁动了粮袋';
  assert.equal((await world.perform(d=>d.reserveUpcomingPlan(mystery,white.ivy))).ok,true);
  assert.equal(world.state.upcomingPlan.revision,chosen.revision+1);
  await pulse(false,true);
  const replacement=await awaitUpcoming('prepared');
  assert.notEqual(replacement.jobId,ready.jobId);
  assert.equal((await durable(ready.jobId)).stage,'cancelled');
  assert.equal((await offersFor(target)).length,1);

  const abandoned=await world.perform(d=>d.chapterDecision('abandon'));
  assert.equal(abandoned.ok,true);
  const ended=currentChapter(world.state);
  assert.equal(ended.result.state,'abandoned');
  assert.equal((await world.perform(d=>d.requestUpcomingDeparture())).ok,true);
  const binding=world.state.upcomingPlan;
  assert.equal((await world.perform(d=>d.requestUpcomingDeparture())).ok,true);
  assert.equal(world.state.upcomingPlan.departureEventId,binding.departureEventId);
  await pulse(false,true);
  const job=await until(()=>durable(replacement.jobId),job=>job.stage==='published','当前有效的准备稿应晋升');
  assert.ok(job.times.authoring<events.find(e=>e.eventId===ended.result.eventId).recordedAt);
  assert.equal(job.times.demand,events.find(e=>e.eventId===binding.departureEventId).recordedAt);
  assert.equal(job.request.journey.rootEventId,binding.bindingEventId);
  assert.equal(job.request.upcomingBinding.parentResultEventId,ended.result.eventId);
  assert.ok(job.candidate.causeEventIds.includes(binding.selectedAtEventId));
  assert.ok(job.candidate.causeEventIds.includes(ended.result.eventId));
  assert.equal(job.production.requestId,replacement.generation.requestId);
  assert.equal(job.production.unitId,replacement.generation.unitId);
  assert.equal(job.attempts.length,1);
  const offer=(await offersFor(target,true)).find(o=>o.contentHash===job.hash);
  const pack=await content(job.hash);
  assert.equal(currentChapter(world.state).rootEventId,parent.rootEventId);
  const before=structuredClone(world.state.player);
  assert.equal((await world.activate(pack,async()=>{},offer)).phase,'active');
  assert.equal((await world.activate(pack,async()=>{},offer)).phase,'active');
  assert.equal(currentChapter(world.state).goal,mystery);
  assert.equal(world.state.upcomingPlan.status,'promoted');
  assert.deepEqual(world.state.player,before);
  assert.equal(world.state.activePackages.length,activeCount+1);
  assert.equal(events.filter(e=>e.kind==='package_activated').length,2);
  await pulse(false,true);
  assert.equal((await offersFor(target)).length,2);
});
