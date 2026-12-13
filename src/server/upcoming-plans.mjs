import {isDeepStrictEqual} from 'node:util';
import {coastGoals,shortTrips} from '../contracts/coast.ts';
import {upcomingIntentActor} from '../contracts/chapter.ts';
import {eventFor,observedFacts} from './candidates.mjs';

const sameTarget=(a,b)=>a?.worldId===b.worldId && a.branchId===b.branchId;

export function sameUpcoming(a,b) {
  return a && b && a.planId===b.planId && a.revision===b.revision && a.selectedAtEventId===b.selectedAtEventId &&
    a.parentChapterRoot===b.parentChapterRoot && a.parentIntentEventId===b.parentIntentEventId;
}

// A follow-up is authorized by one exact player response and the actual
// first arrival, not a keyword, an activated map or an author's assertion.
export function verifiedConsent(branch,event) {
  const consent=event?.payload?.consent,term=shortTrips[consent?.key];
  if(!term||consent.version!==1||consent.limit!==2||consent.by!=='player'||consent.goal!==term.goal||
    consent.through!==term.through||consent.revision!==event.eventSeq||event.origin!=='player'||
    !['upcoming_plan_selected','intent_expressed'].includes(event.kind)||event.worldId!==branch.target.worldId||
    event.payload.words!==coastGoals[term.first]||event.payload.triggerEventId!==consent.triggerEventId||
    !event.causeEventIds.includes(consent.seenEventId))return;
  const seen=eventFor(branch,consent.seenEventId),choice=eventFor(branch,consent.triggerEventId);
  if(!choice||seen?.kind!=='invitation_changed'||seen.origin!=='world'||seen.payload.state!=='seen'||
    seen.payload.triggerEventId!==choice?.eventId||seen.eventSeq>=event.eventSeq||!seen.causeEventIds.includes(choice.eventId)||
    choice.kind!=='choice_committed'||choice.origin!=='player'||choice.eventSeq>=seen.eventSeq||
    choice.payload.nodeId!==term.after || choice.payload.opportunityId!==seen.payload.regionId ||
    !choice.targetIds.includes(seen.payload.issuerId)||!seen.payload.issuerId.endsWith('/'+term.issuer)||
    observedFacts(branch).packages[seen.payload.regionId]!==seen.payload.contentHash||
    !event.targetIds.includes(seen.payload.anchorId))return;
  const start=eventFor(branch,seen.payload.parentIntentEventId);
  if(!start || start.payload.words!==coastGoals[term.start]||start.eventSeq>=choice.eventSeq)return;
  return term;
}

function authorizedSelection(branch,selection,active) {
  if(!selection||selection.worldId!==branch.target.worldId)return false;
  if(selection.kind==='upcoming_plan_selected')return selection.origin==='player' &&
    (!selection.payload.consent || !!verifiedConsent(branch,selection));
  if(selection.kind!=='upcoming_plan_derived'||selection.origin!=='system')return false;
  const {derived:d,parentChapterRoot:root,parentIntentEventId:intent,sourceRegion,anchorId,words}=selection.payload;
  if(!d||d.leg!==2||root!==intent)return false;
  const approval=eventFor(branch,d.consentId),term=verifiedConsent(branch,approval);
  if(!term||d.consentRevision!==approval.eventSeq||words!==coastGoals[term.last]||
    ![d.consentId,intent,d.arrivalId].every(id=>selection.causeEventIds.includes(id)))return false;
  const intro=eventFor(branch,intent),entry=eventFor(branch,d.arrivalId);
  if(intro?.payload.words!==coastGoals[term.first]||!(intent===approval.eventId ||
      intro.kind==='upcoming_plan_binding'&&intro.origin==='system'&&intro.payload.selectedAtEventId===approval.eventId &&
      intro.causeEventIds.includes(approval.eventId))||
      entry?.kind!=='region_entered'||entry.origin!=='player'||entry.payload.to!==sourceRegion||
      entry.eventSeq<=intro.eventSeq||entry.eventSeq>=selection.eventSeq||!anchorId.endsWith('/dock')||
      !selection.targetIds.includes(anchorId))return false;
  const summary=branch.latest.worldSummary;
  if(active){
    const trip=summary.shortTrip,first=trip?.visits[0];
    if(process.env.RIVERSIDE_TRIPS==='off'||trip?.state!=='active'||trip.endedBy||trip.branchId!==branch.target.branchId||
       trip.acceptedAt!==approval.eventId||!isDeepStrictEqual(trip.consent,approval.payload.consent)||trip.visits.length!==1||
       first.eventId!==entry.eventId||first.regionId!==sourceRegion||first.chapterId!==root||
       !summary.world.chapter.regions.some(r=>r.id===sourceRegion && r.rootEventId===root)||
       observedFacts(branch).packages[sourceRegion]!==first.contentHash||observedFacts(branch).locations[anchorId]!==sourceRegion||
       summary.world.chapter.result && summary.world.chapter.result.state!=='completed')return false;
  }
  return true;
}

export function selectedUpcoming(branch) {
  const snapshot=branch?.latest;
  if(!snapshot || branch.conflict || branch.latestPlanDecisionSeq>snapshot.snapshotEventSeq) return;
  const {upcomingPlan:plan,world:{chapter}}=snapshot.worldSummary;
  if(!plan || !['queued','binding'].includes(plan.status) || plan.branchId!==branch.target.branchId ||
    chapter?.rootEventId!==plan.parentChapterRoot || chapter.intentEventId!==plan.parentIntentEventId) return;
  const selection=eventFor(branch,plan.selectedAtEventId), picked=selection?.payload;
  if(!authorizedSelection(branch,selection,true) || !isDeepStrictEqual(plan.derived,picked.derived) ||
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
  return authorizedSelection(branch,selection,false) &&
    selection.payload.words===chapter.goal && result?.kind==='chapter_transition' &&
    result.payload.rootEventId===event.payload.parentChapterRoot && result.payload.state!=='goal_declined' &&
    event.causeEventIds.includes(selection.eventId) && event.causeEventIds.includes(result.eventId);
}
