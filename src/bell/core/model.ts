import {floor,spawn,treeMap,zone,type Anchor,type Point,type Zone} from '../content/isle.ts';
import {hash} from './hash.ts';
import type {Brief,Patch} from '../author/protocol.ts';

export type Beat='s'|'l';
export type Code=`${Beat}${Beat}${Beat}`;
export const isCode=(s:unknown):s is Code=>typeof s==='string'&&/^[sl]{3}$/.test(s);
export const beat=(q:string)=>q==='s'?'短':'长';
export const words=(q?:Code|null)=>q?[...q].map(beat).join(' · '):'未应答';
export const glyph=(q?:Code|null)=>q?[...q].map(x=>x==='s'?'●':'━').join(' '):'○ ○ ○';
export const who={pilot:'船工',crew:'桥工',lookout:'远处的灯'};
export type Person=keyof typeof who;
export const mirrors={'cove.lamp':'近水','cove.reflect':'反光','cove.far':'对岸'};
export type Lamp=keyof typeof mirrors;
export const isLamp=(f:unknown):f is Lamp=>typeof f==='string'&&Object.hasOwn(mirrors,f);
export type Emitter='bell.wheel'|Lamp;
export const isEmitter=(f:unknown):f is Emitter=>f==='bell.wheel'||isLamp(f);
export const sideName={left:'左船',right:'右船'};
export type Side=keyof typeof sideName;
export const other=(k:Side):Side=>k==='left'?'right':'left';
export const vessel=(s:{seed:number}):Side=>s.seed%2===1?'left':'right';
export const version='RJ-BELL/1.0';
export const topologyHash=hash({floor:Array.from(floor),fixtures:treeMap});
export const rulesHash=hash({version,topologyHash,rule:'bridge-1'});
export type Observation={receiver:Person,channel:'铃'|'钟'|'灯'|'面授',sourceId:string,code:Code,version:number,station:Anchor};
export type Kind='CodeAgreed'|'Tried'|'Cancelled'|'Walked'|'ScreenClosed'|'SoundAimed'|'MirrorTurned'|
  'SignalSent'|'SignalObserved'|'HelpAsked'|'CrewOpened'|'Arrived'|'ReplyRevealed'|'RopeVerified'|
  'BaffleReset'|'BerthChosen'|'WinchReset'|'CargoReturned'|'CodeShared'|'CodeRotated'|'HomeRevisited'|
  'IntentNoted'|'RequestIssued'|'RequestStopped'|'PatchLocked'|'ProofStep'|'Diverted'|'Forked';
export type Verb='walk'|'trial'|'cancel'|'agree'|'signal'|'shield'|'aim'|'turn'|'help'|'enter'|'reveal'|'pull'|
  'reset'|'open'|'winch'|'cargo'|'share'|'rotate'|'home'|'intent'|'invite'|'cancelDraft'|'accept'|'proof'|'fork';
export type Event={id:string,seq:number,worldId:string,branchId:string,sceneId:Zone,type:Kind,
  actionId:string,fixtureId:Anchor|null,causeIds:string[],payload:Record<string,unknown>};
export type Action={actionId:string,worldId:string,branchId:string,sceneId:Zone,expectedSeq:number,
  verb:Verb,fixtureId:Anchor|null,args:Record<string,unknown>};
export type Start={worldId:string,branchId:string,seed:number,buildHash:string};
export type State=Start & {
  position:Point,events:Event[], seq:number,code:Code|null,authVersion:number,
  trial:{station:Anchor,code:Code,id:string}|null,screen:'open'|'closed'|'aimed',lamp:Lamp|null,
  observations:Observation[],crew:boolean,entered:boolean,replies:Record<Side,Code|null>|null,
  ropes:Partial<Record<Side,boolean>>,berth:'empty'|'wrong'|'right',cargo:boolean,
  decision:'pending'|'shared'|'private',home:boolean,orderRev:number,orderSpent:boolean,
  provider:'off'|'mock',request:Brief|null,stopReason:string|null,proposal:Patch|null,node:string|null,
  optional:boolean,wish:string|null
};
export function fresh(start:Start):State{
  return {...start,position:{...spawn},events:[],seq:0,code:null,authVersion:0,trial:null,screen:'open',lamp:null,
    observations:[],crew:false,entered:false,replies:null,ropes:{},berth:'empty',cargo:false,
    decision:'pending',home:false,orderRev:0,orderSpent:false,provider:'off',request:null,
    stopReason:null,proposal:null,node:null,optional:false,wish:null};
}
export function command(s:State,verb:Verb,fixtureId:Anchor|null,args:Record<string,unknown>={},id=crypto.randomUUID()):Action{
  return {worldId:s.worldId,branchId:s.branchId,sceneId:zone(s.position),actionId:id,
    expectedSeq:s.seq,verb,fixtureId,args};
}
export const last=(s:State,kind:Kind)=>[...s.events].reverse().find(e=>e.type===kind);
export const heard=(s:State,p:Person)=>s.observations.filter(o=>o.receiver===p);
export const aware=(s:State,p:Person)=>!!s.code&&heard(s,p).some(o=>o.code===s.code);
export const sentTrue=(s:State)=>heard(s,'pilot').some(o=>isEmitter(o.station)&&o.code===s.code);
export const canCall=(s:State)=>!s.crew&&heard(s,'crew').some(o=>isEmitter(o.station));
export const distinct=(s:State)=>s.replies!==null&&s.replies.left!==s.replies.right;
export const canBerth=(s:State)=>distinct(s)||Object.values(s.ropes).includes(true)||s.optional;
export const misberthed=(s:State)=>s.berth==='wrong';
export const placeName=(s:State)=>zone(s.position);
