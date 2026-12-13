import {z} from 'zod';

const id=z.string().min(1).max(160);
export const chapterGoal=z.string().trim().min(2).max(100);
export const nextChapterGoal=z.strictObject({words:chapterGoal,anchorId:id});
export const chapterEnd=z.strictObject({nodeId:id,choiceIndex:z.number().int().min(0).max(3),
  state:z.enum(['completed','failed']).optional(),
  nextGoals:z.array(nextChapterGoal).max(2).optional()});
export const journeyKind=z.enum(['opening','chapter']);
export const journeyMap=z.strictObject({rootEventId:id,intentEventId:id,depth:z.number().int().positive()});
export const journeyChapter=z.strictObject({
  rootEventId:id,intentEventId:id,goal:chapterGoal,kind:journeyKind,anchorId:id,sourceRegion:id,
  profile:z.enum(['standard','large']).optional(),
  orderedBy:id.optional(),goalHistory:z.array(chapterGoal).optional(),
  result:z.strictObject({state:z.enum(['completed','failed','abandoned']),eventId:id,text:z.string().min(1).max(500),
    nextGoals:z.array(nextChapterGoal).max(2).optional()}).optional(),
  refusedGoals:z.array(z.number().int().min(0).max(1)).max(2).optional()
});
export const chapterContext=journeyChapter.omit({goalHistory:true}).extend({paused:z.boolean(),
  regions:z.array(journeyMap.extend({id,remainingStepsReady:z.boolean().optional()})).max(24)});
export type JourneyChapter=z.infer<typeof journeyChapter>;
export type JourneyMap=z.infer<typeof journeyMap>;
export const chapterIntentActor='journey/goal';
export const upcomingIntentActor='journey/upcoming';
// A seen invitation is not an order. Its identity is the actual choice that revealed it.
export const offerState=z.enum(['seen','later','refused','accepted','expired']);
export const invitationLink=z.strictObject({
  triggerEventId:id,contentHash:z.string().regex(/^[a-f0-9]{64}$/),regionId:id,
  issuerId:id,anchorId:id,parentIntentEventId:id
});
export const invitationRecord=invitationLink.extend({
  version:z.literal(1),seenEventId:id,state:offerState,answerEventId:id.optional()
});
export type InvitationRecord=z.infer<typeof invitationRecord>;
export type InvitationLink=z.infer<typeof invitationLink>;
export const tripKey=z.enum(['echo','troupe']);
export type TripKey=z.infer<typeof tripKey>;
export const tripConsent=z.strictObject({
  version:z.literal(1),key:tripKey,limit:z.literal(2),goal:chapterGoal,through:chapterGoal,
  triggerEventId:id,seenEventId:id,by:z.literal('player'),revision:z.number().int().positive()
});
export type TripConsent=z.infer<typeof tripConsent>;
export const shortTrip=z.strictObject({
  consent:tripConsent,acceptedAt:id,branchId:z.uuid(),state:z.enum(['active','withdrawn','arrived','expired']),
  visits:z.array(z.strictObject({eventId:id,chapterId:id,regionId:id,contentHash:z.string().regex(/^[a-f0-9]{64}$/)})).max(2),
  endedBy:id.optional()
});
export type ShortTrip=z.infer<typeof shortTrip>;
export const derivedOrder=z.strictObject({
  consentId:id,consentRevision:z.number().int().positive(),arrivalId:id,leg:z.literal(2)
});
export const upcomingPlanSource=z.enum(['explicit-player','accepted-early-lead']);
export const orderSource=z.union([upcomingPlanSource,z.literal('derived-trip')]);
export const upcomingPlanIdentity=z.strictObject({
  planId:z.uuid(),parentChapterRoot:id,parentIntentEventId:id,revision:z.number().int().positive()
});
export const upcomingPlanBinding=upcomingPlanIdentity.extend({selectedAtEventId:id,bindingEventId:id,parentResultEventId:id});
export const upcomingPlan=upcomingPlanIdentity.extend({
  branchId:z.uuid(),selectedAtEventId:id,words:chapterGoal,source:orderSource,anchorId:id,sourceRegion:id,
  derived:derivedOrder.optional(),
  profile:z.enum(['standard','large']),status:z.enum(['queued','binding','promoted','cancelled']),
  bindingEventId:id.optional(),parentResultEventId:id.optional(),bindingAnchorId:id.optional(),bindingSourceRegion:id.optional(),
  departureEventId:id.optional()
}).refine(p=>(p.source==='derived-trip')===!!p.derived)
  .refine(p=>p.status==='binding' || p.status==='promoted' ?
  !!(p.bindingEventId && p.parentResultEventId && p.bindingAnchorId && p.bindingSourceRegion) : true);
export type UpcomingPlan=z.infer<typeof upcomingPlan>;
export type UpcomingPlanStatus=UpcomingPlan['status']|'preparing'|'prepared'|'stale'|'failed'|'budget_exhausted'|'stop_unknown';

export function upcomingIdentity({planId,parentChapterRoot,parentIntentEventId,revision}:z.infer<typeof upcomingPlanIdentity>) {
  return {planId,parentChapterRoot,parentIntentEventId,revision};
}
