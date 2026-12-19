import {distance,dirs,geometry,same,type Point,type Region,type RegionCatalog} from '../../content/seed/regions';
import {whiteStart} from '../../content/seed/white-maps';
import {valeArrival} from '../../content/seed/moon-vale';
import {habitats,type Water} from '../contracts/fish';
import {white} from '../contracts/whitebriar';
import {vale} from '../contracts/moon-vale';
import {landscapeFor} from '../contracts/landscape';
import type {World} from './store';

export type Shoal={at:Point;water:Water};
const memo=new WeakMap<Region,Shoal|null>();
function habitat(r:Region):Water {
  if(r.id===white.village)return 'river';
  if(r.id===vale.id)return 'tarn';
  const {kind}=landscapeFor(r.name,r.episode?.site?.soundscape);
  return kind==='oasis'?'oasis':kind==='mill'?'mill':kind==='quay'?'tide':kind==='quarry'?'cave':kind==='wood'?'grove':'river';
}

// Find an already reachable bank, with at least two adjoining water tiles.
// This is a visual activity, never a new obstacle, road or author slot.
function findShoal(c:RegionCatalog,r:Region):Shoal|null {
  // An elevated track, cloud bank or airlock uses a blocked skyline, not a river.
  if(r.episode?.field?.signal&&r.episode.field.signal.stage!=='harbour')return null;
  const start=r.id===white.village?whiteStart:r.id===vale.id?valeArrival:r.episode?.site && r.episodeSpawn;
  if(!r.grid || !start)return null;
  const {width,height}=r.grid,water=habitat(r);
  const wanted=r.id===white.village?{x:3,y:10}:{x:Math.round(width*.45),y:Math.round(height*.55)};
  const choices:{at:Point;rank:number}[]=[];
  const wet=(x:number,y:number)=>x>=0 && x<width && y>=0 && y<height && geometry(r,x,y)==='water';
  const clear=(p:Point)=>c.walkable(r.id,p) && !r.exits.some(exit=>same(p,exit));
  for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    const at={x,y};
    if(!wet(x,y) || r.places.some(p=>same(p,at)) || r.props.some(p=>same(at,p)))continue;
    const neighbors=Object.values(dirs).map(d=>({x:x+d.x,y:y+d.y}));
    const pool=neighbors.filter(t=>wet(t.x,t.y)).length;
    if(!pool || !neighbors.some(clear))continue;
    const busy=r.places.some(p=>distance(p,at)<=2) || r.exits.some(p=>distance(p,at)<=2);
    choices.push({at,rank:distance(wanted,at)*2-pool+(busy?30:0)});
  }
  for(const {at} of choices.sort((a,b)=>a.rank-b.rank)) {
    if(c.route(r.id,start,q=>distance(q,at)===1 && clear(q),r.exits))return {at,water};
  }
  return null;
}
export function shoal(c:RegionCatalog,r:Region) {
  if(!memo.has(r))memo.set(r,findShoal(c,r));
  return memo.get(r)??undefined;
}
export function besideWater(s:World,c:RegionCatalog) {
  if(!s.whitebriar)return;
  const r=c.all[s.player.region],spot=r && shoal(c,r);
  if(spot && distance(s.player,spot.at)===1)return spot;
}
export function nextFish(s:World,water:Water) {
  const [one,two]=habitats[water].pair;
  return (s.fishBook?.[one]?.seen??0)>(s.fishBook?.[two]?.seen??0)?two:one;
}
