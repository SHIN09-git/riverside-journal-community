import {z} from 'zod';
import type {Direction,Point} from '../../content/seed/regions';
import {abilityId} from './abilities';
import {openingInterview,openingWords} from './opening-interview';
import {packSaddleSchema,type PackSaddleAction} from './pack-saddle';
import {watchSignalsSchema,type WatchSignalsAction} from './watch-signals';
import {bridgeRunSchema,type BoatAction} from './bridge-run';
import {moonVale,type ValeAction} from './moon-vale';

export type CombatPresentation =
  | {kind:'bell'|'signal'|'alarm'|'phase'|'opening'|'victory'|'rune'|'brace'; regionId:string; tile:Point; text?:string}
  | {kind:'quick-step'; regionId:string; tile:Point; from:Point}
  | {kind:'attack'; regionId:string; actionId?:string; attackKind:'player_slash'|'soldier_slash'|'creature_strike'|'warden_slam'|'warden_echo'|'landing_shock'|'antler_rush'|'wing_ring'|'wing_bloom'|'fox_print';
     phase:'telegraph'|'resolve'; sourceId:string; sourceTile:Point; facing:Direction;
     dangerTiles:Point[]; impactTile?:Point; text?:string;
     outcomes:{targetId:string; targetTile:Point; result:'hit'|'blocked'|'evaded'; damage?:number; rescued?:boolean}[]};

export type CombatPresentationEvent = CombatPresentation & {id:string; stateRevision:number};
export const combatBeatId=(event:CombatPresentationEvent)=>event.kind==='attack' && event.actionId?
  event.actionId+':'+event.phase:event.id;

export const white = {
  village:'whitebriar', pass:'banner-pass', ivy:'seed/white/ivy', rowan:'seed/white/rowan',
  mara:'seed/white/mara', wagon:'seed/white/wagon', breadSack:'seed/white/bread-sack', breadShelf:'seed/white/bread-shelf', inscription:'seed/white/inscription',
  seal:'seed/white/seal', gate:'seed/white/gate', warden:'seed/white/warden',
  ropeTrace:'seed/white/rope-trace', bellRope:'seed/white/bell-rope', breadNeighbor:'seed/white/bread-neighbor',
  breadGuest:'seed/white/bread-guest', postReceiver:'seed/white/post-receiver', villageTrail:'seed/white/village-trail',
  postTag:'seed/white/post-tag', rowanNote:'seed/white/rowan-note', breadRest:'seed/white/bread-rest', ivyWaymark:'seed/white/ivy-waymark',
  passCrank:'seed/white/pass-crank', passScreen:'seed/white/pass-screen', passSignal:'seed/white/pass-signal',
  boat:'seed/white/boat', toby:'seed/white/toby',
  saddle:'seed/white/saddle', watchSignals:'seed/white/watch-signals',
  watchFirstArrival:'seed/white/watch-first-arrival', watchSecondArrival:'seed/white/watch-second-arrival',
  soldiers:['seed/white/soldier-1','seed/white/soldier-2']
} as const;
export const openingActivityId=z.enum([white.saddle,white.watchSignals,white.boat]);
export type OpeningActivityId=z.infer<typeof openingActivityId>;
export const firstStops = [
  '去边境城的冒险者公会，接一次真正的悬赏。',
  '到荒废的王家驿道，查清失踪商队留下的记号。',
  '去旧哨所找没回来的送粮人。',
  '我想去一个有乐队演出的地方。'
] as const;
const n=z.number().int().nonnegative();
const point=z.object({x:n.max(63),y:n.max(63)});
const pose=z.enum(['idle','windup','shock','impact','echo','stunned','kneel']);
const sound=z.enum(['bell','impact','echo','hit','victory','phase','hurt']);
const wardenRules={
  1:{maxHp:8,phaseHp:4},
  2:{maxHp:12,phaseHp:6}
} as const;
const eventRef=z.string().min(1);
const approachKind=z.enum(['screen','signal']);
const destination=z.object({words:openingWords,eventId:z.string()});
export const militaryBell=z.strictObject({eventId:z.string().min(1),by:z.enum(['rowan','player'])});
const wardenFields=z.object({
  pose,ticks:n,targets:z.array(point).max(24),aim:point.optional(),
  nextPattern:z.enum(['slam','shock']).optional(),facing:z.enum(['up','down','left','right']).optional(),
  actionId:z.string().optional(),bellUsed:z.boolean(),bell:militaryBell.optional(),bellOpening:z.literal(true).optional(),
  entryOpening:approachKind.optional(),struck:z.boolean(),lessonApplied:abilityId.optional()
});
const warden=z.union([
  wardenFields.extend({rulesVersion:z.undefined().optional(),hp:n.max(wardenRules[1].maxHp)}),
  wardenFields.extend({rulesVersion:z.literal(2),hp:n.max(wardenRules[2].maxHp),pose:pose.or(z.literal('combo')),
    phase:z.enum(['opening','first','second'])})
]);
type Warden=z.infer<typeof warden>;
export const wardenRule=(boss:Warden)=>wardenRules[boss.rulesVersion ?? 1];
export const wardenSecondPhase=(boss:Warden)=>boss.rulesVersion===2?boss.phase==='second':boss.hp<=wardenRules[1].phaseHp;
export const travelPin=z.enum(['wheat','wind','lamp']);
export type TravelPin=z.infer<typeof travelPin>;
export const innCrest=z.enum(['bells','wheat','skiff','lamb','star','fern']);
export type InnCrest=z.infer<typeof innCrest>;
export const whiteOpening=z.object({
  hearth:z.strictObject({crest:innCrest,stamps:n,night:n.positive()}).optional(),
  wornPin:travelPin.optional(),
  riverLight:z.strictObject({eventId:eventRef,tone:z.union([z.literal(0),z.literal(1),z.literal(2)]),lit:z.boolean()}).optional(),
  alarm:z.boolean(), sword:z.boolean(), medicine:z.enum(['undecided','kept','given']), used:z.boolean(),
  inscription:z.boolean(), seal:z.boolean(), deferred:z.boolean(), evaded:z.boolean().optional(), victory:z.string().optional(),
  destination:destination.optional(), firstDestination:destination.optional(), ivyReturnEvent:eventRef.optional(),
  passApproach:z.object({stampEvent:eventRef.optional(), plan:z.object({
    kind:approachKind,eventId:eventRef,usedEvent:eventRef.optional()
  }).optional()}).optional(),
  interview:openingInterview.optional(),
  packSaddle:packSaddleSchema.optional(), watchSignals:watchSignalsSchema.optional(),
  bridgeRun:bridgeRunSchema.optional(),vale:moonVale.optional(),
  breadShelfSeenEvent:z.string().min(1).optional(),
  breadSack:z.object({
    foundEvent:z.string().min(1).optional(), testimonyEvent:z.string().min(1).optional(),
    decision:z.object({to:z.enum(['village','old-post']),eventId:z.string().min(1)}).optional(),
    receiptEvent:z.string().min(1).optional(),
    followup:z.string().min(1).optional(), inspected:z.string().min(1).optional(), restEvent:eventRef.optional(), postGiftEvent:eventRef.optional()
  }).refine(bread=>!!(bread.foundEvent || bread.testimonyEvent)).optional(),
  ropeTraceEvent:z.string().optional(), bellEvent:z.string().optional(), rowanFollowup:z.string().optional(), rowanNote:z.string().optional(),
  rowanAwaitingDeparture:z.literal(true).optional(),
  guardEvent:z.string().optional(), soldiers:z.tuple([point.extend({hp:n.max(2),aim:point.optional(),actionId:z.string().optional()}),point.extend({hp:n.max(2),aim:point.optional(),actionId:z.string().optional()})]),
  boss:warden,
  event:z.object({id:n,kind:sound}).optional()
});
export type WhiteOpening=z.infer<typeof whiteOpening>;
export const villageClear=(w:WhiteOpening)=>w.alarm && w.soldiers.every(s=>s.hp===0);
export type WhiteAction=BoatAction|PackSaddleAction|WatchSignalsAction|ValeAction|'sword'|'keep'|'give'|'use'|'read'|'seal'|'later'|
  'bread-find'|'bread-shelf'|'bread-ask'|'bread-ask-missing'|'bread-village'|'bread-old-post'|'bread-receipt'|'bread-followup'|'bread-inspect'|'bread-rest'|'bread-post-gift'|
  'pass-stamp'|'pass-prepare-screen'|'pass-signal-crown'|'pass-prepare-signal'|'ivy-return'|
  'rope-trace'|'bell-rope'|'rowan-followup'|'rowan-note'|
  'try-quick-step'|'try-brace'|'learn-quick-step'|'learn-brace';
export function freshWarden(version:1|2):Warden {
  const ready={hp:wardenRules[version].maxHp,pose:'idle' as const,ticks:0,targets:[],bellUsed:false,struck:false};
  return version===2?{...ready,rulesVersion:2,phase:'opening'}:ready;
}
export function freshWhite():WhiteOpening {
  return {alarm:false,sword:false,medicine:'undecided',used:false,inscription:false,seal:false,deferred:false,
    soldiers:[{x:24,y:12,hp:2},{x:25,y:13,hp:2}],boss:freshWarden(2)};
}
