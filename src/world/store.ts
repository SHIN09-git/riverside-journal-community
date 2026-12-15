import {oldKe,recordLetter,type LetterKey} from './night-letter';
import {canTravel,caravanRoutes} from './caravan';
import {addInput,fieldSourceValid} from './field';
import type {FieldAt,FieldRecord} from '../contracts/field-activity';
import {whitePlaceNames} from './white-place-names';
import { z } from 'zod';
import {
  dirs,
  distance,
  geometry,
  inReach,
  enemyStart,
  items,
  RegionCatalog,
  seedCatalog,
  roadReturn,
  FERRY_DOCK,
  NORTH_GATE,
  ferryReturn,
  same,
  start,
  SUPPLIES
} from '../../content/seed/regions';
import type { Direction, Item, Place, Point, Region, RegionId } from '../../content/seed/regions';
import { elderDetail, elderReply, type ElderReply, type StoryLead } from '../contracts/story';
import { activeRefSchema, canonical, offerDecision, type Offer, type OfferDecision, type PreparedMap, type ActiveRef } from '../contracts/content';
import { authoredDestination, distinctChoiceResults, episodeState, maxEpisodeMoments } from '../contracts/episode';
import { describeRoad } from '../contracts/connections';
import { actionConsequences, playerChoice, factsForCandidate, experiences, eventPlace, roadOpening,gateDeparture,episodeChoiceProblem } from './episodes';
import {maxTrialMoves,validTrialMoves,fieldTrial} from '../contracts/field-trial';
import {fish,fishNames,type Fish} from '../contracts/fish';
import {besideWater,nextFish} from './waterside';
import {fixtureObservation,fixtureReceiptText} from '../contracts/site-fixtures';
import { candidateProblem, experienceRecord } from '../contracts/candidate';
import {promiseRecord} from '../contracts/play-contract';
import {abandonPromises} from './promises';
import {episodeFieldProblem} from '../contracts/episode-work';
import { journalKind, type EventDetail, type PlayerEventV2, type WaitEnd } from '../contracts/observation';
import { appendEvent, eventIdAt } from './events';
import {revealVale,valeArrival,valley} from '../../content/seed/moon-vale';
import {vale,valeAction} from '../contracts/moon-vale';
import {playVale,resolveValeFoe} from './moon-vale';
import { river, waterCatalog } from '../../content/seed/water-day';
import {whiteCatalog,openBannerPass,syncWhitePlaces,villageObstacle,whiteNewFooting,whiteStart} from '../../content/seed/white-maps';
import {freshWhite,openingActivityId,white,whiteOpening,type OpeningActivityId,type WhiteAction} from '../contracts/whitebriar';
import {openingAnswerLimit,openingWords} from '../contracts/opening-interview';
import {abilities,abilityState} from '../contracts/abilities';
import {travelPin} from '../contracts/whitebriar';
import {hasPin,healingFrom,pins,travelStamps} from './travel-pins';
import {restAtInn,crestNames} from './hearth';
import {keepLight,lightNames,memories} from './river-lights';
import {rememberReading,rememberWhiteReading,restoreReadings,rememberOpeningLesson,type OpeningLesson,type ReadingRecord} from './readings';
import type {Practice} from '../contracts/continuity';
import {shortTrip,invitationRecord,chapterGoal,chapterIntentActor,journeyChapter,upcomingIdentity,upcomingIntentActor,upcomingPlan,upcomingPlanSource,
  type JourneyChapter,type UpcomingPlan} from '../contracts/chapter';
import {advanceTrip,consentFor,derivedAllowed,endTrip} from './trip';
import {answerInvitation,chapterInvitation,expireInvitations,openOffer,chapterEarlyLead,chapterRegions,chapterStartPlace,currentChapter,normalizeChapterGoal,openUpcomingBinding,settleChapter} from './chapters';
import {openingAction,soundAlarm,villageClear,whiteBattle,whiteStrike,whiteTurn,type WhiteResult} from './whitebriar';
import {canGuideOpeningActivity,hasOpeningInterview,nextOpeningDraft} from './opening-interview';
import {abilityPracticeAt,abilityTurn,applyPlayerDamage,availableAbility,clearBrace,damageText} from './abilities';
import { cargoKind, newWaterDay, waterActions, waterDay, preparations, preparedFood } from '../contracts/water-day';
import { freightCauses, receiveShipments, settleStall, waterAction } from './water-day';
import {performedWork} from './field-work';
import {atStudio,takeImprint} from './postcards';
import {printCard} from './postcard-game';
import {workId,workPlace} from '../contracts/field-work';
import { describeGoal, goals } from './goals';
import {topicsAt} from './topics';
import {retainVisitedPassages,revisitablePassage} from './navigation';
import {answerFor,questionsFor,type Inquiry} from './news';
import { PatchConflict,worldEdits } from '../contracts/world-patch';
import {restoreEdits} from './patches';
import {installedMechanic} from '../contracts/interaction';
import {enactTurn,installMechanic,MechanicConflict,type CalculatedTurn} from './mechanisms';
import {dependencies,moduleIdentity,upgradeV1,versionFields} from './versions';
import {starArchive} from '../contracts/stars';
import {traceStar,type StarMove} from './stargazing';
import {isWatchSpirit} from '../contracts/encounter';
import {activeEncounter,clearEncounterAttack,closestFoe,dangerTiles,encounterHealth,encounterVulnerable,enemyStep,installEncounters,localEncounters,mirrorWoods,nearbyDrop,observeAnimal,range,restEncounters,seedEncounters,settleEncounterTiles,syncObservation} from './encounters';
import {
  installedMarket,
  quantity as tradeQuantity,
  merchantBag,
  tradeReceipt,
  type TradeReceipt,
  type MarketOutput
} from '../contracts/market';

const count = z.number().int().nonnegative();
const point = z.object({ x: count.max(63), y: count.max(63) });
const regionId = z.string().min(1).max(160);
const outcome = z.enum(['donated', 'sold', 'kept']);
export type Outcome = z.infer<typeof outcome>;
export const MAX_HP = 6;
export const outcomeText: Record<Outcome, string> = {
  donated: '镇上的粮锅又升起了热气。',
  sold: '陶叔把这批补给装上了货车。',
  kept: '你把口粮扎紧，留给接下来的旅程。'
};
const eventKind = journalKind;
type EventKind = z.infer<typeof eventKind>;
export const worldV1Schema = z.object({
  schemaVersion: z.literal(1),
  worldId: z.string().min(1),
  branchId: z.string().min(1),
  buildId: z.string().min(1),
  stateRevision: count,
  eventSeq: count,
  gameTick: count.optional(),
  player: point.extend({
    region: regionId,
    facing: z.enum(['up', 'right', 'down', 'left']),
    hp: count.min(1).max(MAX_HP),
    gold: count,
    bag: z.object({ grain: count, herb: count })
  }),
  quest: z.discriminatedUnion('stage', [
    z.object({ stage: z.literal('available') }),
    z.object({ stage: z.literal('active'), eventId:z.string().min(1).optional() }),
    z.object({ stage: z.literal('declined'), eventId:z.string().min(1) }),
    z.object({ stage: z.literal('complete'), outcome })
  ]),
  entities: z.object({
    harvested: z.array(z.string()),
    chestOpened: z.boolean(),
    enemy: point.extend({ hp: count.max(3) }),
    drop: point.nullable(),
    merchants: z.record(z.string(), merchantBag).optional()
  }),
  facts: z.object({
    donated: count,
    sold: count,
    visited: z.array(regionId),
    lookout: z.boolean(),
    rests: count
  }),
  history: z.array(
    z.object({ seq: count, eventId: z.string().optional(), kind: eventKind, text: z.string(), origin: z.literal('world').optional(), intermediate:z.literal(true).optional() })
  ),
  activePackages: z.array(activeRefSchema),
  offerDecisions: z.record(z.string(), offerDecision).optional(),
  moduleStates: z.record(z.string(), installedMarket),
  mechanisms:z.record(regionId,installedMechanic).optional(),
  tradeReceipts: z.record(z.uuid(), tradeReceipt).optional(),
  ferryErrand: z.enum(['requested', 'seen', 'paid']).optional(),
  elderLead: elderReply.optional(),
  intentEvents: z.record(z.string(),z.string()).optional(),
  experienceLedger: z.record(z.string(),experienceRecord).optional(),
  promiseLedger: z.record(z.string(),promiseRecord).optional(),
  pendingWork:z.record(regionId,z.record(z.union([workId,z.string().regex(/^moment\/[a-z][a-z0-9-]{0,35}$/)]),
    z.strictObject({eventId:z.string().min(1),targetId:regionId.optional(),reason:z.string().optional(),option:z.number().int().min(0).max(3).optional()}))).optional(),
  readTopics: z.record(z.string(),z.literal(true)).optional(),
  waterDay: waterDay.optional(),
  whitebriar:whiteOpening.optional(),
  abilities:abilityState.optional(),
  starBook:starArchive.optional(),
  fishBook:z.partialRecord(z.enum(fishNames),z.strictObject({region:regionId,seen:count.min(1)})).optional(),
  chapters:z.array(journeyChapter).optional(),
  upcomingPlan:upcomingPlan.optional(),
  invitations:z.array(invitationRecord).optional(),
  shortTrip:shortTrip.optional(),
  pinnedGoal:z.string().min(1).max(160).nullable().optional(),
  openingActivity:openingActivityId.optional(),
  productionProfile:z.enum(['standard','large']).optional(),
  edits:worldEdits.optional(),
  errands: z.record(regionId, z.enum(['active', 'found', 'done'])).optional(),
  decisions: z.record(regionId, z.array(z.number().int().min(0).max(3)).max(maxEpisodeMoments)).optional(),
  trialNotes:z.record(regionId,z.strictObject({
    hash:z.string().regex(/^[a-f0-9]{64}$/),node:regionId,
    moves:z.array(z.number().int().min(0).max(8)).min(1).max(maxTrialMoves)
  })).optional(),
  visitors: z.record(regionId,point.extend({region:regionId.optional()})).optional(),
  directorPaused: z.boolean().optional(),
  generationControl: z.strictObject({revision:count,eventSeq:count,jobId:z.uuid().optional()}).optional(),
  processedActionIds: z.array(z.string())
});
export type WorldV1 = z.infer<typeof worldV1Schema>;
export const worldSchema=worldV1Schema.extend(versionFields);
export type World = z.infer<typeof worldSchema>;
export type Change = 'move' | 'enemy' | 'action' | 'ambient' | 'setting' | 'activation' | 'transaction';
export type PersistWorld = (before: World, after: World) => Promise<void>;
import type {CombatPresentation,CombatPresentationEvent} from '../contracts/whitebriar';

export type PersistCommit = (before: World, after: World, events: PlayerEventV2[]) => Promise<void>;
type Listener = (state: World, change: Change, events?:readonly PlayerEventV2[], presentation?:readonly CombatPresentationEvent[]) => void;
export type Result = { ok: boolean; text: string; reading?: ReadingRecord };
const fail = (text: string): Result => ({ ok: false, text });
const ok = (text: string): Result => ({ ok: true, text });
export function newWorld(buildId: string): World {
  return {
    schemaVersion: 2,ancestry:[],inheritedPackages:{},moduleIdentities:{},importedChoices:{},encounters:seedEncounters(),
    worldId: crypto.randomUUID(),
    branchId: crypto.randomUUID(),
    buildId,
    stateRevision: 0,
    eventSeq: 1,
    gameTick: 0,
    player: { ...start, region: 'town', facing: 'left', hp: MAX_HP, gold: 5, bag: { grain: 0, herb: 1 } },
    quest: { stage: 'available' },
    entities: { harvested: [], chestOpened: false, enemy: { ...enemyStart, hp: 3 }, drop: null },
    facts: { donated: 0, sold: 0, visited: ['town'], lookout: false, rests: 0 },
    history: [{ seq: 1, kind: 'travel', text: '抵达河岸镇。井边的桑婆婆在等人。', origin: 'world' }],
    activePackages: [],
    waterDay: newWaterDay(),
    moduleStates: {},
    processedActionIds: []
  };
}
export function newAdventure(buildId:string):World {
  const s=newWorld(buildId);
  delete s.waterDay;
  s.whitebriar=freshWhite();
  s.encounters={members:{},grace:0};
  s.player={region:white.village,x:8,y:12,facing:'right',hp:MAX_HP,gold:5,bag:{herb:0,grain:0}};
  s.facts.visited=[white.village];
  s.history=[{seq:1,kind:'travel',text:whitePlaceNames.village+'的面包刚出炉。你走出旅店，村中的伊芙在招呼要出村的人。',origin:'world'}];
  return s;
}
export function baseCatalog(s:World):RegionCatalog {
  if(s.whitebriar) return whiteCatalog(!!s.whitebriar.victory,s.whitebriar);
  return s.waterDay?waterCatalog(seedCatalog,s.waterDay):seedCatalog;
}
export function decodeSave(raw: unknown, buildId: string): WorldV1|World {
  const version=z.object({schemaVersion:z.union([z.literal(1),z.literal(2)])}).parse(raw).schemaVersion;
  let world:WorldV1|World;
  if(version===1) world=worldV1Schema.parse(raw);
  else if(raw && typeof raw==='object' && !Object.hasOwn(raw,'encounters')) {
    const prior=worldSchema.omit({encounters:true}).parse(raw);
    world={...prior,stateRevision:prior.stateRevision+1,encounters:seedEncounters(prior.entities)};
  } else world=worldSchema.parse(raw);
  if (
    world.buildId !== buildId &&
    !(/^riverside-m[0-3]-/.test(world.buildId) && /^riverside-m[0-3]-/.test(buildId))
  )
    throw Error('这份存档属于另一版基础游戏。');
  const originalBuildId=world.buildId;
  if (world.buildId !== buildId) {
    world.buildId = buildId;
    world.stateRevision++;
  }
  if(world.schemaVersion===2) {
    const stay=world.whitebriar?.hearth;
    if(stay && (!world.whitebriar?.victory || stay.night>world.facts.rests))
      throw Error('旅店小旗的记录比这段旅程走得更远。');
    if(world.whitebriar?.wornPin && !hasPin(world,world.whitebriar.wornPin))throw Error('这段旅程还没取得存档中的旅扣。');
    const light=world.whitebriar?.riverLight;
    if(light && (!world.whitebriar?.victory || travelStamps(world)<3 || !memories(world).some(e=>e.eventId===light.eventId)))
      delete world.whitebriar!.riverLight;
    restoreReadings(world, originalBuildId);
  }
  return world;
}
export function parseSave(raw:unknown,buildId:string):World {
  const s=decodeSave(raw,buildId);
  return s.schemaVersion===1?upgradeV1(s,[]):s;
}
export function restoreSaveFooting(world: World, catalog: RegionCatalog) {
  const { player } = world;
  const { region: id, x, y } = player;
  if (catalog.walkable(id, player)) return;
  if(world.whitebriar && whiteNewFooting(id,x,y) && whiteCatalog(!!world.whitebriar.victory).walkable(id,player)) {
    const footing=Object.values(dirs).map(d=>({x:x+d.x,y:y+d.y})).find(p=>catalog.walkable(id,p) &&
      !catalog.get(id).exits.some(exit=>same(exit,p)) && !whiteBattle(world)?.foes.some(foe=>foe.hp && same(foe,p)));
    if(footing) {Object.assign(player,footing);world.stateRevision++;return;}
  }
  // Only the new yard obstacles can invalidate a previously valid village save.
  if (world.whitebriar && id === white.village && villageObstacle(x, y)) {
    const region = catalog.get(id);
    if (region.grid?.blocked[y]?.[x] === '1' && geometry(region, x, y) !== 'water') {
      const adjacent = Object.values(dirs).map(delta => ({x: x + delta.x, y: y + delta.y}));
      const footing = adjacent.find(tile => catalog.walkable(id, tile) &&
        !region.exits.some(exit => same(tile, exit)) &&
        catalog.route(id, tile, step => same(step, whiteStart)));
      if (footing) {
        Object.assign(player, footing);
        world.stateRevision++;
        return;
      }
    }
  }
  throw Error('存档中的落脚点无法通行。');
}

export function validateSave(raw: unknown, buildId: string, catalog = seedCatalog) {
  const world = parseSave(raw, buildId);
  if (catalog===seedCatalog) catalog=baseCatalog(world);
  if(world.edits && !world.activePackages.length) catalog=restoreEdits(world,catalog);
  restoreSaveFooting(world, catalog);
  return world;
}
export type Activation = { phase: 'active'; ref: ActiveRef } | { phase: 'stale'; message: string };
export function sceneText(place: Place, world: World) {
  return (
    (world.quest.stage === 'complete' && place.byOutcome?.[world.quest.outcome]) || place.text || place.name
  );
}
export function sceneErrand(region: Region, catalog=seedCatalog) {
  const story = region.story;
  if (!story) return;
  const giver = catalog.locate(story.giverId)?.place ?? region.places.find(p => p.id === story.giverId);
  const objective = catalog.locate(story.objectiveId)?.place ?? region.places.find(p => p.id === story.objectiveId);
  if (!giver || !objective) return;
  const quest = story.errand;
  const recipient=quest.returnTo==='guide'?catalog.locate(giver.id) ?? {place:giver,region}:
    catalog.locate(quest.returnTo==='elder'?river.elder:river.merchant);
  if (!recipient) return;
  const receiver=recipient.place;
  const action = { inspect: '调查', gather: '采一株', ask: '去问' }[quest.task] + objective.name;
  const report = (quest.returnTo === 'guide' ? '回去告诉' : '到'+recipient.region.name+'告诉') + receiver.name;
  return { ...quest, giver, objective, receiver, action, report };
}
export function reportableErrand(s:World,catalog:RegionCatalog,id:string) {
  const region=catalog.all[id];
  if (!region || s.errands?.[id]!=='found' || !s.activePackages.some(ref=>ref.regionId===id)) return;
  const errand=sceneErrand(region,catalog);
  return errand && catalog.locate(errand.receiver.id)?errand:undefined;
}
export function offerableErrand(s:World,catalog:RegionCatalog,id:string) {
  const region=catalog.all[id];
  if(!region?.story || s.errands?.[id] || !s.activePackages.some(ref=>ref.regionId===id) ||
    !catalog.locate(region.story.giverId) || !catalog.locate(region.story.objectiveId)) return;
  return sceneErrand(region,catalog);
}
export function face(from: Point, to: Point): Direction {
  if (from.x !== to.x) return from.x < to.x ? 'right' : 'left';
  return from.y < to.y ? 'down' : 'up';
}
export class WorldStore {
  private listeners = new Set<Listener>();
  allowTrips=true;
  onDeparture?: (region:string,via:'walk'|'passage'|'ferry')=>void;
  private tail: Promise<void> = Promise.resolve();
  private events?: PlayerEventV2[];
  private presentation?: CombatPresentationEvent[];
  economyRevision = 0;
  activating = false;
  constructor(
    public state: World,
    public catalog: RegionCatalog = seedCatalog,
    private readonly persist?: PersistCommit
  ) {
    if ((state.waterDay || state.whitebriar) && catalog === seedCatalog) this.catalog = restoreEdits(state,baseCatalog(state));
  }
  // Only the short local transaction runs in this queue. Each input uses the last committed world.
  exclusive<T>(run: () => T | Promise<T>): Promise<T> {
    const work = this.tail.then(run);
    this.tail = work.then(() => {}, () => {});
    return work;
  }
  async perform<T>(action: (draft: WorldStore) => T | Promise<T>): Promise<T> {
    const persist = this.persist;
    if (!persist) return action(this);
    return this.exclusive(async () => {
      const previous = this.state;
      const draft = new WorldStore(previous, this.catalog);
      draft.economyRevision = this.economyRevision;
      draft.onDeparture=this.onDeparture;
      draft.allowTrips=this.allowTrips;
      draft.events = [];
      draft.presentation = [];
      let change: Change = 'action';
      draft.subscribe((_world, kind) => { change = kind; });
      const result = await action(draft);
      if (previous === draft.state) return result;
      await persist(previous, draft.state, draft.events);
      this.state = draft.state;
      this.catalog = draft.catalog;
      this.economyRevision = draft.economyRevision;
      for (const listener of this.listeners) listener(this.state, change,draft.events,draft.presentation);
      return result;
    });
  }
  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private expireOpeningActivity(next:World,catalog:RegionCatalog) {
    const id=next.openingActivity,from=this.state.player.region;
    if(next.starBook?.open && next.starBook.open!==next.player.region)next.starBook={...next.starBook,open:undefined};
    if(id && (!canGuideOpeningActivity(next,catalog,id) ||
      from!==next.player.region && this.catalog.locate(id)?.region.id===from)) delete next.openingActivity;
  }
  private commit(next: World, change: Change, kind?: EventKind, message?: string, detail?: EventDetail,
    catalog = this.catalog, presentation:readonly CombatPresentation[] = [], mapWalk?:'preview'|'move') {
    if (this.persist && mapWalk!=='preview') throw Error('世界动作需要经过存档事务。');
    if (this.activating) return false;
    // Stage reactions separately until we know this map step only moves the player.
    const events=mapWalk ? undefined : this.events;
    this.expireOpeningActivity(next,catalog);
    next.stateRevision++;
    const cause = kind && message && detail
      ? appendEvent(this.state, next, kind, message, detail, change === 'ambient' ? 'world' : 'player', events) : undefined;
    if ((kind && change === 'action') || change === 'move') {
      const seq = next.eventSeq;
      const operation=cause && detail ? performedWork(detail) : undefined;
      let proof=operation && cause ? {id:operation,eventId:cause}:undefined;
      if (cause && detail?.kind === 'region_entered' && next.player.region === 'road')
        catalog = receiveShipments(next, catalog, events, cause);
      if (change === 'move') {
        const r = catalog.get(next.player.region), rule = r.mechanic;
        const m = rule && next.mechanisms?.[rule.moduleId];
        if (m && rule && !same(this.state.player,next.player) && catalog.walkable(r.id,next.player)) {
          const tile = rule.land.find(g => !m.crossed?.[g.id] &&
            next.player.x >= g.x && next.player.x < g.x+g.w && next.player.y >= g.y && next.player.y < g.y+g.h);
          if (tile) {
            (m.crossed ??= {})[tile.id] = eventIdAt(next,next.eventSeq+1);
            const crossing:EventDetail={
              kind:'mechanism_crossed',targetIds:[r.id,rule.objectId],causeEventIds:m.lastAdjustment?[m.lastAdjustment]:[],
              payload:{moduleId:rule.moduleId,land:tile.id,revision:m.revision}};
            const eventId=appendEvent(this.state,next,'travel','你踩过了'+r.name+'里的踏脚处。',crossing,'player',events);
            proof={id:performedWork(crossing)!,eventId};
          }
        }
      }
      catalog = actionConsequences(this.state, next, catalog, kind, events, cause, proof,
        detail?.kind==='region_entered'?detail.payload.connectionId:undefined);
      if(next.eventSeq!==this.state.eventSeq) {
        settleChapter(next,catalog,events);
        expireInvitations(next,catalog,events);
        advanceTrip(next,catalog,detail?.kind==='region_entered'?cause:undefined,events,this.allowTrips);
      }
      openUpcomingBinding(next,catalog,events);
      if (change === 'move' && next.eventSeq !== seq) change = 'action';
    }
    if(mapWalk) {
      if(next.eventSeq!==this.state.eventSeq) return false;
      if(mapWalk==='preview') return true;
    }
    if (
      this.state.player.gold !== next.player.gold ||
      this.state.player.bag.grain !== next.player.bag.grain ||
      this.state.facts.donated !== next.facts.donated
    )
      this.economyRevision++;
    if(catalog!==this.catalog || next.facts.visited.length!==this.state.facts.visited.length)
      catalog=retainVisitedPassages(next,catalog);
    if(catalog!==this.catalog) settleEncounterTiles(next,catalog,this.catalog);
    this.catalog = catalog;
    this.state = next;
    const cues= presentation.map((cue,index)=>{
      const id=next.branchId+':'+next.stateRevision+':'+index;
      return {...cue,id,stateRevision:next.stateRevision,...(cue.kind==='attack'?{actionId:cue.actionId ?? id}:{})};
    });
    this.presentation?.push(...cues);
    for (const listener of this.listeners) listener(next, change,undefined,cues);
    return true;
  }
  private record(
    next: World,
    kind: EventKind,
    message: string,
    detail: EventDetail,
    change: 'action' | 'ambient' = 'action',
    presentation:readonly CombatPresentation[] = [],
    catalog=this.catalog
  ): Result {
    return this.commit(next, change, kind, message, detail,catalog,presentation) ? ok(message) : fail('正在接入地图。');
  }
  setDirectorPaused(paused: boolean) {
    const next = structuredClone(this.state);
    next.directorPaused = paused;
    this.commit(next, 'setting');
  }
  stopGeneration(jobId?:string) {
    const next = structuredClone(this.state);
    this.setGenerationControl(next,true,jobId);
    this.commit(next, 'setting');
  }
  private setGenerationControl(next:World,paused:boolean,jobId?:string) {
    next.directorPaused=paused;
    next.generationControl={revision:next.stateRevision+1,eventSeq:next.eventSeq,jobId};
  }
  advanceGameClock(ticks:number) {
    if(!Number.isSafeInteger(ticks) || ticks<=0) return;
    const next=structuredClone(this.state);
    next.gameTick=(next.gameTick ?? 0)+ticks;
    this.commit(next,'setting');
  }
  commitMechanic(t:CalculatedTurn):Result {
    if(t.worldId!==this.state.worldId || t.branchId!==this.state.branchId) return fail('这次操作属于另一段旅程。');
    const rule=this.catalog.all[t.region]?.mechanic,m=rule && this.state.mechanisms?.[rule.moduleId];
    if(!rule || !m || m.contentHash!==t.hash) return fail('这里没有这台机关。');
    const previous=m.receipts[t.actionId];
    if(previous) return canonical(previous.action)===canonical(t.action)?ok(previous.text):fail('同一次操作已经用于其他档位。');
    if(!t.steps.length || t.steps.some(step=>step.input.mode!=='commit')) return fail('请先确认这次操作。');
    if(m.suspended) return fail(m.suspended);
    if(t.action.kind==='advance' && m.lastAppliedGameTick===t.tick && this.state.gameTick===t.tick && m.ui) return ok(m.ui.status);
    const next=structuredClone(this.state);
    try {
      const {catalog,text,visible,adjusted}=enactTurn(next,this.catalog,t);
      if(t.action.kind==='interact' && adjusted) {
        const at=catalog.locate(rule.objectId)?.place;
        const cues:CombatPresentation[]=at?[{kind:'rune',regionId:t.region,tile:{x:at.x,y:at.y}}]:[];
        const control=rule.controls.find(c=>c.key===t.action.targetId)!;
        next.mechanisms![rule.moduleId].lastAdjustment=eventIdAt(next,next.eventSeq+1);
        this.commit(next,'action','change','把'+control.label+'调至 '+t.action.value+' 档。'+text,{
          kind:'mechanism_adjusted',targetIds:[t.region,rule.objectId],payload:{moduleId:rule.moduleId,control:control.key,value:t.action.value,actionId:t.actionId}},catalog,cues);
      } else if(visible) {
        this.commit(next,'ambient','change',text,{kind:'mechanism_advanced',targetIds:[t.region,rule.objectId],causeEventIds:m.lastAdjustment?[m.lastAdjustment]:[],
          payload:{moduleId:rule.moduleId,tick:t.tick}},catalog);
      } else this.commit(next,'setting',undefined,undefined,undefined,catalog);
      return ok(text);
    } catch(error) {if(error instanceof MechanicConflict) return fail(error.message);throw error;}
  }
  suspendMechanic(moduleId:string,detail:string) {
    const m=this.state.mechanisms?.[moduleId];
    if(!m || m.suspended) return;
    const next=structuredClone(this.state),text=('机关暂歇。'+detail).slice(0,200);
    next.mechanisms![moduleId].suspended=text;
    this.commit(next,'ambient','change',text,{kind:'service_suspended',targetIds:[moduleId],payload:{serviceId:moduleId}});
  }
  workAtWater(placeId: string, command: string, load?:string): Result {
    const found = this.catalog.locate(placeId), parsed = waterActions.safeParse(command);
    if (!found || !parsed.success || !this.state.waterDay) return fail('这里没有这项操作。');
    const named=cargoKind.optional().safeParse(load);
    if(!named.success) return fail('找不到这张货单。');
    const next = structuredClone(this.state);
    const result = waterAction(next, this.catalog, found.place, parsed.data,named.data);
    if (!result.event) return fail(result.text);
    const kind = result.event.kind === 'supplies_exchanged' ? 'trade'
      : result.event.kind === 'clue_found' || result.event.kind === 'clues_compared' ? 'find' : 'change';
    const catalog = result.spatial ? restoreEdits(next,waterCatalog(this.catalog, next.waterDay!)) : this.catalog;
    return this.commit(next, 'action', kind, result.text, result.event, catalog) ? ok(result.text) : fail('正在接入地图。');
  }
  trackGoal(id:string|null|undefined):Result {
    if(this.state.pinnedGoal===id && !this.state.openingActivity) return ok('已记在行纪中。');
    const goal=id?goals(this.state,this.catalog).find(g=>g.id===id):undefined;
    if(id && !goal) return fail('这份行纪里还没有这条线索。');
    const next=structuredClone(this.state);
    delete next.openingActivity;
    next.pinnedGoal=id;
    return this.record(next,'find',goal?'你在行纪里钉住了「'+goal.title+'」。':id===undefined?'行纪恢复自动追踪。':'你收起追踪的线索，继续自由探索。',
      {kind:'goal_tracked',targetIds:goal?.target?[goal.target]:['player'],payload:{goalId:id ?? null}});
  }
  guideOpeningActivity(id:OpeningActivityId):Result {
    if(!canGuideOpeningActivity(this.state,this.catalog,id)) return fail('这条临时指引已经结束。');
    const text='已在地图上标出。';
    return this.state.openingActivity===id || this.commit({...this.state,openingActivity:id},'action')
      ? ok(text) : fail('正在接入地图。');
  }
  refreshObservation() {
    this.commit(structuredClone(this.state), 'setting');
  }
  private logInquiry(text:string,detail:Extract<EventDetail,{kind:'news_inquired'|'news_heard'|'news_wait_started'|'news_wait_ended'}>) {
    const next=structuredClone(this.state);
    const id=appendEvent(this.state,next,'find',text,detail,'player',this.events);
    if(this.commit(next,'setting')) return id;
  }
  askForNews(personId:string,subjectEventId:string):Inquiry|undefined {
    const person=this.catalog.locate(personId);
    if(!person || person.region.id!==this.state.player.region || !inReach(this.state.player,person.place)) return;
    const question=questionsFor(this.state,this.catalog,personId).find(q=>q.subjectEventId===subjectEventId);
    if(!question) return;
    const availableHash=answerFor(this.state,this.catalog,subjectEventId,personId)?.hash;
    const id=this.logInquiry(personId===white.gate?'你在关门前照着路引找出发的路。':'你问'+person.place.name+'：“'+question.label+'”',{kind:'news_inquired',
      targetIds:[personId],causeEventIds:[subjectEventId],payload:{subjectEventId,...(availableHash && {availableHash}),
        ...(question.localRegion && {localRegion:question.localRegion})}});
    if(id) return {id,subjectEventId,personId};
  }
  hearNews(inquiry:Inquiry,hash:string) {
    const person=this.catalog.locate(inquiry.personId),answer=answerFor(this.state,this.catalog,inquiry.subjectEventId,inquiry.personId);
    if(!inquiry.id.startsWith(this.state.branchId+':') || answer?.hash!==hash || !person ||
      person.region.id!==this.state.player.region || !inReach(this.state.player,person.place)) return;
    this.logInquiry(inquiry.personId===white.gate?'你在关门前确认了通往「'+answer.title+'」的路。':
      answer.account?'你向'+person.place.name+'讲起了「'+answer.title+'」的经历。':person.place.name+'捎来了「'+answer.title+'」的消息。',{kind:'news_heard',targetIds:[inquiry.personId,answer.regionId],
      causeEventIds:answer.witnessEventId?[inquiry.id,answer.witnessEventId]:[inquiry.id],
      payload:{inquiryId:inquiry.id,contentHash:hash,...(answer.witnessEventId && {witnessEventId:answer.witnessEventId})}});
  }
  beginNewsWait(inquiry:Inquiry,beganAt:number) {
    const here=this.catalog.locate(inquiry.personId);
    if(!inquiry.id.startsWith(this.state.branchId+':') || !here || here.region.id!==this.state.player.region ||
      !inReach(this.state.player,here.place) || answerFor(this.state,this.catalog,inquiry.subjectEventId,inquiry.personId)) return;
    return this.logInquiry('你在原地等回音。',{kind:'news_wait_started',targetIds:[inquiry.personId],
      causeEventIds:[inquiry.id],payload:{inquiryId:inquiry.id,beganAt}});
  }
  endNewsWait(inquiry:Inquiry,waitId:string,durationMs:number,endedAt:number,reason:WaitEnd) {
    if(!waitId.startsWith(this.state.branchId+':') || !inquiry.id.startsWith(this.state.branchId+':')) return;
    this.logInquiry('这次等候结束。',{kind:'news_wait_ended',targetIds:[inquiry.personId],
      causeEventIds:[waitId],payload:{waitId,durationMs,endedAt,reason}});
  }
  hearTopic(personId:string,topicId:string) {
    const person=this.catalog.locate(personId);
    if(!person || person.region.id!==this.state.player.region || !inReach(this.state.player,person.place) || this.state.readTopics?.[topicId]) return;
    const topic=topicsAt(this.state,this.catalog,person.place).find(t=>t.topicId===topicId);
    if(!topic) return;
    const next=structuredClone(this.state),e=topic.episode;
    (next.readTopics ??= {})[topicId]=true;
    if(e && topic.condition==='choice' && topic.node?.reading) {
      const document=topic.node.reading;
      rememberReading(next,{
        id:'episode:document:'+topicId,sourceId:personId,title:document.title,
        category:'document',body:[...document.paragraphs]
      },e.ref.contentHash);
    }
    if(e && topic.node) this.record(next,'find','在'+person.place.name+'处听说「'+e.region.name+'」。',{
      kind:'opportunity_seen',targetIds:[personId,e.region.id],causeEventIds:topic.sourceEventIds,
      payload:{contentHash:e.ref.contentHash,opportunityId:e.region.id,nodeId:topic.node.id}});
    // Meeting the newcomer completes the local objective without spending a turn.
    else this.commit(next,topic.condition==='arrival'?'action':'setting');
  }
  refuseOpportunity(regionId: string, nodeId: string, personId: string): Result {
    const e = experiences(this.state,this.catalog).find(e => e.region.id === regionId);
    const at = this.catalog.locate(personId);
    const pending=Object.values(this.state.promiseLedger ?? {}).some(p=>p.regionId===regionId &&
      p.state==='deferred' && p.defer?.nextStepNodeId===nodeId && p.revisitRefs.includes(personId));
    const early=!!e?.node && e.node.id===nodeId &&
      (personId===e.episode.anchor || personId===(e.node.on==='work'?workPlace(e.node.at):eventPlace(e.region,e.node.at)));
    if (!e || (!pending && !early) || !at || at.region.id !== this.state.player.region || !inReach(this.state.player,at.place))
      return fail('先到现场说清自己的打算。');
    const next=structuredClone(this.state);
    abandonPromises(next,regionId,eventIdAt(next,next.eventSeq+1));
    delete next.trialNotes?.[regionId];
    return this.record(next,'quest','你决定不再参与「' + e.region.name + '」。',
      {kind:'opportunity_declined',targetIds:[regionId,personId],payload:{contentHash:e.ref.contentHash,opportunityId:regionId,nodeId}});
  }
  // Partial inputs only resume a local puzzle. They are never evidence for
  // an author, a quest choice or a reward. decide() replays the final proof.
  trialProgress(id:string,nodeId:string) {
    const s=this.state,r=this.catalog.all[id],memo=s.trialNotes?.[id];
    if(!memo || !r?.episode || r.contentHash!==memo.hash || memo.node!==nodeId)return;
    const {node}=episodeState(r.episode,s.decisions?.[id]);
    const kind=fieldTrial(r.episode,node);
    if(node?.id===nodeId && kind && validTrialMoves(kind,memo.moves))return memo.moves.slice();
  }
  noteTrial(id:string,nodeId:string,hash:string|undefined,moves:readonly number[]) {
    const s=this.state,r=this.catalog.all[id];
    if(!hash || !r?.episode || r.contentHash!==hash || !s.activePackages.some(p=>p.regionId===id && p.contentHash===hash)) return false;
    const {node}=episodeState(r.episode,s.decisions?.[id]);
    const kind=fieldTrial(r.episode,node);
    if(!kind || node?.id!==nodeId || node.on!=='choice' || episodeChoiceProblem(s,this.catalog,r,node,0) ||
       !validTrialMoves(kind,moves) || Object.values(s.experienceLedger??{}).some(e=>e.regionId===id && e.state==='declined'))return false;
    const trialNotes={...s.trialNotes};
    if(moves.length)trialNotes[id]={node:node.id,hash,moves:moves.slice()};
    else delete trialNotes[id];
    return this.commit({...s,trialNotes},'setting');
  }
  nightLetter(key:LetterKey):Result {
    const next=structuredClone(this.state),r=this.catalog.get(next.player.region),spot=oldKe(next,r);
    const person=spot&&this.catalog.locate(spot.ke);
    if(!person||!inReach(next.player,person.place))return fail('先回原来那家店，走到老柯身边。');
    const answer=recordLetter(next,r,key);
    if(!answer)return fail('还没有这条消息，或已经做过这件事。');
    return this.record(next,'quest',answer.text,{kind:'night_letter',targetIds:[answer.proof.ke,r.id],causeEventIds:answer.causes,
      payload:{key:answer.key,hash:answer.proof.hash}});
  }
  fieldAction(at:FieldAt,key:string,hash:string,revision:number,duration?:number):Result {
    const s=this.state,r=this.catalog.get(s.player.region);
    if(hash!==r.contentHash||revision!==(s.fields?.[hash]?.count??0))return fail('手记已更新，请在原地重读。');
    let changed;
    try{changed=addInput(s,r,at,key,duration);}catch(error){return fail(error instanceof Error?error.message:'这一步不属于现在的现场。');}
    if(!changed)return fail('请先走到设施旁。');
    const {q,row}=changed;
    if(q.result&&q.index!==undefined){
      row.result=q.result;row.eventId=eventIdAt(s,s.eventSeq+1);
      return this.commitDecision(r.id,'field-'+row.kind,q.index,hash,undefined,undefined,row);
    }
    const next=structuredClone(s);(next.fields??={})[hash]=row;
    return this.commit(next,'setting')?ok(q.text):fail('请稍后再试。');
  }
  fieldBeat(key:string,hash:string,revision:number,duration:number):Result {
    return this.fieldAction('floor',key,hash,revision,duration);
  }
  decide(id: string, node: string, index: number, expectedHash?:string, moves?:readonly number[],practice?:Practice): Result {
    return this.commitDecision(id,node,index,expectedHash,moves,practice);
  }
  private commitDecision(id:string,node:string,index:number,expectedHash?:string,moves?:readonly number[],practice?:Practice,row?:FieldRecord):Result{
    const next = structuredClone(this.state);
    if(expectedHash&&row)(next.fields??={})[expectedHash]=row;
    let result;
    try { result = playerChoice(next,this.catalog,id,node,index,expectedHash,moves); }
    catch(error) {if(error instanceof PatchConflict) return fail(error.message); throw error;}
    if(!result) return fail('这项选择现在无法实行，请看看现场和行囊。');
    delete next.trialNotes?.[id];
    const pack=next.activePackages.find(ref=>ref.regionId===id);
    const text=result.receipt ? fixtureReceiptText(result.receipt) : result.choice.outcome;
    const reading=pack && rememberReading(next,{
      id:'episode:outcome:'+eventIdAt(next,next.eventSeq+1),sourceId:result.targets[1] ?? id,
      title:this.catalog.get(id).name+' · '+result.choice.label,
      category:'outcome',body:result.choice.flavor?[text,result.choice.flavor]:[text]
    },pack.contentHash);
    if (!this.commit(next, 'action', 'change', text, {
      kind: 'choice_committed',causeEventIds:[...result.causes,...(row&&this.catalog.get(id).episode?.field?.source?[this.catalog.get(id).episode!.field!.source!.eventId]:[])], payload: { opportunityId: id, nodeId: node, option: index,
        ...(row&&{field:{kind:row.kind,result:row.result!,hash:expectedHash!}}),
        step:this.state.decisions?.[id]?.length ?? 0, terminal:!result.choice.next,...(practice && {practice}),
        ...(result.receipt && {fixtureReceipt:result.receipt}) }, targetIds:result.targets
    }, result.catalog))
      return fail('这项选择现在无法实行，请看看现场和行囊。');
    return {...ok(text),reading};
  }
  leavePostcard(placeId:string,expectedHash:string,moves:readonly number[],practice:Practice):Result {
    const site=atStudio(this.state,this.catalog,placeId);
    if(!site || site.hash!==expectedHash || site.record)return fail('再到原地看看，纸张可能已经收好了。');
    const stamp=takeImprint(site,moves),card=printCard(stamp);
    if(!card || !practice.handsOn || practice.steps<moves.length || !['manual','assisted'].includes(practice.mode))
      return fail('还有几笔没落下。');
    const next=structuredClone(this.state);
    const reading=rememberReading(next,{id:site.id,sourceId:placeId,category:'document',
      title:'海边小笺 · '+card.title,body:card.body,postcard:stamp},site.hash);
    const text='把《'+card.title+'》夹进了《河岸行记》。';
    if(!this.commit(next,'action','find',text,{kind:'postcard_printed',targetIds:[site.region,placeId],
      causeEventIds:[site.trigger],payload:{region:site.region,contentHash:site.hash,postcard:stamp,
        practice:{...practice,kind:'card-'+site.stop}}}))return fail('纸张没收好，请再试一次。');
    return {...ok(text),reading};
  }
  takePassage(id: string): Result {
    if(id===vale.id) {
      const p=this.state.player,trail=this.catalog.locate(vale.trail);
      if(!this.state.whitebriar?.victory || !trail || p.region!==trail.region.id || !inReach(p,trail.place)) return fail('先去断旗关南墙的小羊铃旁。');
      const next=structuredClone(this.state),catalog=revealVale(this.catalog);
      if(!next.whitebriar!.vale) {
        next.whitebriar!.vale={entered:eventIdAt(next,next.eventSeq+1),tune:[]};
        installEncounters(next.encounters,valley);
      }
      return this.arrive(next,id,valeArrival,vale.road,catalog);
    }
    this.onDeparture?.(id,'passage');
    const region = this.catalog.all[id], episode = region?.episode;
    if(this.state.whitebriar && episode?.anchor===white.gate && !canTravel(this.state)) return fail('旧王的禁令仍锁着关门。');
    if (episode?.route) return fail('这段路要从地图上的路口步行进入。');
    if (!episode?.site || !region.episodeSpawn || !episodeState(episode, this.state.decisions?.[id]).open)
      return fail('这条路还没打开。');
    const retained=revisitablePassage(this.catalog,id);
    if(retained) return fail('从'+retained.source.name+'的路牌走去'+region.name+'。');
    const entrance = this.catalog.locate(this.catalog.connections[id+'/passage']?.ends[0].id??episode.anchor), p = this.state.player;
    if (!entrance || entrance.region.id !== p.region || !inReach(p,entrance.place)) return fail('先走到入口旁。');
    const depart=gateDeparture(this.state,region);
    if(depart) {
      const choice=this.decide(id,depart.node,depart.index,region.contentHash);
      if(!choice.ok) return choice;
      const arrival=this.arrive(structuredClone(this.state),id,region.episodeSpawn);
      return arrival.ok ? ok(choice.text) : arrival;
    }
    return this.arrive(structuredClone(this.state), id, region.episodeSpawn);
  }
  storyLeads(): StoryLead[] {
    const s = this.state;
    const leads: StoryLead[] = [];
    if(s.whitebriar?.destination) leads.push({origin:white.village,place:whitePlaceNames.village,speaker:'引路人伊芙',detail:s.whitebriar.destination.words,choice:'custom'});
    if (s.elderLead)
      leads.push({
        origin: 'town',
        place: '河岸镇',
        speaker: '桑婆婆',
        detail: elderDetail(s.elderLead),
        choice: typeof s.elderLead === 'string' ? s.elderLead : 'custom'
      });
    for (const ref of s.activePackages) {
      if (!s.errands?.[ref.regionId]) continue;
      const lead = this.leadFrom(ref.regionId);
      if (lead) leads.push(lead);
    }
    return leads;
  }
  leadFrom(id: string): StoryLead | undefined {
    const region = this.catalog.get(id),
      quest = sceneErrand(region,this.catalog),
      progress = this.state.errands?.[id];
    if (quest && progress)
      return {
        origin: region.id,
        place: region.name,
        speaker: quest.giver.name,
        detail: quest.onward,
        after: {
          title: quest.title, task: quest.task, returnTo: quest.returnTo, action: quest.action, progress,
          ...(progress !== 'active' && { finding: quest.finding })
        }
      };
  }
  private nearOpeningSpeaker(at:string) {
    const p=this.state.player,spot=this.catalog.locate(at);
    return spot && spot.region.id===p.region && inReach(p,spot.place);
  }
  greetOpeningTraveler() {
    const s=this.state,w=s.whitebriar;
    if(!w || w.alarm || w.destination || w.interview?.greeted || w.interview?.draft || s.player.region!==white.village) return false;
    const next=structuredClone(s);
    (next.whitebriar!.interview ??= {version:1}).greeted=true;
    return this.commit(next,'setting');
  }
  saveOpeningWords(at:string,text:string) {
    const s=this.state,w=s.whitebriar,draft=w?.interview?.draft;
    if(!w || !hasOpeningInterview(w,at,s.activePackages) || !this.nearOpeningSpeaker(at) || draft?.step!=='own' ||
      draft.text===text || text.length>openingAnswerLimit(draft)) return;
    this.commit({...s,whitebriar:{...w,interview:{...w.interview!,draft:{...draft,text}}}},'setting');
  }
  answerOpening(at:string,command:string,raw=''):Result {
    const s=this.state,w=s.whitebriar;
    if(!w || w.destination || w.interview?.farewell || !this.nearOpeningSpeaker(at) || !hasOpeningInterview(w,at,s.activePackages))
      return fail('现在不能写第一站的路引。');
    const draft=w.interview?.draft;
    if(command==='confirm') return draft?.step==='review'?this.chooseFirstStop(draft.words):fail('先让伊芙核对路引。');
    if(command==='defer') return this.whiteAction('later',at);
    const next=structuredClone(s),interview=next.whitebriar!.interview ??= {version:1};
    if(command==='restart') delete interview.draft;
    else {
      const response=nextOpeningDraft(draft,command,raw);
      if(!response) return fail(draft?.step==='own' && command.startsWith('answer')?
        (raw.length>=openingAnswerLimit(draft)-2 && command!=='answer'?'请给另一句话留几个字，或直接核对你写好的路引。':
          '请写 2 到 '+openingAnswerLimit(draft)+' 个字。'):'请先选眼下这一步的回答。');
      interview.draft=response;
    }
    this.commit(next,'setting');
    return ok('');
  }
  caravan(action:'join'|'defend'):Result{
    const s=this.state,w=s.whitebriar;
    if(!w?.destination||!this.nearOpeningSpeaker(white.ivy)||w.alarm||s.caravan)return fail('先向伊芙确认路引。');
    if(action==='defend'){
      const next=structuredClone(s);next.caravan='defend';return this.finishWhite(next,soundAlarm(next),true);
    }
    if(action!=='join')return fail('这不是商队的路。');
    const next=structuredClone(s);next.caravan='join';next.caravanEvent=eventIdAt(s,s.eventSeq+1);
    if(next.whitebriar?.interview)delete next.whitebriar.interview.farewell;
    const text='伊芙替你留了座。路通以后，回到她身边就能出发。';
    if(!this.commit(next,'action','quest',text,{kind:'caravan_joined',causeEventIds:[w.destination.eventId],
      targetIds:[white.ivy],payload:{destination:w.destination.eventId}},caravanRoutes({...next,eventSeq:next.eventSeq+1},this.catalog)))return fail('再问问伊芙。');
    return ok(text);
  }
  finishOpeningConversation(at:string,defend=true):Result {
    const s=this.state,w=s.whitebriar;
    if(!w?.interview?.farewell) return ok('');
    if(!hasOpeningInterview(w,at,s.activePackages) || !this.nearOpeningSpeaker(at)) return fail('先走到跟前。');
    const next=structuredClone(s);
    if(!w.alarm&&defend) return this.finishWhite(next,soundAlarm(next),true);
    delete next.whitebriar!.interview!.farewell;
    this.commit(next,'setting');
    return ok('');
  }
  chooseFirstStop(raw:string):Result {
    const s=this.state,w=s.whitebriar,words=raw.trim();
    if(w?.destination) return fail('已经写好了第一站。想换个去处，可以改写路引。');
    const current=currentChapter(s);
    if(current?.kind==='chapter' || current?.result) return fail('新的旅程目标记在行纪里。');
    if(s.activePackages.some(p=>p.anchorId===white.gate)) return fail('路引上的第一站已经可以到访，新的选择就在那边。');
    if(!w || w.alarm && !villageClear(w) || ![white.ivy,white.gate].some(id=>{
      return this.nearOpeningSpeaker(id) && (id===white.ivy || !!w.victory);
    })) return fail('到村里当面告诉伊芙。村口遇袭时，先赶走残甲兵。');
    return this.recordDestination(words,false);
  }
  get canChangeDestination() {
    const {whitebriar,elderLead}=this.state;
    return whitebriar ? villageClear(whitebriar) || !!whitebriar.destination : !!elderLead;
  }
  changeDestination(raw:string,jobId?:string):Result {
    const {whitebriar,elderLead}=this.state,words=raw.trim();
    if (!this.canChangeDestination)
      return fail(whitebriar ? '村口安全以后就能改写路引。' : '先到河岸镇告诉桑婆婆想去哪里。');
    if(whitebriar) {
      const chapter=currentChapter(this.state);
      if(chapter?.result) return this.beginChapter(words,undefined,jobId);
      const chapterSites=chapter && new Set(chapterRegions(this.state,this.catalog,chapter).map(r=>r.id));
      if(chapterSites && (this.state.facts.visited.some(id=>chapterSites.has(id)) ||
        Object.values(this.state.experienceLedger ?? {}).some(e=>chapterSites.has(e.regionId) && e.state!=='encountered')))
        return fail('行纪里还有当前目标。先办完这件事，或在行纪里选择放下。');
      if(chapter?.kind==='chapter') return this.beginChapter(words,undefined,jobId,true);
      return this.recordDestination(words,true,jobId);
    }
    const reply=elderReply.safeParse(elderLead && elderDetail(elderLead)===words ? elderLead : {words});
    if(!reply.success) return fail('用 2 到 100 个字写下去处和打算。');
    return this.recordElderDestination(reply.data,true,jobId);
  }
  private recordDestination(words:string,redirect:boolean,jobId?:string):Result {
    const s=this.state;
    if(!openingWords.safeParse(words).success) return fail('用 2 到 100 个字写下去处和打算。');
    const next=structuredClone(s),eventId=eventIdAt(next,next.eventSeq+1);
    const w=next.whitebriar!;
    if(redirect) {
      this.setGenerationControl(next,false,jobId);
      this.clearUpcomingBinding(next);
    }
    else (w.interview ??= {version:1}).farewell=true;
    const draft=w.interview?.draft;
    const inputSource=redirect?'free':draft?.step==='review'?(draft.previous.step==='detail'?'suggested':'free'):undefined;
    if(w.interview) delete w.interview.draft;
    w.firstDestination ??= w.destination ?? {words,eventId};
    w.destination={words,eventId};
    rememberOpeningLesson(next,'wish');
    (next.intentEvents ??= {})[white.ivy]=eventId;
    const previous=currentChapter(s);
    const chapter={rootEventId:previous?.rootEventId ?? eventId,intentEventId:eventId,goal:words,
      kind:'opening' as const,anchorId:white.gate,sourceRegion:white.pass,profile:s.productionProfile ?? 'standard'};
    this.saveChapter(next,chapter,!!previous);
    const reading=rememberReading(next,{id:'white:destination:'+eventId, sourceId:white.ivy, title:'第一站的路引',
      category:'decision',body:['路引上写下了你的去处：「'+words+'」。',
        '等路引准备好，再到断旗关出发。']});
    const result=this.record(next,'quest',words,{kind:'intent_expressed',targetIds:[white.ivy],
      payload:{words,...(inputSource && {inputSource}),chapter:this.chapterIntent(chapter)}});
    return result.ok ? {...result,reading} : result;
  }
  setProductionProfile(profile:'standard'|'large') {
    if(profile!==(this.state.productionProfile ?? 'standard')) this.commit({...this.state,productionProfile:profile},'action');
  }
  readOpeningLesson(id:OpeningLesson,page:number,finished=false) {
    const next=structuredClone(this.state);
    if(rememberOpeningLesson(next,id,page,finished)) this.commit(next,'action');
  }
  private chapterIntent({rootEventId,kind,anchorId,sourceRegion,profile}:JourneyChapter) {
    return {rootEventId,kind,anchorId,sourceRegion,profile};
  }
  private saveChapter(next:World,chapter:JourneyChapter,replace:boolean) {
    const chapters=next.chapters ??= [];
    if(replace) {
      const before=chapters.pop() ?? currentChapter(this.state);
      if(before) {
        const seen=[...new Set([...(before.goalHistory ?? []),before.goal])]
          .filter(goal=>normalizeChapterGoal(goal)!==normalizeChapterGoal(chapter.goal));
        if(seen.length) chapter.goalHistory=seen;
      }
    }
    chapters.push(chapter);
    (next.intentEvents ??= {})[chapterIntentActor]=chapter.intentEventId;
  }
  noteInvitation(trigger:string,state:'seen'|'later'|'refused'):Result {
    const s=this.state,invite=chapterInvitation(s,this.catalog,trigger);
    if(!openOffer(invite))return fail('这张路条已经收起了。');
    if(invite.record?.state===state || state==='seen' && invite.record)return ok('这件事记在手记里。');
    if(state!=='seen' && !invite.record)return fail('你还没有见过这张路条。');
    const next=structuredClone(s);
    answerInvitation(next,invite,state,eventIdAt(s,s.eventSeq+1));
    const text=state==='seen'?'你注意到一张路条。':state==='later'?'先忙眼前的事。想再看看时，翻到手记的下一站。':'这趟就不去了。';
    return this.record(next,'quest',text,{kind:'invitation_changed',targetIds:[invite.link.issuerId],
      causeEventIds:[invite.record?.seenEventId??trigger],payload:{...invite.link,state}},state==='seen'?'ambient':'action');
  }
  leaveTrip():Result {
    const next=structuredClone(this.state),trip=next.shortTrip;
    if(trip?.state!=='active')return fail('这趟同行已经结束。');
    const detail=endTrip(next,trip,'withdrawn');
    return this.record(next,'quest','你向同伴告别了。路过的地方仍然可以回访。',detail);
  }
  acceptInvitation(trigger:string,jobId?:string,follow=false):Result {
    const s=this.state,invite=chapterInvitation(s,this.catalog,trigger);
    if(invite?.record?.state==='accepted')return ok('这份打算已记在手记里。');
    if(!openOffer(invite)||!invite.record)return fail('请先看清这张路条。');
    const chapter=currentChapter(s)!;
    if(s.upcomingPlan?.parentChapterRoot===chapter.rootEventId && ['queued','binding'].includes(s.upcomingPlan.status))
      return fail('已有一份路引。可以在手记里撤回后再选。');
    if(follow && (!invite.trip || !this.allowTrips || s.shortTrip?.state==='active'))return fail('这次只能先约一站。');
    if(chapter.result)return this.beginChapter(invite.lead.words,undefined,jobId,false,invite.lead.anchorId,trigger,follow);
    return this.reserveUpcomingPlan(invite.lead.words,invite.lead.anchorId,'accepted-early-lead',trigger,follow);
  }
  reserveUpcomingPlan(raw:string,anchorId?:string,source:z.infer<typeof upcomingPlanSource>='explicit-player',trigger?:string,follow=false):Result {
    const s=this.state,chapter=currentChapter(s),previous=s.upcomingPlan;
    if(!chapter || !s.whitebriar) return fail('先在行纪里定下当前旅程的目标。');
    const parsed=chapterGoal.safeParse(raw);
    if(!parsed.success || !upcomingPlanSource.safeParse(source).success) return fail('用 2 到 100 个字写下去处和打算。');
    if(chapter.result) return fail('这段旅程已经结束，请直接定下新目标。');
    const invite=source==='accepted-early-lead'?chapterInvitation(s,this.catalog,trigger):undefined;
    if(follow && (!this.allowTrips||!invite?.trip||!invite.record||s.shortTrip?.state==='active'))return fail('这次只能先约一站。');
    if(source==='accepted-early-lead') {
      const lead=trigger?(openOffer(invite)?invite.lead:undefined):chapterEarlyLead(s,this.catalog);
      if(!lead || lead.words!==parsed.data || lead.anchorId!==anchorId) return fail('现场还没有这条路引。');
    }
    const words=parsed.data,normalized=normalizeChapterGoal(words);
    if((s.chapters ?? [chapter]).some(old=>[old.goal,...(old.goalHistory ?? [])].some(goal=>normalizeChapterGoal(goal)===normalized)))
      return fail('这个目标已经记在行纪里。可以写下另一个去处。');
    const spot=chapterStartPlace(s,this.catalog,words,anchorId);
    if(!spot) return fail('先找一个可以抵达的出发地点。');
    const sameParent=previous?.parentChapterRoot===chapter.rootEventId && previous.parentIntentEventId===chapter.intentEventId;
    if(sameParent && (previous.status==='queued' || previous.status==='binding') && previous.anchorId===spot.place.id &&
      normalizeChapterGoal(previous.words)===normalized) return ok('这份打算已记在行纪里。');
    const next=structuredClone(s),selectedAtEventId=eventIdAt(s,s.eventSeq+1);
    const plan:UpcomingPlan={planId:sameParent?previous.planId:crypto.randomUUID(),branchId:s.branchId,
      parentChapterRoot:chapter.rootEventId,parentIntentEventId:chapter.intentEventId,
      selectedAtEventId,revision:sameParent?previous.revision+1:1,words,source,
      anchorId:spot.place.id,sourceRegion:spot.region.id,status:'queued',profile:s.productionProfile ?? 'standard'};
    next.upcomingPlan=plan;
    if(invite)answerInvitation(next,invite,'accepted',selectedAtEventId);
    const consent=follow&&invite?consentFor(next,invite,selectedAtEventId):undefined;
    if(!next.chapters?.length) this.saveChapter(next,structuredClone(chapter),false);
    (next.intentEvents ??= {})[upcomingIntentActor]=selectedAtEventId;
    return this.record(next,'quest',consent?'约好同行两站，到'+consent.through+'为止。先忙完眼前的事。':'你记下了下一站的打算。'+words,{kind:'upcoming_plan_selected',targetIds:[plan.anchorId],
      causeEventIds:[chapter.intentEventId,...(sameParent?[previous.selectedAtEventId]:[]),...(invite?.record?[invite.record.seenEventId]:[])],
      payload:{...upcomingIdentity(plan),...(invite&&{triggerEventId:invite.link.triggerEventId}),...(consent&&{consent}),words,source,anchorId:plan.anchorId,sourceRegion:plan.sourceRegion,profile:plan.profile}});
  }
  cancelUpcomingPlan():Result {
    const s=this.state,plan=s.upcomingPlan;
    if(!plan || plan.status==='promoted' || plan.status==='cancelled') return fail('行纪里没有正在准备的下一站。');
    const next=structuredClone(s);
    this.clearUpcomingBinding(next);
    return this.record(next,'quest','你暂时收起了下一站的打算。',{kind:'upcoming_plan_cancelled',targetIds:[plan.anchorId],
      causeEventIds:[plan.selectedAtEventId],payload:{...upcomingIdentity(next.upcomingPlan!),selectedAtEventId:plan.selectedAtEventId}});
  }
  private clearUpcomingBinding(next:World) {
    const plan=next.upcomingPlan;
    if(!plan || plan.status==='promoted' || plan.status==='cancelled') return;
    plan.status='cancelled';
    plan.revision++;
    delete next.intentEvents?.[upcomingIntentActor];
  }
  restoreUpcomingBinding() {
    const next=structuredClone(this.state);
    openUpcomingBinding(next,this.catalog,this.events);
    if(next.eventSeq!==this.state.eventSeq) this.commit(next,'setting');
  }
  requestUpcomingDeparture():Result {
    const s=this.state,plan=s.upcomingPlan,chapter=currentChapter(s);
    if(!plan || !chapter?.result || plan.status!=='binding' || chapter.result.eventId!==plan.parentResultEventId || !plan.bindingEventId)
      return fail('这段旅程告一段落后，就可以准备出发。');
    if(plan.departureEventId) return ok('行纪已经记下你想出发。');
    const next=structuredClone(s);
    next.upcomingPlan!.departureEventId=eventIdAt(s,s.eventSeq+1);
    return this.record(next,'quest','你想从这里出发，去下一站。',{kind:'upcoming_plan_departure_requested',
      targetIds:[plan.bindingAnchorId!],causeEventIds:[plan.bindingEventId],
      payload:{...upcomingIdentity(plan),selectedAtEventId:plan.selectedAtEventId,
        bindingEventId:plan.bindingEventId,parentResultEventId:chapter.result.eventId}});
  }
  beginChapter(raw:string,goalIndex?:number,jobId?:string,rewrite=false,originId?:string,trigger?:string,follow=false):Result {
    const s=this.state,previous=currentChapter(s);
    if(!canTravel(s) || !previous || !rewrite && !previous.result)
      return fail('先完成当前目标，或在行纪里放下这件事。');
    const invite=trigger?chapterInvitation(s,this.catalog,trigger):undefined;
    if(follow && (!this.allowTrips||!invite?.trip||!invite.record||s.shortTrip?.state==='active'))return fail('这次只能先约一站。');
    if(trigger && (rewrite || goalIndex!==undefined || !openOffer(invite)||!invite.record ||
        invite.lead.words!==raw || invite.lead.anchorId!==originId))return fail('这张路条已经不适用了。');
    const offer=goalIndex===undefined?undefined:previous.result?.nextGoals?.[goalIndex];
    if(goalIndex!==undefined && (!offer || previous.refusedGoals?.includes(goalIndex))) return fail('这条建议已经收起。');
    const parsed=chapterGoal.safeParse(offer?.words ?? raw);
    if(!parsed.success) return fail('用 2 到 100 个字写下去处和打算。');
    if(!rewrite && (s.chapters ?? [previous]).some(chapter=>[chapter.goal,...(chapter.goalHistory ?? [])]
      .some(goal=>normalizeChapterGoal(goal)===normalizeChapterGoal(parsed.data))))
      return fail('这件事已经记在行纪里。换一个目标，或回到原来的地点。');
    const spot=chapterStartPlace(s,this.catalog,parsed.data,offer?.anchorId ?? (rewrite?previous.anchorId:originId));
    if(!spot) return fail('先到一个可以交谈或查看告示的地方。');
    const next=structuredClone(s),eventId=eventIdAt(next,next.eventSeq+1);
    const chapter={rootEventId:rewrite?previous.rootEventId:eventId,intentEventId:eventId,goal:parsed.data,
      kind:'chapter' as const,anchorId:spot.place.id,sourceRegion:spot.region.id,profile:s.productionProfile ?? 'standard'};
    this.setGenerationControl(next,false,jobId);
    this.clearUpcomingBinding(next);
    if(invite)answerInvitation(next,invite,'accepted',eventId);
    const consent=follow&&invite?consentFor(next,invite,eventId):undefined;
    this.saveChapter(next,chapter,rewrite);
    return this.record(next,'quest','你定下了新的旅程目标。'+parsed.data,
      {kind:'intent_expressed',targetIds:[spot.place.id],
        causeEventIds:previous.result?[previous.result.eventId,...(invite?.record?[invite.record.seenEventId]:[])]:[previous.rootEventId],
        payload:{...(trigger&&{triggerEventId:trigger}),...(consent&&{consent}),words:parsed.data,inputSource:offer||invite?'suggested':'free',chapter:this.chapterIntent(chapter)}});
  }
  chapterDecision(decision:'abandon'|'decline',goalIndex?:number):Result {
    const s=this.state,chapter=currentChapter(s);
    if(!chapter) return fail('行纪里还没有旅程目标。');
    const next=structuredClone(s),eventId=eventIdAt(next,next.eventSeq+1);
    const chapters=next.chapters ??= [structuredClone(chapter)];
    const saved=chapters[chapters.length-1];
    if(decision==='decline') {
      if(goalIndex===undefined || !chapter.result?.nextGoals?.[goalIndex] || chapter.refusedGoals?.includes(goalIndex))
        return fail('这条建议已经收起。');
      (saved.refusedGoals ??= []).push(goalIndex);
      return this.record(next,'quest','你暂时不接这个新目标。',
        {kind:'chapter_transition',targetIds:[chapter.result.nextGoals[goalIndex].anchorId],causeEventIds:[chapter.result.eventId],
          payload:{rootEventId:chapter.rootEventId,state:'goal_declined',goalIndex}});
    }
    if(chapter.result) return fail('这段旅程已经告一段落。');
    const text='你决定放下这个旅程目标。已经答应的事仍记在行纪里。';
    saved.result={state:'abandoned',eventId,text};
    (next.intentEvents ??= {})[chapterIntentActor]=eventId;
    return this.record(next,'quest',text,{kind:'chapter_transition',targetIds:[chapter.anchorId],causeEventIds:[chapter.intentEventId],
      payload:{rootEventId:chapter.rootEventId,state:'abandoned'}});
  }
  private finishWhite(next:World,result:WhiteResult,ambient=false):Result {
    if(!result.changed && !result.presentation?.length) return fail(result.text);
    let catalog=this.catalog;
    if(next.whitebriar?.victory && !this.state.whitebriar?.victory) {
      catalog=new RegionCatalog({...catalog.all,[white.pass]:openBannerPass(catalog.get(white.pass))},catalog.connections);
    }
    if(result.presentation?.some(event=>event.kind==='attack' && event.attackKind==='soldier_slash' && event.phase==='telegraph' && event.sourceId!==white.rowan))
      rememberOpeningLesson(next,'danger');
    if(next.whitebriar) catalog=caravanRoutes(next,syncWhitePlaces(catalog,next.whitebriar));
    this.commit(next,ambient?(result.detail?'ambient':'enemy'):'action',result.category,result.text,result.detail,catalog,result.presentation);
    return result.changed ? ok(result.text) : fail(result.text);
  }
  whiteAction(action:WhiteAction,at=''):Result {
    if(!this.state.whitebriar) return fail('这件事不在这里。');
    if(action!=='use') {
      const place=this.catalog.locate(at);
      if(!place || place.region.id!==this.state.player.region || !inReach(this.state.player,place.place)) return fail('先走到跟前。');
    }
    const next=structuredClone(this.state);
    const valleyAction=valeAction.safeParse(action);
    const outcome=valleyAction.success?playVale(next,valleyAction.data,at,this.catalog):openingAction(next,action,at);
    if(outcome.changed && action==='sword') rememberOpeningLesson(next,'alarm');
    if(outcome.changed && action==='later') rememberOpeningLesson(next,'wish');
    const reading=outcome.changed ? rememberWhiteReading(next,action,at,outcome.text) : undefined;
    const result=this.finishWhite(next,outcome);
    return result.ok && reading ? {...result,reading} : result;
  }
  chooseElder(choice: ElderReply, revising = false): Result {
    if (!this.near('elder')) return fail('先走到桑婆婆旁边。');
    if (this.state.elderLead && !revising) return fail('婆婆已经记住了你上回的打算。');
    const reply = elderReply.safeParse(choice);
    if (!reply.success) return fail('跟婆婆说说你的打算，写 2 到 100 个字就好。');
    if (this.state.elderLead && elderDetail(this.state.elderLead) === elderDetail(reply.data))
      return fail('婆婆已经记住了这个打算。');
    return this.recordElderDestination(reply.data,false);
  }
  private recordElderDestination(reply:ElderReply,redirect:boolean,jobId?:string):Result {
    const next = structuredClone(this.state);
    if(redirect) this.setGenerationControl(next,false,jobId);
    next.elderLead=reply;
    (next.intentEvents ??= {})[river.elder]=eventIdAt(next,next.eventSeq+1);
    const words=elderDetail(reply);
    return this.record(next, 'quest', words, {
      kind: 'intent_expressed', targetIds: [river.elder], payload: {words}
    });
  }
  writeLetter(words: string, retryOf?: string): Result {
    const intent = words.trim();
    if (!this.near('ferryman') || intent.length < 2 || intent.length > 140) return fail('请在渡口把口信交给阿芦，写 2 到 140 个字。');
    const next = structuredClone(this.state);
    (next.intentEvents ??= {})[FERRY_DOCK] = next.branchId + ':' + (next.eventSeq + 1);
    return this.record(next, 'quest', '托阿芦捎话：' + intent, {
      kind:'intent_expressed',targetIds:[FERRY_DOCK],payload:{words:intent, ...(retryOf && {retryOf})}
    });
  }
  takeErrand(id=this.state.player.region): Result {
    const s = this.state,
      region = this.catalog.all[id],
      q = offerableErrand(s,this.catalog,id),
      giver = q && this.catalog.locate(q.giver.id);
    if (!q || !giver || giver.region.id!==s.player.region || distance(s.player,giver.place)!==1)
      return fail('先和托付这件事的人说话。');
    const next = structuredClone(s);
    const alreadyGathered = q.task === 'gather' && s.entities.harvested.includes(q.objective.id);
    (next.errands ??= {})[region.id] = alreadyGathered ? 'found' : 'active';
    return this.record(
      next,
      'quest',
      '在' + region.name + '接下「' + q.title + '」。' + (alreadyGathered ? q.finding : q.action + '。'),
      { kind: 'quest_transition', targetIds: [q.giver.id], payload: { questId: region.id, stage: 'accepted' } }
    );
  }
  reportErrand(origin: string, placeId: string): Result {
    const s = this.state;
    const q = reportableErrand(s,this.catalog,origin);
    if (!q)
      return fail('还没有可以带回的消息。');
    if (
      q.receiver.id !== placeId ||
      !this.catalog.get(s.player.region).places.some((p) => p.id === placeId && distance(s.player, p) === 1)
    )
      return fail('这句话得当面带给收信人。');
    const next = structuredClone(s);
    next.errands![origin] = 'done';
    next.player.gold += 2;
    return this.record(next, 'quest', '向' + q.receiver.name + '交付「' + q.title + '」，收到 2 金币。',
      { kind: 'quest_transition', targetIds: [q.receiver.id], payload: { questId: origin, stage: 'completed' } });
  }
  private near(kind: Place['kind']) {
    return this.catalog
      .get(this.state.player.region)
      .places.some((p) => p.kind === kind && distance(p, this.state.player) === 1);
  }
  ferryCrew() {
    const region = this.catalog.get(this.state.player.region);
    if (region.id === 'town') return region.places.find(p => p.id === FERRY_DOCK);
    if (region.ferrySpawn) return region.places.find(p => p.id === region.story?.giverId) ??
      region.places.find(p => p.ferryService && !p.visitor);
  }
  boardFerry(regionId: string): Result {
    const crew = this.ferryCrew();
    if (!crew || distance(this.state.player, crew) !== 1) return fail('先到船工身旁。');
    if (
      regionId === this.state.player.region ||
      !this.state.activePackages.some((p) => p.regionId === regionId && p.anchorId === FERRY_DOCK)
    )
      return fail('这趟船没有通往所选地点。');
    const region = this.catalog.get(regionId);
    if (!region.ferrySpawn) return fail('目的地尚未通船。');
    this.onDeparture?.(regionId,'ferry');
    return this.arrive(structuredClone(this.state), regionId, region.ferrySpawn);
  }
  private arrive(next: World, region: string, arrival: Point, connectionId?:string, catalog=this.catalog) {
    for(const foe of localEncounters(next)) clearEncounterAttack(foe);
    if(next.whitebriar?.vale) delete next.whitebriar.vale.held;
    if(next.player.region!==region && next.abilities?.trial && !next.abilities.learned) delete next.abilities;
    Object.assign(next.player, arrival, { region });
    const firstVisit=!next.facts.visited.includes(region);
    const light=firstVisit && catalog.all[region]?.episode?.site && next.whitebriar?.wornPin==='lamp'
      ? Math.min(2,MAX_HP-next.player.hp) : 0;
    if (firstVisit) next.facts.visited.push(region);
    next.player.hp+=light;
    const road=connectionId ? catalog.connections[connectionId] : undefined;
    const openedBy=road && roadOpening(next,catalog,road);
    const firstPassage=road && openedBy && !next.firstPassages?.[road.id];
    if(firstPassage) (next.firstPassages ??= {})[road.id]=eventIdAt(next,next.eventSeq+1);
    const opening=next.whitebriar;
    if(region===white.pass && opening?.rowanAwaitingDeparture) {
      delete opening.rowanAwaitingDeparture;
      catalog=syncWhitePlaces(catalog,opening);
    }
    return this.record(next, 'travel', (road?.name?'沿'+road.name:'')+'进入' + catalog.get(region).name + '。'+
      (light?'萤灯亮起，恢复 '+light+' 点体力。':''),
      { kind: 'region_entered', targetIds: connectionId?[region,connectionId]:[region], causeEventIds:openedBy?[openedBy]:[],
        payload: { from: this.state.player.region, to: region,...(connectionId && {connectionId}),...(firstPassage && {firstPassage:true}) } },'action',[],catalog);
  }
  step(direction: Direction): boolean {
    return this.takeStep(direction,false)===true;
  }
  stepNear(direction:Direction):boolean|string {
    return this.takeStep(direction,true);
  }
  stepBlocked(target:Point) {
    const s=this.state,region=s.player.region;
    return !this.catalog.walkable(region,target) || whiteBattle(s)?.foes.some(f=>f.hp>0 && same(f,target)) ||
      localEncounters(s).some(e=>e.hp>0 && e.observation!=='friendly' && same(e,target));
  }
  useAbility(direction=this.state.player.facing):Result {
    const initial=this.state,id=availableAbility(initial),state=initial.abilities;
    if(!id || !state) return fail('还没有可用的招式。');
    if(state.cooldown) return fail('招式还在恢复。');
    if(!Object.hasOwn(dirs,direction) || this.activating) return fail('现在使不出这项招式。');
    const start={...initial.player},region=this.catalog.get(start.region),roll=id==='ability/quick-step';
    const practiceAt=state.learned?undefined:abilityPracticeAt(initial);
    if(!roll && practiceAt && distance(start,practiceAt)!==1) return fail('站到洛安旁边，再试格挡。');
    if(roll) {
      const d=dirs[direction];
      for(let count=0;count<2;count++) {
        const p=this.state.player,target={x:p.x+d.x,y:p.y+d.y};
        if(this.stepBlocked(target) || region.exits.some(exit=>same(exit,target)) ||
          region.places.some(place=>['speaker','merchant','elder','ferryman'].includes(place.kind) && same(place,target))) break;
        if(!this.takeStep(direction,false) || this.state.eventSeq!==initial.eventSeq) break;
      }
      if(same(start,this.state.player)) return fail('前面有阻挡，侧步迈不出去。');
    }
    const next=structuredClone(this.state),p=next.player,a=next.abilities!;
    a.cooldown=abilities[id].cooldown-(a.learned && next.whitebriar?.wornPin==='wind'?1:0);
    if(!roll) {
      p.facing=direction;a.brace=direction;a.braceTurns=2;
      if(practiceAt) a.practice=true;
    } else if(a.learned && p.region===white.pass && next.whitebriar && !next.whitebriar.victory) {
      const b=next.whitebriar.boss;
      if(b.targets.some(t=>same(t,start)) && !b.targets.some(t=>same(t,p))) b.lessonApplied=id;
    }
    const tile={x:p.x,y:p.y};
    const cue:CombatPresentation=roll?{kind:'quick-step',regionId:p.region,tile,from:{x:start.x,y:start.y}}:
      {kind:'brace',regionId:p.region,tile};
    this.commit(next,roll?'move':'setting',undefined,undefined,undefined,this.catalog,[cue]);
    return ok(roll?'你快速迈了 '+distance(start,p)+' 格。':'你稳住了脚。留意正面的攻击。');
  }
  mapWalkCanPass(tile:Point):boolean {
    if(same(tile,this.state.player) || !this.state.activePackages.length) return true;
    const next=structuredClone(this.state);
    Object.assign(next.player,tile);
    return this.commit(next,'move',undefined,undefined,undefined,this.catalog,[],'preview');
  }
  private takeStep(direction:Direction,mapWalk:boolean):boolean|string {
    if (this.activating) return false;
    const { player } = this.state,
      delta = dirs[direction];
    const target = { x: player.x + delta.x, y: player.y + delta.y };
    const blocked=this.stepBlocked(target);
    if (blocked && player.facing === direction) return false;
    const next = structuredClone(this.state);
    next.player.facing = direction;
    if (!blocked) Object.assign(next.player, target);
    if(next.abilities?.brace && (!blocked || player.facing!==direction)) {
      clearBrace(next);
    }
    const exit = !blocked && this.catalog.get(player.region).exits.find((e) => same(e, target));
    if(exit && mapWalk) return '已停在出口附近。';
    if(this.state.whitebriar && player.region===white.village && !blocked) {
      if(this.state.caravan!=='join'&&!this.state.whitebriar.alarm && (target.x>=18 || this.state.whitebriar.interview?.farewell)) {
        this.finishWhite(next,soundAlarm(next),true);return true;
      }
      if(exit && !villageClear(this.state.whitebriar)) return false;
    }
    if(exit)this.onDeparture?.(exit.to,'walk');
    if (exit) this.arrive(next, exit.to, exit.arrival,this.catalog.walkedRoad(player.region,exit)?.id);
    else if(!this.commit(next,'move',undefined,undefined,undefined,this.catalog,[],mapWalk?'move':undefined) && mapWalk)
      return '前面会触发任务，接下来的几步请亲自走。';
    return !blocked;
  }
  nearby(): Place | undefined {
    const p = this.state.player,
      d = dirs[p.facing];
    const choices = this.catalog.get(p.region).places.filter(o=>inReach(p,o));
    return choices.find((o) => o.x === p.x + d.x && o.y === p.y + d.y) ?? choices[0];
  }
  accept(): Result {
    const previous=this.state.quest;
    if (!this.near('elder') || (previous.stage!=='available' && previous.stage!=='declined')) return fail('先去井边和桑婆婆说话。');
    const n = structuredClone(this.state);
    n.quest = { stage:'active',eventId:eventIdAt(n,n.eventSeq+1) };
    return this.record(n, 'quest', '接下委托「取回补给」。', { kind: 'quest_transition',
      causeEventIds:previous.stage==='declined'?[previous.eventId]:[],
      targetIds: ['seed/town/elder'], payload: { questId: 'seed/supplies', stage: 'accepted' } });
  }
  declineSupplies():Result {
    const previous=this.state.quest;
    if (!this.near('elder') || (previous.stage!=='available' && previous.stage!=='active')) return fail('这时没有待答复的收麦委托。');
    const n=structuredClone(this.state);
    n.quest={stage:'declined',eventId:eventIdAt(n,n.eventSeq+1)};
    return this.record(n,'quest','告诉桑婆婆这趟不帮忙收麦。',{kind:'quest_transition',targetIds:[river.elder],
      causeEventIds:previous.stage==='active' && previous.eventId?[previous.eventId]:[],
      payload:{questId:'seed/supplies',stage:'declined'}});
  }
  resolveQuest(choice: Outcome): Result {
    const receiver=this.catalog.locate(choice==='sold'?river.merchant:river.elder), player=this.state.player;
    if (
      !receiver || receiver.region.id!==player.region || distance(receiver.place,player)!==1 ||
      this.state.quest.stage !== 'active'
    )
      return fail('这次委托无法在这里交付。');
    if (this.state.player.bag.grain < SUPPLIES) return fail('还需要备齐 3 份粮食。');
    const n = structuredClone(this.state);
    n.quest = { stage: 'complete', outcome: choice };
    if (choice !== 'kept') n.player.bag.grain -= SUPPLIES;
    if (choice === 'sold') {
      const problem=settleStall(n,'sell','grain',SUPPLIES);
      if(typeof problem==='string') return fail(problem);
      n.facts.sold += SUPPLIES;
      n.player.gold += SUPPLIES * items.grain.sell;
    }
    if (choice === 'donated') n.facts.donated += SUPPLIES;
    const label = { donated: '捐出 3 份粮食', sold: '售出 3 份粮食，获得 6 金币', kept: '留下 3 份口粮' }[
      choice
    ];
    return this.record(n, 'quest', '委托完成。' + label + '。', { kind: 'quest_transition',
      causeEventIds:this.state.quest.eventId?[this.state.quest.eventId]:[],
      targetIds: [choice === 'sold' ? 'seed/town/merchant' : 'seed/town/elder'],
      payload: { questId: 'seed/supplies', stage: 'completed', outcome: choice } });
  }
  donate(): Result {
    if (!this.near('elder') || this.state.quest.stage !== 'complete' || this.state.player.bag.grain < 1)
      return fail('背包里没有可捐出的粮食。');
    const n = structuredClone(this.state);
    n.player.bag.grain--;
    n.facts.donated++;
    return this.record(n, 'quest', '把 1 份粮食添进了镇上的粮仓。', { kind: 'supplies_given',
      targetIds: ['seed/town/elder'], payload: { item: 'grain', amount: 1 } });
  }
  soundRiver(): Result {
    const ferry=this.catalog.locate(FERRY_DOCK),player=this.state.player;
    if(!ferry || ferry.region.id!==player.region || distance(ferry.place,player)!==1) return fail('去渡口找阿芦。');
    const n = structuredClone(this.state);
    if (!n.ferryErrand) {
      n.ferryErrand = 'requested';
      return this.record(n, 'quest', '答应阿芦去北路东边的望台看看水痕。', { kind: 'quest_transition',
        targetIds: [FERRY_DOCK], payload: { questId: 'seed/watermark', stage: 'accepted' } });
    }
    if (n.ferryErrand !== 'seen')
      return fail(n.ferryErrand === 'paid' ? '阿芦已经收到了水讯。' : '先去北路东边的望台看看。');
    n.ferryErrand = 'paid';
    n.player.gold += 3;
    return this.record(n, 'quest', '告诉阿芦水已退过第二道刻痕，领到 3 金币船脚。', { kind: 'quest_transition',
      targetIds: [FERRY_DOCK], payload: { questId: 'seed/watermark', stage: 'completed' } });
  }
  trade(side: 'buy' | 'sell', item: Item, traderId?:string, quantity=1): Result {
    if(!tradeQuantity.safeParse(quantity).success) return fail('请选择货单上的数量。');
    const here = this.catalog.get(this.state.player.region);
    const atCart=traderId===white.wagon && here.id===white.village && !!this.state.whitebriar?.victory;
    const trader=here.places.find(o=>(o.kind==='merchant' || atCart && o.id===white.wagon) &&
      (!traderId || o.id===traderId) && distance(o,this.state.player)===1);
    if(!trader) return fail('请先走到货摊旁。');
    if(here.market?.merchantId===trader.id)
      return fail('请向掌柜确认当前报价。');
    const def = items[item],
      price = def[side]*quantity,
      n = structuredClone(this.state);
    if (side === 'buy') {
      if (n.player.gold < price) return fail('金币不足，这笔交易没有成交。');
      n.player.gold -= price;
      n.player.bag[item]+=quantity;
    } else {
      if (n.player.bag[item] < quantity) return fail('行囊里的' + def.name + '不足。');
      n.player.gold += price;
      n.player.bag[item]-=quantity;
      if (item === 'grain') n.facts.sold+=quantity;
    }
    const cargo=trader.id===river.merchant?settleStall(n,side,item,quantity):[];
    if(typeof cargo==='string') return fail(cargo);
    return this.record(
      n,
      'trade',
      side === 'buy'
        ? '花 ' + price + ' 金币买入 '+quantity+' '+def.unit+def.name+'。'
        : '卖出 '+quantity+' '+def.unit+def.name+'，获得 ' + price + ' 金币。',
      { kind: 'goods_traded', targetIds: [trader.id],
        causeEventIds:trader.id===river.merchant && n.player.region==='road'?freightCauses(n,cargo):[],
        payload: { side, item, amount: quantity, gold: price,...(cargo.length && {cargo}) } }
    );
  }
  stargaze(region:string,move:StarMove):Result {
    if(this.state.player.region!==region)return fail('已经离开刚才的地方。');
    const next={...this.state},result=traceStar(next,this.catalog,move);
    if(result.ok && !this.commit(next,'setting'))return fail('等站稳了再试。');
    return result;
  }
  finishSketch(species:Fish,region:string):Result {
    const s=this.state,spot=besideWater(s,this.catalog);
    if(!spot || s.player.region!==region || nextFish(s,spot.water)!==species)
      return fail('鱼群游远了，换个角度再看看。');
    const first=s.fishBook?.[species];
    const fishBook={...s.fishBook,[species]:{region:first?.region??region,seen:(first?.seen??0)+1}};
    if(!this.commit({...s,fishBook},'setting'))return fail('等站稳了再画。');
    return ok(fish[species][0]+(first?'添上了新的一笔。':'收进了《河岸行记》。'));
  }
  launchLights(slips:readonly string[],answers:readonly number[],keep:number):Result {
    const light=keepLight(this.state,this.catalog,slips,answers,keep);
    if(!light || this.activating) return fail('回到旅店，和玛菈重新对一遍灯笺吧。');
    const next=structuredClone(this.state);
    next.whitebriar!.riverLight=light;
    if(!this.commit(next,'setting'))return fail('先站稳再放灯。');
    return ok('你留下了'+lightNames[light.tone]+'。按背包里的灯可以收起它。');
  }
  turnLight():Result {
    if(!this.state.whitebriar?.riverLight || this.activating)return fail('行囊里还没有河灯。');
    const next=structuredClone(this.state),light=next.whitebriar!.riverLight!;
    light.lit=!light.lit;
    if(!this.commit(next,'setting'))return fail('先站稳再收拾行囊。');
    return ok((light.lit?'点亮':'收好')+lightNames[light.tone]+'。');
  }
  wearPin(key:string):Result {
    const id=travelPin.safeParse(key),s=this.state;
    if(!id.success || !hasPin(s,id.data) || this.activating) return fail('你还没拿到这枚旅扣。');
    const next=structuredClone(s),w=next.whitebriar!,removing=w.wornPin===id.data;
    if(removing)delete w.wornPin;
    else w.wornPin=id.data;
    this.commit(next,'setting');
    return ok((removing?'收好':'别上')+pins[id.data].name+'。');
  }
  use(item: Item): Result {
    const p = this.state.player;
    if (p.bag[item] < 1) return fail('行囊里已经没有' + items[item].name + '了。');
    if (p.hp === MAX_HP) return fail('目前体力充沛，可以留着稍后使用。');
    const n = structuredClone(this.state);
    n.player.bag[item]--;
    n.player.hp = Math.min(MAX_HP, p.hp + healingFrom(n,item));
    return this.record(n, 'rest', '使用' + items[item].name + '，恢复 ' + (n.player.hp - p.hp) + ' 点体力。',
      { kind: 'item_used', targetIds: ['player'], payload: { item, healing: n.player.hp - p.hp } });
  }
  usePrepared(id: string): Result {
    const result=preparedFood.safeParse(id);
    if (!result.success || !this.state.waterDay?.provisions?.[result.data]) return fail('行囊里没有这一份。');
    if (this.state.player.hp===MAX_HP) return fail('体力充沛，可以把这一份留着。');
    const recipe=result.data, item=preparations[recipe], next=structuredClone(this.state);
    const healing=Math.min(MAX_HP-next.player.hp,item.healing);
    next.waterDay!.provisions![recipe]--;
    next.player.hp+=healing;
    return this.record(next,'rest','用了'+item.name+'，恢复 '+healing+' 点体力。',
      {kind:'provisions_used',targetIds:['player'],payload:{recipe,healing}});
  }
  interact(placeId: string): Result {
    const s = this.state,
      obj = this.catalog.get(s.player.region).places.find((p) => p.id === placeId);
    if (!obj || !inReach(s.player,obj)) return fail('再靠近一点。');
    const n = structuredClone(s);
    const origin=s.activePackages.find(ref=>s.errands?.[ref.regionId]==='active' && this.catalog.all[ref.regionId]?.story?.objectiveId===obj.id);
    const story=origin && this.catalog.all[origin.regionId].story;
    if (origin && story) {
      if (story.errand.task === 'gather' && !n.entities.harvested.includes(obj.id)) {
        n.entities.harvested.push(obj.id);
        n.player.bag.herb++;
      }
      n.errands![origin.regionId] = 'found';
      return this.record(n, 'find', story.errand.finding, { kind: 'quest_transition', targetIds: [obj.id],
        payload: { questId: origin.regionId, stage: 'found' } });
    }
    if(obj.fixture) return ok(fixtureObservation(obj.fixture).text);
    switch (obj.kind) {
      case 'grain':
      case 'herb':
        if (s.entities.harvested.includes(obj.id)) return fail(s.whitebriar?'已经采过了。回木桥村，在玛菈的旅店住一晚就会重新长出。':
          '已经采过了。在渡口营火休息后会重新生长。');
        n.player.bag[obj.kind]++;
        n.entities.harvested.push(obj.id);
        return this.record(n, 'gather', '采得' + items[obj.kind].name + ' ×1。',
          { kind: 'resources_gathered', targetIds: [obj.id], payload: { item: obj.kind, amount: 1 } });
      case 'chest':
        if (s.entities.chestOpened) return fail('木箱已经空了。');
        n.entities.chestOpened = true;
        n.player.gold += 7;
        n.player.bag.herb++;
        return this.record(n, 'find', '打开旧木箱，找到 7 金币和 1 株草药。',
          { kind: 'clue_found', targetIds: [obj.id], payload: { clueId: obj.id } });
      case 'rest':
        n.player.hp = MAX_HP;
        n.entities.harvested = [];
        n.facts.rests++;
        restEncounters(n);
        n.gameTick = (n.gameTick ?? 0) + 1;
        return this.record(n, 'rest', '在渡口休息了一夜。体力恢复，林地也长出了新芽。',
          { kind: 'rested', targetIds: [obj.id], payload: { elapsedTicks: 1 } });
      case 'overlook':
        if (n.ferryErrand === 'requested') {
          n.ferryErrand = 'seen';
          n.facts.lookout = true;
          return this.record(n, 'find', '望台下的石柱露出第二道刻痕，浅船已经能过。',
            { kind: 'clue_found', targetIds: [obj.id], payload: { clueId: 'seed/watermark/second' } });
        }
        if (!n.facts.lookout) {
          n.facts.lookout = true;
          return this.record(n, 'find', '从望台看见了整条河谷。',
            { kind: 'clue_found', targetIds: [obj.id], payload: { clueId: obj.id } });
        }
        return ok(obj.text!);
      default:
        return ok(obj.text ?? obj.name);
    }
  }
  attack(id?:string): Result {
    if(whiteBattle(this.state)) {
      const next=structuredClone(this.state);
      return this.finishWhite(next,whiteStrike(next,id));
    }
    const s = this.state, enemy=closestFoe(s,id);
    if(enemy?.observation) return fail(observeAnimal(enemy));
    const n = structuredClone(s),p=s.player;
    const slash:Extract<CombatPresentation,{kind:'attack'}>={kind:'attack',regionId:p.region,attackKind:'player_slash',phase:'resolve',
      sourceId:'player',sourceTile:{x:p.x,y:p.y},facing:enemy?face(p,enemy):p.facing,dangerTiles:[],outcomes:[]};
    if (!enemy) {
      this.commit(n,'action',undefined,undefined,undefined,this.catalog,[slash]);
      return fail('剑锋划过了空气。');
    }
    n.player.facing = slash.facing;
    const foe=n.encounters.members[enemy.id];
    if(!encounterVulnerable(foe)) {
      slash.outcomes.push({targetId:foe.id,targetTile:{x:foe.x,y:foe.y},result:'blocked'});
      this.commit(n,'action',undefined,undefined,undefined,this.catalog,[slash]);
      return fail(foe.behavior==='fox'?'狐火护住了它。等第二声响，离开爪印，再趁它落地反击。':foe.behavior==='charge'?'卷角弹开了剑。站到它的正前方，引它撞空。':'剑被挡开了。等它砸完，趁它收招时靠近。');
    }
    foe.hp=Math.max(0,enemy.hp-2);
    // A blow between the two beats breaks this listening attempt. The player
    // can still stand through another full pattern if they put the sword away.
    if(foe.id===vale.moth && n.whitebriar?.vale) delete n.whitebriar.vale.held;
    const dealt=enemy.hp-foe.hp;
    slash.outcomes.push({targetId:foe.id,targetTile:{x:foe.x,y:foe.y},result:'hit',damage:dealt});
    const hit:EventDetail={kind:'combat_resolved',targetIds:[foe.id,foe.regionId],
      payload:{hpBefore:enemy.hp,hpAfter:foe.hp,rescued:false}};
    if (!foe.hp) {
      foe.drop={x:foe.x,y:foe.y};clearEncounterAttack(foe);
      mirrorWoods(n);
      syncObservation(n.encounters,this.catalog.get(foe.regionId),n,this.catalog);
      const settled=resolveValeFoe(n,foe,'defeat');
      return this.record(n,'battle',(settled ?? '赶走了'+foe.name+'。')+'地上落下一'+items[foe.loot].unit+items[foe.loot].name+'。',hit,'action',[slash]);
    }
    if(foe.behavior==='guard' || foe.behavior==='charge') foe.guard!.recovery=0;
    mirrorWoods(n);
    return this.record(n,'battle','击中'+foe.name+'，造成 '+dealt+' 点伤害。',hit,'action',[slash]);
  }
  stayAtInn(story:string,priorNights:number):Result {
    const tale=restAtInn(this.state,this.catalog,story,priorNights);
    if(!tale)return fail('回到旅店，和玛菈重新选一段故事吧。');
    const n=structuredClone(this.state);
    n.player.hp=MAX_HP;
    n.entities.harvested=[];
    n.facts.rests++;
    n.gameTick=(n.gameTick??0)+1;
    n.whitebriar!.hearth={crest:tale.crest,stamps:travelStamps(n),night:n.facts.rests};
    return this.record(n,'rest','天亮了。玛菈把绣着'+crestNames[tale.crest]+'的小旗挂在旅店门边。体力已恢复，野外的植物发了新芽。',
      {kind:'rested',targetIds:[white.mara,...(tale.region?[tale.region]:[])],
        ...(tale.eventId && {causeEventIds:[tale.eventId]}),payload:{elapsedTicks:1}});
  }
  takeDrop(id?:string): Result {
    const s=this.state,foe=nearbyDrop(s,id);
    if(!foe) return fail('附近没有掉落物。');
    const n=structuredClone(s);
    n.encounters.members[foe.id].drop=null;
    n.player.bag[foe.loot]++;
    mirrorWoods(n);
    return this.record(n,'gather','拾起'+foe.name+'掉落的'+items[foe.loot].name+'。',
      {kind:'resources_gathered',targetIds:[foe.id],payload:{item:foe.loot,amount:1}});
  }
  enemyTurn(): void {
    if (this.activating) return;
    if(whiteBattle(this.state)) {
      const next=structuredClone(this.state);
      const practiceAt=next.abilities?.practice && abilityPracticeAt(next);
      if(practiceAt && next.abilities?.brace) {
        const p=next.player,tile={x:p.x,y:p.y},source=face(p,practiceAt),facing=face(practiceAt,p);
        if(next.abilities.braceTurns===2) {
          abilityTurn(next);
          this.finishWhite(next,{changed:true,text:'',
            presentation:[{kind:'attack',regionId:p.region,attackKind:'soldier_slash',phase:'telegraph',sourceId:white.rowan,
              sourceTile:practiceAt,impactTile:tile,facing,dangerTiles:[tile],outcomes:[],text:'洛安单手举起木剑。站稳，等他出手。'}]},true);
          return;
        }
        const blocked=next.abilities.brace===source;
        clearBrace(next);
        abilityTurn(next);
        const text=blocked?'洛安收回木剑：“挡住了。记着，剑从哪边来，你就朝哪边挡。”':
          '木剑轻轻碰到了你的肩。转向洛安，等招式恢复，再试一次。';
        this.finishWhite(next,{changed:true,text:'',
          presentation:[{kind:'attack',regionId:p.region,attackKind:'soldier_slash',phase:'resolve',sourceId:white.rowan,
            sourceTile:practiceAt,impactTile:tile,facing,dangerTiles:[],text,
            outcomes:[{targetId:'player',targetTile:tile,result:blocked?'blocked':'hit',damage:0}]}]},true);
        return;
      }
      const result=whiteTurn(next,this.catalog);
      if(abilityTurn(next)) result.changed=true;
      if(result.changed) this.finishWhite(next,result,true);
      return;
    }
    const protectedAtStart=this.state.encounters.grace>0;
    if(protectedAtStart) {
      const n=structuredClone(this.state);n.encounters.grace--;this.commit(n,'enemy');
    }
    for(const previous of localEncounters(this.state)) {
      const s=this.state,player=s.player;
      if(player.region!==previous.regionId || !activeEncounter(previous) || (!previous.aim && !previous.guard?.recovery && distance(player,previous)>range(previous))) continue;
      const n=structuredClone(s),foe=n.encounters.members[previous.id],result=enemyStep(foe,n,this.catalog);
      if(!result) continue;
      if(previous.guard?.recovery===1 && previous.id===vale.ram) {
        const calm=resolveValeFoe(n,foe,'settle');
        if(calm) {
          this.record(n,'battle',calm,{kind:'frontier_action',targetIds:[vale.ram,vale.north],payload:{action:'vale-still'}},'ambient');
          continue;
        }
      }
      mirrorWoods(n);
      const echo=foe.guard?.kind==='prints' && !!foe.aim && previous.guard?.ticks===2;
      const starting=!previous.aim && !!foe.aim,attackState=starting||echo?foe:previous;
      const guardKind=attackState.guard?.kind,attackKind=guardKind==='shock'?'landing_shock':guardKind==='line'?'warden_slam':
        guardKind==='prints'?'fox_print':guardKind==='rush'?'antler_rush':guardKind==='ring'?'wing_ring':guardKind==='bloom'?'wing_bloom':'creature_strike';
      const impactTile=(guardKind==='rush'?attackState.guard?.tiles.at(-1):attackState.aim) ?? {x:player.x,y:player.y};
      const intent:Extract<CombatPresentation,{kind:'attack'}>={kind:'attack',regionId:foe.regionId,attackKind,
        phase:starting||echo?'telegraph':'resolve',sourceId:foe.id,sourceTile:{x:previous.x,y:previous.y},facing:face(previous,impactTile),
        impactTile,dangerTiles:attackState.aim?dangerTiles(attackState):[],actionId:previous.actionId,outcomes:[]};
      const targetTile={x:player.x,y:player.y};
      if(starting || echo) {
        if(starting)foe.actionId=n.branchId+':attack:'+(n.stateRevision+1);
        intent.actionId=foe.actionId;
        this.commit(n,'enemy',undefined,undefined,undefined,this.catalog,[intent]);
        continue;
      }
      if(!foe.aim) delete foe.actionId;
      const quiet=result==='hit'||result==='evade'?resolveValeFoe(n,foe,result):undefined;
      if(result==='evade') {
        intent.outcomes.push({targetId:'player',targetTile,result:'evaded'});
        this.record(n,'battle',quiet ?? (foe.observation==='trace'?'你让开了最后一道余影。脚下的痕迹渐渐淡去。':
          guardKind==='ring'?'外圈的鳞粉散了，快离开中心。':
          guardKind==='bloom' && foe.observation && !foe.guard?.heldCenter?'你只躲开了第二拍。再试一次，先留在圆心，外圈散了再走。':
          foe.observation?'你闪到一旁，'+foe.name+'停了下来。':
          guardKind==='prints'?'最后的爪印熄灭了，趁'+foe.name+'低头歇息时靠近。':
          guardKind==='rush'?foe.name+'一头撞空，趁它摇头站不稳，靠近反击。':
          guardKind==='bloom'?'最后的亮粉落了下来，'+foe.name+'正在歇翅。':
          foe.behavior==='guard'?'你躲过'+foe.name+'的攻击，它正忙着收招。':
          isWatchSpirit(foe.behavior,foe.name)?'你闪到一旁，'+foe.name+'眼里的红光在石缝间一晃，熄灭了。':
          '你让开泥印，'+foe.name+'的泥团落在空地上。'),{kind:'combat_evaded',targetIds:[foe.id,foe.regionId],
          payload:{region:foe.regionId,tile:previous.aim!}},'action',[intent]);
      } else if(result==='move' || protectedAtStart || s.encounters.grace) {
        if(result==='move' || previous.aim) this.commit(n,'enemy');
      } else {
        const heavy=foe.behavior==='guard' || foe.behavior==='charge';
        const bell=n.whitebriar?.vale,cover=bell?.bell==='shield' && this.catalog.get(player.region).episode?.site && !bell.wards?.includes(player.region);
        const source=guardKind==='shock' || guardKind==='prints' || foe.behavior==='moth'?undefined:face(player,foe);
        const protectedByBell=cover && (heavy || !source || s.abilities?.brace!==source);
        if(protectedByBell) (bell!.wards ??= []).push(player.region);
        const {damage,rescued,guarded}=applyPlayerDamage(n,(heavy?2:1)-Number(!!protectedByBell),source);
        n.encounters.grace=2;
        intent.outcomes.push({targetId:'player',targetTile,result:guarded||protectedByBell?'blocked':'hit',damage,rescued});
        if(protectedByBell) intent.text='栗米的铜铃一响，替你挡了一点伤。';
        if(rescued) {
          for(const local of localEncounters(n)) clearEncounterAttack(local);
          Object.assign(n.player,n.whitebriar?{region:white.pass,x:3,y:12}:{region:'town',x:10,y:14},{hp:MAX_HP,facing:'down'});
          Object.assign(foe,foe.home,{hp:encounterHealth(foe)});mirrorWoods(n);
        }
        this.record(n,'battle',rescued?'你退回安全的路口，重新包好了伤。背包里的东西都在。':
          protectedByBell?'铜铃替你挡了 1 点伤害。'+(damage?'你仍失去了 '+damage+' 点体力。':''):
          damageText(foe.name+(isWatchSpirit(foe.behavior,foe.name)?'的红光':foe.behavior==='mark'?'的泥团':foe.behavior==='fox'?'的狐火':'的攻击'),damage,guarded),{kind:'combat_resolved',
          targetIds:['player',foe.regionId],actorId:foe.id,payload:{hpBefore:player.hp,hpAfter:n.player.hp,rescued}},'ambient',[intent]);
      }
    }
    if(this.state.abilities?.cooldown || this.state.abilities?.brace) {
      const next=structuredClone(this.state);abilityTurn(next);this.commit(next,'enemy');
    }
  }
  returnFromBrokenRegion(): boolean {
    if (!this.state.activePackages.some((ref) => ref.regionId === this.state.player.region)) return false;
    const next = structuredClone(this.state);
    const from = this.catalog.get(next.player.region);
    if (from.episode) {
      const exit = from.exits[0];
      return this.arrive(next, exit.to, exit.arrival).ok;
    }
    const ferry = from.ferrySpawn;
    Object.assign(next.player, ferry ? ferryReturn : roadReturn, {
      region: ferry ? 'town' : 'road',
      facing: 'down'
    });
    return this.record(next, 'travel', '地图显示遇到问题，已返回' + (ferry ? '渡口。' : '北路。'),
      { kind: 'region_entered', targetIds: [next.player.region], payload: { from: from.id, to: next.player.region } }, 'ambient')
      .ok;
  }
  marketAt(merchantId: string) {
    const s = this.state,
      r = this.catalog.get(s.player.region),
      binding = r.market;
    if (
      !binding ||
      binding.merchantId !== merchantId ||
      !r.places.some((p) => p.id === merchantId && distance(p, s.player) === 1)
    )
      throw Error('已经离开货摊。');
    const module = s.moduleStates[binding.moduleId],
      bag = s.entities.merchants?.[merchantId];
    if (!module || !bag || !r.contentHash) throw Error('粮栈记录缺失。');
    if (module.suspended) throw Error(module.suspended);
    return {
      moduleId: binding.moduleId,
      hash: r.contentHash,
      bag,
      module,
      revision: [this.economyRevision, bag.revision, module.revision].join('/')
    };
  }
  suspendMarket(moduleId: string, reason: string) {
    const next = structuredClone(this.state),
      module = next.moduleStates[moduleId];
    if (!module || module.suspended) return;
    module.suspended = reason.slice(0, 300);
    module.revision++;
    this.record(next, 'trade', module.suspended,
      { kind: 'service_suspended', targetIds: [moduleId], payload: { serviceId: moduleId } }, 'ambient');
  }
  async settleMarket(
    id: string,
    merchant: string,
    receipt: TradeReceipt,
    persist: PersistWorld,
    purchase?: MarketOutput,
    expectedRevision?: string
  ): Promise<TradeReceipt> {
    if (this.persist) return this.perform(draft => draft.settleMarket(id, merchant, receipt, async () => {}, purchase, expectedRevision));
    const prev = this.state;
    if (prev.tradeReceipts?.[id]) return prev.tradeReceipts[id];
    const next = structuredClone(prev);
    if (purchase && expectedRevision !== undefined && this.marketAt(merchant).revision !== expectedRevision) {
      receipt = { kind: 'requote', text: '货单已变，请确认新的报价。' };
      purchase = undefined;
    }
    let cause: string | undefined;
    if (purchase) {
      const { moduleId } = this.marketAt(merchant),
        bag = next.entities.merchants![merchant];
      const cmd = purchase.commands[0],
        gold = cmd.give[0].amount,
        grain = cmd.receive[0].amount;
      if (next.player.gold < gold || bag.grain < grain)
        receipt = {
          kind: 'rejected',
          text: next.player.gold < gold ? '金币不足，这笔交易未成交。' : '货架上的粮食不够了。'
        };
      else {
        next.player.gold -= gold;
        next.player.bag.grain += grain;
        bag.gold += gold;
        bag.grain -= grain;
        bag.revision++;
        next.moduleStates[moduleId].state = purchase.nextState;
        next.moduleStates[moduleId].revision++;
        cause = appendEvent(prev, next, 'trade', receipt.text, {
          kind: 'goods_traded', targetIds: [merchant], payload: { side: 'buy', item: 'grain', amount: grain, gold }
        }, 'player', this.events);
      }
    }
    (next.tradeReceipts ??= {})[id] = receipt;
    next.processedActionIds.push(id);
    next.stateRevision++;
    const catalog = cause ? actionConsequences(prev, next, this.catalog, 'trade', this.events, cause) : this.catalog;
    await this.install(prev, next, persist, 'transaction', catalog);
    return receipt;
  }
  private async install(
    previous: World,
    next: World,
    persist: PersistWorld,
    change: 'transaction' | 'activation',
    catalog = this.catalog
  ) {
    if (this.activating) throw Error('正在保存上一笔变更。');
    this.activating = true;
    try {
      if(catalog!==this.catalog) settleEncounterTiles(next,catalog,this.catalog);
      await persist(previous, next);
      this.catalog = catalog;
      this.state = next;
      this.activating = false;
      for (const listener of this.listeners) listener(next, change);
    } finally {
      this.activating = false;
    }
  }
  decideWithdrawal(offer: Offer, reason: string): OfferDecision {
    const s = this.state;
    if (offer.target.worldId !== s.worldId || offer.target.branchId !== s.branchId)
      throw Error('这次投递属于另一条旅程。');
    const prior = s.offerDecisions?.[offer.contentHash];
    if (prior) return prior;
    const ref = s.activePackages.find(r => r.contentHash === offer.contentHash);
    const identity = { target: offer.target, offerId: offer.contentHash, offerRevision: offer.offerRevision ?? 1 };
    const decision: OfferDecision = ref
      ? { ...identity, decision: 'activated', activationId: ref.activationId }
      : { ...identity, decision: 'declined', reason };
    const next = structuredClone(s);
    (next.offerDecisions ??= {})[offer.contentHash] = decision;
    this.commit(next, 'setting');
    return decision;
  }
  async activate(
    pack: PreparedMap,
    persist: (previous: World, candidate: World) => Promise<void>,
    offer?: Offer
  ): Promise<Activation> {
    if (this.persist) return this.perform(draft => draft.activate(pack, async () => {}, offer));
    if (this.activating) throw Error('已有地图正在提交。');
    const latest = this.state,
      { manifest: m, contentHash } = pack.descriptor;
    if (m.target.worldId !== latest.worldId || m.target.branchId !== latest.branchId)
      return { phase: 'stale', message: '投递指向另一条旅程。' };
    const existing = latest.activePackages.find((p) => p.packageId === m.packageId);
    if (existing?.contentHash === contentHash) return { phase: 'active', ref: existing };
    if(dependencies(pack).some(hash=>!latest.activePackages.some(p=>p.contentHash===hash)))
      return {phase:'stale',message:'这份内容依赖的旧地图尚未接入。'};
    const previousDecision = latest.offerDecisions?.[contentHash];
    if (previousDecision?.decision === 'declined') return { phase:'stale', message: previousDecision.reason };
    const binding=m.upcomingBinding, plan=latest.upcomingPlan, parent=currentChapter(latest);
    if(binding && (!plan || plan.status!=='binding' || plan.branchId!==latest.branchId ||
      !derivedAllowed(latest,plan) || (!this.allowTrips && !!plan.derived) ||
      plan.planId!==binding.planId || plan.revision!==binding.revision || plan.selectedAtEventId!==binding.selectedAtEventId ||
      plan.bindingEventId!==binding.bindingEventId || plan.parentResultEventId!==binding.parentResultEventId ||
      parent?.rootEventId!==binding.parentChapterRoot || parent.intentEventId!==binding.parentIntentEventId ||
      parent.result?.eventId!==binding.parentResultEventId || m.attachment.anchorId!==plan.bindingAnchorId ||
      pack.region.journey?.rootEventId!==binding.bindingEventId || pack.region.journey.intentEventId!==binding.bindingEventId ||
      !chapterStartPlace(latest,this.catalog,plan.words,plan.bindingAnchorId))) {
      const message='这张地图对应的下一站打算已经变更。';
      this.decideWithdrawal(offer ?? {packageId:m.packageId,version:m.version,target:m.target,contentHash},message);
      return {phase:'stale',message};
    }
    const control=latest.generationControl;
    if (m.candidate && control && (control.jobId ? m.candidate.jobId===control.jobId : m.candidate.basedOnEventSeq<=control.eventSeq)) {
      const message = '写这份地图时的生成任务已结束。';
      this.decideWithdrawal(offer ?? {packageId:m.packageId,version:m.version,target:m.target,contentHash},message);
      return {phase:'stale',message};
    }
    const episode=pack.region.episode;
    const forks=episode?.moments.filter(node=>node.on==='traverse') ?? [];
    if (m.candidate || episode) {
      const facts=factsForCandidate(latest,this.catalog);
      let problem=(m.candidate && candidateProblem(m.candidate,facts)) || (episode && episodeFieldProblem(episode,facts));
      if(!problem && episode) {
        const world=forks.length?{ports:this.catalog.freePorts(),roads:Object.values(this.catalog.connections).filter(c=>c.mode==='walk').map(describeRoad)}:{};
        if(forks.some(n=>n.choices.some(c=>!authoredDestination(episode,world,n.at,c.via!)))) problem='约定的出发地点或步道已经改变。';
        else if(episode.moments.some(n=>!distinctChoiceResults(episode,n,world))) problem='这些选择在眼下的河谷里没有不同的去处或后果。';
      }
      if (problem) {
        if(m.candidate) this.decideWithdrawal(offer ?? {packageId:m.packageId,version:m.version,target:m.target,contentHash},problem);
        return {phase:'stale',message:problem};
      }
    }
    if (
      existing ||
      (!pack.region.episode && m.attachment.anchorId === NORTH_GATE && latest.activePackages.some((p) => p.anchorId === NORTH_GATE && !this.catalog.get(p.regionId).episode))
    )
      return { phase: 'stale', message: '旧驿门已连接其他内容。' };
    const facts = {
      'quest.stage': latest.quest.stage,
      'quest.outcome': latest.quest.stage === 'complete' ? latest.quest.outcome : '',
      'facts.lookout': latest.facts.lookout,
      'facts.donated': latest.facts.donated,
      'facts.sold': latest.facts.sold
    };
    for (const condition of m.requires) {
      const matches =
        condition.kind === 'fact-equals'
          ? facts[condition.factId] === condition.value
          : Object.values(this.catalog.all).some((r) => r.places.some((p) => p.id === condition.entityId));
      if (!matches) return { phase: 'stale', message: '当前世界已不满足地图的接入条件。' };
    }
    if(pack.region.episode?.field&&!fieldSourceValid(latest,pack.region.episode.field))return {phase:'stale',message:'前一站的凭据已经改变。'};
    let catalog = this.catalog.attach(pack.region, pack.spawn);
    const passage = catalog.connections[pack.region.id+'/passage'];
    const ref: ActiveRef = {
      packageId: m.packageId,
      version: m.version,
      contentHash,
      regionId: pack.region.id,
      anchorId: m.attachment.anchorId,
      activationId: crypto.randomUUID(),
      ...(passage && {passagePort:passage.ends[0]}),
      ...(m.candidate && {provenance:m.candidate.provenance.mode}),
      target: m.target
    };
    const next = structuredClone(latest);
    if(binding && plan) {
      next.upcomingPlan!.status='promoted';
      this.saveChapter(next,{rootEventId:binding.bindingEventId,intentEventId:binding.bindingEventId,orderedBy:binding.selectedAtEventId,
        goal:plan.words,kind:'chapter',anchorId:plan.bindingAnchorId!,sourceRegion:plan.bindingSourceRegion!,profile:plan.profile},false);
    }
    installEncounters(next.encounters,pack.region);
    const identity=moduleIdentity(pack),module=m.mechanic ?? m.rule;
    if(module && identity) next.moduleIdentities[module.moduleId]=identity;
    if(m.mechanic) (next.mechanisms ??= {})[m.mechanic.moduleId]=installMechanic(pack,next.gameTick ?? 0);
    if (m.rule) {
      const r = m.rule;
      next.moduleStates[r.moduleId] = { state: { schemaVersion: 1, totalBought: 0 }, revision: 0 };
      (next.entities.merchants ??= {})[r.merchantId] = { gold: 0, grain: r.initialGrain, revision: 0 };
    }
    next.activePackages.push(ref);
    catalog=caravanRoutes(next,catalog);
    this.expireOpeningActivity(next,catalog);
    if (offer?.offerId === contentHash)
      (next.offerDecisions ??= {})[contentHash] = { target:m.target, offerId:contentHash,
        offerRevision:offer.offerRevision ?? 1, decision:'activated', activationId:ref.activationId };
    next.stateRevision++;
    const goal=pack.region.episode && goals(next,catalog).find(g=>g.id===ref.regionId && !g.done);
    const step=goal && describeGoal(next,catalog,goal);
    const entryCondition=next.whitebriar && pack.region.episode?.anchor===white.gate && pack.region.episode.site?.open
      ? canTravel(next)?'available-action':'open-gate' : step && !step.waiting && !step.ended && step.reachable
        ? 'available-action' : 'unconfirmed';
    appendEvent(latest, next, 'travel', pack.region.episode ? pack.region.note : pack.region.ferrySpawn
        ? '渡口开了去' + pack.region.name + '的船。'
        : pack.region.name + '开张了。可从北路旧驿门前往。',
      { kind: 'package_activated', targetIds: [ref.regionId], causeEventIds:m.candidate?.causeEventIds, payload: { contentHash,entryCondition } }, 'system', this.events);
    await this.install(latest, next, persist, 'activation', catalog);
    return { phase: 'active', ref };
  }
}
