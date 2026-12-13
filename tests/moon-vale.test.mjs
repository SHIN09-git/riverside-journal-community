import test from 'node:test';
import assert from 'node:assert/strict';
import {newAdventure,WorldStore,face} from '../src/world/store.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {worldContext} from '../src/contracts/episode.ts';
import {goals,resolveActiveGoal} from '../src/world/goals.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {distance,same} from '../content/seed/regions.ts';
import {vale,melody} from '../src/contracts/moon-vale.ts';
import {routeTo} from '../src/world/navigation.ts';
import {localEncounters,restEncounters} from '../src/world/encounters.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {combatFooting,combatWarning} from '../src/client/combat-warning.ts';
import {findSpot,playVale} from '../src/world/moon-vale.ts';
import {valley as valeMap} from '../content/seed/moon-vale.ts';
const buildId='riverside-m3-vale';
function afterGate() {
  const state=newAdventure(buildId);
  Object.assign(state.whitebriar,{alarm:true,sword:true,victory:state.branchId+':1'});
  for(const soldier of state.whitebriar.soldiers) soldier.hp=0;
  Object.assign(state.whitebriar.boss,{hp:0,pose:'kneel'});
  Object.assign(state.player,{region:'banner-pass',x:23,y:12});
  state.facts.visited.push('banner-pass');
  return new WorldStore(state);
}
const reload=async s=>{
  const restored=await restoreWorld(structuredClone(s.state),buildId,async()=>{throw Error('本地谷地不依赖作者');});
  return new WorldStore(restored.state,restored.catalog);
};
function walk(s,x,y) {
  const p=s.state.player,goal=typeof x==='string'?q=>distance(s.catalog.locate(x).place,q)===1:q=>same(q,{x,y});
  const path=s.catalog.route(p.region,p,goal,localEncounters(s.state).filter(e=>e.hp));
  assert.ok(path,'缺少通路 '+x+' '+y);
  for(const q of path) assert.equal(s.step(face(s.state.player,q)),true,'不能走到'+JSON.stringify(q));
}
function enter(s) {
  walk(s,vale.trail);
  assert.equal(s.takePassage(vale.id).ok,true);
  assert.equal(s.state.player.region,vale.id);
}
const valley=s=>s.state.whitebriar.vale;
const turn=(s,n=1)=>{for(let i=0;i<n;i++)s.enemyTurn();};
test('从东边经过窄桥时，冲锋提示只建议能踩到的侧边，移开后即停止提示躲避',()=>{
  const s=afterGate();enter(s);
  walk(s,28,18);walk(s,27,6);walk(s,19,6);
  turn(s);
  assert.equal(s.catalog.walkable(vale.id,{x:19,y:7}),false);
  assert.deepEqual(combatFooting(s),{threatened:true,escapes:[{x:19,y:5,direction:'up'}]});
  assert.match(combatWarning(s.state,'空格',s),/往上躲一格/);
  assert.equal(s.step('up'),true);
  assert.deepEqual(combatFooting(s),{threatened:false,escapes:[]});
  assert.match(combatWarning(s.state,'空格',s),/已让开/);
  turn(s,2);
  assert.equal(s.state.player.hp,6);
  assert.equal(combatFooting(s),undefined);
});

test('外圈落下前圆心安全，第二拍尚未落下时能看见可走的格子',()=>{
  const s=afterGate();enter(s);walk(s,15,18);turn(s);
  assert.deepEqual(combatFooting(s),{threatened:false,escapes:[]});
  assert.match(combatWarning(s.state,'空格',s),/站稳别动/);
  assert.equal(s.step('left'),true);
  assert.deepEqual(combatFooting(s).escapes,[{x:15,y:18,direction:'right'}]);
  assert.match(combatWarning(s.state,'空格',s),/走早了，往右回一格/);
  assert.equal(s.step('right'),true);
  turn(s,2);
  const next=combatFooting(s);
  assert.match(combatWarning(s.state,'空格',s),/现在离开圆心/);
  assert.ok(next.threatened && next.escapes.some(p=>p.direction==='left'));
  assert.ok(next.escapes.every(q=>!s.stepBlocked(q) && q.direction!=='right'),'晶翅蛾的位置不能走');
  assert.equal(s.step('left'),true);
  assert.match(combatWarning(s.state,'空格',s),/已离开圆心/);
  turn(s,2);
  assert.equal(valley(s).brook.outcome,'quiet');
  assert.equal(s.state.player.hp,6);
});
test('开关前后原存档按需发现月铃谷，没有进入前不添加敌人、岔路和额外生成',async()=>{
  for(const t of valeMap.props) assert.ok(!'wb'.includes(valeMap.grid.terrain[t.y][t.x]),JSON.stringify(t));
  const w=new WorldStore(newAdventure(buildId));
  assert.equal(w.takePassage(vale.id).ok,false);
  assert.ok(!w.catalog.all[vale.id]);
  const s=await reload(afterGate());
  assert.ok(!s.catalog.all[vale.id]);assert.ok(s.catalog.locate(vale.trail));
  assert.equal(s.takePassage(vale.id).ok,false);
  enter(s);
  assert.equal(localEncounters(s.state).length,2);
  assert.equal(resolveActiveGoal(s.state,s.catalog).detail.goal.id,vale.journey);
  assert.equal(routeTo(s.state,s.catalog,'banner-pass').path[0].id,vale.road);
  assert.equal(s.whiteAction('vale-seek',vale.camp).ok,false);
  assert.equal(s.state.activePackages.length,0);
  const restored=await reload(s);
  assert.equal(restored.state.player.region,vale.id);
  for(const id of [vale.north,vale.south,vale.tree,vale.camp]) walk(restored,id);
  walk(restored,0,12);
  assert.equal(restored.state.player.region,'banner-pass');
  assert.equal(routeTo(restored.state,restored.catalog,vale.id).marker.action,'map-person:'+vale.trail);
  enter(restored);
  assert.equal(valley(restored).entered,valley(s).entered);
});
for(const fight of [false,true]) test('月铃谷 '+(fight?'先南岸再北坡，反击':'先北坡再南岸，收剑')+'、敲错后重来、同行与换铃',async()=>{
  let s=afterGate();enter(s);
  const strike=foe=>assert.equal(s.attack(foe).ok,true);
  const wind=async()=>{
    walk(s,12,6);turn(s);
    assert.equal(s.state.encounters.members[vale.ram].guard.kind,'rush');
    s=await reload(s);
    walk(s,12,7);turn(s,2);
    assert.equal(valley(s).air,undefined);
    if(fight) {
      walk(s,11,7);strike(vale.ram);turn(s);
      walk(s,12,7);turn(s,2);
      walk(s,12,8);strike(vale.ram);
    } else turn(s,3);
    assert.equal(valley(s).air.outcome,fight?'fight':'quiet');
    walk(s,vale.north);
    assert.ok(s.whiteAction('vale-wind',vale.north).ok);
    assert.equal(s.whiteAction('vale-wind',vale.north).ok,false);
  };
  const water=async()=>{
    walk(s,15,18);turn(s,3);
    assert.equal(valley(s).held,true);
    s=await reload(s);
    if(fight) {strike(vale.moth);strike(vale.moth);}
    else {walk(s,14,18);turn(s,2);}
    assert.equal(valley(s).brook.outcome,fight?'fight':'quiet');
    walk(s,vale.south);
    assert.ok(s.whiteAction('vale-water',vale.south).ok);
  };
  if(fight){await water();await wind();}else{await wind();await water();}
  s=await reload(s);
  const tune=melody(valley(s));
  assert.deepEqual(tune,fight?['low','low','high','low']:['low','high','high','high']);
  walk(s,vale.tree);
  assert.ok(s.whiteAction('vale-high',vale.tree).ok);
  assert.deepEqual(valley(s).tune,[]);
  for(const note of tune) {
    s=await reload(s);assert.ok(s.whiteAction('vale-'+note,vale.tree).ok);
  }
  assert.ok(valley(s).call);assert.ok(!valley(s).bond);
  assert.ok(s.catalog.locate(vale.island));
  assert.ok((await reload(s)).catalog.locate(vale.island));
  for(let x=9;x<30;x++) assert.ok(s.catalog.walkable(vale.id,{x,y:12}),'湖心捷径应能通行 '+x);
  assert.equal(resolveActiveGoal(s.state,s.catalog).detail.goal.target,vale.camp);
  walk(s,vale.camp);assert.ok(whiteDialogue(s.state,vale.camp,s.catalog).replies.length>=3);
  assert.ok(s.whiteAction('vale-seek',vale.camp).ok);
  const bond=valley(s).bond;
  assert.ok(bond && goals(s.state,s.catalog).some(g=>g.id===vale.journey && g.done));
  assert.ok(s.whiteAction('vale-shield',vale.camp).ok);
  restEncounters(s.state);
  assert.equal(localEncounters(s.state).filter(e=>e.hp).length,0);
  walk(s,0,12);s=await reload(s);
  assert.equal(s.state.player.hp,6);
  assert.deepEqual(worldContext.parse(authorWorld(s.state,s.catalog)).frontier.companion,{name:'栗米',bell:'shield',found:0,bond});
  enter(s);assert.equal(localEncounters(s.state).filter(e=>e.hp).length,0);
  const forged=structuredClone(s.state);
  forged.encounters.members[vale.ram].hp=4;
  await assert.rejects(reload({state:forged}),/月铃谷|遭遇/);
});
test('南岸两拍之间挥剑不能算作收剑倾听，读档后也要等新的两拍或再反击一次',async()=>{
  for(const peace of [false,true]){
    let s=afterGate();enter(s);walk(s,15,18);turn(s,3);
    assert.ok(valley(s).held);
    assert.ok(s.attack(vale.moth).ok);
    assert.ok(!valley(s).held);
    s=await reload(s);
    walk(s,14,18);turn(s,2);
    assert.ok(!valley(s).brook);
    assert.equal(s.state.encounters.members[vale.moth].hp,1);
    if(peace) {
      turn(s,5);
      assert.ok(valley(s).held);
      walk(s,13,18);turn(s,2);
    } else {
      walk(s,15,18);assert.ok(s.attack(vale.moth).ok);
    }
    assert.equal(valley(s).brook.outcome,peace?'quiet':'fight');
  }
});

test('青铃只在本地有实际线索时找到纪念物，不能隔空领取或来回刷钱',()=>{
  const s=afterGate();enter(s);
  const state=s.state,v=valley(s),spot=s.catalog.get(vale.id);
  Object.assign(v,{bell:'seek',bond:'branch:2'});
  assert.equal(findSpot(state,spot),undefined);
  const region={...spot,id:'coast',episode:{site:{soundscape:'tidal-quay'}}};
  state.player.region=region.id;
  const chosen=findSpot(state,region),catalog={get:()=>region};
  const before=state.player.gold;
  assert.ok(!playVale(state,'vale-find','absent',catalog).changed);
  assert.ok(playVale(state,'vale-find',chosen.id,catalog).changed);
  assert.ok(!playVale(state,'vale-find',chosen.id,catalog).changed);
  assert.equal(state.player.gold,before+1);
  assert.equal(v.finds.length,1);
});
