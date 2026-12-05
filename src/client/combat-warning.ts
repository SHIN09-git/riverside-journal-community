import {distance} from '../../content/seed/regions';
import {white} from '../contracts/whitebriar';
import {localEncounters,range} from '../world/encounters';
import type {World} from '../world/store';
import {wardenEngaged,wardenCombatHint} from '../world/whitebriar';

export function combatWarning(s:World,attackKey:string) {
  const p=s.player;
  const threats=localEncounters(s).filter(e=>e.hp && (e.aim || distance(p,e)<=range(e)));
  const aimed=threats.find(e=>e.aim && e.guard?.kind==='shock') ?? threats.find(e=>e.aim),pursuer=threats.find(e=>e.behavior==='pursue');
  const recovering=threats.find(e=>e.guard?.recovery);
  const opening=s.whitebriar;
  const boss=opening && wardenEngaged(s)?opening.boss:undefined;
  let warning=aimed ? aimed.behavior==='guard'?(aimed.guard?.kind==='shock'?'跑出有圆点的震击范围。':'横移离开直线标记。'):
    aimed.name+'扬起泥团，离开交叉泥印可躲开。' : recovering?recovering.name+'正在收招，可以反击。':
    pursuer ? pursuer.name+'正在靠近，方框内会受撞击。' : '';
  if(boss) {
    warning=wardenCombatHint(boss,attackKey) || warning;
  } else if(opening?.sword && p.region===white.village) {
    if(opening.soldiers.some(f=>f.hp && f.aim)) warning='残甲兵举起了剑，离开画了叉的地砖。';
    else if(opening.soldiers.every(f=>f.hp>0) && opening.soldiers.some(f=>distance(p,f)<=3))
      warning='走近残甲兵，按 '+attackKey+' 挥剑，或直接点它。';
  }
  const brace=s.abilities?.brace && !boss ?
    (aimed?.guard?.kind==='shock'?'格挡挡不住脚下的震击。':'格挡已准备，能挡一次正面的攻击。'):'';
  return [warning,brace,s.encounters.grace?'正在稳住脚步，暂时免伤。':''].filter(Boolean).join(' ');
}
