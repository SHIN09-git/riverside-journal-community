import test from 'node:test';
import {z} from 'zod';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { sampleEpisode } from '../content/authoring/sample-episode.mjs';
import { face, WorldStore, newWorld } from '../src/world/store.ts';
import { authorWorld, episodeEntries, experiences } from '../src/world/episodes.ts';
import { restoreWorld } from '../src/runtime/packages.ts';
import { checkEpisode, episodeShapeFor, worldContext } from '../src/contracts/episode.ts';
import { describe, manifestSchema, checkPayload } from '../src/contracts/content.ts';
import { describeEpisode, writeEpisode } from '../src/server/episode-author.mjs';
import { river,riverPorts } from '../content/seed/water-day.ts';
import { distance,geometry,RegionCatalog,same } from '../content/seed/regions.ts';
import { evidenceNotes, serviceOpen } from '../src/world/patches.ts';
import {localEncounters} from '../src/world/encounters.ts';
import {combatWarning} from '../src/client/combat-warning.ts';
import {soundLocation} from '../src/client/opening-soundscape.ts';
import {openingTopic,topicsAt} from '../src/world/topics.ts';
import {deriveQuestMarkers,describeGoal,goals,resolveActiveGoal} from '../src/world/goals.ts';
import {answerFor,questionsFor} from '../src/world/news.ts';
import {revisitablePassage,routeTo} from '../src/world/navigation.ts';
import {millEpisode} from '../content/authoring/sample-mill.mjs';
import {authorFactPredicates} from '../src/contracts/candidate.ts';

async function fixture(story, kind, text, edit, setup, existing, packageId='river/event-a10001') {
  const store = existing?.store ?? new WorldStore(newWorld('riverside-m3-episode'));
  setup?.(store);
  const activity = { world:authorWorld(store.state,store.catalog), clues:[{kind,text}] };
  const target = {worldId:store.state.worldId,branchId:store.state.branchId};
  const request = { target,activity,story,previous:[],number:1 };
  const raw = sampleEpisode(request);
  edit?.(raw);
  const dir = await mkdtemp(path.join(tmpdir(),'riverside-episode-'));
  try {
    await writeEpisode(dir,raw,request,packageId);
    const manifest = manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
    const files = new Map(await Promise.all(manifest.files.map(async f => [f,await readFile(path.join(dir,f))])));
    const pack = await checkPayload(await describe(manifest,files,store.state.buildId),files);
    await store.activate(pack,async () => {});
    const copy = async state => {
      const loaded = await restoreWorld(structuredClone(state),state.buildId,async hash => hash===pack.descriptor.contentHash?pack:existing?.pack);
      return new WorldStore(loaded.state,loaded.catalog);
    };
    return { store,pack,raw,copy };
  } finally { await rm(dir,{recursive:true,force:true}); }
}
function approach(s, id) {
  const found = s.catalog.locate(id);
  assert.ok(found);
  const {region,place} = found;
  const p = [{x:place.x+1,y:place.y},{x:place.x-1,y:place.y},{x:place.x,y:place.y+1},{x:place.x,y:place.y-1}]
    .find(p => s.catalog.walkable(region.id,p));
  Object.assign(s.state.player,p,{region:region.id});
}
function walkExit(world,to,via) {
  const p=world.state.player, region=world.catalog.get(p.region), exit=region.exits.find(e=>e.to===to && (!via || world.catalog.walkedRoad(p.region,e)?.id===via));
  assert.ok(exit,region.name+' 应有通往 '+to+' 的实际出口');
  const steps=world.catalog.route(region.id,p,q=>same(q,exit),localEncounters(world.state).filter(e=>e.hp));
  assert.ok(steps?.length,'入口的格子应可走到');
  for(const step of steps) assert.ok(world.step(face(world.state.player,step)));
  assert.equal(world.state.player.region,to);
}
test('生成的委托只在准备好当面交付时标记接收人，读档后仍只结算一次',async()=>{
  const {store,pack,copy}=await fixture(undefined,'find','找到河边缺货的修船人',draft=>{
    draft.name='修船人的药包';
    const pick=(label,outcome,next,extras={})=>({label,outcome,next,pay:null,gain:null,open:false,land:null,witness:null,visitor:null,...extras});
    draft.episode={anchor:river.elder,site:{width:16,height:12,ground:'g',open:true,passage:'去河边船棚',
      patches:[],props:[],people:[
        {id:'boater',role:'worker',name:'修船人阿成',text:'阿成正在补船板，手上的擦伤还没上药。',x:8,y:5},
        {id:'herbs',role:'herb',name:'船棚后的药草',text:'棚后湿地上长着药草。',x:10,y:5}
      ]},moments:[
      {id:'offer',at:'boater',on:'choice',text:'手擦伤了。去棚后给我采一株药草，我给你两枚金币。',choices:[
        pick('我去采药草','阿成抬手指向船棚后头，让你去湿地边找。','gather')]},
      {id:'gather',at:'site',on:'harvest',item:'herb',text:'采一株棚后湿地边的药草。',choices:[
        pick('收好药草','药草采好了，拿回去给阿成。','return')]},
      {id:'return',at:'boater',on:'choice',text:'带来一株药草了吗？我在这里等你。',choices:[
        pick('把药草交给阿成','阿成接过药草，给了你两枚金币。',null,{
          pay:{item:'herb',amount:1},gain:{item:'gold',amount:2},witness:{at:'boater',text:'药草已经收到了，给你的两枚金币也结清了。'}
        })]}],playContract:{purpose:'objective',localGoal:'给阿成采一株药草',intentEventRefs:[],factsUsed:[],
      promises:[{id:'herbs-for-boater',acceptedBy:{nodeId:'offer',choiceIndex:0},completionNodeIds:['return'],
        targetRefs:['boater'],payoffRefs:[{nodeId:'return',choiceIndex:0,expectedEffect:{kind:'gain',item:'gold',amount:2}}],
        revisitRefs:['boater'],allowPriorEvidence:false,defer:null}]}};
  });
  const id=pack.region.id;
  const actor=pack.descriptor.manifest.packageId+'/boater', herb=pack.descriptor.manifest.packageId+'/herbs';
  const marker=(w,kind)=>deriveQuestMarkers(w.state,w.catalog).find(m=>m.goalId===id && m.kind===kind);
  approach(store,river.elder);
  assert.ok(store.takePassage(id).ok);
  approach(store,actor);
  assert.equal(marker(store,'offer').targetId,actor);
  assert.equal(store.state.decisions?.[id],undefined);
  assert.ok(store.trackGoal(null).ok);
  assert.ok(store.decide(id,'offer',0).ok);
  assert.equal(store.state.pinnedGoal,null);
  assert.equal(marker(store,'tracked'),undefined);
  assert.equal(marker(store,'offer'),undefined);
  assert.equal(marker(store,'turn_in'),undefined);
  approach(store,herb);
  assert.ok(store.interact(herb).ok);
  const stock=store.state.player.bag.herb;
  store.state.player.bag.herb=0;
  assert.equal(marker(store,'turn_in'),undefined);
  store.state.player.bag.herb=stock;
  assert.equal(marker(store,'turn_in').targetId,actor);
  walkExit(store,'town');
  const resumed=await copy(store.state);
  assert.equal(marker(resumed,'turn_in').regionId,id);
  const goal=goals(resumed.state,resumed.catalog).find(g=>g.id===id);
  const ready=describeGoal(resumed.state,resumed.catalog,goal);
  assert.equal(ready.nextAction.targetId,actor);
  assert.ok(ready.nextAction.nextExit);
  assert.match(ready.action,/桑婆婆身旁的通道.*阿成/);
  assert.match(ready.nextAction.requirementText,/把药草交给阿成/);
  assert.equal(resumed.decide(id,'return',0).ok,false);
  approach(resumed,river.elder);
  assert.ok(resumed.takePassage(id).ok);
  approach(resumed,actor);
  const gold=resumed.state.player.gold;
  assert.ok(resumed.decide(id,'return',0).ok);
  assert.equal(marker(resumed,'turn_in'),undefined);
  assert.equal(resumed.decide(id,'return',0).ok,false);
  assert.equal(resumed.state.player.gold,gold+2);
});
const branchRoute={from:riverPorts.forestBranch.id,to:riverPorts.roadBranch.id,label:'旧沟堤顶的小路'};
function prepareParallelRoads(world) {
  for(const [id,cmd] of [[river.ruler,'measure'],[river.freight,'inspect-cargo'],[river.freight,'compare-cargo'],
    [river.roadHigh,'survey'],[river.gate,'mill']]) {
    approach(world,id);
    assert.ok(world.workAtWater(id,cmd).ok);
  }
  approach(world,river.freight);
}
function forkInRoads(raw) {
  const outcome=(via,label,gain)=>({via,label,outcome:label,next:null,gain,pay:null,open:false,land:null,witness:null,visitor:null});
  raw.episode={anchor:river.freight,site:null,moments:[{id:'road',on:'traverse',at:'road',tile:null,text:'下旧渠接粮，或上北坡取药。',choices:[
    outcome(river.oldCanal,'从旧渠接到粮担',{item:'grain',amount:1}),outcome(river.ridgePath,'在北坡取到药包',{item:'herb',amount:1})]}]};
}
test('步道真实的去处可以构成分岔。同处的路签只换词或编号不能充作两种结果',async()=>{
  function paths(d,differentEnds) {
    forkInRoads(d);
    const n=d.episode.moments[0];n.text='你打算走哪条路？';
    n.choices.forEach(c=>{c.gain=null;});
    if(differentEnds) n.choices[0].via='seed/link/town-road';
    n.choices[0].label=n.choices[0].outcome=differentEnds?'沿镇路回河岸镇':'走旧渠进林地';
    n.choices[1].label=n.choices[1].outcome='从北坡下到林地';
  }
  const {store,pack,copy}=await fixture(undefined,'travel','走到真正不同的地方',d=>paths(d,true),prepareParallelRoads);
  const woods=await copy(store.state),bag=structuredClone(store.state.player.bag);
  walkExit(store,'town','seed/link/town-road');walkExit(woods,'woods',river.ridgePath);
  assert.deepEqual(store.state.decisions[pack.region.id],[0]);assert.deepEqual(woods.state.decisions[pack.region.id],[1]);
  assert.equal(store.state.player.region,'town');assert.equal(woods.state.player.region,'woods');
  assert.deepEqual(store.state.player.bag,bag);assert.deepEqual(woods.state.player.bag,bag);
  await assert.rejects(fixture(undefined,'travel','两条去林地的步道',d=>paths(d,false),prepareParallelRoads),/文案|代价/);
  await assert.rejects(fixture(undefined,'travel','同一块路签改两个名字',d=>{
    paths(d,false);
    d.episode.changes=['北坡来的车辙还在。','旧渠来的脚印还在。'].map((text,i)=>({node:'road',option:i,
      kind:'evidence',key:i?'steps':'tracks',at:river.freight,text}));
  },prepareParallelRoads),/文案|代价/);
});
test('同去林地，镇路、倒走和看地图不能替北驿两条步道结算，岔路按实际出口分开',async()=>{
  let before;
  const {store,pack,copy,raw}=await fixture(undefined,'find','从北驿辨认两条路',forkInRoads,w=>{
    prepareParallelRoads(w);before=structuredClone(w.state);
  });
  const id=pack.region.id,old=structuredClone(store.state),bag=old.player.bag;
  const journal=episodeEntries(store.state,store.catalog).find(g=>g.id===id);
  assert.match(journal.text,/旧渠通往林地/);assert.match(journal.text,/北坡通往林地/);
  walkExit(store,'town');walkExit(store,'woods');walkExit(store,'road',river.ridgePath);
  assert.equal(store.state.decisions?.[id],undefined);
  walkExit(store,'woods',river.oldCanal);assert.deepEqual(store.state.decisions[id],[0]);
  assert.deepEqual(store.state.player.bag,{...bag,grain:bag.grain+1});
  const high=await copy(old);
  walkExit(high,'woods',river.ridgePath);assert.deepEqual(high.state.decisions[id],[1]);
  walkExit(high,'road',river.ridgePath);walkExit(high,'woods',river.oldCanal);
  assert.deepEqual((await copy(high.state)).state.player.bag,{...bag,herb:bag.herb+1});
  const stale=new WorldStore(before);
  approach(stale,river.gate);assert.ok(stale.workAtWater(river.gate,'nursery').ok);
  assert.equal((await stale.activate(pack,()=>assert.fail('旧渠已不通'))).phase,'stale');
  const ctx=authorWorld(stale.state,stale.catalog),episode=pack.region.episode;
  const check=e=>checkEpisode(e,ctx.places,ctx.areas,undefined,ctx.work,ctx);
  assert.throws(()=>check(episode),/步道|无法实际走/);
  const active=structuredClone(episode);active.moments[0].choices[0].via='seed/link/town-road';check(active);
  const copyWith=fn=>{const draft=structuredClone(active);fn(draft.moments[0]);return draft;};
  assert.throws(()=>check(copyWith(n=>{n.at='woods';})),/无法实际走/);
  assert.throws(()=>check(copyWith(n=>{n.choices[0].via=n.choices[1].via;})),/不同的步道/);
  assert.throws(()=>check(copyWith(n=>{n.choices[1].pay={item:'herb',amount:1};})),/扣费/);
  assert.throws(()=>check(copyWith(n=>{n.on='enter';})),/只有实走/);
  check(copyWith(n=>{n.choices[1].gain=n.choices[0].gain;})); // 镇路和北坡确实到不同地区。
  const parallel=structuredClone(episode),openValley=authorWorld(store.state,store.catalog);
  parallel.moments[0].choices[1].gain=parallel.moments[0].choices[0].gain;
  assert.throws(()=>checkEpisode(parallel,openValley.places,openValley.areas,undefined,openValley.work,openValley),/文案差异/);
  assert.ok(episodeShapeFor(ctx).safeParse({...raw,episode:active}).success);
  assert.equal(episodeShapeFor({...ctx,roads:undefined}).safeParse({...raw,episode:active}).success,false);
});
test('走北坡后的旧地变化暂时冲突，读档后仍按原出口和原脚印结算',async()=>{
  const {store,pack,copy}=await fixture(undefined,'find','把药送到苗床',d=>{
    forkInRoads(d);d.episode.changes=[{node:'road',option:1,kind:'service',service:river.bed,expected:false,open:true}];
  },prepareParallelRoads);
  const id=pack.region.id,herbs=store.state.player.bag.herb,key='moment/road';
  approach(store,river.gate);assert.ok(store.workAtWater(river.gate,'nursery').ok);
  approach(store,river.freight);walkExit(store,'woods',river.ridgePath);
  const held=store.state.pendingWork[id][key];
  assert.equal(held.option,1);assert.ok(held.reason);
  assert.equal(store.state.decisions?.[id],undefined);assert.equal(store.state.player.bag.herb,herbs);
  const restored=await copy(store.state),events=[];
  const s=new WorldStore(restored.state,restored.catalog,async(_a,_b,batch)=>events.push(...batch));
  approach(s,river.gate);assert.ok((await s.perform(w=>w.workAtWater(river.gate,'mill'))).ok);
  const reaction=events.find(e=>e.kind==='world_reacted' && e.payload.opportunityId===id);
  assert.equal(reaction.payload.option,1);assert.ok(reaction.causeEventIds.includes(held.eventId));
  assert.equal(s.state.player.bag.herb,herbs+1);assert.deepEqual(s.state.decisions[id],[1]);assert.equal(s.state.pendingWork,undefined);
});
test('写明走哪条步道的入场条件必须与触发器相符，普通抵达仍可听说别处的事',async()=>{
  const edit=(d,text)=>{
    forkInRoads(d);
    const node=d.episode.moments[0];node.on='enter';node.at='woods';node.text=text;
    node.choices=node.choices.slice(0,1);delete node.choices[0].via;
  };
  await assert.rejects(fixture(undefined,'find','脚夫走过北坡',d=>edit(d,'从北驿走北坡进林地看货担。')),/traverse/);
  const {store,pack}=await fixture(undefined,'find','林地有脚夫',d=>edit(d,'进林地时，可以听脚夫说起从北坡带来的货担。'));
  walkExit(store,'woods');assert.deepEqual(store.state.decisions[pack.region.id],[0]);
});
function fieldChoice(at,changes,open=false) {
  return {anchor:at,site:null,changes,moments:[{id:'work',on:'choice',at,text:'留下草药，为走堤的人挂一张路签。',choices:[
    {label:'取一株草药挂上路签',outcome:'你在现场挂好了路签。',next:null,pay:{item:'herb',amount:1},gain:null,land:null,open,visitor:null,witness:null},
    {label:'留着自己的草药',outcome:'你收起草药，走了原路。',next:null,pay:null,gain:null,land:null,open:false,visitor:null,witness:null}]}]};
}
function workStep(id,at,next=null) {
  return {id,on:'work',at,text:'完成这项现场操作，查看货签上的新记号。',choices:[
    {label:'留在现场的记号',outcome:'货签上多了一枚新记号。',next,pay:null,gain:null,land:null,open:false,visitor:null,
      witness:{at:river.freight,text:'这枚新记号跟货单相符。'}}]};
}
test('停工后可在旧磨坊修轮试磨。谢绝、缺粮与读档都以实际发生的事为准',async()=>{
  const closure=await fixture(undefined,'find','磨轮木销松了',draft=>{draft.episode=millEpisode();},s=>{
    approach(s,river.gate);assert.ok(s.workAtWater(river.gate,'mill').ok);
    approach(s,river.mill);
  });
  assert.ok(closure.store.decide(closure.pack.region.id,'wheel',0).ok);
  assert.equal(serviceOpen(closure.store.state,river.mill),false);
  const view=authorWorld(closure.store.state,closure.store.catalog);
  const merge=millEpisode({repair:true});
  merge.moments[0].choices[1].next='bake';
  assert.throws(()=>checkEpisode(merge,view.places,view.areas,undefined,view.work,view),/现场操作/);
  const modelSchema=z.toJSONSchema(episodeShapeFor(view,true),{reused:'ref'});
  assert.ok(JSON.stringify(modelSchema).includes(river.mill+'#bake'),'给真实作者的输出格式中也能选择待恢复的操作');
  const reads=z.toJSONSchema(z.union(authorFactPredicates));
  for(const read of reads.anyOf) assert.deepEqual(read.required,Object.keys(read.properties));
  assert.doesNotMatch(JSON.stringify(reads),/afterOpening|afterAllocation/,'以后的条件只能从玩家能走的路线推得');
  const {store,pack,copy}=await fixture(undefined,'find','听说磨轮停了，带新销去试磨',draft=>{
    draft.episode=millEpisode({repair:true});
  },undefined,closure,'river/mill-a10002');
  const id=pack.region.id;
  assert.ok(store.state.activePackages.some(p=>p.regionId===id));
  const declined=await copy(store.state);
  assert.ok(declined.decide(id,'wheel',1).ok);
  assert.equal(serviceOpen(declined.state,river.mill),false);
  assert.equal(declined.workAtWater(river.mill,'bake').ok,false);
  assert.deepEqual((await copy(declined.state)).state.decisions[id],[1]);
  approach(declined,river.gate);assert.ok(declined.workAtWater(river.gate,'nursery').ok);
  const east=authorWorld(declined.state,declined.catalog);
  assert.throws(()=>checkEpisode(millEpisode({divertWater:true}),east.places,east.areas,undefined,east.work,east),/开闭状态/);
  const diverted=declined.workAtWater(river.gate,'mill');assert.ok(diverted.ok);assert.match(diverted.text,/磨坊仍然歇工/);
  assert.equal(serviceOpen(declined.state,river.mill),false);
  const news=questionsFor(declined.state,declined.catalog,river.miller).find(q=>q.subjectEventId===declined.state.waterDay.allocationEvent);
  assert.match(news.label,/给西槽放水/);
  const events=[];
  const playing=new WorldStore(store.state,store.catalog,async(_a,_b,batch)=>events.push(...batch));
  assert.ok((await playing.perform(w=>w.decide(id,'wheel',0))).ok);
  const repairId=playing.state.edits.services[river.mill].eventId;
  assert.equal((await playing.perform(w=>w.workAtWater(river.mill,'bake'))).ok,false,'缺粮不能完成试磨');
  assert.deepEqual(playing.state.decisions[id],[0]);
  const saved=await copy(playing.state);
  const continued=new WorldStore(saved.state,saved.catalog,async(_a,_b,batch)=>events.push(...batch));
  approach(continued,river.freight);assert.ok((await continued.perform(w=>w.workAtWater(river.freight,'barter-grain'))).ok);
  approach(continued,river.mill);assert.ok((await continued.perform(w=>w.workAtWater(river.mill,'bake'))).ok);
  const baking=events.filter(e=>e.kind==='provisions_made');assert.equal(baking.length,1);
  assert.deepEqual(baking[0].causeEventIds,[repairId]);
  assert.ok(events.at(-1).causeEventIds.includes(baking[0].eventId));
  const reopened=await copy(continued.state);
  assert.equal(reopened.state.waterDay.provisions.cake,2);assert.equal(reopened.state.player.bag.grain,1);
  assert.equal(serviceOpen(reopened.state,river.mill),false);
  assert.deepEqual(reopened.state.decisions[id],[0,0]);assert.equal(reopened.workAtWater(river.mill,'bake').ok,false);
});
test('一条路先停轮再试磨，即使写稿时磨坊在开工也不能交付',async()=>{
  await assert.rejects(fixture(undefined,'find','检查磨轮木销',draft=>{
    const e=millEpisode({repair:true});
    e.changes=[{node:'wheel',option:0,kind:'service',service:river.mill,expected:true,open:false}];
    e.moments[0].choices[1].next='bake';
    draft.episode=e;
  },s=>{approach(s,river.gate);assert.ok(s.workAtWater(river.gate,'mill').ok);}),/停工|关闭|停办|恢复/);
});
test('玩家已经答应试磨，新线索可以送到，做完这一炉才换手记目标',async()=>{
  const first=await fixture(undefined,'find','磨坊换销',d=>{
    d.name='磨坊的第一炉';d.episode=millEpisode({repair:true});
  });
  const w=first.store,id=first.pack.region.id;
  approach(w,river.mill);assert.ok(w.decide(id,'wheel',0).ok);
  const next=await fixture(undefined,'find','林地木牌有消息',d=>{
    d.name='林地的新路签';d.episode=fieldChoice('seed/woods/sign',[]);
  },undefined,first,'river/sign-a10003');
  assert.ok(w.state.activePackages.some(p=>p.regionId===next.pack.region.id));
  const shown=()=>resolveActiveGoal(w.state,w.catalog).title;
  assert.equal(shown(),'磨坊的第一炉');
  approach(w,river.freight);assert.ok(w.workAtWater(river.freight,'barter-grain').ok);
  approach(w,river.mill);assert.ok(w.workAtWater(river.mill,'bake').ok);
  assert.equal(shown(),'林地的新路签');
});
test('同一张苗圃货单，重新开摊能兑现余货，写稿期间已领完就不能再接入',async()=>{
  const at=river.freight,work=at+'#barter-herb/nursery';
  const change=open=>({node:'work',option:0,kind:'service',service:at,expected:!open,open});
  const closure=await fixture(undefined,'trade','等柜上的药担',d=>{
    d.episode=fieldChoice(at,[change(false)]);d.episode.moments[0].choices[0].pay=null;
  },w=>{
    approach(w,river.gate);assert.ok(w.workAtWater(river.gate,'nursery').ok);
    walkExit(w,'road');approach(w,at);assert.ok(w.workAtWater(at,'barter-grain').ok);
  });
  const shop=closure.store,other=await closure.copy(shop.state);
  const close=w=>assert.ok(w.decide(closure.pack.region.id,'work',0).ok);
  close(shop);
  const draft=d=>{
    const e=fieldChoice(at,[change(true)]);Object.assign(e.moments[0].choices[0],{pay:null,next:'take'});
    e.moments.push(workStep('take',work));d.episode=e;
  };
  const view=authorWorld(shop.state,shop.catalog);
  assert.ok(!view.work.some(w=>w.id===work) && view.workAfterOpening.some(w=>w.id===work));
  assert.ok(view.work.some(w=>w.id===at+'#compare-cargo'),'收摊时仍可阅读旧货签');
  const follow=await fixture(undefined,'trade','重开货台后取苗圃送来的那包药',draft,undefined,closure,'river/shop-a10002');
  const rid=follow.pack.region.id,received=[];
  const current=new WorldStore(shop.state,shop.catalog,async(_a,_b,batch)=>received.push(...batch));
  assert.ok((await current.perform(w=>w.decide(rid,'work',0))).ok);
  const opened=current.state.edits.services[at].eventId;
  assert.ok((await current.perform(w=>w.workAtWater(at,'barter-herb','nursery'))).ok);
  const lot=current.state.waterDay.shipments.nursery;
  assert.deepEqual(received.find(e=>e.kind==='supplies_exchanged').causeEventIds,[lot.deliveredBy,opened]);
  assert.equal(lot.remaining,lot.quantity-1);assert.deepEqual(current.state.decisions[rid],[0,0]);
  while(other.state.waterDay.shipments.nursery.remaining>0) {
    if(!other.state.player.bag.grain) assert.ok(other.workAtWater(at,'barter-grain').ok);
    assert.ok(other.workAtWater(at,'barter-herb','nursery').ok);
  }
  close(other);
  const latest=authorWorld(other.state,other.catalog);
  assert.ok(!latest.workAfterOpening.some(w=>w.id===work));
  assert.ok(latest.workAfterOpening.some(w=>w.id===at+'#barter-herb'),'散货仍然可以兑');
  const stale=await other.activate(follow.pack,async()=>assert.fail('不能接入已兑清的货单'));
  assert.equal(stale.phase,'stale');assert.match(stale.message,/货物/);
  assert.ok(other.state.activePackages.every(p=>p.regionId!==rid));
});
test('点名的货单必须实际动用该担，普通兑货与另一担同种药都不能代替',async()=>{
  const {store,pack,copy}=await fixture(undefined,'trade','追查哪一担药到了手里',d=>{
    d.episode={anchor:river.freight,site:null,moments:[workStep('take',river.freight+'#barter-herb/nursery')]};
  },w=>{
    for(const flow of ['undecided','mill','nursery']) {
      if(w.state.player.region==='road') walkExit(w,'town');
      approach(w,river.gate);
      assert.ok(w.workAtWater(river.gate,flow).ok);
      walkExit(w,'road');
    }
    approach(w,river.freight);
  });
  const events=[];let interrupt=false;
  const s=new WorldStore(store.state,store.catalog,async(_before,_after,batch)=>{
    if(interrupt) throw Error('写盘中止');events.push(...batch);
  });
  const take=(action,load)=>s.perform(w=>w.workAtWater(river.freight,action,load));
  const id=pack.region.id,lots=()=>s.state.waterDay.shipments;
  assert.ok((await take('barter-grain')).ok);
  assert.deepEqual(events.at(-1).causeEventIds,[],'散粮与当前的东渠放水没有因果关系');
  assert.ok((await take('barter-herb','carriers')).ok);
  assert.deepEqual(events.at(-1).causeEventIds,[lots().carriers.deliveredBy]);
  assert.equal(lots().carriers.remaining,0);
  const before=structuredClone(s.state);
  assert.equal((await take('barter-herb','carriers')).ok,false);assert.deepEqual(s.state,before);
  assert.equal((await take('barter-herb','mill')).ok,false);assert.deepEqual(s.state,before);
  assert.equal(s.state.decisions?.[id],undefined);
  interrupt=true;await assert.rejects(take('barter-herb','nursery'),/写盘中止/);assert.deepEqual(s.state,before);
  interrupt=false;const funded=await take('barter-herb','nursery');assert.ok(funded.ok);
  assert.deepEqual(s.state.decisions[id],[0]);
  const exchange=events.at(-2);
  assert.deepEqual(exchange.payload.cargo,[{load:'nursery',amount:1,deliveredBy:lots().nursery.deliveredBy}]);
  assert.equal(exchange.payload.selectedLoad,'nursery');assert.deepEqual(events.at(-1).causeEventIds,[exchange.eventId]);
  const restored=await copy(s.state);assert.deepEqual(restored.state.waterDay.shipments,lots());
  assert.deepEqual(restored.state.decisions[id],[0]);
  const legacy=structuredClone(s.state);delete legacy.waterDay.shipments.mill.remaining;
  const old=await copy(legacy);approach(old,river.freight);
  assert.equal(old.workAtWater(river.freight,'barter-grain','mill').ok,false);
  assert.ok(old.workAtWater(river.freight,'barter-grain').ok);
  assert.equal(old.state.waterDay.shipments.mill.remaining,undefined);
});
test('接在真实兑货与磨面之后。未成交或写盘中止不会完成，恢复服务后一次结清',async()=>{
  const {store,pack,copy}=await fixture(undefined,'trade','如何把北驿换来的麦带回镇做面饼',d=>{
    d.episode={anchor:river.freight,site:null,moments:[
      workStep('exchange',river.freight+'#barter-grain','bake'),workStep('bake',river.mill+'#bake')]};
  });
  const id=pack.region.id, observed=[];let abort=true;
  approach(store,river.freight);
  const played=new WorldStore(structuredClone(store.state),store.catalog,async(_before,_after,events)=>{
    if(abort) throw Error('模拟存档中止');observed.push(...events);
  });
  const initial=structuredClone(played.state);
  assert.ok(!(await played.perform(w=>w.decide(id,'exchange',0))).ok);
  await assert.rejects(played.perform(w=>w.workAtWater(river.freight,'barter-grain')),/存档中止/);
  assert.deepEqual(played.state,initial);
  abort=false;assert.ok((await played.perform(w=>w.workAtWater(river.freight,'barter-grain'))).ok);
  assert.deepEqual(played.state.player.bag,{grain:2,herb:0});assert.deepEqual(played.state.decisions[id],[0]);
  assert.ok(!(await played.perform(w=>w.workAtWater(river.freight,'barter-grain'))).ok);
  const again=await copy(played.state);approach(again,river.mill);
  assert.equal(again.workAtWater(river.mill,'bake').ok,false);assert.deepEqual(again.state.decisions[id],[0]);
  approach(again,river.gate);assert.ok(again.workAtWater(river.gate,'mill').ok);
  approach(again,river.mill);assert.ok(again.workAtWater(river.mill,'bake').ok);
  assert.deepEqual(again.state.decisions[id],[0,0]);
  assert.equal(again.state.player.bag.grain,1);assert.equal(again.state.waterDay.provisions.cake,2);
  assert.deepEqual(observed.map(e=>e.kind),['supplies_exchanged','world_reacted']);
  assert.ok(observed[1].causeEventIds.includes(observed[0].eventId));
});
test('货已兑过时，后续条件冲突只暂缓后果。读档改水后凭原货单结清',async()=>{
  const branch={node:'exchange',option:0};
  const {store,pack,copy}=await fixture(undefined,'trade','想知道药担交货之后会发生什么',d=>{
    d.episode={anchor:river.freight,site:null,moments:[workStep('exchange',river.freight+'#barter-grain')],changes:[
      {...branch,kind:'evidence',at:river.freight,key:'receipt',text:'货袋上挂着已付过的药签。'},
      {...branch,kind:'service',service:river.bed,expected:false,open:true}]};
  });
  const id=pack.region.id,work=river.freight+'#barter-grain',key=id+'/receipt',seen=[];
  const s=new WorldStore(store.state,store.catalog,async(_before,_after,events)=>seen.push(...events));
  approach(s,river.gate);assert.ok((await s.perform(w=>w.workAtWater(river.gate,'nursery'))).ok);
  approach(s,river.freight);assert.ok((await s.perform(w=>w.workAtWater(river.freight,'barter-grain'))).ok);
  const receipt=seen.find(e=>e.kind==='supplies_exchanged').eventId;
  assert.deepEqual(s.state.player.bag,{herb:0,grain:2});assert.equal(s.state.decisions?.[id],undefined);
  assert.equal(s.state.edits?.evidence[key],undefined);assert.equal(s.state.pendingWork[id][work].eventId,receipt);
  const issue=s.state.pendingWork[id][work].reason;assert.ok(issue);
  assert.ok(episodeEntries(s.state,s.catalog).find(e=>e.id===id).text.includes(issue));
  assert.ok(topicsAt(s.state,s.catalog,s.catalog.locate(river.freight).place).some(t=>t.text.includes(issue)));
  const restored=await copy(s.state);
  const after=new WorldStore(restored.state,restored.catalog,async(_before,_after,events)=>seen.push(...events));
  approach(after,river.gate);assert.ok((await after.perform(w=>w.workAtWater(river.gate,'mill'))).ok);
  assert.deepEqual(after.state.decisions[id],[0]);assert.equal(after.state.pendingWork,undefined);
  const reactions=seen.filter(e=>e.kind==='world_reacted' && e.payload.opportunityId===id);
  assert.equal(reactions.length,1);assert.ok(reactions[0].causeEventIds.includes(receipt));
  assert.ok(reactions[0].causeEventIds.includes(after.state.waterDay.allocationEvent));
  assert.equal(after.state.edits.evidence[key].eventId,reactions[0].eventId);
  assert.equal(after.state.edits.services[river.bed].eventId,reactions[0].eventId);
  assert.deepEqual(after.state.player.bag,{herb:0,grain:2});assert.equal(after.state.waterDay.exchanges,1);
  approach(after,river.freight);assert.ok((await after.perform(w=>w.workAtWater(river.freight,'barter-herb'))).ok);
  approach(after,river.bed);assert.ok((await after.perform(w=>w.workAtWater(river.bed,'make-balm'))).ok);
  assert.equal(seen.at(-1).kind,'provisions_made');
  assert.deepEqual(seen.at(-1).causeEventIds,[reactions[0].eventId]);
});
test('一次搭桥的先后顺序、谢绝与读档。已经搭好的杉木仍是原来那个地标',async()=>{
  let before;
  const {store,pack,copy}=await fixture(undefined,'find','按旧渠上真正发生的事记录通行',d=>{
    d.episode={anchor:river.log,site:null,moments:[
      workStep('evidence',river.silt+'#compare-silt','bridge'),workStep('bridge',river.log+'#bridge')]};
  },w=>{before=structuredClone(w.state);});
  const id=pack.region.id,bridge=river.log+'#bridge';
  function build(s) {
    Object.assign(s.state.player,{region:'woods',x:16,y:12});
    assert.ok(s.workAtWater(river.log,'push').ok);assert.equal(s.state.waterDay.bridge,false);
    Object.assign(s.state.player,{x:17,y:12});assert.ok(s.workAtWater(river.log,'push').ok);
  }
  const stale=new WorldStore(before);
  build(stale);assert.equal((await stale.activate(pack,()=>assert.fail('不应接入过期的机会'))).phase,'stale');
  build(store);
  const proof=store.state.pendingWork[id][bridge].eventId;assert.ok(proof);
  const restored=await copy(store.state);
  assert.equal(restored.catalog.locate(river.log).place.name,'杉木桥的绳桩');
  assert.equal(restored.state.pendingWork[id][bridge].eventId,proof);
  approach(store,river.log);assert.ok(store.refuseOpportunity(id,'evidence',river.log).ok);
  assert.equal(store.state.pendingWork,undefined);assert.ok(store.state.waterDay.bridge);
  approach(restored,river.ruler);assert.ok(restored.workAtWater(river.ruler,'measure').ok);
  approach(restored,river.silt);assert.ok(restored.workAtWater(river.silt,'inspect-silt').ok);
  assert.equal(restored.state.decisions?.[id],undefined);
  approach(restored,river.ruler);assert.ok(restored.workAtWater(river.ruler,'compare-silt').ok);
  assert.deepEqual(restored.state.decisions[id],[0,0]);assert.equal(restored.state.pendingWork,undefined);
  assert.deepEqual((await copy(restored.state)).state.decisions[id],[0,0]);
  const current=authorWorld(stale.state,stale.catalog);
  assert.throws(()=>checkEpisode(pack.region.episode,current.places,current.areas,undefined,current.work),/现场操作/);
  const twice={anchor:river.silt,site:null,moments:[workStep('one',bridge,'two'),workStep('two',bridge)]};
  assert.throws(()=>checkEpisode(twice),/只结算一次/);
});
test('T09、T17 从两个已有路口穿过新地点，回到镇上。重开、重复接入和钉住目标均可复核',async()=>{
  const {store,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','找堤顶步道',draft=>{
    draft.episode.route=branchRoute;
  },world=>assert.ok(world.trackGoal('seed/goals/channel').ok));
  const id=pack.region.id;
  assert.equal(store.state.pinnedGoal,'seed/goals/channel');
  assert.equal(store.catalog.freePorts().some(p=>p.id===branchRoute.from || p.id===branchRoute.to),false);
  assert.throws(()=>store.catalog.attach({...pack.region,id:id+'-other'},pack.spawn),/路口/);
  assert.equal(store.takePassage(id).ok,false);
  walkExit(store,'woods');walkExit(store,id);walkExit(store,'road');walkExit(store,'town');
  assert.equal(store.state.firstPassages,undefined,'一开始就通的路没有开路经历');
  const restored=await copy(store.state),before=Object.keys(restored.catalog.connections);
  assert.equal((await restored.activate(pack,async()=>assert.fail('重复接入不能再落盘'))).phase,'active');
  assert.deepEqual(Object.keys(restored.catalog.connections),before);
  walkExit(restored,'road');walkExit(restored,id);walkExit(restored,'woods');
  assert.equal(restored.state.pinnedGoal,'seed/goals/channel');
});
test('T09 在旧地点决定是否开通两个已有路口，谢绝后原路仍可返回',async()=>{
  const {store,pack,copy}=await fixture(undefined,'gather','问林中近路',draft=>{
    draft.episode={...fieldChoice('seed/woods/sign',[],true),route:branchRoute};
  });
  const id=pack.region.id+'/road-a';
  walkExit(store,'woods');approach(store,'seed/woods/sign');
  const declined=await copy(store.state);
  assert.ok(declined.refuseOpportunity(pack.region.id,'work','seed/woods/sign').ok);
  assert.equal(declined.catalog.connections[id].open,false);walkExit(declined,'town');
  assert.ok(store.decide(pack.region.id,'work',0).ok);
  const opening=Object.values(store.state.experienceLedger).find(e=>e.nodeId==='work' && e.state==='resolved');
  const outcomes=[], active=new WorldStore(store.state,store.catalog,async(_a,_b,batch)=>outcomes.push(...batch));
  await active.perform(w=>walkExit(w,'road',id));
  const first=outcomes.find(e=>e.kind==='region_entered');
  assert.ok(first.payload.firstPassage);assert.deepEqual(first.causeEventIds,[opening.eventId]);
  const restored=await copy(active.state);walkExit(restored,'woods',id);
  assert.deepEqual(restored.state.firstPassages,{[id]:first.eventId});
});
test('T10 涨水等玩家自己走到岸上。当面作的选择可以重选，已走到的水尺在读档后仍记得',async()=>{
  const tile={x:7,y:5},land={...tile,w:1,h:1,tile:'w'},site={width:16,height:12,ground:'g',open:true,
    passage:'沿堤去看水尺',patches:[],people:[{id:'lever',role:'sign',name:'测深杆',text:'木柄通向小水门。',x:8,y:5}],props:[]};
  const outcome={label:'从岸上放水',outcome:'水没过了测深杆西面的石阶。',next:null,land,open:false,visitor:null,
    pay:null,gain:null,witness:{at:'lever',text:'石阶上留着刚放过水的印子。'}};
  const manual=await fixture(undefined,'find','到测深杆旁开小水门',d=>{
    d.episode={anchor:river.elder,site,moments:[{id:'flood',on:'choice',at:'lever',text:'要打开水门吗？',
      choices:[{...outcome,pay:{item:'herb',amount:1}}]}]};
  });
  const first=manual.store,rid=manual.pack.region.id;
  assert.ok(first.takePassage(rid).ok);Object.assign(first.state.player,tile);
  const untouched=structuredClone(first.state);
  assert.match(first.decide(rid,'flood',0).text,/退路/);
  assert.deepEqual(first.state,untouched);assert.ok(first.catalog.walkable(rid,tile));
  assert.ok(first.step('down'));assert.ok(first.step('right'));assert.ok(first.decide(rid,'flood',0).ok);
  assert.deepEqual(first.state.decisions[rid],[0]);assert.equal(first.state.player.bag.herb,0);
  assert.equal(first.catalog.walkable(rid,tile),false);

  const auto=await fixture(undefined,'find','看看石阶下的刻度',d=>{
    d.episode={anchor:river.elder,site,moments:[{id:'mark',at:'site',on:'reach',tile,text:'走到杆边的石阶查看刻度。',
      choices:[{...outcome,gain:{item:'grain',amount:1}}]}]};
  });
  const id=auto.pack.region.id,s=auto.store;
  assert.ok(s.takePassage(id).ok);Object.assign(s.state.player,{x:6,y:5});
  assert.ok(s.step('right'));assert.ok(same(s.state.player,tile));assert.ok(s.catalog.walkable(id,tile));
  const receipt=s.state.pendingWork[id]['moment/mark'].eventId;
  assert.equal(s.state.history.at(-1).eventId,receipt);assert.equal(s.state.player.bag.grain,0);
  const loaded=await auto.copy(s.state);
  assert.ok(same(loaded.state.player,tile));assert.ok(loaded.step('left'));
  assert.ok(same(loaded.state.player,{x:6,y:5}));assert.equal(loaded.catalog.walkable(id,tile),false);
  assert.deepEqual(loaded.state.decisions[id],[0]);assert.equal(loaded.state.pendingWork,undefined);
  assert.equal(loaded.state.player.bag.grain,1);assert.ok(loaded.catalog.route(id,loaded.state.player,p=>same(p,auto.pack.spawn)));
  const after=await auto.copy(loaded.state);assert.deepEqual(after.state.decisions[id],[0]);assert.equal(after.state.player.bag.grain,1);
});
test('T10、T11 地块被玩家占着时整组选项不提交。写盘失败原样保留，重试只结算一次',async()=>{
  const base={node:'work',option:0};
  const {store,pack,copy}=await fixture(undefined,'gather','过了浅渠再决定是否挂上路签',draft=>{
    draft.episode=fieldChoice(river.log,[
      {...base,kind:'service',service:river.bed,expected:false,open:true},
      {...base,kind:'evidence',key:'banks',at:river.silt,text:'桩上的路签写着西岸先行。'},
      {...base,kind:'crossing',expected:'sand',to:'water'}]);
  });
  approach(store,river.gate);assert.ok(store.workAtWater(river.gate,'mill').ok);
  Object.assign(store.state.player,{region:'woods',x:16,y:12});assert.ok(store.workAtWater(river.log,'push').ok);
  Object.assign(store.state.player,{x:19,y:12});const before=structuredClone(store.state);
  assert.match(store.decide(pack.region.id,'work',0).text,/退路/);assert.deepEqual(store.state,before);
  assert.equal(serviceOpen(store.state,river.bed),false);assert.equal(geometry(store.catalog.get('woods'),19,12),'sand');
  Object.assign(store.state.player,{x:17,y:12});let available=false;
  const stable=structuredClone(store.state), transactional=new WorldStore(stable,store.catalog,async()=>{if(!available) throw Error('存档未写入');});
  const go=w=>w.decide(pack.region.id,'work',0);
  await assert.rejects(transactional.perform(go),/存档未写入/);
  assert.deepEqual(transactional.state,stable);assert.equal(geometry(transactional.catalog.get('woods'),19,12),'sand');
  available=true;assert.ok((await transactional.perform(go)).ok);
  const after=structuredClone(transactional.state);assert.equal(after.player.bag.herb,stable.player.bag.herb-1);
  assert.equal((await transactional.perform(go)).ok,false);assert.deepEqual(transactional.state,after);
  const restored=await copy(after);
  assert.equal(restored.catalog.walkable('woods',{x:19,y:12}),false);
  assert.equal(serviceOpen(restored.state,river.bed),true);
  assert.equal(authorWorld(restored.state,restored.catalog).valley.localEvidence[0].hash,pack.descriptor.contentHash);
});
test('居民迁居后原路牌仍可来回步行。读档保留原路、地图提示和旧商人的货账',async()=>{
  const {store,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','想帮陶叔搬迁',draft=>{
    draft.episode.anchor=river.merchant;
    draft.episode.changes=[{node:'water',option:1,kind:'move-resident',person:river.merchant,from:'town',near:'local/wheel'}];
  });
  const id=pack.region.id,port=store.state.activePackages[0].passagePort;
  const unvisited=await copy(store.state);
  assert.equal(revisitablePassage(unvisited.catalog,id),undefined);
  assert.ok(topicsAt(unvisited.state,unvisited.catalog,unvisited.catalog.locate(river.merchant).place).some(t=>t.passage));
  approach(store,river.merchant);assert.ok(store.takePassage(id).ok);
  approach(store,pack.descriptor.manifest.packageId+'/wheel');assert.ok(store.decide(id,'water',1).ok);
  const trader=store.catalog.locate(river.merchant);
  assert.equal(trader.region.id,id);
  assert.equal(Object.values(store.catalog.all).flatMap(r=>r.places).filter(p=>p.id===river.merchant).length,1);
  approach(store,river.merchant);const originalGrain=store.state.waterDay.townStall.grain;
  assert.ok(store.trade('buy','grain',river.merchant).ok);const restored=await copy(store.state);
  assert.equal(restored.state.waterDay.townStall.grain,originalGrain-1);
  assert.deepEqual(restored.catalog.locate(river.merchant).place,trader.place);
  for(const current of [store,restored]) {
    approach(current,river.merchant);
    assert.ok(!topicsAt(current.state,current.catalog,trader.place).some(t=>t.passage));
    assert.match(current.takePassage(id).text,/路牌/);
    walkExit(current,'town');assert.ok(same(current.state.player,port.arrival));
    const route=routeTo(current.state,current.catalog,id);
    assert.equal(route.marker.kind,'exit');
    assert.ok(same(route.marker,port.tile));
    assert.equal(route.marker.action,'walk-'+id);
    walkExit(current,id,id+'/passage');
  }
  assert.equal(revisitablePassage((await copy(unvisited.state)).catalog,id),undefined);
});
test('新来的育苗人亲历分水后随玩家迁居，原籍、外观、关系与见闻在下一包和读档中仍相同',async()=>{
  const profile={appearanceId:'red-satchel',bundleId:'character/red-satchel/1',occupation:'育苗人',want:'想让药苗扎根。',knowledge:'认得药苗浮根。',voice:'先说根须的颜色。',relationships:[river.grower]};
  const first=await fixture({origin:'town',choice:'custom'},'quest','照看新苗',draft=>{draft.episode.site.people[1].persona=profile;});
  const {store,pack}=first, id=pack.descriptor.manifest.packageId+'/grower', home=pack.region.id;
  const view=world=>authorWorld(world.state,world.catalog).people.find(p=>p.entityId===id);
  assert.deepEqual(view(store),{...profile,entityId:id,name:'育苗人秋禾',homeRegion:home,currentRegion:home,movable:true,capabilities:['交谈'],witnessed:[]});
  approach(store,pack.descriptor.manifest.packageId+'/wheel');assert.ok(store.decide(home,'water',0).ok);
  const observed=view(store).witnessed;
  assert.equal(observed.length,1);
  assert.equal(observed[0],Object.values(store.state.experienceLedger).find(e=>e.nodeId==='water' && e.state==='engaged').eventId);
  const next=await fixture(undefined,'quest','请秋禾去林地与何青一起看苗',draft=>{
    draft.episode=fieldChoice(river.grower,[{node:'work',option:0,kind:'move-resident',person:id,from:home,near:river.grower}]);
  },undefined,first,'river/event-b10002');
  approach(store,river.grower);
  assert.ok(store.decide(next.pack.region.id,'work',0).ok);
  const reopened=await next.copy(store.state);
  for(const w of [store,reopened]) {
    assert.deepEqual(view(w),{...profile,entityId:id,name:'育苗人秋禾',homeRegion:home,currentRegion:'woods',movable:true,capabilities:['交谈'],witnessed:observed});
    assert.equal(w.catalog.get(home).places.some(p=>p.id===id),false);
    assert.equal(w.catalog.locate(id).place.presentationTexture,pack.region.presentationTextures.npcs);
    assert.equal(Object.values(w.catalog.all).flatMap(r=>r.places).filter(p=>p.id===id).length,1);
  }
});
test('后来开了许多地点，作者仍能写玩家钉住的旧约，也能写刚回访过的育苗人',async()=>{
  const first=await fixture({origin:'town',choice:'custom'},'quest','去白鹭旧渠');
  const {store,pack}=first, home=pack.region.id, grower=pack.descriptor.manifest.packageId+'/grower';
  const packs=new Map([[pack.descriptor.contentHash,pack]]);
  const meeting=await fixture(undefined,'quest','去旧渠找秋禾',draft=>{
    draft.name='育苗人的旧约';
    draft.episode=fieldChoice(grower,[]);
    draft.episode.anchor=river.freight;
    draft.episode.moments[0].text='到旧渠问秋禾，这次可想留下药根？';
  },undefined,first,'river/old-meeting');
  packs.set(meeting.pack.descriptor.contentHash,meeting.pack);
  assert.ok(store.trackGoal(meeting.pack.region.id).ok);

  // Exercise selection under pressure with ordinary validated packages, including updates without a map.
  for(let i=0;i<17;i++) {
    const stop=await fixture(undefined,'trade','货台的后续',draft=>{
      draft.name='货簿第'+(i+1)+'页';
      const e=draft.episode=fieldChoice(river.freight,[]);
      if(i<14) e.site={width:14,height:10,ground:'g',open:true,passage:'走进货棚',patches:[],props:[],people:[]};
      e.moments[0].choices[1].next='check';
      e.moments.push({...fieldChoice(river.freight,[]).moments[0],id:'check',text:'这页货簿还有一栏待核。'});
    },undefined,first,'river/counter-'+(0xb00000+i).toString(16));
    packs.set(stop.pack.descriptor.contentHash,stop.pack);
    approach(store,river.freight);
    assert.ok(store.decide(stop.pack.region.id,'work',1).ok);
  }
  const snapshot=w=>worldContext.parse(authorWorld(w.state,w.catalog));
  const pinned=snapshot(store);
  assert.equal(pinned.region,'road');
  assert.ok(pinned.areas.some(a=>a.id===home),'旧约的实际去处应在作者可用的地图内');
  assert.ok(pinned.people.some(p=>p.entityId===grower && p.currentRegion===home));
  assert.ok(pinned.ongoing.some(note=>note.includes('到旧渠问秋禾')));
  assert.ok(!pinned.areas.some(a=>a.id===meeting.pack.region.id),'原地发生的托付没有自己的地图');
  assert.ok(store.trackGoal(null).ok);
  approach(store,river.elder);assert.ok(store.takePassage(home).ok);
  approach(store,pack.descriptor.manifest.packageId+'/wheel');assert.ok(store.decide(home,'water',0).ok);
  walkExit(store,'town');
  const restored=await restoreWorld(structuredClone(store.state),store.state.buildId,async hash=>packs.get(hash));
  const reopened=new WorldStore(restored.state,restored.catalog), after=snapshot(reopened);
  assert.equal(after.region,'town');assert.equal(after.tracked,null);
  const decision=Object.values(reopened.state.experienceLedger).find(e=>e.regionId===home && e.nodeId==='water' && e.state==='engaged');
  assert.ok(after.people.find(p=>p.entityId===grower)?.witnessed.includes(decision.eventId));
  assert.ok(after.memories.some(note=>note.includes('旧渠的水进了苗圃')));
  assert.ok(!after.memories.some(note=>note.includes('磨坊留下了第一袋新粉')));
  const follow=await fixture(undefined,'quest','问刚刚看过分水的秋禾',draft=>{
    draft.name='渠边的路签';
    draft.editorial=null;
    draft.episode=fieldChoice(grower,[]);
    draft.episode.route=null;
    draft.episode.playContract=null;
    draft.episode.moments[0].tile=null;
    draft.episode.moments[0].reading={title:'分水后的路签',paragraphs:['去苗圃的水已有一股沿东边浅渠流走。']};
    episodeShapeFor(after,true).parse(draft);
  },undefined,{store:reopened},'river/return-c20002');
  approach(reopened,river.elder);assert.ok(reopened.takePassage(home).ok);
  approach(reopened,grower);assert.ok(reopened.decide(follow.pack.region.id,'work',1).ok);
  assert.equal(reopened.catalog.locate(grower).region.id,home);
  const ask=person=>questionsFor(reopened.state,reopened.catalog,person);
  assert.ok(ask(grower)[0].label.includes('渠边的路签'));
  assert.ok(reopened.trackGoal(home).ok);
  const [old,current]=ask(grower);
  assert.ok(old.label.includes(pack.region.name));assert.ok(current.label.includes('渠边的路签'));
  assert.ok(reopened.askForNews(grower,old.subjectEventId));
  assert.ok(!ask(river.grower).some(q=>q.subjectEventId===old.subjectEventId),'附近另一位苗师没有见证旧渠的事');
});
test('T17 磨坊的口信有具名证人。看过与采纳分开，重开只在回顾里重听，不会反复记账',async()=>{
  const {store,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','给旧渠分水');
  const id=pack.region.id,wheel=pack.descriptor.manifest.packageId+'/wheel';
  const topics=(w,actor)=>topicsAt(w.state,w.catalog,w.catalog.locate(actor).place);
  approach(store,wheel);
  const choice=openingTopic(topics(store,wheel));assert.equal(choice.condition,'choice');
  store.hearTopic(wheel,choice.topicId);assert.equal(store.state.decisions?.[id],undefined);
  assert.ok(store.decide(id,'water',1).ok);
  assert.equal(topics(store,river.grower).some(t=>t.condition==='witness'),false);
  const witness=openingTopic(topics(store,river.merchant));
  assert.equal(witness.condition,'witness');assert.equal(witness.sourceEventIds.length,1);
  const recalled=answerFor(store.state,store.catalog,witness.sourceEventIds[0],river.merchant);
  assert.equal(recalled.reply,witness.text);
  assert.equal(recalled.witnessEventId,witness.sourceEventIds[0]);
  assert.equal(answerFor(store.state,store.catalog,witness.sourceEventIds[0],river.grower),undefined);
  store.hearTopic(river.merchant,witness.topicId);
  assert.equal(store.state.readTopics[witness.topicId],undefined,'不在场时不能记为听过');
  approach(store,river.merchant);store.hearTopic(river.merchant,witness.topicId);
  const before=structuredClone(store.state);store.hearTopic(river.merchant,witness.topicId);assert.deepEqual(store.state,before);
  const restored=await copy(store.state),others=topics(restored,river.merchant);
  assert.equal(openingTopic(others),undefined);
  assert.equal(openingTopic(others,witness.topicId).text,witness.text);
  assert.equal(openingTopic(others,witness.topicId).read,true);
  assert.deepEqual(restored.state.decisions[id],[1]);
});
test('同一存档的两次分水选择改变不同的通路、资源和证人。桥上存档可恢复', async () => {
  const {store,pack,copy} = await fixture({origin:'town',choice:'custom'},'quest','想去看看旧渠');
  const id = pack.region.id, wheel = pack.descriptor.manifest.packageId + '/wheel';
  assert.equal(store.boardFerry(id).ok,false);
  approach(store,'seed/town/elder');
  assert.ok(store.takePassage(id).ok);
  assert.equal(store.catalog.walkable(id,{x:8,y:7}),false);
  approach(store,wheel);
  const mill = await copy(store.state);
  assert.ok(store.decide(id,'water',0).ok);
  assert.ok(mill.decide(id,'water',1).ok);
  assert.equal(store.catalog.walkable(id,{x:8,y:7}),true);
  assert.equal(mill.catalog.walkable(id,{x:8,y:7}),false);
  assert.equal(mill.catalog.walkable(id,{x:8,y:10}),true);
  assert.equal(mill.state.player.bag.grain - store.state.player.bag.grain,2);
  assert.equal(store.decide(id,'water',1).ok,false);
  assert.equal(experiences(store.state,store.catalog)[0].node.id,'cross');
  Object.assign(store.state.player,{x:9,y:7});
  assert.ok(store.step('left'));
  assert.equal(experiences(store.state,store.catalog)[0].node,undefined);
  assert.match(store.state.history.at(-1).text,/新桥走到/);
  const restored = await copy(store.state);
  assert.ok(restored.catalog.walkable(id,restored.state.player));
  const first = experiences(restored.state,restored.catalog)[0].past[0];
  assert.equal(first.witness.at,'grower');
  const other = experiences(mill.state,mill.catalog)[0].past[0];
  assert.equal(other.witness.at,'seed/town/merchant');
  assert.match(authorWorld(restored.state,restored.catalog).memories.join(' '),/苗圃/);
  assert.doesNotMatch(authorWorld(restored.state,restored.catalog).memories.join(' '),/磨坊留下/);
});
test('在旧林地留种和出售会留下不同世界；真正过夜后才有新居民，读档仍可找到同一个人', async () => {
  const {store,pack,copy} = await fixture(undefined,'gather','采得草药');
  const id = pack.region.id;
  assert.equal(pack.region.episode.site,null);
  assert.equal(store.takePassage(id).ok,false);
  approach(store,'seed/woods/sign');
  const sold = await copy(store.state);
  assert.ok(sold.decide(id,'seed',1).ok);
  assert.equal(sold.state.player.gold,8);
  assert.ok(store.decide(id,'seed',0).ok);
  assert.equal(store.state.player.bag.herb,0);
  const guest = pack.descriptor.manifest.packageId + '/gardener';
  assert.equal(store.catalog.locate(guest),undefined);
  approach(store,'seed/town/rest');
  assert.ok(store.interact('seed/town/rest').ok);
  assert.equal(store.state.player.bag.herb,2);
  assert.equal(store.catalog.locate(guest).region.id,'woods');
  const restored = await copy(store.state);
  assert.deepEqual(restored.catalog.locate(guest).place,store.catalog.locate(guest).place);
  assert.ok(authorWorld(restored.state,restored.catalog).places.some(p => p.id === guest));
  assert.equal(sold.catalog.locate(guest),undefined);
  assert.ok(store.interact('seed/town/rest').ok);
  assert.equal(store.state.player.bag.herb,2);
});
test('玩家踏上自己铺出的那块地形才会触发后续，作者无需指定桥面坐标', async () => {
  const {store,pack} = await fixture({origin:'town',choice:'custom'},'quest','修桥',draft => {
    draft.episode.moments[1].tile = 'changed-land';
  });
  const id = pack.region.id;
  approach(store,'seed/town/elder');
  assert.ok(store.takePassage(id).ok);
  approach(store,pack.descriptor.manifest.packageId + '/wheel');
  assert.ok(store.decide(id,'water',0).ok);
  assert.equal(experiences(store.state,store.catalog)[0].node.id,'cross');
  const goal=goals(store.state,store.catalog).find(g=>g.id===id);
  const view=describeGoal(store.state,store.catalog,goal);
  assert.match(view.action,/走到.*木板上/);
  assert.equal(view.nextAction.targetArea.tile,'b');
  Object.assign(store.state.player,{x:10,y:7});
  assert.ok(store.step('left'));
  assert.deepEqual(store.state.decisions[id],[0,0]);
});
test('回到送行人身旁，旅人可以讲自己这趟亲历的收尾，不能借旁支或别人的见闻',async()=>{
  const {store,pack}=await fixture({origin:'town',choice:'custom'},'quest','看桥',d=>{
    const c=d.episode.moments[0].choices[0];
    d.episode.moments.unshift({id:'sail',at:river.elder,on:'choice',text:'船就在这儿。',choices:[
      {...c,label:'搭船',outcome:'放下跳板。',land:null,witness:null,next:'water'}]});
  });
  const id=pack.region.id;
  approach(store,river.elder);
  assert.ok(store.decide(id,'sail',0).ok);
  const first=questionsFor(store.state,store.catalog,river.elder)[0].subjectEventId;
  assert.equal(answerFor(store.state,store.catalog,first,river.elder).account,undefined);
  assert.ok(store.takePassage(id).ok);
  approach(store,pack.descriptor.manifest.packageId+'/wheel');
  assert.ok(store.decide(id,'water',1).ok);
  const s=structuredClone(store.state),journey={rootEventId:'test:3',intentEventId:'test:4',depth:1};
  const actual=Object.values(s.experienceLedger).find(x=>x.nodeId==='water' && x.state==='resolved').summary;
  const catalog=new RegionCatalog({...store.catalog.all,[id]:{...store.catalog.get(id),journey}},store.catalog.connections);
  s.chapters=[{...journey,kind:'chapter',anchorId:river.elder,result:{state:'completed',eventId:'test:8',text:actual}}];
  assert.match(questionsFor(s,catalog,river.elder)[0].label,/想听听我/);
  const back=answerFor(s,catalog,first,river.elder);
  assert.equal(back.account,actual);
  assert.doesNotMatch(back.reply,/放下跳板/);
  assert.equal(answerFor(s,catalog,first,river.merchant),undefined);
  s.chapters[0].result.text='另一条路';
  assert.equal(answerFor(s,catalog,first,river.elder).account,undefined);
});

test('先铺桥再敲门可以通关和读档，没有桥的分支不能借用另一条路',async()=>{
  function channel({shortcut=false,walk=true}={}){
    return draft=>{
      const e=draft.episode,[switches,cross]=e.moments;
      e.site.patches=[{x:8,y:0,w:2,h:e.site.height,tile:'w'}];
      e.site.props=[];
      cross.tile='changed-land';
      cross.choices[0].next='knock';
      e.moments.push({id:'knock',at:'grower',on:'choice',text:'门后有一盏灯。',
        choices:[{...cross.choices[0],label:'敲门',outcome:'秋禾开了门。',witness:null,next:null}]});
      if(!walk){switches.choices[0].next='knock';e.moments.splice(1,1);}
      if(shortcut)Object.assign(switches.choices[1],{next:'knock',land:null});
    };
  }
  const make=edit=>fixture({origin:'town',choice:'custom'},'quest','修桥',edit);
  for(const walk of [true,false]){
    const {pack,store,copy}=await make(channel({walk}));
    const id=pack.region.id,prefix=pack.descriptor.manifest.packageId;
    approach(store,'seed/town/elder');
    assert.ok(store.takePassage(id).ok);
    const path=(s,name)=>s.catalog.route(id,s.state.player,p=>distance(p,s.catalog.locate(prefix+'/'+name).place)===1);
    assert.equal(path(store,'grower'),null);
    for(const step of path(store,'wheel'))assert.ok(store.step(face(store.state.player,step)));
    assert.ok(store.decide(id,'water',0).ok);
    const loaded=await copy(store.state);
    for(const step of path(loaded,'grower'))assert.ok(loaded.step(face(loaded.state.player,step)));
    assert.equal(experiences(loaded.state,loaded.catalog)[0].node.id,'knock');
    assert.ok(loaded.decide(id,'knock',0).ok);
    walkExit(loaded,'town');
    await assert.rejects(make(channel({shortcut:true,walk})),/走不到.*秋禾/);
  }
  await assert.rejects(make(d=>{
    channel()(d);
    d.episode.site.people.find(p=>p.id==='wheel').x=6;
  }),/走不到.*绞盘/);
});

test('最后一次铺路可以通向可选地点，互斥的两段半桥不能当成一座桥',async()=>{
  const make=half=>fixture({origin:'town',choice:'custom'},'quest','修桥',draft=>{
    const e=draft.episode;
    e.site.patches=[{x:8,y:0,w:2,h:e.site.height,tile:'w'}];
    e.site.props=[];
    e.moments=e.moments.slice(0,1);
    for(const [i,c] of e.moments[0].choices.entries()){
      c.next=null;
      c.land={x:8+i,y:7,w:i===0&&!half?2:1,h:1,tile:'b'};
    }
  });
  await make(false);
  await assert.rejects(make(true),/走不到.*秋禾/);
});
test('可以托婆婆在旧林地办事，指定采药的事件不会在收麦时发生', async () => {
  const {store,pack} = await fixture({origin:'town',choice:'custom'},'quest','想在老林子采到药时看看药根',draft => {
    const choice = {label:'翻看药根',outcome:'药根上还带着潮湿的塘泥。',next:null,pay:null,gain:null,
      land:null,open:false,visitor:null,witness:{at:'seed/woods/sign',text:'药根上沾着塘泥。'}};
    draft.episode = {anchor:river.elder,site:null,moments:[{id:'roots',on:'harvest',item:'herb',at:'woods',text:'留意下一株药草的根。',choices:[choice]}]};
  });
  const goal=goals(store.state,store.catalog).find(g=>g.id===pack.region.id);
  assert.equal(goal.area,'woods');assert.equal(goal.target,undefined);
  assert.match(goal.hint,/林地/);assert.doesNotMatch(goal.hint,/桑婆婆/);
  for (const kind of ['grain','herb']) {
    const place = store.catalog.get('woods').places.find(p => p.kind === kind);
    approach(store,place.id);
    assert.ok(store.interact(place.id).ok);
    assert.equal(store.state.decisions?.[pack.region.id]?.length ?? 0,kind === 'herb' ? 1 : 0);
  }
});
test('在老地图亲自走到望台，即可接到线索', async () => {
  const at = 'seed/road/lookout';
  const {store,pack} = await fixture({origin:'town',choice:'custom'},'quest','去望台看水',draft => {
    const choice = {label:'辨认水痕',outcome:'你在望台旁看清了新水痕。',next:null,pay:null,gain:null,land:null,open:false,visitor:null,witness:{at,text:'石面留下了水痕。'}};
    draft.episode = {anchor:at,site:null,moments:[{id:'watch',on:'reach',at,tile:null,text:'走到北路望台附近看看水势。',choices:[choice]}]};
  });
  const look = store.catalog.locate(at).place;
  approach(store,at);
  const near = {...store.state.player};
  const away = store.catalog.route('road',near,p => Math.abs(p.x-look.x) + Math.abs(p.y-look.y) > 1)[0];
  Object.assign(store.state.player,away);
  assert.equal(store.state.decisions?.[pack.region.id],undefined);
  assert.ok(store.step(face(away,near)));
  assert.match(store.state.history.at(-1).text,/新水痕/);
});

test('打听走过的路时，只有当地开着的新入口能成为指路的依据',async()=>{
  const {store,pack}=await fixture({origin:'town',choice:'reeds'},'quest','想上山看一处新的水口',draft=>{
    draft.episode.anchor=river.freight;
  },prepareParallelRoads);
  walkExit(store,'woods',river.ridgePath);
  const subject=store.state.firstPassages[river.ridgePath];
  const ask=(person)=>questionsFor(store.state,store.catalog,person).find(q=>q.subjectEventId===subject);
  const id=pack.region.id;
  function answer(catalog=store.catalog) {
    const map={...catalog.get(id),causeEventIds:[subject]};
    return answerFor(store.state,new RegionCatalog({...catalog.all,[id]:map},catalog.connections),subject);
  }
  assert.equal(ask(river.grower).localRegion,'woods');assert.equal(answer(),undefined);
  walkExit(store,'road',river.ridgePath);
  assert.equal(ask(river.miller).localRegion,'road');
  assert.equal(answer(store.catalog.setConnection(id+'/passage',false)),undefined);
  const reply=answer();assert.equal(reply.hash,pack.descriptor.contentHash);assert.match(reply.detail,/北驿货台/);
  approach(store,river.freight);assert.ok(store.takePassage(id).ok);
  assert.equal(store.state.player.region,reply.goal.area);
  assert.equal(ask(river.elder),undefined);
});

test('新增地点的预告格可躲，击退和拾取分别结算。两次选择的依据能追到现场行动',async()=>{
  const {store:seed,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','我想看看旧苇场的泥印',d=>{
    const response=(outcome,next,gain)=>({label:outcome,outcome,next,gain,pay:null,land:null,witness:null,visitor:null,open:false});
    d.episode={anchor:river.elder,site:{width:16,height:12,ground:'g',open:true,passage:'循泥印去苇场',patches:[],people:[],props:[],
      encounters:[{id:'reed-shell',name:'苇壳蟹',behavior:'mark',loot:'grain',x:3,y:3},
        {id:'bank-moss',name:'坡苔团',behavior:'pursue',loot:'herb',x:14,y:2}]},moments:[
      {id:'dodge',on:'evade',at:'site',text:'等泥印落定，挪开一步。',choices:[response('泥团下面露出一株青叶。','clear',{item:'herb',amount:1})]},
      {id:'clear',on:'victory',at:'site',text:'收拾眼前的麻烦。',choices:[response('苇场的小路安静了。',null,null)]}]};
  });
  const seen=[],s=new WorldStore(seed.state,seed.catalog,async(_old,_new,events)=>seen.push(...events));
  const turn=()=>s.perform(w=>w.enemyTurn()),id=pack.descriptor.manifest.packageId+'/reed-shell',region=pack.region.id;
  assert.ok((await s.perform(w=>w.takePassage(region))).ok);
  const walk=async point=>{
    const p=s.state.player;
    const path=s.catalog.route(region,p,q=>same(q,point),localEncounters(s.state).filter(e=>e.hp));
    assert.ok(path);
    for(const q of path) assert.ok(await s.perform(w=>w.step(face(w.state.player,q))));
  };
  await walk({x:4,y:3});await turn();
  const aimed=s.state.encounters.members[id].aim;
  assert.deepEqual(aimed,{x:4,y:3});assert.equal(s.state.player.hp,6);
  assert.deepEqual((await copy(s.state)).state.encounters,s.state.encounters);
  const herb=s.state.player.bag.herb;await walk({x:4,y:4});await turn();
  assert.equal(s.state.player.hp,6);assert.equal(s.state.player.bag.herb,herb+1);
  const dodge=seen.find(e=>e.kind==='combat_evaded');
  assert.deepEqual(dodge.payload.tile,aimed);assert.ok(dodge.targetIds.includes(id));
  assert.ok(seen.find(e=>e.kind==='world_reacted' && e.payload.nodeId==='dodge').causeEventIds.includes(dodge.eventId));
  await walk({x:4,y:3});await turn();await turn();
  assert.equal(s.state.player.hp,5);assert.equal(s.state.encounters.grace,2);
  await turn();await turn();assert.equal(s.state.player.hp,5);
  assert.ok((await s.perform(w=>w.attack(id))).ok);assert.ok((await s.perform(w=>w.attack(id))).ok);
  const hit=seen.find(e=>e.kind==='combat_resolved' && e.payload.hpAfter===0);
  assert.ok(seen.find(e=>e.kind==='world_reacted' && e.payload.nodeId==='clear').causeEventIds.includes(hit.eventId));
  assert.equal(s.state.encounters.members['seed/woods/moss'].hp,3);
  const restored=await copy(s.state),grain=restored.state.player.bag.grain;
  assert.ok(restored.takeDrop(id).ok);assert.equal(restored.takeDrop(id).ok,false);
  assert.equal(restored.state.player.bag.grain,grain+1);
  const view=authorWorld(restored.state,restored.catalog);
  assert.equal(view.areas.find(r=>r.id===region).actions.includes('evade'),false);
  assert.ok(view.areas.find(r=>r.id===region).actions.includes('victory'));
  assert.deepEqual(view.encounters.find(e=>e.id===id),{id,region,name:'苇壳蟹',behavior:'mark',hp:0,dodges:1,lootAvailable:false});
});
for(const kind of ['victory','harvest']) test('先做事后问人：同站有多个目标时最后一份'+kind+'实绩能被认出，早做一半不算',async()=>{
  const combat=kind==='victory';
  const {store:s,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','看看草岸上有什么活要做',d=>{
    const action=(outcome,next)=>({label:outcome,outcome,next,gain:null,pay:null,land:null,witness:null,visitor:null,open:false});
    d.episode={anchor:river.elder,site:{width:16,height:12,ground:'g',open:true,passage:'去草岸',patches:[],props:[],
      people:[{id:'sign',role:'sign',name:'木牌',text:'留意岸边。',x:7,y:4},...(combat?[]:
        ['a','b'].map((id,i)=>({id:'mint-'+id,role:'herb',name:'薄荷'+(i?'丛':'草'),text:'一片新叶。',x:4,y:3+i*4})))],
      encounters:combat?['a','b'].map((id,i)=>({id:'crab-'+id,name:i?'白泥蟹':'青泥蟹',behavior:'mark',loot:'grain',x:3,y:3+i*4})):[]},
      moments:[{id:'intro',on:'choice',at:'sign',text:'木牌上写着一行字。',choices:[action('看看岸边。','action')]},
        {id:'action',on:kind,at:'site',...(combat?{}:{item:'herb'}),text:'检查河岸。',choices:[{...action('留下记录。',null),gain:{item:'gold',amount:1}}]}]};
  });
  const prefix=pack.descriptor.manifest.packageId+'/',site=pack.region.id;
  assert.ok(s.takePassage(site).ok);
  for(const [i,key] of ['a','b'].entries()){
    if(combat){
      Object.assign(s.state.player,{x:4,y:3+4*i});
      for(let n=0;n<2;n++)assert.ok(s.attack(prefix+'crab-'+key).ok);
    } else {approach(s,prefix+'mint-'+key);assert.ok(s.interact(prefix+'mint-'+key).ok);}
    assert.equal(!!s.state.pendingWork?.[site]?.['moment/action'],i===1);
  }
  const gold=s.state.player.gold,b=await copy(s.state);
  approach(b,prefix+'sign');assert.ok(b.decide(site,'intro',0).ok);
  assert.deepEqual(b.state.decisions[site],[0,0]);
  assert.equal(b.state.player.gold,gold+1);
  assert.equal(b.state.pendingWork?.[site],undefined);
  assert.equal((await copy(b.state)).state.player.gold,gold+1);
});
test('先清场后观察仍要本人躲开足迹，半拍读档不重生、不再掉落',async()=>{
  const {store:s,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','试着看清旧河滩上的足迹',d=>{
    const response=(outcome,next)=>({label:outcome,outcome,next,gain:null,pay:null,land:null,witness:null,visitor:null,open:false});
    d.episode={anchor:river.elder,site:{width:16,height:12,ground:'g',open:true,passage:'去河滩',patches:[],people:[],props:[],
      encounters:[{id:'reed-shell',name:'苇壳蟹',behavior:'mark',loot:'grain',x:3,y:3}]},moments:[
      {id:'clear',on:'victory',at:'site',text:'赶跑苇壳蟹。',choices:[response('脚下还有一摊泥。','dodge')]},
      {id:'dodge',on:'evade',at:'site',text:'躲开溅起的泥。',choices:[response('泥下露出了清楚的爪印。',null)]}]};
  });
  const id=pack.descriptor.manifest.packageId+'/reed-shell',site=pack.region.id;
  const foe=w=>w.state.encounters.members[id];
  assert.ok(s.takePassage(site).ok);
  Object.assign(s.state.player,{x:4,y:3});
  assert.ok(s.attack(id).ok);assert.ok(s.attack(id).ok);
  assert.equal(foe(s).hp,0);
  assert.ok(s.takeDrop(id).ok);
  const grain=s.state.player.bag.grain;
  s.enemyTurn();s.enemyTurn();
  assert.equal(s.state.player.hp,6);
  assert.equal(s.state.decisions[site].length,1);
  s.enemyTurn();
  assert.deepEqual(foe(s).aim,{x:4,y:3},'人已离开时，残留的攻击痕迹也能实际躲开');
  assert.match(combatWarning(s.state,'空格'),/余影/);
  const again=await copy(s.state);
  assert.deepEqual(foe(again),foe(s));
  assert.ok(again.step('down'));again.enemyTurn();
  assert.equal(again.state.decisions[site].length,2);
  assert.equal(foe(again).dodges,1);assert.equal(foe(again).hp,0);
  assert.equal(foe(again).observation,undefined);assert.equal(foe(again).aim,null);
  assert.equal(again.takeDrop(id).ok,false);
  for(let i=0;i<5;i++)again.enemyTurn();
  assert.equal(again.state.player.bag.grain,grain);
  assert.deepEqual(foe(await copy(again.state)),foe(again));
});
test('不伤它的流式任务在接下时才开始，躲过后不再追击，结伴重逢可以回访',async()=>{
  const {store:s,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','想帮卷角兽找回熟人',d=>{
    const act=(label,next,visitor=null)=>({label,outcome:label,next,visitor,pay:null,gain:null,land:null,witness:null,open:false});
    d.episode={anchor:river.elder,site:{width:16,height:12,ground:'g',open:true,passage:'去赤松林',patches:[],props:[],
      people:[{id:'sign',role:'sign',name:'旧邮牌',text:'下面有蹄印。',x:8,y:5}],
      encounters:[{id:'curl',name:'卷角兽',behavior:'charge',loot:'grain',x:3,y:3}]},moments:[
      {id:'go',on:'choice',at:'sign',text:'听听动静。',choices:[act('看清去路。','move')]},
      {id:'move',on:'evade',at:'site',text:'站到一旁。',choices:[act('它回头望着邮牌。','meet')]},
      {id:'meet',on:'choice',at:'sign',text:'熟人就在附近。',choices:[act('请老邮差过来。',null,
        {id:'lu',near:'sign',role:'resident',name:'芦婆婆',text:'原来你在这里。'})]}]};
  });
  const region=pack.region.id,base=pack.descriptor.manifest.packageId+'/',id=base+'curl';
  const animal=w=>w.state.encounters.members[id],theme=w=>soundLocation(w.catalog.get(region),w.state).theme;
  assert.ok(s.takePassage(region).ok);
  Object.assign(s.state.player,{x:4,y:3});s.enemyTurn();
  assert.equal(animal(s).observation,'waiting');assert.equal(animal(s).aim,null);
  assert.equal(s.attack(id).ok,false);assert.notEqual(theme(s),'chase');
  approach(s,base+'sign');assert.ok(s.decide(region,'go',0).ok);
  Object.assign(s.state.player,{x:4,y:3});s.enemyTurn();
  assert.equal(animal(s).observation,'evade');assert.equal(theme(s),'chase');
  assert.match(combatWarning(s.state,'空格'),/躲/);
  assert.ok(s.step('down'));s.enemyTurn();s.enemyTurn();
  assert.equal(animal(s).observation,'friendly');assert.equal(animal(s).hp,4);
  assert.equal(animal(s).guard,undefined);assert.equal(combatWarning(s.state,'空格'),'');
  for(let i=0;i<10;i++) s.enemyTurn();
  assert.equal(s.state.player.hp,6);assert.notEqual(theme(s),'chase');
  approach(s,base+'sign');assert.ok(s.decide(region,'meet',0).ok);
  const guest=s.catalog.locate(base+'lu').place;
  assert.equal(distance(animal(s),guest),1);assert.ok(!same(guest,s.state.player));
  const again=await copy(s.state);
  assert.deepEqual(animal(again),animal(s));
  assert.ok(!authorWorld(again.state,again.catalog).areas.find(r=>r.id===region).actions.includes('victory'));
  const corrupt=structuredClone(s.state);
  corrupt.encounters.members[id].observation='evade';
  await assert.rejects(copy(corrupt),/观察记录/);
});
for(const behavior of ['charge','moth','fox']) test('流式遭遇 '+behavior+' 预警、两拍、读档、绕开和反击都按脚下格子结算',async()=>{
  const {store,pack,copy}=await fixture({origin:'town',choice:'custom'},'quest','我想进山听回声',d=>{
    const response=(outcome,next)=>({label:outcome,outcome,next,gain:null,pay:null,land:null,witness:null,visitor:null,open:false});
    d.episode={anchor:river.elder,changes:[
      {node:'dodge',option:0,kind:'evidence',key:'leaf',at:'local/tree',text:'有片叶子落在脚边，树下还有动静。'},
      {node:'clear',option:0,kind:'evidence',key:'peace',at:'local/stone',text:'树下安静了。'}
    ],site:{width:16,height:12,ground:'g',open:true,passage:'往雾里走',patches:[],people:[
      {id:'tree',role:'sign',name:'枯树',text:'露出一截树根。',x:9,y:3},
      {id:'stone',role:'sign',name:'旧路石',text:'长满了青苔。',x:10,y:5}],props:[],
      encounters:[{id:'echo',name:behavior==='fox'?'灯尾狐':behavior==='charge'?'卷角兽':'晶翅蛾',behavior,loot:'grain',x:3,y:3}]},moments:[
      {id:'dodge',on:'evade',at:'site',text:'听风。',choices:[response('叶子落了。','clear')]},
      {id:'clear',on:'victory',at:'site',text:'留一条路。',choices:[response('山里恢复了平静。',null)]}]};
  });
  const region=pack.region.id,id=pack.descriptor.manifest.packageId+'/echo';
  const tree=pack.descriptor.manifest.packageId+'/tree',stone=pack.descriptor.manifest.packageId+'/stone';
  assert.ok(store.takePassage(region).ok);
  const walk=(s,point)=>{
    const path=s.catalog.route(region,s.state.player,q=>same(q,point),localEncounters(s.state).filter(e=>e.hp));
    assert.ok(path);
    for(const q of path) assert.ok(s.step(face(s.state.player,q)));
  };
  const enemy=s=>s.state.encounters.members[id];
  walk(store,{x:5,y:3});store.enemyTurn();
  const aiming=enemy(store).guard;
  assert.equal(aiming.ticks,2);
  const s=await copy(store.state);
  assert.deepEqual(enemy(s).guard,aiming);
  assert.deepEqual(evidenceNotes(s.state,tree),[]);
  if(behavior==='charge') {
    assert.deepEqual(aiming.tiles,[{x:4,y:3},{x:5,y:3},{x:6,y:3}]);
    const corrupt=structuredClone(store.state);
    corrupt.encounters.members[id].guard.tiles[1].y++;
    await assert.rejects(copy(corrupt),/遭遇/);
    store.enemyTurn();store.enemyTurn();
    assert.equal(store.state.player.hp,4);assert.equal(enemy(store).x,4);
    assert.deepEqual(evidenceNotes(store.state,tree),[]);
    walk(s,{x:5,y:4});s.enemyTurn();s.enemyTurn();
    assert.equal(enemy(s).x,6);assert.equal(enemy(s).dodges,1);
    assert.deepEqual(evidenceNotes(s.state,tree),['有片叶子落在脚边，树下还有动静。']);
    walk(s,{x:6,y:4});assert.ok(s.attack(id).ok);
    assert.equal(s.attack(id).ok,false);
    s.enemyTurn();walk(s,{x:5,y:4});s.enemyTurn();s.enemyTurn();
    walk(s,{x:5,y:5});assert.ok(s.attack(id).ok);
  } else if(behavior==='fox') {
    // Staying still stacks the two prints. Stepping early paints both tiles;
    // the first is still dangerous, even after saving on the second beat.
    const first={x:5,y:3},second={x:5,y:4};
    assert.equal(aiming.kind,'prints');
    assert.deepEqual(aiming.tiles,[first]);
    store.enemyTurn();assert.deepEqual(enemy(store).guard.tiles,[first]);
    store.enemyTurn();assert.equal(store.state.player.hp,5);
    assert.equal(enemy(store).dodges,0);
    walk(s,second);s.enemyTurn();
    assert.deepEqual(enemy(s).guard.tiles,[first,second]);
    const wrong=await copy(s.state);
    walk(wrong,first);wrong.enemyTurn();
    assert.equal(wrong.state.player.hp,5);
    assert.equal(enemy(wrong).dodges,0);
    const corrupt=structuredClone(s.state);
    corrupt.encounters.members[id].guard.tiles.push({x:5,y:5});
    await assert.rejects(copy(corrupt),/遭遇/);
    walk(s,{x:5,y:5});s.enemyTurn();
    assert.equal(enemy(s).dodges,1);
    assert.ok(same(enemy(s),second));
    assert.ok(s.attack(id).ok);assert.ok(s.attack(id).ok);
  } else {
    assert.equal(aiming.tiles.length,8);
    assert.ok(!aiming.tiles.some(t=>same(t,s.state.player)));
    store.enemyTurn();store.enemyTurn();store.enemyTurn();store.enemyTurn();
    assert.equal(store.state.player.hp,5);
    s.enemyTurn();s.enemyTurn();walk(s,{x:4,y:3});s.enemyTurn();
    assert.equal(enemy(s).guard.kind,'bloom');
    assert.deepEqual(enemy(s).aim,{x:5,y:3});
    assert.deepEqual(enemy(await copy(s.state)).aim,{x:5,y:3});
    s.enemyTurn();assert.equal(enemy(s).dodges,2);
    assert.ok(s.attack(id).ok);assert.ok(s.attack(id).ok);
  }
  assert.equal(s.state.player.hp,6);assert.equal(enemy(s).hp,0);
  assert.equal(enemy((await copy(s.state))).hp,0);
  assert.equal(s.state.decisions[region].length,2);
  const restored=(await copy(s.state)).state;
  assert.deepEqual(evidenceNotes(restored,stone),['树下安静了。']);
  restored.edits.evidence.other={hash:'a'.repeat(64),eventId:'later',at:stone,text:'隔壁镇的另一条路。'};
  assert.deepEqual(evidenceNotes(restored,tree),['查验时 · 有片叶子落在脚边，树下还有动静。','后来 · 树下安静了。']);
});
test('不存在的目标、循环、克隆人物和只有文案差异的选择不能发布', async () => {
  const {raw,store} = await fixture({origin:'town',choice:'custom'},'quest','旧渠');
  const check = edit => {
    const e = structuredClone(raw.episode);
    edit(e);
    assert.throws(() => checkEpisode(e,authorWorld(store.state,store.catalog).places));
  };
  check(e => { e.moments[0].at = 'absent'; });
  check(e => { e.moments[0].choices[0].next = 'water'; });
  check(e => { e.site.people[1].name = '桑婆婆'; });
  check(e => { e.moments[0].at = 'seed/woods/sign'; Object.assign(e.moments[1],{on:'enter',at:'woods',tile:null}); });
  check(e => { for (const c of e.moments[0].choices) Object.assign(c,{land:null,gain:null,witness:null,next:'cross'}); });
});

test('给近期事件换地名、人名和对白，无法作为一段新的自主发展发布', async () => {
  const {raw,store} = await fixture({origin:'town',choice:'custom'},'quest','看看旧渠');
  const world = authorWorld(store.state,store.catalog);
  const previous = describeEpisode(raw,world), renamed = structuredClone(raw);
  renamed.name = '山间新渠';
  renamed.episode.site.people[1].name = '守渠人小雨';
  renamed.episode.moments[0].choices.reverse();
  renamed.episode.moments[0].choices[0].label = '把水放给磨坊';
  renamed.episode.moments[0].choices[0].outcome = '磨坊里出来了刚磨的新粉。';
  assert.equal(describeEpisode(renamed,world).pattern,previous.pattern);
  const tmp = await mkdtemp(path.join(tmpdir(),'riverside-rhythm-'));
  try {
    await assert.rejects(writeEpisode(tmp,renamed,{activity:{world},recentPlay:[previous]},'river/test-rhythm'),/操作顺序/);
    await assert.rejects(writeEpisode(tmp,renamed,{activity:{world},publicOpportunities:[{name:previous.name,pattern:previous.pattern}]},'river/test-public-rhythm'),/操作顺序/);
    const cosmetic=structuredClone(renamed);
    cosmetic.episode.moments[0].choices[0].gain={item:'gold',amount:1};
    assert.notEqual(describeEpisode(cosmetic,world).pattern,previous.pattern);
    await assert.rejects(writeEpisode(tmp,cosmetic,{activity:{world},storylinePlay:[previous]},'river/test-core-rhythm'),/核心体验重复/);
    const decisions=structuredClone(renamed);
    decisions.episode.moments[0].choices[0].pay={item:'gold',amount:2};
    const changed=await writeEpisode(tmp,decisions,{activity:{world},recentPlay:[previous]},'river/test-cost-rhythm');
    assert.notEqual(changed.novelty.experience.core,previous.novelty.experience.core);
    renamed.episode.moments[0].choices[0].visitor = {id:'baker',near:'seed/town/merchant',name:'面师姚青',role:'resident',text:'今天来收磨好的面。'};
    assert.notEqual(describeEpisode(renamed,world).pattern,previous.pattern);
  } finally { await rm(tmp,{recursive:true,force:true}); }
});
test('现场作决定要有具体对象，旧地事件不能指向一张不存在的新地图', async () => {
  const {raw,store,pack} = await fixture({origin:'town',choice:'custom'},'quest','旧渠',draft => {
    draft.episode.moments[0].at = 'local/wheel';
    draft.episode.moments[0].tile = null;
    for (const node of draft.episode.moments) for (const c of node.choices)
      if (c.witness?.at === 'grower') c.witness.at = 'local/grower';
  });
  const shape = episodeShapeFor(authorWorld(store.state,store.catalog));
  assert.ok(shape.safeParse(raw).success);
  const schema=z.toJSONSchema(episodeShapeFor(authorWorld(store.state,store.catalog),true),{reused:'ref'});
  const move=Object.values(schema.$defs).flatMap(part=>part.items?.anyOf ?? []).find(arm=>arm.properties?.kind?.const==='move-resident');
  assert.ok(move.properties.person.enum.includes(river.miller));
  assert.ok(!move.properties.person.enum.includes(river.elder));
  assert.doesNotMatch(JSON.stringify(schema),/\(\?[=!]/,'真实作者的结构化输出不支持正则前瞻');
  assert.equal(pack.region.episode.moments[0].at,'wheel');
  raw.episode.moments[0].at = 'site';
  assert.equal(shape.safeParse(raw).success,false);
  raw.episode.moments = [raw.episode.moments[1]];
  raw.episode.site = null;
  assert.equal(shape.safeParse(raw).success,false);
});
