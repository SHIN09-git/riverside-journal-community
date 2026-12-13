// Spawned by binding-restart.test.mjs. Only the moment of process exit is
// injected; the data on either side of registration is written by the server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {voyage} from './coastal-voyage.mjs';
import {simulation,eventually} from './continuous-game.mjs';
import {restoreWorld} from '../../src/runtime/packages.ts';
import {forkWorld} from '../../src/world/versions.ts';
const runtime=process.env.RIVERSIDE_RUNTIME_DIR;
assert.equal(path.basename(runtime).startsWith('river-checkpoint-'),true);
const file=path.join(runtime,'client-test-save.json');
const stage=process.argv[2];
const server=await import('../../src/server/journeys.mjs');
await server.restoreJobs();

if(stage==='before'||stage==='after'){
  const v=await voyage(server);
  await v.initial();
  await v.play({},'baker');
  await v.answer();await v.released('prepared');
  await v.play();await v.enter(await v.activate());
  const ice=await v.released('prepared');
  const job=await eventually(()=>v.durable(ice.id),j=>j.stage==='prepared','缺少落盘的私稿');
  const {requestId}=job.production;
  assert.equal(v.world.state.upcomingPlan.source,'derived-trip');
  assert.equal(v.world.state.shortTrip.visits.length,1);
  const link=fs.linkSync;
  fs.linkSync=(temporary,destination)=>{
    if(!destination.includes(path.sep+'offers'+path.sep))return link(temporary,destination);
    const receipt=JSON.parse(fs.readFileSync(temporary,'utf8'));
    fs.writeFileSync(file,JSON.stringify({stage,receipt,jobId:ice.id,requestId,attempts:job.attempts.length,world:v.world.state}));
    if(stage==='after')link(temporary,destination);
    process.exit(72);
  };
  syncBuiltinESMExports();
  await v.play();await wait(6000);
  throw Error('没有进入登记点');
}
const {stage:point,receipt,jobId,requestId,attempts,world}=JSON.parse(fs.readFileSync(file,'utf8'));
const reader=await simulation(server);
const restored=await restoreWorld(world,'continuity',reader.content);
const v=await voyage(server,restored.state,restored.catalog);
const status=()=>v.durable(jobId);
const s=()=>v.world.state;
const previous=await status();
assert.equal(previous.production.requestId,requestId);
assert.equal(previous.attempts.length,attempts);

if(stage==='recover'){
  const committed=point==='after';
  assert.equal(previous.stage,committed?'published':'prepared');
  assert.equal((await v.offers()).length,committed?3:2);
  assert.equal(s().activePackages.length,2);
  assert.equal(s().shortTrip.visits.length,1);
  await v.pulse();await v.pulse();
  const {observationsFor}=await import('../../src/server/observations.mjs');
  const {selectedUpcoming}=await import('../../src/server/upcoming-plans.mjs');
  const b=observationsFor(v.target);
  assert.ok(!b.conflict,'重开后同一版本的事实应保持一致');
  assert.ok(b.playing&&b.fresh());
  assert.ok(selectedUpcoming(b)?.binding,'已派生方向应与同意一致');
  const id=await v.activate();
  assert.equal(s().shortTrip.visits.length,1,'已接入还没有真正入场');
  await v.pulse();
  const published=await eventually(status,j=>j.stage==='published','未从原稿恢复');
  if(committed)assert.equal(published.hash,receipt.contentHash);
  assert.equal(published.production.requestId,requestId);
  assert.equal(published.attempts.length,attempts);
  assert.equal(published.production.budget.settledUnits.length,1);
  assert.equal((await v.offers()).length,3);
  assert.equal(v.events.filter(e=>e.kind==='package_activated').length,1);
  assert.ok(!v.events.some(e=>e.kind==='upcoming_plan_derived'));
  fs.writeFileSync(file,JSON.stringify({stage:point,jobId,requestId,attempts,receipt,world:s(),id}));
} else {
  assert.equal(stage,'arrive');
  const {id}=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(previous.stage,'published');
  assert.equal(s().activePackages.length,3);
  assert.equal(s().shortTrip.visits.length,1);
  await v.pulse();await v.enter(id);await v.pulse();
  assert.equal(s().shortTrip.visits.length,2);
  assert.equal(s().shortTrip.state,'arrived');
  assert.equal(v.events.filter(e=>e.kind==='trip_ended').length,1);
  assert.ok(!v.events.some(e=>['upcoming_plan_derived','package_activated'].includes(e.kind)));
  assert.equal((await v.offers()).length,3);
  const fork=await voyage(server,forkWorld(s()),v.world.catalog);
  await fork.pulse();await fork.pulse();
  assert.equal(fork.world.state.shortTrip.visits.length,2);
  assert.equal(fork.world.state.shortTrip.state,'arrived');
  assert.equal(fork.status().total,0);
  assert.equal((await fork.offers()).length,0);
  const logs=fs.readFileSync(path.join(runtime,'journeys',jobId,'events.jsonl'),'utf8').trim().split(/\r?\n/).map(x=>JSON.parse(x).event.kind);
  assert.equal(logs.filter(x=>x==='staged').length,1);
  assert.equal(logs.filter(x=>x==='upcoming_binding_recovered').length,point==='before'?1:0);
}
