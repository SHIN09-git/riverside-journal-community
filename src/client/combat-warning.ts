import {dirs,distance,same,type Direction,type Point} from '../../content/seed/regions';
import {white} from '../contracts/whitebriar';
import {isWatchSpirit} from '../contracts/encounter';
import {vale} from '../contracts/moon-vale';
import {activeEncounter,dangerTiles,localEncounters,range} from '../world/encounters';
import type {World,WorldStore} from '../world/store';
import {wardenEngaged,wardenCombatHint,whiteBattle} from '../world/whitebriar';

const labels={up:'上',down:'下',left:'左',right:'右'};
type Escape=Point & {direction:Direction};
// Use the actual collision rules. A mark indicates the announced attack,
// never protection from a later one. A ring's second beat stays on the old centre.
export function combatFooting(world:WorldStore) {
  const s=world.state,p=s.player,foes=localEncounters(s).filter(activeEncounter);
  const danger=whiteBattle(s)?.danger.slice() ?? [];
  let rush:'horizontal'|'vertical'|undefined;
  for(const e of foes) {
    if(e.aim) {
      const tiles=dangerTiles(e);
      if(e.guard?.kind==='prints' && e.guard.ticks===2)continue;
      danger.push(...tiles);
      if(e.guard?.kind==='rush' && tiles.some(t=>same(t,p))) rush=e.aim.x===e.x?'vertical':'horizontal';
    } else if(e.guard?.kind==='ring' && e.guard.recovery && e.guard.center) danger.push(e.guard.center);
  }
  if(!danger.length) return;
  const risky=(q:Point)=>danger.some(tile=>same(q,tile));
  const threatened=risky(p),escapes:Escape[]=[];
  if(threatened) {
    const region=world.catalog.get(p.region);
    for(const direction of Object.keys(dirs) as Direction[]) {
      const dir=dirs[direction],tile={x:p.x+dir.x,y:p.y+dir.y};
      if(world.stepBlocked(tile)||region.exits.some(e=>same(e,tile))||risky(tile)) continue;
      if(foes.some(e=>e.behavior==='pursue' && distance(e,tile)<=1)) continue;
      escapes.push({...tile,direction});
    }
    if(rush) {
      const lateral=escapes.filter(q=>rush==='horizontal'?q.x===p.x:q.y===p.y);
      if(lateral.length)return {threatened,escapes:lateral};
    }
    // One step too early is recoverable. Prefer the safe centre while the
    // ring is still open, unless another attack or a collision blocks it.
    const centre=foes.find(e=>e.aim && e.guard?.kind==='ring' &&
      e.guard.tiles.some(t=>same(t,p)))?.guard?.center;
    const back=centre && escapes.find(t=>same(t,centre));
    if(back)return {threatened,escapes:[back]};
  }
  return {threatened,escapes};
}

export function combatWarning(s:World,attackKey:string,world?:WorldStore) {
  const p=s.player;
  const threats=localEncounters(s).filter(e=>activeEncounter(e) && (e.aim || distance(p,e)<=range(e)));
  const aimed=threats.find(e=>e.aim && (e.guard?.tiles.some(t=>same(t,p)) ?? same(e.aim,p))) ?? threats.find(e=>e.aim);
  const pursuer=threats.find(e=>e.behavior==='pursue'),ram=threats.find(e=>e.behavior==='charge' && e.hp);
  const trace=threats.find(e=>e.observation==='trace');
  const recovering=threats.find(e=>e.guard?.recovery && e.behavior!=='moth');
  const secondBeat=threats.find(e=>e.guard?.kind==='ring' && e.guard.recovery);
  const opening=s.whitebriar;
  const boss=opening && wardenEngaged(s)?opening.boss:undefined;
  const footing=world && combatFooting(world);
  const dodge=footing?.escapes.slice(0,2).map(t=>labels[t.direction]).join('或');
  let warning=aimed ? aimed.observation==='trace'?(same(p,aimed.aim!)?'余影落在脚下，离开蓝叉。':'已闪开，等余影散去。'):
    aimed.guard?.kind==='prints'?(aimed.guard.ticks===2?'第一声，先站稳。听下一声再走。':
    !aimed.guard.tiles.some(q=>same(q,p))?'已离开爪印，等它落地。':'第二声，马上离开亮着的爪印！'):
    aimed.guard?.kind==='rush'?(footing && !footing.threatened?'已让开，等它冲过去。':
    aimed.name+'要冲过来了，'+(dodge?'往'+dodge+'躲一格。':'躲开带箭头的地砖。')):
    aimed.guard?.kind==='ring'?'第一拍，站稳别动。等外圈散开。':
    aimed.guard?.kind==='bloom'?'第二拍，离开刚才的圆心。':
    aimed.behavior==='guard'?(aimed.guard?.kind==='shock'?'跑出有圆点的震击范围。':'横移离开直线标记。'):
    isWatchSpirit(aimed.behavior,aimed.name)?(same(aimed.aim!,p)?'独眼睁开了，离开脚下的叉号。':'已让开，等红光熄灭。'):
    aimed.name+'扬起泥团，离开交叉泥印可躲开。' : trace?'足迹里还有余影。等脚下亮起蓝叉。':secondBeat?'现在离开圆心，躲开第二拍。':
    recovering?.id===vale.ram && recovering.hp===4 && recovering.dodges?'别出剑，等卷角兽低头吃梨。也可以靠近反击。':
    recovering?.observation?'等它站稳，再退到一旁。':
    recovering?recovering.name+'正在收招，靠近按 '+attackKey+' 反击。':
    pursuer ? pursuer.name+'正在靠近，方框内会受撞击。' : ram?'和'+ram.name+'站成一线，引它冲过来。':'';
  if(boss) {
    warning=wardenCombatHint(boss,attackKey) || warning;
  } else if(opening?.sword && p.region===white.village) {
    if(opening.soldiers.some(f=>f.hp && f.aim)) warning='残甲兵举起了剑，离开画了叉的地砖。';
    else if(opening.soldiers.every(f=>f.hp>0) && opening.soldiers.some(f=>distance(p,f)<=3))
      warning='走近残甲兵，按 '+attackKey+' 挥剑，或直接点它。';
  }
  if(footing && aimed?.guard?.kind!=='rush' && warning) {
    const centre=aimed?.guard?.kind==='ring' && aimed.guard.center;
    if(centre && !boss && !same(p,centre)) {
      const back=footing.escapes.find(t=>same(t,centre));
      warning=back?'走早了，往'+labels[back.direction]+'回一格，在圆心等第一拍。':
        footing.threatened?'还在外圈。'+(dodge?'往'+dodge+'躲一格。':'先避开鳞粉。'):'外圈要落下了，等下一轮再靠近。';
    }
    else if(dodge) warning+=' 往'+dodge+'走一格。';
    else if(!footing.threatened && (aimed?.guard?.kind==='bloom'||secondBeat)) warning='已离开圆心，等鳞粉散开。';
  }
  const brace=s.abilities?.brace && !boss ?
    (aimed?.behavior==='fox'?'格挡挡不住狐火。':aimed?.behavior==='moth'?'鳞粉会穿过格挡。':aimed?.guard?.kind==='shock'?'格挡挡不住脚下的震击。':'格挡已准备，能挡一次正面的攻击。'):'';
  return [warning,brace,s.encounters.grace?'正在稳住脚步，暂时免伤。':''].filter(Boolean).join(' ');
}
