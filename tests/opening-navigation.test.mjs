import assert from 'node:assert/strict';
import test from 'node:test';
import {white} from '../src/contracts/whitebriar.ts';
import {carriageGoal,OpeningNavigation} from '../src/client/onboarding.ts';
import {firstStopProgress} from '../src/client/generation.ts';
import {deriveQuestMarkers,resolveActiveGoal} from '../src/world/goals.ts';
import {newAdventure,validateSave,WorldStore} from '../src/world/store.ts';

function atTavern() {
  const world=new WorldStore(newAdventure('opening-navigation-test'));
  Object.assign(world.state.player,{x:7,y:12});
  return world;
}

test('玛菈只在警报后有委托，短剑动作一次发放，已拿剑旧档指向马车',()=>{
  let world=atTavern();
  const next=()=>resolveActiveGoal(world.state,world.catalog).detail;
  assert.equal(next().state,'active');
  assert.equal(next().nextAction.targetId,white.ivy);
  assert.equal(world.whiteAction('sword',white.mara).ok,false);
  world.state.whitebriar.alarm=true;
  assert.equal(next().state,'offer');
  assert.ok(deriveQuestMarkers(world.state,world.catalog).some(marker=>marker.kind==='offer' && marker.targetId===white.mara));
  assert.equal(world.whiteAction('sword',white.mara).ok,true);
  assert.equal(next().goal.id,carriageGoal);
  assert.equal(next().state,'active');
  assert.equal(next().nextAction.targetId,white.wagon);
  const before=structuredClone(world.state);
  world=new WorldStore(validateSave(before,'opening-navigation-test'));
  assert.equal(world.whiteAction('sword',white.mara).ok,false);
  assert.equal(world.state.eventSeq,before.eventSeq);
  assert.equal(world.state.whitebriar.medicine,'undecided');
  assert.equal(next().nextAction.targetId,white.wagon);
});

test('马车教学只记录同目标的明确追踪、路线与后续到达，UI 动作不提交世界事件',t=>{
  const storage=new Map();
  const saved=globalThis.localStorage;
  globalThis.localStorage={getItem:key=>storage.get(key) ?? null,setItem:(key,value)=>{storage.set(key,value);}};
  t.after(()=>{if(saved) globalThis.localStorage=saved;else delete globalThis.localStorage;});
  const w=atTavern();w.state.whitebriar.alarm=true;
  assert.ok(w.whiteAction('sword',white.mara).ok);
  const start={...w.state.player},wagon=w.catalog.locate(white.wagon).place;
  const navigation=new OpeningNavigation(),receipt=()=>JSON.parse(storage.values().next().value ?? '{}').receipt;
  const target={goalId:carriageGoal,targetId:wagon.id,step:wagon};
  navigation.accepted(w.state);
  assert.equal(navigation.journalHint(w.state,w.catalog,true),true);
  navigation.observe(w.state,w.catalog);
  assert.equal(receipt(),undefined);
  assert.ok(w.trackGoal(carriageGoal).ok);
  navigation.tracked(w.state,w.catalog,carriageGoal);
  const sequence=w.state.eventSeq;
  navigation.routed(w.state,w.catalog,'display',target);
  navigation.selected(w.state,w.catalog,{targetId:white.rowan,step:{x:21,y:11}});
  Object.assign(w.state.player,{x:wagon.x,y:wagon.y+1});
  navigation.observe(w.state,w.catalog);
  assert.equal(receipt().arrival,undefined);
  navigation.routed(w.state,w.catalog,'display',target);
  navigation.observe(w.state,w.catalog);
  assert.equal(receipt().arrival,undefined,'已在附近时点显示路线，不计作之后又走到了');
  Object.assign(w.state.player,start);navigation.observe(w.state,w.catalog);
  Object.assign(w.state.player,{x:wagon.x,y:wagon.y+1});navigation.observe(w.state,w.catalog);
  assert.deepEqual(receipt().arrival,{action:'move',sequence});
  assert.equal(w.state.eventSeq,sequence);
  const old=new OpeningNavigation();old.observe(w.state,w.catalog);
  assert.equal(old.journalHint(w.state,w.catalog,true),false);
});

test('进度区别保存、未启用、排队、写作、接入失败和关门',()=>{
  const base={connected:true,enabled:true,gateOpen:false,paused:false};
  const job={id:'fixture',number:1,source:'mock',stage:'queued'};
  const show=extra=>firstStopProgress({...base,...extra});
  assert.match(show({}).detail,/等作者接手/);
  assert.match(show({connected:false}).detail,/暂时连不上/);
  assert.match(show({enabled:false}).title,/未开启/);
  assert.match(show({job}).title,/已排队/);
  assert.match(show({job:{...job,stage:'running',productionStatus:'authoring'}}).title,/正在准备/);
  const ready={...job,stage:'published',productionStatus:'staged',entryState:'ready'};
  const retry=show({job:ready,delivery:'failed'});
  assert.equal(retry.title,'地图暂时没能载入');
  assert.match(retry.detail,/已交稿.*重新载入地图/);
  for (const condition of [{delivery:'stale'}, {delivery:'failed',job:{...ready,deliveryState:'withdrawn'}}]) {
    const expired=show({job:ready,...condition});
    assert.match(expired.detail,/已失效.*重新选择/);
    assert.doesNotMatch(expired.detail,/重新载入/);
  }
  assert.match(show({place:'演出场地'}).detail,/先打开断旗关/);
  assert.match(show({place:'演出场地',gateOpen:true,connected:false}).detail,/从关门出发/);
});

test('创作额度用完时，只有尚未受理的联网路引显示额度提示',()=>{
  const show=extra=>firstStopProgress({connected:true,enabled:true,gateOpen:false,paused:false,budgetExhausted:true,...extra});
  const job={id:'fixture',number:1,source:'mock'};
  assert.equal(show({}).title,'创作额度已用完');
  assert.equal(show({waitingForAuthorSlot:true}).title,'创作额度已用完');
  assert.match(show({connected:false}).detail,/暂时连不上/);
  assert.equal(show({paused:true}).title,'这份路引已暂停');
  assert.equal(show({enabled:false}).title,'地图制作未开启');
  assert.equal(show({job:{...job,stage:'queued'}}).title,'已排队');
  assert.equal(show({job:{...job,stage:'running',productionStatus:'authoring'}}).title,'正在准备第一站');
  assert.equal(show({job:{...job,stage:'published'},delivery:'staged'}).title,'第一站已备好');
  assert.equal(show({job:{...job,stage:'failed'}}).title,'生成失败');
  assert.equal(show({place:'演出场地',gateOpen:true}).title,'第一站可以出发');
});
