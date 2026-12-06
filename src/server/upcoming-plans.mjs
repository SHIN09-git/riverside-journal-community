import {upcomingIntentActor} from '../contracts/chapter.ts';
import {eventFor,observedFacts} from './candidates.mjs';

const sameTarget=(a,b)=>a?.worldId===b.worldId && a.branchId===b.branchId;

export function sameUpcoming(a,b) {
  return a && b && a.planId===b.planId && a.revision===b.revision && a.selectedAtEventId===b.selectedAtEventId &&
    a.parentChapterRoot===b.parentChapterRoot && a.parentIntentEventId===b.parentIntentEventId;
}

export function selectedUpcoming(branch) {
  const snapshot=branch?.latest;
  if(!snapshot || branch.conflict || branch.latestPlanDecisionSeq>snapshot.snapshotEventSeq) return;
  const {upcomingPlan:plan,world:{chapter}}=snapshot.worldSummary;
  if(!plan || !['queued','binding'].includes(plan.status) || plan.branchId!==branch.target.branchId ||
    chapter?.rootEventId!==plan.parentChapterRoot || chapter.intentEventId!==plan.parentIntentEventId) return;
  const selection=eventFor(branch,plan.selectedAtEventId), picked=selection?.payload;
  if(selection?.kind!=='upcoming_plan_selected' || selection.origin!=='player' || selection.worldId!==branch.target.worldId ||
    !sameUpcoming(plan,{...picked,selectedAtEventId:selection.eventId}) || picked.words!==plan.words || picked.source!==plan.source ||
    picked.anchorId!==plan.anchorId || picked.sourceRegion!==plan.sourceRegion || picked.profile!==plan.profile ||
    !selection.targetIds.includes(plan.anchorId) || !selection.causeEventIds.includes(chapter.intentEventId)) return;
  const facts=observedFacts(branch);
  if(facts.intents[upcomingIntentActor] !== (plan.bindingEventId ?? selection.eventId)) return;
  if(plan.status==='queued') return {plan,selection,snapshot};
  const binding=eventFor(branch,plan.bindingEventId), result=eventFor(branch,plan.parentResultEventId), details=binding?.payload;
  if(binding?.kind!=='upcoming_plan_binding' || binding.origin!=='system' || !sameTarget(binding,branch.target) ||
    !sameUpcoming(plan,details) || details.anchorId!==plan.bindingAnchorId || details.sourceRegion!==plan.bindingSourceRegion ||
    details.words!==plan.words || details.profile!==plan.profile || !binding.targetIds.includes(details.anchorId) ||
    !binding.causeEventIds.includes(selection.eventId) || !binding.causeEventIds.includes(result?.eventId) ||
    result?.kind!=='chapter_transition' || !chapter.result || chapter.result.eventId!==result.eventId ||
    result.worldId!==branch.target.worldId || binding.eventSeq<=selection.eventSeq || binding.eventSeq<=result.eventSeq ||
    result.eventId!==details.parentResultEventId || result.payload.rootEventId!==chapter.rootEventId ||
    result.payload.state!==chapter.result.state || result.origin!==(chapter.result.state==='abandoned'?'player':'world')) return;
  return {plan,selection,snapshot,binding,result};
}

export const readsUpcomingSelection=(read,selectionId)=>
  read.kind==='intent' && read.actorId===upcomingIntentActor && read.eventId===selectionId;

export function rebindUpcomingIntentRead(request,branch,basis) {
  const context=selectedUpcoming(branch), proof=request.upcomingBinding;
  const selectionId=context?.selection.eventId;
  if(!context?.binding || !sameTarget(request.target,branch.target) || !sameTarget(request.planningFacts?.target,branch.target) ||
    request.snapshotStateRevision!==context.snapshot.snapshotStateRevision || request.basedOnEventSeq!==context.snapshot.snapshotEventSeq ||
    !sameUpcoming(request.upcoming,context.plan) || !sameUpcoming(proof,context.plan) ||
    proof.bindingEventId!==context.binding.eventId || proof.parentResultEventId!==context.result.eventId ||
    request.journey?.rootEventId!==proof.bindingEventId || request.journey.intentEventId!==proof.bindingEventId ||
    request.planningFacts.intents[upcomingIntentActor]!==proof.bindingEventId ||
    !basis?.reads?.some(read=>readsUpcomingSelection(read,selectionId))) return;
  const mapping={actorId:upcomingIntentActor,selectedAtEventId:selectionId,bindingEventId:proof.bindingEventId,
    parentResultEventId:proof.parentResultEventId};
  // The selected event still explains this work. Only the predicate for the current intent slot follows the verified binding.
  return {mapping,basis:{...basis,reads:basis.reads.map(read=>readsUpcomingSelection(read,selectionId)?
    {...read,eventId:proof.bindingEventId}:read)}};
}

export function upcomingChapterIntent(branch,chapter,event) {
  if(event?.kind!=='upcoming_plan_binding' || event.origin!=='system' || event.eventId!==chapter.rootEventId ||
    event.eventId!==chapter.intentEventId || event.payload.anchorId!==chapter.anchorId ||
    event.payload.sourceRegion!==chapter.sourceRegion || event.payload.words!==chapter.goal) return false;
  const selection=eventFor(branch,event.payload.selectedAtEventId), result=eventFor(branch,event.payload.parentResultEventId);
  return selection?.kind==='upcoming_plan_selected' && selection.origin==='player' &&
    selection.payload.words===chapter.goal && result?.kind==='chapter_transition' &&
    result.payload.rootEventId===event.payload.parentChapterRoot && result.payload.state!=='goal_declined' &&
    event.causeEventIds.includes(selection.eventId) && event.causeEventIds.includes(result.eventId);
}
