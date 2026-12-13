import {Pixels,noise} from './pixels';
import {inkCanvas} from './world-ink';
import type {Region} from '../../content/seed/regions';

const ink='#1e2131',slate='#284758',sea='#23698b',teal='#407787',aqua='#4dabb8',wave='#77b8b3',
  foam='#9dd6ce',pearl='#fff5da',mist='#c2e4d1',purple='#4d3054',dusk='#784663',brick='#722438',
  rose='#b97a88',scarlet='#cf5142',coral='#e67547',pink='#d7adac',cream='#ffdeba',wood='#503332',
  tan='#c78054',gold='#ffda76',brass='#f6b44f',rust='#914b39';

export function fanCoral(p:Pixels,x:number,y:number,h:number,salt=2) {
  for(const [offset,tone] of [[1,purple],[0,scarlet]] as const){
    let u=x;
    for(let i=0;i<h;i++){
      const t=y+offset-i;
      if(i%3===1)u+=noise(i,x,salt)<.4?-1:1;
      p.rect(u-1,t,3,1,tone);p.rect(u-1,t,1,1,offset?dusk:coral);
      if(i%4!==1||i>h-4)continue;
      const sign=((i>>2)+salt)%2?1:-1;
      for(let j=0;j<5;j++){
        const a=u+sign*j,b=t-Math.floor(j*.8);
        p.rect(a,b,2,3,tone);p.rect(a,b,1,1,offset?purple:coral);
        if(j===2 || j===4) {
          p.rect(a,b-3,2,4,tone);p.rect(a,b-4,1,3,offset?dusk:coral);
          if(!offset)p.rect(a,b-4,1,1,cream);
        }
      }
    }
    if(!offset)p.rect(u-1,y+1-h,2,2,cream);
  }
}

function scallop(p:Pixels,x:number,y:number,c:string) {
  for(const dx of [-5,-3,0,3,5]){
    const h=Math.floor(8-Math.abs(dx)*.65);
    p.oval(x+dx,y-h,2,2,ink);
    p.poly([[x+dx-2,y-h],[x+dx+3,y-h],[x+3,y+2],[x-2,y+2]],ink);
  }
  for(const dx of [-5,-3,0,3,5]){
    const h=Math.floor(8-Math.abs(dx)*.65);
    p.oval(x+dx,y-h,1,1,c);
    p.line(x+Math.sign(dx),y,x+dx,y-h,c);
    p.line(x+Math.sign(dx),y-1,x+dx-1,y-h,dx>0?foam:pearl);
  }
  p.rect(x-2,y,5,1,cream);
}

export function shellDoor(open=false){
  const p=new Pixels(32,37);
  p.oval(16,34,15,2,slate);
  for(const [rad,c] of [[14,ink],[13,pink],[11,rose],[10,slate],[9,ink],[8,open?rust:sea]] as const){
    p.oval(16,19,rad,rad,c);p.rect(16-rad,19,rad*2+1,14,c);
  }
  p.rect(8,18,1,14,aqua);p.rect(9,16,1,16,aqua);
  for(let i=0;i<4;i++){
    p.rect(4,18+i*4,2,3,cream);
    p.rect(27,18+i*4,2,3,dusk);
  }
  if(open){
    p.rect(14,13,9,18,brass);p.rect(15,14,7,16,gold);p.rect(16,15,5,13,pearl);
    p.poly([[8,14],[13,17],[13,31],[8,32]],teal);p.rect(11,23,2,2,gold);
    for(let i=0;i<3;i++)p.rect(15,29+i*2,6,1,brass);
  }else{
    for(let x=12;x<24;x+=4){p.rect(x,14,1,18,slate);p.rect(x+1,14,1,18,'#2683a4');}
    p.oval(16,22,4,4,ink);p.oval(16,22,3,3,gold);p.oval(16,22,2,2,slate);
    p.rect(15,18,3,3,pearl);p.rect(14,24,4,1,cream);
  }
  scallop(p,16,13,'#ffdeba');
  p.rect(2,32,29,3,slate);p.rect(4,32,25,1,cream);
  return inkCanvas(p.canvas);
}

export function saltHouse() {
  const p=new Pixels(62,67);
  p.oval(31,63,29,3,slate);
  // Shell-pink watch house. Its narrow upper storey stays above the tide.
  p.rect(8,32,47,31,ink);p.rect(9,33,45,29,rose);p.rect(10,34,33,24,pink);
  for(const x of [13,39]) {
    p.oval(x+6,19,8,12,ink);p.rect(x-2,20,17,35,ink);p.rect(x-1,17,15,38,rose);
    p.rect(x,19,9,33,pink);p.rect(x,20,2,29,cream);
    p.rect(x+5,24,4,8,dusk);p.rect(x+5,23,3,8,slate);p.rect(x+6,24,1,4,teal);
    for(let i=0;i<7;i++){
      const w=i+1,y=5+i*2;
      p.rect(x+6-w,y,w*2+1,3,slate);p.rect(x+6-w,y,Math.max(1,w),2,teal);
      p.rect(x+6-w,y,2,1,foam);
    }
    p.rect(x-3,19,19,3,ink);p.rect(x-2,19,16,1,cream);
    p.rect(x+5,2,2,6,slate);p.rect(x+5,1,2,3,gold);
  }
  p.rect(19,27,30,31,purple);p.rect(20,26,28,32,rose);p.rect(20,32,23,26,pink);
  for(let i=0;i<11;i++){
    const x=28-i,y=13+i*2,w=i*2+12;
    p.rect(x-1,y,w+2,4,slate);p.rect(x,y,w,2,sea);
    for(let j=1;j<w-4;j+=4)p.rect(x+j,y,3,1,j<w*.6?wave:aqua);
  }
  p.rect(24,12,20,3,slate);p.rect(26,12,16,1,foam);
  p.rect(15,35,37,3,purple);p.rect(16,35,33,1,cream);
  // One window, a wick, and the last glow on the sill.
  p.oval(34,41,9,9,cream);p.rect(25,41,19,13,cream);
  p.oval(34,41,8,8,purple);p.rect(26,41,17,13,purple);
  p.oval(34,41,6,7,brass);p.rect(28,41,13,11,brass);p.rect(29,40,10,11,gold);
  p.rect(33,35,2,17,wood);p.rect(27,40,14,1,rust);
  p.rect(35,48,4,4,wood);p.oval(36,45,1,2,pearl);
  p.rect(23,52,22,4,purple);p.rect(24,52,20,2,cream);
  for(const x of [11,19,45,51]) {
    p.rect(x,39,3,15,purple);p.rect(x+1,39,1,14,slate);p.rect(x-2,54,7,2,cream);
  }
  p.rect(6,58,51,5,slate);p.rect(7,58,48,2,teal);
  p.rect(13,56,36,1,cream);scallop(p,33,30,foam);
  fanCoral(p,9,59,17,1);fanCoral(p,54,61,13);
  return inkCanvas(p.canvas);
}
export function reefProp(kind:string,seed:number) {
  if(kind!=='rock' && kind!=='ruin' && kind!=='wall-fragment')return;
  const gate=kind==='ruin',p=new Pixels(gate?44:30,gate?39:25);
  const bottom=p.canvas.height-3;
  p.oval(p.canvas.width/2,bottom,p.canvas.width/2-1,2,slate);
  if(gate){
    p.oval(22,24,18,16,slate);p.oval(22,24,17,15,dusk);
    p.oval(22,24,16,14,rose);p.oval(22,24,13,11,pink);p.oval(22,24,11,10,slate);
    p.ctx.clearRect(1,24,43,10);
    for(let x=-10;x<=10;x++) {
      const y=24-Math.floor(Math.sqrt(100-x*x)*.9);
      p.ctx.clearRect(22+x,y,1,33-y);
      if(x%3===0)p.rect(22+x,y-3,2,1,cream);
    }
    p.oval(22,bottom,15,1,teal);scallop(p,22,13,pink);
  }
  if(kind==='rock') {
    p.oval(15,19,11,5,slate);p.oval(14,18,9,4,teal);p.rect(8,16,9,2,wave);
  }else for(const x of gate?[4,32]:[3,16]){
    const n=gate?14:8+seed*2;
    p.rect(x,bottom-n,8,n,slate);p.rect(x+1,bottom-n,6,n-1,dusk);
    p.rect(x+1,bottom-n,4,n-3,pink);p.rect(x+1,bottom-n,1,n-2,cream);
    for(const h of [0,n-4]){
      p.rect(x-2,bottom-n+h,12,4,slate);p.rect(x-1,bottom-n+h+1,10,2,rose);
      p.rect(x,bottom-n+h+1,7,1,cream);
    }
  }
  fanCoral(p,gate?5:10,bottom-2,8+seed*2,seed);
  fanCoral(p,gate?37:20,bottom-1,12+seed,seed+3);
  p.rect(11,bottom-1,2,2,pearl);p.rect(15,bottom-1,1,1,pearl);
  return inkCanvas(p.canvas);
}
export function tideStone() {
  const p=new Pixels(24,27);
  p.oval(12,24,12,2,slate);
  p.rect(3,6,17,18,ink);p.oval(11,7,8,6,ink);p.oval(11,7,7,5,teal);
  p.rect(4,7,15,16,teal);p.rect(5,7,2,14,wave);p.rect(6,6,10,15,slate);
  for(let i=0;i<3;i++) {
    p.rect(7,9+i*3,7-i%2*2,1,foam);p.rect(15,9+i*3,1,1,cream);
  }
  p.rect(6,5,9,1,foam);p.rect(9,3,4,1,pearl);fanCoral(p,17,24,8);return inkCanvas(p.canvas);
}
export function sunkBell(lowered=false) {
  const p=new Pixels(26,31);
  p.oval(13,28,12,2,slate);p.rect(3,1,4,27,ink);p.rect(4,3,1,24,tan);
  p.rect(1,3,22,4,ink);p.rect(2,4,20,1,tan);p.line(5,12,11,6,wood);
  p.rect(15,6,2,16,slate);
  for(let i=0;i<4;i++)p.rect(15+i%2,6+i*3,1,2,brass);
  const y=lowered?21:15;
  p.oval(16,y,6,6,ink);p.oval(16,y,5,5,brass);p.oval(16,y,4,4,wood);
  p.ctx.clearRect(13,y-2,7,5);p.rect(12,y-3,2,3,pearl);p.rect(18,y+3,2,1,gold);
  p.rect(3,14,5,4,brick);p.rect(4,14,4,2,scarlet);p.rect(2,23,7,4,tan);
  return inkCanvas(p.canvas);
}
export function bridgeDrum(raised=false) {
  const p=new Pixels(30,24);
  p.oval(15,21,14,2,slate);p.rect(2,17,26,5,ink);p.rect(3,18,24,2,rust);
  p.rect(2,5,19,12,wood);p.rect(3,6,17,10,tan);
  for(let x=5;x<=16;x+=3){p.rect(x,6,2,9,gold);p.rect(x,12,2,3,'#e89963');}
  p.oval(20,11,7,9,ink);p.oval(20,11,6,8,rust);p.oval(20,11,4,6,slate);
  p.line(20,11,26,raised?16:5,brass);p.line(19,11,25,raised?16:5,brass);
  p.oval(20,11,2,2,gold);p.rect(24,raised?15:3,6,4,raised?teal:scarlet);p.rect(24,raised?15:3,5,1,pearl);
  return inkCanvas(p.canvas);
}
export function reefFloor(p:Pixels,r:Region){
  const row=r.grid!.terrain;
  for(let y=0;y<row.length;y++)for(let x=0;x<row[y].length;x++){
    const t=row[y][x],u=16*x,v=16*y,n=noise(x,y,r.seed);
    if(t==='w' && n<.48){
      p.rect(u+3,v+6,7,1,aqua);p.rect(u+9,v+8,4,1,foam);
      if(n<.26){
        p.oval(u+6,v+11,2,2,teal);p.rect(u+5,v+9,2,1,wave);p.rect(u+9,v+5,1,1,foam);
      }
    }else if(t==='c' && n<.46) {
      p.rect(u+2,v+3,9,2,rose);p.rect(u+2,v+3,8,1,pink);
      p.rect(u+6,v+9,8,2,pink);p.rect(u+5,v+9,4,1,cream);
    }else if(t==='s'||t==='g'){
      if(n<.33)p.stamp(['..aa..','.abcd.','abcddc','.ddcc.','..cc..'],{a:cream,b:pearl,c:rose,d:pink},u+5,v+5);
      if(n>.79 && [row[y-1]?.[x],row[y+1]?.[x],row[y]?.[x-1],row[y]?.[x+1]].includes('w'))
        fanCoral(p,u+7,v+12,5+Math.round(n*3),x+y);
    }
  }
}

export function nightCrab(frame:number,holding:boolean){
  const p=new Pixels(48,31),up=frame===1||frame===3?1:0;
  p.oval(24,24,20,5,'#215371');p.oval(24,22,21,4,teal);
  for(let i=0;i<3;i++)for(const d of [-1,1]){
    const x=24+d*(11+i*3),y=22+i+(up+i)%2;
    for(const dy of [1,0]) {
      const c=dy?purple:scarlet;
      p.line(24+d*7,16+i+dy,x,17+i+dy,c);p.line(x,17+i+dy,x+d*2,y+dy,c);
    }
    p.rect(x-1,15+i,3,2,coral);
  }
  p.oval(24,16,13,9,purple);p.oval(24,16,12,8,brick);p.oval(24,14,11,6,scarlet);
  p.oval(23,12,9,4,coral);p.rect(19,10,6,1,cream);
  for(const d of [-1,1]){
    const x=24+6*d;
    p.rect(x-2,6+up,4,9,purple);p.oval(x,7+up,3,4,ink);
    p.oval(x,7+up,2,3,cream);p.rect(x-1,6+up,3,4,ink);p.rect(x-1,6+up,1,1,pearl);
    const u=24+d*(holding?11:18),y=10+up*2;
    p.line(x,19,u,y+4,purple);p.line(x,17,u,y+2,coral);
    p.oval(u,y,5,6,purple);p.oval(u,y,4,5,scarlet);
    p.rect(u-2,y-5,5,3,coral);p.rect(u-3,y-3,3,1,cream);
    for(let i=0;i<4;i++)p.rect(u+Math.min(0,d*i),y-6+i,i?1+Math.floor((4-i)/2):4,1,purple);
  }
  p.rect(21,17,7,1,brick);p.rect(22,18,5,1,ink);
  if(holding){
    p.oval(24,15,5,6,wood);p.oval(24,15,4,5,brass);
    p.rect(18,18,13,3,wood);p.rect(19,18,11,2,gold);p.rect(22,11,2,5,cream);p.rect(23,21,3,2,tan);
  }
  for(let i=0;i<3;i++){
    const x=4+(i*7+frame*2)%12,y=22+i*2;
    p.rect(x,y,5+i,1,wave);p.rect(40-x,y,6,1,aqua);
  }
  return inkCanvas(p.canvas);
}
