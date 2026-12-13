import {Pixels,random,type XY} from './pixels';
import type {Gesture,Horn,SoundMark} from '../contracts/handwork';
import {windCourse} from '../contracts/handwork';
import {letter,signalLamp} from './trade-art';

const ink='#231927',night='#142533',shadow='#284758',blue='#23698b',cyan='#309ab3',ice='#9dd6ce',aqua='#69bfc2',
 sky='#77b8b3',mist='#c2e4d1',dark='#365769',fern='#246545',green='#51ad47',petal='#b97a88';
const umber='#503332',walnut='#7c4036',plank='#914b39',brass='#c78054',peach='#e89963',gold='#ffda76',sun='#f6b44f',
 linen='#f0d8a4',paper='#fff5da',cream='#ffedbf',red='#cf5142',wine='#722438',rose='#e67547';

export const surface={w:192,h:80};
export function workSurface(){return new Pixels(surface.w,surface.h);}
function box(p:Pixels,x:number,y:number,w:number,h:number,fill:string,edge=ink){
  p.rect(x,y,w,h,edge);p.rect(x+1,y+1,w-2,h-2,fill);
}
export function border(p:Pixels){
  for(const [a,b]of [[0,0],[191,0],[191,79],[0,79]]){
    const dx=a>0?-1:1,dy=b>0?-1:1;
    p.line(a,b,a+dx*191,b,ink);p.line(a,b,a,b+dy*79,ink);
    p.line(a+dx,b+dy,a+dx*8,b+dy,brass);p.line(a+dx,b+dy,a+dx,b+dy*8,brass);
    p.rect(a?187:3,b?75:3,2,2,gold);
  }
  return p.canvas;
}
export function grain(p:Pixels,y:number){
  const rng=random(13);
  for(let j=y;j<80;j+=8){
    p.rect(0,j,192,8,plank);p.rect(0,j,192,1,umber);p.rect(0,j+1,192,1,brass);
    for(let i=0;i<15;i++)p.rect(Math.floor(rng()*190),j+2+Math.floor(rng()*6),3+Math.floor(rng()*16),1,i%4?walnut:brass);
  }
}

function paneFrame(p:Pixels,cold:boolean) {
  p.rect(0,0,192,80,cold?shadow:walnut);
  for(let x=8;x<189;x+=35){
    p.rect(x,4,30,64,cold?blue:cyan);
    p.rect(x,6,29,35,cold?cyan:sky);p.rect(x,26,29,12,cold?sky:ice);
    p.rect(x+1,5,2,63,cold?dark:blue);p.rect(x,5,29,2,blue);
    p.rect(x-2,5,1,61,cold?sky:brass);
    p.line(x+7,18,x+16,9,cold?ice:mist);p.line(x+9,19,x+14,14,cold?ice:mist);
  }
  p.rect(0,37,192,4,cold?shadow:walnut);p.rect(0,37,192,1,cold?ice:brass);
  grain(p,67);
}
function daffodil(p:Pixels,x:number,y:number,i:number) {
  p.line(x,y-10,x+2,y,fern);p.line(x+2,y,x+5,y-5,green);p.line(x+2,y,x-5,y-7,fern);
  p.rect(x-1,y-14,3,9,i%3?paper:gold);p.rect(x-4,y-11,9,3,i%3?paper:gold);
  p.rect(x-2,y-12,5,5,i%3?cream:peach);p.rect(x,y-11,3,3,sun);p.rect(x+2,y-11,1,2,brass);
}
function snow(p:Pixels,x:number,y:number) {
  p.rect(x-2,y,5,1,paper);p.rect(x,y-2,1,5,paper);p.rect(x-1,y-1,3,3,mist);p.rect(x,y,1,1,paper);
}
export function paneArt(seen:number,clock:number,p=workSurface()) {
  paneFrame(p,false);
  const rng=random(473);
  for(let j=0;j<11;j++) {
    const x=j*10;
    p.oval(x,60,9,5,fern);p.oval(x,55+Math.floor(rng()*5),6,5,green);
    daffodil(p,x+4,62-Math.floor(rng()*8),j);
  }
  const sunY=18+Math.round(Math.sin(clock/17));
  p.oval(28,sunY,11,11,cream);p.oval(28,sunY,9,9,gold);p.oval(29,sunY,6,6,paper);
  p.poly([[4,7],[20,7],[54,36],[38,36]],mist);
  p.line(12,9,43,36,cream);p.line(20,10,49,36,paper);
  p.rect(98,4,88,64,blue);p.rect(99,5,86,60,cyan);
  p.ctx.save();p.ctx.beginPath();p.ctx.rect(99,5,84,60);p.ctx.clip();
  for(let i=0;i<64;i++){
    const x=100+Math.floor(rng()*84),y=6+Math.floor(rng()*58);
    const k=i%2?1:-1;
    p.line(x,y,x+k*5,y-5,i%3?aqua:ice);
    p.line(x,y,x+k*2,y-6,i%3?aqua:mist);
    p.rect(x,y,1,1,paper);
  }
  for(const [a,b] of [[101,40],[117,9],[168,8],[174,63],[102,64]]){
    for(const v of [-1,1]){
      p.line(a,b,a+13,b-v*10,ice);
      for(let j=1;j<=3;j++){p.line(a+3*j,b-v*2*j,a+3*j,b-v*(2*j+4),mist);p.line(a+3*j,b-v*2*j,a+3*j+5,b-v*2*j,paper);}
    }
  }
  p.ctx.restore();
  for(const x of [1,90,183]){
    box(p,x,2,8,66,walnut);p.rect(x+1,3,2,63,brass);
    for(const y of [11,53]){box(p,x-1,y,10,6,brass);p.rect(x+2,y+1,2,2,gold);}
  }
  for(const i of [0,1]){
    const x=50+i*93;
    if(seen&(1<<i)){
      const rim=i?blue:gold,warm=i?shadow:cream,side=i?1:-1;
      for(const [extra,color] of [[1,rim],[0,warm]] as const){
        p.oval(x,41,10+extra,11+extra,color);
        // Four spread fingers. Both thumbs face the centre mullion.
        for(const [v,h,dx] of [[-7,14,-2],[-2,18,-1],[3,15,1],[8,10,3]]) {
          const a=x+v*side,b=34-h;
          p.oval(a+dx*side,b,1+extra,2+extra,color);
          for(let j=0;j<h+4;j++)p.rect(a+side*dx*(1-j/h)-1-extra,b+j,3+2*extra,1,color);
        }
        for(let j=0;j<=10;j++)p.oval(x-(7+j)*side,45-j,2+extra,2+extra,color);
        p.oval(x-side*17,34,2+extra,3+extra,color);
      }
      if(i) {
        const y=51+(clock>>1)%13;
        p.rect(x+1,48,1,y-47,ice);p.oval(x+1,y,2,2,paper);
      }
    }else{
      const y=36+Math.round(Math.cos(clock/7)*2);
      p.oval(x,y,8,8,shadow);p.oval(x,y,7,7,linen);p.oval(x,y,6,6,walnut);
      p.rect(x-1,y-4,2,9,paper);if(i)p.rect(x+2,y-4,2,9,paper);
    }
    p.rect(x-31,66,62,3,seen&(1<<i)?gold:walnut);
  }
  return border(p);
}

export function valveArt(step:number,cloth:boolean,clock:number,p=workSurface()) {
  paneFrame(p,true);
  const closed=step%2;
  // The mouth and the tray stay fixed. Only the stop, indicator and
  // flow respond to the player's hand.
  for(let i=0;i<13;i++){
    const x=i*15;
    if(x<110||x>163)daffodil(p,x+4,68-i%4,1);
  }
  box(p,45,1,104,14,plank);p.rect(47,3,100,4,peach);p.rect(49,3,96,1,gold);
  box(p,39,7,17,58,plank);p.rect(41,8,5,55,peach);p.rect(42,8,2,55,gold);
  for(const y of [13,51]){box(p,35,y,25,9,walnut);p.rect(36,y+1,23,2,peach);p.rect(40,y+4,3,3,brass);}
  for(const x of [65,103]){box(p,x,0,8,18,brass);p.rect(x+1,1,2,16,peach);}
  box(p,130,7,20,16,plank);p.rect(132,8,4,15,peach);box(p,125,19,30,9,brass);
  p.rect(126,20,28,2,gold);p.oval(140,27,14,3,umber);p.oval(140,27,11,2,night);
  for(let j=0;j<8;j++)p.rect(126+4*j,26,3,j%3+2,ice);
  box(p,10,24,19,25,shadow);p.rect(16,27,3,18,ink);
  for(let y=28;y<=44;y+=4)p.rect(19,y,y%8?5:3,1,linen);
  box(p,12,closed?42:26,12,5,closed?red:gold);
  p.oval(48,35,11,11,night);p.oval(48,35,9,9,brass);p.oval(48,35,7,7,walnut);
  const y=closed?47:25;
  for(let v=-2;v<=2;v++)p.line(48,35+v,82,y+v,v===-1?gold:v===0?peach:night);
  p.oval(48,35,3,3,sun);p.oval(48,35,1,1,paper);
  box(p,71,y-6,25,12,wine);p.rect(73,y-5,21,6,red);p.rect(76,y-4,13,2,peach);
  for(let i=0;i<3;i++)box(p,56+i*10,62,9,7,i<step?gold:shadow);
  if(cloth){
    p.poly([[104,57],[168,57],[183,73],[93,73]],ink);p.rect(106,59,60,8,night);
    p.line(99,72,180,72,dark);p.line(101,70,110,59,dark);
  }else{
    p.poly([[106,58],[173,58],[163,74],[116,74]],night);p.poly([[109,59],[170,59],[162,72],[117,72]],blue);
    p.oval(139,58,34,6,night);p.oval(139,57,33,5,ice);p.oval(139,57,29,4,blue);
    p.rect(122,64,37,1,cyan);for(const x of [122,138,154])p.rect(x,66,3,3,cream);
  }
  for(let i=0;i<11;i++){
    const y=(clock*2+i*11)%25;
    const x=139+Math.round(Math.sin(i*2+clock*.09)*8);
    if(!closed){
      if(i%4===0)snow(p,x,32+y);
      else p.rect(x,32+y,2,2,paper);
    }
    if(i<(step>=2?10:5))p.rect(115+i*13%48,(cloth?62:55)+i%3,3,1,i%2?paper:mist);
  }
  return border(p);
}
function sea(p:Pixels,horizon:number,frame:number,dusk=false){
  const rng=random(901);
  p.rect(0,0,192,80,dusk?shadow:blue);
  p.rect(0,0,192,horizon,dusk?sky:ice);p.rect(0,horizon-9,192,9,dusk?ice:mist);
  for(let i=0;i<10;i++){
    const x=i*21,y=Math.round(horizon-6-rng()*10);
    p.poly([[x-14,horizon],[x-1,y],[x+9,y-2],[x+22,horizon]],dusk?'#59909b':sky);
    p.rect(x+Math.floor(rng()*10),y+4,16,1,dusk?sky:mist);
  }
  for(let i=0;i<8;i++)p.rect(rng()*172,horizon-7+Math.floor(rng()*7),10+rng()*26,1,dusk?ice:mist);
  p.rect(0,horizon,192,2,dusk?'#407787':aqua);
  for(let i=0;i<117;i++){
    const y=horizon+2+Math.floor(rng()*(78-horizon)),x=Math.floor(rng()*202)-5+Math.sin(i+frame*.38)*2;
    p.rect(x,y,2+rng()*12,1,i%7?dusk?dark:cyan:i%2?ice:sky);
  }
}
function nail(p:Pixels,x:number,y:number){
  p.rect(x,y,3,3,umber);p.rect(x,y,2,2,sun);p.rect(x,y,1,1,paper);
}
function fish(p:Pixels,x:number,y:number,w:number,c:string){
  p.oval(x,y,w,Math.floor(w*.55),c);
  p.poly([[x-w+2,y],[x-w-4,y-3],[x-w-3,y],[x-w-4,y+4]],c);
  p.rect(x+w-2,y-2,2,2,paper);p.rect(x+w-1,y-2,1,1,ink);
  p.rect(x-1,y-1,2,1,ice);
}
type Join=Extract<Gesture,{kind:'join'}>;
function swatch(p:Pixels,x:number,y:number,symbol:number,boot:boolean){
  // Each stamp stops exactly on the torn edge. Only the matching half
  // carries both registration marks, visible without relying on hue.
  if(symbol===0){
    if(boot){
      p.rect(x+4,y+1,9,14,shadow);p.rect(x+5,y+2,7,11,blue);
      p.rect(x+7,y+3,4,8,cyan);p.rect(x+3,y+1,11,3,blue);p.rect(x+4,y+2,9,1,ice);
      p.rect(x+4,y+9,11,6,blue);p.rect(x+4,y+14,11,2,shadow);
      nail(p,x+5,y+13);nail(p,x+10,y+13);
    }else{
      p.poly([[x+2,y+8],[x+14,y+1],[x+15,y+15]],blue);
      p.rect(x+8,y+7,7,3,ice);nail(p,x+5,y+7);nail(p,x+10,y+7);
    }
    p.poly([[x+8,y+16],[x+15,y+19],[x+8,y+22]],blue);p.rect(x+13,y+18,2,2,blue);
  }else if(symbol===1){
    p.poly([[x+2,y+2],[x+14,y+8],[x+2,y+14],[x+4,y+8]],blue);p.rect(x+11,y+7,4,3,cyan);
  }else if(symbol===2){
    p.oval(x+9,y+9,6,6,blue);p.oval(x+9,y+9,4,3,cream);
    p.rect(x+12,y+3,3,13,cyan);p.rect(x+11,y+1,4,2,shadow);
  }else if(symbol===3){
    p.oval(x+9,y+8,6,7,blue);p.oval(x+11,y+6,5,6,cream);p.rect(x+10,y+13,5,1,cyan);
  }else if(symbol===4){
    p.poly([[x+2,y+12],[x+11,y+1],[x+11,y+13]],cyan);p.rect(x+13,y+1,2,14,shadow);
    p.poly([[x,y+14],[x+15,y+14],[x+15,y+18],[x+6,y+18]],blue);
  }else if(symbol===5){
    p.oval(x+10,y+5,4,4,blue);p.oval(x+10,y+5,2,2,cream);p.rect(x+9,y+9,2,8,blue);
    p.line(x+3,y+11,x+9,y+16,blue);p.line(x+3,y+12,x+9,y+17,blue);p.rect(x+4,y+10,11,2,cyan);
  }else{
    p.poly([[x+3,y],[x+6,y+2],[x+5,y+10],[x+14,y+11],[x+15,y+16],[x+4,y+15]],blue);
    p.rect(x+4,y+10,9,2,cyan);nail(p,x+9,y+14);
  }
}
export function matchingArt(g:Join,selected:number,frame=0,p=workSurface()){
  sea(p,18,frame);grain(p,57);
  const good=selected===g.slot;
  p.line(0,5,96,9,umber);p.line(96,9,191,5,umber);
  const symbol=(i:number)=>i===g.slot?0:i<g.slot?i+1:i;
  for(let i=0;i<7;i++){
    const x=9+i*26,y=6+Math.min(3,i,6-i)+Number(i===selected)*3;
    if(i===selected)box(p,x-2,y-1,23,30,good?ice:gold,night);
    box(p,x,y+1,19,26,linen,umber);p.rect(x+2,y+3,15,22,cream);
    swatch(p,x+2,y+3,symbol(i),g.boot);
    for(let k=0;k<5;k++)p.rect(x+16,y+2+k*5,2,2,linen);
    box(p,x+7,y-3,5,9,brass,umber);p.rect(x+8,y-2,2,6,sun);p.rect(x+8,y-2,2,2,paper);
  }
  // Desk, ink pot, wax and an envelope with its missing corner.
  p.oval(97,70,52,5,umber);box(p,48,42,95,33,linen);
  p.rect(50,44,91,27,cream);p.line(49,73,76,55,brass);p.line(141,73,114,56,brass);
  p.line(49,43,96,65,brass);p.line(96,65,141,43,brass);
  box(p,76,43,41,30,good?gold:paper,walnut);
  p.rect(79,45,17,26,selected>=0?cream:'#daba8d');
  for(let y=45;y<71;y+=4)p.rect(95,y,1,2,brass);
  if(selected>=0)swatch(p,81,47,symbol(selected),g.boot);
  else for(let k=0;k<4;k++){p.rect(80+k*4,46,2,1,brass);p.rect(80+k*4,69,2,1,brass);}
  if(g.boot){
    p.poly([[96,56],[103,56],[109,58],[111,62],[96,62]],blue);p.rect(96,61,15,2,shadow);
    p.rect(98,57,6,1,ice);p.rect(104,58,3,1,cyan);
  }else{
    p.poly([[96,48],[111,55],[96,62]],blue);p.rect(96,54,9,3,ice);
  }
  p.oval(101,66,6,2,blue);p.rect(96,65,7,2,cyan);p.rect(104,65,1,1,paper);p.rect(106,66,2,1,paper);
  p.oval(130,54,6,6,wine);p.oval(130,53,5,5,red);p.line(128,51,132,55,sun);p.line(132,51,128,55,sun);
  letter(p,15,54,24,15);letter(p,23,59,19,12);box(p,152,58,14,12,shadow);p.rect(154,59,3,7,blue);
  p.line(160,61,179,42,ink);p.poly([[164,54],[171,43],[181,38],[179,45],[170,52]],mist);p.line(165,55,178,42,paper);
  if(good)for(const x of [69,121]){p.rect(x,39,1,7,gold);p.rect(x-2,42,5,1,cream);p.rect(x,42,1,1,paper);}
  return border(p);
}

function barque(p:Pixels,x:number,y:number,stage:number,mark:boolean){
  // Lightweight bamboo bones remain visible through the paper.
  const ribs:XY[]=[[-23,-3],[-14,5],[8,5],[23,-3],[-23,-3]];
  if(stage===0){
    for(let i=0;i<4;i++)for(let k=0;k<10;k+=2){
      const [a,b]=ribs[i],[u,v]=ribs[i+1];
      p.rect(x+a+(u-a)*k/10,y+b+(v-b)*k/10,2,1,brass);
    }
    return;
  }
  for(const d of [-10,6]){
    const h=d<0?20:25;
    p.rect(x+d-1,y-h,2,h+1,walnut);p.rect(x+d,y-h,1,h,sun);
  }
  p.line(x-23,y-3,x-10,y-20,umber);p.line(x-10,y-20,x+6,y-25,umber);p.line(x+6,y-25,x+22,y-3,umber);
  if(stage>1){
    p.poly([[x-20,y-5],[x-11,y-17],[x-11,y-4]],linen);
    p.poly([[x-8,y-19],[x+4,y-23],[x+5,y-5],[x-7,y-5],[x-10,y-11]],paper);
    p.poly([[x+8,y-22],[x+18,y-6],[x+8,y-4]],cream);
    p.line(x-5,y-16,x+2,y-18,brass);p.rect(x-5,y-13,7,1,brass);p.rect(x-4,y-11,5,1,brass);
    p.rect(x-16,y-8,5,2,red);p.rect(x+9,y-9,6,2,red);
  }
  if(stage>2)p.poly([[x+6,y-25],[x+17,y-24],[x+14,y-21],[x+6,y-20]],red);
  if(stage>1)p.poly(ribs.map(([u,v])=>[x+u,y+v]),cream);
  for(let i=0;i<4;i++)p.line(x+ribs[i][0],y+ribs[i][1],x+ribs[i+1][0],y+ribs[i+1][1],umber);
  p.rect(x-20,y-2,41,1,rose);p.rect(x-12,y+4,21,1,red);
  if(stage>2&&mark)fish(p,x,y+1,5,blue);
}
export function craftArt(phase:number,mark:boolean,p=workSurface()){
  grain(p,0);
  box(p,25,7,140,63,walnut,umber);p.rect(28,9,134,59,brass);
  box(p,31,11,127,54,linen,walnut);
  for(let y=16;y<62;y+=5)for(let x=35;x<156;x+=6)p.rect(x,y,1,1,'#daba8d');
  for(const x of [27,156]){box(p,x,8,6,62,brass);p.rect(x+2,10,2,58,sun);}
  // Cotton bobbin with a loose thread and the boatbuilder's chalk marks.
  box(p,10,5,14,13,blue);p.rect(11,6,12,2,ice);p.line(18,17,29,22,shadow);
  p.rect(12,8,4,8,cyan);p.rect(13,8,1,8,ice);p.rect(11,11,12,1,sky);
  for(const v of [4,17]){box(p,8,v,18,4,peach);p.rect(10,v+1,12,1,gold);}
  for(const [x,y]of [[38,16],[149,16],[38,58],[149,58]])nail(p,x,y);
  if(phase===0){
    for(const [x,y] of [[74,15],[106,9]]){
      for(let i=y+3;i<48;i+=4)p.rect(x,i,1,2,brass);
      p.rect(x-2,45,5,1,brass);
    }
    for(let k=0;k<9;k++){
      p.rect(50+k*3,47-k*3,2,1,brass);
      p.rect(107+k*3,13+k*4,1,2,brass);
      p.rect(75+k*3,17-k*.5,2,1,brass);
    }
  }
  for(let i=0;i<4;i++){p.line(9+i*2,55,13+i*2,20,umber);p.line(10+i*2,55,14+i*2,20,sun);}
  const cut=new Pixels(52,34);
  barque(cut,26,27,phase,mark);
  p.ctx.drawImage(cut.canvas,42,1,104,68);
  for(let i=0;i<3;i++){
    const x=51+i*38;
    box(p,x,63,13,12,i<phase?fern:i===phase?gold:umber);
    if(i<phase){p.line(x+3,68,x+5,71,paper);p.line(x+5,71,x+10,65,paper);}
    else p.rect(x+5,68,3,2,i===phase?walnut:brass);
  }
  letter(p,156,12,26,16);
  p.oval(177,25,4,4,wine);p.oval(177,25,3,3,red);p.rect(175,23,3,1,peach);
  p.line(171,51,181,29,ink);p.line(172,51,182,29,sun);p.rect(170,48,4,7,blue);
  p.oval(174,61,10,6,umber);p.oval(174,60,8,5,ice);p.oval(174,60,7,4,blue);
  p.rect(169,58,4,1,sky);
  return border(p);
}

function needles(p:Pixels,x:number,y:number,h:number){
  p.rect(x-1,y-7,2,8,umber);
  for(let j=0;j<3;j++){
    const w=3+j*2,v=y-h+j*5;
    p.poly([[x,v],[x-w,v+10],[x+w,v+10]],shadow);
    p.line(x-1,v+4,x-w+1,v+9,fern);p.line(x-1,v+2,x-2,v+5,green);
  }
}
export type FlightPicture={step:number;drift:number;offset:number;clock:number};
export function flyingArt(seed:number,mark:boolean,state:FlightPicture,p=workSurface()){
  const course=windCourse(seed),{step,clock,offset,drift}=state;
  p.rect(0,0,192,80,aqua);p.rect(0,16,192,29,ice);p.rect(0,37,192,29,mist);
  p.oval(137,17,12,12,cream);p.oval(137,17,10,10,paper);
  const rng=random(109);
  for(let i=0;i<15;i++){
    const x=(Math.floor(rng()*224)+Math.floor(clock/4))%224-24,y=Math.floor(rng()*26+5);
    p.rect(x,y,14+rng()*22,1,mist);
    if(i%3===0)p.oval(x+9,y-2,7,2,mist);
  }
  for(let j=0;j<3;j++){
    for(let x=-8;x<192;x+=2){
      const y=39+j*12+Math.floor(7*Math.cos(x*.059+j)+4*Math.sin(x*.154+j*2)+rng()*3);
      p.rect(x,y,2,80-y,['#59909b','#407787',dark][j]);
    }
  }
  p.poly([[0,48],[27,55],[64,80],[0,80]],shadow);p.poly([[139,80],[161,60],[192,53],[192,80]],shadow);
  p.poly([[76,80],[100,68],[91,65],[104,63],[96,66],[108,69],[90,80]],aqua);p.rect(90,76,8,1,ice);
  for(const [x,y,h]of [[7,54,28],[18,55,20],[179,58,23],[188,55,30]])needles(p,x,y,h);
  for(const x of [-8,164]){
    box(p,x,59,36,22,plank);p.rect(x,59,36,2,brass);
    for(let j=1;j<7;j++)p.rect(x+j*5,61,1,19,umber);
  }
  signalLamp(p,174,52,step===course.length,true);
  const point=(i:number):XY=>[24+24*i,55-(i===0?2:course[i-1].end)*7];
  for(let j=step;j<course.length;j++){
    const [x,y]=point(j+1);
    p.oval(x,y,5,5,shadow);p.oval(x,y,4,4,j===step?gold:sky);
    p.oval(x,y,3,3,j===step?rose:dark);p.rect(x-1,y-1,3,3,j===step?paper:ice);
    p.line(x-2,y+4,x-4,y+8,j===step?red:sky);
  }
  const dest=point(step),from=point(Math.max(step-1,0));
  const x=Math.round(dest[0]+(from[0]-dest[0])*offset),y=Math.round(dest[1]+(from[1]-dest[1])*offset+drift);
  for(let i=0;i<x-15;i++){
    const t=i/(x-15),v=Math.round(57+(y-55)*t+5*Math.sin(t*Math.PI));
    p.rect(15+i,v,1,2,shadow);p.rect(15+i,v,1,1,cyan);
    if(i%23===13){p.rect(14+i,v-1,3,4,blue);p.rect(14+i,v-1,2,2,ice);}
  }
  barque(p,x,y,3,mark);
  if(step===course.length){
    for(let j=0;j<3;j++){
      const u=133+17*j,v=10+j%2*4;
      p.rect(u,v-3,1,7,cream);p.rect(u-2,v,5,1,paper);p.rect(u,v,1,1,gold);
    }
  }
  // Wind pennant and six notches on the line drum.
  box(p,10,55,8,13,brass);p.rect(9,57,10,7,blue);p.rect(9,58,10,1,ice);p.rect(11,60,8,1,aqua);
  box(p,66,66,61,12,night,umber);
  for(let j=0;j<6;j++){
    p.oval(74+j*9,71,3,3,j<step?gold:j===step?red:dark);
    p.rect(73+j*9,70,2,2,j<=step?paper:sky);
  }
  const flow=course[step]?.push??0;
  p.rect(168,7,2,19,umber);p.rect(168,7,1,16,brass);p.rect(167,5,4,3,gold);
  p.poly([[170,8],[187,11-flow*5],[184,14-flow*5],[187,16-flow*5],[170,16]],wine);
  p.poly([[170,8],[186,11-flow*5],[179,14-flow*4],[170,14]],red);
  p.line(172,12,182,12-flow*4,cream);
  return border(p);
}

type Listen=Extract<Gesture,{kind:'listen'}>;
type SoundPicture={seen:number;index:number;elapsed:number;clock:number;marks:SoundMark[]};
function outlineBoat(p:Pixels,x:number,y:number,west:boolean){
  p.poly([[x-15,y-6],[x+14,y-6],[x+10,y],[x-10,y]],dark);p.rect(x-12,y-6,22,1,sky);
  p.rect(x-5,y-20,1,14,dark);p.rect(x+5,y-16,1,10,dark);
  p.line(x-12,y-6,x-5,y-18,dark);p.line(x-5,y-18,x+4,y-12,dark);
  p.poly([[x-4,y-17],[x-4,y-7],[x+3,y-7]],'#59909b');
  p.rect(x-5,y-20,6,2,west?red:ice);p.rect(x-4,y-20,4,1,west?rose:paper);
  p.rect(x-9,y-7,2,2,west?sun:paper);p.rect(x+4,y-6,2,1,west?sun:paper);
  p.rect(x-12,y-2,11,1,'#407787');p.rect(x-17,y,30,1,sky);
}
function waveBar(p:Pixels,x:number,y:number,horn:Horn,notes:number,last:boolean){
  const west=horn.side==='west',face=west?gold:ice;
  box(p,x-4,y-7,65,15,night,dark);
  p.rect(x,y,56,1,dark);
  if(!notes){
    for(let j=0;j<13;j++)p.rect(x+1+j*4,y,2,1,sky);
    return;
  }
  const stride=Math.floor(55/horn.voices.length);
  for(const [j,n] of horn.voices.entries()){
    if(j>=notes)break;
    const long=n==='long',u=x+j*stride+1,weak=j===horn.soft;
    const w=long?stride-2:Math.floor(stride*.5),h=weak?2:5;
    for(let i=0;i<w;i++){
      const dy=Math.round((i%2?1:.68)*h*Math.sin(Math.PI*i/w));
      p.rect(u+i,y-dy,1,dy*2+1,weak?brass:face);
    }
    if(horn.distant&&j===horn.voices.length-1) {
      for(let i=0;i<12;i++)p.rect(u-3+Math.round(i*w/12),y-5+i%4,2,6,petal);
    }
    if(j+1===notes && last)p.rect(u,y-6,w,1,paper);
  }
}
export function listeningArt(g:Listen,state:SoundPicture,p=workSurface()){
  const {seen,index,clock,elapsed,marks}=state;
  sea(p,26,clock,true);
  const compare=g.action==='chart';
  if(compare||g.tracks[0].side==='west')outlineBoat(p,34,27,true);
  if(compare||g.tracks[0].side==='east')outlineBoat(p,157,27,false);
  if(g.action==='turn'){
    p.poly([[0,2],[8,4],[14,17],[26,43],[0,49]],dark);
    p.poly([[0,5],[6,7],[11,25],[18,41],[0,44]],shadow);
    p.line(7,13,14,37,sky);p.rect(4,40,18,1,aqua);
  }
  for(const mark of marks){
    const dt=elapsed-mark.at;
    if(dt<0||dt>=mark.ms+168||mark.kind==='tick'||mark.kind==='haze')continue;
    const dir=mark.side==='west'?1:-1,x=dir>0?42:149;
    for(let k=0;k<3;k++){
      const t=(dt-95*k)/mark.ms;
      if(t<0||t>1.25)continue;
      const u=x+Math.round(t*25)*dir,y=19+Math.round(10*t);
      const c=mark.soft?sky:dir===1?gold:paper;
      p.line(u,y-5,u+3*dir,y-2,c);p.rect(u+3*dir,y-2,1,5,c);p.line(u+3*dir,y+2,u,y+5,c);
    }
  }
  grain(p,49);
  for(const x of [11,120]){
    p.rect(x-4,52,66,3,umber);
    for(let j=0;j<=26;j++)p.rect(x-3+j*2,52,1,j%5===0?3:1,j%5===0?gold:peach);
    nail(p,x+56,52);
  }
  for(let i=0;i<2;i++){
    const playing=index===i||g.action==='count',row=g.action==='count'?i:0;
    const notes=playing&&marks.length?marks.filter(m=>m.row===row&&m.at<=elapsed&&(m.kind==='long'||m.kind==='short')).length:
      (seen>>i&1)?g.tracks[i].voices.length:0;
    const x=i===0?12:122;
    waveBar(p,x,64,g.tracks[i],notes,playing&&marks.length>0);
    if(playing&&notes)p.rect(x,74,56,1,i===0?gold:ice);
  }
  const turn=g.action==='turn' && index===0;
  box(p,79,44,34,32,walnut);box(p,84,46,24,29,night,brass);
  const pendulum=marks.filter(m=>m.kind==='tick'&&m.at<=elapsed).length;
  const swing=marks.length?Math.round(6*Math.cos(Math.max(0,elapsed)*Math.PI/395)):0;
  p.line(96,48,96+swing,64,sun);p.oval(96+swing,64,4,4,brass);
  p.oval(96+swing,63,3,3,gold);p.rect(94+swing,62,2,2,paper);
  if(g.beats)for(let i=0;i<g.beats;i++)p.rect(97-g.beats*2+4*i,70,2,2,i<pendulum?gold:dark);
  const east=g.tracks[index].side==='east',sign=east?1:-1;
  const px=96+sign*(turn?26:20),py=turn?31:19;
  p.poly([[92,45],[100,45],[px+sign*10,py+5],[px-sign*10,py-5]],ink);
  p.poly([[94,44],[99,44],[px+sign*9,py+5],[px-sign*9,py-5]],east?sky:brass);
  p.line(97,42,px,py,east?paper:gold);p.oval(px,py,11,8,ink);p.oval(px,py,10,7,east?ice:gold);
  p.oval(px,py,8,6,east?dark:plank);p.oval(px,py,6,5,night);p.rect(px-5,py-5,6,1,paper);
  p.oval(96,44,5,5,ink);p.oval(96,44,4,4,brass);p.rect(94,42,3,3,gold);
  p.rect(94,42,2,1,cream);p.rect(93,46,7,1,walnut);
  for(const x of [81,108])nail(p,x,47);
  return border(p);
}
