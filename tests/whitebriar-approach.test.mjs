import assert from 'node:assert/strict';
import test from 'node:test';
import {dirs,distance,same} from '../content/seed/regions.ts';
import {passScreenTile} from '../content/seed/white-maps.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {WorldStore,newAdventure} from '../src/world/store.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {whiteBattle} from '../src/world/whitebriar.ts';

const build='riverside-m3-approach-test';
const fresh=()=>new WorldStore(newAdventure(build));
const opening=world=>world.state.whitebriar;
const boss=world=>opening(world).boss;
const plan=world=>opening(world).passApproach?.plan;

function walk(world,goal) {
  const player=world.state.player;
  const enemies=whiteBattle(world.state).foes.filter(foe=>foe.hp);
  const route=world.catalog.route(player.region,player,goal,enemies);
  assert.ok(route,'现场必须可以走到');
  for(const tile of route) {
    const p=world.state.player;
    const direction=Object.keys(dirs).find(dir=>same(tile,{x:p.x+dirs[dir].x,y:p.y+dirs[dir].y}));
    assert.ok(direction && world.step(direction));
  }
}
function near(world,id) {
  const at=world.catalog.locate(id);
  assert.equal(at?.region.id,world.state.player.region,id);
  walk(world,tile=>distance(tile,at.place)===1);
}
function act(world,action,id) {
  near(world,id);
  const result=world.whiteAction(action,id);
  assert.ok(result.ok,result.text);
  return result;
}
function cross(world,region) {
  const exit=world.catalog.get(world.state.player.region).exits.find(exit=>exit.to===region);
  walk(world,tile=>same(tile,exit));
  assert.equal(world.state.player.region,region);
}
function clearVillage(world,hurt=false) {
  if(!opening(world).alarm) walk(world,tile=>same(tile,{x:18,y:12}));
  act(world,'sword',white.mara);
  white.soldiers.forEach((id,index)=>{
    walk(world,tile=>distance(tile,opening(world).soldiers[index])===1);
    if(hurt && !index) {world.enemyTurn();world.enemyTurn();}
    assert.ok(world.attack(id).ok);
  });
}
function counter(world) {
  walk(world,tile=>distance(tile,whiteBattle(world.state).foes[0])===1);
  assert.ok(world.attack(white.warden).ok);
}
function fight(world,hp=0) {
  for(let tick=0;tick<100 && boss(world).hp>hp;tick++) {
    world.enemyTurn();
    const b=boss(world);
    if(b.targets.some(tile=>same(tile,world.state.player)))
      walk(world,tile=>!b.targets.some(danger=>same(tile,danger)));
    if(b.pose==='stunned' && !b.struck) counter(world);
  }
  assert.equal(boss(world).hp,hp);
}
async function restored(world) {
  const {state,catalog}=await restoreWorld(JSON.parse(JSON.stringify(world.state)),build,()=>assert.fail());
  return new WorldStore(state,catalog);
}

test('绞盘立起可碰撞的挡板，挡下实锤后留下可及的反击窗口',async()=>{
  let world=fresh();clearVillage(world);cross(world,white.pass);
  assert.equal(world.whiteAction('pass-prepare-screen',white.passCrank).ok,false);
  act(world,'pass-prepare-screen',white.passCrank);
  assert.equal(world.catalog.walkable(white.pass,passScreenTile),false);
  cross(world,white.village);cross(world,white.pass);
  world=await restored(world);
  assert.equal(world.catalog.walkable(white.pass,passScreenTile),false);
  const tape=[];
  world.subscribe((_s,_change,_events,cues)=>tape.push(...(cues ?? [])));
  walk(world,tile=>same(tile,{x:15,y:11}));
  world.enemyTurn();
  assert.equal(boss(world).pose,'windup');
  assert.deepEqual(boss(world).targets,[{x:18,y:11},{x:17,y:11}]);
  assert.equal(world.step('right'),false);
  world.enemyTurn();world.enemyTurn();
  assert.equal(world.state.player.hp,6);
  assert.equal(boss(world).pose,'stunned');
  assert.ok(boss(world).ticks>3);
  assert.ok(plan(world).usedEvent);
  assert.equal(world.catalog.walkable(white.pass,passScreenTile),true);
  assert.ok(tape.some(cue=>cue.attackKind==='warden_slam' && cue.phase==='resolve' &&
    cue.outcomes.some(outcome=>outcome.targetId===white.passScreen && outcome.result==='blocked')));
  counter(world);assert.equal(boss(world).hp,10);
  fight(world);
  assert.ok(opening(world).victory);
});

test('验印需要铜签，错槽可改选，响铃后不占用军钟或续触发',async()=>{
  let world=fresh();clearVillage(world);cross(world,white.pass);
  near(world,white.passSignal);
  assert.equal(world.whiteAction('pass-prepare-signal',white.passSignal).ok,false);
  cross(world,white.village);act(world,'pass-stamp',white.wagon);cross(world,white.pass);
  act(world,'read',white.inscription);
  near(world,white.passSignal);
  const before=world.state;
  assert.match(world.whiteAction('pass-signal-crown',white.passSignal).text,/铃锤没动/);
  assert.equal(world.state,before);
  act(world,'pass-prepare-screen',white.passCrank);
  assert.equal(world.catalog.walkable(white.pass,passScreenTile),false);
  act(world,'pass-prepare-signal',white.passSignal);
  assert.equal(world.catalog.walkable(white.pass,passScreenTile),true);
  world=await restored(world);
  walk(world,tile=>same(tile,{x:15,y:11}));
  world.enemyTurn();
  const used=plan(world).usedEvent;
  assert.ok(used);
  assert.equal(boss(world).pose,'stunned');
  assert.deepEqual(boss(world).targets,[]);
  assert.equal(boss(world).bellUsed,false);
  assert.equal(opening(world).bellEvent,undefined);
  counter(world);assert.equal(boss(world).hp,10);
  world=await restored(world);
  cross(world,white.village);cross(world,white.pass);
  near(world,white.passSignal);
  assert.equal(world.whiteAction('pass-prepare-signal',white.passSignal).ok,false);
  fightAfterRescue(world,used);
});

function fightAfterRescue(world,used) {
  walk(world,tile=>same(tile,{x:18,y:11}));
  for(let tick=0;tick<40 && plan(world)?.usedEvent;tick++) world.enemyTurn();
  assert.equal(plan(world),undefined);
  assert.ok(opening(world).passApproach.stampEvent);
  assert.ok(world.state.history.some(entry=>entry.eventId===used));
  assert.equal(world.state.player.hp,6);
  act(world,'pass-prepare-signal',white.passSignal);
  walk(world,tile=>same(tile,{x:15,y:11}));
  world.enemyTurn();
  assert.notEqual(plan(world).usedEvent,used);
  assert.ok(plan(world).usedEvent);
  counter(world);
  fight(world);
  assert.ok(opening(world).victory);
}

test('分面包留村后才有门边回报，受伤时可用一次且可读档',async()=>{
  let world=fresh();
  assert.equal(world.catalog.locate(white.breadRest),undefined);
  act(world,'bread-ask',white.mara);act(world,'bread-village',white.mara);
  near(world,white.breadRest);
  assert.equal(world.whiteAction('bread-rest',white.breadRest).ok,false);
  assert.equal(opening(world).breadSack.restEvent,undefined);
  clearVillage(world,true);
  const hurt=world.state.player.hp;
  assert.ok(hurt<6);
  act(world,'bread-rest',white.breadRest);
  assert.equal(world.state.player.hp,Math.min(hurt+3,6));
  assert.equal(world.state.facts.rests,1);
  const event=opening(world).breadSack.restEvent;
  world=await restored(world);
  assert.equal(opening(world).breadSack.restEvent,event);
  assert.equal(world.whiteAction('bread-rest',white.breadRest).ok,false);
});

test('外送留下一株实用草药，伊芙记得原愿望和实际过关经过',async()=>{
  let world=fresh();
  act(world,'bread-ask',white.mara);act(world,'bread-old-post',white.mara);
  assert.equal(world.catalog.locate(white.breadRest),undefined);
  clearVillage(world,true);
  const words='我想找乐队听一场演出。';
  near(world,white.ivy);
  assert.ok(world.chooseFirstStop(words).ok);
  assert.ok(world.finishOpeningConversation(white.ivy).ok);
  assert.ok(world.changeDestination('我改主意了，想去旧哨所找送粮人。').ok);
  assert.equal(world.whiteAction('ivy-return',white.ivy).ok,false);
  cross(world,white.pass);
  walk(world,tile=>same(tile,{x:14,y:11}));fight(world);
  cross(world,white.village);
  const ivyBefore=world.catalog.locate(white.ivy).place;
  const talk=whiteDialogue(world.state,white.ivy,world.catalog);
  assert.ok(talk.lines.some(line=>line.includes(words)));
  assert.match(talk.replies.join(''),/等它收锤/);
  assert.doesNotMatch(talk.replies.join(''),/军钟|验印铃/);
  assert.equal(world.catalog.locate(white.ivyWaymark),undefined);
  act(world,'ivy-return',white.ivy);
  assert.ok(!same(world.catalog.locate(white.ivy).place,ivyBefore));
  assert.ok(world.catalog.locate(white.ivyWaymark));

  act(world,'bread-receipt',white.wagon);act(world,'bread-followup',white.postReceiver);
  cross(world,white.pass);
  act(world,'bread-inspect',white.postTag);
  world=await restored(world);
  act(world,'bread-post-gift',white.postTag);
  assert.equal(world.state.player.bag.herb,1);
  const hurt=world.state.player.hp;
  assert.ok(hurt<6 && world.use('herb').ok);
  assert.equal(world.state.player.hp,Math.min(hurt+3,6));
  world=await restored(world);
  assert.equal(world.whiteAction('bread-post-gift',white.postTag).ok,false);
  assert.equal(world.state.player.bag.herb,0);
  assert.ok(opening(world).ivyReturnEvent);
  assert.equal(opening(world).firstDestination.words,words);
});
