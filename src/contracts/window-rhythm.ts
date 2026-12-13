import type {Episode,Moment} from './episode';

// This is a performance of an existing free decision. It cannot consume
// supplies, choose a fork, or fill in an unstated code on the player's behalf.
export function windowRhythm(e:Episode|undefined,n:Moment|undefined,selected?:number) {
  if(!e?.site || e.choiceContract!=='choice-actions/v1' || n?.on!=='choice' || n.trial)return;
  if(n.choices.length!==1 && selected===undefined)return;
  const c=n.choices[selected??0];
  if(!c || c.action?.kind!=='decision'||c.pay||c.gain||c.open||c.land||c.via||c.visitor ||
     /别|不|没|放弃|拒绝|等候|等人|听他|听她|让人|请人|请他|请她|假装|告诉|提醒|回忆|询问|答应|学会|试图阻止/.test(c.label))return;
  const window=/(?:敲|叩|轻扣)(?:一敲|了敲|一叩|了叩|响|打|击|三下|三声)?(?:木|蓝|小|玻璃|花|纸|那扇|这扇)?窗/.test(c.label);
  const rail=!window && /^(?:用指节|伸手|抬手)?(?:在木轨上(?:敲|叩)|(?:敲|叩)(?:响|击)?木轨)/.test(c.label);
  const well=!window && !rail && /^(?:我|伸手|抬手|照着暗号)?(?:用)?(?:手指|指节|石子|小石子)?(?:在(?:石|水|古|老|星)?井(?:沿|台|栏|圈|壁)上?(?:敲|叩)|(?:敲|叩)(?:响|击|打|一敲|三下)?(?:石|水|古|老|星)?井(?:沿|台|栏|圈|壁))/u.test(c.label);
  if(!window&&!rail&&!well)return;
  const cue=n.text+' '+c.label;
  const pause=/笃\s*[，、,。…—]\s*笃笃|一慢(?:两|二)快|(?:头|第)?一[下声拍]慢.{0,5}[两二][下声拍]快|先慢后快.{0,4}三[下声拍]/u.test(cue);
  const quick=/笃笃\s*[，、,。…—]\s*笃|[两二]快一慢|前[两二][下声拍]快.{0,5}一[下声拍]慢/u.test(cue);
  if(pause===quick)return;
  return {...(rail&&{rail:true}),...(well&&{well:true}),pauseFirst:pause,theatre:e.site.music==='market-reel',
    bird:/木鸟|发条鸟|机械鸟|小鸟|鸟喙/.test(cue+(e.playContract?.localGoal ?? ''))};
}
// The player already chose this free gesture at a five-string instrument.
// Ignore dialogue mentioning strings and never replace a required exercise.
export function stringCoda(e:Episode|undefined,n:Moment|undefined,index:number){
  if(!e?.site||e.choiceContract!=='choice-actions/v1'||n?.on!=='choice'||n.trial||
     !e.moments.some(m=>m.at===n.at&&m.trial==='echo'))return false;
  const c=n.choices[index];
  if(!c||c.action?.kind!=='decision'||c.pay||c.gain||c.open||c.land||c.via||c.visitor||
     /别|不|没|先等|听|请|拒绝|教|回想|告诉|说明|看着|假装|答应|询问|放弃|等着|让他|让她/.test(c.label))return false;
  return /走弦|踩响一根弦|挨个[儿]?拨响|依次拨响|每根弦.*(?:拨|响|踩)|一步一弦/.test(c.label) &&
    /五根弦|五弦|木鸟|鸟脚|发条鸟/.test(n.text+c.label);
}

export type Rhythm=NonNullable<ReturnType<typeof windowRhythm>>;
export const intervals=(pauseFirst:boolean)=>pauseFirst?[0,680,960]:[0,280,960];

// Compare intervals, never a fixed beat deadline. A player at half tempo
// and a player at double tempo can use the same clue.
export function followsBeat(times:readonly number[],pauseFirst:boolean) {
  if(times.length!==3 || !times.every(Number.isFinite))return false;
  const a=times[1]-times[0],b=times[2]-times[1];
  return a>0 && b>0 && (pauseFirst?a>=1.32*b:b>=1.32*a);
}
