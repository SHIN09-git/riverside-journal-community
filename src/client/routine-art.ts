import {border,workSurface} from './handwork-art';
import {filling,oven} from './pastry-art';
import {fanCoral,nightCrab} from './reef-art';
import {seal,grandstand} from './rink-art';
import type {RoutinePlay} from './routine-play';
import type {Pixels,XY} from './pixels';

const night='#142533',ink='#231927',blue='#23698b',teal='#309ab3',deep='#215371',green='#318044',
  pool='#77b8b3',ice='#9dd6ce',shadow='#407787',sky='#4dabb8',mist='#c2e4d1',cream='#ffedbf',white='#fff5da',
  gold='#ffda76',brass='#f6b44f',wood='#633634',copper='#c78054',rose='#a33740',red='#cf5142',peach='#ffcfa5';
const crabs:HTMLCanvasElement[]=[];
const bleachers:HTMLCanvasElement[]=[];
function spark(p:Pixels,x:number,y:number,n=2){
  p.rect(x-n,y,n*2+1,1,white);p.rect(x,y-n,1,n*2+1,white);p.rect(x,y,1,1,gold);
}
function medal(p:Pixels,x:number,y:number,on:boolean) {
  p.oval(x,y,4,4,night);p.oval(x,y,3,3,on?brass:blue);
  if(on){p.oval(x,y-1,2,2,gold);p.rect(x-1,y-2,2,1,white);}
  else p.rect(x-1,y,3,1,sky);
}

function submerged(p:Pixels,a:RoutinePlay,clock:number,t:number,offset:number) {
  const {depth,step,done}=a,x=132,z=done?t:0,link=6;
  p.rect(0,0,192,80,night);
  for(const [i,c] of [teal,blue,deep,shadow,deep].entries())p.rect(0,2+i*14,192,15,c);
  for(let x=-20;x<240;x+=39)p.poly([[x,1],[x+13,1],[x-21,45],[x-44,45]],blue);
  for(let i=0;i<22;i++)p.rect((i*19+clock)%196-4,4+i*17%57,2+i%9,1,i%3?sky:pool);
  for(let i=0;i<20;i++){
    const y=67+i*5%7,u=i*10;
    p.oval(u,y,14,7,night);p.oval(u,y,13,6,shadow);p.oval(u,y+2,13,5,deep);
  }
  fanCoral(p,8,71,24);fanCoral(p,79,70,16,7);fanCoral(p,97,73,19,3);
  // The golden clapper slides up the guide, a link at a time.
  p.rect(x-2,2,4,50,night);p.rect(x-1,2,2,50,copper);
  p.oval(x,25,16,15,wood);p.oval(x,25,15,14,brass);p.oval(x,23,12,12,gold);p.rect(x-3,8,6,4,wood);
  p.poly([[x-15,20],[x+15,20],[x+23,32],[x-23,32]],wood);
  p.poly([[x-14,18],[x+14,18],[x+21,30],[x-21,30]],brass);
  p.rect(x-17,24,35,2,copper);p.rect(x-11,18,6,6,gold);p.rect(x-9,16,5,3,white);
  p.oval(x,32,24,6,ink);p.oval(x,31,23,5,gold);p.oval(x,32,21,4,wood);
  p.oval(x,32,6,3,brass);p.oval(x,32,4,2,cream);
  for(let i=0;i<depth;i++){
    const y=32+(i+1)*link;
    p.rect(x-1,y-5,3,5,ink);p.rect(x,y-6,1,5,copper);p.rect(x-4,y,9,1,night);
  }
  const y=32+(depth-step+offset)*link;
  if(!done||z<.68){
    p.oval(x,y,6,4,ink);p.oval(x,y,5,3,brass);p.oval(x,y-1,4,2,gold);p.rect(x-2,y-2,3,1,white);
    if(step===depth)spark(p,x-5,y-4,3);
  }
  p.rect(165,5,21,69,ink);p.rect(166,6,19,67,deep);
  for(let i=0;i<depth;i++){
    const y=58-i*10;medal(p,175,y,i<step);
    if(i<step)p.rect(174,y-5,3,1,gold);
  }
  p.oval(175,12,5,5,wood);p.oval(175,12,4,4,gold);p.oval(175,12,3,3,night);
  if(step===depth)spark(p,175,12);
  const u=Math.round(37+95*z),v=Math.round(44-z*17+Math.sin(4*Math.PI*z)*2);
  if(done)for(let i=0;i<3;i++){
    const rad=Math.round(((clock+i*5)%16)*.95)+24;
    for(const d of [-1,1])for(let j=-6;j<=6;j++)p.rect(x+d*(rad-Math.floor(j*j/18)),28+j,1,1,i===1?ice:pool);
  }
  const id=clock%4;
  p.ctx.drawImage(crabs[id]??=nightCrab(id,false),u-24,v);
  for(let j=0;j<8;j++){
    const x=u-13+j*21%23,y=v+6-(j*13+clock*2)%45;
    p.oval(x,y,2,2,pool);p.oval(x,y,1,1,deep);p.rect(x-1,y-1,1,1,white);
  }
}

function rink(p:Pixels,clock:number,bowing:boolean) {
  p.rect(0,0,192,80,night);p.rect(0,1,192,19,deep);
  for(let i=0;i<3;i++){
    const s=bleachers[i]??=grandstand(i);
    p.ctx.drawImage(s,3+i*62,bowing?1:-2);
    if(bowing)for(let j=0;j<4;j++){
      const x=13+i*62+j*14;
      p.oval(x,15,6,6,night);p.oval(x,15,5,5,ice);p.oval(x,17,4,3,white);
      p.rect(x-3,15,2,1,night);p.rect(x+2,15,2,1,night);p.rect(x-1,18,3,1,night);
    }
  }
  p.rect(0,22,192,58,ice);p.rect(0,22,192,2,white);p.rect(0,24,192,1,pool);
  for(let j=0;j<5;j++){
    const x=12+j*53;
    p.poly([[x,26],[x+20,26],[x-34,80],[x-54,80]],mist);
    p.line(x+24,26,x-30,79,mist);
  }
  for(let j=0;j<20;j++)p.rect(j*29%189,28+j*19%50,1+j%4,1,j%2?pool:white);
  for(let i=0;i<5;i++)if((clock+i*2)%8<2)spark(p,15+i*37,34+i*23%40,1);
}
function actor(p:Pixels,x:number,y:number,d:number,k:number,bow=false,heel=false) {
  p.ctx.save();p.ctx.translate(Math.round(x),Math.round(y));p.ctx.scale(d,1);
  p.oval(0,-1,11,2,shadow);p.oval(1,-1,9,1,pool);
  for(const side of [-1,1]){
    const u=side===1?3:-4-k,v=side===1&&heel?3:0;
    p.rect(u-2,-6-v,5,5,night);p.rect(u-1,-4-v,4,2,wood);p.rect(u-2,-1-v,7,1,night);p.rect(u-1,-1-v,5,1,white);
  }
  p.oval(0,-9,6,5,night);p.rect(-4,-12,9,7,green);p.rect(-4,-7,9,1,gold);p.rect(2,-12,2,5,'#70c34e');
  p.line(-5,-11,-11,-11+k,night);p.line(-5,-10,-11,-10+k,green);p.rect(-12,-11+k,3,3,peach);
  p.line(-9,-12,-17,-15+k,rose);p.line(-9,-13,-17,-16+k,red);p.rect(-17,-17+k,4,3,red);
  p.rect(-6,-14,11,3,rose);p.rect(-7,-14,10,1,red);
  const u=bow?5:1,v=bow?-14:-19;
  p.oval(u,v,7,7,ink);p.oval(u,v,6,6,wood);
  p.rect(u-2,v-2,9,7,peach);p.rect(u+3,v,1,bow?1:3,night);p.rect(u-2,v-3,4,2,wood);
  p.rect(u-3,v-4,9,2,wood);p.rect(u-4,v-5,6,1,'#914b39');p.rect(u-4,v,2,2,peach);
  p.line(3,-9,9,-10-k,green);p.rect(8,-11-k,3,3,peach);
  p.ctx.restore();
}
const polar=(angle:number,r:number,s:number):XY=>[Math.round(96+r*Math.cos(angle)),Math.round(52+s*Math.sin(angle))];
function arc(p:Pixels,r:number,s:number,angle:number) {
  let [x,y]=polar(0,r,s);
  for(let j=1;j<=96;j++){
    const a=Math.PI*j/48,[u,v]=polar(a,r,s);
    p.line(x,y,u,v,a<=angle?blue:white);
    if(a<=angle)p.line(x,y-1,u,v-1,white);
    x=u;y=v;
  }
}
function skating(p:Pixels,a:RoutinePlay,t:number,clock:number,age:number,beat:number) {
  const {task,step:i,done}=a,bow=task==='curtain'&&done;
  rink(p,clock,bow);
  let u=120,v=62,d=-1,x=73,y=62,face=1;
  const travel=i-1+t,k=Math.round(Math.sin(t*Math.PI)*3);
  if(task==='circle'){
    const angle=Math.max(0,travel)*Math.PI/2;
    arc(p,72,21,angle);arc(p,40,12,angle);
    [x,y]=polar(angle,72,21);[u,v]=polar(angle+.42*Math.sin(angle),40,12);
    face=d=Math.cos(angle+Math.PI/4)>0?1:-1;
    p.rect(93,39,2,17,night);p.rect(94,39,1,15,cream);p.rect(95,40,10,7,blue);p.rect(95,41,8,1,ice);
    p.oval(94,39,2,2,brass);
    for(let j=0;j<(a.strides[i]??0);j++){
      const [ax,ay]=polar(i*Math.PI/2+.52+j*.31,72,21);
      medal(p,ax,ay,true);
    }
    for(let j=0;j<i;j++)spark(p,76+j*14,28,2);
  }else if(task==='weave'){
    for(const s of [-1,1]) {
      for(let j=-60;j<=60;j++){
        const u=j+96,v=49+Math.round(15*Math.sin(j*Math.PI/60))*s;
        p.rect(u,v,1,1,white);if(j%3===0)p.rect(u,v+1,1,1,shadow);
      }
      const x=96+s*72;
      p.rect(x,29,2,23,night);p.rect(x,30,1,21,cream);p.rect(x-5,51,12,3,deep);
      p.rect(x+1,30,11,8,rose);p.rect(x+2,30,7,6,red);p.rect(x+3,31,2,4,gold);
    }
    const move=a.side*(i%2?1:-1);
    u=96+move*49*(i%2?t*2-1:1);
    v=42-(i%2?k*2:0);d=-move;
    x=96+move*49*(i%2?1:1-2*t);
    y=71-(i%2?0:k*2);face=i%2?-move:move;
    if(i%2)medal(p,96-move*50,68,true);
    for(let j=0;j<3;j++)medal(p,84+j*12,31,j<Math.floor(i/2));
  }else{
    const move=i===0?1:i===1?1-t:0;
    x=70-move*35;u=126+move*34;
    for(const s of [-1,1]){
      const x=96+s*27;
      p.rect(x-18,64,37,1,white);p.rect(x-13,66,28,1,blue);
    }
    if(i>=2)medal(p,90,36,true);
    if(i>=3)medal(p,102,36,true);
    p.poly([[96,44],[100,55],[112,58],[101,62],[96,74],[91,62],[80,58],[92,55]],blue);
    p.poly([[96,47],[99,56],[109,58],[100,61],[96,71],[92,61],[83,58],[93,56]],white);
    p.oval(96,58,3,3,brass);
    if(i===3||done){
      const taps=done?2:Number(age>=beat)+Number(age>=2*beat);
      for(let j=0;j<taps;j++)spark(p,117+j*10,38,3);
      if(!done&&age>=beat&&age<beat*2+200&&(age%beat)<180)v-=4;
    }
    if(bow){p.oval(u-15,61,3,2,pool);p.oval(u-15,61,2,1,white);}
  }
  const hero=()=>actor(p,x,y,face,k,bow,task==='curtain'&&(i===2||i===3)&&t<.7);
  if(y<v)hero();
  seal(p,u,v,clock%4,d,bow);
  if(y>=v)hero();
  if(done)for(let j=0;j<8;j++)spark(p,20+j*22,25+(j*7+clock*2)%46,j%3?1:2);
}

// Time only animates the result of a move. Each puzzle is playable at rest.
export function routineArt(a:RoutinePlay,frame:{picked:number;age:number;clock:number;beat:number;pull:number},p=workSurface()){
  const {picked,age,clock,beat,pull}=frame;
  const life=a.task==='bell'&&a.done?1300:a.task==='circle'||a.task==='weave'?780:450;
  const t=picked===-1||a.miss?1:Math.max(0,Math.min(1,age/life));
  const ease=t*t*(3-2*t);
  switch(a.task){
    case 'apple':case 'scallion':filling(p,a,picked,ease,clock);break;
    case 'crust':case 'honey':oven(p,a,1-ease,clock);break;
    case 'bell':submerged(p,a,clock,ease,(1-ease)*pull);break;
    case 'circle':case 'weave':case 'curtain':skating(p,a,ease,clock,age,beat);break;
  }
  return border(p);
}
