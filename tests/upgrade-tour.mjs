// Input is a local review tour, not the active player's save directory.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {restoreWorld} from '../src/runtime/packages.ts';
import {episodeState} from '../src/contracts/episode.ts';
import {WorldStore,face} from '../src/world/store.ts';
import {distance} from '../content/seed/regions.ts';
import {forkWorld} from '../src/world/versions.ts';
import {checkPayload,checkDescriptor} from '../src/contracts/content.ts';
import {chapterInvitation} from '../src/world/chapters.ts';
import {routeTo} from '../src/world/navigation.ts';
import {voicesSoFar} from '../src/world/postcards.ts';

if(!process.argv[2])throw Error('请提供 v0.11.0 复审包内的巡游目录。');
const base=path.resolve(process.argv[2]),out=path.resolve(process.env.RIVERSIDE_TEST_ART??'output/upgrade');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const {buildId}=await read('build/build.json'),rows=[],hashes=new Set();
const load=async(hash)=>{
  assert.match(hash,/^[a-f0-9]{64}$/);
  const folder=path.join(base,'maps',hash);
  const desc=await checkDescriptor(await read(path.join(folder,'descriptor.json')),hash);
  const files=new Map(await Promise.all(desc.payloadFiles.map(async f=>{
    const source=path.resolve(folder,f.path);
    assert.ok(source.startsWith(folder+path.sep));
    return [f.path,new Uint8Array(await readFile(source))];
  })));
  const prepared=await checkPayload(desc,files);
  hashes.add(hash);
  return prepared;
};
for(const item of await read(path.join(base,'目录.json'))){
  assert.match(item.id,/^\d{2}$/);
  const raw=await read(path.join(base,item.id+'.json'));
  assert.notEqual(raw.buildId,buildId);
  const {state:s,catalog}=await restoreWorld(raw,buildId,load);
  assert.equal(s.buildId,buildId);
  assert.equal(s.branchId,raw.branchId);
  assert.equal(s.eventSeq,raw.eventSeq);
  assert.equal(s.shortTrip,undefined);
  assert.ok(!s.invitations?.length);
  assert.ok(!chapterInvitation(s,catalog)?.record);
  assert.ok(voicesSoFar(s).every(x=>x===null));
  const branch=forkWorld(s);
  const restored=await restoreWorld(branch,buildId,load);
  assert.equal(restored.state.shortTrip,undefined);
  assert.notEqual(restored.state.branchId,s.branchId);
  assert.equal(restored.state.eventSeq,s.eventSeq);
  assert.deepEqual(s.decisions,raw.decisions);
  assert.deepEqual(s.facts.visited,raw.facts.visited);
  const map=s.activePackages.find(p=>p.contentHash===item.pack);
  assert.ok(map);
  const pathTo=routeTo(s,catalog,map.regionId);
  const baseRoute=s.player.region===map.regionId || !!pathTo.path.length;
  const branchRoute=routeTo(restored.state,restored.catalog,map.regionId);
  assert.equal(!!pathTo.path.length,!!branchRoute.path.length);
  let unlock;
  // A ferry that the player has explicitly not called must stay closed on restore.
  if(!baseRoute){
    for(const snapshot of [{state:s,catalog},restored]){
      const world=new WorldStore(structuredClone(snapshot.state),snapshot.catalog),dest=world.catalog.get(map.regionId);
      const {node}=episodeState(dest.episode,world.state.decisions?.[map.regionId]);
      const place=world.catalog.locate(node.at);
      const choice=node.choices.findIndex(c=>c.open&&!c.pay);
      assert.ok(place&&choice!==-1&&node.on==='choice');
      assert.equal(place.region.id,world.state.player.region);
      const path=world.catalog.route(place.region.id,world.state.player,q=>distance(place.place,q)===1);
      assert.ok(path);
      for(const step of path)assert.ok(world.step(face(world.state.player,step)));
      const reply=world.decide(map.regionId,node.id,choice,dest.contentHash);
      assert.equal(reply.ok,true,reply.text);
      assert.ok(routeTo(world.state,world.catalog,map.regionId).path.length);
      unlock=node.choices[choice].label;
    }
  }
  rows.push({id:item.id,from:raw.buildId,name:item.name,origin:item.origin,hash:item.pack,
    eventSeq:s.eventSeq,count:s.activePackages.length,baseRoute,unlock,accessible:baseRoute||!!unlock,automatic:false,forked:true});
}
assert.ok(rows.length);
await mkdir(out,{recursive:true});
await writeFile(path.join(out,'巡游兼容.json'),JSON.stringify({buildId,unique:hashes.size,rows},null,2)+'\n');
console.log({buildId,entries:rows.length,unique:hashes.size,automatic:rows.filter(r=>r.automatic).length,accessible:rows.filter(r=>r.accessible).length,byChoice:rows.filter(r=>r.unlock).map(r=>r.id)});
