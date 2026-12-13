import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {distance} from '../content/seed/regions.ts';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {checkPayload,describe} from '../src/contracts/content.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {episodePrompt,legacyOpeningPassageFailure,normalizeOpeningKitPassage,openingKitPassage,writeEpisode} from '../src/server/episode-author.mjs';
import {openingGateReviewConflict,readStoryCandidate} from '../src/server/story-review.mjs';
import {authorWorld,gateDeparture} from '../src/world/episodes.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';
import {whiteBattle} from '../src/world/whitebriar.ts';
import {kitPreview} from './fixtures/scene-kit-preview.mjs';

const packageId='river/event-f9a21b';

function fixture() {
  const state=newAdventure('test'), eventId=state.branchId+':2';
  const {whitebriar}=state;
  whitebriar.destination={words:firstStops[0],eventId};
  whitebriar.alarm=true;
  whitebriar.soldiers.forEach(enemy=>enemy.hp=0);
  state.chapters=[{rootEventId:eventId,intentEventId:eventId,kind:'opening',anchorId:white.gate,sourceRegion:white.pass,goal:firstStops[0]}];
  state.player.region=white.pass;
  state.facts.visited.push(white.pass);
  const game=new WorldStore(state), gate=game.catalog.locate(white.gate).place;
  Object.assign(state.player,game.catalog.route(white.pass,gate,p=>distance(p,gate)===1).at(-1));
  const clue={kind:'quest',text:firstStops[0],eventId};
  const request={target:{worldId:state.worldId,branchId:state.branchId},journey:{...state.chapters[0],depth:1},
    story:{origin:white.village,detail:firstStops[0]},activity:{world:authorWorld(state,game.catalog),clues:[clue],causalEvents:[]}};
  const draft=kitPreview(request,'kit/roadside-station/v1','oak-crossroads');
  const {episode}=draft;
  delete draft.experiencePlan;
  episode.site.open=false;
  const pick=(label,outcome,next,open)=>({label,outcome,next,open,pay:null,gain:null,land:null,witness:null,visitor:null,action:{kind:'decision'}});
  episode.moments.unshift({id:'depart',on:'choice',at:white.gate,tile:null,reading:null,text:'关外驿道通向驿站。开关后可从这里往返。',choices:[
    pick('出关走驿道','你记住了去驿站的岔路。','first',true),pick('暂不出关','你收好了路引。',null,false)]});
  return {game,gate,request,draft};
}

test('组合首图打开物理往返，原稿与节点不变，胜利之前仍无法出关',async t=>{
  const {game,gate,request,draft}=fixture(), original=structuredClone(draft);
  const directory=await mkdtemp(path.join(tmpdir(),'riverside-first-passage-'));
  t.after(()=>rm(directory,{recursive:true}));
  const play=await writeEpisode(directory,draft,request,packageId);
  assert.deepEqual(draft,original);
  assert.deepEqual(play.openingPassage,{nodeId:'depart',choiceIndex:0,path:'/episode/site/open',oldValue:false,value:true,
    redundantChoiceOpenPath:'/episode/moments/0/choices/0/open'});
  const manifest=JSON.parse(await readFile(path.join(directory,'manifest.json'),'utf8'));
  const files=new Map(await Promise.all(manifest.files.map(async file=>[file,await readFile(path.join(directory,file))])));
  const pack=await checkPayload(await describe(manifest,files,'test'),files);
  assert.equal(pack.region.episode.site.open,true);
  assert.deepEqual(pack.region.episode.moments[0].choices[0],{...original.episode.moments[0].choices[0],open:false});
  assert.equal(pack.region.episode.moments[0].choices[1].next,null);
  assert.equal((await game.activate(pack,async()=>{})).phase,'active');
  const blocked=await game.perform(world=>world.takePassage(pack.region.id));
  assert.equal(blocked.ok,false);
  assert.match(blocked.text,/禁令仍锁着关门/);
  const warden=whiteBattle(game.state).foes.find(enemy=>enemy.id===white.warden);
  Object.assign(game.state.player,{x:warden.x-1,y:warden.y});
  game.state.whitebriar.sword=true;
  Object.assign(game.state.whitebriar.boss,{hp:2,pose:'stunned',struck:false});
  assert.ok((await game.perform(world=>world.attack(white.warden))).ok);
  assert.ok(game.state.whitebriar.victory);
  const route=game.catalog.route(white.pass,game.state.player,p=>distance(p,gate)===1);
  assert.ok(route);
  for(const point of route) assert.ok(await game.perform(world=>world.step(face(world.state.player,point))));
  const region=game.catalog.get(pack.region.id);
  assert.deepEqual(gateDeparture(game.state,region),{node:'depart',index:0});
  for(const change of [
    e=>e.moments[0].choices[0].pay={item:'gold',amount:1},
    e=>e.moments[0].choices[1].next='first',
    e=>e.playContract={promises:[{acceptedBy:{nodeId:'depart',choiceIndex:0}}]},
  ]) {
    const episode=structuredClone(region.episode);
    change(episode);
    assert.equal(gateDeparture(game.state,{...region,episode}),undefined);
  }
  assert.ok((await game.perform(world=>world.takePassage(pack.region.id))).ok);
  assert.equal(game.state.player.region,pack.region.id);
  assert.deepEqual(game.state.decisions[pack.region.id],[0]);
  assert.equal(gateDeparture(game.state,region),undefined);
  assert.match(episodePrompt(request),/site\.open=true[\s\S]*物理通道[\s\S]*真实解除断旗关/);
});

test('审读收到和实机一致的首站通路及内置关门证据，仍返回实际审读意见',async()=>{
  const {request,draft}=fixture();
  const passage=openingKitPassage(draft,request);
  const episode=normalizeOpeningKitPassage(draft.episode,passage);
  const gate={anchorId:white.gate,sourceRegion:white.pass,physicalPassage:'host_built',requires:'defeat_warden',
    victoryEvent:{eventId:request.target.branchId+':25',kind:'combat_resolved',targetIds:[white.gate,white.warden]}};
  const issue={kind:'fixture_conflict',path:'episode.moments[0].choices[0].outcome',
    quote:draft.episode.moments[0].choices[0].outcome,fix:'仍须核对提到的路标。'};
  const authors={draft(_target,_dir,_shape,prompt){
    assert.match(prompt,/真实进入|实际进入仍须战胜守关人/);
    const data=JSON.parse(prompt.split('\n').find(line=>line.startsWith('{"intent":')));
    assert.deepEqual(data.openingGate,gate);
    assert.equal(data.candidate.episode.site.open,true);
    assert.equal(data.candidate.episode.moments[0].choices[0].open,false);
    assert.equal(data.candidate.episode.moments[0].choices[0].outcome,issue.quote);
    return {issues:[issue]};
  }};
  const result=await readStoryCandidate(authors,undefined,request,{...draft,episode},new AbortController().signal,()=>{},'test',
    undefined,undefined,gate);
  assert.deepEqual(result,[issue]);
  assert.equal(openingGateReviewConflict(result,passage),true);
  assert.equal(openingGateReviewConflict([{...issue,kind:'language'}],passage),false);
  assert.equal(openingGateReviewConflict([{...issue,path:'episode.moments[1].choices[0].outcome'}],passage),false);
  assert.equal(openingGateReviewConflict([issue,issue],passage),false);
});

test('有代价或奖励、依赖物资、从别处开路及手写首图沿用原门禁',async()=>{
  const {request,draft}=fixture();
  const expectClosed=error=>error.code==='opening_kit_passage' && error.draftPath.join('.')==='episode.site.open';
  for(const edit of [
    d=>{d.episode.moments[0].choices[0].pay={item:'gold',amount:1};},
    d=>{d.episode.moments[0].choices[0].gain={item:'grain',amount:1};},
    d=>{d.episode.moments[0].at=white.ivy;},
    d=>{d.episode.moments[0].choices[0].open=false;},
    d=>{d.authorBasis={reads:[{kind:'supplies-status'}]};},
    d=>{d.episode.moments.at(-1).choices[0].open=true;}
  ]) {
    const invalid=structuredClone(draft);edit(invalid);
    assert.equal(openingKitPassage(invalid,request),undefined);
    await assert.rejects(writeEpisode(undefined,invalid,request,packageId),expectClosed);
  }
  assert.equal(openingKitPassage(draft,{...request,journey:{...request.journey,kind:'chapter'}}),undefined);
  assert.equal(openingKitPassage({...draft,episode:{...draft.episode,route:{}}},request),undefined);
  const older=sampleFrontier(request);
  older.episode.site.open=false;
  await assert.rejects(writeEpisode(undefined,older,request,packageId),error=>error.message===legacyOpeningPassageFailure);
});
