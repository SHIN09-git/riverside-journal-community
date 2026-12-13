import {Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';
import {warmPanel} from './ui-ink';
import {landscapeFor} from '../contracts/landscape';
import {localTrade} from '../contracts/venue';
import {diamondKite,letter} from './trade-art';
import {hillStamp} from './hill-art';
import {bun} from './bakery-art';
import {fanCoral} from './reef-art';
import {seal} from './rink-art';
import {white} from '../contracts/whitebriar';
import {vale} from '../contracts/moon-vale';
import type {Region} from '../../content/seed/regions';

const line='#503332',shade='#55263b',straw='#e4c79b',paper='#ffedbf',oak='#914b39',sun='#f6b44f',
  sage='#d75842',leaf='#ff9a44',water='#4c609a',foam='#bcd5ff',red='#cf5142',slate='#452856';

export function chartSymbol(r:Region) {
  if(r.id===white.village||r.id==='town')return 'village';
  if(r.id===white.pass)return 'fort';
  if(r.id===vale.id)return 'vale';
  if(r.id==='woods')return 'wood';
  const trade=localTrade(r);
  if(trade)return trade;
  return landscapeFor(r.name,r.episode?.site?.soundscape).kind;
}
export type SymbolKind=ReturnType<typeof chartSymbol>;

export function tree(p:Pixels,x:number,y:number,h:number) {
  p.rect(x-1,y-7,2,7,line);
  for(const i of [0,1,2]) {
    const w=5-i,b=y-3-i*3;
    p.poly([[x,b-h],[x-w,b],[x+w+1,b]],shade);
    p.poly([[x,b-h+1],[x-w+1,b-1],[x+3,b-1]],'#923648');
    p.line(x,b-h+2,x-w+2,b-2,leaf);
  }
}
function roof(p:Pixels,x:number,y:number,n:number,blue=false) {
  const c=blue?water:red;
  p.poly([[x-n-2,y+2],[x-1,y-n+1],[x+5,y-n+1],[x+n+3,y+2]],line);
  p.poly([[x-n,y],[x-1,y-n+2],[x+4,y-n+2],[x+n+1,y]],blue?slate:'#722438');
  for(let i=0;i<n-2;i++)p.rect(x-i,y+i-n+3,i+4,1,c);
  p.rect(x-1,y-n+2,5,1,blue?foam:sun);p.line(x-1,y-n+3,x-n+2,y-1,blue?'#87a7ed':'#e89963');
}
export function cottage(p:Pixels,x:number,y:number,n:number,blue=false) {
  p.rect(x-n+1,y-10,2*n,11,line);p.rect(x-n+2,y-9,2*n-3,9,straw);
  p.rect(x+3,y-8,n-3,8,'#b67257');p.rect(x-3,y-6,5,7,line);
  p.rect(x-2,y-5,3,5,oak);p.rect(x+4,y-6,2,3,sun);p.rect(x-n+3,y-6,2,3,oak);
  roof(p,x,y-10,n,blue);
}
function flag(p:Pixels,x:number,y:number) {
  p.rect(x,y,1,9,line);p.rect(x+1,y,8,4,'#722438');p.rect(x+1,y,6,3,red);
  p.rect(x+1,y,2,1,sun);p.rect(x+8,y+1,2,1,red);
}
function quay(p:Pixels,y:number) {
  p.oval(26,y,23,4,water);p.oval(26,y-1,21,3,'#6097df');
  for(const [x,v,w] of [[7,-1,6],[14,2,9],[26,0,6],[32,2,7],[36,-1,10]])p.rect(x,y+v,w,1,foam);
}

export function stampArt(kind:SymbolKind) {
  const p=new Pixels(54,36);
  p.oval(27,28,24,5,'#97785e');p.oval(27,27,24,5,'#ad4541');p.oval(27,26,22,4,leaf);
  p.oval(24,28,15,2,'#d3af80');
  if(kind==='rink'){
    p.oval(27,27,24,6,'#fff5da');p.oval(27,26,21,5,foam);
    p.rect(13,8,1,19,line);p.poly([[14,8],[22,11],[14,15]],red);
    p.rect(43,9,1,18,line);p.poly([[44,9],[51,13],[44,16]],'#6552c3');
    seal(p,30,27,0,1);
  }else if(kind==='bakery'){
    p.oval(27,28,25,4,straw);cottage(p,25,28,16);
    p.rect(10,18,30,5,line);
    for(let i=0;i<7;i++)p.oval(13+4*i,21,2,2,i%2?paper:red);
    bun(p,25,13);p.rect(41,16,2,12,line);p.rect(40,16,6,3,sun);
  }else if(kind==='reef'){
    quay(p,28);
    p.oval(27,16,8,9,line);p.oval(27,16,7,8,'#b97a88');
    p.rect(19,16,17,12,slate);p.rect(20,15,15,12,'#d7adac');p.oval(27,20,4,4,line);
    p.rect(23,20,9,7,line);p.rect(24,19,7,8,'#6552c3');p.rect(26,12,3,3,sun);
    fanCoral(p,14,29,17);fanCoral(p,38,30,12,3);
  }else if(kind==='belfry'||kind==='chapel'){
    hillStamp(p,kind==='belfry');
  }else if(kind==='oasis'){
    p.oval(27,27,24,5,straw);p.oval(29,29,17,3,water);p.oval(31,28,14,2,'#6097df');p.rect(29,28,7,1,foam);
    p.rect(23,13,17,14,line);p.oval(31,13,8,7,line);p.oval(31,13,7,6,'#4c609a');
    p.oval(31,13,5,5,'#6097df');p.rect(31,3,1,6,oak);p.rect(30,3,3,2,sun);
    p.rect(24,14,15,12,'#e9a881');p.rect(33,14,6,12,'#b67257');p.rect(21,13,21,2,line);
    p.oval(30,20,4,4,line);p.rect(26,20,9,7,line);p.rect(22,14,19,1,sun);
    p.line(12,27,15,12,line);p.line(13,27,16,12,oak);
    for(const d of [-1,1])for(const j of [-1,1]){
      p.poly([[15,12],[15+5*d,12+4*j-3],[15+10*d,12+5*j+2],[15+4*d,12+4*j]],shade);
      p.line(15,11,15+5*d,12+4*j-3,leaf);
    }
    p.rect(14,12,3,3,sun);p.rect(9,28,4,1,oak);
  } else if(kind==='fort') {
    p.rect(13,16,28,13,line);p.rect(14,16,26,12,'#a97274');
    for(let i=15;i<40;i+=5)p.rect(i,14,3,5,slate);
    for(const x of [14,38]) {
      p.rect(x-5,11,11,18,slate);p.rect(x-4,11,8,16,'#8995a0');
      p.rect(x-4,12,3,15,'#eacda2');p.rect(x-1,17,2,5,slate);roof(p,x,11,6,true);
    }
    p.oval(26,22,5,5,slate);p.rect(21,22,11,7,slate);
    p.rect(22,23,9,6,line);p.rect(23,24,1,5,oak);p.rect(26,23,1,6,oak);flag(p,25,4);
  } else if(kind==='wood'||kind==='vale') {
    if(kind==='vale')quay(p,29);
    for(const [x,y,h] of [[9,27,11],[16,24,15],[24,22,11],[38,27,17],[46,28,10]])tree(p,x,y,h);
    if(kind==='vale'){
      p.rect(16,23,19,6,line);p.oval(26,22,8,5,line);p.oval(26,22,7,4,straw);
      p.oval(27,21,6,3,paper);p.rect(21,27,2,3,line);p.rect(31,27,2,3,line);
      p.oval(19,20,5,4,line);p.rect(15,17,8,5,paper);p.rect(15,20,6,4,'#775140');
      p.rect(18,20,1,2,paper);p.rect(21,23,3,2,sun);p.rect(21,25,2,1,water);
    }else{
      p.oval(28,21,9,10,shade);p.rect(19,21,19,8,shade);
      p.oval(28,21,8,9,'#b88a70');p.rect(20,21,17,8,'#b88a70');
      p.oval(28,22,5,7,shade);p.rect(23,21,11,8,shade);
      p.line(22,16,25,13,straw);p.rect(26,12,4,4,line);p.rect(27,13,2,2,sun);
      p.rect(19,20,5,1,'#536172');p.rect(32,21,6,1,'#536172');
    }
  } else if(kind==='quarry') {
    p.poly([[4,29],[13,11],[17,14],[25,2],[39,14],[41,11],[49,29]],slate);
    p.poly([[7,27],[13,13],[17,16],[25,4],[24,20],[31,29]],'#687685');
    p.line(18,15,24,5,'#eacda2');
    p.rect(18,17,19,12,line);p.rect(21,19,13,10,'#1e2131');
    p.rect(14,15,25,3,oak);p.rect(15,15,24,1,'#e89963');p.rect(18,17,1,11,sun);
    for(const x of [12,16,39,45]) {
      const high=x%2===0?19:13;
      p.poly([[x-3,29],[x-2,high],[x,high-3],[x+3,high],[x+3,29]],water);
      p.rect(x-1,high,2,28-high,foam);p.line(x-2,high,x,high-2,paper);
    }
    p.line(24,26,19,32,line);p.line(30,26,34,32,line);p.rect(21,30,12,1,oak);p.rect(23,28,8,1,oak);
  } else if(kind==='glass'){
    tree(p,8,23,9);tree(p,44,24,11);
    p.rect(8,15,39,13,line);p.rect(9,16,37,9,water);
    for(const x of [8,31]){
      p.poly([[x-2,16],[x+2,9],[x+16,9],[x+17,16]],slate);
      p.poly([[x,15],[x+3,10],[x+14,10],[x+15,15]],foam);
      for(let i=1;i<4;i++)p.line(x+4*i,11,x+4*i-2,15,water);
      for(let i=0;i<3;i++){p.rect(x+i*5,16,1,9,line);p.rect(x+i*5+2,18,2,3,leaf);}
    }
    p.poly([[16,27],[16,13],[27,3],[38,13],[38,27]],line);
    p.poly([[18,25],[18,14],[27,5],[36,14],[36,25]],foam);
    p.line(27,3,27,26,slate);p.rect(18,14,19,1,slate);
    p.oval(27,12,3,3,line);p.oval(27,12,2,2,sun);
    p.rect(22,18,11,10,line);p.rect(23,19,9,8,oak);p.rect(24,19,7,4,sun);
    p.rect(27,19,1,8,line);p.rect(19,27,16,2,straw);p.rect(16,29,23,1,oak);
    for(const x of [9,13,18,36,41,46]){
      p.oval(x,26,3,2,shade);p.rect(x-1,23,3,3,x%2?red:paper);p.rect(x,24,1,1,sun);
    }
  } else if(kind==='post'){
    quay(p,29);
    p.rect(11,14,32,15,line);p.rect(13,15,28,12,straw);p.rect(15,17,23,10,oak);
    p.poly([[7,16],[14,6],[38,6],[47,16]],line);
    p.poly([[9,15],[15,7],[37,7],[44,15]],red);p.rect(14,8,24,1,'#e67547');
    p.rect(19,20,15,8,line);p.rect(20,20,13,6,slate);
    for(const x of [13,35]){p.rect(x,18,5,7,line);p.rect(x+1,19,3,5,sun);}
    p.rect(12,11,28,2,paper);letter(p,18,6,17,12);p.rect(9,27,36,2,line);
    for(const x of [11,17,35,42])p.rect(x,26,2,5,oak);
  } else if(kind==='kite'){
    tree(p,9,27,14);tree(p,46,27,9);cottage(p,23,27,10,true);
    p.line(18,29,34,9,paper);diamondKite(p,34,9,8,red,water);
    p.line(34,18,42,27,line);p.rect(34,20,5,2,sun);p.rect(38,24,5,2,red);
  } else if(kind==='pilot'){
    quay(p,29);cottage(p,33,27,10,true);
    p.poly([[15,29],[18,7],[26,7],[29,29]],slate);
    p.poly([[17,28],[19,10],[25,10],[27,28]],paper);
    p.rect(18,15,8,5,red);p.rect(21,22,3,6,oak);
    p.rect(15,11,14,3,line);p.rect(17,5,10,7,line);p.rect(18,6,8,5,sun);
    p.rect(20,6,4,5,'#fff5da');p.poly([[14,6],[22,1],[30,6]],line);p.rect(18,4,8,2,red);
    p.rect(14,27,16,2,line);p.rect(14,28,16,1,oak);
    for(let i=0;i<3;i++)p.rect(34+i*4,29-i,2,2,sun);
  } else if(kind==='quay') {
    quay(p,28);
    p.rect(8,18,37,4,line);p.rect(10,18,33,2,oak);
    for(const x of [9,16,35,42])p.rect(x,12,2,14,line);
    p.rect(9,11,35,1,line);
    for(let i=0;i<5;i++){
      const x=10+i*7,y=10+i%2;
      p.rect(x,y,4,7,line);p.rect(x+1,y+1,2,5,red);p.rect(x,y+2,4,3,sun);
    }
    p.rect(25,2,1,26,line);
    p.poly([[26,2],[38,17],[26,17]],line);p.poly([[26,4],[35,16],[26,16]],paper);
    p.poly([[10,23],[41,23],[35,30],[15,30]],line);p.rect(14,24,22,2,'#c78054');p.rect(16,26,19,2,oak);
  } else if(kind==='mill'){
    tree(p,9,28,11);quay(p,30);cottage(p,22,27,12,true);
    p.rect(27,17,20,8,line);p.rect(30,19,15,6,oak);
    p.oval(36,21,10,10,line);p.oval(36,21,9,9,'#af6145');p.oval(36,21,7,7,slate);
    for(const [a,b] of [[7,0],[0,7],[5,5],[-5,5]])p.line(36-a,21-b,36+a,21+b,'#e89963');
    p.oval(36,21,2,2,line);p.rect(35,20,2,2,straw);
  } else if(kind==='road'){
    tree(p,43,26,12);p.rect(10,19,30,7,line);p.rect(12,20,26,4,oak);
    p.oval(24,15,12,9,line);p.oval(24,15,11,8,straw);p.rect(12,15,23,4,straw);
    for(const x of [16,29])p.rect(x,9,2,10,'#b99670');
    for(const x of [15,33]){p.oval(x,26,5,5,line);p.oval(x,26,3,3,'#b99670');p.rect(x-1,25,3,3,oak);}
  } else {
    tree(p,45,27,10);cottage(p,32,25,9,true);cottage(p,18,29,10);
    if(kind==='village'){flag(p,29,2);p.rect(42,23,3,5,oak);p.rect(40,24,7,1,straw);}
    else {p.rect(28,19,14,4,line);for(let i=0;i<4;i++)p.rect(29+3*i,19,3,4,i%2?red:sun);}
  }
  return inkCanvas(warmPanel(p.canvas),'paper');
}

// Cartographic ornament only. It has no roads or place names of its own.
export function chartPaper() {
  const p=new Pixels(400,184),rng=random(921);
  p.rect(0,0,400,184,'#f0e5bf');
  for(let i=0;i<3300;i++) {
    const x=Math.floor(rng()*400),y=Math.floor(rng()*184);
    p.rect(x,y,1+Math.floor(rng()*4),1,rng()<.5?'#eaddb7':'#f4ebc9');
  }
  const brown='#ba9e71';
  for(let n=0;n<3;n++) {
    const left=n===0?3:n===1?300:14,base=n===0?40:n===1?164:176;
    for(let i=0;i<6;i++){
      const w=6+Math.floor(rng()*13),x=left+10+i*12,h=base-4-Math.floor(rng()*10),y=h-w;
      p.poly([[x-w,h],[x,y],[x+w,h]],'#e0d2a7');
      p.line(x-w,h,x,y,brown);p.line(x,y,x+w,h,brown);
      p.line(x,y+1,x-4,y+9,'#fbf1cd');
      for(let k=1;k<5;k++)p.line(x+1,y+k*3,x+k,y+k*3-2,'#c7ad82');
      p.line(x+3,h,x+w+2,h,'#d6c194');
    }
  }
  for(const [x,y] of [[25,48],[46,153],[84,26],[315,155],[348,48]])for(let j=0;j<8;j++) {
    const a=Math.round(x+rng()*22),b=Math.round(y+rng()*11);
    p.poly([[a-3,b],[a,b-7],[a+4,b]],'#b6b184');p.rect(a,b,1,2,'#b7a376');
  }
  for(let i=0;i<2;i++){
    const u=2+2*i,w=400-u*2,h=184-u*2;
    for(const v of [u,183-u])p.rect(u,v,w,1,i?'#d8bf90':brown);
    for(const v of [u,399-u])p.rect(v,u,1,h,i?'#d8bf90':brown);
  }
  for(const u of [6,393])for(const v of [6,177])p.oval(u,v,2,2,brown);
  const x=369,y=27;
  for(let n=0;n<4;n++){
    p.ctx.save();p.ctx.translate(x,y);p.ctx.rotate(n*Math.PI/2);
    p.poly([[0,-(n%2?13:17)],[-3,0],[0,0]],'#92744b');
    p.poly([[0,-(n%2?13:17)],[3,0],[0,0]],'#cba974');
    p.rect(5,5,2,2,brown);p.rect(7,7,1,1,brown);p.ctx.restore();
  }
  p.oval(x,y,3,3,'#8a714a');p.oval(x,y,2,2,straw);p.rect(x,y,1,1,line);
  return p.canvas;
}
