import {after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {white} from '../src/contracts/whitebriar.ts';
import {simulation,eventually} from './fixtures/continuous-game.mjs';

const runtime=await fs.mkdtemp(path.join(tmpdir(),'river-link-'));
Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',
  RIVERSIDE_MOCK_MS:'20',RIVERSIDE_LOCAL_BINDING:'independent'});
const server=await import('../src/server/journeys.mjs');
const {generationClock}=await import('../src/server/generation-budget.mjs');
await server.restoreJobs();
after(async()=>fs.rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:100}));

const log=async id=>(await fs.readFile(path.join(runtime,'journeys',id,'events.jsonl'),'utf8'))
  .trim().split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x).event.kind);
async function order(){
  const sim=await simulation(server);
  await sim.open();
  await sim.act(d=>d.reserveUpcomingPlan('去旅店听一场乐队演出',white.ivy));
  await sim.pulse();
  const {upcomingPlan:{jobId:id}}=await eventually(sim.status,s=>s.upcomingPlan?.status==='prepared','没有私稿');
  const read=()=>sim.durable(id);
  const prepared=await eventually(read,j=>j.stage==='prepared','草稿未落盘');
  await sim.act(d=>d.chapterDecision('abandon'));
  return {...sim,id,read,prepared};
}
// Stop only at a real draft read. All branch, budget and publication decisions
// run unmodified, including the second check immediately before registration.
async function atRead(t,s,page) {
  const gate=Promise.withResolvers(),fsRead=fs.readFile;
  let hits=0;
  const spy=t.mock.method(fs,'readFile',async (file,...args)=>{
    if(String(file).includes(s.id)&&path.basename(file)==='prepared.json'&&++hits===1)await gate.promise;
    return fsRead(file,...args);
  });
  syncBuiltinESMExports();
  t.after(()=>{gate.resolve();spy.mock.restore();syncBuiltinESMExports();});
  await s.pulse(page);
  await eventually(()=>hits,n=>n===1,'没有开始验证私稿');
  return ()=>gate.resolve();
}
async function delivered(s) {
  const j=await eventually(s.read,j=>j.stage==='published','没有发布');
  assert.equal(j.production.budget.settledUnits.length,1);
  assert.equal(j.attempts.length,s.prepared.attempts.length);
  assert.equal((await s.offers()).filter(o=>o.contentHash===j.hash).length,1);
  assert.equal((await log(s.id)).filter(k=>k==='staged').length,1);
  assert.equal(s.world.state.activePackages.length,1);
  return j;
}

test('撤回私稿必须等写入完成才确认，落盘失败后重发仍能撤回',async t=>{
  const s=await order();
  await s.act(d=>d.cancelUpcomingPlan());
  const write=fs.writeFile,entered=Promise.withResolvers(),release=Promise.withResolvers();
  let attempts=0;
  const spy=t.mock.method(fs,'writeFile',async (file,data,...args)=>{
    if(path.dirname(String(file))===path.join(runtime,'journeys',s.id) &&
       /^state\..+\.tmp$/.test(path.basename(file)) && JSON.parse(data).stage==='cancelled'){
      if(++attempts===1){
        entered.resolve();
        await release.promise;
        throw Object.assign(Error('test volume full'),{code:'ENOSPC'});
      }
    }
    return write(file,data,...args);
  });
  syncBuiltinESMExports();
  t.after(()=>{release.resolve();spy.mock.restore();syncBuiltinESMExports();});
  const request=s.pulse();
  try {
    assert.equal(await Promise.race([entered.promise.then(()=>true),request.then(()=>false)]),true);
    assert.equal((await s.read()).stage,'prepared');
  } finally { release.resolve(); }
  await assert.rejects(request,{code:'ENOSPC'});
  await s.pulse();
  assert.equal((await s.read()).stage,'cancelled');
  await s.pulse();
  assert.equal(attempts,2);
  assert.equal((await log(s.id)).filter(k=>k==='cancelled').length,1);
});
test('核对中撤回，再选同一行字。迟到的旧版本不能接通',async t=>{
  const s=await order(),release=await atRead(t,s);
  await s.act(d=>d.cancelUpcomingPlan());await s.pulse();
  release();
  await eventually(s.read,j=>j.stage==='cancelled','旧稿应取消');
  await sleep(100);assert.equal((await s.offers()).length,1);
  assert.equal((await s.read()).production.budget.settledUnits.length,0);
  assert.ok(!(await log(s.id)).includes('staged'));
  const words=s.prepared.request.upcoming.words??'去旅店听一场乐队演出';
  await s.act(d=>d.beginChapter(words,undefined,undefined,false,white.ivy));
  await s.pulse();
  const fresh=await eventually(s.status,v=>v.latest?.stage==='published' && v.latest.id!==s.id && v.latest.hash!==s.world.state.activePackages[0].contentHash,'新决定未单独登记');
  assert.notEqual(fresh.latest.id,s.id);
  assert.equal((await s.offers()).length,2);
});
test('校验中改变快照并暂停，原稿留在本地，恢复后重验一次',async t=>{
  const s=await order(),release=await atRead(t,s);
  await s.act(d=>d.setDirectorPaused(true));await s.pulse();
  release();
  const deferred=await eventually(s.read,j=>j.stage==='prepared','快照已变，应该推迟');
  assert.equal(deferred.prepared.artifact.sha256,s.prepared.prepared.artifact.sha256);
  await sleep(80);assert.equal((await s.offers()).length,1);
  await s.act(d=>d.setDirectorPaused(false));
  await s.pulse();
  await delivered(s);
  const trace=await log(s.id);
  assert.equal(trace.filter(k=>k==='upcoming_binding').length,2);
  assert.equal(trace.filter(k=>k==='upcoming_binding_deferred').length,1);
});
test('离线途中到达的答复与旧心跳不能放行私稿，另一页回来后沿用同一尝试',async t=>{
  const s=await order();
  const page={target:s.target,clientId:crypto.randomUUID()};
  server.authorPageEvent(page);
  const stale=Date.now(),release=await atRead(t,s,{clientId:page.clientId});
  server.authorPageEvent(page,true);
  release();
  await eventually(s.read,j=>j.stage==='prepared','掉线后应退回私稿');
  await s.pulse({clientId:page.clientId,observedAt:stale});
  await sleep(60);
  assert.equal((await s.offers()).length,1);
  const reentry={...page,clientId:crypto.randomUUID()};
  server.authorPageEvent(reentry);
  await sleep(45);
  assert.equal((await s.read()).stage,'prepared','新页面还没有可用快照');
  await s.pulse({clientId:reentry.clientId});
  const linked=await delivered(s);
  assert.equal(linked.production.requestId,s.prepared.production.requestId);
  assert.equal((await log(s.id)).filter(k=>k==='upcoming_binding_deferred').length,1);
  server.authorPageEvent(reentry,true);
});
test('登记失败不空转，显式恢复只重试本地投递',async t=>{
  const s=await order();
  const write=fs.writeFile;
  let blocked=0;
  const spy=t.mock.method(fs,'writeFile',async (file,...args)=>{
    if(String(file).includes(path.sep+'offers'+path.sep+s.target.worldId+path.sep)){
      blocked++;throw Object.assign(Error('test volume full'),{code:'ENOSPC'});
    }
    return write(file,...args);
  });
  syncBuiltinESMExports();
  t.after(()=>{spy.mock.restore();syncBuiltinESMExports();});
  await s.pulse();
  const fail=await eventually(s.read,j=>j.stage==='failed','登记异常应可恢复');
  assert.equal(fail.prepared.artifact.sha256,s.prepared.prepared.artifact.sha256);
  for(let i=0;i<4;i++)await s.pulse();
  assert.equal(blocked,1);
  spy.mock.restore();syncBuiltinESMExports();
  await server.resumeJourney({...s.target,jobId:s.id});
  await delivered(s);
});
test('绑定核对中耗尽时间，补充预算之前绝不发布，作者次数用完仍可本地恢复',async t=>{
  const s=await order();
  const original=generationClock.monotonic;
  let advance=0;
  const clock=t.mock.method(generationClock,'monotonic',()=>original()+advance);
  const release=await atRead(t,s);
  advance=s.prepared.production.budget.approvedProductionLimitMs+1;
  release();
  const j=await eventually(s.read,j=>j.stage==='timed_out','预算应该耗尽');
  assert.equal(j.prepared.artifact.sha256,s.prepared.prepared.artifact.sha256);
  assert.equal(j.production.budget.settledUnits.length,0);
  clock.mock.restore();await s.pulse();
  assert.equal((await s.offers()).length,1);
  const {authorUsage}=await import('../src/server/author-usage.mjs');
  await authorUsage(s.target).ready;
  process.env.RIVERSIDE_AUTHOR_MAX_CALLS='0';
  t.after(()=>{delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS;});
  await server.resumeJourney({...s.target,jobId:s.id,extensionMs:30000});
  await delivered(s);
});
