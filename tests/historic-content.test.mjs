import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {checkDescriptor,checkPayload,readJSON,sha256} from '../src/contracts/content.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {seedCatalog,distance} from '../content/seed/regions.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {localEncounters} from '../src/world/encounters.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';

const gateHash='7b59d7d0a69882cf4212e2e46983b56bbc27034c7f1e72939430485e5b652e8a';

async function verifiedFile(url,expected) {
  const bytes=await readFile(url);
  assert.equal(await sha256(bytes),expected,'历史文件已改变 '+fileURLToPath(url));
  return bytes;
}

async function filesIn(dir) {
  const root=fileURLToPath(dir);
  const entries=await readdir(root,{recursive:true,withFileTypes:true});
  return entries.filter(entry=>!entry.isDirectory()).map(entry=>
    path.relative(root,path.join(entry.parentPath,entry.name)).split(path.sep).join('/')).sort();
}

async function archivedPack(folder,hash,descriptorHash) {
  const dir=new URL(hash+'/',folder);
  const raw=await verifiedFile(new URL('descriptor.json',dir),descriptorHash);
  const descriptor=await checkDescriptor(readJSON(raw),hash);
  const names=descriptor.payloadFiles.map(file=>file.path);
  assert.deepEqual(await filesIn(dir),['descriptor.json',...names].sort(),fileURLToPath(dir));
  const files=new Map(await Promise.all(names.map(async name=>[name,await readFile(new URL(name,dir))])));
  return checkPayload(descriptor,files);
}

test('历史双闸的回放和内容包保留原始文件指纹',async()=>{
  const dir=new URL('./fixtures/historic-double-gate/',import.meta.url);
  const play=await verifiedFile(new URL('play.json',dir),'b50163afcc72ea468becdd4707c55c738d9a90405ff6c56becae9189778168f4');
  assert.equal(readJSON(play).hash,gateHash);
  await archivedPack(dir,gateHash,'1312b4db3e5ccc7310907d57465acb8423f8e0cc69995b5fdd529c720a8e6306');
});

test('药畦旧档换到另一构建时保留玩家、行动记录、选择和地点引用',async()=>{
  const dir=new URL('./fixtures/herb-garden/',import.meta.url);
  const original=readJSON(await verifiedFile(new URL('world.json',dir),'147390db26dfc2bcd7af6231615c2e35a3936290fc74f8d3301e9baef3627935'));
  const packageDir=new URL('packages/',dir);
  const expected=new Map([
    ['17e407b751e0e7849e1f856a477482c5060068adce63269e3de395ddcc5ca84d','4bae37b9b5482b4d69bd18c8a764ac34b011c895a58216868b9dff49c3f5f05e'],
    ['299fce61645594a0c585cfd976bcf54d4f7b1630d84e203ffd159eb2567417e1','c04937f82e3365501ff8c0d768c105387232ac7ae14cf80b7f336355f6e1dbd1']
  ]);
  const snapshot=structuredClone(original);
  const buildId='riverside-m3-ffffffffffffffff';
  const {state,catalog}=await restoreWorld(original,buildId,hash=>archivedPack(packageDir,hash,expected.get(hash)));
  assert.deepEqual(original,snapshot);
  assert.equal(state.buildId,buildId);
  for(const key of ['worldId','branchId','player','history','eventSeq','decisions','activePackages'])
    assert.deepEqual(state[key],original[key],key);
  for(const {anchorId} of original.activePackages) assert.equal(catalog.locate(anchorId)?.place.id,anchorId);
});

test('v0.6 实际发布的旧哨所按原来的装粮语义存读，物件能进入新作者摘要',async t=>{
  const dir=new URL('./fixtures/old-watchpost/',import.meta.url);
  const hash='312f2b8e8fafbac31b97cd1ca0f13f6e6f70a80c99694e7c92da409cc896eee1';
  const pack=await archivedPack(dir,hash,'992bad12cad413de7a830a8ad639bff1e4090d93b2663732171f55e29f27609c');
  const manifest=pack.descriptor.manifest,site=pack.region.id;
  const pinned=manifest.presentationDependencies.assets.find(asset=>asset.id==='site-fixtures');
  assert.equal(pinned.version,1);
  const fixtureTexture='shared/site-fixtures/3/'+pinned.contentHash;
  assert.equal(pack.region.presentationTextures['site-fixtures'],fixtureTexture);
  assert.equal(pack.region.episode.fixtureActions,undefined);
  const initial={...newAdventure(pack.descriptor.validation.testedBaseBuildId),...manifest.target};
  initial.whitebriar.victory=initial.branchId+':1';
  initial.player.region=white.pass;
  initial.player.bag.herb=1;
  initial.intentEvents=Object.fromEntries(manifest.candidate.readPredicates.filter(p=>p.kind==='intent').map(p=>[p.actorId,p.eventId]));
  const game=new WorldStore(initial,seedCatalog);
  assert.equal((await game.activate(pack,async()=>{})).phase,'active');
  async function approach(id) {
    const place=game.catalog.locate(id).place,p=game.state.player;
    const route=game.catalog.route(p.region,p,q=>distance(q,place)===1,localEncounters(game.state).filter(e=>e.hp));
    assert.ok(route);
    for(const step of route) assert.ok(await game.perform(w=>w.step(face(w.state.player,step))));
  }
  await approach(white.gate);
  assert.ok((await game.perform(w=>w.takePassage(site))).ok);
  for(const [key,option] of [['inspect-sack',0],['pick-route',2],['lift-helped',0],['rescue-helped',0],['borrow-helped',0],['tie-helped',0]]) {
    const node=pack.region.episode.moments.find(n=>n.id===key);
    await approach(manifest.packageId+'/'+node.at);
    assert.ok((await game.perform(w=>w.decide(site,key,option))).ok);
  }
  const snapshot=structuredClone(game.state),saved=await restoreWorld(snapshot,'riverside-m3-ffffffffffffffff',async key=>{
    assert.equal(key,hash);
    return pack;
  });
  assert.deepEqual(saved.state.player,snapshot.player);
  assert.deepEqual(saved.state.decisions,snapshot.decisions);
  assert.deepEqual(saved.state.activePackages,snapshot.activePackages);
  assert.equal(saved.catalog.get(site).presentationTextures['site-fixtures'],fixtureTexture);
  const cart=saved.catalog.locate(manifest.packageId+'/cart').place;
  assert.equal(saved.state.player.bag.grain,1);
  assert.equal(cart.fixture.state,'loaded');
  assert.ok(saved.catalog.walkable(site,{x:15,y:9}));
  const view=authorWorld(saved.state,saved.catalog).fixtures.find(f=>f.id===cart.id);
  assert.equal(view.state,'loaded');
  assert.equal(view.contentHash,hash);
  assert.equal(view.lastChangedBy,Object.values(snapshot.experienceLedger).find(e=>e.nodeId==='tie-helped').eventId);
  t.diagnostic(JSON.stringify({legacyContentHash:hash,legacyCart:view,savedGrain:saved.state.player.bag.grain,decisions:saved.state.decisions[site]}));
});
