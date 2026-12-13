// Proofs are small input logs. UI previews and world commits replay the same rules.
import {patrol} from './patrol';
import {boatman,millrace,quarry,tracks} from './wayfarer-puzzles';
import type {Episode,Moment} from './episode';
export const trialKinds=['balance','echo','beacon','millrace','boatman','quarry','tracks','patrol','clockwork'] as const;
export type TrialKind=typeof trialKinds[number];
export const fieldJobs={
  clockwork:['试转','调好传动带，让四只轮子顺着箭头转','换一张传动图','发条咔哒一响，木鸟踩着小碎步，拍了拍翅膀。'],
  balance:['配秤','把砝码和货袋配平','再过一袋粮','封口的两枚印记已经对齐。'],
  echo:['试弹','跟着领奏弹出五个音','再合奏一段','五根弦还在轻轻颤动。'],
  beacon:['点灯','点亮九盏灯','再试一组灯号','九盏灯亮着，火光落在铜网上。'],
  millrace:['引水','让水流过九节木槽','换一组弯槽','水顺着槽口流下来。水轮每转一圈，花就轻轻晃一下。'],
  boatman:['摆渡','把三位乘客都送到东岸','再渡一船客','船绳已经系好，岸边留着一排湿脚印。'],
  quarry:['推车','收齐三颗照明石，回到装车台','换一条矿道','车停在装车台边，石屑在轨道的缝隙里闪着光。'],
  patrol:['潜行','避开巡灯，拿到铜钥匙从右门离开','再闯一次鸮阵','铜鸮收起双翼。两只金眼睛藏在了羽毛下面。'],
  tracks:['辨迹','在落叶下找出幼鹿的蹄印','再辨一组足迹','幼鹿从叶子后面探出头来，耳朵轻轻一动。']
} satisfies Record<TrialKind,[verb:string,goal:string,practice:string,memory:string]>;
export const trialNames={balance:'驿站配秤',echo:'庭院合奏',beacon:'重燃烽灯',millrace:'引水转磨',boatman:'夜渡三客',quarry:'矿车回环',tracks:'林下寻鹿',patrol:'铜鸮巡夜',clockwork:'木鸟试车架'};
export function chimes(kind:TrialKind|undefined,name:string) {
  return kind==='echo' && /编钟|晨钟|钟墙|钟板|钟琴|钟架|钟阵|铜钟|鸣钟|音钟|晚钟|暮钟|钟槌|钟楼|排钟|吊钟|悬钟|排铃|五只铃|风铃架|\b(?:chimes?|bells?)\b/iu.test(name);
}
const bellJob=['敲钟','照示范的顺序敲响五声钟','再敲一段','钟槌已停，远处仍能听到一点余音。'] as const;
export function marineTrial(kind:TrialKind,name:string) {
  if(kind==='clockwork' && /返船铃|船头的铃绳/.test(name))return 'winch';
  if(kind==='tracks' && name.includes('翻画箱'))return 'mime';
  if(kind==='echo' && name.includes('木响板'))return 'clap';
}
const marineJobs={
  winch:['校铃','调好四根传动带，让两只铃锤轮流落下','再试一组传动带','绳轮转得很稳，铃口还在轻轻颤动。'],
  mime:['翻画','把四对戏画配好，找出多出来的那一幅','再翻一箱戏画','翻画箱里露出一条长了脚的鱼。'],
  clap:['接拍','听清五声响板，照顺序合一次','再和后排接一次','五块响板上都画着鱼。']
} as const;
export function instrumentJob(kind:TrialKind,name:string) {
  const marine=marineTrial(kind,name);
  if(marine)return marineJobs[marine];
  return chimes(kind,name)?bellJob:fieldJobs[kind];
}
export const trialInputs={balance:6,echo:5,beacon:9,millrace:9,boatman:4,quarry:4,tracks:9,patrol:5,clockwork:4} as const;
export const trialTrips={
  clockwork:'去雪松林的发条工坊，亲手修好倒着走的木鸟，找出它每晚去敲谁的窗。',
  balance:'去麦穗驿配秤，找回少了一斗的救济粮。',
  echo:'去雨铃院弹五弦琴，听一听那段没人敢唱的副歌。',
  beacon:'去沉灯哨点亮九盏烽灯，让河两岸重新通行。',
  millrace:'去风车渠的旧磨坊，接通水槽，看看磨盘底下压着什么。',
  boatman:'去潮灯夜市，在最后一班渡船离港前，把三位不合的客人送过河。',
  quarry:'去翠盐矿坑开矿车，沿旧轨道找回三颗照明石。',
  patrol:'去铜鸮夜关，避开巡灯拿回铜钥匙，给困在关外的人开门。',
  tracks:'去回声苔林，辨认过冬的小动物，找一只走失的幼鹿。'
};
export const noteNames=['宫','商','角','徵','羽'];
export const weights=[2,3,4,6,9,12];
export const maxTrialMoves=36;
const lit=511;
const cross=[11,23,38,89,186,308,200,464,416];
const count=(n:number)=>n?n.toString(2).replace(/0/g,'').length:0;
const bit=(n:number)=>Math.log2(n&-n);
// An existing free-form scene may already describe a single hands-on belt
// repair. Offer a playable demonstration there without rewriting the signed
// episode, turning an observation into a repair or deciding a branch for it.
export function fieldTrial(e:Episode|undefined,n:Moment|undefined):TrialKind|undefined {
  if(n?.trial)return n.trial;
  if(!e?.site || e.choiceContract!=='choice-actions/v1' || n?.on!=='choice' || n.choices.length!==1 ||
    !e.site.people.some(p=>p.id===n.at && p.role==='sign' && !p.fixture))return;
  const c=n.choices[0],text=n.text+c.label;
  if(c.pay || c.gain || c.action?.kind!=='decision' || !/皮带|传动带|轮带|传动绳/.test(text) ||
    !/修好|修理|装好|接好|理顺|套回|调好|换上|重装|重接|装回|校准/.test(c.label) ||
    /(?:别|不要|暂时不|不去|先不|不(?:再|想|曾|敢|能|打算|急着)?(?:修|装|接|理|套|调|换|重|校)|放弃|拒绝|没法|无法|请人|交给|让人|请他|请她|请师傅)/.test(c.label))return;
  if(/木鸟|机械鸟|发条鸟|鸟儿/.test(text+e.playContract?.localGoal))return 'clockwork';
}
export function clockShop(name:string,e?:Episode) {
  return !!e?.site && (/发条工坊|玩具(?:铺|工坊|屋)|木鸟工坊|机械屋|钟表铺|走脚工坊/.test(name) ||
    e.moments?.some(n=>fieldTrial(e,n)==='clockwork' &&
      !marineTrial('clockwork',e.site?.people?.find(o=>o.id===n.at)?.name??''))===true);
}
function random(seed:number) {
  return (limit:number)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/4294967296*limit);
  };
}
function total(mask:number) {
  return weights.reduce((sum,w,i)=>sum+((mask>>i&1)?w:0),0);
}
function flip(mask:number) {
  return cross.reduce((state,group,i)=>state^((mask>>i&1)?group:0),0);
}
function closest(size:number,accept:(n:number)=>boolean) {
  let best=0;
  for(let n=1;n<1<<size;n++) if((!best||count(n)<count(best))&&accept(n)) best=n;
  return best;
}
export function previewTrial(kind:TrialKind,seed:number,log:readonly number[]) {
  const rand=random(seed);
  if(kind==='clockwork') {
    // The left crank always runs clockwise. Each crossed belt reverses every
    // axle to its right. Pick a solvable diagram with 2–4 displaced belts.
    const target=rand(16),faults=[3,5,6,7,9,10,11,12,13,14,15];
    const difference=log.reduce((mask,i)=>mask^(1<<i),faults[rand(faults.length)]);
    const crossed=((target^(target<<1))&15)^difference;
    let left=0;
    const wheels=Array.from({length:4},(_,i)=>{
      left^=crossed>>i&1;
      return {reverse:!!left,goal:!!(target>>i&1),correct:left===(target>>i&1)};
    });
    return {kind,wheels,crossed,done:difference===0,hint:difference?bit(difference):-1};
  }
  if(kind==='millrace') return millrace(rand,log);
  if(kind==='boatman') return boatman(rand,log);
  if(kind==='quarry') return quarry(rand,log);
  if(kind==='patrol') return patrol(rand,log);
  if(kind==='tracks') return tracks(rand,log);
  if(kind==='echo') {
    const tune=[rand(5)];
    for(let i=1;i<5;i++) tune.push((tune[i-1]+1+rand(4))%5);
    const error=log.findIndex((n,i)=>n!==tune[i]);
    return {kind,tune,error,done:error<0&&log.length===tune.length,
      hint:error<0?tune[log.length]:tune[error]};
  }
  const mask=log.reduce((m,n)=>m^(1<<n),0);
  if(kind==='balance') {
    const target=15+rand(9),sum=total(mask);
    const solution=closest(weights.length,n=>total(mask^n)===target);
    return {kind,mask,sum,target,done:sum===target,hint:bit(solution)};
  }
  // Start at a known solution and press four distinct switches. All nine crosses are independent.
  const slots=Array.from({length:9},(_,i)=>i);
  let start=0;
  for(let i=0;i<4;i++) start|=1<<slots.splice(rand(slots.length),1)[0];
  const board=lit^flip(start^mask);
  return {kind,board,done:board===lit,hint:bit(start^mask)};
}
export function validTrialMoves(kind:TrialKind,log:readonly number[]) {
  const size=trialInputs[kind];
  return log.length<=(kind==='echo'?5:maxTrialMoves) && log.every(n=>Number.isInteger(n)&&n>=0&&n<size);
}
export function beaconState(seed:number,moves:readonly number[]=[]) {
  const v=previewTrial('beacon',seed,moves);
  if(v.kind!=='beacon')throw new Error('灯盘类型无效');
  return {board:v.board,lights:count(v.board)};
}

// A generated line can mistake an initial state for a continuing fact.
// Update only a present-tense description of this board. Instructions,
// recalled signals, the author's draft and the player's record stay intact.
export function beaconReading(text:string,lights:number) {
  const report=lights===9?'九盏灯都亮了':lights===0?'九盏灯全暗着':'九盏灯里有'+lights+'盏亮着';
  return text.replace(/(^|[。！？\n])((?:灯盘|铜网|灯座|灯台|面板)上(?:的)?)(?:九|9)[朵盏个枚](?:浪花|灯火|灯芯|灯盏|外灯|烽灯|灯)(?:都|还|全|仍|没|是|一片|尚|着|亮|暗|熄|灭|漆黑|没点亮|未亮|未点亮|不亮)+(?=[，。！？\n]|$)/gu,
    (_,boundary:string,where:string)=>boundary+where.replace(/的$/u,'')+'，'+report);
}
export function acceptsTrial(kind:TrialKind,seed:number,log?:readonly number[]) {
  return !!log && log.length>0 && validTrialMoves(kind,log) && previewTrial(kind,seed,log).done;
}

// Keep the proof bounded without imposing a move limit on the player. Leave
// recent turns intact, including any warning from a failed crossing or bump.
export function compactTrial(kind:TrialKind,seed:number,log:number[]) {
  if(log.length<=maxTrialMoves || kind==='echo')return log;
  const tail=8,prefix=log.slice(0,-tail);
  const equivalent=()=>{
    if(kind==='tracks') {
      const t=tracks(random(seed),prefix);
      return [...t.paired,...t.face];
    }
    if(kind==='boatman')return boatman(random(seed),prefix,true).route!;
    if(kind==='patrol')return patrol(random(seed),prefix,true).route!;
    if(kind==='quarry')return quarry(random(seed),prefix,true).route!;
    const period=kind==='millrace'?4:2;
    const counts=Array<number>(trialInputs[kind]).fill(0);
    for(const n of prefix)counts[n]=(counts[n]+1)%period;
    return counts.flatMap((count,index)=>Array<number>(count).fill(index));
  };
  return [...equivalent(),...log.slice(-tail)];
}

// The original board and every encore have independent, deterministic seeds.
// Do not advance the world's random stream or replay a story decision.
export function nextTrialSeed(kind:TrialKind,previous:number) {
  const board=(seed:number)=>JSON.stringify(previewTrial(kind,seed,[]));
  const last=board(previous);
  let seed=previous;
  for(let n=0;n<32;n++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    if(board(seed)!==last) break;
  }
  return seed;
}
