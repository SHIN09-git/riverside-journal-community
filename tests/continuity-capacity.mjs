// Paired local engine runs. Timeouts here only stop a broken test. No model,
// game install, saves or user runtime are touched.
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir,mkdtemp,writeFile,readFile,readdir} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {coastGoals} from '../src/contracts/coast.ts';
import {trialTrips} from '../src/contracts/field-trial.ts';
import {currentChapter} from '../src/world/chapters.ts';
import {routeTo} from '../src/world/navigation.ts';
import {voyage} from './fixtures/coastal-voyage.mjs';
import {simulation,eventually} from './fixtures/continuous-game.mjs';
import {pressureExamples} from '../scripts/continuity-pressure.mjs';
import {distribution} from '../scripts/continuity-report.mjs';

const base=path.resolve(process.env.RIVERSIDE_TEST_ART??'output/capacity');
await mkdir(base,{recursive:true});
const runtime=await mkdtemp(path.join(base,'engine-'));
const latency=95,otherLatency=335;
Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',
  RIVERSIDE_MOCK_MS:String(latency),RIVERSIDE_TRIPS:'on'});
const server=await import('../src/server/journeys.mjs');
await server.restoreJobs();
const phases=['near','blueprint','local'],profiles=['story','listen','direct','redirect','fast','slow'];
const now=()=>Math.round(performance.now()*1000)/1000;
const write=(name,data)=>writeFile(path.join(base,name+'.json'),JSON.stringify(data,null,2));
await write('压力算例',pressureExamples());
const scenarios=[];
async function otherWorld() {
  const rival=await simulation(server);
  process.env.RIVERSIDE_MOCK_MS=String(otherLatency);
  try {
    await rival.act(d=>d.chooseFirstStop('到旧哨所找送粮人'));
    await rival.pulse();
    await eventually(rival.status,p=>p.latest?.stage==='running','受控作者没有占用');
    await wait(28);
  }finally{process.env.RIVERSIDE_MOCK_MS=String(latency)}
  return rival;
}
async function run(profile,arm,warm) {
  process.env.RIVERSIDE_BLUEPRINTS=arm==='near'?'off':'on';
  process.env.RIVERSIDE_LOCAL_BINDING=arm==='local'?'independent':'serial';
  const v=await voyage(server),state=()=>v.world.state;
  const begin=now(),clock=()=>Math.round((now()-begin)*1000)/1000;
  const record={profile,arm,warm,...v.target,type:'engine-mock',lanes:1,preheat:0,rows:[]};
  scenarios.push(record);
  const rows=record.rows;
  let entering=clock();
  await v.act(w=>w.chooseFirstStop(coastGoals.oven));
  await v.pulse();
  async function cross(n,rival) {
    const row={n};
    rows.push(row);
    const keys=n===1?{order:currentChapter(state()).intentEventId}:
      {order:state().upcomingPlan.selectedAtEventId,revision:state().upcomingPlan.revision};
    Object.assign(row,keys);
    if(n===1&&warm){
      await v.released('published');
      record.preheat=clock();
    }
    // C1 is a simulated decision at an already open gate. Later requests are
    // persisted through exactly the same command as the player's journal.
    row.D=clock();
    if(n>1){
      row.privateReady=v.status().upcomingPlan?.status==='prepared';
      await v.act(w=>w.requestUpcomingDeparture());await v.pulse();
    }
    const id=await v.activate();
    assert.ok(routeTo(state(),v.world.catalog,id).path.length);
    row.T=clock();
    row.waitMs=Math.max(0,Math.round((row.T-row.D)*1000)/1000);
    row.overlap=rival?rival.status().latest?.stage==='running':null;
    const j=await v.durable((n===1?v.status().latest:v.status().upcomingPlan?.generation??v.status().latest).id);
    assert.equal(j.stage,'published');
    row.id=j.id;row.hash=j.hash;
    assert.equal(j.hash,v.world.catalog.get(id).contentHash);
    row.attempts=j.attempts.length;row.activeMs=j.production.upcomingTiming?.activeProductionMs??j.times.validated-j.times.started;
    row.selected=j.request.journey.goal;
    row.bindingMs=j.production.upcomingTiming?.bindingMs;
    row.variant=j.coastUse?.id;
    row.component=j.coastUse?.componentHash;
    row.settled=j.production.budget.settledUnits.length;
    assert.equal(row.settled,1);
    await v.enter(id);
    row.entered=clock();entering=clock();
    if(rival)await eventually(rival.status,x=>x.latest?.stage==='published','对照世界未完成');
  }
  await cross(1);
  const linger=profile==='slow'?510:profile==='fast'?0:285;
  const hold=async()=>{if(linger)await wait(linger)};
  const finish=async(picks={},contend=false)=>{
    const row=rows.at(-1);
    let rival;
    if(contend) {
      const before=clock();
      await v.released('prepared');
      row.fixturePrepMs=clock()-before;
      rival=await otherWorld();
    }
    await v.play(picks);
    assert.equal(currentChapter(state()).result?.state,'completed');
    row.resolved=clock();row.name=v.current().name;
    const steps=v.events.filter(e=>e.kind==='choice_committed'&&e.payload.opportunityId===v.current().id);
    row.steps=steps.map(e=>[e.payload.nodeId,e.payload.option]);
    assert.ok(steps.length>=4,'必须有独立的行动与完结');
    assert.ok(row.resolved>=entering);
    return rival;
  };
  const direct=profile==='direct',redirect=profile==='redirect',listen=profile==='listen',fast=profile==='fast';
  await v.play({},'baker');
  const ke=v.current().places.find(p=>p.name==='老柯').id;
  if(!direct)await v.answer(!listen);
  if(redirect||direct){
    if(redirect)await v.released('prepared');
    await v.act(w=>w.reserveUpcomingPlan(trialTrips.quarry,ke));await v.pulse();
  }
  await hold();
  const b=await finish(fast?{baker:1,wrap:1}:{},!fast);
  await cross(2,b);
  if(redirect||direct){
    assert.equal(currentChapter(state()).goal,trialTrips.quarry);
    await finish();
  }else{
    if(listen){await v.choose('tablet');await v.answer(false)}
    await hold();
    await finish(fast||listen?{choice:1,order:1,guess:1}:{});
    await cross(3);
    await v.choose('scarf');await v.answer(!listen);
    await hold();
    await finish(fast||listen?{choose:1,return:1}:{});
    await cross(4);
    await hold();
    await finish(listen?{audience:1,water:1}:fast?{audience:2}:{audience:1});
    if(!listen){
      await cross(5);
      assert.equal(v.current().places.some(p=>p.name==='后排的小满'),!fast);
      await finish({shore:1});
    }
  }
  const plans=await readFile(path.join(runtime,'blueprints',v.target.worldId,v.target.branchId,'single.json'),'utf8')
    .then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;return {history:[]};});
  assert.ok(!plans.active);
  record.plans=plans.history;
  for(const p of plans.history.filter(p=>p.result==='activated')){
    assert.ok(rows.some(x=>x.variant===p.id&&x.hash===p.hash&&x.component===p.componentHash));
  }
  const ids=await readdir(path.join(runtime,'journeys'));
  const all=await Promise.all(ids.map(id=>v.durable(id)));
  record.details=all.filter(j=>j.request.target.worldId===v.target.worldId).map(j=>({id:j.id,stage:j.stage,attempts:j.attempts.length,
    status:j.production.status,times:j.times,phases:j.production.phaseUsedMs,activeMs:Object.values(j.production.phaseUsedMs??{}).reduce((a,b)=>a+b,0)}));
  assert.equal(record.details.length,rows.length+Number(redirect));
  assert.equal(state().activePackages.length,rows.length);
  record.completed=rows.length;
  record.competitor=b?.target.worldId;
  record.stratum=warm?'published-start':'cold-start';
  record.elapsedMs=clock();
  record.probes=rows.length;
  record.waitMs=distribution(rows.map(x=>x.waitMs));
  record.onwardMs=distribution(rows.slice(1).map(x=>x.waitMs));
  console.log(profile,arm,warm?'预热':'冷启',record.completed,'出发后毫秒',record.waitMs.values.join('/'));
  await v.pulse({playing:false,requestedUpcomingPlan:undefined});
}
try{
  for(const [i,profile] of profiles.entries()){
    if(process.argv[2] && process.argv[2]!==profile)continue;
    for(const warm of [false,true]) {
      const start=scenarios.length;
      for(let k=0;k<3;k++)await run(profile,phases[(k+i+Number(warm))%3],warm);
      const group=scenarios.slice(start);
      const pathOf=r=>r.rows.map(x=>[x.selected,x.name,x.steps]);
      for(const r of group.slice(1))assert.deepEqual(pathOf(r),pathOf(group[0]));
      assert.equal(group.filter(g=>!!g.competitor).length,profile==='fast'?0:3);
      await write('实测路径',scenarios);
    }
  }
  const groups=[];
  for(const arm of phases)for(const warm of [false,true]){
    const sample=scenarios.filter(r=>r.arm===arm&&r.warm===warm);
    const rows=sample.flatMap(r=>r.rows),jobs=sample.flatMap(r=>r.details),plans=sample.flatMap(r=>r.plans);
    const held=sample.filter(r=>r.competitor).map(r=>r.rows[1]);
    const byN=n=>rows.filter(r=>n===1?r.n===1:r.n>1);
    groups.push({arm,warm,n:sample.length,delivered:rows.length,demand:rows.length,
      startup:distribution(sample.map(r=>r.preheat)),competition:held.length,activatedDuringOther:held.filter(r=>r.overlap).length,
      contestedSecond:distribution(held.map(r=>r.waitMs)),opening:distribution(byN(1).map(r=>r.waitMs)),
      subsequent:distribution(byN(2).map(r=>r.waitMs)),binding:distribution(rows.map(r=>r.bindingMs).filter(Number.isFinite)),
      preparedAtRequest:byN(2).filter(r=>r.privateReady).length,privateInspected:byN(2).length,
      activatedBlueprints:plans.filter(p=>p.result==='activated').length,finishedBlueprints:plans.length,
      failed:jobs.filter(j=>j.stage==='failed').length,interrupted:jobs.filter(j=>j.stage==='interrupted').length,
      changed:jobs.filter(j=>j.stage==='cancelled').length,retries:jobs.reduce((n,j)=>n+Math.max(j.attempts-1,0),0),
      activeMs:jobs.reduce((n,j)=>n+j.activeMs,0),cancelledMs:jobs.filter(j=>j.stage==='cancelled').reduce((n,j)=>n+j.activeMs,0)});
  }
  await write('分组',{mock:true,lanes:1,latency,otherLatency,unit:'ms',groups});
}finally{
  await write('实测路径',scenarios);
}
