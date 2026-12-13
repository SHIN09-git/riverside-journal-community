import {distance,inReach,same,type RegionCatalog} from '../../content/seed/regions';
import {type MapMarker,departure,routeTo} from './navigation';
import {gateDeparture} from './episodes';
import {WorldStore,face,type World} from './store';

export type RoadLeg={
  from:string;to:string;edge:string;marker:MapMarker;person?:string;
};

// Follow exactly the route shown on the map. Resolve each step again at
// the border, since a newly installed episode can move or close a passage.
export function oldRoad(s:World,catalog:RegionCatalog,destination:string,route=routeTo(s,catalog,destination)) {
  if(!s.whitebriar?.victory || !s.facts.visited.includes(destination) || !route.path.length)return;
  const legs:RoadLeg[]=[];
  let from=s.player.region;
  for(const edge of route.path) {
    const to=edge.ends.find(end=>end.region!==from)?.region;
    if(!to || !s.facts.visited.includes(to) || edge.mode==='ferry')return;
    const marker=departure(s,catalog,edge,from);
    if(!marker)return;
    const person=marker.action?.startsWith('map-person:')?marker.action.slice(11):undefined;
    if(marker.kind!=='exit' && (!person || gateDeparture(s,catalog.get(to))))return;
    legs.push({from,to,marker,edge:edge.id,person});
    from=to;
  }
  if(from===destination)return legs;
}

export function followBorder(world:WorldStore,leg:RoadLeg) {
  const {state:s,catalog}=world,p=s.player;
  const road=catalog.connections[leg.edge];
  if(!s.whitebriar?.victory || !road || !s.facts.visited.includes(leg.to) ||
      p.region!==leg.from || !road.ends.some(e=>e.region===leg.to) || road.mode==='ferry')return false;
  const current=departure(s,catalog,road);
  if(!current || current.kind!==leg.marker.kind || current.action!==leg.marker.action || !same(current,leg.marker))return false;
  const cross=(draft:WorldStore)=>{
    if(current.kind==='exit')return distance(p,current)===1 && draft.step(face(p,current));
    const at=leg.person && catalog.locate(leg.person);
    return !!at && at.region.id===p.region && inReach(p,at.place) &&
      !gateDeparture(s,catalog.get(leg.to)) && draft.takePassage(leg.to).ok;
  };
  // Run the same input on a disposable copy. Any story event beyond the one
  // normal travel receipt needs a deliberate player action.
  const preview=new WorldStore(structuredClone(s),catalog);
  if(!cross(preview) || preview.state.player.region!==leg.to || preview.state.eventSeq!==s.eventSeq+1)return false;
  return cross(world);
}
