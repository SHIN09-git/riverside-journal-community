import type {Point,RegionCatalog} from '../../content/seed/regions';
import {deriveQuestMarkers,type QuestMarker} from '../world/goals';
import {connectionLock,departure,knownGeography,type MapMarker} from '../world/navigation';
import type {World} from '../world/store';
import {regionLandmarks} from './minimap';

export const questLegend='！ 有事可以接　？ 可以交差或领取　◇ 正在追踪';
export const bearing={up:0,right:90,down:180,left:270};
export type LocalPin=Point & {id:string;name:string;short:string;symbol:string;entries:QuestMarker[];
  targetId?:string;step?:MapMarker;reason?:string;landmark?:boolean};

export function groupedQuestPins(s:World,c:RegionCatalog) {
  const pins=new Map<string,LocalPin>();
  for(const q of deriveQuestMarkers(s,c)) {
    if(q.regionId!==s.player.region)continue;
    const m=q.marker,id=q.targetId ?? [m.kind,m.x,m.y].join(':');
    let pin=pins.get(id);
    if(!pin){
      pin={id,name:m.name,short:m.name,x:m.x,y:m.y,symbol:'◇',entries:[],step:m,targetId:q.targetId};
      pins.set(id,pin);
    }
    pin.entries.push(q);
  }
  for(const p of pins.values()){
    if(p.entries.some(e=>e.kind==='turn_in'))p.symbol='？';
    else if(p.entries.some(e=>e.kind==='offer'))p.symbol='！';
  }
  return pins;
}

export function localPins(s:World,c:RegionCatalog,geo:ReturnType<typeof knownGeography>,markedPerson?:string) {
  const pins=groupedQuestPins(s,c),r=c.get(s.player.region);
  for(const e of geo.edges){
    const port=e.ends.find(p=>p.region===r.id);
    if(!port)continue;
    const dest=e.ends.find(p=>p.region!==r.id);
    if(!dest)continue;
    const step=departure(s,c,e),id=port.id;
    const existing=[...pins.values()].find(p=>p.x===port.tile.x && p.y===port.tile.y);
    if(existing){existing.short=e.mode==='ferry'?'渡口':'出口';continue;}
    const name=(e.mode==='ferry'?'乘船去':'通往')+c.get(dest.region).name;
    pins.set(id,{...port.tile,id,name,short:e.mode==='ferry'?'渡口':'出口',symbol:'↗',entries:[],landmark:true,step,
      reason:connectionLock(s,c,e,r.id) || undefined});
  }
  for(const l of regionLandmarks(r)){
    if(!l.name || l.kind==='tree')continue;
    if(pins.has(l.id)){pins.get(l.id)!.landmark=true;continue;}
    const x=l.x+(l.w-1)/2,y=l.y+(l.h-1)/2;
    const at=[...pins.values()].find(p=>p.x===x && p.y===y);
    if(at){at.landmark=true;continue;}
    const target=c.locate(l.id);
    pins.set(l.id,{x,y,id:l.id,name:l.name,short:l.name,symbol:'•',entries:[],landmark:true,
      targetId:target?.region.id===r.id?l.id:undefined,step:target?.region.id===r.id?{...target.place,kind:'place'}:{x:l.x,y:l.y,w:l.w,h:l.h,kind:'area',name:l.name}});
  }
  for(const place of r.places){
    if(pins.has(place.id) || !['speaker','elder','merchant','ferryman'].includes(place.kind))continue;
    const encountered=Object.keys(s.readTopics ?? {}).some(id=>id.endsWith('|'+place.id));
    if(place.id!==markedPerson && !encountered && Math.abs(place.x-s.player.x)+Math.abs(place.y-s.player.y)>5)continue;
    pins.set(place.id,{...place,short:place.name,symbol:'•',entries:[],targetId:place.id,step:{...place,kind:'place'}});
  }
  return [...pins.values()];
}
