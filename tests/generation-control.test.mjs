import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {newAdventure,newWorld,WorldStore} from '../src/world/store.ts';
import {river} from '../content/seed/water-day.ts';
import {authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {seedCatalog} from '../content/seed/regions.ts';

test('停止后旧路引不会续写，正在写的首站可更换，已接入的首站保留',async()=>{
  const temp=await mkdtemp(path.join(tmpdir(),'river-generation-control-'));
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:temp,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'200'});
  const {controlGeneration,directorFor,playerActivity,confirmOffer}=await import('../src/server/journeys.mjs');
  const {offersFor}=await import('../src/server/packages.mjs');
  const initial=newAdventure('test'),events=[];
  initial.whitebriar.alarm=true;
  initial.whitebriar.soldiers.forEach(soldier=>{soldier.hp=0;});
  const world=new WorldStore(initial,seedCatalog,async(_before,_after,items)=>events.push(...items));
  const target={worldId:initial.worldId,branchId:initial.branchId};
  const status=()=>directorFor(target);
  const upload=(s=world.state,items=events.splice(0),{game=world,handle=playerActivity,playing=!s.directorPaused,requestedDestination}={})=>handle({
    schemaVersion:2,target:{worldId:s.worldId,branchId:s.branchId},events:items,observedAt:Date.now(),playing,requestedDestination,
    snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,
    worldSummary:{world:authorWorld(s,game.catalog),candidateFacts:factsForCandidate(s,game.catalog),
      region:game.catalog.get(s.player.region).name,position:{x:s.player.x,y:s.player.y},
      quest:s.quest.stage,donated:s.facts.donated,known:s.activePackages.map(p=>game.catalog.get(p.regionId).name),
      leads:game.storyLeads(),gameTick:s.gameTick,experiences:[]}
  },'test');
  const until=async(get)=>{
    const deadline=performance.now()+45_000;
    while(performance.now()<deadline){
      const value=get();
      if(value) return value;
      await delay(20);
    }
    assert.fail(JSON.stringify(status().recent));
  };
  const redirect=async(words,jobId)=>{
    assert.ok((await world.perform(d=>d.changeDestination(words,jobId))).ok);
    await controlGeneration({target,...world.state.generationControl});
    await upload(world.state,events.splice(0),{playing:false});
    await delay(30);
    assert.equal(status().recent.some(j=>j.triggerEventId===world.state.intentEvents[white.ivy]),false);
    await upload(world.state,[],{playing:false,requestedDestination:world.state.intentEvents[white.ivy]});
  };
  const load=async(hash)=>{
    const file=name=>readFile(path.join(temp,'packages',hash,name));
    const d=await checkDescriptor(JSON.parse(await file('descriptor.json')),hash);
    return checkPayload(d,new Map(await Promise.all(d.payloadFiles.map(async f=>[f.path,await file(f.path)]))));
  };
  try {
    assert.equal(world.canChangeDestination,true);
    await redirect(firstStops[0]);
    const stopped=await until(()=>status().latest?.stage==='running' && status().activeGeneration);
    const beforeStop=world.state;
    await world.perform(d=>d.stopGeneration(stopped.id));
    await controlGeneration({target,...world.state.generationControl});
    await upload(beforeStop,[],{playing:false,requestedDestination:beforeStop.intentEvents[white.ivy]});
    await upload();
    await world.perform(d=>d.setDirectorPaused(false));
    await world.perform(d=>d.trackGoal('seed/white/chapter'));
    await upload();
    await delay(250);
    assert.equal(status().total,1);
    assert.equal(status().latest.stage,'cancelled');
    assert.deepEqual(await offersFor(target),[]);

    await redirect(firstStops[0]);
    const replaced=await until(()=>status().latest?.number===2 && status().latest.stage==='running' && status().activeGeneration);
    await redirect(firstStops[1],replaced.id);
    const first=await until(()=>status().latest?.number===3 && status().latest.stage==='published' && status().latest);
    assert.equal(status().recent.find(j=>j.id===replaced.id).stage,'cancelled');
    const [offer]=await offersFor(target,true);
    assert.equal(offer.contentHash,first.hash);
    assert.equal((await world.activate(await load(first.hash),async()=>{},offer)).phase,'active');
    await confirmOffer(world.state.offerDecisions[first.hash]);
    await upload();

    await redirect(firstStops[0]);
    const second=await until(()=>status().latest?.number===4 && status().latest.stage==='published' && status().latest);
    const secondOffer=(await offersFor(target,true)).find(o=>o.contentHash===second.hash);
    assert.equal((await world.activate(await load(second.hash),async()=>{},secondOffer)).phase,'active');
    assert.deepEqual(world.state.activePackages.map(p=>p.contentHash),[first.hash,second.hash]);
    assert.equal(world.state.intentEvents[white.ivy],second.triggerEventId);

    const fresh=newAdventure('test'),buffer=[];
    fresh.whitebriar.alarm=true;
    fresh.whitebriar.soldiers.forEach(soldier=>{soldier.hp=0;});
    const stoppedBeforeQueue=new WorldStore(fresh,seedCatalog,async(_before,_after,items)=>buffer.push(...items));
    const freshTarget={worldId:fresh.worldId,branchId:fresh.branchId};
    assert.ok((await stoppedBeforeQueue.perform(d=>d.changeDestination(firstStops[1]))).ok);
    const outdated=stoppedBeforeQueue.state;
    await stoppedBeforeQueue.perform(d=>d.stopGeneration());
    await controlGeneration({target:freshTarget,...stoppedBeforeQueue.state.generationControl});

    const restarted=await import('../src/server/journeys.mjs?restart-generation-control');
    await restarted.restoreJobs();
    await upload(outdated,buffer.splice(0),{game:stoppedBeforeQueue,handle:restarted.playerActivity,
      playing:false,requestedDestination:outdated.intentEvents[white.ivy]});
    await delay(40);
    assert.equal(restarted.directorFor(freshTarget).total,0);

    const legacy=new WorldStore(newWorld('test'),seedCatalog,async(_before,_after,items)=>buffer.push(...items));
    const legacyTarget={worldId:legacy.state.worldId,branchId:legacy.state.branchId};
    assert.equal(legacy.canChangeDestination,false);
    assert.equal((await legacy.perform(d=>d.changeDestination(firstStops[0]))).ok,false);
    assert.ok((await legacy.perform(d=>d.chooseElder('reeds'))).ok);
    assert.equal(legacy.canChangeDestination,true);
    const words='去旧磨坊看水车。';
    assert.ok((await legacy.perform(d=>d.changeDestination(words))).ok);
    await controlGeneration({target:legacyTarget,...legacy.state.generationControl});
    const wish=legacy.state.intentEvents[river.elder];
    await upload(legacy.state,buffer.splice(0),{game:legacy,playing:false,requestedDestination:wish});
    const legacyJob=await until(()=>directorFor(legacyTarget).activeGeneration);
    assert.equal(legacyJob.story.detail,words);
    assert.equal(legacyJob.triggerEventId,wish);
    await legacy.perform(d=>d.stopGeneration(legacyJob.id));
    await controlGeneration({target:legacyTarget,...legacy.state.generationControl});
  } finally {
    await rm(temp,{recursive:true,force:true});
  }
});
