import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {distance,same,seedCatalog} from '../content/seed/regions.ts';
import {whiteMaps} from '../content/seed/white-maps.ts';
import {checkDescriptor, checkPayload, describe, readJSON, sha256} from '../src/contracts/content.ts';
import {storyOrigin} from '../src/contracts/story.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {episodePrompt, writeEpisode} from '../src/server/episode-author.mjs';
import {authorWorld} from '../src/world/episodes.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';

test('来源字段接受固定地图和既有命名空间，并拒绝未登记的固定地区格式', () => {
  for (const regionId of [...Object.keys(seedCatalog.all),...Object.keys(whiteMaps)])
    assert.equal(storyOrigin.parse(regionId), regionId);
  for (const regionId of ['river/event-abcdef/scene', 'module/north-fair/market'])
    assert.equal(storyOrigin.parse(regionId), regionId);
  for (const value of ['banner-crossing', 'Banner-Pass', 'river/scene', 'river/name/scene/extra', 'river/../scene',
    'a/'.repeat(2)+'b'.repeat(157)])
    assert.equal(storyOrigin.safeParse(value).success, false, value);
});

function chapter() {
  const anchorId = 'seed/white/rowan', sourceRegion = 'banner-pass', rootEventId = 'local:1';
  const journey = {kind:'chapter', anchorId, sourceRegion, rootEventId, intentEventId:rootEventId, depth:1,
    goal:'当面向洛安问这份粮给谁'};
  const story = {origin:sourceRegion, place:'断旗关', speaker:'守卫洛安', detail:journey.goal, choice:'custom'};
  const world = {places:[{id:anchorId, region:sourceRegion, name:story.speaker, kind:'speaker'}],
    ports:[{id:'seed/port/forest-bank',region:'woods'}, {id:'seed/port/road-bank',region:'road'}]};
  const request = {journey, story, activity:{world, clues:[], causalEvents:[], evidence:[]}};
  const choice = {label:'问收粮的人家', outcome:'洛安指了指阿禾家的木门。', next:null, pay:null, gain:null,
    open:false, land:null, witness:null, visitor:null};
  const draft = {name:'关口问粮', english:'Grain at the Pass', arrival:'守卫洛安正在关口。', possibility:'问谁收粮。', basisIndex:0,
    episode:{anchor:anchorId, route:null, site:null, moments:[{id:'ask', at:anchorId, on:'choice',
      text:'洛安朝木桥村望了望。', choices:[choice]}]}};
  return {request, draft};
}

test('作者收到选定起点和已知路口，普通新章沿选定起点往返', async () => {
  const {request,draft} = chapter();
  const context=JSON.parse(episodePrompt(request).split('\n\n').find(part=>part.startsWith('{')));
  assert.deepEqual(context.journey,request.journey);
  assert.deepEqual(context.world.ports,request.activity.world.ports);
  draft.episode.route = {from:'seed/port/forest-bank', to:'seed/port/road-bank', label:'山间近路'};
  await assert.rejects(writeEpisode(undefined, draft, request, 'river/event-abcdef'), /episode\.route.*null/);
});

test('合法地区名和合法命名空间不能冒充开章入口所在地区', async () => {
  const {request,draft} = chapter();
  for (const origin of ['town','river/unvisited/scene']) {
    const wrongOrigin = {...request,story:{...request.story,origin}};
    await assert.rejects(writeEpisode(undefined, draft, wrongOrigin, 'river/event-abcdef'),
      /story\.origin.*journey\.sourceRegion/);
    const wrongAnchorRegion = {...wrongOrigin,journey:{...request.journey,sourceRegion:origin}};
    await assert.rejects(writeEpisode(undefined, draft, wrongAnchorRegion, 'river/event-abcdef'),
      /seed\/white\/rowan/);
  }
});

test('新章在原地区亲手开通往返通道，跨图后才触发抵达',async t=>{
  const scratch=await mkdtemp(path.join(tmpdir(),'riverside-chapter-passage-'));
  t.after(()=>rm(scratch,{recursive:true,force:true}));
  const initial=newAdventure('chapter-passage'), events=[];
  const game=new WorldStore(initial,undefined,async (_before,_after,items)=>{events.push(...items);});
  const {request,draft}=chapter();
  Object.assign(request.journey,{anchorId:white.ivy,sourceRegion:white.village});
  request.story.origin=white.village;
  request.target={worldId:initial.worldId,branchId:initial.branchId};
  request.activity.world=authorWorld(game.state,game.catalog);
  const choice=draft.episode.moments[0].choices[0];
  draft.episode={
    anchor:white.ivy,route:null,
    site:{width:16,height:12,ground:'g',open:false,passage:'沿小径去看新告示',patches:[],props:[],
      people:[{id:'notice',name:'岔路告示',role:'sign',x:7,y:6,text:'这里标着归路。'}]},
    moments:[
      {id:'leave',on:'choice',at:white.ivy,text:'伊芙指着还没开的便门。',choices:[
        {...choice,label:'请她开门',outcome:'伊芙推开小门，退到一边。',open:true,next:'arrive'},
        {...choice,label:'留在村里',outcome:'伊芙等在门旁。'}]},
      {id:'arrive',on:'enter',at:'site',text:'小径尽头立着一块告示。',choices:[
        {...choice,label:'到了岔路口',outcome:'告示就在前面。',next:'read'}]},
      {id:'read',on:'choice',at:'local/notice',text:'告示上画着回村的路。',choices:[
        {...choice,label:'看看归路',outcome:'南口的小径回到伊芙身边。'}]}
    ]
  };
  const packageId='river/event-abcdef';
  for(const target of ['local/notice',white.gate]) {
    const bad=structuredClone(draft);
    bad.episode.moments[0].at=target;
    await assert.rejects(writeEpisode(scratch,bad,request,packageId),error=>
      error.code==='chapter_passage_unreachable' && error.draftPath.join('/')==='episode/site/open');
  }
  await writeEpisode(scratch,draft,request,packageId);
  const manifest=readJSON(await readFile(path.join(scratch,'manifest.json')));
  const entry='regions/scene.json', files=new Map([[entry,await readFile(path.join(scratch,entry))]]);
  const pack=await checkPayload(await describe(manifest,files,initial.buildId),files);
  const walk=async predicate=>{
    const start=game.state.player, route=game.catalog.route(start.region,start,predicate);
    assert.ok(route);
    for(const point of route) assert.ok(await game.perform(d=>d.step(face(d.state.player,point))));
  };
  const activation=await game.activate(pack,async()=>{});
  assert.equal(activation.phase,'active');
  const ref=activation.ref;
  const where=game.catalog.locate(white.ivy).place;
  await walk(point=>distance(point,where)===1);
  assert.equal((await game.perform(d=>d.takePassage(ref.regionId))).ok,false);
  assert.equal((await game.perform(d=>d.decide(ref.regionId,'leave',0))).ok,true);
  assert.equal(game.state.player.region,white.village);
  assert.equal(events.filter(event=>event.kind==='region_entered').length,0);
  assert.equal((await game.perform(d=>d.takePassage(ref.regionId))).ok,true);
  assert.equal(game.state.player.region,ref.regionId);
  assert.deepEqual(game.state.decisions[ref.regionId],[0,0]);
  const exit=game.catalog.get(ref.regionId).exits.find(exit=>exit.to===white.village);
  assert.ok(exit);
  await walk(point=>same(point,exit));
  assert.equal(game.state.player.region,white.village);
  assert.equal(distance(game.state.player,where),1);
  assert.deepEqual(events.filter(event=>event.kind==='region_entered').map(event=>event.payload.to),
    [ref.regionId,white.village]);
});

const fixture = process.env.RIVERSIDE_FIXED_CHAPTER_FIXTURE ??
  fileURLToPath(new URL('./fixtures/fixed-chapter/',import.meta.url));
test('洛安送粮两份真实拒稿均可原样写包并重新读取', async (t) => {
  const saved = name => readFile(path.join(fixture,name));
  const request = readJSON(await saved('原请求.json'));
  const {buildId,jobId,attempts} = readJSON(await saved('旧版来源.json'));
  const scratch = await mkdtemp(path.join(tmpdir(),'riverside-fixed-region-'));
  t.after(() => rm(scratch, {recursive:true,force:true}));
  const previous = process.env.RIVERSIDE_RUNTIME_DIR;
  process.env.RIVERSIDE_RUNTIME_DIR = path.join(scratch,'runtime');
  const {packCandidate} = await import('../src/server/packages.mjs').finally(() => {
    if (previous === undefined) delete process.env.RIVERSIDE_RUNTIME_DIR;
    else process.env.RIVERSIDE_RUNTIME_DIR = previous;
  });
  const anchor = request.activity.world.places.find(p => p.id === request.journey.anchorId);
  assert.equal(anchor.id,'seed/white/rowan');
  assert.equal(request.story.origin,anchor.region);
  assert.equal(request.activity.world.chapter.sourceRegion,anchor.region);
  for (const {attempt,sceneHash} of attempts) {
    const {proposal:{content,causes,reads}} = readJSON(await saved('原稿-'+attempt+'.json'));
    const packageId = 'river/event-' + jobId.replaceAll('-','');
    const source = path.join(scratch,'attempt-'+attempt);
    await mkdir(source);
    const play = await writeEpisode(source,{...content,authorBasis:{causes,reads}},request,packageId);
    const entry = 'regions/scene.json';
    const bytes = await readFile(path.join(source,entry));
    assert.equal(await sha256(bytes),sceneHash,'重写后的现场地图须与当时失败候选一致');
    const manifest = await saved('旧版清单-'+attempt+'.json');
    await writeFile(path.join(source,'manifest.json'),manifest);
    const built = await packCandidate(source,request.target,buildId);
    const raw = readJSON(await readFile(path.join(built,'descriptor.json')));
    const descriptor = await checkDescriptor(raw,raw.contentHash);
    const files = new Map([[entry,await readFile(path.join(built,entry))]]);
    const {region} = await checkPayload(descriptor,files);
    assert.equal(region.name,'给阿禾家留住麦种');
    assert.equal(region.episodeOrigin,'banner-pass');
    assert.equal(region.episode.anchor,anchor.id);
    assert.equal(region.episode.route,null);
    assert.equal(region.journey.intentEventId,request.journey.intentEventId);
    assert.equal(descriptor.manifest.candidate.novelty.structure,play.novelty.structure);
    t.diagnostic(JSON.stringify({attempt,sceneHash,contentHash:descriptor.contentHash,region:region.id,
      origin:region.episodeOrigin,anchor:region.episode.anchor}));
  }
});
