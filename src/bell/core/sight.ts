import {fixtures,distance,type Point} from '../content/isle.ts';
import {isLamp,type Emitter,type Person,type State} from './model.ts';

// Fixed sectors: a shutter strands the beacon in the north behind a baffle.
// At the cove the workers stand behind an opaque windbreak; only the sloping
// facet bounces high enough to reach the distant light.
const sector={pilot:1,crew:2,lookout:4};
const receivers=Object.keys(sector) as Person[];
export function visibility(s:Pick<State,'position'|'screen'|'lamp'>,station:Emitter):Person[]{
  const p=fixtures[station];
  if(distance(s.position,p)!==1)return [];
  let aperture=0;
  if(isLamp(station)){
    if(station!==s.lamp)return [];
    aperture=station==='cove.reflect'?sector.pilot|sector.lookout:
      station==='cove.far'?sector.lookout:sector.pilot;
  }else if(s.screen==='open')aperture=7;
  else if(s.screen==='aimed')aperture=sector.pilot|sector.crew;
  return receivers.filter(k=>(aperture&sector[k])!==0);
}
export function previewAt(s:Pick<State,'screen'|'lamp'>,station:Emitter,stand:Point){
  return visibility({...s,position:stand},station);
}
