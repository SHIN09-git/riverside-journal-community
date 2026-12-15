import type { UpcomingPlanStatus } from '../contracts/chapter';

type Point = {x:number; y:number};

// Same local marker as the mini-map, not a route, spoiler, or path length.
export function bearingNote(here:Point, mark?:Point) {
  if(!mark) return '';
  const x=mark.x-here.x, y=mark.y-here.y;
  if(!Number.isFinite(x+y)) return '';
  if(x===0 && y===0) return '就在这里';
  const i=(Math.round(Math.atan2(y,x)*4/Math.PI)+8)%8;
  return ['→ 右边','↘ 右下','↓ 下方','↙ 左下','← 左边','↖ 左上','↑ 上方','↗ 右上'][i];
}

const initial=['接单','写稿','检查','交图','已接入'];
const upcoming=['排队','准备','备好','核对','可出发'];
const position:Partial<Record<UpcomingPlanStatus,number>>={
  queued:0,preparing:1,prepared:2,binding:3,promoted:4
};
export type WayPhase={kind:'initial';step?:number}|{kind:'upcoming';phase:UpcomingPlanStatus};

// The two routes have different state machines. Prepared is not playable;
// first-map delivery does not by itself say a gate is open.
export function waySteps(view:WayPhase) {
  const labels=view.kind==='initial'?initial:upcoming;
  const step=view.kind==='initial'?view.step:position[view.phase];
  if(step===undefined || !Number.isInteger(step) || step<0 || step>=labels.length) return [];
  return labels.map((label,index)=>({label,state:index<step?'done':index===step?'current':'later'}));
}
