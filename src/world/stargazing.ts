import {distance,dirs,same,type Point,type Region,type RegionCatalog} from '../../content/seed/regions';
import {whiteStart} from '../../content/seed/white-maps';
import {valeArrival} from '../../content/seed/moon-vale';
import {vale} from '../contracts/moon-vale';
import {white,villageClear} from '../contracts/whitebriar';
import {completeSky,litEdges,ordinal,pathsFrom,stars,type StarPage} from '../contracts/stars';
import {landscapeFor} from '../contracts/landscape';
import {activeEncounter,localEncounters} from './encounters';
import {memories} from './river-lights';
import type {World} from './store';

export type Starground={figure:number;spots:Point[]};
const memo=new WeakMap<Region,Starground|null>();
function figureFor(r:Region){
  if(r.id===white.village)return 0;
  if(r.id===white.pass)return 1;
  if(r.id===vale.id)return 5;
  const {kind}=landscapeFor(r.name,r.episode?.site?.soundscape);
  if(kind==='oasis')return 6;
  return kind==='quay'||kind==='mill'?2:kind==='quarry'||kind==='fort'?4:kind==='wood'?r.seed%2?3:5:2+Math.abs(r.seed)%4;
}

// Pick one connected component, excluding exits and people. A string can pass
// over a river or a roof, but the two stars must both be reachable on foot.
function placeStars(c:RegionCatalog,r:Region):Starground|null {
  const start=r.id===white.village?whiteStart:r.id===white.pass?{x:3,y:12}:r.id===vale.id?valeArrival:r.episodeSpawn;
  if(!r.grid || !start || !c.walkable(r.id,start))return null;
  const {width:w,height:h}=r.grid,pass=r.id===white.pass;
  const reach=[{x:start.x,y:start.y}],key=({x,y}:Point)=>x+y*w,used=new Set([key(start)]);
  const skip=new Set([...r.exits,...r.places.filter(q=>!q.walkThrough)].map(key));
  for(const p of reach)for(const d of Object.values(dirs)){
    const q={x:p.x+d.x,y:p.y+d.y},k=key(q);
    if(used.has(k)||skip.has(k)||!c.walkable(r.id,q))continue;
    used.add(k);reach.push(q);
  }
  const figure=figureFor(r),f=stars[figure],spots:Point[]=[];
  const choices=reach.filter(q=>q.x>=2 && q.y>=2 && q.x<w-2 && q.y<h-2 &&
    !r.places.some(p=>same(p,q)) && !r.props.some(p=>same(p,q)) && !r.exits.some(p=>distance(p,q)<=1));
  const preferred=new Set(choices.filter(q=>!r.places.some(p=>distance(p,q)<2) &&
    !r.props.some(p=>Math.abs(p.x-q.x)<=(p.kind==='lodge'||p.kind==='cottage'?2:1) && p.y>q.y &&
      p.y-q.y<=(p.kind==='lodge'||p.kind==='cottage'?4:2))));
  for(const node of f.points) {
    const x=(pass?4:w*.21)+(pass?16:w*.59)*node.x/10;
    const y=(pass?6:h*.22)+(pass?10:h*.54)*node.y/10;
    let best:Point|undefined,score=Infinity;
    for(const q of choices){
      if(spots.some(p=>distance(p,q)<3))continue;
      const cost=(q.x-x)**2+(q.y-y)**2+(preferred.has(q)?0:5);
      if(cost<score){score=cost;best=q;}
    }
    if(!best)return null;
    spots.push(best);
  }
  return {figure,spots};
}
export function starground(c:RegionCatalog,r:Region){
  if(!memo.has(r))memo.set(r,placeStars(c,r));
  return memo.get(r)??undefined;
}

const stamp=(r:Region)=>r.contentHash||r.id;
export function nightSky(s:World,c:RegionCatalog) {
  const w=s.whitebriar,id=s.player.region,r=c.all[id];
  if(!w || !r || !villageClear(w))return;
  if(id!==white.village && (!w.victory || id!==white.pass && id!==vale.id &&
    !(r.episode?.site && memories(s,c).some(m=>m.regionId===id))))return;
  if(localEncounters(s).some(activeEncounter))return;
  const layout=starground(c,r);
  if(!layout)return;
  const page=s.starBook?.pages[id],{figure}=layout;
  const current=page && page.figure===figure && page.stamp===stamp(r)?page:undefined;
  return {...layout,id,stamp:stamp(r),f:stars[figure],steps:current?.steps??[],
    open:s.starBook?.open===id && !!current,complete:!!current && completeSky(current)};
}
export function activeSky(s:World,c:RegionCatalog) {
  if(s.starBook?.open!==s.player.region)return;
  const sky=nightSky(s,c);
  return sky?.open?sky:undefined;
}
export type StarWalk=NonNullable<ReturnType<typeof activeSky>>;
export function skyCollection(s:World,c:RegionCatalog) {
  return Object.entries(s.starBook?.pages??{}).flatMap(([id,p])=>{
    const r=c.all[id];
    return r && p.stamp===stamp(r) && p.figure===figureFor(r) && s.facts.visited.includes(id) && completeSky(p)?
      [{place:r.name,f:stars[p.figure],page:p}]:[];
  });
}
export type StarMove='open'|'close'|'back'|'show'|'hide'|number;
export function traceStar(s:World,c:RegionCatalog,move:StarMove) {
  const old=s.starBook??{pages:{}};
  if(move==='close' && old.open){
    s.starBook={...old,open:undefined};return {ok:true,text:'收起星图。下回可以接着走。'};
  }
  if((move==='show'||move==='hide') && skyCollection(s,c).length){
    s.starBook={...old,hidden:move==='hide'};
    return {ok:true,text:move==='hide'?'星光收进了手记。':'几颗小星星跟了过来。'};
  }
  const sky=nightSky(s,c);
  if(!sky)return {ok:false,text:'等这儿的事情办完，再来观星。'};
  const {steps,f,id,figure,spots}=sky;
  const apply=(line:number[],text:string)=>{
    const page:StarPage={figure,steps:line,stamp:sky.stamp};
    s.starBook={...old,open:id,pages:{...old.pages,[id]:page}};
    return {ok:true,text};
  };
  if(move==='open')return apply(steps,sky.complete?f.line:steps.length?'接着上回那颗星。':'从一号星出发。每条虚线只走一次。');
  if(!sky.open || sky.complete)return {ok:false,text:'这张星图已收好。'};
  if(move==='back' && steps.length)return apply(steps.slice(0,-1),'收回了一点星光。');
  if(typeof move!=='number' || !Number.isInteger(move) || !spots[move] || distance(s.player,spots[move])>1)
    return {ok:false,text:'到星星旁边，再接上这条线。'};
  if(!steps.length && move!==0)return {ok:false,text:'先点亮一号星。'};
  const from=steps.at(-1),next=[...steps,move],mask=litEdges(f,next);
  if(move===from)return {ok:false,text:'这颗星正亮着。沿虚线去另一头吧。'};
  if(mask<0)return {ok:false,text:'这两颗星之间没有虚线。走过的路可以折返，金线只能画一次。'};
  if(next.length===f.edges.length+1)return apply(next,'画完了「'+f.name+'」。'+f.line);
  const onward=pathsFrom(f,mask,move);
  return apply(next,onward.length?'接着可以去'+onward.map(n=>ordinal[n]+'号星').join('或')+'。':'走进了死路。退一笔，试试别的路线。');
}
