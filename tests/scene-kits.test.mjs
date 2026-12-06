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
import {applyDraftPatch,assertBoundedRevision,chapterEndPatchFromRevision,digest,episodeDiagnostic,repairablePaths} from '../src/server/generation-recovery.mjs';
import {destinationSchema,parseDestinationDraft} from '../src/server/journey-agent.mjs';
import {dangerTiles,localEncounters} from '../src/world/encounters.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';
import {topicsAt} from '../src/world/topics.ts';
import {kitPreview} from './fixtures/scene-kit-preview.mjs';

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
    const topic=topicsAt(game.state,game.catalog,target).find(topic=>topic.episode?.region.id===delivered && topic.node?.id===id);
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
    if(ruin) {
      for(const [slot,view] of [['side-lever','crank'],['letter','letter']]) {
        const actor=draft.episode.site.people.find(person=>person.slot===slot);
        assert.equal(pack.region.places.find(place=>place.id===placeId(actor.id)).propView,view);
      }
    }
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

async function crossSideBridge(game) {
  assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'w');
  await choose(game,'check-ropes');await choose(game,'side-bridge');
  await walk(game,p=>p.y===9 && p.x===20);
  assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'b');
  assert.equal(game.state.encounters.members[placeId('guard')].hp,5);
}

for(const name of ['front-guard','side-bridge']) test('桦林旧哨所完整走完 '+name+'，独立兑现且能返回',async t=>{
  const {game,request,events}=setup(), side=name==='side-bridge';
  const {pack,play}=await compile(t,{...request,deliveryScope:'complete_scene'},sampleFrontier(request));
  await enter(game,pack);
  assert.ok(!(await game.perform(w=>w.decide(delivered,'release',0))).ok,'尚未解决障碍，无法直接救人');
  assert.equal(game.catalog.locate(placeId('door')).place.fixture.state,'closed');
  assert.equal(game.catalog.locate(placeId('courier')),undefined);
  await choose(game,'intro');
  assert.ok(!(await game.perform(w=>w.decide(delivered,'settle',0))).ok,'不能在刚听到求救时直接认定公主去向');
  const lead=pack.region.earlyLead,section=structuredClone(game.state.chapters);
  assert.equal(lead.after.nodeId,'intro');
  assert.ok((await game.perform(w=>w.reserveUpcomingPlan(lead.words,lead.anchorId,'accepted-early-lead'))).ok);
  assert.deepEqual(game.state.chapters,section);
  await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',side?1:0);
  if(side) await crossSideBridge(game);
  else {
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
  t.diagnostic(JSON.stringify({route:name,operator:'world_store_automation',steps,estimateSeconds:plan.estimateSeconds,
    humanObservedSeconds:null,guardHp:game.state.encounters.members[placeId('guard')].hp,
    sideBridge:game.catalog.get(delivered).grid.terrain[9][20]==='b',
    readingCount:Object.values(game.state.readingRecords).filter(item=>item.category==='document').length,
    doorway:game.catalog.locate(placeId('door')).place.fixture.state,courierCopies:1,returnedTo:game.state.player.region}));
});

test('送信人获救后可以暂不确认邮路，主目标按失败记录，保留人物和回程',async t=>{
  const {game,request}=setup();
  const {pack}=await compile(t,request,sampleRuinedPost(request));
  await enter(game,pack);
  await choose(game,'intro');await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',1);
  await crossSideBridge(game);await choose(game,'release');await choose(game,'testimony');await choose(game,'compare-letter',1);
  assert.equal(game.state.chapters.at(-1).result.state,'failed');
  assert.equal(game.catalog.locate(placeId('door')).place.fixture.state,'open');
  assert.equal(game.catalog.locate(placeId('courier')).region.id,delivered);
  assert.ok(!Object.keys(game.state.edits.evidence).some(key=>key.endsWith('/birch-post-north-route')));
  await leave(game);
});

test('自愿离开的冲突只允许局部清除失败登记，保留选择本身和成功结尾',async t=>{
  const {game,request,eventId}=setup();
  request.deliveryScope='complete_scene';
  const draft=sampleRuinedPost(request);
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:draft}};
  draft.experiencePlan.optionalExits[0].state='abandoned';
  const base={sha256:digest(JSON.stringify(raw))};
  let issue;
  await assert.rejects(writeEpisode(undefined,draft,request,prefix),error=>{
    issue=episodeDiagnostic(error,raw);
    return issue?.code==='voluntary_exit_failure_conflict';
  });
  assert.equal(issue.pointer,'/proposal/content/episode/playContract/chapterEnds/1');
  assert.match(issue.message,/compare-letter\/1.*remove/);
  const paths=repairablePaths([issue],raw);
  assert.deepEqual(paths,[issue.pointer]);
  const operation={op:'remove',path:issue.pointer,oldValue:issue.oldValue};
  const patch={baseDraftHash:base.sha256,operations:[operation]};
  const revised=applyDraftPatch(base,raw,patch,paths,[issue]);
  const expected=structuredClone(raw);
  expected.proposal.content.episode.playContract.chapterEnds.pop();
  assert.deepEqual(revised,expected);
  assert.equal(draft.episode.playContract.chapterEnds[1].state,'failed');
  assert.deepEqual(chapterEndPatchFromRevision(base,raw,revised).patch,patch);
  const altered=structuredClone(revised);
  altered.proposal.content.episode.moments[0].choices[0].pay={item:'gold',amount:1};
  assert.equal(chapterEndPatchFromRevision(base,raw,altered),undefined);
  assert.throws(()=>assertBoundedRevision(raw,altered));
  assert.throws(()=>applyDraftPatch(base,raw,patch,paths,[]));
  assert.throws(()=>applyDraftPatch(base,raw,{...patch,operations:[{...operation,oldValue:{}}]},paths,[issue]));

  const actualFailure=structuredClone(raw);
  actualFailure.proposal.content.experiencePlan.optionalExits[0].state='failed';
  assert.deepEqual(repairablePaths([issue],actualFailure),[]);
  assert.throws(()=>applyDraftPatch(base,actualFailure,patch,paths,[issue]));
  assert.equal(chapterEndPatchFromRevision(base,actualFailure,revised),undefined);
  const hasNextGoal=structuredClone(raw);
  const endings=hasNextGoal.proposal.content.episode.playContract.chapterEnds;
  endings[1].nextGoals=structuredClone(endings[0].nextGoals);
  assert.deepEqual(repairablePaths([issue],hasNextGoal),[]);

  const {pack}=await compile(t,request,revised.proposal.content);
  await enter(game,pack);
  await choose(game,'intro');await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',1);
  await crossSideBridge(game);await choose(game,'release');await choose(game,'testimony');await choose(game,'compare-letter',1);
  assert.equal(game.state.chapters.at(-1).result,undefined);
  await leave(game);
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
