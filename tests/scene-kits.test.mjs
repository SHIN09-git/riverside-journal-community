import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {z} from 'zod';
import {distance,same} from '../content/seed/regions.ts';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {sampleRuinedPost} from '../content/authoring/sample-ruined-post.mjs';
import {checkPayload,describe,manifestSchema} from '../src/contracts/content.ts';
import {sceneKitVariants} from '../src/contracts/scene-authoring.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {episodePrompt,writeEpisode} from '../src/server/episode-author.mjs';
import {destinationSchema,parseDestinationDraft} from '../src/server/journey-agent.mjs';
import {dangerTiles,localEncounters} from '../src/world/encounters.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';

const intention='去桦林旧哨所，救出被困的送信人。';
const prefix='river/event-a09601';
const placeId=id=>prefix+'/'+id;
const delivered=prefix+'/scene';

function setup(words=intention) {
  const state=newAdventure('riverside-scene-kit-test'),eventId=state.branchId+':1';
  state.whitebriar.victory=eventId;
  state.whitebriar.destination={words,eventId};
  state.player.region=white.pass;
  state.facts.visited.push(white.pass);
  state.chapters=[{rootEventId:eventId,intentEventId:eventId,goal:words,kind:'opening',
    anchorId:white.gate,sourceRegion:white.pass}];
  const events=[],game=new WorldStore(state,undefined,async(_before,_after,batch)=>events.push(...batch));
  const anchor=game.catalog.locate(white.gate).place;
  const foot=game.catalog.route(white.pass,anchor,p=>distance(p,anchor)===1)?.at(-1);
  assert.ok(foot);
  Object.assign(state.player,foot);
  const request={target:{worldId:state.worldId,branchId:state.branchId},authorConfig:{preference:'fast'},
    journey:{...state.chapters[0],depth:1},story:{origin:white.village,detail:words},
    activity:{world:authorWorld(state,game.catalog),clues:[{kind:'quest',text:words,eventId}],
      causalEvents:[{eventId,kind:'intent_expressed',text:words}]},writingScope:{compact:true}};
  return {game,events,request,eventId};
}

async function compile(t,request,draft) {
  const folder=await mkdtemp(path.join(tmpdir(),'riverside-kit-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const play=await writeEpisode(folder,draft,request,prefix);
  const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(folder,'manifest.json'),'utf8')));
  const files=new Map(await Promise.all(manifest.files.map(async file=>[file,await readFile(path.join(folder,file))])));
  const pack=await checkPayload(await describe(manifest,files,'riverside-scene-kit-test'),files);
  return {pack,play,files};
}

async function walk(game,goal) {
  const p=game.state.player;
  const route=game.catalog.route(p.region,p,goal,localEncounters(game.state).filter(e=>e.hp));
  assert.ok(route,'当前位置应能走到目标');
  for(const q of route) assert.ok(await game.perform(w=>w.step(face(w.state.player,q))));
  return route.length;
}

async function enter(game,pack) {
  assert.equal((await game.activate(pack,async()=>{})).phase,'active');
  const result=await game.perform(w=>w.takePassage(delivered));
  assert.ok(result.ok,result.message);
  assert.equal(game.state.player.region,delivered);
}

async function choose(game,id,option=0) {
  const node=game.catalog.get(delivered).episode.moments.find(node=>node.id===id);
  const target=game.catalog.locate(placeId(node.at)).place;
  await walk(game,q=>distance(q,target)===1);
  if(node.reading) {
    const topic=game.topics(target.id).find(topic=>topic.episode?.region.id===delivered && topic.node?.id===id);
    assert.ok(topic);
    await game.perform(w=>w.hearTopic(target.id,topic.topicId));
    assert.ok(Object.values(game.state.readingRecords).some(entry=>entry.title===node.reading.title));
  }
  const result=await game.perform(w=>w.decide(delivered,id,option));
  assert.ok(result.ok,result.message);
}

async function leave(game) {
  const exit=game.catalog.get(delivered).exits.find(e=>e.to===white.pass);
  assert.ok(exit);
  await walk(game,p=>distance(p,exit)===1);
  assert.ok(await game.perform(w=>w.step(face(w.state.player,exit))));
  assert.equal(game.state.player.region,white.pass);
}

const choice=(label,text,action={kind:'decision'})=>({label,outcome:text,action,next:null,pay:null,gain:null,
  land:null,open:false,visitor:null,witness:null});
function kitPreview(request,kitId,variant) {
  const draft=sampleRuinedPost(request),actor=draft.episode.site.people[0];
  draft.sceneKitPlan={kitId,variant,overrides:[]};
  draft.experiencePlan={scope:'entry_fragment',goal:'选择现场接下来的活动。',connection:'这里可以开始一段后续旅程。',
    earlyLead:null,firstAction:{nodeId:'first',choiceIndex:0},remainingWork:['继续本地活动，留下能够回访的结果。']};
  const station=kitId.includes('roadside');
  draft.name=station?'土路驿站':'灯下庭院';
  draft.english=station?'A Roadside Station':'The Lantern Court';
  draft.arrival=station?'树下站着接待客人的周玲。':'大厅外传来琴声。木台和听众区在前面。';
  draft.possibility='先到现场看看。';
  const stage={...actor,slot:'stage',id:'stage',name:'木台的琴架',text:'琴架朝着台下的空地。',
    fixture:{kind:'music-stage',initial:'playing',changes:[]}};
  const person=station?{...actor,slot:'reception',id:'host',name:'守驿人周玲',role:'resident',text:'路口的车多，进来些说话。'}:
    {...actor,slot:'musician',id:'artist',name:'乐手周玲',role:'resident',text:'我今天拿的是木琴。'};
  const stop={action:{kind:'fixture',operation:'rest-stage',from:null,cost:null,followup:null},flavor:null,
    next:null,land:null,open:false,visitor:null,witness:null};
  draft.episode={
    choiceContract:'choice-actions/v1',anchor:white.gate,route:null,changes:[],playContract:null,
    site:{open:true,passage:'到现场看看',people:station?[person]:[stage,person],encounters:[]},
    moments:[{id:'first',at:'local/'+(station?'host':'stage'),on:'choice',tile:null,reading:null,
      text:station?'守驿人放下手上的账本，听你说话。':'台上奏起了琴曲。',choices:[station?
        choice('问路牌的位置','守驿人指了指土路旁的牌子，说过了弯还能看见。'):stop]}]
  };
  return draft;
}

test('六个场景构图用共享素材编译，站点、入口、出口、舞台及旧稿走正常内容包校验',async t=>{
  for(const [kitId,variants] of Object.entries(sceneKitVariants)) for(const variant of variants) {
    const {game,request,events}=setup();
    const ruin=kitId.includes('ruined'),kind=ruin?'complete_scene':'entry_fragment';
    const draft=ruin?sampleRuinedPost(request):kitPreview(request,kitId,variant);
    draft.sceneKitPlan.variant=variant;
    // The second layout reflects the ruin. Move only the registered bridge action.
    if(variant==='western-ford') draft.episode.moments.find(n=>n.id==='side-bridge').choices[0].land.x=3;
    const {pack,play}=await compile(t,{...request,deliveryScope:kind},draft);
    assert.equal(play.sceneKit.variant,variant);
    assert.equal(play.sceneKit.authoredProps,0);
    assert.ok(play.sceneKit.compiledProps>=12);
    assert.equal(pack.region.deliveryScope,kind);
    assert.equal(pack.region.episode.site.soundscape,
      ruin?'ruined-post':kitId.includes('inn')?'roadside-inn':'quiet-field');
    assert.ok(pack.descriptor.manifest.presentationDependencies.assets.some(asset=>asset.id==='opening-props' || asset.id==='fences'));
    await enter(game,pack);
    await choose(game,ruin?'intro':'first');
    if(kitId.includes('inn')) {
      assert.equal(pack.region.episode.site.music,'market-reel');
      assert.equal(game.catalog.locate(placeId('stage')).place.fixture.state,'resting');
      assert.equal(events.find(e=>e.kind==='choice_committed').payload.fixtureReceipt.operation,'rest-stage');
    }
    assert.equal(game.state.chapters.at(-1).result,undefined);
    await leave(game);
  }
  const {request}=setup(firstStops[2]);
  const legacy=sampleFrontier(request);
  assert.ok(legacy.episode.site.props.length>0);
  const {pack,play}=await compile(t,request,legacy);
  assert.equal(pack.region.name,legacy.name);
  assert.equal(pack.region.deliveryScope,undefined);
  assert.equal(play.delivery,undefined);
});

test('同一作者合同选材，拒绝越槽、漏算路线、短容量、假兑现和误报入口片段',async t=>{
  const {request,eventId}=setup();
  request.planningFacts={capabilities:['choice-actions/v1','site-fixtures/v2','interaction/v1'],intents:{},choices:{}};
  request.deliveryScope='complete_scene';
  const draft=sampleRuinedPost(request);
  const shape=destinationSchema(request);
  assert.doesNotThrow(()=>z.toJSONSchema(shape));
  assert.deepEqual(parseDestinationDraft(request,{proposal:{kind:'episode',causes:[eventId],reads:[],content:draft}}).sceneKitPlan,draft.sceneKitPlan);
  assert.match(episodePrompt(request),/同一次写作选 sceneKitPlan/);
  assert.doesNotMatch(episodePrompt(request),/第一站可以很小|先交一处可抵达的现场|小场景/);
  const bad=async(change,message)=>{
    const edited=structuredClone(draft);change(edited);
    await assert.rejects(writeEpisode(undefined,edited,request,prefix),message);
  };
  await bad(d=>{delete d.experiencePlan;},/交付范围/);
  await bad(d=>{d.sceneKitPlan.overrides=[{slot:'sealed-gate',position:'alternate'}];},/无可用替代位置/);
  await bad(d=>{d.episode.site.people[1].slot='__proto__';},/invalid_format/);
  await bad(d=>{d.episode.moments.find(n=>n.id==='side-bridge').choices[0].land.x=1;},/超出组合/);
  await bad(d=>{d.experiencePlan.routes.pop();},/未被逐条纳入/);
  await bad(d=>{d.experiencePlan.routes[1].segments[3].estimateSeconds=[1,10];},/设计预算不足/);
  await bad(d=>{d.experiencePlan.routes[0].payoff.effect='resource';},/可核验/);
  await bad(d=>{d.experiencePlan.earlyLead.after.nodeId='compare-letter';},/前两项/);
  const preview=kitPreview(request,'kit/roadside-station/v1','oak-crossroads');
  await assert.rejects(writeEpisode(undefined,preview,request,prefix),/交付范围/);
  preview.episode.playContract={...draft.episode.playContract,chapterEnds:[{nodeId:'first',choiceIndex:0,state:'completed'}]};
  await assert.rejects(writeEpisode(undefined,preview,{...request,deliveryScope:'entry_fragment'},prefix),/保留完整目标待办/);

  const previousSetup=setup(firstStops[2]),legacy=sampleFrontier(previousSetup.request);
  await assert.rejects(writeEpisode(undefined,legacy,{...previousSetup.request,deliveryScope:'entry_fragment'},prefix),/customScene/);
  const custom=kitPreview(request,'kit/roadside-station/v1','oak-crossroads');
  delete custom.sceneKitPlan;
  custom.customScene={reason:'different-terrain',explanation:'玩家沿河找露出来的水位刻痕，需要在水口旁安排近岸路线。'};
  const {slot,...person}=custom.episode.site.people[0];
  custom.episode.site={width:18,height:12,ground:'g',open:true,passage:'沿河岸去驿站',patches:[],props:[],people:[{...person,x:8,y:5}]};
  const controlled=await compile(t,{...request,deliveryScope:'entry_fragment'},custom);
  assert.equal(controlled.play.delivery.status,'partial');
});

async function fight(game,events) {
  const foe=()=>game.state.encounters.members[placeId('guard')];
  await walk(game,p=>p.x===foe().x && p.y===foe().y+2);
  for(let turn=0;turn<40 && foe().hp;turn++) {
    if(foe().guard?.recovery) {
      await walk(game,p=>distance(p,foe())===1);
      assert.ok((await game.perform(w=>w.attack(foe().id))).ok);
    } else if(dangerTiles(foe()).some(tile=>same(tile,game.state.player)))
      await walk(game,p=>!dangerTiles(foe()).some(tile=>same(tile,p)));
    await game.perform(w=>w.enemyTurn());
  }
  assert.equal(foe().hp,0);
  assert.ok(events.some(e=>e.kind==='combat_evaded' && e.targetIds.includes(foe().id)));
}

for(const name of ['front-guard','side-bridge']) test('桦林旧哨所完整走完 '+name+'，独立兑现且能返回',async t=>{
  const {game,request,events}=setup(), side=name==='side-bridge';
  const {pack,play}=await compile(t,{...request,deliveryScope:'complete_scene'},sampleFrontier(request));
  await enter(game,pack);
  assert.ok(!(await game.perform(w=>w.decide(delivered,'release',0))).ok,'尚未解决障碍，无法直接救人');
  assert.equal(game.catalog.locate(placeId('door')).place.fixture.state,'closed');
  assert.equal(game.catalog.locate(placeId('courier')),undefined);
  await choose(game,'intro');
  const lead=pack.region.earlyLead,section=structuredClone(game.state.chapters);
  assert.equal(lead.after.nodeId,'intro');
  assert.ok((await game.perform(w=>w.reserveUpcomingPlan(lead.words,lead.anchorId,'accepted-early-lead'))).ok);
  assert.deepEqual(game.state.chapters,section);
  await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',side?1:0);
  if(side) {
    assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'w');
    await choose(game,'check-ropes');await choose(game,'side-bridge');
    await walk(game,p=>p.y===9 && p.x===20);
    assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'b');
    assert.equal(game.state.encounters.members[placeId('guard')].hp,5);
  } else {
    await fight(game,events);
    assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'w');
  }
  assert.equal(game.state.chapters.at(-1).result,undefined);
  await choose(game,'release');
  const latch=events.find(e=>e.kind==='choice_committed' && e.payload.nodeId==='release');
  assert.deepEqual(latch.payload.fixtureReceipt.transitions,[{fixtureId:placeId('door'),before:'closed',after:'open'}]);
  assert.equal(game.catalog.locate(placeId('courier')).region.id,delivered);
  assert.equal(game.state.chapters.at(-1).result,undefined);
  await choose(game,'testimony');await choose(game,'compare-letter');await choose(game,'settle');
  assert.equal(game.state.chapters.at(-1).result.state,'completed');
  assert.equal(game.state.upcomingPlan.status,'binding');
  const steps=events.filter(e=>['choice_committed','world_reacted'].includes(e.kind)).map(e=>e.payload.nodeId);
  const plan=play.delivery.routes.find(route=>route.id===name);
  assert.equal(steps.length,plan.stepCount);
  assert.equal(play.delivery.humanObservedSeconds,null);
  assert.equal(play.delivery.durationSource,'design_estimate');
  assert.ok(Object.values(game.state.edits.evidence).some(record=>record.text.includes('外码头')));
  await leave(game);
  const saved=await restoreWorld(game.state,game.state.buildId,async()=>pack);
  assert.equal(saved.catalog.locate(placeId('door')).place.fixture.state,'open');
  assert.equal(saved.catalog.get(delivered).places.filter(p=>p.id===placeId('courier')).length,1);
});

test('开场可以拒绝和回程，可合法放下目标，门和送信人没有提前改变',async t=>{
  const {game,request,events}=setup();
  const {pack}=await compile(t,request,sampleRuinedPost(request));
  await enter(game,pack);
  await walk(game,p=>distance(p,game.catalog.locate(placeId('distress')).place)===1);
  assert.ok((await game.perform(w=>w.refuseOpportunity(delivered,'intro',placeId('distress')))).ok);
  assert.equal(events.findLast(e=>e.kind==='opportunity_declined').payload.nodeId,'intro');
  assert.ok(Object.values(game.state.experienceLedger).some(record=>record.regionId===delivered && record.state==='declined'));
  await leave(game);
  assert.ok((await game.perform(w=>w.chapterDecision('abandon'))).ok);
  assert.equal(game.state.chapters.at(-1).result.state,'abandoned');
  assert.equal(game.catalog.locate(placeId('door')).place.fixture.state,'closed');
  assert.equal(game.catalog.locate(placeId('courier')),undefined);
});
