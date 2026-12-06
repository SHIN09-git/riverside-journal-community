import {upcomingIntentActor} from '../contracts/chapter.ts';
import {eventFor,observedFacts} from './candidates.mjs';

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
  if(selection?.kind!=='upcoming_plan_selected' || selection.origin!=='player' ||
    !sameUpcoming(plan,{...picked,selectedAtEventId:selection.eventId}) || picked.words!==plan.words || picked.source!==plan.source ||
    picked.anchorId!==plan.anchorId || picked.sourceRegion!==plan.sourceRegion || picked.profile!==plan.profile ||
    !selection.targetIds.includes(plan.anchorId) || !selection.causeEventIds.includes(chapter.intentEventId)) return;
  const facts=observedFacts(branch);
  if(facts.intents[upcomingIntentActor] !== (plan.bindingEventId ?? selection.eventId)) return;
  if(plan.status==='queued') return {plan,selection,snapshot};
  const binding=eventFor(branch,plan.bindingEventId), result=eventFor(branch,plan.parentResultEventId), details=binding?.payload;
  if(binding?.kind!=='upcoming_plan_binding' || binding.origin!=='system' || binding.branchId!==branch.target.branchId ||
    !sameUpcoming(plan,details) || details.anchorId!==plan.bindingAnchorId || details.sourceRegion!==plan.bindingSourceRegion ||
    details.words!==plan.words || details.profile!==plan.profile || !binding.targetIds.includes(details.anchorId) ||
    !binding.causeEventIds.includes(selection.eventId) || !binding.causeEventIds.includes(result?.eventId) ||
    result?.kind!=='chapter_transition' || !chapter.result || chapter.result.eventId!==result.eventId ||
    result.eventId!==details.parentResultEventId || result.payload.rootEventId!==chapter.rootEventId ||
    result.payload.state!==chapter.result.state || result.origin!==(chapter.result.state==='abandoned'?'player':'world')) return;
  return {plan,selection,snapshot,binding,result};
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
