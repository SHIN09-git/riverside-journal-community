import assert from 'node:assert/strict';
import test,{before} from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {checkDescriptor,checkPayload,describe} from '../src/contracts/content.ts';
import {newWorld,WorldStore,face,worldV1Schema} from '../src/world/store.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {forkWorld} from '../src/world/versions.ts';
import {authorExperiences,authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {calculateTurn} from '../src/world/mechanisms.ts';
import {writeEpisode} from '../src/server/episode-author.mjs';
import {bindCandidate,relevantExperience} from '../src/server/candidates.mjs';
import {validationWorker} from '../src/server/verify-mechanic.mjs';

let pack,old,run,arrival,cases;
before(async()=>{
  const evidence=new URL('./fixtures/historic-double-gate/',import.meta.url);
  run=JSON.parse(await readFile(new URL('play.json',evidence),'utf8'));
  const dir=new URL(run.hash+'/',evidence);
  const descriptor=await checkDescriptor(JSON.parse(await readFile(new URL('descriptor.json',dir),'utf8')),run.hash);
  const files=new Map(await Promise.all(descriptor.payloadFiles.map(async f=>[f.path,await readFile(new URL(f.path,dir))])));
  pack=await checkPayload(descriptor,files);
  cases=JSON.parse(files.get('cases/operation.json').toString());
  const s=newWorld(run.buildId);
  Object.assign(s,{worldId:run.worldId,branchId:run.branchId});
  const world=new WorldStore(s);
  assert.ok(world.chooseElder({words:run.words}).ok);
  assert.equal((await world.activate(pack,async()=>{})).phase,'active');
  const at=world.catalog.locate(pack.region.episode.anchor).place;
  for(const p of world.catalog.route('town',world.state.player,q=>Math.abs(q.x-at.x)+Math.abs(q.y-at.y)===1))
    world.step(face(world.state.player,p));
  assert.ok(world.takePassage(pack.region.id).ok);
  arrival=structuredClone(world.state);
  const snapshot=structuredClone(world.state);
  snapshot.gameTick=run.gameTickAfterReload;snapshot.mechanisms[pack.region.mechanic.moduleId]=run.finalModule;
  snapshot.player.bag.grain=7;snapshot.player.gold=18;
  snapshot.experienceLedger=undefined;snapshot.readTopics=undefined;
  old=worldV1Schema.parse({...snapshot,schemaVersion:1});
});
async function playSavedMachine(t) {
  const saved=await restoreWorld(arrival,run.buildId,async()=>pack),events=[];
  const s=new WorldStore(saved.state,saved.catalog,async(_old,_new,batch)=>events.push(...batch));
  const region=pack.region.id,rule=pack.region.mechanic,device=rule.objectId;
  const machine=validationWorker(pack.ruleCode);t.after(()=>machine.close());
  const go=async goal=>{
    const route=s.catalog.route(region,s.state.player,goal);assert.ok(route);
    for(const tile of route) assert.ok(await s.perform(w=>w.step(face(w.state.player,tile))));
  };
  const turn=async(action,mode='commit')=>{
    const quote=await calculateTurn(s.state,s.catalog,region,action,crypto.randomUUID(),mode,i=>machine.evaluate(i));
    return s.perform(w=>w.commitMechanic(quote));
  };
  const adjust=(key,value)=>({kind:'interact',targetId:key,value});
  const at=s.catalog.locate(device).place;
  await go(q=>Math.abs(q.x-at.x)+Math.abs(q.y-at.y)===1);
  return {s,events,region,rule,device,go,turn,adjust};
}
test('沿用真实作者原先的双闸，后来的一段只在确认排水、亲脚踏上石阶后完成',async t=>{
  assert.equal(pack.descriptor.manifest.candidate.provenance.mode,'generated-code');
  const {s,events,rule,region,device,go,turn,adjust}=await playSavedMachine(t);
  assert.ok((await turn(adjust(cases.inlet,4))).ok);
  const cause=events.find(e=>e.kind==='mechanism_adjusted');
  assert.ok((await turn(adjust(cases.inlet,0))).ok);
  assert.ok((await turn(adjust(cases.inlet,4))).ok);
  const repeated=events.findLast(e=>e.kind==='mechanism_adjusted');
  assert.equal(repeated.text,cause.text);
  assert.notEqual(repeated.eventId,cause.eventId);
  const controls=[device+'#adjust/'+cases.outlet,device+'#cross/'+cases.crossing];
  const visible=authorWorld(s.state,s.catalog);
  assert.ok(controls.every(id=>visible.work.some(w=>w.id===id)));
  const clue=e=>({eventId:e.eventId,kind:e.category,text:e.text.slice(0,140)});
  const basis=clue(cause),request={target:{worldId:s.state.worldId,branchId:s.state.branchId},
    basedOnEventSeq:s.state.eventSeq,planningFacts:factsForCandidate(s.state,s.catalog),
    activity:{world:visible,clues:[basis,clue(repeated)],causalEvents:[cause,repeated]}};
  const node=(id,at,text,outcome,next)=>({id,on:'work',at,text,choices:[{label:outcome,outcome,next,
    gain:null,pay:null,open:false,land:null,visitor:null,witness:next?null:{at:device,text:'水退后留下的泥线，是你踩过石阶时看到的。'}}]});
  const draft={basisIndex:0,possibility:'木柄上沾了新泥，等放过水可以再看刻线。',name:'闸后的泥线',english:'Under the Waterline',
    arrival:'水尺旁有人等排水后重看刻线。',episode:{anchor:device,site:null,moments:[
      node('release',controls[0],'在绞盘排水。','排闸转过了一道刻线。','cross'),
      node('cross',controls[1],'走过露出的石阶。','退水的石阶留下了一行湿脚印。',null)]}};
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-stone-marks-'));
  t.after(async()=>{
    assert.equal(path.dirname(path.resolve(dir)),path.resolve(tmpdir()));
    assert.ok(path.basename(dir).startsWith('riverside-stone-marks-'));
    await rm(dir,{recursive:true,force:true});
  });
  const play=await writeEpisode(dir,draft,request,'river/event-a20002');
  const candidate=await bindCandidate(dir,{id:crypto.randomUUID(),request,source:'mock',basis},
    {events:new Map([[cause.eventId,cause],[repeated.eventId,repeated]])},play);
  assert.deepEqual(candidate.requiredPackageHashes,[run.hash]);assert.deepEqual(candidate.causeEventIds,[cause.eventId]);
  const manifest=JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'));
  const files=new Map(await Promise.all(manifest.files.map(async f=>[f,await readFile(path.join(dir,f))])));
  const next=await checkPayload(await describe(manifest,files,run.buildId),files),id=next.region.id;
  assert.equal((await s.activate(next,async()=>{})).phase,'active');
  assert.equal((await turn(adjust(cases.outlet,4),'preview')).ok,false);
  assert.ok((await turn(adjust(cases.inlet,0))).ok);assert.equal(s.state.decisions?.[id],undefined);
  assert.ok((await turn(adjust(cases.outlet,4))).ok);assert.deepEqual(s.state.decisions[id],[0]);
  await s.perform(w=>w.advanceGameClock(12));
  assert.ok((await turn({kind:'advance',targetId:device})).ok);assert.deepEqual(s.state.decisions[id],[0]);
  const g=rule.land.find(g=>g.id===cases.crossing);assert.ok(s.catalog.walkable(region,g));
  await go(q=>q.x===g.x && q.y===g.y);
  assert.deepEqual(s.state.decisions[id],[0,0]);
  const roots=events.filter(e=>e.kind==='world_reacted' && e.payload.opportunityId===id);
  assert.deepEqual(roots.map(e=>e.payload.nodeId),['release','cross']);
  const drain=events.find(e=>e.kind==='mechanism_adjusted' && e.payload.control===cases.outlet);
  assert.ok(roots[0].causeEventIds.includes(drain.eventId));
  assert.ok(roots[1].causeEventIds.includes(s.state.mechanisms[rule.moduleId].crossed[g.id]));
  const recovered=await restoreWorld(s.state,run.buildId,async hash=>hash===run.hash?pack:next);
  assert.deepEqual(recovered.state.activePackages,s.state.activePackages);
  assert.deepEqual(recovered.state.decisions[id],[0,0]);assert.deepEqual(recovered.state.mechanisms,s.state.mechanisms);
});
test('T15 按旧档精确内容迁移真实双闸、选择与物资；不生成历史回执、不重走选择',async()=>{
  const untouched=structuredClone(old);
  const s=await restoreWorld(old,run.buildId,async hash=>{assert.equal(hash,run.hash);return pack;});
  assert.deepEqual(old,untouched);assert.equal(s.state.schemaVersion,2);assert.equal(s.state.stateRevision,old.stateRevision+1);
  for(const k of ['player','entities','facts','visitors','decisions','gameTick','eventSeq','history','readTopics','mechanisms','activePackages'])
    assert.deepEqual(s.state[k],old[k],k);
  const rule=pack.region.mechanic, m=s.state.mechanisms[rule.moduleId], g=rule.land[0];
  assert.equal(s.state.moduleIdentities[rule.moduleId].codeHash,run.finalModule.codeHash);
  assert.equal(s.catalog.walkable(pack.region.id,g),true);assert.equal(m.land[g.id],'s');
  assert.deepEqual(s.state.importedChoices[run.hash],[{nodeId:'arrival',option:0,eventId:null}]);
  assert.equal(s.state.experienceLedger,undefined);
  const memory=authorExperiences(s.state,s.catalog);
  assert.ok(memory.resolvedHashes.includes(run.hash));
  assert.deepEqual(memory.installedPlay,[]);
  assert.deepEqual(memory.experiences,[]);
  const again=await restoreWorld(s.state,run.buildId,async()=>pack);
  assert.deepEqual(again.state,s.state);
  await assert.rejects(restoreWorld(old,run.buildId,async()=>{throw Error('不可读取');}),/不可读取/);
  const wrong=structuredClone(s.state);wrong.moduleIdentities[rule.moduleId].sourceHash='0'.repeat(64);
  await assert.rejects(restoreWorld(wrong,run.buildId,async()=>pack),/原版本/);
  assert.deepEqual(old,untouched);
});
test('T08 / T16 读档认得实际玩过的内容，旁观再多也不会把它冲掉',async t=>{
  const {s,events,rule,device,go,turn,adjust}=await playSavedMachine(t);
  const atBank=authorExperiences(s.state,s.catalog);
  assert.ok(!atBank.resolvedHashes.includes(run.hash) && !atBank.installedPlay[0].lastAction);
  assert.ok((await turn(adjust(cases.inlet,0))).ok);
  assert.ok((await turn(adjust(cases.outlet,4))).ok);
  await s.perform(w=>w.advanceGameClock(12));
  assert.ok((await turn({kind:'advance',targetId:device})).ok);
  const g=rule.land[0];await go(q=>q.x===g.x && q.y===g.y);
  const cross=events.find(e=>e.kind==='mechanism_crossed'),adjustment=events.findLast(e=>e.kind==='mechanism_adjusted');
  assert.ok(cross && cross.causeEventIds.includes(adjustment.eventId));
  // Reproduce the old index while keeping the original program, footprints, receipts and history intact.
  const legacy=forkWorld(s.state);
  for(const [key,e] of Object.entries(legacy.experienceLedger)) {
    if(e.nodeId==='arrival' && e.evidence==='observation') e.state='resolved';
    if(e.nodeId.startsWith('mechanic/')) delete legacy.experienceLedger[key];
  }
  const {state,catalog}=await restoreWorld(legacy,run.buildId,async()=>pack);
  assert.deepEqual(state.history,legacy.history);assert.equal(state.eventSeq,legacy.eventSeq);
  assert.deepEqual(state.mechanisms,legacy.mechanisms);assert.deepEqual(state.player,legacy.player);
  const restored=Object.values(state.experienceLedger);
  assert.ok(restored.some(e=>e.nodeId==='arrival' && e.state==='encountered'));
  assert.ok(restored.some(e=>e.eventId===adjustment.eventId && e.state==='engaged'));
  const deed=Object.values(state.experienceLedger).find(e=>e.state==='resolved');
  assert.equal(deed.contentHash,run.hash);assert.equal(deed.eventId,cross.eventId);
  assert.deepEqual((await restoreWorld(state,run.buildId,async()=>pack)).state,state);
  const other='a'.repeat(64);
  for(let i=1;i<=41;i++) {
    const seq=++state.eventSeq,id=state.branchId+':'+seq;
    state.experienceLedger[id]={contentHash:other,nodeId:'look',eventId:id,eventSeq:seq,regionId:'other',
      state:'encountered',evidence:'observation',summary:'读过另一块牌。'};
  }
  const memory=authorExperiences(state,catalog),signature=pack.descriptor.manifest.candidate.novelty;
  assert.equal(memory.experiences.length,40);
  assert.ok(!memory.experiences.some(e=>e.eventId===deed.eventId));
  assert.equal(memory.installedPlay.length,1);
  assert.deepEqual(memory.installedPlay[0].novelty,signature);
  assert.deepEqual(memory.installedPlay[0].lastAction,deed);
  const branch={events:new Map(),latest:{installedPlay:memory.installedPlay,worldSummary:{experiences:memory.experiences,
    resolvedHashes:memory.resolvedHashes,candidateFacts:factsForCandidate(state,catalog)}}};
  const publicView=relevantExperience(branch,[],[]);
  assert.deepEqual(publicView.publicOpportunities,[]);
  assert.equal(publicView.recentPlay[0].pattern,signature.structure);
  assert.deepEqual(publicView.recentPlay[0].lastAction,{regionId:deed.regionId,nodeId:deed.nodeId,state:deed.state,summary:deed.summary,eventId:null});
  branch.inheritedEvent=id=>events.find(e=>e.eventId===id);
  assert.equal(relevantExperience(branch,[],[]).recentPlay[0].lastAction.eventId,cross.eventId);
  const faded=structuredClone(legacy);faded.history=[];
  const fadedSave=await restoreWorld(faded,run.buildId,async()=>pack),fadedMemory=authorExperiences(fadedSave.state,fadedSave.catalog);
  assert.ok(fadedMemory.resolvedHashes.includes(run.hash));assert.deepEqual(fadedMemory.installedPlay,[]);
  assert.ok(fadedMemory.experiences.every(e=>e.state==='encountered'));
  assert.equal(authorWorld(fadedSave.state,fadedSave.catalog).mechanisms[0].crossed[g.id],cross.eventId);
});
test('T16 恢复备份保留父分支内容与事件编号，只接收新分支的投递',async()=>{
  const parent=(await restoreWorld(old,run.buildId,async()=>pack)).state;
  const fork=forkWorld(parent);
  assert.notEqual(fork.branchId,parent.branchId);
  assert.deepEqual(fork.ancestry,[{branchId:parent.branchId,throughEventSeq:parent.eventSeq,packages:[run.hash]}]);
  assert.deepEqual(fork.history,parent.history);assert.deepEqual(fork.activePackages,parent.activePackages);
  assert.equal(fork.activePackages[0].target.branchId,parent.branchId);
  const loaded=await restoreWorld(fork,run.buildId,async()=>pack),world=new WorldStore(loaded.state,loaded.catalog);
  assert.equal((await world.activate(pack,async()=>assert.fail('父分支不能重新投递'))).phase,'stale');
  const unrelated=structuredClone(fork);unrelated.ancestry=[];
  await assert.rejects(restoreWorld(unrelated,run.buildId,async()=>pack),/另一条旅程/);
  const newer=structuredClone(fork);newer.ancestry[0].packages=[];
  await assert.rejects(restoreWorld(newer,run.buildId,async()=>pack),/另一条旅程/);
  const early=structuredClone(fork);delete early.ancestry[0].packages;
  assert.deepEqual((await restoreWorld(early,run.buildId,async()=>pack)).state.ancestry,fork.ancestry);
  const v1branch=structuredClone(old);v1branch.branchId=crypto.randomUUID();
  const historical=await restoreWorld(v1branch,run.buildId,async()=>pack);
  assert.deepEqual(historical.state.ancestry,[]);
  assert.deepEqual(historical.state.inheritedPackages,{[run.hash]:parent.branchId});
});
