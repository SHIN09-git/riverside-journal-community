import test from 'node:test';
import assert from 'node:assert/strict';
import {syncBuiltinESMExports} from 'node:module';
import timers from 'node:timers/promises';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {white} from '../src/contracts/whitebriar.ts';
import {simulation,eventually} from './fixtures/continuous-game.mjs';

test('另一世界停在作者请求中，已备好的路引可在本地核验并只登记一次',async t=>{
  const runtime=await mkdtemp(path.join(tmpdir(),'river-local-'));
  const baseline=process.env.RIVERSIDE_MEASURE_BASELINE==='1',events=[];
  const mark=(step,meta)=>events.push({step,ms:Math.round(performance.now()-begin),...meta});
  const begin=performance.now();
  const gate=Promise.withResolvers(),sleep=timers.setTimeout;
  let writing=false;
  const hold=81919;
  // Only replace this test's mock author delay. No callback in the scheduler is stubbed.
  const timer=t.mock.method(timers,'setTimeout',async function(ms,...args){
    if(ms!==hold)return sleep(ms,...args);
    writing=true;mark('B.started');
    await gate.promise;writing=false;mark('B.released');
  });
  syncBuiltinESMExports();
  t.after(async()=>{
    gate.resolve();
    timer.mock.restore();syncBuiltinESMExports();
    if(process.env.RIVERSIDE_TEST_ART)await writeFile(path.join(process.env.RIVERSIDE_TEST_ART,'binding.json'),JSON.stringify({baseline,events},null,2));
    await rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  });
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'18'});
  const server=await import('../src/server/journeys.mjs');await server.restoreJobs();
  const a=await simulation(server),b=await simulation(server);
  await a.open();
  await a.act(d=>d.reserveUpcomingPlan('去旅店听一场乐队演出',white.ivy));
  await a.pulse();
  const {upcomingPlan:job}=await eventually(a.status,s=>s.upcomingPlan?.status==='prepared','A 未完成私稿');
  const first=await eventually(()=>a.durable(job.jobId),j=>j.stage==='prepared','未保存私稿');
  mark('A.prepared',{attempts:first.attempts.length});assert.equal((await a.offers()).length,1);
  process.env.RIVERSIDE_MOCK_MS=String(hold);
  await b.act(d=>d.chooseFirstStop('到旧哨所找送粮人'));await b.pulse();
  await eventually(()=>writing,v=>v,'B 没有开始写作');
  process.env.RIVERSIDE_MOCK_MS='18';
  await a.act(d=>d.chapterDecision('abandon'));await a.act(d=>d.setDirectorPaused(true));
  await a.pulse();await sleep(70);
  assert.equal((await a.durable(job.jobId)).stage,'prepared','暂停时不得晋升');
  await a.act(d=>d.setDirectorPaused(false));
  mark('A.bindingReady');
  await a.pulse();
  await Promise.all(Array.from({length:9},()=>a.pulse()));
  const read=()=>a.durable(job.jobId);
  if(baseline){
    await sleep(450);
    const stage=(await read()).stage;
    mark('A.whileBheld',{stage});assert.equal(stage,'prepared');
    gate.resolve();
  }
  const linked=await eventually(read,j=>j.stage==='published','世界 A 不应等待 B 释放作者',5000);
  mark('A.published',{writing,attempts:linked.attempts.length,settled:linked.production.budget.settledUnits.length});
  assert.equal(writing,!baseline);assert.equal(linked.attempts.length,first.attempts.length);
  assert.equal(linked.production.budget.settledUnits.length,1);
  const offers=(await a.offers()).filter(o=>o.contentHash===linked.hash);
  assert.equal(offers.length,1);assert.equal(a.world.state.activePackages.length,1);
  const pack=await a.content(linked.hash);
  for(let i=0;i<2;i++)assert.equal((await a.world.activate(pack,async()=>{},offers[0])).phase,'active');
  assert.equal(a.world.state.activePackages.length,2);
  assert.equal(a.events.filter(e=>e.kind==='package_activated').length,2);
  mark('A.activated',{writing});
  gate.resolve();await eventually(b.status,s=>s.latest?.stage==='published','B 应正常恢复');
  console.log(JSON.stringify(events));
});
