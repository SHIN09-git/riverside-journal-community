import {litEdges,pathsFrom,type Figure} from '../contracts/stars';
import type {StarWalk} from '../world/stargazing';
import type {Point} from '../../content/seed/regions';
import {Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';

const deep='#142533',navy='#1e3542',sky='#284758',cloud='#365769',jade='#407787',spark='#9dd6ce',
  mint='#c2e4d1',white='#fff5da',gold='#ffda76',sun='#f6b44f',rust='#906043';
function gleam(p:Pixels,x:number,y:number,c:string,size=2){
  p.rect(x-size,y,size*2+1,1,c);p.rect(x,y-size,1,size*2+1,c);
  p.rect(x,y,1,1,white);
}
const numerals=[
  ['010','110','010','010','111'],['110','001','010','100','111'],['110','001','110','001','110'],
  ['101','101','111','001','001'],['111','100','110','001','110'],['011','100','111','101','111'],
  ['111','001','010','010','010']
];
function drawPath(p:Pixels,figure:Figure,spots:Point[],steps:readonly number[],small:boolean) {
  const lit=litEdges(figure,steps),last=steps.at(-1),next=last===undefined?[0]:pathsFrom(figure,lit,last);
  for(const [k,[a,b]] of figure.edges.entries()){
    const used=!!(lit&(1<<k)),bright=!used&&(last===a||last===b);
    const start=spots[a],end=spots[b],dx=end.x-start.x,dy=end.y-start.y;
    const count=Math.max(Math.abs(dx),Math.abs(dy));
    for(let layer=small?1:0;layer<2;layer++)for(let j=0;j<=count;j++){
      if(!used && j%6>2)continue;
      const x=Math.round(start.x+dx*j/count),y=Math.round(start.y+dy*j/count);
      if(!layer){p.rect(x-1,y-1,3,3,deep);continue;}
      p.rect(x,y,1,1,used?gold:bright?mint:small?jade:'#77b8b3');
      if(!small&&used&&j%32===11)gleam(p,x,y,white,1);
    }
  }
  for(const [n,{x,y}] of spots.entries()){
    const here=last===n,ready=next.includes(n),passed=steps.includes(n);
    const rim=here?gold:ready?white:passed?sun:spark;
    const mid=here?rust:ready?jade:navy;
    if(small){
      p.oval(x,y,3,3,deep);gleam(p,x,y,rim,3);p.rect(x-1,y-1,3,3,rim);
      p.rect(x,y,1,1,white);continue;
    }
    p.oval(x,y+5,8,3,navy);p.oval(x,y,8,7,deep);
    p.oval(x,y,7,6,rim);p.oval(x,y,6,5,mid);p.oval(x,y,5,4,deep);
    p.stamp(numerals[n],{'1':here?gold:white},x-1,y-2);
    if(here||ready){
      for(const i of [-1,1]) {
        p.line(x+6*i,y,x+10*i,y,rim);
        p.line(x,y+5*i,x,y+9*i,rim);
      }
      if(ready)gleam(p,x+6,y-6,gold);
      if(here){
        p.poly([[x-4,y-14],[x+5,y-14],[x,y-9]],deep);
        p.poly([[x-3,y-13],[x+4,y-13],[x,y-10]],gold);
      }
    }
  }
}
export function miniSky(w:number,h:number,sky:StarWalk) {
  const p=new Pixels(w*6,h*6);
  drawPath(p,sky.f,sky.spots.map(q=>({x:q.x*6+3,y:q.y*6+3})),sky.steps,true);
  return inkCanvas(p.canvas);
}
// Keep the entire puzzle between the controls and the travel prompts.
// Only pan if the player walks outside that frame. Values are native pixels.
export function starFrame(spots:readonly Point[],w:number,h:number,preferred:number,hero:Point) {
  const x=spots.map(q=>16*q.x+8),y=spots.map(q=>16*q.y+8);
  const left=Math.min(...x)-12,right=Math.max(...x)+12,top=Math.min(...y)-12,bottom=Math.max(...y)+12;
  const head=Math.ceil(h*.20),foot=Math.ceil(h*.16);
  const zoom=Math.max(1,Math.min(preferred,Math.floor((w-48)/(right-left)),Math.floor((h-head-foot)/(bottom-top))));
  const keep=(focus:number,ideal:number,low:number,high:number)=>Math.round(
    Math.max(focus-high/zoom,Math.min(focus-low/zoom,ideal)));
  return {zoom,x:keep(hero.x,(left+right-w/zoom)/2,24,w-24),
    y:keep(hero.y-8,(top+bottom-(head+h-foot)/zoom)/2,head-10,h-32)};
}

export function projectSky(w:number,h:number,sky:StarWalk){
  const p=new Pixels(w,h);
  drawPath(p,sky.f,sky.spots.map(q=>({x:q.x*16+8,y:q.y*16+8})),sky.steps,false);
  return p.canvas;
}
// Keepsake cards are drawn from each player's actual trail. An untouched
// chart shows a constellation without revealing the order of its strokes.
export function starCard(f:Figure,steps:readonly number[]) {
  const p=new Pixels(144,81),rng=random(416+f.edges.length);
  for(const [y,c] of [[0,deep],[14,navy],[31,sky],[52,cloud],[65,'#536172'],[72,'#b97a88']] as const)p.rect(0,y,144,81-y,c);
  for(let n=0;n<105;n++){
    const x=Math.floor(rng()*144),y=Math.floor(rng()*62);
    if(n%15===0)gleam(p,x,y,n%2?gold:mint,1);
    else p.rect(x,y,1,1,n%2?cloud:jade);
  }
  p.oval(123,14,6,6,white);p.oval(120,12,6,6,deep);
  for(let x=-12;x<165;x+=16){
    const y=62+Math.floor(rng()*13);
    p.poly([[x-17,81],[x-5,y+4],[x,y],[x+16,81]],navy);
  }
  for(const x of [0,4,12,17,25,118,129,135,140]){
    const h=12+Math.floor(20*rng());
    for(let j=0;j<3;j++) p.poly([[x,81-h+4*j],[x-4-j,81-h+4*j+11],[x+5+j,81-h+4*j+11]],deep);
    p.rect(x-1,81-h+9,3,h-8,deep);
  }
  drawPath(p,f,f.points.map(q=>({x:q.x*8+32,y:10+q.y*5})),steps,true);
  return inkCanvas(p.canvas);
}
