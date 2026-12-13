import test from 'node:test';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {readTrace} from '../scripts/continuity-trace.mjs';
import assert from 'node:assert/strict';
import {analyze,distribution} from '../scripts/continuity-report.mjs';
import {pressureExamples,bindingDelay} from '../scripts/continuity-pressure.mjs';

test('复审数据保留请求、实际应用和服务回告的区别，排除原话、凭据、会话及其他任务文本',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'river-measure-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const place=path.join(dir,'runtime','author-usage','world','branch');
  await mkdir(place,{recursive:true});
  const hidden='private-fixture';
  await writeFile(path.join(place,'call.json'),JSON.stringify({id:'a',turn:7,sessionId:hidden,body:hidden,
    runIdentity:{effortRequested:'medium',effortApplied:'medium',effortConfirmed:null,endpointIdentity:hidden},
    usage:{input_tokens:7,detail:hidden}}));
  const folder=path.join(dir,'runtime','journeys','job');
  await mkdir(folder,{recursive:true});
  await writeFile(path.join(folder,'state.json'),JSON.stringify({request:{journey:{goal:hidden}},attempts:[
    {number:1,token:hidden,storyReview:{issues:[{kind:'copy',excerpt:hidden}]}}]}));
  await writeFile(path.join(folder,'events.jsonl'),JSON.stringify({event:{kind:'accepted',at:5,order:'branch:3',text:hidden}})+'\n');
  const trace=await readTrace(dir);
  assert.ok(!JSON.stringify(trace).includes(hidden));
  assert.deepEqual(trace.calls,[{worldId:'world',branchId:'branch',id:'a',effortRequested:'medium',effortApplied:'medium',
    effortConfirmed:null,usage:{input_tokens:7}}]);
});

const base={worldId:'w',branchId:'a',order:'a:12',revision:1,planId:'p'};
const server=(kind,n,add={})=>({...base,kind,at:1000+n,tick:n,origin:1000,processRunId:'host',...add});
const client=(kind,n,add={})=>({...base,kind,at:1000+n,tick:n,origin:1000,run:'page',seq:n,...add});
function one(){
  const ready={preparedArtifactHash:'draft'};
  const events=[server('accepted',1),server('authoring',10),server('upcoming_prepared',20,ready),
    server('upcoming_binding',91,ready),server('upcoming_binding_deferred',92),server('upcoming_binding',96,ready),
    server('upcoming_binding_checked',98,{...ready,hash:'h',coastUse:{id:'bp',componentHash:'c'}}),
    server('staged',110,{contentHash:'h',hash:'h'})];
  const marks=[client('offerAccepted',0,{trigger:'e'}),client('departureDemand',60),client('parentResult',80),
    client('bindingReady',90),client('packageLoaded',122,{order:undefined,hash:'h'}),client('safeToActivate',126,{order:undefined,hash:'h'}),
    client('activated',128,{hash:'h'}),client('playable',130,{hash:'h'}),client('entered',133,{hash:'h'}),
    client('firstAction',160,{hash:'h'}),client('resolved',260)];
  const jobs=[{...base,stage:'published',hash:'h',events,attempts:[],jobId:'j'}];
  return {version:1,errors:[],until:1500,marks,jobs,plans:[{...base,jobId:'j',componentHash:'c',hash:'h',id:'bp',result:'activated'}],calls:[]};
}

test('8/5 仅作为压力输入，等待随实际入站滚动，最后接入不能省略',()=>{
  const p=pressureExamples();
  assert.deepEqual([p.zero,p.twoCold,p.strict,p.optimum].map(c=>[c.firstWait.n,c.firstWait.wait]),[[2,3],[2,3],[5,1],[7,2]]);
  assert.deepEqual(p.optimum.rows.slice(-2).map(r=>[r.finished,r.demand,r.entered,r.wait,r.total]),[[32,30,32,2,2],[40,37,40,3,5]]);
  assert.equal(p.strict.preheatLaneMinutes,16);
  assert.equal(p.local.wait,.25);assert.equal(p.blocked.wait,4.25);
  assert.equal(bindingDelay({demand:6,facts:10}).netWait,.25);
  assert.deepEqual(p.capacityExamples.map(s=>Number(s.stationsPerHour.toFixed(2))),[7.5,15,12,10.91,8]);
});

test('要走时已备稿，仍有剧情门槛和最后打包。曝光、入场、首次操作和重发分别处理',()=>{
  const a=one();
  a.marks.push(client('departureDemand',78),{...a.marks[1]},client('leadShown',0,{run:'earlier',order:'a:1',trigger:'e'}));
  const r=analyze(a),line=r.rows[0];
  assert.equal(r.clocks.redeliveries,1);assert.equal(r.all.repeatedButtons,1);
  assert.equal(r.all.demand,1);assert.equal(line.waitMs,70);assert.equal(line.netWaitMs,50);
  assert.equal(line.entryToActionMs,27);assert.equal(line.time.leadShown,1000);
  assert.equal(r.all.coverage.privateAtDemand,1);assert.equal(r.all.coverage.pathAtDemand,0);
  assert.equal(r.privateChecks.inspected,1);assert.equal(r.privateChecks.deferred,1);assert.equal(r.privateChecks.compatible,1);
  assert.equal(r.delivered,1);assert.equal(r.blueprints.reused,1);
  a.plans[0].componentHash='wrong';
  assert.equal(analyze(a).blueprints.reused,0);
  a.marks=a.marks.filter(m=>m.kind!=='safeToActivate');
  assert.equal(analyze(a).delivered,0);
});

test('读档后同样的话以及别的包不能填补旧缺口，未通路样本截止在自己的观察终点',()=>{
  const d=one(),b={branchId:'b',order:'a:12'};
  d.marks.push(client('departureDemand',240,b),client('playable',251,{...b,hash:'another'}));
  d.cutoffs=[{worldId:'w',branchId:'b',at:1410}];
  const other=analyze(d);
  assert.equal(other.all.demand,2);assert.equal(other.all.pending,1);
  assert.deepEqual(other.all.censoredMs.values,[170]);assert.equal(other.all.waitMs.missing,1);
  d.marks.push(client('superseded',244,b));assert.deepEqual(analyze(d).all.censoredMs.values,[4]);
  d.marks.pop();d.marks.push(client('loadFailed',285,b));assert.equal(analyze(d).all.failed,1);
  d.marks.pop();d.marks.push(client('interrupted',286,b));assert.equal(analyze(d).all.interrupted,1);
});

test('早到的稿件不等于零成本，未请求保留未知，坏时钟不给零等待',()=>{
  const d=one();
  d.marks=d.marks.filter(m=>m.kind!=='departureDemand');
  assert.equal(analyze(d).all.demand,0);assert.equal(analyze(d).rows[0].waitMs,null);
  d.marks.push(client('departureDemand',131));
  assert.equal(analyze(d).rows[0].waitMs,0);assert.equal(analyze(d).rows[0].voluntaryStayMs,1);
  d.marks.push(client('departureDemand',40,{run:'reboot',origin:400}));
  const bad=analyze(d);
  assert.equal(bad.rows[0].waitMs,null);assert.ok(bad.clocks.drift.length);
  assert.equal(bad.all.unknownClock,1);
  assert.deepEqual(distribution([4,1,3,2,null]),{n:4,missing:1,mean:2.5,p50:2,p90:4,p95:4,values:[1,2,3,4]});
});

test('可走必须有同一个版本的登记和激活，旧哈希、单独加载和未来的激活不补空值',()=>{
  for(const change of [
    t=>t.marks=t.marks.filter(m=>m.kind!=='activated'),
    t=>t.jobs[0].events=t.jobs[0].events.filter(m=>m.kind!=='staged'),
    t=>Object.assign(t.marks.find(m=>m.kind==='activated'),{hash:'another'}),
    t=>Object.assign(t.marks.find(m=>m.kind==='activated'),{tick:131}),
    t=>Object.assign(t.marks.find(m=>m.kind==='departureDemand'),{hash:'old'})]){
    const t=one();change(t);const r=analyze(t);
    assert.equal(r.delivered,0);assert.equal(r.rows[0].waitMs,null);
    assert.equal(r.all.coverage.pathAtDemand,0);
  }
});

test('只对同一页的入站至结章计算分项时间，选台词不算动手',()=>{
  const d=one(),counters={field:5,dialogue:50,instrument:15,menu:4,tutorial:21,readback:6,wait:80};
  d.marks.find(m=>m.kind==='entered').screens=counters;
  const done=d.marks.find(m=>m.kind==='resolved');
  done.screens={...counters,field:30,menu:24,wait:95,instrument:54};
  for(const [i,activity]of [{kind:'reply',mode:'manual',handsOn:false},{kind:'rub',mode:'manual',handsOn:true},
    {kind:'balance',mode:'assisted',handsOn:true},{kind:'ship',mode:'skipped',handsOn:false}].entries())
    d.marks.push(client('operation',170+i,{hash:'h',activity}));
  const r=analyze(d);
  assert.deepEqual(r.operations,{manual:1,assisted:1,skipped:1,reply:1,unknown:0});
  assert.equal(r.rows[0].screenMs.foregroundPlay,64);
  assert.equal(r.rows[0].screenMs.outside,28);
  assert.deepEqual(r.screenMs.menu.values,[20]);
  for(const [field,delta] of [[59,-1],[57,1],[58,0]]) {
    done.screens.field=field;
    const sample=analyze(d);
    assert.equal(sample.rows[0].screenMs.outside,null);
    assert.equal(sample.rows[0].screenMs.roundingResidual,delta);
    assert.equal(sample.screenMs.outside.missing,1);
    assert.deepEqual(sample.clocks.errors,[]);
  }
  done.screens.field=30;
  done.run='next';assert.equal(analyze(d).rows[0].screenMs,null);
  done.run='page';done.screens.menu=999;
  assert.equal(analyze(d).rows[0].screenMs,null);
  assert.ok(analyze(d).clocks.errors.some(e=>e.label==='screen totals'));
});

test('失败留稿与已确定无法复用的损耗分列',()=>{
  const d=one();
  for(const [id,retainedDraft]of [['f',false],['t',true]]){
    d.jobs.push({...base,jobId:id,order:'a:'+id,events:[],attempts:[],stage:'failed',retainedDraft});
    d.calls.push({jobId:id,id,purpose:'author',usage:{input_tokens:4}});
  }
  const cost=analyze(d).costs.tokens.input_tokens;
  assert.equal(cost.unusedAtCutoff,8);assert.equal(cost.discarded,4);assert.equal(cost.failedRetained,4);
  assert.equal(cost.discardedFraction,null);
});
test('账单按回执去重，保留废稿和空白用量，预热、缓存、推理分别列',()=>{
  const t=one();
  t.jobs.push({...base,order:'a:4',jobId:'k',events:[],attempts:[],stage:'cancelled'});
  const call=(id,jobId,tokens)=>({id,jobId,purpose:jobId?'author':'prepare',stage:'completed',usage:{input_tokens:tokens,cached_input_tokens:4}});
  t.calls=[call('a',null,12),call('b','j',22),call('c','k',10),call('c','k',10),{id:'d',stage:'not_submitted'}];
  const totals=analyze(t).costs;
  assert.equal(totals.calls.observed,3);assert.equal(totals.notSubmitted,1);
  assert.equal(totals.tokens.input_tokens.observed,44);assert.equal(totals.tokens.input_tokens.warmup,12);
  assert.equal(totals.tokens.input_tokens.perPlayable,44);assert.equal(totals.tokens.input_tokens.discardedFraction,10/44);
  assert.equal(totals.tokens.output_tokens.perPlayable,null);assert.equal(totals.tokens.output_tokens.missing,3);
  assert.equal(totals.tokens.cached_input_tokens.observed,12);
});
