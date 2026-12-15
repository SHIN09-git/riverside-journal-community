import { z } from 'zod';
import {shortTrip,derivedOrder,invitationLink,offerState,tripConsent,chapterGoal,upcomingPlan,upcomingPlanBinding,upcomingPlanIdentity,upcomingPlanSource} from './chapter';
import { targetSchema } from './content';
import { worldContext } from './episode';
import { storyLeadSchema, supplyStatus } from './story';
import { candidateFacts, experienceRecord, contentDigest, gameplaySignature, type ExperienceRecord } from './candidate';
import { allocation, cargoKind, cargoPortion, preparedFood } from './water-day';
import {practice} from './continuity';
import {postcard} from './postcard';
import {fixtureReceipt} from './site-fixtures';

const id = z.string().min(1).max(200);
const count = z.number().int().nonnegative();
const good = z.enum(['grain', 'herb']);
export const playReading=z.strictObject({pageId:z.uuid(),sequence:count.positive(),startedAt:count.positive(),sampledAt:count.positive(),
  fieldMs:count,dialogueMs:count,menuMs:count,tutorialMs:count.optional(),readbackMs:count.optional(),waitMs:count.optional(),closed:z.boolean()});
export type PlayReading=z.infer<typeof playReading>;
export const journalKind = z.enum(['travel', 'quest', 'gather', 'trade', 'battle', 'rest', 'find', 'change']);
const common = targetSchema.extend({
  schemaVersion: z.literal(2), eventId: id, eventSeq: count.positive(), gameTick: count, recordedAt:count.optional(),
  actorId: id, targetIds: z.array(id), origin: z.enum(['player', 'world', 'system']),
  causeEventIds: z.array(id), factsChanged: z.array(z.string().min(1).max(512)), category: journalKind, text: z.string().min(1).max(500)
});
function event<K extends string, S extends z.ZodRawShape>(kind: K, shape: S) {
  return common.extend({ kind: z.literal(kind), payload: z.strictObject(shape) });
}
export const playerEvent = z.discriminatedUnion('kind', [
  event('intent_expressed', { words:z.string().min(2).max(140),retryOf:z.uuid().optional(),
    inputSource:z.enum(['suggested','free']).optional(),
    triggerEventId:id.optional(),consent:tripConsent.optional(),
    chapter:z.strictObject({rootEventId:id,anchorId:id,sourceRegion:id,kind:z.enum(['opening','chapter']),profile:z.enum(['standard','large']).optional()}).optional() }),
  event('chapter_transition',{rootEventId:id,state:z.enum(['completed','failed','abandoned','goal_declined']),goalIndex:count.max(1).optional()}),
  event('invitation_changed',{...invitationLink.shape,state:offerState}),
  event('upcoming_plan_selected',{triggerEventId:id.optional(),consent:tripConsent.optional(),...upcomingPlanIdentity.shape,words:chapterGoal,source:upcomingPlanSource,
    anchorId:id,sourceRegion:id,profile:z.enum(['standard','large'])}),
  event('upcoming_plan_derived',{...upcomingPlanIdentity.shape,words:chapterGoal,source:z.literal('derived-trip'),
    anchorId:id,sourceRegion:id,profile:z.enum(['standard','large']),derived:derivedOrder}),
  event('trip_ended',{consentId:id,revision:count.positive(),reason:z.enum(['withdrawn','expired','arrived'])}),
  event('upcoming_plan_cancelled',{...upcomingPlanIdentity.shape,selectedAtEventId:id}),
  event('upcoming_plan_binding',{...upcomingPlanBinding.omit({bindingEventId:true}).shape,anchorId:id,sourceRegion:id,
    words:chapterGoal,profile:z.enum(['standard','large'])}),
  event('upcoming_plan_departure_requested',upcomingPlanBinding.shape),
  event('night_letter',{hash:contentDigest,key:z.enum(['ask','later','decline','deliver','light','pack'])}),
  event('caravan_joined',{destination:id}),
  event('quest_transition', { questId: id, stage: z.enum(['accepted','found','completed','declined','failed']), outcome: id.optional() }),
  event('choice_committed', { opportunityId: id, nodeId: id, option: count, step:count.optional(), terminal:z.boolean().optional(),
    field:z.strictObject({kind:id,result:id,hash:contentDigest}).optional(),fixtureReceipt:fixtureReceipt.optional(),practice:practice.optional() }),
  event('postcard_printed',{region:id,contentHash:contentDigest,postcard,practice}),
  event('opportunity_seen', { contentHash:contentDigest, opportunityId:id, nodeId:id }),
  event('opportunity_declined', { contentHash:contentDigest, opportunityId:id, nodeId:id }),
  event('news_inquired', { subjectEventId:id, availableHash:contentDigest.optional(),localRegion:id.optional() }),
  event('news_heard', { inquiryId:id, contentHash:contentDigest, witnessEventId:id.optional() }),
  event('news_wait_started', { inquiryId:id, beganAt:count.positive() }),
  event('news_wait_ended', { waitId:id, durationMs:count, endedAt:count.positive(),
    reason:z.enum(['left','hidden','answer','unavailable','pagehide']) }),
  event('resources_gathered', { item: good, amount: count.positive() }),
  event('goods_traded', { side: z.enum(['buy','sell']), item: good, amount: count.positive(), gold: count, cargo:z.array(cargoPortion).max(3).optional() }),
  event('supplies_given', { item: good, amount: count.positive() }),
  event('clue_found', { clueId: id }),
  event('goal_tracked',{goalId:id.nullable()}),
  event('frontier_action',{action:id}),
  event('help_declined',{serviceId:id}),
  event('clues_compared',{clueIds:z.array(id).min(2),conclusion:id}),
  event('water_allocated',{from:allocation,to:allocation}),
  event('mechanism_adjusted',{moduleId:id,control:id,value:z.number().int(),actionId:id}),
  event('mechanism_advanced',{moduleId:id,tick:count}),
  event('mechanism_crossed',{moduleId:id,land:id,revision:count}),
  event('timber_moved',{from:z.object({x:count,y:count}),to:z.object({x:count,y:count}),bridge:z.boolean(),method:z.literal('tow').optional()}),
  event('supplies_exchanged',{serviceId:id,gave:z.enum(['grain','herb','gold']),got:z.enum(['grain','herb','gold','aid']),amount:count,
    selectedLoad:cargoKind.optional(),cargo:z.array(cargoPortion).max(3).optional()}),
  event('shipment_arrived',{load:cargoKind,amount:count.positive()}),
  event('provisions_made',{recipe:preparedFood,amount:count.positive()}),
  event('provisions_used',{recipe:preparedFood,healing:count.positive()}),
  event('landmark_reached', { landmarkId: id }),
  event('region_entered', { from: id, to: id, connectionId:id.optional(), firstPassage:z.literal(true).optional() }),
  event('rested', { elapsedTicks: count.positive() }),
  event('item_used', { item: good, healing: count }),
  event('combat_resolved', { hpBefore: count, hpAfter: count, rescued: z.boolean() }),
  event('combat_evaded', {region:id,tile:z.strictObject({x:count.max(63),y:count.max(63)})}),
  event('world_reacted', { opportunityId: id, nodeId: id, terminal:z.boolean().optional(),option:count.max(3).optional(),step:count.optional() }),
  event('package_activated', { contentHash: id, entryCondition:z.enum(['open-gate','available-action','unconfirmed']).optional() }),
  event('service_suspended', { serviceId: id })
]);
export type PlayerEventV2 = z.infer<typeof playerEvent>;
export type WaitEnd = Extract<PlayerEventV2,{kind:'news_wait_ended'}>['payload']['reason'];
export const isNewsInquiry = (kind:PlayerEventV2['kind']) =>
  kind==='news_inquired' || kind==='news_heard' || kind==='news_wait_started' || kind==='news_wait_ended';
type Detail<T> = T extends {kind: unknown; payload: unknown} ? Pick<T, 'kind' | 'payload'> : never;
export type EventDetail = Detail<PlayerEventV2> & { targetIds: string[]; actorId?: string; causeEventIds?: string[] };
export function experienceStep(detail:EventDetail,origin:PlayerEventV2['origin']):
  Pick<ExperienceRecord,'regionId'|'nodeId'|'state'|'evidence'>|undefined {
  switch (detail.kind) {
    case 'mechanism_adjusted':
    case 'mechanism_crossed':
      if(origin!=='player' || !detail.targetIds[0]) return;
      return {regionId:detail.targetIds[0],evidence:'observation',
        nodeId:detail.kind==='mechanism_adjusted'?'mechanic/adjust':'mechanic/cross/'+detail.payload.land,
        state:detail.kind==='mechanism_adjusted'?'engaged':'resolved'};
    case 'opportunity_seen':
    case 'opportunity_declined':
    case 'world_reacted':
    case 'choice_committed':
      return {regionId:detail.payload.opportunityId,nodeId:detail.payload.nodeId,
        state:detail.kind==='opportunity_seen'?'encountered':detail.kind==='opportunity_declined'?'declined':detail.payload.terminal?'resolved':'engaged',
        evidence:detail.kind==='opportunity_seen' && origin==='player'?'testimony':'observation'};
  }
}
export const worldSummary = z.strictObject({
  world: worldContext, region: z.string().min(1).max(48), donated: count,
  quest: supplyStatus, known: z.array(id).max(8),
  leads: z.array(storyLeadSchema).max(12), position: z.strictObject({ x: count, y: count }), gameTick: count,
  candidateFacts:candidateFacts.optional(), experiences:z.array(experienceRecord).max(40).optional(), resolvedHashes:z.array(contentDigest).optional(),
  shortTrip:shortTrip.optional(),upcomingPlan:upcomingPlan.optional()
});
const installedEpisode = z.strictObject({hash:contentDigest,name:id,anchor:id,novelty:gameplaySignature,lastAction:experienceRecord.optional()})
  .refine(p=>!p.lastAction || p.lastAction.contentHash===p.hash && p.lastAction.state!=='encountered');
const snapshotPayload = {
  worldSummary, installedPlay:z.array(installedEpisode).optional(),
  ancestry:z.array(z.strictObject({branchId:z.uuid(),throughEventSeq:count})).optional()
};
export const observationPayload = z.strictObject(snapshotPayload);
const observationHeader = z.strictObject({
  target: targetSchema,
  events: z.array(z.unknown()).max(32), snapshotEventSeq: count, snapshotStateRevision: count,
  observedAt: z.number().int().positive(), playing: z.boolean(), clientId: z.uuid().optional(), retryId: z.uuid().optional(),
  requestedDestination: id.optional(),
  requestedUpcomingPlan: id.optional(),
  playReadings:z.array(playReading).max(8).optional()
});
export const observationBodyLimit = 128 * 1024;
// Embedding a UTF-16 page in JSON may expand a code unit to six characters.
export const snapshotPageSize = 16 * 1024;
export const snapshotPageLimit = 512;
export const snapshotPage = z.strictObject({
  target:targetSchema, id:z.uuid(), snapshotStateRevision:count, snapshotEventSeq:count,
  pages:count.min(1).max(snapshotPageLimit), index:count.max(snapshotPageLimit-1),
  data:z.string().min(1).max(snapshotPageSize)
}).refine(({pages,index,data})=>index<pages && (index===pages-1 || data.length===snapshotPageSize));
export const snapshotPageAck = z.strictObject({next:count.max(snapshotPageLimit)});
export const pagedObservation = observationHeader.extend({schemaVersion:z.literal(3), snapshotId:z.uuid()});
export const observationBatch = observationHeader.extend({
  schemaVersion:z.literal(2), ...snapshotPayload
}).refine(({target,ancestry=[],snapshotEventSeq,worldSummary})=>{
  const facts=worldSummary.candidateFacts;
  if(facts && (facts.target.worldId!==target.worldId || facts.target.branchId!==target.branchId)) return false;
  if(worldSummary.shortTrip && worldSummary.shortTrip.branchId!==target.branchId)return false;
  if(worldSummary.upcomingPlan && worldSummary.upcomingPlan.branchId!==target.branchId) return false;
  const seen=new Set([target.branchId]);
  return ancestry.every(({branchId,throughEventSeq},i)=>{
    if(seen.has(branchId) || throughEventSeq>snapshotEventSeq || i>0 && throughEventSeq<ancestry[i-1].throughEventSeq) return false;
    seen.add(branchId);
    return true;
  });
},'存档的来源分支或截止序号不符。');
export const checkpointDelivery=z.strictObject({target:targetSchema,restoredBranchId:z.uuid(),events:z.array(z.unknown()).min(1).max(32)});
export const actionDelivery=z.strictObject({
  target:targetSchema,afterEventSeq:count,throughEventSeq:count,events:z.array(z.unknown()).min(1).max(32)
}).refine(batch=>batch.throughEventSeq>batch.afterEventSeq);
export const eventAck = z.object({
  acceptedEventIds: z.array(id), duplicateEventIds: z.array(id),
  rejected: z.array(z.object({ eventId: z.string(), reason: z.string() }))
});
export const observationAck = eventAck.extend({
  latestSnapshotEventSeq: count, latestSnapshotStateRevision: count, needsFullSync: z.boolean(),
  acknowledgedReadings:z.array(z.strictObject({pageId:z.uuid(),sequence:count.positive()})).optional()
});
