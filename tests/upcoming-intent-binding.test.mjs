import test from 'node:test';
import assert from 'node:assert/strict';
import {upcomingIdentity,upcomingIntentActor} from '../src/contracts/chapter.ts';
import {changedPremise} from '../src/contracts/candidate.ts';
import {rebindUpcomingIntentRead,selectedUpcoming} from '../src/server/upcoming-plans.mjs';

const target={worldId:'88601fbc-c31f-4fe1-91a0-6b3ed532033f',branchId:'db27bdb3-6c4f-4f04-bf94-f7a5c8a68d6a'};
const planId='f7dd6419-9d81-4838-9f36-28bb28608174';
const original=(seq)=>target.branchId+':'+seq;
const scene='river/station/scene', anchor='river/station/ledger', keeper='river/station/keeper';

function fixture({branchId=target.branchId,revision=1,selectionSeq=33,bindingSeq=53}={}) {
  const branchTarget={...target,branchId};
  const bindingEventId=branchId+':'+bindingSeq;
  const plan={planId,revision,branchId,parentChapterRoot:original(2),parentIntentEventId:original(2),selectedAtEventId:original(selectionSeq),
    words:'去旅店听一首回旋曲',source:'explicit-player',anchorId:anchor,sourceRegion:scene,profile:'standard',status:'binding',
    bindingAnchorId:anchor,bindingSourceRegion:scene,bindingEventId,parentResultEventId:original(52)};
  const ctx={...upcomingIdentity(plan),selectedAtEventId:plan.selectedAtEventId,parentResultEventId:plan.parentResultEventId};
  const selection={...target,eventId:plan.selectedAtEventId,eventSeq:selectionSeq,kind:'upcoming_plan_selected',origin:'player',
    targetIds:[anchor],causeEventIds:[plan.parentIntentEventId],payload:{...upcomingIdentity(plan),words:plan.words,source:plan.source,
      anchorId:anchor,sourceRegion:scene,profile:plan.profile}};
  const result={...target,eventId:plan.parentResultEventId,eventSeq:52,kind:'chapter_transition',origin:'world',
    payload:{rootEventId:plan.parentChapterRoot,state:'completed'}};
  const binding={...branchTarget,eventId:bindingEventId,eventSeq:bindingSeq,kind:'upcoming_plan_binding',origin:'system',targetIds:[anchor],
    causeEventIds:[selection.eventId,result.eventId],payload:{...ctx,anchorId:anchor,sourceRegion:scene,profile:plan.profile,words:plan.words}};
  const facts={target:branchTarget,intents:{[upcomingIntentActor]:bindingEventId},locations:{[anchor]:scene,[keeper]:scene}};
  const snapshot={snapshotStateRevision:291,snapshotEventSeq:bindingSeq+1,worldSummary:{upcomingPlan:plan,
    candidateFacts:facts,world:{chapter:{rootEventId:plan.parentChapterRoot,intentEventId:plan.parentIntentEventId,
      result:{eventId:result.eventId,state:'completed'}}}}};
  const archived=new Map([selection,result].map(e=>[e.eventId,e]));
  const branch={target:branchTarget,latest:snapshot,events:new Map([binding,...(branchId===target.branchId?[selection,result]:[])].map(e=>[e.eventId,e])),
    inheritedEvent:id=>branchId!==target.branchId?archived.get(id):undefined};
  const request={target:branchTarget,upcoming:ctx,upcomingBinding:{...ctx,bindingEventId},
    snapshotStateRevision:snapshot.snapshotStateRevision,basedOnEventSeq:snapshot.snapshotEventSeq,planningFacts:facts,
    journey:{rootEventId:bindingEventId,intentEventId:bindingEventId}};
  const basis={causes:[selection.eventId],reads:[{kind:'intent',actorId:upcomingIntentActor,eventId:selection.eventId},
    {kind:'entity-at',entityId:keeper,regionId:scene}]};
  return {branch,request,basis,binding};
}

test('同一预约绑定只转换该意图读取，保留原始依据及其他前提',()=>{
  const {request,branch,basis}=fixture(), authored=structuredClone(basis);
  assert.match(changedPremise(basis.reads,request.planningFacts),/玩家已经改了打算/);
  const result=rebindUpcomingIntentRead(request,branch,basis);
  assert.deepEqual(basis,authored);
  assert.deepEqual(result.basis.causes,authored.causes);
  assert.deepEqual(result.basis.reads,[{...authored.reads[0],eventId:original(53)},authored.reads[1]]);
  assert.equal(changedPremise(result.basis.reads,request.planningFacts),undefined);
  assert.match(changedPremise(result.basis.reads,{...request.planningFacts,locations:{}}),/不在原处/);
  assert.equal(rebindUpcomingIntentRead(request,branch,result.basis),undefined);
});

test('绑定身份、上一章因果和事实快照至少有一项不符时拒绝转换',()=>{
  for(const falsify of [
    ({request})=>{request.target={...target,worldId:planId};},
    ({request})=>{request.upcomingBinding={...request.upcomingBinding,parentChapterRoot:original(4)};},
    ({request})=>{request.snapshotStateRevision--;},
    ({binding})=>{binding.causeEventIds=[original(52)];},
    ({binding})=>{binding.causeEventIds=[original(33)];},
    ({branch})=>{branch.latestPlanDecisionSeq=55;},
    ({basis})=>{basis.reads[0].actorId='journey/goal';},
    ({basis})=>{basis.reads[0].eventId=original(21);}
  ]) {
    const input=fixture();
    falsify(input);
    assert.equal(rebindUpcomingIntentRead(input.request,input.branch,input.basis),undefined);
  }
});

test('再次选定同样字句时，旧版本以及旧分支的私有请求都不能复用',()=>{
  const old=fixture(), changed=fixture({revision:2,selectionSeq:57,bindingSeq:59});
  assert.equal(selectedUpcoming(changed.branch)?.plan.revision,2);
  const outdated={...changed.request,upcoming:old.request.upcoming};
  assert.equal(rebindUpcomingIntentRead(outdated,changed.branch,old.basis),undefined);
  const fork=fixture({branchId:planId});
  assert.ok(selectedUpcoming(fork.branch)?.binding);
  assert.equal(rebindUpcomingIntentRead({...fork.request,target},fork.branch,old.basis),undefined);
  assert.ok(rebindUpcomingIntentRead(fork.request,fork.branch,fork.basis));
});
