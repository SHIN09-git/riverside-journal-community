import assert from 'node:assert/strict';
import test from 'node:test';
import {white} from '../src/contracts/whitebriar.ts';
import {openingRoutes} from '../src/world/opening-interview.ts';
import {trialTrips} from '../src/contracts/field-trial.ts';
import {deriveQuestMarkers,resolveActiveGoal} from '../src/world/goals.ts';
import {newAdventure,validateSave,WorldStore} from '../src/world/store.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';

const build='riverside-opening-interview';
const moveNear=(w,at)=>{
  const {place,region}=w.catalog.locate(at);
  Object.assign(w.state.player,{region:region.id,x:place.x,y:place.y+1});
};
const resume=(w,onCommit)=>new WorldStore(validateSave(structuredClone(w.state),build),undefined,onCommit);

test('每个简写玩法的路引在伊芙的回答中只出现一次，注册顺序不影响对应关系',()=>{
  const answers=Object.values(openingRoutes).flatMap(route=>route.answers.map(answer=>answer.words));
  for(const [key,words] of Object.entries(trialTrips))
    assert.equal(answers.filter(line=>line===words).length,1,key);
});

test('出生的任务卡和标记都指向伊芙，招呼只会响一次',()=>{
  const w=new WorldStore(newAdventure(build));
  const goal=resolveActiveGoal(w.state,w.catalog);
  assert.equal(goal.title,'先定一个去处');
  assert.equal(goal.detail.nextAction.targetId,white.ivy);
  assert.deepEqual(deriveQuestMarkers(w.state,w.catalog).map(mark=>mark.targetId),[white.ivy]);
  assert.equal(w.greetOpeningTraveler(),true);
  assert.equal(resume(w).greetOpeningTraveler(),false);
  assert.equal(w.state.eventSeq,1);
});

test('每项常见回答只先改草稿，可以改选，确认后才记录第一站',()=>{
  for(const [interest,route] of Object.entries(openingRoutes)) for(const [index,expected] of route.answers.entries()) {
    const w=new WorldStore(newAdventure(build));
    moveNear(w,white.ivy);
    assert.equal(w.answerOpening(white.ivy,'confirm').ok,false);
    assert.equal(w.answerOpening(white.ivy,'interest:'+interest).ok,true);
    assert.equal(whiteDialogue(w.state,white.ivy).lines[0],route.question);
    assert.equal(w.answerOpening(white.ivy,'detail:'+((index+1)%route.answers.length)).ok,true);
    assert.equal(w.answerOpening(white.ivy,'revise').ok,true);
    assert.equal(w.answerOpening(white.ivy,'detail:'+index).ok,true);
    assert.equal(w.state.eventSeq,1);
    assert.equal(w.state.chapters,undefined);
    assert.equal(w.state.whitebriar.destination,undefined);
    assert.equal(w.answerOpening(white.ivy,'confirm').ok,true);
    assert.equal(w.state.whitebriar.destination.words,expected.words);
    assert.equal(w.state.chapters[0].goal,expected.words);
    assert.equal(w.state.whitebriar.alarm,false);
    assert.equal(w.state.readingRecords['lesson:wish'].finished,true);
  }
});

test('自由草稿及确认目标随存档续谈，只补上玩家还没填写的一部分',()=>{
  let w=new WorldStore(newAdventure(build));
  moveNear(w,white.ivy);
  assert.equal(w.answerOpening(white.ivy,'interest:own').ok,true);
  assert.equal(w.answerOpening(white.ivy,'answer','甲').ok,false);
  assert.equal(w.answerOpening(white.ivy,'answer','甲'.repeat(101)).ok,false);
  assert.equal(w.answerOpening(white.ivy,'answer:place','去雪松岭').ok,true);
  w.saveOpeningWords(white.ivy,'听看林人的夜故事');
  w=resume(w);
  assert.match(whiteDialogue(w.state,white.ivy).lines[0],/你刚才说「去雪松岭」。到了想做什么/);
  assert.equal(w.state.whitebriar.interview.draft.text,'听看林人的夜故事');
  assert.equal(w.answerOpening(white.ivy,'answer','听看林人的夜故事').ok,true);
  w=resume(w);
  assert.match(whiteDialogue(w.state,white.ivy).lines[0],/去雪松岭，听看林人的夜故事/);
  assert.equal(w.answerOpening(white.ivy,'revise').ok,true);
  assert.equal(w.state.whitebriar.interview.draft.text,'听看林人的夜故事');
  assert.equal(w.answerOpening(white.ivy,'answer','找看林人借一盏灯').ok,true);
  assert.equal(w.answerOpening(white.ivy,'confirm').ok,true);
  assert.equal(w.state.whitebriar.destination.words,'去雪松岭，找看林人借一盏灯');
});

test('保存后同时确认只生一个意图，退出与村东共用一次警报，旧档仍能领剑',async()=>{
  const events=[];
  let w=new WorldStore(newAdventure(build),undefined,(_before,_after,batch)=>{events.push(...batch);});
  moveNear(w,white.ivy);
  const play=(command,words)=>w.perform(draft=>draft.answerOpening(white.ivy,command,words));
  await play('interest:own');
  await play('answer','去河湾跟着渔人学看水位。');
  const results=await Promise.all([play('confirm'),play('confirm')]);
  assert.deepEqual(results.map(r=>r.ok),[true,false]);
  const destination=w.state.whitebriar.destination;
  assert.equal(events.filter(e=>e.kind==='intent_expressed').length,1);
  assert.equal(events[0].eventId,destination.eventId);
  w=resume(w,(_before,_after,batch)=>{events.push(...batch);});
  assert.equal(w.state.whitebriar.alarm,false);
  assert.match(whiteDialogue(w.state,white.ivy).lines[0],/路引交给我/);
  assert.equal((await w.perform(draft=>draft.finishOpeningConversation(white.ivy))).ok,true);
  assert.equal((await w.perform(draft=>draft.finishOpeningConversation(white.ivy))).ok,true);
  Object.assign(w.state.player,{x:17,y:12});
  await w.perform(draft=>draft.step('right'));
  assert.equal(events.filter(e=>e.payload.action==='alarm').length,1);
  assert.deepEqual(w.state.whitebriar.soldiers.map(s=>s.hp),[2,2]);
  delete w.state.whitebriar.interview;
  w=resume(w);
  moveNear(w,white.mara);
  assert.deepEqual(w.state.whitebriar.destination,destination);
  assert.equal(w.whiteAction('sword',white.mara).ok,true);
  assert.equal(w.whiteAction('sword',white.mara).ok,false);
  assert.equal(w.state.readingRecords['lesson:alarm'].finished,true);
});

test('暂缓和走到村东都能启动警报，下一次安全交谈补选第一站',()=>{
  for(const way of ['defer','east']) {
    const w=new WorldStore(newAdventure(build));
    if(way==='defer') {
      moveNear(w,white.ivy);
      assert.equal(w.answerOpening(white.ivy,'defer').ok,true);
      assert.equal(w.state.whitebriar.deferred,true);
      assert.equal(w.state.whitebriar.alarm,false);
      assert.equal(w.finishOpeningConversation(white.ivy).ok,true);
    } else {
      Object.assign(w.state.player,{x:17,y:12});
      assert.equal(w.step('right'),true);
    }
    assert.equal(w.state.whitebriar.alarm,true);
    assert.equal(w.state.intentEvents,undefined);
    assert.equal(w.state.chapters,undefined);
    moveNear(w,white.ivy);
    assert.match(whiteDialogue(w.state,white.ivy).lines[0],/找玛菈/);
    assert.equal(w.answerOpening(white.ivy,'interest:adventure').ok,false);
    moveNear(w,white.mara);
    assert.equal(w.whiteAction('sword',white.mara).ok,true);
    for(const soldier of w.state.whitebriar.soldiers) soldier.hp=0;
    moveNear(w,white.ivy);
    assert.equal(w.answerOpening(white.ivy,'interest:investigation').ok,true);
    assert.equal(w.answerOpening(white.ivy,'detail:1').ok,true);
    assert.equal(w.answerOpening(white.ivy,'confirm').ok,true);
    assert.equal(w.state.whitebriar.destination.words,openingRoutes.investigation.answers[1].words);
  }
});

test('从旧存档结束教学时保留原来的记录和正文',()=>{
  let w=new WorldStore(newAdventure(build));
  moveNear(w,white.ivy);
  w.readOpeningLesson('wish',0);
  const old=w.state.readingRecords['lesson:wish'];
  old.body=['以前记下的第一页。','以前记下的第二页。'];
  old.contentVersion='riverside-m3-example';
  w=resume(w);
  assert.equal(w.answerOpening(white.ivy,'defer').ok,true);
  assert.deepEqual(w.state.readingRecords['lesson:wish'],{...old,page:1,finished:true});
});
