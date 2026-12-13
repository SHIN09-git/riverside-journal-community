import {Pixels,noise} from './pixels';
import {inkCanvas} from './world-ink';
import {TILE,type Region} from '../../content/seed/regions';
import {clueFor} from '../contracts/landscape';

const night='#1e2131',slate='#365769',shade='#536172',silver='#8995a0',cloud='#aeb7b6',
  white='#fff5da',snow='#c2e4d1',ice='#9dd6ce',teal='#4dabb8',pool='#77b8b3',
  rose='#a33740',coral='#cf5142',plum='#4d3054',orange='#e67547',blue='#23698b',
  gold='#ffda76',rust='#914b39',butter='#ffedbf',wood='#633634',oak='#c78054',cream='#ffdeba';

function star(p:Pixels,x:number,y:number,w:number,c:string) {
  p.poly([[x,y-w],[x+2,y-2],[x+w,y],[x+2,y+2],[x,y+w],[x-2,y+2],[x-w,y],[x-2,y-2]],c);
}
export function ribbonFlag(red:boolean) {
  const p=new Pixels(24,30),base=red?rose:slate,face=red?coral:blue,lit=red?orange:teal;
  p.oval(11,28,10,1,slate);p.rect(4,24,12,4,night);p.rect(5,25,10,2,silver);p.rect(5,24,9,1,snow);
  p.rect(7,1,3,24,night);p.rect(8,2,1,22,butter);
  p.oval(8,2,2,2,wood);p.oval(8,2,1,1,gold);
  for(let x=10;x<24;x++){
    const h=x<16?12:x<19?11:12-3+Math.abs(x-21),y=x<16?4:x<19?5:6;
    p.rect(x,y,1,h,night);p.rect(x,y+1,1,h-2,x===16||x===17?base:face);
    p.rect(x,y+1,1,1,lit);p.rect(x,y+h-3,1,1,base);
    if(x===11 || x===20)p.rect(x,y+1,1,h-3,lit);
  }
  star(p,15,10,3,white);p.rect(7,16,4,3,base);p.line(7,17,3,20,face);p.line(7,18,5,23,face);
  return inkCanvas(p.canvas);
}
export function iceMark(start:boolean) {
  const p=new Pixels(start?40:30,start?12:19);
  if(!start){
    p.oval(15,10,14,7,slate);p.oval(15,9,14,7,white);p.oval(15,9,13,6,teal);
    p.oval(15,9,9,5,blue);star(p,15,9,9,white);p.oval(15,9,2,2,gold);
    p.rect(4,9,2,1,white);p.rect(24,9,2,1,white);
  }else{
    p.rect(1,5,38,7,slate);
    for(let i=0;i<18;i++)for(let j=0;j<2;j++)p.rect(2+i*2,6+j*2,2,2,(i+j)%2?white:night);
    for(const x of [1,35]){
      p.rect(x,0,4,8,night);p.rect(x+1,1,2,5,gold);p.rect(x,3,4,2,coral);
    }
  }
  return inkCanvas(p.canvas);
}
export function wardrobe(empty=false) {
  const p=new Pixels(28,23);
  p.oval(14,20,13,2,slate);
  p.rect(1,2,25,18,night);p.rect(2,3,23,16,wood);p.rect(3,4,21,7,plum);
  p.rect(3,3,21,1,oak);p.rect(5,5,17,1,rust);p.rect(3,12,21,6,oak);
  for(const a of [3,8,18,22])p.rect(a,11,2,8,wood);
  p.rect(4,12,19,2,rust);p.rect(12,12,4,4,wood);p.rect(13,12,2,3,gold);
  if(!empty){
    p.oval(12,9,8,3,white);p.oval(15,9,5,2,gold);
    p.oval(7,10,4,3,blue);p.rect(17,9,8,4,night);
    for(let y=9;y<=20;y++){
      const x=y<14?17:19;
      p.rect(x,y,6,1,rose);p.rect(x+1,y,4,1,y%5===2?butter:coral);
    }
    for(const x of [19,21,23])p.rect(x,20,1,2,orange);
  }
  return inkCanvas(p.canvas);
}

// Original small seal. flippers sit independently of the scarf and nose
// so the same figure can bow, swim, and turn at the flags.
export function seal(p:Pixels,x:number,y:number,frame:number,side=1,bow=false,scarf=true) {
  p.ctx.save();p.ctx.translate(Math.round(x),Math.round(y));p.ctx.scale(side,1);
  const k=[0,1,1,0][frame%4],head=bow?5:k,tail=bow?0:1-k*2;
  p.oval(-1,-2,10,2,slate);p.oval(1,-2,8,1,pool);
  p.line(-7,-4,-13,-7+tail,night);p.oval(-12,-7+tail,3,2,night);
  p.oval(-13,-5+tail,2,2,night);p.oval(-12,-7+tail,2,1,silver);
  p.oval(-3,-6,9,5,night);p.oval(-3,-6,8,4,shade);p.oval(-3,-6,7,3,silver);
  p.oval(1,-5,5,3,snow);
  p.rect(-8,-8,2,1,shade);p.rect(-5,-9,2,2,shade);p.rect(-8,-6,1,1,cloud);
  p.oval(4+head,-10+head,6,6,night);p.oval(4+head,-10+head,5,5,silver);
  p.oval(5+head,-10+head,4,4,cloud);p.rect(3+head,-14+head,3,1,snow);
  p.oval(7+head,-8+head,4,3,night);p.oval(7+head,-8+head,3,2,white);
  p.rect(5+head,-12+head,2,bow||frame===3?1:3,night);
  if(!bow && frame!==3)p.rect(5+head,-12+head,1,1,white);
  p.rect(8+head,-10+head,3,2,night);
  p.rect(5+head,-8+head,2,1,shade);p.rect(6+head,-7+head,1,1,shade);
  if(scarf){
    p.line(0,-8,-9,-12+tail,rose);p.line(0,-9,-9,-13+tail,coral);p.rect(-10,-13+tail,3,3,coral);
    p.line(head,-10+head,5+head,-5+head,rose);p.line(head,-9+head,5+head,-4+head,coral);
    p.rect(head,-9+head,2,2,gold);
  }
  p.line(0,-6,-4,-2-k,night);p.oval(-3,-3-k,3,2,night);p.oval(-3,-4-k,2,1,silver);
  p.ctx.restore();
}
export function skatingSeal(frame:number,side:number,bow=false) {
  const p=new Pixels(34,19);seal(p,17,18,frame,side,bow);return inkCanvas(p.canvas);
}
export function grandstand(tone:number) {
  const p=new Pixels(62,26);
  p.oval(31,23,30,2,slate);p.rect(3,5,56,16,night);p.rect(4,6,54,14,wood);
  for(const y of [6,16,19])p.rect(4,y,54,2,oak);
  p.rect(3,5,56,2,snow);p.rect(3,5,54,1,white);
  for(const x of [6,51])p.rect(x,20,5,4,wood);
  for(let i=0;i<4;i++) {
    const x=10+i*14,y=10+(i+tone)%3;
    p.oval(x,y+3,7,7,night);p.oval(x,y+3,6,6,i%2?cloud:silver);p.oval(x,y+4,5,5,snow);
    p.oval(x,y-2,6,5,night);p.oval(x,y-2,5,4,i%2?snow:cloud);
    for(const dx of [-2,2])p.rect(x+dx,y-3,1,(i+tone)%3?2:1,night);
    p.oval(x,y+1,4,2,white);p.rect(x-1,y-1,2,2,night);
    p.rect(x-4,y,2,1,shade);p.rect(x+2,y,2,1,shade);
    p.line(x-5,y+3,x-3,y+6,night);p.line(x+5,y+3,x+3,y+6,night);
    if(i%2===tone%2){p.rect(x-4,y+4,9,2,i%2?rose:blue);p.rect(x+2,y+5,2,3,i%2?coral:teal);}
    if((i+tone)%3===0){p.rect(x-5,y-5,11,2,coral);p.rect(x-3,y-7,7,2,rose);p.rect(x-1,y-9,3,2,white);}
  }
  return inkCanvas(p.canvas);
}

function snowBanks(p:Pixels,r:Region) {
  const rows=r.grid!.terrain;
  for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++){
    const t=rows[y][x],u=x*TILE,v=y*TILE;
    if(t!=='s'&&t!=='g'&&t!=='p')continue;
    const n=noise(x,y,r.seed);
    const path=t==='p';
    for(let j=0;j<TILE;j++){
      const a=v+j;
      for(let i=0;i<TILE;i++){
        const b=u+i;
        const lift=Math.sin(b*.048+a*.17)+.67*Math.cos(a*.26-b*.11)+.21*noise(b>>2,a>>1,r.seed);
        const drift=path&&(j<4&&rows[y-1]?.[x]!=='p'||j>12&&rows[y+1]?.[x]!=='p'||
          i<3&&rows[y]?.[x-1]!=='p'||i>12&&rows[y]?.[x+1]!=='p');
        if(path && (!drift || lift<-.4))continue;
        p.rect(b,a,1,1,lift>1.11?white:lift>.25?'#cccfbf':lift<-.85?cloud:snow);
      }
    }
    if(path){
      if(n>.68) p.rect(u+4,v+7,6,1,snow);
      if(n>.18)for(const [i,j] of [[4,1],[8,8]]){
        p.oval(u+i,v+j+2,1,2,'#97785e');p.rect(u+i-1,v+j,2,1,'#daba8d');
      }
    }else if(n<.24) {
      p.oval(u+9,v+9,6,3,silver);p.oval(u+8,v+7,6,3,white);
      p.rect(u+6,v+5,3,1,snow);p.rect(u+12,v+6,2,1,snow);
    }else if(n>.7){
      p.rect(u+5,v+5,4,1,white);p.rect(u+10,v+9,2,1,white);
    }
  }
}

export function snowTent() {
  const p=new Pixels(58,49);
  p.oval(29,46,28,2,slate);p.rect(4,20,50,25,night);p.rect(6,23,46,21,plum);
  p.rect(28,0,2,15,night);p.poly([[29,0],[43,3],[29,7]],rose);p.line(30,1,37,2,gold);
  for(const x of [5,38]){
    p.rect(x,22,16,22,rose);p.rect(x+3,22,10,17,coral);
    for(const d of [2,8,13])p.rect(x+d,26,2,15,rose);
    p.rect(x,37,16,2,plum);p.rect(x,37,15,1,gold);
  }
  for(let y=8;y<26;y++){
    const w=2+Math.floor((y-8)*1.55);
    p.rect(29-w,y,2*w+1,2,night);
    for(let j=0;j<7;j++) {
      const a=Math.ceil(w*(2*j/7-1)),b=Math.ceil(w*(2*(j+1)/7-1));
      p.rect(29+a,y,b-a,1,j%2?j<5?white:ice:j<4?coral:rose);
    }
  }
  for(let j=0;j<7;j++){
    p.oval(5+j*8,26,4,3,night);p.oval(5+j*8,25,4,3,j%2?cream:rose);
    p.rect(5+j*8,29,1,2,gold);
  }
  p.oval(29,22,7,7,night);p.oval(29,21,6,6,blue);star(p,29,21,6,gold);
  for(let x=22;x<=37;x+=4)p.rect(x,30+Math.round(Math.sin(x)*2),2,2,gold);
  p.rect(18,43,22,3,wood);p.rect(19,44,20,1,oak);
  return inkCanvas(p.canvas);
}

// Paint a skating oval on existing paving. Every land/water edge and every
// collision still comes from the authored terrain, even after a bridge moves.
export function iceCourt(p:Pixels,r:Region) {
  const rows=r.grid!.terrain;
  if(/雪|极地|冰川|冰海|冰城|冻|冬|snow|winter/iu.test(r.name))snowBanks(p,r);
  const points=r.places.filter(o=>o.kind==='sign' && /起滑|冰场|冰心|滑冰|冰上|溜冰|冰面|绕圈|穿花/u.test(o.name));
  const edge=(x:number,y:number)=>rows[y]?.[x]!=='c';
  const iceTiles=new Set<number>();
  const key=(x:number,y:number)=>x+y*r.grid!.width;
  const queue=points.flatMap(o=>[[o.x,o.y],[o.x,o.y-1],[o.x-1,o.y],[o.x+1,o.y]]);
  if(!queue.length && /滑冰场|溜冰场|冰场|冰舞|skating|ice rink/iu.test(r.name))
    for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)if(!edge(x,y))queue.push([x,y]);
  for(const [x,y] of queue){
    if(edge(x,y)||iceTiles.has(key(x,y)))continue;
    iceTiles.add(key(x,y));
    queue.push([x+1,y],[x-1,y],[x,y-1],[x,y+1]);
  }
  if(iceTiles.size<8)return;
  for(const id of iceTiles){
    const x=id%r.grid!.width,y=Math.floor(id/r.grid!.width),u=x*TILE,v=y*TILE;
    for(let j=0;j<16;j++){
      let prev='',start=0;
      for(let i=0;i<=16;i++){
        const t=u+i,b=v+j,band=(t+Math.floor(b*.88)+Math.abs(r.seed))%123;
        const shine=(Math.sin(t*.022+b*.031)+.54*Math.cos(t*.017-b*.058));
        const color=i===16?'':(band<2||band>48&&band<60)&&shine>-.35||shine>1.29?snow:
          (band>44&&band<48&&shine>0)||shine<-1.35?pool:ice;
        if(prev!==color){if(i)p.rect(u+start,b,i-start,1,prev);prev=color;start=i;}
      }
    }
    if(edge(x,y-1)){p.rect(u,v,16,3,white);p.rect(u,v+3,16,2,teal);}
    if(edge(x-1,y))p.rect(u,v,2,16,white);
    if(edge(x+1,y))p.rect(u+14,v,2,16,white);
    if(edge(x,y+1)){p.rect(u,v+13,16,2,white);p.rect(u,v+15,16,1,pool);}
    const n=noise(x,y,r.seed);
    if(n>.66){
      const a=u+Math.floor(n*9)-3,b=v+4+Math.floor(noise(y,x,r.seed)*7);
      p.line(a,b,a+3+Math.floor(n*3),b-1,white);if(n>.87)p.rect(a+5,b-3,1,4,white);
    }
  }
  const inside=(x:number,y:number)=>x>=0 && x<r.grid!.width*TILE && iceTiles.has(key(x>>4,y>>4));
  for(const o of r.places) {
    const clue=o.kind==='sign'&&clueFor(o.name);
    if(!['iceStar','blueFlag','redFlag','startLine'].includes(clue||''))continue;
    const a=o.x*TILE+8,b=o.y*TILE+10;
    if(clue==='startLine')continue;
    if(clue==='redFlag'){
      for(let k=-41;k<42;k++)for(const d of [-1,1]){
        const v=b+Math.round(Math.sin(k*.09)*d*15);
        if(inside(a+k,v)){p.rect(a+k,v,1,1,white);p.rect(a+k,v+1,1,1,pool);}
      }
      continue;
    }
    for(const rad of clue==='iceStar'?[20,21]:[19,21,31,32]){
      for(let i=0;i<188;i++){
        const u=Math.round(a+Math.cos(i/30)*rad),v=Math.round(b+Math.sin(i/30)*rad*.63);
        if(inside(u,v))p.rect(u,v,1,1,rad%2===0?white:pool);
      }
    }
  }
}
