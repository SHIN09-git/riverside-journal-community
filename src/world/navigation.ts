import {RegionCatalog,WIDTH,HEIGHT,distance,same,type Point} from '../../content/seed/regions';
import type {Connection} from '../contracts/connections';
import {white} from '../contracts/whitebriar';
import {villageClear} from './whitebriar';
import type {World} from './store';

export function revisitablePassage(catalog:RegionCatalog,regionId:string) {
  const edge=catalog.connections[regionId+'/passage'];
  if(!edge) return;
  const source=catalog.get(edge.ends[0].region);
  const exit=source.exits.find(exit=>exit.connectionId===edge.id);
  if(exit) return {source,exit};
}

export function retainVisitedPassages(s:World,catalog:RegionCatalog) {
  if(!s.edits || !Object.keys(s.edits.people).length) return catalog;
  for(const ref of s.activePackages) {
    const edge=catalog.connections[ref.regionId+'/passage'];
    if(!edge?.open || !s.facts.visited.includes(ref.regionId) || revisitablePassage(catalog,ref.regionId)) continue;
    const [from,to]=edge.ends;
    if(!s.edits.people[from.id]) continue;
    const actor=catalog.locate(from.id);
    if(actor?.region.id===from.region && same(actor.place,from.tile)) continue;
    const source=catalog.get(from.region);
    const reserved=Object.values(catalog.connections).flatMap(c=>c.ends.filter(p=>p.region===from.region).map(p=>p.arrival));
    const free=(tile:Point)=>!source.exits.some(exit=>same(exit,tile)) && !source.places.some(p=>same(p,tile)) &&
      !reserved.some(p=>same(p,tile)) && !(source.episodeSpawn && same(source.episodeSpawn,tile));
    const reach=(source.grid?.width ?? WIDTH)+(source.grid?.height ?? HEIGHT);
    let path:Point[]|null=null;
    for(let radius=0;radius<reach && !path;radius++)
      path=catalog.route(source.id,from.arrival,p=>distance(p,from.tile)===radius && free(p));
    const tile=path?.at(-1);
    if(!tile) continue;
    const exit={...tile,to:to.region,arrival:to.arrival,direction:from.direction,connectionId:edge.id};
    catalog=new RegionCatalog({...catalog.all,[source.id]:{...source,exits:[...source.exits,exit]}},catalog.connections);
  }
  return catalog;
}

export function knownGeography(s:World, catalog:RegionCatalog) {
  const visited=new Set(s.facts.visited);
  const heard=new Set(Object.values(s.experienceLedger ?? {}).map(e=>e.regionId));
  const installed=new Set(s.activePackages.map(p=>p.regionId));
  const known=new Set<string>([s.player.region]);
  const physical=Object.values(catalog.all).filter(r=>!r.episode || r.episode.site);
  for(const r of physical) {
    if(visited.has(r.id) || (!r.contentHash && !r.episode && !r.story) || installed.has(r.id) && heard.has(r.id)) known.add(r.id);
  }
  const links=Object.values(catalog.connections);
  // An open, installed entrance in known terrain discloses the destination's name.
  // An unopened side story with no witnessed or installed entrance stays off the chart.
  const sites=new Set(physical.map(r=>r.id));
  for(let count=-1; count!==known.size;) {
    count=known.size;
    for(const edge of links) {
      if(!edge.open) continue;
      for(const [i,p] of edge.ends.entries()) {
        const other=edge.ends[1-i].region;
        if((i===0 || edge.bidirectional) && known.has(p.region) && installed.has(other) && sites.has(other)) known.add(other);
      }
    }
  }
  return {known,edges:links.filter(c=>c.ends.every(p=>known.has(p.region)))};
}

export function connectionLock(s:World,catalog:RegionCatalog,c:Connection,from:string) {
  const i=c.ends.findIndex(p=>p.region===from);
  if(i<0 || i===1 && !c.bidirectional) return '单向，不能从这侧出发';
  if(!c.open) return c.condition || '入口尚未打开';
  if(s.whitebriar) {
    if(from===white.village && c.ends[1-i].region===white.pass && !villageClear(s.whitebriar)) return '先打退村口马车旁的残甲';
    if(!s.whitebriar.victory && from===white.pass && catalog.all[c.ends[1-i].region]?.episode?.anchor===white.gate) return '先打败断旗关的守门人，打开关门';
  }
  return '';
}

export type MapMarker=Point & {name:string;action?:string;kind:'exit'|'place'|'area';w?:number;h?:number};
export function departure(s:World,catalog:RegionCatalog,edge:Connection,from=s.player.region):MapMarker|undefined {
  if(connectionLock(s,catalog,edge,from)) return;
  const i=edge.ends[0].region===from?0:1,port=edge.ends[i],to=edge.ends[1-i].region;
  const exits=catalog.get(from).exits,exit=exits.find(e=>e.to===to && (e.connectionId===edge.id || same(e,port.tile)));
  if(exit) return {x:exit.x,y:exit.y,name:'通往'+catalog.get(to).name+'的入口',kind:'exit',
    action:exits.filter(e=>e.to===to).length===1?'walk-'+to:'walk-exit:'+exit.x+','+exit.y};
  const place=catalog.locate(port.id);
  if(edge.mode!=='walk' && place?.region.id===from && same(place.place,port.tile)) return {...port.tile,name:place.place.name,kind:'place',action:'map-person:'+port.id};
}

export function routeTo(s:World,catalog:RegionCatalog,to:string,geo=knownGeography(s,catalog)) {
  const here=s.player.region;
  if(!geo.known.has(to)) return {reason:'地点还没有找到。',path:[] as Connection[]};
  if(here===to) return {reason:'你已经在这里了。',path:[] as Connection[]};
  const search=(includeLocked:boolean)=>{
    const reached=new Set([here]),queue=[{from:here,path:[] as Connection[],stops:[] as string[],blocked:''}];
    for(let ix=0;ix<queue.length;ix++) {
      const {from,path,stops,blocked}=queue[ix];
      for(const edge of geo.edges) {
        const i=edge.ends.findIndex(p=>p.region===from);
        if(i<0 || i===1 && !edge.bidirectional) continue;
        const lock=connectionLock(s,catalog,edge,from);
        if(lock?!includeLocked:!departure(s,catalog,edge,from)) continue;
        const next=edge.ends[1-i].region;
        if(reached.has(next)) continue;
        const step={from:next,path:[...path,edge],stops:[...stops,catalog.get(next).name],blocked:blocked || lock};
        if(next===to) return step;
        reached.add(next);queue.push(step);
      }
    }
  };
  const route=search(false);
  if(route) {
    const {path,stops}=route;
    const reason=stops.length===1?'前往'+stops[0]+'。':'先经过'+stops.slice(0,-1).join('、')+'，再到'+stops.at(-1)+'。';
    return {path,marker:departure(s,catalog,path[0]),reason};
  }
  const lock=search(true)?.blocked;
  return {reason:lock?lock.replace(/。$/,'')+'。':'现在还不知道怎么过去。',path:[] as Connection[]};
}
