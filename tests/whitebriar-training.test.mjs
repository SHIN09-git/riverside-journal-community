import assert from 'node:assert/strict';
import test from 'node:test';
import {distance,same} from '../content/seed/regions.ts';
import {white,freshWarden} from '../src/contracts/whitebriar.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {deriveQuestMarkers,goals,resolveActiveGoal} from '../src/world/goals.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';
import {whiteBattle} from '../src/world/whitebriar.ts';
import {restoreWorld} from '../src/runtime/packages.ts';

const build='riverside-m3-training-test';
const boss=w=>w.state.whitebriar.boss;
const player=w=>w.state.player;
const rowan=w=>w.catalog.locate(white.rowan);
const abilityGoal='seed/white/ability';

function walk(w,destination) {
  const p=player(w),foes=whiteBattle(w.state).foes.filter(f=>f.hp);
  const route=w.catalog.route(p.region,p,destination,foes);
  assert.ok(route,'目标可步行抵达');
  for(const step of route) assert.ok(w.step(face(player(w),step)));
}

function proceedToVillageFight() {
  const w=new WorldStore(newAdventure(build));
  walk(w,p=>p.x===18 && p.y===12);
  walk(w,p=>distance(p,w.catalog.locate(white.mara).place)===1);
  assert.ok(w.whiteAction('sword',white.mara).ok);
  walk(w,p=>distance(p,rowan(w).place)===1);
  assert.equal(w.whiteAction('try-quick-step',white.rowan).ok,false);
  assert.equal(w.whiteAction('learn-brace',white.rowan).ok,false);
  for(const id of white.soldiers) {
    const foe=whiteBattle(w.state).foes.find(f=>f.id===id);
    walk(w,p=>distance(p,foe)===1);
    assert.ok(w.attack(id).ok);
  }
  assert.ok(deriveQuestMarkers(w.state,w.catalog).some(m=>m.goalId===abilityGoal && m.targetId===white.rowan && m.regionId===white.village));
  assert.equal(resolveActiveGoal(w.state,w.catalog).detail?.goal.id,'seed/white/chapter');
  walk(w,p=>same(p,{x:21,y:12}));
  return w;
}

function enterPass(w) {
  const exit=w.catalog.get(white.village).exits.find(p=>p.to===white.pass);
  walk(w,p=>same(p,exit));
  assert.equal(player(w).region,white.pass);
  assert.equal(boss(w).pose,'idle');
  walk(w,p=>same(p,{x:18,y:11}));
}

function tickTo(w,pose) {
  for(let i=0;i<16 && boss(w).pose!==pose;i++) w.enemyTurn();
  assert.equal(boss(w).pose,pose);
}

function finishFight(w) {
  const foe=whiteBattle(w.state).foes.find(f=>f.boss);
  for(let i=0;i<105 && !w.state.whitebriar.victory;i++) {
    const b=boss(w);
    if(b.targets.some(t=>same(t,player(w)))) walk(w,p=>!b.targets.some(t=>same(t,p)));
    if(b.pose==='stunned' && !b.struck) {
      walk(w,p=>distance(p,foe)===1);
      assert.ok(w.attack(white.warden).ok);
    }
    w.enemyTurn();
  }
  assert.ok(w.state.whitebriar.victory);
  assert.ok(w.catalog.walkable(white.pass,{x:23,y:12}));
}

function playCues(w) {
  const cues=[];
  w.subscribe((_state,_change,_events,presentation)=>cues.push(...(presentation ?? [])));
  return cues;
}

test('自留伤药后可在村口试两招，正式选择侧步并越过守门人震击',()=>{
  const w=proceedToVillageFight(),cues=playCues(w);
  assert.ok(w.whiteAction('keep',white.rowan).ok);
  assert.ok(w.whiteAction('try-brace',white.rowan).ok);
  assert.ok(w.useAbility('up').ok);
  w.enemyTurn();w.enemyTurn();
  const [lift,strike]=cues.filter(cue=>cue.sourceId===white.rowan);
  assert.equal(lift.phase,'telegraph');
  assert.deepEqual(lift.sourceTile,{x:21,y:11});
  assert.deepEqual(strike.outcomes,[{targetId:'player',targetTile:{x:21,y:12},result:'blocked',damage:0}]);
  assert.equal(player(w).hp,6);

  assert.ok(w.whiteAction('try-quick-step',white.rowan).ok);
  assert.ok(w.useAbility('left').ok);
  assert.ok(same(player(w),{x:19,y:12}));
  walk(w,p=>distance(p,rowan(w).place)===1);
  assert.ok(w.whiteAction('learn-quick-step',white.rowan).ok);
  assert.equal(w.whiteAction('learn-brace',white.rowan).ok,false);
  assert.equal(w.whiteAction('try-brace',white.rowan).ok,false);
  assert.ok(goals(w.state,w.catalog).find(g=>g.id===abilityGoal)?.done);
  assert.equal(w.state.whitebriar.medicine,'kept');

  enterPass(w);
  assert.equal(rowan(w).region.id,white.village);
  tickTo(w,'windup');
  assert.ok(w.step('down'));
  tickTo(w,'stunned');
  assert.ok(w.step('up'));
  assert.ok(w.attack(white.warden).ok);
  tickTo(w,'shock');
  const targets=boss(w).targets;
  assert.ok(targets.some(p=>same(p,{x:18,y:12})), '普通走一格仍在震击内');
  assert.ok(w.useAbility('down').ok);
  assert.ok(same(player(w),{x:18,y:13}));
  assert.equal(w.useAbility('down').ok,false,'侧步仍有原冷却');
  w.enemyTurn();w.enemyTurn();
  assert.equal(player(w).hp,6);
  assert.equal(cues.find(cue=>cue.attackKind==='landing_shock' && cue.phase==='resolve').outcomes[0].result,'evaded');
  finishFight(w);
  assert.match(whiteDialogue(w.state,white.rowan).lines.join(' '),/用侧步跨出了守门人的攻击范围/);
});

test('给药后洛安留在村口授课，进关上墙；格挡只减轻有方向的重锤',async()=>{
  let w=proceedToVillageFight();
  assert.ok(w.whiteAction('give',white.rowan).ok);
  assert.equal(w.state.whitebriar.rowanAwaitingDeparture,true);
  assert.equal(rowan(w).region.id,white.village);
  assert.match(whiteDialogue(w.state,white.rowan).lines.join(' '),/从梯子上墙/);
  const before=await restoreWorld(structuredClone(w.state),build,()=>assert.fail('纯本地开局没有内容包'));
  w=new WorldStore(before.state,before.catalog);
  assert.equal(rowan(w).region.id,white.village);
  assert.ok(w.whiteAction('learn-brace',white.rowan).ok);
  const cues=playCues(w);
  enterPass(w);
  assert.equal(w.state.whitebriar.rowanAwaitingDeparture,undefined);
  assert.equal(rowan(w).region.id,white.pass);
  assert.ok(same(rowan(w).place,{x:16,y:8}));
  assert.equal(w.catalog.get(white.village).places.some(p=>p.id===white.rowan),false);

  tickTo(w,'windup');
  assert.ok(boss(w).targets.some(t=>same(t,player(w))));
  assert.ok(w.useAbility('right').ok);
  w.enemyTurn();w.enemyTurn();
  assert.equal(player(w).hp,5);
  const hammer=cues.find(c=>c.attackKind==='warden_slam' && c.phase==='resolve');
  assert.equal(hammer.outcomes[0].result,'blocked');
  assert.equal(hammer.outcomes[0].damage,1);
  tickTo(w,'stunned');
  assert.ok(w.attack(white.warden).ok);
  tickTo(w,'shock');
  assert.ok(w.useAbility('right').ok);
  w.enemyTurn();w.enemyTurn();
  const shock=cues.find(c=>c.attackKind==='landing_shock' && c.phase==='resolve');
  assert.equal(shock.outcomes[0].result,'hit');
  assert.equal(shock.outcomes[0].damage,2);
  assert.equal(player(w).hp,3);
  assert.equal(w.whiteAction('use').ok,false);
  finishFight(w);
  assert.equal(boss(w).bell?.by,'rowan');
  assert.match(whiteDialogue(w.state,white.rowan).lines.join(' '),/格挡卸掉了重锤的一部分力道/);
});

test('只试招可以直接进关；无技能能获胜，旧档技能和胜利状态可继续使用',async()=>{
  const w=proceedToVillageFight();
  assert.ok(w.whiteAction('keep',white.rowan).ok);
  assert.ok(w.whiteAction('try-quick-step',white.rowan).ok);
  walk(w,p=>same(p,{x:27,y:12}));
  assert.equal(w.useAbility('left').ok,false);
  enterPass(w);
  assert.equal(w.state.abilities,undefined);
  assert.equal(w.useAbility('down').ok,false);
  tickTo(w,'windup');w.enemyTurn();w.enemyTurn();
  assert.equal(player(w).hp,4);
  assert.ok(w.whiteAction('use').ok);
  assert.equal(player(w).hp,6);
  finishFight(w);
  assert.equal(w.state.abilities,undefined);
  const after=whiteDialogue(w.state,white.rowan);
  assert.equal(boss(w).lessonApplied,undefined);
  assert.ok(after.replies.some(r=>r.includes('white:learn-quick-step')));
  assert.doesNotMatch(after.lines.join(' '),/用侧步跨出|格挡卸掉/);

  const old=structuredClone(w.state);
  old.buildId='riverside-m3-v096-training-test';
  old.abilities={version:1,learned:'ability/brace'};
  old.whitebriar.boss={...freshWarden(1),hp:0,pose:'kneel'};
  const loaded=await restoreWorld(old,build,()=>assert.fail('旧开局没有内容包'));
  const legacy=new WorldStore(loaded.state,loaded.catalog);
  assert.equal(legacy.state.whitebriar.victory,w.state.whitebriar.victory);
  assert.equal(legacy.state.abilities.learned,'ability/brace');
  assert.ok(legacy.useAbility('right').ok);
  assert.equal(legacy.state.abilities.brace,'right');
  assert.equal(legacy.state.abilities.cooldown,4);
});
