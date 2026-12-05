import test, {before} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {sampleMechanic} from '../content/authoring/sample-mechanic.mjs';
import {writeMechanic} from '../src/server/mechanic-author.mjs';
import {compileAndCheck} from '../src/server/rule-compiler.mjs';
import {verifyMechanic,verifyMechanicMap,validationWorker} from '../src/server/verify-mechanic.mjs';
import {packCandidate} from '../src/server/packages.mjs';
import {newWorld,WorldStore} from '../src/world/store.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {calculateTurn,MechanicConflict} from '../src/world/mechanisms.ts';
import {MechanismDesk} from '../src/runtime/mechanisms.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {manifestSchema,describe,checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {projectResult} from '../src/contracts/interaction.ts';

let pack,files,world,rule,report,cases;
before(async()=>{
  const store=new WorldStore(newWorld('riverside-m3-module-test'));
  const request={target:{worldId:store.state.worldId,branchId:store.state.branchId},
    activity:{world:authorWorld(store.state,store.catalog),clues:[{kind:'quest',text:'双闸调水'}]}};
  const draft=sampleMechanic(request),dir=await mkdtemp(path.join(tmpdir(),'riverside-module-'));
  try {
    await writeMechanic(dir,draft,request,'river/event-a10001');
    const m=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
    files=new Map(await Promise.all(m.files.filter(f=>!f.endsWith('.js')).map(async f=>[f,await readFile(path.join(dir,f))])));
    report=await compileAndCheck(m,files);
    const d=await describe(m,files,store.state.buildId);
    pack=await checkPayload(await checkDescriptor(d,d.contentHash),files);
    verifyMechanicMap(pack,report);
    rule=pack.region.mechanic;cases=draft.cases;
    assert.equal((await store.activate(pack,async()=>{})).phase,'active');
    assert.ok(store.takePassage(pack.region.id).ok);
    const device=store.catalog.locate(rule.objectId).place;
    Object.assign(store.state.player,{x:device.x,y:device.y+1});
    world=store;
  } finally {
    if(path.dirname(dir)===path.resolve(tmpdir()) && path.basename(dir).startsWith('riverside-module-'))
      await rm(dir,{recursive:true,force:true});
  }
});

test('发布前拒绝固定水面包围的踏脚处，留存的真实双闸原包通过',async()=>{
  const store=new WorldStore(newWorld('riverside-map-check'));
  const request={target:{worldId:store.state.worldId,branchId:store.state.branchId},
    activity:{world:authorWorld(store.state,store.catalog),clues:[{kind:'quest',text:'双闸调水'}]}};
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-island-'));
  try {
    const draft=sampleMechanic(request);
    draft.crossing={x:2,y:2,w:1,h:1,initial:'w'};
    draft.banks.push({x:1,y:1,w:3,h:3,tile:'w'});
    await writeMechanic(dir,draft,request,'river/event-a10002');
    await assert.rejects(packCandidate(dir,undefined,store.state.buildId),/从入口走不到踏脚处 stones（2,2）/);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
  const samples=new URL('./fixtures/historic-double-gate/',import.meta.url);
  const [hash]=await readdir(samples).then(names=>names.filter(n=>/^[a-f0-9]{64}$/.test(n)));
  const dirUrl=new URL(hash+'/',samples);
  const raw=JSON.parse(await readFile(new URL('descriptor.json',dirUrl),'utf8'));
  const descriptor=await checkDescriptor(raw,hash);
  const retained=new Map(await Promise.all(descriptor.manifest.files.map(async f=>[f,await readFile(new URL(f,dirUrl))])));
  const prepared=await checkPayload(descriptor,retained);
  const conclusion=await compileAndCheck(descriptor.manifest,retained,true);
  assert.deepEqual(verifyMechanicMap(prepared,conclusion),{crossing:conclusion.walkSequence.crossing,
    states:['dry-reachable','wet-blocked'],return:true,through:false});
});

test('跨岸双闸在干态连到实际两个路口，涨水不能封住另一端的回程',async()=>{
  const store=new WorldStore(newWorld('riverside-two-banks'));
  const request={target:{worldId:store.state.worldId,branchId:store.state.branchId},
    story:{detail:'从林地沿双闸石阶去北驿'},
    activity:{world:authorWorld(store.state,store.catalog),clues:[{kind:'quest',text:'双闸调水'}]}};
  const draft=sampleMechanic(request);
  assert.ok(draft.route);
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-two-banks-'));
  try {
    await writeMechanic(dir,draft,request,'river/event-a10003');
    const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
    const files=new Map(await Promise.all(manifest.files.filter(f=>!f.endsWith('.js')).map(async f=>[f,await readFile(path.join(dir,f))])));
    const conclusion=await compileAndCheck(manifest,files);
    const descriptor=await describe(manifest,files,store.state.buildId);
    const prepared=await checkPayload(descriptor,files);
    assert.equal(verifyMechanicMap(prepared,conclusion).through,true);
    const attached=store.catalog.attach(prepared.region,prepared.spawn);
    const {id}=prepared.region,edges=['/road-a','/road-b'].map(suffix=>attached.connections[id+suffix]);
    assert.deepEqual(edges.map(edge=>edge.ends.find(end=>end.region!==id).region),['woods','road']);

    draft.banks=[
      {x:0,y:6,w:6,h:1,tile:'w'},{x:6,y:6,w:2,h:1,tile:'w'},
      {x:10,y:6,w:6,h:1,tile:'w'},{x:16,y:6,w:2,h:1,tile:'w'}
    ];
    await writeMechanic(dir,draft,request,'river/event-a10004');
    await assert.rejects(packCandidate(dir,undefined,store.state.buildId),/截断了岸边路口或回程/);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
});

const moduleOf=store=>store.state.mechanisms[rule.moduleId];
const copy=persist=>new WorldStore(structuredClone(world.state),world.catalog,persist);
const gate=(id,value)=>({kind:'interact',targetId:id,value});
const advance=()=>({kind:'advance',targetId:rule.objectId});
const run=(store,action,id,evalFn,mode='commit')=>calculateTurn(store.state,store.catalog,pack.region.id,action,id,mode,evalFn);
function vm(t) {
  const w=validationWorker(pack.ruleCode);t.after(()=>w.close());return input=>w.evaluate(input);
}

test('T12 真正编译的机关由独立用例验证。替换已发布字节与只回传原状态的程序均不能通过',async()=>{
  const {independent:i}=report, name=cases.crossing;
  assert.equal(i.filled.view.land[name],'w');assert.equal(i.drained.view.land[name],'s');
  assert.notDeepEqual(i.switched.state,i.late.state);
  const noOp=`const RiverProgram={evaluate(i){return {nextState:i.state,commands:[],ui:{status:'原地观察',trend:'持平',risk:'沿岸',
    meters:['upper','lower'].map(key=>({key,label:key,value:i.state[key],min:0,max:100}))}}}};`;
  const changed=new Map(files).set(pack.descriptor.compiledRuleEntry,new TextEncoder().encode(noOp));
  await assert.rejects(compileAndCheck(pack.descriptor.manifest,changed,true),/源码不一致/);
  await assert.rejects(checkPayload(pack.descriptor,changed),/SHA-256/);
  await assert.rejects(verifyMechanic(rule,noOp,cases),/两个读数/);
});

test('T11、T14 旧开度先计时，同一游戏步不重算；预览、写盘失败、重试与存档恢复',async t=>{
  const evaluate=vm(t), store=copy(), initial=structuredClone(moduleOf(store));
  const preview=await run(store,gate('inlet',4),'open',evaluate,'preview');
  assert.equal(store.commitMechanic(preview).ok,false);assert.deepEqual(moduleOf(store),initial);
  const seq=store.state.eventSeq, unchanged=await run(store,gate('inlet',0),'keep-closed',evaluate);
  assert.ok(store.commitMechanic(unchanged).ok);
  assert.equal(store.state.eventSeq,seq);assert.equal(moduleOf(store).lastAdjustment,undefined);
  assert.deepEqual(moduleOf(store).state,initial.state);
  assert.deepEqual(moduleOf(store).receipts['keep-closed'].action,gate('inlet',0));
  const confirmed=structuredClone(store.state);
  assert.ok(store.commitMechanic(unchanged).ok);assert.deepEqual(store.state,confirmed);
  assert.ok(store.commitMechanic(await run(store,gate('inlet',4),'open',evaluate)).ok);
  store.advanceGameClock(12);
  const close=await run(store,gate('inlet',0),'close',evaluate);
  assert.deepEqual(close.steps.map(s=>[s.input.action.kind,s.input.deltaTicks]),[['advance',12],['interact',0]]);
  assert.equal(close.steps[0].input.state.inlet,4);
  const before=structuredClone(store.state), beforeTile=store.catalog.walkable(pack.region.id,rule.land[0]);
  let written=false,events=[];
  const persist=new WorldStore(store.state,store.catalog,async(_prev,_next,batch)=>{
    if(!written) throw Error('本次写盘中止');events.push(...batch);
  });
  await assert.rejects(persist.perform(w=>w.commitMechanic(close)),/写盘中止/);
  assert.deepEqual(persist.state,before);assert.equal(store.catalog.walkable(pack.region.id,rule.land[0]),beforeTile);
  written=true;
  assert.ok((await persist.perform(w=>w.commitMechanic(close))).ok);
  const saved=structuredClone(persist.state), m=moduleOf(persist);
  assert.equal(m.lastAppliedGameTick,12);assert.equal(m.state.inlet,0);assert.ok(m.state.upper>40);
  assert.equal(m.land.stones,'w');assert.equal(persist.catalog.walkable(pack.region.id,rule.land[0]),false);
  assert.ok(events.some(e=>e.kind==='mechanism_adjusted' && e.eventId===m.lastAdjustment));
  assert.ok((await persist.perform(w=>w.commitMechanic(close))).ok);
  assert.deepEqual(persist.state,saved);
  const observed=await run(persist,advance(),'another-id',evaluate);
  assert.equal(observed.steps[0].input.deltaTicks,0);
  assert.ok((await persist.perform(w=>w.commitMechanic(observed))).ok);
  assert.deepEqual(persist.state,saved);
  const loaded=await restoreWorld(saved,saved.buildId,async()=>pack);
  assert.deepEqual(loaded.state.mechanisms,saved.mechanisms);
  const rebuilt=new WorldStore(loaded.state,loaded.catalog);
  assert.equal(rebuilt.catalog.walkable(pack.region.id,rule.land[0]),false);
  assert.ok(rebuilt.commitMechanic(close).ok);assert.deepEqual(rebuilt.state,saved);
  const wrong=structuredClone(saved);wrong.mechanisms[rule.moduleId].codeHash='a'.repeat(64);
  await assert.rejects(restoreWorld(wrong,saved.buildId,async()=>pack),/原先的程序版本/);
});

test('T10、T12 现场改变或人在踏脚处时不提交，限定物资只在两个账户间移动',async t=>{
  const store=copy(), evaluate=vm(t), g=rule.land[0];
  assert.ok(store.commitMechanic(await run(store,gate('inlet',4),'set',evaluate)).ok);
  const old=await run(store,gate('outlet',1),'old',evaluate);
  store.advanceGameClock(18);
  assert.equal(store.commitMechanic(old).ok,false);
  Object.assign(store.state.player,{x:g.x,y:g.y});
  const turn=await run(store,advance(),'flood',evaluate);
  const previous=structuredClone(store.state);
  assert.equal(store.commitMechanic(turn).ok,false);
  assert.deepEqual(store.state,previous);assert.equal(store.catalog.walkable(pack.region.id,g),true);
  const {input,result}=turn.steps[0], binding={...rule,items:['grain']},withGrain={...input,view:{...input.view,player:{grain:2,herb:0}}};
  const transfer={kind:'transferItem',from:'player',to:'chest',item:'grain',amount:2};
  const after=projectResult(binding,withGrain,{...result,commands:[transfer]});
  assert.deepEqual([after.view.player.grain,after.view.chest.grain],[0,2]);
  assert.throws(()=>projectResult(binding,withGrain,{...result,commands:[transfer,transfer]}),/物资不足/);
  assert.equal(withGrain.view.player.grain,2);
});

test('T13 当前模块停用后保留机关状态与地形，其他世界行动照常；耗时过大的纯计算中断',async t=>{
  const store=copy(), initial=structuredClone(moduleOf(store)), originalTile=store.catalog.walkable(pack.region.id,rule.land[0]);
  let faulty=false;
  const desk=new MechanismDesk(store,()=>{},async code=>{
    const w=validationWorker(code);
    return {close:()=>void w.close(),evaluate:async input=>{
      const result=await w.evaluate(input);
      if(faulty) result.nextState.upper=1000000;
      return {result};
    }};
  });
  await desk.prepare(pack);t.after(()=>desk.release(pack.descriptor.contentHash));
  const quote=await desk.preview(pack.region.id,'inlet',1);
  store.advanceGameClock(1);
  await assert.rejects(desk.confirm(quote),MechanicConflict);
  assert.equal(moduleOf(store).suspended,undefined);
  faulty=true;await assert.rejects(desk.preview(pack.region.id,'inlet',2),/暂歇/);
  const {suspended,...preserved}=moduleOf(store);
  assert.match(suspended,/状态/);assert.deepEqual(preserved,initial);
  assert.equal(store.catalog.walkable(pack.region.id,rule.land[0]),originalTile);
  const exit=pack.region.exits[0],pathOut=store.catalog.route(pack.region.id,store.state.player,p=>p.x===exit.x && p.y===exit.y);
  assert.ok(pathOut?.length);
  const {face}=await import('../src/world/store.ts');
  for(const tile of pathOut) store.step(face(store.state.player,tile));
  assert.equal(store.state.player.region,'town');
  const elder=store.catalog.locate('seed/town/elder').place;
  for(const tile of store.catalog.route('town',store.state.player,p=>Math.abs(p.x-elder.x)+Math.abs(p.y-elder.y)===1))
    store.step(face(store.state.player,tile));
  assert.ok(store.chooseElder({words:'我想回林地看苗床'}).ok);
  const heavy=validationWorker('const RiverProgram={evaluate(i){let total=0;for(let n=0;n<200000000;n++)total+=Math.sqrt(n);return total}};');
  try {await assert.rejects(heavy.evaluate({}),/超时/);}finally{await heavy.close();}
});
