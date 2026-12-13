import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {checkDescriptor,checkPayload} from '../../src/contracts/content.ts';
import {white} from '../../src/contracts/whitebriar.ts';
import {authorExperiences,authorWorld,factsForCandidate} from '../../src/world/episodes.ts';
import {newAdventure,WorldStore} from '../../src/world/store.ts';

export async function eventually(probe,accept,description,limit=15000) {
  const until=performance.now()+limit;
  let item;
  do {
    item=await probe();
    if(accept(item))return item;
    await wait(15);
  }while(performance.now()<until);
  throw Error(description+' '+JSON.stringify(item)?.slice(0,1400));
}
export async function simulation(server,seed=newAdventure('continuity'),catalog) {
  const {receiveActions}=await import('../../src/server/observations.mjs');
  const {offersFor,packageFile}=await import('../../src/server/packages.mjs');
  const events=[],sent=new Set();
  const opening=seed.eventSeq===1&&!catalog;
  if(opening){
    // Assemble the same cleared map that restoreWorld derives from this save.
    const w=seed.whitebriar;
    w.victory=seed.branchId+':1';
    w.alarm=w.sword=true;
    w.soldiers.forEach(a=>a.hp=0);
  }
  const world=new WorldStore(seed,catalog,async (_before,_after,appended)=>{
    events.push(...appended.map(e=>({...e,recordedAt:Date.now()})));
  });
  if(opening) {
    const ivy=world.catalog.locate(white.ivy).place;
    Object.assign(seed.player,{x:ivy.x,y:ivy.y+1});
  }
  const target={worldId:seed.worldId,branchId:seed.branchId};
  const pulse=async (extra={})=>{
    const s=world.state,c=world.catalog;
    const batch=events.filter(e=>!sent.has(e.eventId));
    if(batch.length){
      const ack=await receiveActions({target,afterEventSeq:s.ancestry.at(-1)?.throughEventSeq??0,throughEventSeq:s.eventSeq,events:batch});
      assert.deepEqual(ack.rejected,[]);
      for(const id of [...ack.acceptedEventIds,...ack.duplicateEventIds])sent.add(id);
    }
    const {experiences,resolvedHashes,installedPlay}=authorExperiences(s,c);
    const snapshot={target,schemaVersion:2,events:[],installedPlay,playing:true,
      ancestry:s.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),
      observedAt:Date.now(),snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,
      requestedUpcomingPlan:s.upcomingPlan?.selectedAtEventId,
      worldSummary:{world:authorWorld(s,c),region:c.get(s.player.region).name,quest:'available',donated:0,
        position:{x:s.player.x,y:s.player.y},gameTick:s.gameTick,known:[],leads:[],candidateFacts:factsForCandidate(s,c),
        upcomingPlan:s.upcomingPlan,shortTrip:s.shortTrip,experiences,resolvedHashes},...extra};
    return server.playerActivity(JSON.parse(JSON.stringify(snapshot)),'continuity');
  };
  const durable=id=>readFile(path.join(process.env.RIVERSIDE_RUNTIME_DIR,'journeys',id,'state.json'),'utf8').then(JSON.parse);
  const offers=()=>offersFor(target,true);
  const content=async hash=>{
    const d=await checkDescriptor(JSON.parse(await packageFile(hash,'descriptor.json')),hash);
    return checkPayload(d,new Map(await Promise.all(d.payloadFiles.map(async({path:entry})=>[entry,await packageFile(hash,entry)]))));
  };
  const act=async f=>{const result=await world.perform(f);if(result)assert.ok(result.ok,result.message??result.text);return result;};
  const status=()=>server.directorFor(target);
  const open=async (words='到旧哨所找送粮人')=>{
    await act(d=>d.chooseFirstStop(words));await pulse();
    const job=await eventually(status,d=>d.latest?.stage==='published','未接通第一站');
    const pack=await content(job.latest.hash);
    assert.equal((await world.activate(pack,async()=>{})).phase,'active');await pulse();
    return pack;
  };
  return {world,target,events,pulse,open,content,offers,durable,act,status};
}
