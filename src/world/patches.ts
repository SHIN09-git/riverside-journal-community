import {distance,geometry,RegionCatalog,same,type Point,type Region} from '../../content/seed/regions';
import {river} from '../../content/seed/water-day';
import {PatchConflict,type WorldPatch} from '../contracts/world-patch';
import {serviceWithFlow} from '../contracts/water-day';
import {resolveRoad} from '../contracts/connections';
import type {World} from './store';
import {eventIdAt} from './events';
import {localEncounters} from './encounters';
import {canRelocate} from '../../content/seed/people';

const crossing={x:19,y:12};
/** Evidence is a dated observation. Only compare it with later, witnessed changes from that same episode. */
export function evidenceNotes(state:Pick<World,'edits'>,placeId:string) {
  const records=Object.values(state.edits?.evidence ?? {}).reverse();
  const here=records.find(e=>e.at===placeId);
  if(!here) return [];
  const later=records.find(e=>e.hash===here.hash);
  return later && later.eventId!==here.eventId && later.text!==here.text
    ? ['查验时 · '+here.text,'后来 · '+later.text]
    : [here.text];
}

export function serviceOpen(world:World,id:'seed/river/wheel'|'seed/river/seedbed'|'seed/road/freight') {
  return world.edits?.services[id]?.open ?? serviceWithFlow(id,world.waterDay?.allocation);
}
function crossSurface(catalog:RegionCatalog,surface:'water'|'sand'|'bridge') {
  const r=catalog.get('woods');
  const surfaces=[{...crossing,w:1,h:1,surface},...(r.surfaces ?? []).filter(p=>!(p.x===crossing.x && p.y===crossing.y && p.w===1 && p.h===1))];
  const woods={...r,surfaces,surfaceKey:(r.surfaceKey ?? 'woods').split('/')[0]+'/'+surface};
  return new RegionCatalog({...catalog.all,woods},catalog.connections);
}
function movePerson(catalog:RegionCatalog,id:string,region:string,tile:Point):RegionCatalog {
  const found=catalog.locate(id);
  if(!found || !canRelocate(found.place,found.region)) throw new PatchConflict('行纪中找不到可以迁居的这位居民。');
  const all={...catalog.all};
  for(const r of Object.values(all)) if(r.places.some(p=>p.id===id)) all[r.id]={...r,places:r.places.filter(p=>p.id!==id)};
  const cleared=new RegionCatalog(all,catalog.connections), target=cleared.get(region);
  if(!cleared.walkable(region,tile) || target.exits.some(p=>same(p,tile))) throw new PatchConflict('原先约好的落脚点已被占用。');
  return new RegionCatalog({...all,[region]:{...target,places:[...target.places,{...found.place,x:tile.x,y:tile.y}]}},catalog.connections);
}
export function restoreEdits(s:World,catalog:RegionCatalog) {
  const edits=s.edits;
  if (!edits) return catalog;
  if(edits.crossing) {
    // A bridge built over an earlier sandbank stays above it on the restored map.
    const built=s.waterDay?.bridge && s.waterDay.bridgeEvent;
    catalog=crossSurface(catalog,built?'bridge':edits.crossing.surface);
  }
  for(const [id,w] of Object.entries(edits.roads)) catalog=catalog.setConnection(id,w.open);
  for(const [id,p] of Object.entries(edits.people)) if(p) catalog=movePerson(catalog,id,p.region,p);
  return catalog;
}
function safeExit(catalog:RegionCatalog,region:string,tile:Point) {
  const r=catalog.get(region);
  return catalog.walkable(region,tile) && !!catalog.route(region,tile,p=>r.exits.some(e=>same(e,p)));
}
export function applyPatches(s:World,catalog:RegionCatalog,source:Region,patches:WorldPatch[]) {
  if (!patches.length) return catalog;
  const edits=s.edits ??= {people:{},services:{},roads:{},evidence:{}};
  const stamp={hash:source.contentHash!,eventId:eventIdAt(s,s.eventSeq+1)};
  const touched=new Set<string>();
  const resolve=(id:string)=>id.includes('/')?id:source.id.slice(0,source.id.lastIndexOf('/')+1)+id;
  for(const p of patches) {
    switch(p.kind) {
      case 'service': {
        if(!s.waterDay || serviceOpen(s,p.service)!==p.expected || p.expected===p.open) throw new PatchConflict('这项服务的条件已变。');
        edits.services[p.service]={...stamp,open:p.open};break;
      }
      case 'evidence': {
        const key=source.id+'/'+p.key, at=resolve(p.at);
        if(edits.evidence[key] || !catalog.locate(at)) throw new PatchConflict('这个地点的发现已经记下，或现场已变。');
        edits.evidence[key]={...stamp,text:p.text,at};break;
      }
      case 'road': {
        const id=resolveRoad(source.id,p.connectionId);
        const edge=catalog.connections[id];
        if(!edge || edge.mode!=='walk' || id!==river.oldCanal && edge.sourceHash!==source.contentHash || edge.open!==p.expected || p.open===p.expected)
          throw new PatchConflict('没有这项通路的权限，或通路已改变。');
        catalog=catalog.setConnection(id,p.open); edits.roads[id]={...stamp,open:p.open};
        for(const end of edge.ends) touched.add(end.region);
        break;
      }
      case 'crossing': {
        const current=geometry(catalog.get('woods'),crossing.x,crossing.y);
        if(!s.waterDay || current!==p.expected || current===p.to || s.waterDay.bridge && p.to!=='bridge') throw new PatchConflict('旧渠的踏脚处已经改变。');
        catalog=crossSurface(catalog,p.to);edits.crossing={...stamp,surface:p.to};touched.add('woods');break;
      }
      case 'move-resident': {
        const old=catalog.locate(p.person), anchor=catalog.locate(resolve(p.near));
        if(old?.region.id!==p.from || !anchor || p.person===anchor.place.id) throw new PatchConflict('这位居民或约定的地点已经变了。');
        const region=anchor.region, w=region.grid?.width ?? 34,h=region.grid?.height ?? 21;
        const ports=Object.values(catalog.connections).flatMap(c=>c.ends.filter(p=>p.region===region.id));
        const spots=Array.from({length:w*h},(_,i)=>({x:i%w,y:Math.floor(i/w)})).filter(q=>distance(q,anchor.place)<=4 &&
          catalog.walkable(region.id,q) && !region.places.some(o=>same(o,q)) && !region.exits.some(e=>same(e,q)) &&
          !ports.some(p=>same(q,p.tile) || same(q,p.arrival)) &&
          !(region.episodeSpawn && same(q,region.episodeSpawn)) && !(s.player.region===region.id && same(q,s.player)) &&
          !localEncounters(s,region.id).some(e=>e.hp && same(q,e)));
        spots.sort((a,b)=>distance(a,anchor.place)-distance(b,anchor.place));
        const pos=spots.find(q=>safeExit(catalog,region.id,q));
        if(!pos) throw new PatchConflict('附近没有安全的落脚点。');
        catalog=movePerson(catalog,p.person,region.id,pos);edits.people[p.person]={...stamp,region:region.id,...pos};
        touched.add(region.id);break;
      }
    }
  }
  for(const id of touched) {
    const r=catalog.get(id);
    if(!r.exits.length || id===s.player.region && !safeExit(catalog,id,s.player) || r.episodeSpawn && !safeExit(catalog,id,r.episodeSpawn))
      throw new PatchConflict('这项改变会挡住唯一的退路。');
    for(const edge of Object.values(catalog.connections).filter(c=>c.open)) for(const port of edge.ends.filter(p=>p.region===id))
      if (!safeExit(catalog,id,port.arrival)) throw new PatchConflict('这项改变会封住另一个路口。');
  }
  return catalog;
}
