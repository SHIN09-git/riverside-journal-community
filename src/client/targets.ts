import {distance,dirs,inReach,items,same,type Place,type Point} from '../../content/seed/regions';
import {whiteBattle} from '../world/whitebriar';
import {white} from '../contracts/whitebriar';
import {localEncounters} from '../world/encounters';
import type {WorldStore} from '../world/store';
import {caches} from '../contracts/bridge-run';
import {activeSky} from '../world/stargazing';
import {shoal} from '../world/waterside';

export type FieldTarget={id:string;name:string;at:Point} & (
  {kind:'place';place:Place}|{kind:'enemy'|'drop';enemyId:string}|{kind:'shoal'}|{kind:'star';index:number}
);
export function fieldTargets(world:WorldStore):FieldTarget[] {
  const s=world.state;
  const battle=whiteBattle(s);
  const out:FieldTarget[]=world.catalog.get(s.player.region).places.filter(p=>
    (p.id!==white.gate || battle?.gateOpen) && (distance(p,s.player)<=4 || !caches.some(c=>c.id===p.id))
  ).map(p=>({kind:'place',id:p.id,name:p.name,at:p,place:p}));
  for(const foe of battle?.foes ?? []) if(foe.hp) out.push({kind:'enemy',id:foe.id,enemyId:foe.id,name:foe.name,at:foe});
  for(const e of localEncounters(s)) {
    if(e.hp) out.push({kind:'enemy',id:e.id,enemyId:e.id,name:e.name,at:e});
    if(e.drop) out.push({kind:'drop',id:e.id+'/loot',enemyId:e.id,name:'掉落的'+items[e.loot].name,at:e.drop});
  }
  const spot=s.whitebriar && shoal(world.catalog,world.catalog.get(s.player.region));
  if(spot)out.push({kind:'shoal',id:'water/nearby',name:'水边写生',at:spot.at});
  const sky=activeSky(s,world.catalog);
  if(sky&&!sky.complete)sky.spots.forEach((at,index)=>out.unshift({kind:'star',index,at,id:'sky/'+index,name:(index+1)+' 号星'}));
  return out;
}
export function nearbyTargets(world:WorldStore) {
  const p=world.state.player,d=dirs[p.facing],front={x:p.x+d.x,y:p.y+d.y};
  const current=activeSky(world.state,world.catalog)?.steps.at(-1);
  const rank=(t:FieldTarget)=>t.kind==='star'?-1:t.kind==='shoal'?5:t.kind==='drop'?0:t.kind==='enemy'?4:same(t.at,p)?1:same(t.at,front)?2:3;
  return fieldTargets(world).filter(t=>t.kind==='place'?inReach(p,t.place):
    t.kind==='star' && t.index===current?false:t.kind==='star'||t.kind==='drop'?distance(p,t.at)<=1:distance(p,t.at)===1).sort((a,b)=>rank(a)-rank(b));
}
