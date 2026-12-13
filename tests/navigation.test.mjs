import test from 'node:test';
import {clearExit} from '../src/client/exit-clearance.ts';
import assert from 'node:assert/strict';
import {newAdventure,newWorld,baseCatalog,WorldStore} from '../src/world/store.ts';
import {goals,resolveActiveGoal,describeGoal,deriveQuestMarkers} from '../src/world/goals.ts';
import {routeTo,knownGeography,connectionLock} from '../src/world/navigation.ts';
import {oldRoad,followBorder} from '../src/world/familiar-road.ts';
import {extendChart} from '../src/client/road-chart.ts';
import {RegionCatalog} from '../content/seed/regions.ts';
import {freshWarden,white} from '../src/contracts/whitebriar.ts';
import {whiteBattle} from '../src/world/whitebriar.ts';

test('automatic, pinned, waiting, free exploration and a completed pin have one source of truth',()=>{
  const s=newAdventure('test'),c=baseCatalog(s);
  assert.equal(resolveActiveGoal(s,c).marker.name,c.locate(white.ivy).place.name);
  s.whitebriar.breadSack={foundEvent:s.branchId+':2'};s.pinnedGoal='seed/white/bread';
  assert.equal(resolveActiveGoal(s,c).detail.state,'clue');
  assert.equal(resolveActiveGoal(s,c).marker.name,c.locate(white.mara).place.name);
  s.whitebriar.breadSack.decision={to:'village',eventId:s.branchId+':3'};
  assert.equal(resolveActiveGoal(s,c).detail.waiting,true);
  assert.equal(resolveActiveGoal(s,c).marker,undefined);
  s.whitebriar.victory=s.branchId+':4';assert.equal(resolveActiveGoal(s,c).marker.name,c.locate(white.mara).place.name);
  s.whitebriar.breadSack.receiptEvent=s.branchId+':5';
  const done=resolveActiveGoal(s,c);assert.equal(done.finished.id,s.pinnedGoal);assert.equal(done.marker,undefined);assert.equal(done.title,'自由探索');
  s.pinnedGoal=null;assert.equal(resolveActiveGoal(s,c).mode,'none');assert.equal(resolveActiveGoal(s,c).detail,undefined);
  delete s.pinnedGoal;assert.equal(resolveActiveGoal(s,c).mode,'auto');
});

test('navigation selects an on-map exit over two real connections and honors locks and missing exits',()=>{
  const s=newWorld('test');delete s.waterDay;
  s.player.region='woods';const c=baseCatalog(s);
  const route=routeTo(s,c,'road');
  assert.equal(route.path.length,2);assert.equal(route.marker.action,'walk-town');
  assert.match(route.reason,/先经过.*再到/);
  assert.deepEqual([route.marker.x,route.marker.y],c.get('woods').exits.map(e=>[e.x,e.y])[0]);
  const a=route.path[0],one={...a,bidirectional:false},links={...c.connections,[a.id]:one};
  assert.equal(routeTo(s,new RegionCatalog(c.all,links),'road').path.length,0);
  const missing=new RegionCatalog({...c.all,woods:{...c.get('woods'),exits:[]}},c.connections);
  assert.equal(routeTo(s,missing,'road').marker,undefined);
  const w=newAdventure('test'),wc=baseCatalog(w);
  assert.ok(connectionLock(w,wc,Object.values(wc.connections)[0],white.village));
  assert.equal(routeTo(w,wc,white.pass).marker,undefined);
  assert.match(routeTo(w,wc,white.pass).reason,/先打退.*残甲/);
  const phantom={...c.get('road'),id:'staged',name:'待投递',contentHash:'pending'};
  assert.equal(knownGeography(s,new RegionCatalog({...c.all,staged:phantom},c.connections)).known.has('staged'),false);
});

test('沿旧路只去到过的地方，关门上锁或路口变动时不走，不能跳过村口',()=>{
  const s=newAdventure('test');
  const plan=()=>oldRoad(s,baseCatalog(s),white.pass);
  assert.equal(plan(),undefined);
  s.whitebriar.alarm=true;s.whitebriar.sword=true;
  s.whitebriar.soldiers.forEach(foe=>foe.hp=0);
  s.whitebriar.victory=s.branchId+':1';
  assert.equal(plan(),undefined);
  s.facts.visited.push(white.pass);
  const [leg]=plan();
  Object.assign(s.player,{x:leg.marker.x-1,y:leg.marker.y});
  const c=baseCatalog(s),closed={...c.connections[leg.edge],open:false};
  const locked=new RegionCatalog(c.all,{...c.connections,[leg.edge]:closed});
  assert.equal(oldRoad(s,locked,white.pass),undefined);
  assert.equal(followBorder(new WorldStore(s,locked),leg),false);
  assert.equal(followBorder(new WorldStore(s,c),{...leg,marker:{...leg.marker,x:0}}),false);
  delete s.whitebriar.victory;
  assert.equal(followBorder(new WorldStore(s,c),leg),false);
});

test('旅行地图从村庄铺开，换一站读档不会把村子插到关门与磨坊之间',()=>{
  const sites=[white.village,white.pass,'moon-vale','mill'];
  const edges=[white.village,'moon-vale','mill'].map(region=>({ends:[{region:white.pass},{region}]}));
  const layout=first=>{
    const points=new Map();
    extendChart(points,{known:new Set([first,...sites]),edges});
    return points;
  };
  const points=layout(white.village);
  assert.deepEqual(points,layout('mill'));
  assert.ok(points.get(white.village).x<points.get(white.pass).x && points.get(white.pass).x<points.get('mill').x);
  const before=structuredClone(points);
  extendChart(points,{known:new Set([...sites,'beyond']),edges:[...edges,{ends:[{region:'mill'},{region:'beyond'}]}]});
  assert.deepEqual([...points].slice(0,4),[...before]);
  for(const [id,p] of points)for(const [other,q] of points)if(id!==other)
    assert.ok(Math.abs(p.x-q.x)>=164 || Math.abs(p.y-q.y)>=111,id+' 与 '+other+' 重叠');
});

test('未读碑直接交战时，行纪的目标、地图标记和反击提示跟随实际战斗',()=>{
  const s=newAdventure('test'),catalog=baseCatalog(s),w=s.whitebriar;
  w.alarm=true;w.sword=true;w.soldiers.forEach(guard=>guard.hp=0);
  Object.assign(s.player,{region:white.pass,x:2,y:2});
  const view=()=>resolveActiveGoal(s,catalog);
  assert.equal(view().detail.nextAction.targetId,white.passCrank);
  assert.equal(view().detail.nextAction.actionKind,'inspect');
  const foe=whiteBattle(s).foes[0];
  for(const version of [1,2]) {
    w.boss=freshWarden(version);
    Object.assign(s.player,{x:foe.x-1,y:foe.y});
    assert.equal(view().detail.nextAction.actionKind,'fight');
    assert.equal(view().title,'打开断旗关');
    assert.equal(w.inscription,false);
    w.boss.pose='windup';s.player.x=2;
    assert.equal(view().marker,undefined);
    assert.deepEqual(deriveQuestMarkers(s,catalog),[]);
    assert.equal(view().detail.nextAction.targetId,white.warden);
    w.boss.pose='stunned';
    assert.match(view().action,/反击/);
    w.boss.struck=true;
    assert.doesNotMatch(view().action,/挥剑反击/);
  }
  w.boss.phase='second';w.boss.pose='combo';
  assert.match(view().action,/锤印/);
  s.pinnedGoal=null;
  assert.equal(view().mode,'none');
  assert.equal(view().title,'打开断旗关');
  w.boss.pose='idle';
  assert.equal(view().title,'自由探索');
});

test('journal discloses an offer before acceptance and preserves refusal as a distinct state',()=>{
  const s=newWorld('test'),c=baseCatalog(s);
  const entry=()=>describeGoal(s,c,goals(s,c).find(g=>g.id==='seed/supplies'));
  assert.equal(entry().state,'offer');s.quest={stage:'active'};assert.equal(entry().state,'active');
  s.quest={stage:'declined'};assert.equal(entry().state,'declined');
});
test('村口的路牌为旅人留出位置，任务栏下方空间不够时向下让',()=>{
  const room={left:2,right:1278,top:225,bottom:856};
  const plate={left:1040,right:1252,top:518,bottom:560};
  const traveller={left:1162,right:1222,top:496,bottom:571};
  const offset=clearExit(plate,traveller,{...room,bottom:600},true);
  assert.equal(offset.x,0);
  assert.ok(plate.bottom+offset.y<=traveller.top);
  assert.ok(clearExit(plate,traveller,{...room,top:490},true).y>0);
  assert.deepEqual(clearExit(plate,{...traveller,left:700,right:760},room,true),{x:0,y:0});
  const down={left:530,right:752,top:850,bottom:892};
  const step=clearExit(down,{left:610,right:670,top:822,bottom:873},{...room,bottom:898},false);
  assert.equal(step.y,0);
  assert.ok(step.x!==0);
});
