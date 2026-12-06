import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {WorldStore,newWorld,newAdventure,face} from '../src/world/store.ts';
import {authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {seedCatalog,distance,same} from '../content/seed/regions.ts';
import {white,firstStops} from '../src/contracts/whitebriar.ts';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {candidateProblem} from '../src/contracts/candidate.ts';

test('T06、T18 相关意向才令机会过时。公告不续写，链深与失败预算各自生效，独立行动仍可开新线', async t => {
  const temp=process.argv[2];
  if (!temp) {
    // A published job can still be writing its receipt when the assertions finish.
    const runtime=await mkdtemp(path.join(tmpdir(),'river-causality-'));
    const env={...process.env};
    delete env.NODE_TEST_CONTEXT;
    try {
      await promisify(execFile)(process.execPath,['--import','tsx',fileURLToPath(import.meta.url),runtime],
        {env,timeout:60_000,windowsHide:true});
    } catch(error) {
      assert.fail([error.stdout,error.stderr].filter(Boolean).join('\n') || error.message);
    } finally {
      await rm(runtime,{recursive:true,force:true});
    }
    return;
  }
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:temp,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'25'});
  const {playerActivity,directorFor,restoreJobs,confirmOffer,journeyEvent}=await import('../src/server/journeys.mjs');
  const {offersFor}=await import('../src/server/packages.mjs');
  const events=[];
  const w=new WorldStore(newWorld('test'),seedCatalog,async (_a,_b,items)=>events.push(...items));
  const target={worldId:w.state.worldId,branchId:w.state.branchId};
  const publish=async number=>{
    const deadline=Date.now()+15_000;
    let last;
    while(Date.now()<deadline){
      const j=directorFor(target).recent.find(j=>j.number===number);
      last=j?.stage ?? last;
      if(j && ['failed','timed_out','cancelled','superseded','budget_exhausted'].includes(j.stage))
        throw Error(j.stage+' '+(j.error ?? ''));
      if(j?.stage==='published') return j;
      await delay(30);
    }
    assert.fail('未收到第 '+number+' 轮的投递，最后状态 '+(last ?? '尚未受理'));
  };
  const observe=(playing=true)=>{const s=w.state;
    return playerActivity({schemaVersion:2,target,events:events.splice(0),snapshotStateRevision:s.stateRevision,
      snapshotEventSeq:s.eventSeq,observedAt:Date.now(),playing,worldSummary:{world:authorWorld(s,w.catalog),
        position:{x:s.player.x,y:s.player.y},region:w.catalog.get(s.player.region).name,quest:s.quest.stage,donated:s.facts.donated,
        known:[],leads:w.storyLeads(),gameTick:s.gameTick,candidateFacts:factsForCandidate(s,w.catalog),
        experiences:Object.values(s.experienceLedger??{})}},'test');
  };
  try {
    await restoreJobs();
    await w.perform(d=>d.chooseElder('reeds')); await observe();
    const first=await publish(1);
    const read=name=>readFile(path.join(temp,'packages',first.hash,name));
    const desc=await checkDescriptor(JSON.parse(await read('descriptor.json')),first.hash);
    const c=desc.manifest.candidate, pack=await checkPayload(desc,new Map(await Promise.all(desc.payloadFiles.map(async f=>[f.path,await read(f.path)]))));
    assert.ok(c.causeEventIds.includes(w.state.intentEvents['seed/town/elder']));
    const fork=new WorldStore(structuredClone(w.state),w.catalog,async()=>{});
    await fork.perform(d=>d.step('down'));
    assert.equal(candidateProblem(c,factsForCandidate(fork.state,fork.catalog)),undefined);
    await fork.perform(d=>d.step('up'));
    assert.equal((await fork.perform(d=>d.chooseElder('terraces',true))).ok,true);
    const [offer]=await offersFor(target,true);
    assert.equal((await fork.activate(pack,async()=>{},offer)).phase,'stale');
    assert.equal(fork.state.offerDecisions[first.hash].decision,'declined');
    assert.equal(fork.state.activePackages.length,0);
    await w.activate(pack,async()=>{},offer); await observe();
    await confirmOffer(w.state.offerDecisions[first.hash]);
    assert.equal(Object.keys(w.state.experienceLedger??{}).length,0);
    await delay(90); assert.equal(directorFor(target).total,1,'安装公告没有触发制作');
    process.env.RIVERSIDE_MAX_CHAIN_DEPTH='1';
    const approach=async id=>{
      const place=w.catalog.locate(id).place;
      for(const p of w.catalog.route('town',w.state.player,p=>distance(p,place)===1)) await w.perform(d=>d.step(face(d.state.player,p)));
    };
    await approach('seed/town/merchant');
    assert.ok((await w.perform(d=>d.trade('buy','grain'))).ok);
    const delayed=events.splice(0),trade=delayed.find(e=>e.kind==='goods_traded');
    assert.ok(trade);
    await approach('seed/town/elder');
    for(let i=0;i<13;i++) {
      assert.ok((await w.perform(d=>d.trackGoal(pack.region.id))).ok);
      assert.ok((await w.perform(d=>d.trackGoal(null))).ok);
    }
    assert.ok((await w.perform(d=>d.refuseOpportunity(pack.region.id,'water','seed/town/elder'))).ok);
    const refusal=events.find(e=>e.kind==='opportunity_declined');assert.ok(trade.eventSeq<refusal.eventSeq);
    await observe(); await delay(90); assert.equal(directorFor(target).total,1,'因果链深先到上限');
    assert.equal(directorFor(target).continuationNotice.reason,'depth');
    assert.equal(directorFor(target).continuationNotice.eventId,refusal.eventId);
    process.env.RIVERSIDE_MAX_CHAIN_DEPTH='3'; process.env.RIVERSIDE_CHAIN_ATTEMPTS='1';
    await observe(); await delay(90); assert.equal(directorFor(target).total,1,'首轮已用本链唯一一次尝试');
    assert.equal(directorFor(target).continuationNotice.reason,'attempts');
    // The earlier purchase arrives after the refusal and its newer snapshot.
    events.push(...delayed);
    await observe();
    const second=await publish(2);
    assert.equal(second.basis.eventId,trade.eventId);assert.equal(second.triggerEventId,trade.eventId);
    assert.equal(second.trigger.eventId,trade.eventId);
    const timing={target,kind:'ready',at:Date.now(),detail:second.hash,eventId:crypto.randomUUID()};
    assert.equal(await journeyEvent({...timing,target:{...target,branchId:crypto.randomUUID()}}),null);
    assert.ok((await journeyEvent(timing)).times.ready,'没有婆婆口信的自动创作也按本分支的内容哈希记录就绪');
    assert.deepEqual(w.state.activePackages.map(r=>r.contentHash),[first.hash]);
    const saved=JSON.parse(await readFile(path.join(temp,'journeys',second.id,'state.json'),'utf8'));
    assert.equal(saved.request.chainDepth,1);assert.equal(saved.request.chainRoot,trade.eventId);
    assert.deepEqual(saved.request.activity.clues.map(e=>e.eventId),[trade.eventId]);
    assert.ok(saved.request.activity.evidence.some(e=>e.eventId===refusal.eventId));
    assert.equal(saved.request.activity.causalEvents.length,24);
    assert.equal(saved.request.activity.causalEvents[0].eventId,trade.eventId);
    assert.ok(saved.request.activity.causalEvents.some(e=>e.eventId===refusal.eventId));
    assert.ok(saved.request.experiences.some(e=>e.state==='declined' && e.contentHash===first.hash));
    assert.equal(second.attempts.length,1);
    await observe(false);
    // Start the job with a fresh observation even when snapshot validation is slow.
    process.env.RIVERSIDE_OBSERVATION_MAX_AGE_MS='20000';
    process.env.RIVERSIDE_MOCK_MS='240';
    const freshEvents=[];
    const other=new WorldStore(newWorld('test'),seedCatalog,async(_a,_b,batch)=>freshEvents.push(...batch));
    const otherTarget={worldId:other.state.worldId,branchId:other.state.branchId};
    const confirm=(playing=true)=>{ const s=other.state;
      return playerActivity({schemaVersion:2,target:otherTarget,observedAt:Date.now(),playing,snapshotStateRevision:s.stateRevision,
        snapshotEventSeq:s.eventSeq,events:freshEvents.splice(0),worldSummary:{world:authorWorld(s,other.catalog),candidateFacts:factsForCandidate(s,other.catalog),
          position:{x:s.player.x,y:s.player.y},region:'河岸镇',quest:s.quest.stage,donated:0,known:[],leads:other.storyLeads(),gameTick:0}},'test'); };
    await other.perform(d=>d.chooseElder('terraces')); await confirm();
    for(let i=0;i<200 && directorFor(otherTarget).latest?.stage!=='running';i++) await delay(15);
    assert.equal(directorFor(otherTarget).latest?.stage,'running','先确认作者已经动笔，再测试观察过期');
    process.env.RIVERSIDE_OBSERVATION_MAX_AGE_MS='90';
    for(let i=0;i<200 && directorFor(otherTarget).latest?.stage!=='validating';i++) await delay(15);
    await delay(110);
    assert.equal(directorFor(otherTarget).latest.stage,'validating','上次观察过旧，暂缓发出');
    assert.deepEqual(await offersFor(otherTarget),[]);
    await other.perform(d=>d.step('down')); await confirm();
    for(let i=0;i<120 && !(await offersFor(otherTarget)).length;i++) {await confirm();await delay(20);}
    const [stillValid]=await offersFor(otherTarget,true);
    assert.ok(stillValid,'走动和新确认保留原候选');
    process.env.RIVERSIDE_AUTONOMY='off';
    await other.perform(d=>d.step('up')); await other.perform(d=>d.chooseElder('reeds',true)); await confirm();
    assert.equal(directorFor(otherTarget).latest.deliveryState,'cancel_pending_client_ack','已发表后改向，也必须等实际客户端');
    const [withdrawn]=await offersFor(otherTarget,true);
    assert.ok(withdrawn.withdrawalRequested);
    await confirmOffer(await other.perform(d=>d.decideWithdrawal(withdrawn,'已改为芦湾')));
    assert.equal(directorFor(otherTarget).latest.deliveryState,'declined');
    // Only the Whitebriar save remains active when the test widens freshness and chain limits again.
    await confirm(false);
    const priorJobCounts=[directorFor(target).total,directorFor(otherTarget).total];

    await t.test('白棘村只凭伊芙的明确约定铺第一站，到场行动后才接续，既有机会做完会释放容量',async()=>{
      Object.assign(process.env,{RIVERSIDE_AUTONOMY:'on',RIVERSIDE_OBSERVATION_MAX_AGE_MS:'10000',RIVERSIDE_MOCK_MS:'25',
        RIVERSIDE_PUBLIC_OPPORTUNITIES:'1',RIVERSIDE_MAX_CHAIN_DEPTH:'4',RIVERSIDE_CHAIN_ATTEMPTS:'8'});
      const initial=newAdventure('test'),recorded=[];
      initial.whitebriar.alarm=true;
      initial.whitebriar.soldiers.forEach(soldier=>{soldier.hp=0;});
      const game=new WorldStore(initial,seedCatalog,async(_a,_b,batch)=>recorded.push(...batch));
      const branch={worldId:game.state.worldId,branchId:game.state.branchId};
      const status=()=>directorFor(branch);
      const upload=()=>{const s=game.state;
        return playerActivity({schemaVersion:2,target:branch,events:recorded.splice(0),observedAt:Date.now(),playing:true,
          snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,worldSummary:{world:authorWorld(s,game.catalog),
            candidateFacts:factsForCandidate(s,game.catalog),region:game.catalog.get(s.player.region).name,
            position:{x:s.player.x,y:s.player.y},quest:s.quest.stage,donated:s.facts.donated,known:[],leads:game.storyLeads(),
            gameTick:s.gameTick,experiences:Object.values(s.experienceLedger ?? {})}},'test');
      };
      async function walk(goal) {
        const p=game.state.player,steps=game.catalog.route(p.region,p,goal);
        assert.ok(steps);
        for(const q of steps) assert.ok(await game.perform(d=>d.step(face(d.state.player,q))));
      }
      async function at(id) {
        const found=game.catalog.locate(id);
        assert.equal(found.region.id,game.state.player.region);
        await walk(p=>distance(p,found.place)===1);
      }
      async function published(number) {
        const deadline=performance.now()+10_000;
        const terminalFailures=['failed','superseded','capability_gap','asset_gap','cancelled','interrupted','timed_out','budget_exhausted'];
        while(performance.now()<deadline) {
          const job=status().recent.find(j=>j.number===number);
          if(terminalFailures.includes(job?.stage)) assert.fail(job.error ?? job.stage);
          if(job?.stage==='published') {
            const file=path.join(temp,'journeys',job.id,'package-receipt.json');
            const receipt=await readFile(file,'utf8').then(JSON.parse).catch(error=>{
              if(error.code==='ENOENT') return null;
              throw error;
            });
            if(receipt && receipt.contentHash===job.hash && receipt.stagedAt===job.times.published) return job;
          }
          await delay(100);
          await upload();
        }
        assert.fail(JSON.stringify(status().recent));
      }
      await at(white.mara);
      assert.ok((await game.perform(d=>d.whiteAction('sword',white.mara))).ok);
      await upload();await delay(90);
      assert.equal(status().total,0);
      await at(white.ivy);
      assert.ok((await game.perform(d=>d.chooseFirstStop(firstStops[0]))).ok);
      const intent=game.state.intentEvents[white.ivy];
      await upload();
      const firstStop=await published(1);
      assert.equal(firstStop.triggerEventId,intent);
      assert.equal(firstStop.story.origin,white.village);
      const text=JSON.parse(await readFile(path.join(temp,'journeys',firstStop.id,'player-text-1.json'),'utf8'));
      for(const field of ['name','arrival','episode.site.passage','episode.site.people[1].name',
        'episode.site.people[1].text','episode.playContract.localGoal','episode.moments[0].text',
        'episode.moments[0].reading.title','episode.moments[0].reading.paragraphs[0]',
        'episode.moments[0].choices[0].label','episode.moments[0].choices[0].outcome',
        'episode.moments[1].choices[0].witness.text','episode.changes[0].text'])
        assert.ok(text.some(line=>line.path===field && line.text),field);
      assert.ok(text.every(line=>!line.path.endsWith('.id')));

      const file=name=>readFile(path.join(temp,'packages',firstStop.hash,name));
      const descriptor=await checkDescriptor(JSON.parse(await file('descriptor.json')),firstStop.hash);
      assert.ok(descriptor.manifest.candidate.readPredicates.some(p=>p.kind==='intent' && p.actorId===white.ivy && p.eventId===intent));
      const firstPack=await checkPayload(descriptor,new Map(await Promise.all(descriptor.payloadFiles.map(async f=>[f.path,await file(f.path)]))));
      const [offered]=await offersFor(branch,true);
      assert.equal((await game.activate(firstPack,async()=>{},offered)).phase,'active');
      await confirmOffer(game.state.offerDecisions[firstStop.hash]);
      await upload();await delay(90);
      assert.equal(status().total,1,'安装完首站地图仍不能预写下一段');
      Object.assign(game.state.player,{region:white.pass,x:18,y:11});
      Object.assign(game.state.whitebriar.boss,{hp:2,pose:'stunned'});
      assert.ok((await game.perform(d=>d.attack(white.warden))).ok);
      const victory=game.state.whitebriar.victory;
      await upload();await delay(90);
      assert.equal(status().total,1,'开场决战不是首站内的行动');
      await at(white.gate);
      const siteId=firstPack.region.id;
      assert.ok((await game.perform(d=>d.takePassage(siteId))).ok);
      await upload();await delay(90);
      assert.equal(status().total,1,'玩家到站后还没有办事');
      await at(descriptor.manifest.packageId+'/board');
      assert.ok((await game.perform(d=>d.decide(siteId,'bounty',1))).ok);
      const startWork=recorded.find(e=>e.kind==='choice_committed').eventId;
      await upload();await delay(90);
      assert.equal(status().total,1,'只领木板还不能证明货桥已经走通');
      assert.ok(!status().pendingResponses?.includes(startWork));
      assert.equal(status().continuationNotice,undefined);
      await walk(p=>same(p,{x:15,y:8}));
      const result=recorded.find(e=>e.kind==='world_reacted' && e.payload.terminal);
      assert.ok(result);
      await upload();
      const nextStop=await published(2);
      assert.deepEqual(nextStop.responseEventIds,[result.eventId]);
      assert.ok(nextStop.deliveredCauseIds.includes(startWork));
      assert.equal(status().recent[0].responseState,'resolved');
      const request=JSON.parse(await readFile(path.join(temp,'journeys',nextStop.id,'state.json'),'utf8')).request;
      assert.equal(request.chainDepth,2);
      assert.equal(request.chainRoot,firstStop.chapterId);
      assert.equal(request.continuationBudget.remainingParts,2);
      assert.ok(request.activity.causalEvents.some(e=>e.eventId===intent));
      assert.ok(request.activity.causalEvents.some(e=>e.eventId===victory));
      await upload();await delay(90);
      assert.equal(status().total,2,'尚未实际参与接续机会，不能预写第三段');
      assert.deepEqual([directorFor(target).total,directorFor(otherTarget).total],priorJobCounts,'前两局都已离开，不会占用白棘村的调度队列');
    });
  } finally {process.env.RIVERSIDE_AUTONOMY='off';}
});
