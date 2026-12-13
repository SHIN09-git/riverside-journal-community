import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {voyage} from './fixtures/coastal-voyage.mjs';
import {chapterInvitation,currentChapter} from '../src/world/chapters.ts';
import {forkWorld} from '../src/world/versions.ts';
import {tideLog} from '../src/server/coast-scenes.mjs';
import {coastGoals} from '../src/contracts/coast.ts';

const runtime=await mkdtemp(path.join(tmpdir(),'riverside-coast-'));
test.after(async()=>{if(!process.env.RIVERSIDE_KEEP_TEST_DATA)await rm(runtime,{recursive:true,force:true,maxRetries:6,retryDelay:100});else console.log(runtime);});
Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'10'});
const {verifiedConsent,selectedUpcoming}=await import('../src/server/upcoming-plans.mjs');
const {observationsFor}=await import('../src/server/observations.mjs');
const server=await import('../src/server/journeys.mjs');await server.restoreJobs();

test('海边小笺只能在真实操作后就地留下一份，不会引出预约或改变已有承诺',async()=>{
  const v=await voyage(server),s=()=>v.world.state;
  await v.initial();
  const r=v.current(),spot=r.places.find(p=>p.id.endsWith('/baker'));
  const moves=[1,8,2,0,9];
  const add=(hash,m=moves)=>v.world.perform(w=>w.leavePostcard(spot.id,hash,m,
    {kind:'card-oven',handsOn:true,steps:5,mode:'manual',elapsedMs:3000}));
  await v.walk(q=>Math.abs(spot.x-q.x)+Math.abs(spot.y-q.y)===1);
  assert.equal((await add(r.contentHash)).ok,false);
  await v.play({},'baker');await v.answer();await v.choose('baker');
  const before=structuredClone(s());
  assert.equal((await add(r.contentHash.slice(1))).ok,false);
  assert.equal((await add(r.contentHash,[0,1])).ok,false);
  assert.deepEqual(s(),before);
  const results=await Promise.all([add(r.contentHash),add(r.contentHash)]);
  assert.equal(results.filter(q=>q.ok).length,1);
  const stamp=s().readingRecords['postcard:'+r.id];
  assert.deepEqual(stamp.postcard,{version:1,stop:'oven',moves});
  for(const key of ['player','shortTrip','upcomingPlan','facts','decisions','experienceLedger','chapters','intentEvents'])
    assert.deepEqual(s()[key],before[key]);
  assert.equal(s().eventSeq,before.eventSeq+1);
  await v.pulse();
  await v.play();await v.enter(await v.activate());
  assert.equal(s().shortTrip.visits.length,1);
  assert.equal((await add(r.contentHash)).ok,false);
});
const shelf=v=>readFile(path.join(runtime,'blueprints',v.target.worldId,v.target.branchId,'single.json'),'utf8')
  .then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;});
test('同档五站，玩家只签发一份愿望，在窗边和冰场接受两次邀请',async()=>{
  const v=await voyage(server),s=()=>v.world.state;
  const t=()=>s().shortTrip,p=()=>s().upcomingPlan;
  await v.initial();
  assert.equal(v.here().id,'mix');
  assert.equal(chapterInvitation(s(),v.world.catalog),undefined);
  await v.play({},'baker');
  assert.equal(chapterInvitation(s(),v.world.catalog)?.trip,'echo');
  await v.answer();
  assert.equal(t().visits.length,0);
  assert.equal(p().words,coastGoals.reef);
  await v.released('prepared');
  const first=(await shelf(v)).active;
  assert.equal(first.basis.stop,'ice');assert.equal(first.basis.authorCalls,0);
  assert.equal(first.basis.issuerHash,v.current().contentHash);
  assert.equal((await v.offers()).length,1);
  await v.play();
  assert.equal(p().status,'binding');
  const reef=await v.activate();
  assert.equal(t().visits.length,0);
  await v.enter(reef);
  assert.equal((await shelf(v)).assignedTo,p().selectedAtEventId);
  assert.equal(t().visits.length,1);
  assert.equal(p().source,'derived-trip');
  assert.equal(p().words,coastGoals.ice);
  await v.released('prepared');
  await v.play();
  const ice=await v.activate();
  assert.equal(t().visits.length,1);
  await v.enter(ice);
  assert.equal(t().state,'arrived');assert.equal(t().visits.length,2);
  const used=await shelf(v);
  assert.equal(used.active,undefined);
  assert.equal(used.history[0].result,'activated');
  assert.equal(used.history[0].componentHash,first.componentHash);
  assert.equal(used.history[0].hash,v.current().contentHash);
  assert.ok(v.current().episode.moments.some(n=>n.id==='weave'));
  await v.choose('scarf');
  await v.answer();
  await v.released('prepared');
  await v.play();
  await v.enter(await v.activate());
  assert.equal(t().consent.key,'troupe');assert.equal(t().visits.length,1);
  await v.released('prepared');
  await v.play({audience:1});
  await v.enter(await v.activate());
  assert.equal(t().state,'arrived');
  assert.ok(v.current().places.some(p=>p.name==='后排的小满'));
  await v.play();
  assert.equal(currentChapter(s()).result.state,'completed');
  assert.equal(s().activePackages.length,5);
  assert.equal(v.events.filter(e=>e.kind==='upcoming_plan_selected' && e.origin==='player').length,2);
  assert.equal(v.events.filter(e=>e.kind==='upcoming_plan_derived' && e.origin==='system').length,2);
  assert.equal(v.status().total,5);
  assert.equal((await shelf(v)).history.filter(h=>h.result==='activated').length,2);
});

async function toWindow(picks={}) {
  const v=await voyage(server);
  await v.initial();await v.play(picks,'baker');
  return v;
}
async function toReef(follow=true,picks={}) {
  const v=await toWindow(picks);
  await v.answer(follow);await v.released('prepared');
  await v.play(picks);await v.enter(await v.activate());
  return v;
}
test('只约珊瑚城，不备远稿。临时接下第二站，只听一场也不会替我教观众或约末站',async()=>{
  const v=await toReef(false,{mix:1,baker:1,heat:1,wrap:1});
  assert.equal(v.world.state.shortTrip,undefined);
  assert.equal(await shelf(v),undefined);
  assert.equal(v.world.state.upcomingPlan.status,'promoted');
  assert.match(v.current().episode.moments.find(n=>n.id==='guess').text,/葱薯卷/);
  await v.choose('tablet');await v.answer(false);
  await v.released('prepared');
  await v.play({guess:1,order:1,choice:1});
  assert.ok(!v.current().places.some(p=>p.name.includes('阿汐')));
  await v.enter(await v.activate());
  assert.ok(v.current().episode.moments.every(n=>n.id!=='start'));
  assert.doesNotMatch(JSON.stringify(v.current().episode),/阿汐|白贝|获准|双人滑/);
  assert.ok(v.current().episode.moments.find(n=>n.id==='resolve').choices[0].outcome===tideLog.answer);
  await v.choose('scarf');await v.answer(false);
  await v.released('prepared');await v.play({choose:1,return:1});
  await v.enter(await v.activate());
  assert.ok(v.current().episode.moments.every(n=>!n.id.startsWith('teach')));
  await v.play({audience:1,water:1});
  assert.equal(v.world.state.shortTrip,undefined);
  assert.equal(v.world.state.activePackages.length,4);
  assert.equal(v.status().total,4);
  assert.equal(await shelf(v),undefined);
  assert.equal(v.events.filter(e=>e.kind==='upcoming_plan_derived').length,0);
});
test('回档同一点换猜想、先后取证、开门但谢绝公开，旧分支不带入新许可',async()=>{
  const main=await toReef(),branch=observationsFor(main.target);
  const saved=structuredClone(main.world.state),catalog=main.world.catalog;
  const raw=main.events.find(e=>e.payload.consent);
  assert.ok(verifiedConsent(branch,raw));
  for(const alter of [{origin:'system'},{payload:{...raw.payload,consent:{...raw.payload.consent,revision:27}}}])
    assert.equal(verifiedConsent(branch,{...raw,...alter}),undefined);
  await main.released('prepared');
  await main.play();
  assert.ok(main.current().places.some(p=>p.name.includes('阿汐')));
  const firstLedger=main.current().episode.changes.filter(p=>p.kind==='evidence');
  await main.enter(await main.activate());
  assert.ok(main.current().episode.moments.some(n=>n.id==='start'));
  await main.play({choose:1});
  assert.ok(main.events.find(e=>e.payload.nodeId==='return'));
  assert.ok(!main.events.find(e=>e.payload.nodeId==='bow'));
  const sub=await voyage(server,forkWorld(saved),catalog);
  await sub.pulse();
  assert.equal(sub.world.state.shortTrip.visits.length,1);
  assert.ok(!sub.current().places.some(p=>p.name.includes('阿汐')));
  assert.deepEqual(firstLedger,sub.current().episode.changes.filter(p=>p.kind==='evidence'));
  await sub.released('prepared');
  await sub.play({guess:1,order:1,permission:1});
  await sub.enter(await sub.activate());
  assert.ok(sub.current().episode.moments.every(n=>n.id!=='start'));
  assert.doesNotMatch(JSON.stringify(sub.current().episode),/阿汐|白贝|获准|双人滑/);
  await sub.play({choose:0});
  for(const v of [main,sub]){
    assert.equal(v.events.find(e=>e.payload.nodeId==='resolve').text,tideLog.answer);
    assert.equal(v.world.state.shortTrip.visits.length,2);
    assert.equal(v.world.state.shortTrip.state,'arrived');
  }
  assert.equal(main.events.filter(e=>e.kind==='upcoming_plan_derived').length,1);
  assert.equal(sub.events.filter(e=>e.kind==='upcoming_plan_derived').length,0);
  assert.equal(sub.status().total,1);
});

test('退出、在路引里换方向和放下父章都要撤销额外写作，迟到内容不能复活',async()=>{
  for(const kind of ['leave','replace','abandon']){
    const v=await toWindow();
    await v.answer();
    const before=await v.released('prepared');
    const past=v.world.state.upcomingPlan;
    if(kind==='leave')await v.act(w=>w.leaveTrip());
    else if(kind==='replace')await v.act(w=>w.reserveUpcomingPlan('去沙漠找绿洲',past.anchorId));
    else await v.act(w=>w.chapterDecision('abandon'));
    await v.pulse();
    assert.notEqual(v.world.state.shortTrip.state,'active');
    assert.ok(!selectedUpcoming(observationsFor(v.target))?.plan.derived);
    assert.ok(!(await shelf(v)).active);
    assert.equal((await shelf(v)).history.at(-1).result,'discarded');
    assert.equal((await v.durable(before.id)).stage,'cancelled');
    if(kind!=='abandon') {
      await v.act(w=>w.reserveUpcomingPlan(coastGoals.reef,past.anchorId));
      const now=v.world.state.upcomingPlan;
      assert.notEqual(now.selectedAtEventId,past.selectedAtEventId);
      assert.ok(now.revision>past.revision);
      await v.act(w=>w.reserveUpcomingPlan(coastGoals.reef,past.anchorId));
      assert.equal(v.world.state.upcomingPlan.revision,now.revision);
      await v.pulse();await v.released('prepared');
      await v.act(w=>w.cancelUpcomingPlan());await v.pulse();
    }
    assert.equal((await v.offers()).length,1);
    assert.equal(v.world.state.activePackages.length,1);
  }
});
test('先把面包做完再答复，走新章的意图路径。载入后回档不会消耗额外一站',async()=>{
  const v=await toWindow();
  const {link}=chapterInvitation(v.world.state,v.world.catalog);
  await v.act(w=>w.noteInvitation(link.triggerEventId,'seen'));
  await v.act(w=>w.noteInvitation(link.triggerEventId,'later'));
  await v.play();
  assert.equal(v.status().total,1);
  await v.act(w=>w.acceptInvitation(link.triggerEventId,undefined,true));
  assert.equal(v.events.at(-1).kind,'intent_expressed');
  assert.ok(!v.world.state.upcomingPlan);
  await v.pulse();
  const reef=await v.activate();
  await v.enter(reef);await v.released('prepared');await v.play({choice:1});
  const ice=await v.activate();
  const sub=await voyage(server,forkWorld(v.world.state),v.world.catalog);
  assert.equal(sub.world.state.shortTrip.visits.length,1);
  await sub.enter(ice);
  await sub.pulse();
  assert.equal(sub.world.state.shortTrip.state,'arrived');
  assert.equal(sub.world.state.shortTrip.visits.length,2);
  assert.equal(sub.events.filter(e=>e.kind==='upcoming_plan_derived').length,0);
  assert.equal(sub.status().total,0);
});
test('撤掉远稿或自动续约时，手工单站照常工作',async t=>{
  t.after(()=>{delete process.env.RIVERSIDE_BLUEPRINTS;delete process.env.RIVERSIDE_TRIPS;});
  process.env.RIVERSIDE_BLUEPRINTS='off';
  const v=await toReef();
  assert.equal(await shelf(v),undefined);
  await v.released('prepared');await v.play();
  await v.enter(await v.activate());
  assert.equal(v.world.state.shortTrip.state,'arrived');
  assert.ok(v.current().episode.moments.some(n=>n.id==='weave'));
  process.env.RIVERSIDE_TRIPS='off';
  v.world.allowTrips=false;
  await v.choose('scarf');
  const {link}=chapterInvitation(v.world.state,v.world.catalog);
  await v.act(w=>w.noteInvitation(link.triggerEventId,'seen'));
  assert.ok(!(await v.world.perform(w=>w.acceptInvitation(link.triggerEventId,undefined,true))).ok);
  await v.answer(false);await v.released('prepared');await v.play();
  await v.enter(await v.activate());
  assert.equal(v.current().episode.moments.some(n=>n.id.startsWith('teach')),false);
});
