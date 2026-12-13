import type {Region} from '../../content/seed/regions';
import {episodeState} from '../contracts/episode';
import {chimes,fieldTrial} from '../contracts/field-trial';
import type {Light} from '../contracts/landscape';
import type {World} from '../world/store';
import {noise,Pixels,random} from './pixels';

export const onRidge=(r:Region)=>!!r.episode?.site &&
  /云海|云端|云上|云中峰|云巅|绝顶|山巅|雪峰|雪山顶|高山|山顶|峰顶|悬空岛|空中岛|天空岛|天际峰|浮空岛|sky island|above the clouds|mountaintop/iu.test(r.name);

// Just a presentation state. Recompute it from the accepted actions when
// returning, resuming, or loading a different timeline in the same map.
export function firstLight(r:Region,state:World):Light|undefined{
  if(!r.episode?.site || !/报晓|迎晨|破晓|晓钟|晨钟|拂晓|日出|黎明|dawn|sunrise/iu.test(r.name))return;
  const bells=r.places.filter(o=>o.kind==='sign' && chimes('echo',o.name));
  const isCall=(n:(typeof r.episode.moments)[number])=>bells.some(o=>o.id.endsWith('/'+n.at)) && fieldTrial(r.episode,n)==='echo';
  if(!bells.length || !r.episode.moments.some(isCall))return;
  const played=episodeState(r.episode,state.decisions?.[r.id]).steps.some(step=>isCall(step.node));
  return played?'amber':'moon';
}

export function cloudRidge(p:Pixels,r:Region,light:Light,w:number,h:number,px:number,py:number) {
  const rng=random(r.seed+694),cold=light==='moon',dawn=light==='amber';
  const sky=cold?['#142533','#1e3542','#284758','#365769','#584b71','#977d9e','#d7adac']:
    dawn?['#584b71','#977d9e','#d7adac','#e9a881','#f4bd93','#ffdeba','#ffedbf']:
      ['#23698b','#2683a4','#309ab3','#4dabb8','#69bfc2','#9dd6ce','#c2e4d1'];
  const cloud=cold?['#284758','#365769','#536172','#796a8c','#977d9e','#d7adac']:
    dawn?['#784663','#977d9e','#b97a88','#d7adac','#ffdeba','#ffedbf']:
      ['#407787','#59909b','#77b8b3','#9dd6ce','#c2e4d1','#fff5da'];
  p.rect(-px,-py,w+px*2,h+py*2,cloud[0]);
  const horizon=-18;
  for(let i=0;i<sky.length;i++){
    const y=-py+Math.floor((py+horizon)*i/sky.length);
    p.rect(-px,y,w+px*2,horizon-y,sky[i]);
    if(i)for(let k=0;k<30;k++){
      const x=Math.floor(rng()*(w+px*2))-px;
      p.rect(x,y-4+rng()*6,5+rng()*26,1,sky[i]);p.rect(x+5,y+2,4+rng()*11,1,sky[i-1]);
    }
  }
  for(let i=0;i<98;i++){
    const x=Math.floor((w+px*2)*rng())-px,y=Math.floor((py-42)*rng())-py;
    if(!cold && (!dawn || y>-57 || i>28))continue;
    if(i%11===0){
      p.rect(x-2,y,5,1,sky[5]);p.rect(x,y-2,1,5,sky[5]);
    }
    p.rect(x,y,1,1,i%3?'#fff5da':'#ffda76');
  }
  const x0=Math.round(w*.44),y0=cold?-53:-45;
  if(cold) {
    p.oval(x0,y0,7,7,'#ffedbf');p.oval(x0+3,y0-2,6,6,sky[4]);
    p.rect(x0-3,y0+3,8,1,cloud[4]);
  }else if(dawn){
    for(const [radius,c] of [[18,'#f4bd93'],[15,'#ffda76'],[12,'#ffedbf'],[10,'#fff5da']] as const)
      p.oval(x0,y0,radius,radius,c);
    p.rect(x0-28,y0+6,35,1,'#ffedbf');p.rect(x0-4,y0+8,47,2,'#ffdeba');
  }
  // A far, broken ridge behind the peaks, with wisps of valley mist.
  let high=0;
  for(let x=-px;x<w+px;x+=2) {
    if(!(x%20))high=rng()*4;
    const y=Math.round(-26+Math.cos(x*.036)*3+2*Math.sin(x*.134)-high+rng()*2);
    p.rect(x,y,2,-y,cold?'#796a8c':dawn?'#d7adac':'#9dd6ce');
    if(!(x%14))p.rect(x,y,7,1,cloud[4]);
  }
  for(let layer=0;layer<2;layer++) {
    const shadow=cold?['#365769','#284758']:dawn?['#977d9e','#584b71']:['#59909b','#407787'];
    for(let x=-px;x<w+px+40;x+=22+Math.floor(rng()*46)){
      const top=-23+layer*11-Math.floor(rng()*26)+(Math.abs(x-x0)<36?15:0),length=12-top;
      for(let j=0;j<length;j++){
        const span=Math.floor(j*(.77+layer*.17)+noise(x,j>>1,r.seed)*3);
        p.rect(x-span,top+j,2*span+1,1,shadow[layer]);
        const end=Math.floor(j*.43+Math.sin(j*.54)*2),b=x<x0?x+span-end:x-span;
        p.rect(b,top+j,end+1,1,j<8?cloud[5-layer]:cloud[3-layer]);
        if(j<6)p.rect(x-span,top+j,span,1,cloud[4-layer]);
      }
    }
  }
  function wisp(x:number,y:number,size:number,t:number) {
    p.oval(x,y,size,4,cloud[t]);p.oval(x-3,y-2,size-4,4,cloud[t+1]);
    let a=x-size+2;
    while(a<x+size-3) {
      const v=4+Math.floor(rng()*7);
      p.oval(a,y-4,v,v-2,cloud[t+2]);p.oval(a,y-2,v+1,v-3,cloud[t+1]);
      a+=v;
    }
    p.rect(x-size+4,y+3,Math.floor(size*.8),1,cloud[t+2]);
  }
  for(let y=-14;y<h+py+12;y+=13) {
    for(let x=-px;x<w+px+20;x+=19+Math.floor(rng()*22)){
      if(y>18 && y<h-22 && x>57 && x<w-57)continue;
      wisp(x,y+Math.floor(rng()*9),20+Math.floor(rng()*20),Math.floor(rng()*3)+1);
    }
  }
  // The ledge lies outside the saved area, including its walkable grass.
  for(const sign of [-1,1])for(let y=0;y<h;y+=7) {
    const size=6+Math.floor(noise(sign,y>>4,r.seed)*15),x=sign<0?-size:w;
    p.rect(x,y,size,8,cloud[0]);p.rect(x+(sign<0?0:size-4),y,4,7,cloud[1]);
    p.rect(x,y,size,1,cloud[2]);
  }
  for(let x=0;x<w;x+=9) {
    const n=5+Math.floor(rng()*11),wet=r.grid?.terrain.at(-1)?.[x>>4]==='w';
    p.rect(x,h,9,n,wet?'#23698b':cloud[0]);p.rect(x,h,2,n,wet?'#69bfc2':cloud[1]);
    p.rect(x,-3,9,4,cloud[0]);p.rect(x,-3,9,1,cloud[3]);
  }
}
