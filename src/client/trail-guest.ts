import {distance,type Region,type RegionCatalog,type Point} from '../../content/seed/regions';
import {episodeState} from '../contracts/episode';
import {fieldTrial,marineTrial} from '../contracts/field-trial';
import {clueFor} from '../contracts/landscape';
import {Pixels} from './pixels';

export type GuestKind='woodbird'|'hedgehog';

// Only reveal a traveller after the player has made the relevant choice.
// Never use future dialogue, unchosen responses or a writer's hidden notes.
export function trailGuest(r:Region,steps:ReturnType<typeof episodeState>['steps'],at?:string) {
  const e=r.episode;
  if(!e?.site)return;
  const sign=(id:string)=>r.places.find(p=>p.kind==='sign' && p.id.endsWith('/'+id));
  const device=steps.find(({node})=>fieldTrial(e,node)==='clockwork');
  if(device) {
    const start=sign(device.node.at);
    if(!start||marineTrial('clockwork',start.name))return;
    const next=at && sign(at);
    const goal=next && next!==start ? next : steps.map(s=>sign(s.node.at)).reverse().find(o=>o && o!==start);
    if(goal)return {kind:'woodbird' as const,from:start,to:goal};
  }
  if(steps.some(s=>/小刺猬|刺猬们/.test(s.choice.outcome))) {
    const to=r.places.find(p=>p.kind==='sign'&&clueFor(p.name)==='basket');
    if(to)return {kind:'hedgehog' as const,from:to,to};
  }
}

// These are visual paths on existing walkable cells. No quest, collision,
// reward, save state or authored event depends on their progress.
export function trailRoute(c:RegionCatalog,r:Region,from:Point,to:Point) {
  const visible=(p:Point)=>distance(p,to)===1 && p.y>=to.y;
  const path=c.route(r.id,from,visible) ?? c.route(r.id,from,p=>distance(p,to)===1);
  if(path)return path;
  const visit=r.episodeSpawn && (c.route(r.id,r.episodeSpawn,visible) ?? c.route(r.id,r.episodeSpawn,p=>distance(p,to)===1));
  return visit?.slice(-1) ?? [];
}

export function trailGuestArt(kind:GuestKind,frame:number) {
  const p=new Pixels(20,17),ink='#302336',gold='#ffda76',light='#fff5da',wood='#914b39',warm='#e89963';
  const f=frame%8,up=f<3?1:0;
  p.oval(10,15,7,1,'#514352');
  if(kind==='woodbird'){
    p.rect(7-up,12,2,4,ink);p.rect(12+up,12,2,4,ink);p.rect(8-up,15,2,1,warm);p.rect(13+up,15,2,1,warm);
    p.line(6,8,3,2,wood);p.rect(1,1,5,3,ink);p.rect(2,2,3,1,gold);
    p.oval(9,10-up,6,4,ink);p.oval(9,10-up,5,3,'#c78054');
    p.line(1,7-up,5,11,ink);p.line(2,7-up,5,9,gold);
    p.rect(11,2-up,6,8,ink);p.rect(12,3-up,4,6,gold);p.rect(14,4-up,2,2,ink);
    p.rect(16,6-up,4,2,ink);p.rect(17,6-up,2,1,warm);
    p.rect(11,8-up,5,2,'#cf5142');
    p.line(5,7-up*2,10,9,light);p.line(6,9-up,10,11,'#9dd6ce');p.rect(9,8,2,1,gold);
  }else{
    p.oval(9,10-up,7,5,ink);p.oval(9,10-up,6,4,wood);
    for(const [x,y] of [[4,7],[6,5],[9,5],[11,6],[8,9],[4,10],[6,12]]) {
      p.line(x-1,y-1-up,x,y+1-up,ink);p.rect(x+1,y-up,1,1,warm);
    }
    p.oval(13,11-up,4,3,warm);p.rect(12,10-up,2,2,ink);p.rect(16,11-up,3,2,ink);
    p.rect(6+up,14,2,2,wood);p.rect(11-up,14,2,2,wood);
  }
  return p.canvas;
}
