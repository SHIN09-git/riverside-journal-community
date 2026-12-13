import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  canonical,
  describe,
  checkDescriptor,
  checkPayload,
  manifestSchema,
  prepareMap,
  readJSON,
  sha256,
  type MapDefinition,
  type PackFiles
} from '../src/contracts/content';
import { newWorld, WorldStore } from '../src/world/store';
import { PackageManager, restoreWorld } from '../src/runtime/packages';
import type {SaveCoordinator} from '../src/world/save';
import {assetCatalog, assetVersions, bindPresentation, presentationKey, resolvePresentation, verifyPngHeader, verifyFrame} from '../src/contracts/assets';
import replacements from '../content/presentation/legacy-art-replacements.json';

const dir = new URL('../content/packs/north-fair/', import.meta.url);
async function fixture() {
  const world = new WorldStore(newWorld('riverside-m1-test'));
  const manifest = manifestSchema.parse({
    ...JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8')),
    target: { worldId: world.state.worldId, branchId: world.state.branchId }
  });
  const files: PackFiles = new Map(
    await Promise.all(manifest.files.map(async (path) => [path, await readFile(new URL(path, dir))] as const))
  );
  const descriptor = await describe(manifest, files, world.state.buildId);
  return { world, manifest, files, descriptor, pack: prepareMap(descriptor, files) };
}
test('内容标识绑定目标、入口和每个实际文件，并与对象键顺序无关', async () => {
  const { descriptor, files } = await fixture();
  assert.equal(canonical({ z: [2, 1], a: 1 }), canonical({ a: 1, z: [2, 1] }));
  assert.throws(() => canonical({ price: Infinity }));
  await checkDescriptor(descriptor, descriptor.contentHash);
  const tampered = structuredClone(descriptor);
  tampered.manifest.attachment.entryRegionId += '-other';
  await assert.rejects(checkDescriptor(tampered, descriptor.contentHash));
  const altered = new Map(files);
  altered.set('design-note.md', new TextEncoder().encode('替换'));
  await assert.rejects(checkPayload(descriptor, altered));
  altered.delete('assets/lantern-line.png');
  await assert.rejects(checkPayload(descriptor, altered));
});
test('固定验证器拒绝不兼容的宿主、越界、重复 ID、清单外素材和无法返回的地图', async () => {
  const { manifest, descriptor, files } = await fixture();
  assert.throws(() => manifestSchema.parse({ ...manifest, hostApiVersion: 2 }));
  assert.throws(() => manifestSchema.parse({ ...manifest, files: ['../x.json'] }));
  for (const change of [
    (m: MapDefinition) => {
      m.spawn.x = m.width;
    },
    (m: MapDefinition) => {
      m.places[1].id = m.places[0].id;
    },
    (m: MapDefinition) => {
      m.decorations[0].asset = 'assets/unknown.png';
    },
    (m: MapDefinition) => {
      m.blocked[m.exits[0].y] = '1'.repeat(m.width);
    }
  ]) {
    const altered = new Map(files),
      map = readJSON(files.get('regions/court.json')!);
    change(map);
    altered.set('regions/court.json', new TextEncoder().encode(JSON.stringify(map)));
    assert.throws(() => prepareMap(descriptor, altered));
  }
});
test('提交期间冻结动作，写入失败可重试，同一包只产生一个激活记录', async () => {
  const { world, pack } = await fixture();
  const before = structuredClone(world.state);
  const previousCatalog = world.catalog;
  await assert.rejects(
    world.activate(pack, async () => {
      const pos = world.state.player;
      assert.equal(world.step('down'), false);
      assert.deepEqual(world.state.player, pos);
      throw Error('模拟存储中止');
    })
  );
  assert.deepEqual(world.state, before);
  assert.equal(world.catalog, previousCatalog);
  assert.equal(world.activating, false);
  world.accept();
  const latest = structuredClone(world.state);
  let calls = 0;
  const result = await world.activate(pack, async (prev, candidate) => {
    calls++;
    assert.deepEqual(prev, latest);
    assert.deepEqual(candidate.player, latest.player);
    assert.deepEqual(candidate.quest, latest.quest);
    assert.equal(world.catalog, previousCatalog);
    assert.equal(candidate.activePackages.length, 1);
  });
  assert.equal(result.phase, 'active');
  assert.equal(world.state.eventSeq, latest.eventSeq + 1);
  const committed = structuredClone(world.state);
  await world.activate(pack, async () => {
    calls++;
  });
  assert.equal(calls, 1);
  assert.deepEqual(world.state, committed);
});
test('过时的前提或不同分支不能占用入口，旧存档可保持原有进度升级', async () => {
  const { world, pack } = await fixture();
  pack.descriptor.manifest.requires.push({ kind: 'fact-equals', factId: 'quest.stage', value: 'available' });
  world.accept();
  const before = structuredClone(world.state);
  assert.equal((await world.activate(pack, async () => assert.fail())).phase, 'stale');
  pack.descriptor.manifest.target.branchId = crypto.randomUUID();
  assert.equal((await world.activate(pack, async () => assert.fail())).phase, 'stale');
  assert.deepEqual(world.state, before);
  const old = { ...before, buildId: 'riverside-m0-legacy' };
  const migrated = await restoreWorld(old, 'riverside-m1-test', async () => assert.fail());
  assert.deepEqual(migrated.state, {
    ...old,
    buildId: 'riverside-m1-test',
    stateRevision: old.stateRevision + 1
  });
});

test('旧格式地图和固定 v2 图集的地图保留发布身份与表现分支', async()=>{
  const {descriptor,files,manifest,world} = await fixture();
  const original = await checkDescriptor(structuredClone(descriptor),descriptor.contentHash);
  assert.equal((await checkPayload(original,files)).region.presentationProfile,'riverside-seed-1');
  assert.equal(original.manifest.formatVersion,1);
  assert.ok(!('presentationDependencies' in original.manifest));
  const mapFile='regions/court.json';
  const map = readJSON(files.get(mapFile)!);
  for(const prop of map.props) prop.variant=0;
  const updated = new Map(files).set(mapFile,new TextEncoder().encode(JSON.stringify(map)));
  const presentationDependencies=bindPresentation(map);
  const modern = manifestSchema.parse({...manifest,formatVersion:2,assetCatalogVersion:presentationDependencies.profileId,
    presentationDependencies});
  const newer = await describe(modern,updated,world.state.buildId);
  const pack = await checkPayload(await checkDescriptor(newer,newer.contentHash),updated);
  assert.deepEqual(newer.manifest.dependencies,descriptor.manifest.dependencies);
  assert.notEqual(newer.contentHash,descriptor.contentHash);
  const sheets=pack.presentationAssets.map(asset=>[asset.id,presentationKey(asset)]);
  assert.deepEqual(pack.region.presentationTextures,Object.fromEntries(sheets));
  const publishedRefs=new Map(replacements.map(({id,previous})=>[id,previous.find(ref=>ref.version===2)!]));
  const publishedDependencies={...presentationDependencies,assets:presentationDependencies.assets.map(asset=>{
    const published=publishedRefs.get(asset.id);
    return published ? {id:asset.id,...published} : asset;
  })};
  const published=await describe({...modern,presentationDependencies:publishedDependencies},updated,world.state.buildId);
  const previousPack=await checkPayload(await checkDescriptor(published,published.contentHash),updated);
  assert.notEqual(published.contentHash,newer.contentHash);
  assert.deepEqual(previousPack.region.presentationTextures,pack.region.presentationTextures);
  assert.equal((await world.activate(previousPack,async()=>{})).phase,'active');
  const ground=assetCatalog.get('ground')!;
  assetCatalog.set('ground',{...ground,version:ground.version+1,contentHash:'b'.repeat(64)});
  try {
    assert.notEqual(bindPresentation(map).assets.find(asset=>asset.id==='ground')?.contentHash,ground.contentHash);
    const restored=await restoreWorld(world.state,world.state.buildId,async hash=>{
      assert.equal(hash,published.contentHash);
      return checkPayload(await checkDescriptor(published,hash),updated);
    });
    assert.deepEqual(restored.catalog.get(pack.region.id).presentationTextures,pack.region.presentationTextures);
    assert.deepEqual(restored.state.activePackages,world.state.activePackages);
    assert.deepEqual(restored.packs[0].descriptor.manifest,published.manifest);
  } finally {assetCatalog.set('ground',ground);}
  const mismatch=structuredClone(newer);
  assert.equal(mismatch.manifest.formatVersion,2);
  if(mismatch.manifest.formatVersion===2) mismatch.manifest.presentationDependencies.assets[0].contentHash='a'.repeat(64);
  assert.throws(()=>prepareMap(mismatch,updated),/asset_gap manifest\.presentationDependencies/);
  assert.throws(()=>manifestSchema.parse({...modern,assetCatalogVersion:'unapproved'}));
});

test('表现目录核对文件、切片、角色套装、变体和遭遇能力', async()=>{
  for(const asset of assetCatalog.values()) {
    const bytes=await readFile(new URL('../src/client/assets/adventure/'+asset.file,import.meta.url));
    verifyPngHeader(asset,bytes);
    assert.equal(await sha256(bytes),asset.contentHash);
  }
  for(const {id,previous,current} of replacements) {
    const asset=assetCatalog.get(id)!;
    assert.equal(asset.version,3,id);
    assert.equal(asset.contentHash,current.contentHash,id);
    assert.deepEqual(previous.map(ref=>ref.version),[1,2],id);
    assert.equal(asset.contentHash,previous[0].contentHash,id);
    for(const source of previous) assert.equal(assetVersions.get(presentationKey({id,...source})),asset,id);
  }
  const chest=assetCatalog.get('chest')!;
  assert.throws(()=>verifyFrame(chest,[1,0,chest.width,chest.height]),/asset_gap chest\.frameRect/);
  assert.throws(()=>bindPresentation({props:[{kind:'cottage',variant:1}],places:[]}),/asset_gap props\[0\]\.variant/);
  assert.throws(()=>bindPresentation({props:[{kind:'cottage',variant:0,assetId:'missing'}],places:[]}),/asset_gap props\[0\]\.assetId/);
  assert.throws(()=>bindPresentation({props:[],places:[{id:'test/resident',kind:'speaker',
    persona:{appearanceId:'elder',bundleId:'character/braid/1'}}]}),/asset_gap places\[0\]\.persona\.bundleId/);
  assert.throws(()=>bindPresentation({props:[],places:[],encounters:[{behavior:'mark',assetId:'slime'}]}),/asset_gap encounters\[0\]\.assetId/);
});

test('固定主角的动作套装与已发布的旧图集引用可以同时解析',()=>{
  const ivy=(id:string,version:number)=>({props:[],places:[{
    id,kind:'speaker',persona:{appearanceId:'ivy',bundleId:'character/ivy/'+version}
  }]});
  const old=ivy('archive/guide',1);
  const pinned=bindPresentation(old);
  const hashes=Object.fromEntries(resolvePresentation(old,pinned).map(asset=>[asset.id,asset.contentHash]));
  assert.equal(hashes['white-villagers'],'22306a4f34ad82c3a477f2fafa059516f5f8b69e961963d9dcb7f2a177281d71');
  assert.equal(hashes['white-portraits'],'def70224ab218398f6adfecc09c1612381fe481c9f17b1d3a16352c67a95d603');
  assert.ok(bindPresentation(ivy('seed/white/ivy',2)).assets.some(asset=>asset.id==='white-villagers-motion'));
  assert.throws(()=>bindPresentation(ivy('archive/guide',2)),/asset_gap .*bundleId/);
});

test('新地图登记 v3 地表，两代旧地表只接受原来发布的版本与指纹组合', () => {
  const map = {props:[], places:[]};
  const originalHash='53d59e72da2de8dbe325f4bb7b77ae279b8e80eb0fd72ee35030233dfeb30fd3';
  const publishedHash='005b5f1e086e357cb7e9cc74ed5e0f9eeab4ab7a516dcf4caa9a4e5e6d24478e';
  const dependencies = bindPresentation(map);
  const ground = dependencies.assets.find(asset=>asset.id==='ground')!;
  assert.deepEqual(ground,{id:'ground',version:3,contentHash:originalHash});
  for(const [version,contentHash] of [[1,originalHash],[2,publishedHash]] as const) {
    Object.assign(ground,{version,contentHash});
    assert.equal(resolvePresentation(map,dependencies).find(asset=>asset.id==='ground'),assetCatalog.get('ground'));
  }
  for(const [version,contentHash] of [[1,publishedHash],[2,originalHash],[3,publishedHash],[4,originalHash]] as const) {
    Object.assign(ground,{version,contentHash});
    assert.throws(()=>resolvePresentation(map,dependencies),/asset_gap manifest\.presentationDependencies\.ground/);
  }
});

test('共享图片准备失败时保留旧世界，重试后只在安全点激活一次', async t=>{
  const {descriptor, files,world}=await fixture();
  const {contentHash,manifest}=descriptor;
  const offer={contentHash,packageId:manifest.packageId,version:manifest.version,target:manifest.target};
  const base='/packages/'+contentHash+'/';
  t.mock.method(globalThis,'fetch',async (url:string)=>{
    if(url.startsWith('/api/packages?')) return Response.json([offer]);
    if(url==='/api/offers/decision') return Response.json({});
    if(url===base+'descriptor.json') return Response.json(descriptor);
    const bytes=files.get(url.slice(base.length));
    assert.ok(bytes);
    return new Response(Uint8Array.from(bytes));
  });
  const failures:string[]=[];
  let preparations=0, committed=0, releases=0, safe=false;
  const manager=new PackageManager(world,{
    async commitActivation() {committed++;}
  } as unknown as SaveCoordinator,{
    async prepare() {
      if(++preparations===1) throw Error('asset_gap ground：模拟图片未解码');
    },
    loadFailed(hash){failures.push(hash);},
    release(hash) {assert.equal(hash,contentHash);releases++;},
    safe:()=>safe, updated:()=>{}, notice:()=>{}
  });
  const before=structuredClone(world.state);
  await manager.check();
  assert.equal(manager.entries.get(contentHash)?.stage,'failed');
  assert.match(manager.entries.get(contentHash)!.diagnostic!,/asset_gap ground/);
  assert.match(manager.entries.get(contentHash)!.detail,/素材未载入.*暂停菜单.*重新载入地图/);
  assert.deepEqual(failures,[contentHash]);
  assert.equal(manager.canReload,true);
  assert.deepEqual(world.state,before);
  await manager.check();
  assert.equal(preparations,1);
  await manager.check('failed');
  assert.equal(manager.canReload,false);
  assert.equal(manager.entries.get(contentHash)?.stage,'staged');
  assert.equal(committed,0);
  safe=true;
  await manager.safePoint();
  await manager.check(true);
  assert.equal(manager.entries.get(contentHash)?.stage,'active');
  assert.equal(world.state.activePackages.length,1);
  assert.equal(committed,1);
  assert.equal(releases,1);
  await manager.check('failed');
  assert.equal(preparations,2);
  assert.deepEqual(failures,[contentHash]);
});
