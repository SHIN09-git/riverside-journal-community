import assert from 'node:assert/strict';
import {test} from 'node:test';
import {white} from '../src/contracts/whitebriar.ts';
import {newAdventure,WorldStore,parseSave} from '../src/world/store.ts';
import {travelStamps,hasPin} from '../src/world/travel-pins.ts';
import {innTales} from '../src/world/hearth.ts';
import {lightStories,lightOrder,keepLight} from '../src/world/river-lights.ts';
import {goals,resolveActiveGoal} from '../src/world/goals.ts';
import {songLetters} from '../src/client/box-letters.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {distance} from '../content/seed/regions.ts';
const build='riverside-m3-travel-bag';
const balanced={wheat:'left',oats:'right',oil:'left',beans:'right',barley:'right',salt:'left'};
function home(victory=true) {
  const s=newAdventure(build),w=s.whitebriar;
  if(victory) {
    Object.assign(w,{alarm:true,sword:true,victory:s.branchId+':10'});
    w.soldiers.forEach(t=>t.hp=0);Object.assign(w.boss,{hp:0,pose:'kneel'});
    s.eventSeq=10;s.facts.visited.push(white.pass);
  }
  return new WorldStore(s);
}
const restore=async s=>restoreWorld(structuredClone(s),build,()=>{throw Error('没有外部地图');});

test('三盏归灯只认去过且亲手完成的三站。传闻、重复、错版、错序、未在场都不能领灯',()=>{
  const g=home(),s=g.state,all={...g.catalog.all},slips=[];
  const c=Object.assign(Object.create(g.catalog),{all,get:id=>all[id],locate:id=>g.catalog.locate(id)});
  s.experienceLedger={};
  for(let i=1;i<=4;i++){
    const regionId='river/test-'+i+'/scene',contentHash=String(i).repeat(64);
    const eventSeq=++s.eventSeq,eventId=s.branchId+':'+eventSeq;
    all[regionId]={id:regionId,contentHash,seed:155+i,name:'长夜渡口'};
    s.experienceLedger[i]={regionId,contentHash,state:'resolved',evidence:'observation',eventId,eventSeq,nodeId:'gift',summary:'旧船票 '+i};
    if(i<4){s.facts.visited.push(regionId);slips.push(eventId);}
  }
  s.experienceLedger.a={...s.experienceLedger[1],eventSeq:1};
  s.experienceLedger.b={...s.experienceLedger[2],evidence:'testimony',eventSeq:70};
  const stories=lightStories(s,c),correct=lightOrder(stories);
  const invites=()=>goals(s,c).filter(g=>g.id==='seed/white/lanterns');
  const invitation=()=>resolveActiveGoal(s,c,invites()).detail;
  assert.equal(invitation()?.target,white.mara);
  assert.match(invitation().action,/放河灯/);
  s.pinnedGoal=null;
  assert.equal(invitation(),undefined);
  delete s.pinnedGoal;
  s.chapters=[{rootEventId:slips[2],result:{eventId:slips[2]}}];
  s.upcomingPlan={parentChapterRoot:slips[2],status:'binding'};
  assert.equal(invitation(),undefined,'还有下一站的路引时不抢指引');
  s.upcomingPlan.status='cancelled';
  assert.equal(invitation()?.target,white.mara);
  delete s.chapters;delete s.upcomingPlan;
  assert.deepEqual(stories.map(e=>e.event),slips);
  assert.deepEqual(correct.slice().sort(),[0,1,2]);
  const select=(refs=slips,moves=correct,index=2)=>keepLight(s,c,refs,moves,index);
  assert.equal(select(),undefined);
  const host=g.catalog.locate(white.mara).place;
  Object.assign(s.player,g.catalog.route(white.village,s.player,p=>distance(p,host)===1).at(-1));
  const earned=select();
  assert.deepEqual(earned,{eventId:slips[2],lit:true,tone:2});
  for(const changed of [[],[0,0,0],correct.slice().reverse(),[...correct,1]])
    assert.equal(select(slips,changed),undefined);
  for(const idx of [-1,.5,3,NaN])assert.equal(select(slips,correct,idx),undefined);
  assert.equal(select(slips.slice().reverse()),undefined);
  assert.equal(select([slips[0],slips[0],slips[2]]),undefined);
  s.whitebriar.riverLight=earned;
  assert.equal(invitation(),undefined);
  assert.ok(g.turnLight().ok);assert.equal(g.state.whitebriar.riverLight.lit,false);
  assert.equal(g.state.eventSeq,s.eventSeq);
  assert.deepEqual(parseSave(s,build).whitebriar.riverLight,earned);
  s.experienceLedger[3].contentHash='a'.repeat(64);
  assert.deepEqual(invites(),[]);
  assert.equal(select(),undefined);
  s.experienceLedger[3].state='declined';
  assert.equal(parseSave(s,build).whitebriar.riverLight,undefined);
});

test('绑扣只带一枚，换扣不退冷却，也不让旅途多出虚构的经历',async()=>{
  const game=home(),w=game.state.whitebriar;
  assert.equal(game.wearPin('wind').ok,false);
  assert.equal(game.wearPin('__proto__').ok,false);
  const bad=structuredClone(game.state);bad.whitebriar.wornPin='wind';
  await assert.rejects(()=>restore(bad),/旅扣/);
  assert.throws(()=>parseSave(bad,build),/旅扣/);
  w.watchSignals={draft:[],entryEvent:game.state.branchId+':5',deliveryEvent:game.state.branchId+':6'};
  w.packSaddle={positions:balanced,completedEvent:game.state.branchId+':7'};
  game.state.abilities={version:1,learned:'ability/brace'};
  assert.equal(game.wearPin('wind').ok,true);
  assert.equal(game.useAbility().ok,true);
  assert.equal(game.state.abilities.cooldown,3);
  assert.equal(game.wearPin('wheat').ok,true);
  assert.equal(game.state.whitebriar.wornPin,'wheat');
  assert.equal(game.state.abilities.cooldown,3);
  assert.equal(game.wearPin('wheat').ok,true);
  assert.equal(game.state.whitebriar.wornPin,undefined);
  assert.equal(game.state.eventSeq,10);
  delete game.state.whitebriar.packSaddle;
  assert.equal(game.wearPin('wind').ok,true);
  const restored=await restore(game.state);
  assert.equal(restored.state.whitebriar.wornPin,'wind');
});

test('进屋要过关，留宿要在玛菈身边，没有亲历的故事不能选',()=>{
  for(const victory of [false,true]){
    const game=home(victory),s=game.state;
    assert.equal(whiteDialogue(s,white.mara,game.catalog).replies.some(b=>b.includes('inn:enter')),victory);
    assert.ok(!game.stayAtInn('gate',0).ok);
    const host=game.catalog.locate(white.mara).place;
    const foot=game.catalog.route(white.village,s.player,p=>distance(p,host)===1).at(-1);
    Object.assign(s.player,foot);
    const proof={regionId:'not-in-this-branch',contentHash:'bad',state:'resolved',evidence:'observation'};
    s.experienceLedger={a:proof,news:{...proof,evidence:'testimony'}};
    const untouched=structuredClone(s);
    assert.deepEqual(innTales(s,game.catalog).map(t=>t.id),victory?['gate','home']:[]);
    for(const story of ['road/bad','boat','lamb','bread','__proto__',''])assert.equal(game.stayAtInn(story,0).ok,false);
    assert.deepEqual(game.state,untouched);
    assert.equal(game.stayAtInn('gate',0).ok,victory);
  }
});

test('围炉只在确认后结算一次，恢复体力、刷新采集物，原路上的事和敌人都不重置',async()=>{
  const seed=home(),s=seed.state,events=[];
  const host=seed.catalog.locate(white.mara).place;
  Object.assign(s.player,seed.catalog.route(white.village,s.player,p=>distance(p,host)===1).at(-1));
  assert.ok(!songLetters(s,seed.catalog).some(e=>e.theme==='hearth'));
  assert.equal((await restore(s)).state.whitebriar.hearth,undefined);
  s.entities.harvested.push('harvest-test');
  const start=s.gameTick??0;
  s.player.hp=1;
  const g=new WorldStore(s,seed.catalog,async(prev,next,trace)=>events.push(...trace));
  const results=await Promise.all([g.perform(w=>w.stayAtInn('home',0)),g.perform(w=>w.stayAtInn('gate',0))]);
  assert.deepEqual(results.map(r=>r.ok),[true,false]);
  assert.equal(events.length,1);assert.equal(events[0].kind,'rested');
  assert.deepEqual(events[0].targetIds,[white.mara]);
  assert.equal(g.state.facts.rests,1);
  assert.equal(g.state.gameTick,start+1);
  assert.equal(g.state.player.hp,6);
  assert.equal(g.state.player.gold,5);
  assert.deepEqual(g.state.entities.harvested,[]);
  for(const k of ['encounters','decisions','chapters','pendingWork','activePackages'])assert.deepEqual(g.state[k],s[k]);
  const restored=await restore(g.state);
  assert.deepEqual(restored.state.whitebriar.hearth,{night:1,crest:'star',stamps:0});
  assert.equal(songLetters(restored.state,restored.catalog).filter(e=>e.theme==='hearth').length,1);
  const bad=structuredClone(g.state);bad.whitebriar.hearth.night=4;
  assert.throws(()=>parseSave(bad,build),/小旗/);
  const secondNight=new WorldStore(restored.state,restored.catalog);
  assert.ok(secondNight.stayAtInn('gate',1).ok);
  assert.equal(secondNight.state.whitebriar.hearth.crest,'bells');
});

test('麦穗扣只提升行囊内的普通补给，体力到顶不消耗',()=>{
  const game=home();
  game.state.whitebriar.packSaddle={positions:balanced,completedEvent:game.state.branchId+':7'};
  assert.ok(game.wearPin('wheat').ok);
  game.state.player.hp=1;
  game.state.player.bag.grain=2;
  game.state.player.bag.herb=1;
  assert.ok(game.use('herb').ok);
  assert.equal(game.state.player.hp,5);
  assert.ok(game.use('grain').ok);
  assert.equal(game.state.player.hp,6);
  assert.equal(game.use('grain').ok,false);
  assert.equal(game.state.player.bag.grain,1);
});

test('旅扣的另一种来路只认本分支已到过且亲历结果的不同地点',()=>{
  const {state:s}=home();
  const proof=regionId=>({state:'resolved',evidence:'observation',regionId});
  s.experienceLedger={a:proof('a'),again:proof('a'),b:proof('b'),c:proof('c'),d:{...proof('d'),evidence:'testimony'},e:{...proof('e'),state:'engaged'}};
  s.facts.visited.push('a','d','e');
  assert.equal(travelStamps(s),1);assert.ok(hasPin(s,'wheat'));assert.ok(!hasPin(s,'wind'));
  s.facts.visited.push('b','c');
  assert.equal(travelStamps(s),3);assert.ok(hasPin(s,'lamp'));assert.ok(hasPin(s,'wind'));
});

test('商队马车只在通关之后当面买卖，牌价计数，失败不扣钱，重载不重复结算',async()=>{
  for(const open of [false,true]){
    const game=home(open),s=game.state;
    assert.ok(!game.trade('buy','grain',white.wagon).ok);
    const cart=game.catalog.locate(white.wagon).place;
    const foot=game.catalog.route(white.village,s.player,p=>distance(p,cart)===1).at(-1);
    Object.assign(s.player,foot);
    assert.equal(whiteDialogue(s,white.wagon,game.catalog).replies.some(b=>b.includes('supply-cart')),open);
    assert.ok(!game.trade('buy','grain',white.ivy).ok);
    assert.ok(!game.trade('buy','grain',white.wagon,2).ok);
    assert.equal(game.state.player.gold,5);
    assert.equal(game.trade('buy','grain',white.wagon).ok,open);
    if(!open)continue;
    assert.equal(game.state.player.gold,1);
    assert.ok(game.trade('sell','grain',white.wagon).ok);
    assert.equal(game.state.player.gold,3);
    const {state}=await restore(game.state);
    assert.equal(state.player.gold,3);
    assert.equal(state.player.bag.grain,0);
  }
});
