import { z } from 'zod';
import { allocation, cargoKind, clue } from './water-day';
import {workId} from './field-work';
import {fieldReadProblem} from './episode-work';
import {supplyStatus} from './story';
import {editorialNote} from './editorial';
import {encounterBehavior} from './encounter';
import {choiceActionContract,fixtureState} from './site-fixtures';
import {maxEpisodeMoments,sceneAuthoringContract} from './scene-authoring';

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);
const count = z.number().int().nonnegative();
export const contentDigest = z.string().regex(/^[a-f0-9]{64}$/);
export const worldTarget = z.strictObject({worldId:z.uuid(), branchId:z.uuid()});
const resource = z.enum(['herb','grain','gold']);
const capability = z.enum(['episode/v1','map/v1','market/v1','interaction/v1','field-work/v1','field-work/v2','route-choice/v1','site-fixtures/v1','site-fixtures/v2',choiceActionContract,sceneAuthoringContract]);
const medicineReceipt=z.strictObject({decision:z.enum(['kept','given']),eventId:id});
export const experienceRecord = z.strictObject({
  contentHash:contentDigest, nodeId:id, eventId:id, eventSeq:count, regionId:id,
  state:z.enum(['encountered','engaged','resolved','declined']),
  evidence:z.enum(['observation','testimony','inference']), summary:text
});
export type ExperienceRecord = z.infer<typeof experienceRecord>;
export const candidateFacts = z.strictObject({
  medicineReceipt:medicineReceipt.optional(),
  target:worldTarget, intents:z.record(id,id), locations:z.record(id,id),
  packages:z.record(id,contentDigest), choices:z.record(id,z.array(count)),
  fixtures:z.record(id,fixtureState).optional(),
  resources:z.strictObject({herb:count,grain:count,gold:count}),
  declined:z.array(contentDigest), capabilities:z.array(capability),supplies:supplyStatus.optional(),
  water:z.strictObject({allocation,allocationEvent:id.optional(),clues:z.partialRecord(clue,id),
    delivered:z.partialRecord(cargoKind,id),services:z.record(id,z.boolean()),serviceOverrides:z.record(id,z.boolean()).optional(),
    crossing:z.enum(['water','sand','bridge']).optional()}).optional(),
  connections:z.record(id,z.boolean()).optional(),freePorts:z.array(id).optional(),work:z.array(workId).optional(),
  workAfterOpening:z.array(workId).optional(),encounters:z.record(id,z.array(encounterBehavior)).optional(),
  deferredPromises:z.array(z.strictObject({promiseId:id,acceptedEventId:id})).optional()
});
export type CandidateFacts = z.infer<typeof candidateFacts>;
const initialService=z.strictObject({kind:z.literal('service'),serviceId:id,open:z.boolean()});
const initialWork=z.strictObject({kind:z.literal('work-available'),workId});
export const factPredicate = z.discriminatedUnion('kind',[
  medicineReceipt.extend({kind:z.literal('medicine-receipt')}),
  z.strictObject({kind:z.literal('intent'), actorId:id, eventId:id}),
  z.strictObject({kind:z.literal('entity-at'), entityId:id, regionId:id}),
  z.strictObject({kind:z.literal('fixture-state'),fixtureId:id,state:fixtureState}),
  z.strictObject({kind:z.literal('choice'), regionId:id, step:count, option:count}),
  z.strictObject({kind:z.literal('resource-at-least'), item:resource, amount:count.positive()}),
  z.strictObject({kind:z.literal('supplies-status'),value:supplyStatus}),
  z.strictObject({kind:z.literal('water-allocation'), value:allocation}),
  z.strictObject({kind:z.literal('clue'), key:clue, eventId:id}),
  z.strictObject({kind:z.literal('delivered'), load:cargoKind, eventId:id}),
  initialService.extend({afterAllocation:allocation.optional()}),
  z.strictObject({kind:z.literal('crossing'), surface:z.enum(['sand','water','bridge'])}),
  z.strictObject({kind:z.literal('connection'), connectionId:id, open:z.boolean()}),
  z.strictObject({kind:z.literal('free-port'), portId:id}),
  initialWork.extend({afterOpening:z.literal(true).optional()}),
  z.strictObject({kind:z.literal('encounter-available'),regionId:id,action:z.enum(['victory','evade'])}),
  z.strictObject({kind:z.literal('promise-deferred'),promiseId:id,acceptedEventId:id}),
  z.strictObject({kind:z.literal('declined'), contentHash:contentDigest, value:z.boolean()})
]);
export type FactPredicate = z.infer<typeof factPredicate>;
// Authors can cite present facts. The host alone derives future conditions from the actual episode graph.
export const authorFactPredicates=factPredicate.options.filter(p=>p.shape.kind.value!=='promise-deferred').map(p=>{
  if(p.shape.kind.value==='service') return initialService;
  if(p.shape.kind.value==='work-available') return initialWork;
  return p;
});
export const gameplaySignature = z.strictObject({
  operation:id, decision:id, completion:id, space:id, effects:z.array(id), rhythm:id, relation:id, structure:contentDigest,
  experience:z.strictObject({goal:id,actions:z.array(id).max(maxEpisodeMoments),constraints:z.array(id).max(20),
    decision:id,space:id,results:z.array(id).max(20),core:contentDigest}).optional()
});
export const candidateEnvelope = z.strictObject({
  schemaVersion:z.literal(2), candidateId:z.uuid(), jobId:z.uuid(), target:worldTarget, basedOnEventSeq:count,
  causeEventIds:z.array(id).min(1).max(32), readPredicates:z.array(factPredicate).max(96),
  affectedEntityIds:z.array(id), affectedRegionIds:z.array(id), requiredPackageHashes:z.array(contentDigest),
  requiredCapabilities:z.array(capability).min(1), opportunity:z.strictObject({
    question:text, actionFamily:id, playerCanDecline:z.literal(true), expectedVisibleChanges:z.array(text).min(1)
  }),
  novelty:gameplaySignature,editorial:editorialNote.optional(),
  payload:z.discriminatedUnion('kind',[
    z.strictObject({kind:z.literal('episode'),entry:id}),
    z.strictObject({kind:z.literal('mechanic'),entry:id,handler:capability})
  ]),
  provenance:z.strictObject({mode:z.enum(['seed','mock','generated-data','generated-code']),
    authorVersion:id,promptVersion:id,model:id.optional(),sourceHash:contentDigest.optional()})
});
export type CandidateEnvelope = z.infer<typeof candidateEnvelope>;

export function changedPremise(predicates: FactPredicate[], facts: CandidateFacts) {
  for (const p of predicates) {
    switch (p.kind) {
      case 'medicine-receipt': if(facts.medicineReceipt?.decision!==p.decision || facts.medicineReceipt.eventId!==p.eventId)
        return '洛安记下的伤药去向和这份稿子不同。'; break;
      case 'intent': if (facts.intents[p.actorId] !== p.eventId) return '玩家已经改了打算。'; break;
      case 'entity-at': if (facts.locations[p.entityId] !== p.regionId) return '线索中的人或物已经不在原处。'; break;
      case 'fixture-state': if (facts.fixtures?.[p.fixtureId]!==p.state) return '线索依赖的物件已有变化（'+p.fixtureId+'）。'; break;
      case 'choice': if (facts.choices[p.regionId]?.[p.step] !== p.option) return '这次选择的结果与线索不符。'; break;
      case 'resource-at-least': if (facts.resources[p.item] < p.amount) return '目前的物资不足以实行这次机会。'; break;
      case 'supplies-status': if(facts.supplies!==p.value) return '你已经改变了对收麦的答复。'; break;
      case 'water-allocation': if(facts.water?.allocation!==p.value) return '分水闸已经改向。'; break;
      case 'clue': if(facts.water?.clues[p.key]!==p.eventId) return '这条线索还没有查明。'; break;
      case 'delivered': if(facts.water?.delivered[p.load]!==p.eventId) return '这批货尚未送达。'; break;
      case 'service':
      case 'work-available': {
        const problem=fieldReadProblem(p,facts);if(problem) return problem;
        break;
      }
      case 'crossing': if(facts.water?.crossing!==p.surface) return '旧渠踏脚处的水位或桥面已经改变。'; break;
      case 'connection': if(facts.connections?.[p.connectionId]!==p.open) return '当地的路况变了。'; break;
      case 'free-port': if(!facts.freePorts?.includes(p.portId)) return '这处路口已经另有去向。'; break;
      case 'encounter-available': if(!facts.encounters?.[p.regionId]?.some(b=>p.action==='victory' || b!=='pursue'))
        return '当地已经没有能触发这件事的遭遇。'; break;
      case 'promise-deferred': if(!facts.deferredPromises?.some(q=>q.promiseId===p.promiseId && q.acceptedEventId===p.acceptedEventId))
        return '这项约定已经处理。'; break;
      case 'declined': if (facts.declined.includes(p.contentHash) !== p.value) return '玩家对这件事的答复已经改变。'; break;
    }
  }
}
export function candidateProblem(c: CandidateEnvelope, facts: CandidateFacts) {
  if (c.target.worldId !== facts.target.worldId || c.target.branchId !== facts.target.branchId) return '这条线索属于另一段旅程。';
  if (c.requiredPackageHashes.some(h => !Object.values(facts.packages).includes(h))) return '这条线索依赖的地点尚未接入。';
  if (c.requiredCapabilities.some(k => !facts.capabilities.includes(k))) return '当前游戏无法实行这项活动。';
  return changedPremise(c.readPredicates, facts);
}
