import {distance,type RegionCatalog,type Region} from '../../content/seed/regions';
import {bellLabel,melody,sing,vale,type ValeAction} from '../contracts/moon-vale';
import {landscapeFor} from '../contracts/landscape';
import type {Encounter} from '../contracts/encounter';
import type {World} from './store';
import type {WhiteResult} from './whitebriar';
import {eventIdAt} from './events';

export const valeGoal='走调的寻羊铃';
export function valeLead(s:World) {
  const v=s.whitebriar?.vale;
  if(!v) return {at:vale.trail,text:'关道绞盘东南边，一只小羊铃响了。沿南墙下谷，替牧童找羊。'};
  if(v.bond) return {at:vale.camp,text:'小羊栗米跟上了你。回月铃谷找小栗，可以更换旅铃。'};
  if(v.call) return {at:vale.camp,text:'湖上浮起一行白石。沿白石走到西岸，带栗米回去找小栗。'};
  const north=!v.air?.heard,west=s.player.region!==vale.id || s.player.y<=12;
  if(north && (west || v.brook?.heard || !!v.air)) return {at:vale.north,text:v.air?'北坡静下来了。过北桥去听风铃。':
    s.encounters.members[vale.ram]?.hp<4?'卷角兽还没退走。再让它撞空一次，趁它停步时靠近反击。':
    '北坡和南岸各有一只铃。去北坡，引卷角兽冲过来，侧让一步，或趁它站不稳时反击。'};
  if(!v.brook?.heard) return {at:vale.south,text:v.brook?'南岸的光圈散了。过南桥去听水铃。':
    s.encounters.members[vale.moth]?.hp<3?'再击退晶翅蛾一次，或收剑重新听完两拍。先留在圆心，再离开。':
    '去南岸的晶翅蛾旁。第一拍站在空心里，外圈散去再离开圆心。也可以击退它。'};
  return {at:vale.tree,text:'到东边梨树下，先风后水，敲响空铃。'};
}
export function resolveValeFoe(s:World,foe:Encounter,how:'hit'|'evade'|'defeat'|'settle') {
  const v=s.whitebriar?.vale;
  if(!v || foe.regionId!==vale.id) return;
  const fight=how==='defeat';
  if(foe.id===vale.ram && !v.air && how!=='hit') {
    if(how==='evade') return foe.hp===4?'卷角兽撞落了梨花。先收剑等一等，或趁现在反击。':undefined;
    if(!fight && (foe.hp!==4 || !foe.dodges)) return;
    v.air={outcome:fight?'fight':'quiet'};
    if(!fight) {
      foe.hp=0;foe.aim=null;delete foe.guard;delete foe.actionId;
      return '卷角兽撞落了半树梨花，低头去吃。北桥那头传来两声风铃。';
    }
    return '卷角兽退进树丛。北桥的风铃响了，铃上多了一道裂纹。';
  }
  if(foe.id!==vale.moth || v.brook || how==='settle') return;
  if(!fight && foe.guard?.kind==='ring') {
    if(how==='evade' && foe.guard.center && distance(s.player,foe.guard.center)===0) v.held=true;
    else delete v.held;
    return;
  }
  const listened=v.held && how==='evade' && foe.guard?.kind==='bloom';
  delete v.held;
  if(!fight && !listened) return;
  v.brook={outcome:fight?'fight':'quiet'};
  if(!fight) {
    foe.hp=0;foe.aim=null;delete foe.guard;delete foe.actionId;
    return '晶翅蛾落到叶背，收起翅膀。南桥那头的水铃在发光。';
  }
  return '晶翅蛾飞走了。一片碎翅落进水铃，最后一声变得很低。';
}

export function findSpot(s:World,region:Region) {
  const v=s.whitebriar?.vale;
  if(v?.bell!=='seek' || !region.episode?.site || v.finds?.some(f=>f.region===region.id)) return;
  const places=region.places.filter(p=>['sign','speaker','merchant'].includes(p.kind) && !p.visitor);
  const chosen=places.filter(p=>p.kind==='sign');
  const pool=chosen.length?chosen:places;
  return pool[Math.abs(region.seed)%pool.length];
}
export function keepsake(r:Region) {
  return {oasis:'映着星光的井底石',mill:'沾着面粉的榉木印',quay:'画着小船的铜片',wood:'透出日光的叶脉',quarry:'空心的紫晶石',
    fort:'镶银的断旗扣',court:'木杯底的一枚花押',road:'一小段驿车的彩绳'}[landscapeFor(r.name,r.episode?.site?.soundscape).kind];
}
export function playVale(s:World,action:ValeAction,at:string,catalog?:RegionCatalog):WhiteResult {
  const v=s.whitebriar?.vale,id=eventIdAt(s,s.eventSeq+1);
  const no=(text:string):WhiteResult=>({text,changed:false});
  if(!v || !s.whitebriar?.victory) return no('山谷还在雾里。');
  const done=(text:string,causes:string[]=[],category:WhiteResult['category']='quest'):WhiteResult=>({
    changed:true,category,text,detail:{kind:'frontier_action',targetIds:[at],causeEventIds:causes,payload:{action}}
  });
  if(action==='vale-find' && catalog) {
    const region=catalog.get(s.player.region);
    if(findSpot(s,region)?.id!==at || !v.bond) return no('栗米已经闻过这里了。');
    (v.finds ??= []).push({region:region.id,event:id});
    s.player.gold++;
    return done('栗米扒开泥土，找到了'+keepsake(region)+'和一枚金币。你把纪念物收进行记。',[v.bond],'find');
  }
  if(s.player.region!==vale.id) return no('先循铃回谷。');
  if(action==='vale-rest' && at===vale.camp && s.player.hp<6) {
    s.player.hp=6;
    return done('小栗把热羊奶分给你半碗。体力恢复了。',[v.entered],'rest');
  }
  if(action==='vale-wind' && at===vale.north && v.air && !v.air.heard) {
    v.air.heard=id;
    return done('风铃低低地响了两声。记住前半句「'+sing(melody(v).slice(0,2))+'」。',[v.entered]);
  }
  if(action==='vale-water' && at===vale.south && v.brook && !v.brook.heard) {
    v.brook.heard=id;
    return done('你接住水珠，听清了后半句「'+sing(melody(v).slice(2))+'」。',[v.entered]);
  }
  if(at===vale.tree && !v.call && v.air?.heard && v.brook?.heard) {
    if(action==='vale-clear' && v.tune.length) {v.tune=[];return done('你用手轻轻按住铃舌。');}
    if(action==='vale-low' || action==='vale-high') {
      const note=action==='vale-low'?'low':'high',tune=melody(v);
      if(tune[v.tune.length]!==note) {
        const again=v.tune.length+1;
        v.tune=[];
        return done('第'+again+'声让回音散了。从风铃的第一声重新来。');
      }
      if(v.tune.length<3) {v.tune.push(note);return done('山谷应了一声。');}
      v.call=id;v.tune=[];
      return done('梨树抖了抖，雪白的小羊从树洞里钻出来，嘴里还叼着一只梨。',[v.air.heard,v.brook.heard]);
    }
  }
  if(at===vale.camp && v.call && (action==='vale-seek' || action==='vale-shield')) {
    const bell=action==='vale-seek'?'seek':'shield';
    if(v.bell===bell) return no('栗米正戴着这只铃。');
    const first=!v.bond;
    v.bell=bell;v.bond ??= id;
    return done((first?'小栗把牵绳一松，栗米就跑到你身边。':'栗米低下头。')+'你给它系上了'+bellLabel(bell)+'。',[v.call]);
  }
  return no('风从树梢上掠过，没有回声。');
}

export function validateVale(s:World,catalog:RegionCatalog) {
  const v=s.whitebriar?.vale;
  if(!v) return;
  const bad=()=>{throw Error('月铃谷的旅伴和现场记录对不上。');};
  if(!s.whitebriar?.victory || !s.facts.visited.includes(vale.id) || v.tune.some((n,i)=>n!==melody(v)[i])) bad();
  for(const [id,shrine] of [[vale.ram,v.air],[vale.moth,v.brook]] as const) {
    const foe=s.encounters.members[id];
    if(!foe || !!shrine!==(foe.hp===0) || shrine?.outcome==='quiet' && (!!foe.drop || !foe.dodges)) bad();
  }
  for(const id of [...(v.wards ?? []),...(v.finds ?? []).map(f=>f.region)])
    if(!s.facts.visited.includes(id) || !catalog.all[id]?.episode?.site) bad();
}
