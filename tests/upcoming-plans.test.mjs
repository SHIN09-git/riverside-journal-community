import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {register} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {currentChapter} from '../src/world/chapters.ts';
import {departureNote,nextStopPage} from '../src/client/upcoming-plan.ts';
import {authorExperiences,authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';
import {forkWorld} from '../src/world/versions.ts';

async function until(read,accept,description) {
  const limit=performance.now()+45000;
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
    RIVERSIDE_MOCK_MS:'30'});
  let server=await import('../src/server/journeys.mjs');
  const {receiveActions}=await import('../src/server/observations.mjs');
  const {offersFor,packCandidate,packageFile,publishBuilt}=await import('../src/server/packages.mjs');
  await server.restoreJobs();
  const build='test', seed=newAdventure(build);
  seed.whitebriar.victory=seed.branchId+':1';
  seed.player.hp=3;
  seed.player.bag.herb=1;
  const events=[];
  const world=new WorldStore(seed,undefined,async (_before,_after,appended)=>{
    events.push(...appended.map(e=>({...e,recordedAt:Date.now()})));
  });
  const ivy=world.catalog.locate(white.ivy).place;
  Object.assign(seed.player,{x:ivy.x,y:ivy.y+1});
  const target={worldId:seed.worldId,branchId:seed.branchId};
  const sent=new Set();
  const observation=(s,c,playing)=>{
    const {experiences,resolvedHashes,installedPlay}=authorExperiences(s,c);
    return {target:{worldId:s.worldId,branchId:s.branchId},schemaVersion:2,events:[],installedPlay,playing,
      ancestry:s.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),
      observedAt:Date.now(),snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,
      requestedUpcomingPlan:s.upcomingPlan?.selectedAtEventId,
      worldSummary:{world:authorWorld(s,c),region:c.get(s.player.region).name,quest:'available',donated:0,
        position:{x:s.player.x,y:s.player.y},gameTick:s.gameTick,known:[],leads:[],candidateFacts:factsForCandidate(s,c),
        upcomingPlan:s.upcomingPlan,experiences,resolvedHashes}};
  };
  const pulse=async (playing=true,duplicate=false)=>{
    const s=world.state;
    const pending=events.filter(e=>duplicate || !sent.has(e.eventId));
    if(pending.length) {
      const ack=await receiveActions({target,afterEventSeq:0,throughEventSeq:s.eventSeq,events:pending});
      assert.deepEqual(ack.rejected,[]);
      for(const eventId of [...ack.acceptedEventIds,...ack.duplicateEventIds]) sent.add(eventId);
    }
    return server.playerActivity(observation(s,world.catalog,playing),build);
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
  assert.equal(departureNote(world.state,world.catalog),undefined);
  assert.equal((await world.perform(d=>d.reserveUpcomingPlan('假借尚未见到的现场线索',white.ivy,'accepted-early-lead'))).ok,false);
  assert.equal((await world.perform(d=>d.reserveUpcomingPlan(music,white.ivy))).ok,true);
  assert.equal(world.state.upcomingPlan.selectedAtEventId,chosen.selectedAtEventId);
  assert.deepEqual(currentChapter(world.state),parent);
  assert.deepEqual(world.state.promiseLedger,ledger);
  const {authorUsage}=await import('../src/server/author-usage.mjs');
  await authorUsage(target).ready;
  const previousCallLimit=process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
  process.env.RIVERSIDE_AUTHOR_MAX_CALLS='0';
  try {
    await pulse(false);
    const limited=server.directorFor(target).upcomingPlan;
    assert.equal(limited.status,'budget_exhausted');
    assert.equal(limited.jobId,undefined);
    assert.equal(world.state.upcomingPlan.selectedAtEventId,chosen.selectedAtEventId);
  } finally {
    if(previousCallLimit===undefined) delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
    else process.env.RIVERSIDE_AUTHOR_MAX_CALLS=previousCallLimit;
  }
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
  const privateDwell=privateJob.production.budget.approvedProductionLimitMs+2000;
  t.mock.method(Date,'now',()=>originalTime()+privateDwell);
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
  const forkObservation=observation(fork,world.catalog,false);
  await server.playerActivity(forkObservation,build);
  const forkReady=await until(()=>server.directorFor(forkObservation.target).upcomingPlan,
    value=>value?.status==='prepared','旧档新分支应独立准备');
  assert.notEqual(forkReady.generation.requestId,ready.generation.requestId);
  assert.deepEqual(await offersFor(forkObservation.target),[]);

  const mystery='查清到底是谁动了粮袋';
  assert.equal((await world.perform(d=>d.reserveUpcomingPlan(mystery,white.ivy))).ok,true);
  assert.equal(world.state.upcomingPlan.revision,chosen.revision+1);
  await pulse(false,true);
  const replacement=await awaitUpcoming('prepared');
  const replacementDraft=await until(()=>durable(replacement.jobId),job=>job.stage==='prepared','新打算应持久化');
  assert.notEqual(replacement.jobId,ready.jobId);
  assert.equal((await durable(ready.jobId)).stage,'cancelled');
  assert.equal((await offersFor(target)).length,1);

  const abandoned=await world.perform(d=>d.chapterDecision('abandon'));
  assert.equal(abandoned.ok,true);
  const ended=currentChapter(world.state);
  assert.equal(ended.result.state,'abandoned');
  for(const state of ['completed','abandoned','failed']) {
    const after=structuredClone(world.state);
    const result=currentChapter(after).result;
    result.state=state;
    delete result.nextGoals;
    for(const status of [undefined,'cancelled']) {
      after.upcomingPlan=status?{...world.state.upcomingPlan,status}:undefined;
      const page=nextStopPage(after,world.catalog,undefined,white.ivy);
      assert.match(page,/id="chapter-intent"/);
      assert.ok(page.includes('data-origin="'+white.ivy+'"'));
      assert.match(page,/定下新目标/);
      assert.doesNotMatch(page,/upcoming-save|upcoming-retry/);
    }
  }
  assert.doesNotMatch(nextStopPage(world.state,world.catalog),/chapter-custom/,'正在接入的路引不能被普通表单误替换');
  const note=departureNote(world.state,world.catalog);
  assert.equal(note.canAsk,true);
  assert.ok(note.location.includes('木桥村'));
  assert.match(nextStopPage(world.state,world.catalog),/我现在想出发/);
  const failed={...world.state.upcomingPlan,status:'failed',generation:{canResume:true,canRecheck:true}};
  const failedPage=nextStopPage(world.state,world.catalog,failed);
    assert.match(nextStopPage(world.state,world.catalog,{...failed,generation:{canResume:true,finalReview:true}}),/修正文字，再审一次/);
  for(const label of ['用新版重新检查原稿','另选去处','撤回这份路引']) assert.ok(failedPage.includes(label));
  assert.ok(!nextStopPage(world.state,world.catalog,{...failed,revision:failed.revision-1}).includes('upcoming-retry'));
  assert.ok(!nextStopPage(world.state,world.catalog,{...failed,generation:{...failed.generation,budget:{remainingProductionMs:0}}}).includes('upcoming-retry'));
  const reading={canResume:true,retryReading:true,budget:{remainingProductionMs:0,initialLimitMs:60000}};
  const extra=nextStopPage(world.state,world.catalog,{...failed,generation:reading});
  assert.match(extra,/upcoming-extend/);
  assert.match(extra,/追加 60 秒，只重试审读/);
  assert.doesNotMatch(extra,/upcoming-retry/);
  assert.ok(!failedPage.includes('我现在想出发'));
  assert.equal((await world.perform(d=>d.requestUpcomingDeparture())).ok,true);
  assert.equal(departureNote(world.state,world.catalog).canAsk,false);
  assert.doesNotMatch(nextStopPage(world.state,world.catalog),/我现在想出发/);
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

  await t.test('晋升写入投递后服务退出，恢复保持同一地图与请求',async()=>{
    const bindingCheckpoint={...replacementDraft,stage:'binding',binding:{request:job.request,candidate:job.candidate,
      play:job.play,buildId:job.buildId,hash:job.hash,name:job.name,arrival:job.arrival}};
    await writeFile(path.join(runtime,'journeys',job.id,'state.json'),JSON.stringify(bindingCheckpoint));
    server=await import('../src/server/journeys.mjs?upcoming-offer-recovery');
    await server.restoreJobs();
    const recovered=await durable(job.id);
    assert.equal(recovered.stage,'published');
    assert.equal(recovered.hash,offer.contentHash);
    assert.equal(recovered.production.requestId,job.production.requestId);
    assert.equal(recovered.production.budget.settledUnits.length,1);
    assert.equal((await offersFor(target)).length,2);
  });

  await t.test('已消耗的草药使旧稿失效，同一请求按最新事实重拟',async()=>{
    const {scenarios,launchAuthor}=await import('./fixtures/generation-production-author.mjs');
    const records=[], replan=Promise.withResolvers();
    launchAuthor.current={...launchAuthor.current,route:'mock'};
    scenarios.set(target.worldId,{turns:0,async write({request,feedback}) {
      const anchor=request.journey.anchorId, hasHerb=request.planningFacts.resources.herb>0;
      records.push({hasHerb,feedback});
      if(!hasHerb) await replan.promise;
      return {name:'渡亭的草药簿',english:'The Herbal Ledger',arrival:'渡亭账簿翻到了草药一栏。',
        possibility:'旅人打算核对渡亭所记的草药。',basisIndex:0,episode:{anchor,site:null,
          playContract:{purpose:'discovery',localGoal:'核对渡亭的草药簿',factsUsed:[],intentEventRefs:[],promises:[],
            chapterEnds:[{nodeId:'inspect',choiceIndex:0}]},
          moments:[{id:'inspect',on:'choice',at:anchor,tile:null,text:hasHerb?'拿草药样本和草药簿比一比。':'册里画着草药的叶脉，可以据图核对。',
            choices:[{label:hasHerb?'请人留样并核对记录':'依照图样核对记录',outcome:'亭里的人给账簿加了一条校记。',
              pay:hasHerb?{item:'herb',amount:1}:null,gain:null,next:null,open:false,land:null,visitor:null,
              witness:{at:anchor,text:'渡亭的草药簿已经补上校记。'}}]}]}};
    }});
    register('./fixtures/recovery-loader.mjs',import.meta.url,{data:'./generation-production-author.mjs'});
    server=await import('../src/server/journeys.mjs?upcoming-runtime-facts');
    await server.restoreJobs();
    assert.equal((await world.perform(d=>d.reserveUpcomingPlan('去渡亭核对草药簿',white.ivy))).ok,true);
    await pulse(false,true);
    const staged=await awaitUpcoming('prepared');
    const beforeUse=await until(()=>durable(staged.jobId),value=>value.stage==='prepared','要用草药的稿应先准备好');
    assert.ok(beforeUse.candidate.readPredicates.some(p=>p.kind==='resource-at-least' && p.item==='herb'));
    assert.equal((await world.perform(d=>d.use('herb'))).ok,true);
    await pulse(false,true);
    assert.equal(server.directorFor(target).upcomingPlan.status,'prepared');
    assert.equal((await world.perform(d=>d.chapterDecision('abandon'))).ok,true);
    assert.equal((await world.perform(d=>d.requestUpcomingDeparture())).ok,true);
    await pulse(false,true);
    try {
      const waiting=await awaitUpcoming('preparing');
      assert.equal(waiting.generation.hash,undefined);
      assert.equal((await offersFor(target)).length,2);
      assert.equal(currentChapter(world.state).result.state,'abandoned');
    } finally { replan.resolve(); }
    const latest=await until(()=>durable(staged.jobId),value=>value.stage==='published','已按消耗后的物资重拟');
    assert.deepEqual(records.map(r=>r.hasHerb),[true,false]);
    assert.match(records[1].feedback,/最新已发生的事实/);
    assert.equal(latest.attempts[1].parentAttemptId,latest.attempts[0].token);
    assert.equal(latest.request.planningFacts.resources.herb,0);
    assert.ok(!latest.candidate.readPredicates.some(p=>p.kind==='resource-at-least' && p.item==='herb'));
    assert.equal(latest.production.requestId,beforeUse.production.requestId);
    assert.equal(latest.production.unitId,beforeUse.production.unitId);
    assert.ok(latest.production.budget.productionBudgetUsedMs>=beforeUse.production.budget.productionBudgetUsedMs);
    assert.equal((await offersFor(target)).length,3);
    assert.equal(world.state.player.bag.herb,0);

    const candidateDir=path.join(runtime,'journeys',latest.id,'binding-'+latest.attempt);
    const manifestPath=path.join(candidateDir,'manifest.json');
    const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
    await writeFile(manifestPath,JSON.stringify({...manifest,version:'1.0.1'}));
    const uncommitted=await packCandidate(candidateDir,target,build);
    const uncommittedHash=path.basename(uncommitted);
    await assert.rejects(publishBuilt(uncommitted,()=>{},{check(){throw Error('世界版本已更新');},done(){assert.fail('不得登记');}}),/世界版本已更新/);
    assert.equal(await packageFile(uncommittedHash,'descriptor.json'),undefined);
    assert.equal(await packageFile(uncommittedHash,'regions/scene.json'),undefined);
    assert.equal((await offersFor(target)).length,3);

    const oldChapter=currentChapter(world.state);
    const late=(await offersFor(target,true)).find(entry=>entry.contentHash===latest.hash);
    assert.equal((await world.perform(d=>d.cancelUpcomingPlan())).ok,true);
    assert.equal((await world.activate(await content(latest.hash),async()=>{},late)).phase,'stale');
    assert.deepEqual(currentChapter(world.state),oldChapter);
    assert.equal(world.state.activePackages.length,activeCount+1);
    await pulse(false,true);
    await until(async()=>await offersFor(target,true),offers=>offers.find(o=>o.contentHash===late.contentHash)?.withdrawalRequested,
      '服务收到撤回后应撤销尚未接入的投递');
    await until(()=>durable(latest.id),value=>value.deliveryState==='cancel_pending_client_ack','撤回状态应持久化');
    const receipt=await server.confirmOffer(world.state.offerDecisions[late.contentHash]);
    assert.equal(receipt.decision,'declined');
  });
});
