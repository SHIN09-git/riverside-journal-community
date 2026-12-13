import {border,grain,workSurface} from './handwork-art';
import {type Pixels} from './pixels';
import type {CoastStop} from '../contracts/coast';
import {type CardBoard,cutout,fish,floes,pressCake,stencil,puppet} from '../world/postcard-game';

const ink='#301937',wine='#792d47',wood='#aa5140',burnt='#c75d35',rose='#e6455b',blush='#ff8b7c',
  amber='#ffac32',gold='#ffde70',flour='#fff8dd',frost='#eee9ff',lavender='#b0a7ff',lilac='#7668c0',
  blue='#47468f',depth='#352d63',pumpkin='#ff7c34',drizzle='#efb28b';
const colours=[gold,blush,lavender,amber,'#ffbb86'];
function glint(p:Pixels,x:number,y:number,c=flour){
  p.rect(x-2,y,5,1,c);p.rect(x,y-2,1,5,c);
}
function sky(p:Pixels){
  p.rect(0,0,192,80,depth);p.rect(0,23,192,57,blue);p.rect(0,35,192,45,lilac);
  for(let i=0;i<32;i++)p.rect(5+(i*29)%182,3+(i*13)%28,1,1,i%3===0?gold:frost);
  for(let x=0;x<195;x+=16){
    p.oval(x,40,10,4,blue);p.rect(x,33-x%7,8,8,blue);p.rect(x+2,35-x%7,2,2,gold);
  }
  p.rect(0,43,192,38,depth);
  for(let i=0;i<67;i++)p.rect((i*51)%190,45+i*13%32,2+i%9,1,i%7===0?drizzle:blue);
}
function oven(p:Pixels,{tray,done}:CardBoard,preview:number){
  grain(p,0);
  p.rect(8,6,85,68,ink);p.rect(10,7,81,65,amber);
  p.rect(11,8,79,63,burnt);p.rect(12,9,77,61,ink);
  const valid=!!pressCake(tray,preview),shadow=stencil(tray,preview);
  for(let i=0;i<20;i++){
    const u=i%5,v=Math.floor(i/5),x=13+u*15,y=10+v*15,j=tray[i];
    const on=!done&&shadow.some(([sx,sy])=>sx===u&&sy===v);
    p.rect(x,y,14,14,j<0?wine:wood);
    if(j>=0){
      const colour=colours[j];
      p.rect(x+1,y,12,13,colour);p.rect(x,y+1,14,11,colour);
      p.rect(x+2,y+1,9,1,flour);
      if(u>0&&tray[i-1]===j)p.rect(x-3,y+2,5,9,colour);
      if(v>0&&tray[i-5]===j)p.rect(x+2,y-3,9,5,colour);
      if(j===0)glint(p,x+7,y+7,wood);
      else if(j===1){p.rect(x+3,y+6,8,2,wine);p.rect(x+10,y+5,1,4,wine);}
      else for(let k=0;k<j;k++)p.rect(x+3+(k*5)%8,y+4+(k*3)%7,2,2,wood);
    }
    if(on){
      const edge=valid?flour:rose;
      p.rect(x,y,14,2,edge);p.rect(x,y+12,14,2,edge);p.rect(x,y,2,14,edge);p.rect(x+12,y,2,14,edge);
      if(!valid){p.line(x+4,y+4,x+9,y+9,flour);p.line(x+9,y+4,x+4,y+9,flour);}
    }
    if(tray.indexOf(-1)===i)glint(p,x+7,y+7,gold);
  }
  p.rect(101,6,82,68,ink);p.rect(103,8,78,64,drizzle);p.rect(105,10,74,60,wine);
  for(let i=0;i<5;i++){
    const current=!done && i===preview%5,used=tray.includes(i),size=4;
    const shape=cutout(current?preview:i);
    const center=(n:number)=>Math.floor((Math.min(...shape.map(d=>d[n]))+Math.max(...shape.map(d=>d[n]))+1)*size/2);
    const x=118+(i%3)*24+(i>=3?12:0),y=i>=3?54:26;
    p.oval(x,y,11,11,current?gold:wood);p.oval(x,y,10,10,current?ink:wine);
    for(const [u,v]of shape){
      const a=x-center(0)+u*size,b=y-center(1)+v*size;
      p.rect(a,b,size,size,used?wood:colours[i]);p.rect(a,b,size,1,used?wood:flour);
    }
    if(used){p.line(x-4,y,x-1,y+3,flour);p.line(x-1,y+3,x+5,y-4,flour);}
  }
  if(done)for(let i=0;i<5;i++)glint(p,24+i*14,9+i*13);
}
function reef(p:Pixels,{crabs}:CardBoard){
  sky(p);p.oval(92,14,10,10,flour);p.oval(97,12,9,9,depth);
  p.rect(0,48,192,5,ink);p.rect(0,49,192,3,burnt);
  for(let i=0;i<28;i++)p.line(i*7,49,i*7+3,51,gold);
  crabs.forEach((n,i)=>{
    const x=21+i*25;
    p.oval(x,52,9,4,ink);p.oval(x,51,9,3,wood);p.rect(x-6,49,13,1,drizzle);
    if(!n){glint(p,x,40,gold);p.rect(x-2,49,5,2,flour);return;}
    const c=n===1?amber:rose,l=n===1?gold:blush;
    for(const side of [-1,1]){
      for(let j=0;j<3;j++){
        const a=x+side*(3+j*2);
        p.line(a,42,a+2*side,47,c);p.rect(a+2*side,47,2,1,l);
      }
      p.line(x+side*4,40,x+side*9,35,ink);
      p.rect(x+side*9-2,32,5,5,c);p.rect(x+side*9-2,30,2,3,l);p.rect(x+side*9+1,30,2,3,l);
    }
    p.oval(x,40,8,5,ink);p.oval(x,40,7,4,c);p.oval(x,41,5,2,l);
    for(const a of [-3,3]){
      p.rect(x+a-2,34,5,5,ink);p.rect(x+a-1,35,3,3,flour);p.rect(x+a+(n>0?0:-1),36,2,2,ink);
    }
    p.rect(x-1,41,3,1,ink);
    p.line(x-n*3,24,x+n*3,24,l);
    p.line(x,21,x+n*3,24,l);p.line(x,27,x+n*3,24,l);
  });
}
function rink(p:Pixels,{ice}:CardBoard){
  sky(p);
  p.rect(24,3,144,74,depth);p.rect(25,4,142,72,lavender);
  for(let i=0;i<40;i++){
    const x=33+i%8*18,y=11+Math.floor(i/8)*14;
    p.rect(x-8,y-6,17,13,(i+Math.floor(i/8))%2?frost:'#d7ccff');
    if(floes.includes(i)){
      p.oval(x,y+1,8,5,blue);p.oval(x,y,7,5,lilac);p.oval(x-1,y-2,6,4,flour);
      p.rect(x+1,y-1,4,2,lavender);continue;
    }
    if(ice.path.includes(i))p.rect(x-1,y,3,2,lilac);
    if(i===39){
      p.rect(x+2,y-7,2,13,ink);
      p.poly([[x+2,y-7],[x+2,y],[x-8,y-4]],rose);
    }
    const n=fish.indexOf(i);
    if(n>=0&&!(ice.collected&(1<<n))){
      p.poly([[x-6,y-3],[x-6,y+4],[x-1,y]],wine);p.oval(x+1,y,5,3,wine);p.oval(x+1,y,4,2,amber);
      p.rect(x+2,y-1,2,1,ink);
    }
    if(ice.p===i){
      p.oval(x,y+4,7,2,blue);p.oval(x,y,6,5,ink);p.oval(x,y,5,4,flour);
      p.rect(x-4,y-1,2,2,ink);p.rect(x+3,y-1,2,2,ink);p.rect(x-1,y+1,3,1,ink);
      p.rect(x-5,y+4,11,2,rose);p.rect(x+4,y+2,4,2,rose);
    }
  }
  for(let i=0;i<3;i++){
    const y=19+i*20,c=ice.collected&(1<<i)?amber:blue;
    p.oval(11,y,5,3,c);p.poly([[14,y],[19,y-4],[19,y+4]],c);p.rect(9,y-1,1,1,ink);
  }
}
function booth(p:Pixels,m:number[]){
  p.rect(0,0,192,80,ink);p.rect(10,6,172,65,burnt);p.rect(17,7,158,62,amber);
  p.oval(96,39,68,39,gold);p.rect(20,61,152,9,burnt);
  for(let i=0;i<8;i++)p.oval(19+i*21,64,13,4,wood);
  for(let i=0;i<6;i++)p.oval(i*36+2,3,25,8,wine);
  for(const s of [-1,1]){
    const edge=s<0?0:191;
    p.poly([[edge,0],[edge+s*-42,0],[edge-s*15,44],[edge-s*34,75],[edge,75]],wine);
    for(const x of [6,14,23,32])p.line(edge-s*x,1,edge-s*11,42,rose);
    p.rect(edge+(s>0?-22:0),42,23,2,gold);
  }
  p.rect(0,68,192,12,ink);p.rect(0,69,192,2,drizzle);
  for(let i=0;i<14;i++)p.oval(i*15,79,6,4,wine);
  const [actor,tool]=m,final=m.length===4?puppet(m).id:m[2];
  const mx=[99,104,121,91][final]??99,my=[45,24,55,36][final]??(m.length<2?57:27);
  if(final===1){p.rect(120,15,2,51,ink);p.poly([[118,21],[91,53],[118,53]],wine);p.poly([[83,55],[144,55],[133,67],[98,67]],ink);}
  if(final===0){p.rect(83,54,36,10,ink);p.rect(80,52,42,3,ink);p.rect(98,58,6,6,rose);}
  if(final===2)for(let i=0;i<4;i++){p.oval(75+i*19,38+i%2*7,5,2,wine);p.rect(77+i*19,37+i%2*7,1,1,gold);}
  if(final===3){p.oval(92,46,18,17,ink);p.oval(88,41,15,16,gold);p.rect(100,51,8,14,ink);}
  if(tool===0){p.line(58,55,78,16,ink);p.line(78,16,mx,my,ink);}
  if(tool===1){p.line(58,55,mx,my,ink);p.oval(mx,my+3,13,7,ink);}
  if(tool===2){p.line(58,55,mx,my,ink);p.oval(mx,my,14,13,ink);p.oval(mx,my,12,11,amber);}
  p.oval(mx,my,10,10,drizzle);p.oval(mx,my-1,9,9,flour);glint(p,mx+14,my-6);
  if(actor===0){
    p.oval(54,55,9,13,ink);p.oval(54,40,12,11,ink);
    for(const x of [43,58])p.poly([[x,36],[x+1,23],[x+10,34]],ink);
    p.oval(38,57,6,8,ink);p.oval(36,55,5,6,gold);p.rect(39,60,11,5,ink);
    p.rect(49,39,3,2,gold);p.rect(58,39,3,2,gold);
  }else if(actor===1){
    p.oval(53,44,13,10,ink);p.poly([[43,44],[31,33],[31,54]],ink);p.oval(59,41,2,2,gold);
    p.line(51,49,51,68,ink);p.line(52,49,52,68,ink);
  }else if(actor===2){
    p.oval(54,60,11,12,ink);p.oval(55,40,9,12,ink);p.rect(60,39,7,5,ink);p.rect(58,36,2,2,gold);
    p.rect(42,29,25,5,ink);p.oval(52,26,10,5,ink);p.rect(42,28,20,2,wine);
    p.oval(65,46,8,2,wine);
  }
}
function lanterns(p:Pixels,m:number[],beat:number){
  sky(p);
  for(let i=0;i<12;i++){
    const x=16+i*14+(i>=4?3:0)+(i>=8?3:0),n=m[i];
    const c=beat===i?flour:n===undefined?lilac:n===5?drizzle:colours[n];
    const y=n===undefined||n===5?38:48-n*7;
    p.rect(x,0,1,y,drizzle);p.rect(x-3,y-8,7,3,ink);p.rect(x-3,y+6,7,2,ink);
    p.oval(x,y,6,7,wine);p.oval(x,y,5,6,c);
    if(n===undefined||n===5)p.oval(x,y,4,5,depth);
    if(n===5)p.rect(x-2,y,5,1,drizzle);
    else if(n!==undefined){p.rect(x-2,y-4,1,7,flour);p.rect(x+2,y-4,1,7,flour);}
    p.rect(x,y+8,1,4,rose);p.rect(x-1,y+11,3,2,blush);
    if(beat===i||beat<0&&i===m.length)glint(p,x,68);
  }
}
export function imprintArt(stop:CoastStop,s:CardBoard,moves:number[],tool=0,beat=-1){
  const p=workSurface();
  if(stop==='oven')oven(p,s,tool);
  if(stop==='reef')reef(p,s);
  if(stop==='ice')rink(p,s);
  if(stop==='sail')booth(p,moves);
  if(stop==='stage')lanterns(p,moves,beat);
  return border(p);
}
