export const combatPaces={
  gentle:{label:'从容',beat:1480}, normal:{label:'常速',beat:980}, swift:{label:'紧凑',beat:700}
} as const;
export type CombatPace=keyof typeof combatPaces;
const preference='riverside.combat-pace.v1';

export function validPace(value:unknown):CombatPace {
  return value==='gentle' || value==='swift' ? value : 'normal';
}
function load():CombatPace {
  try { return validPace(localStorage.getItem(preference)); } catch { return 'normal'; }
}
let selected=load();
export function currentPace(){return selected;}
export function choosePace(value:string){
  selected=validPace(value);
  try {localStorage.setItem(preference,selected);} catch { /* 本局仍能调节 */ }
  return selected;
}

// 进场至少预留原有的观察时间。切换节奏时只换算剩下的部分，不能借打开菜单反复重置预警。
export function combatInterval(pace:CombatPace,entering=false) {
  const beat=combatPaces[pace].beat;
  return entering ? Math.max(1400,Math.round(1400*beat/combatPaces.normal.beat)) : beat;
}
export function retimeEnemy(now:number,due:number,before:CombatPace,after:CombatPace,entering=false) {
  if(before===after || due<=now || !Number.isFinite(due)) return due;
  return now+(due-now)*combatInterval(after,entering)/combatInterval(before,entering);
}
