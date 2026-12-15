import {white} from '../contracts/whitebriar';
import {RegionCatalog,passagePort,dirs} from '../../content/seed/regions';
import type {World} from './store';
import {containsEvent} from './events';

export const canTravel=(s:World)=>!!s.whitebriar?.victory||s.caravan==='join'&&!!s.caravanEvent&&containsEvent(s,s.caravanEvent);
export function caravanRoutes(s:World,catalog:RegionCatalog){
  if(s.caravan!=='join'||!canTravel(s))return catalog;
  const ivy=catalog.locate(white.ivy);
  if(!ivy)return catalog;
  const point=Object.values(dirs).map(d=>({x:ivy.place.x+d.x,y:ivy.place.y+d.y})).find(q=>catalog.walkable(ivy.region.id,q));
  if(!point)throw Error('商队附近找不到安全的落脚点。');
  const all={...catalog.all},connections={...catalog.connections};
  for(const p of s.activePackages){
    if(p.anchorId!==white.gate||!p.passagePort)continue;
    const r=all[p.regionId],link=r&&connections[r.id+'/passage'];
    if(!r?.episode?.site||!link||r.episode.anchor!==white.gate)continue;
    const from=s.whitebriar?.victory?p.passagePort:passagePort(white.ivy,ivy.region.id,ivy.place,point,'up');
    connections[link.id]={...link,ends:[from,link.ends[1]]};
    all[r.id]={...r,exits:r.exits.map((e,i)=>i===0?{...e,to:from.region,arrival:from.arrival}:e)};
  }
  return new RegionCatalog(all,connections);
}
