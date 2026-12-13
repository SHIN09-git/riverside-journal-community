import {Pixels} from './pixels';
import {isWatchSpirit} from '../contracts/encounter';
import {buckler,sentinel} from './watch-art';
import type {Direction} from '../../content/seed/regions';

export type WildShape='ram'|'glasswing'|'crab'|'fox'|'sentinel'|'buckler';
export type WildPose='idle'|'windup'|'dazed'|'rest';
export function wildShape(behavior:string,name:string):WildShape|undefined {
  if(behavior==='guard')return 'sentinel';
  if(isWatchSpirit(behavior,name))return 'buckler';
  if(behavior==='fox')return 'fox';
  if(behavior==='charge') return 'ram';
  if(behavior==='moth') return 'glasswing';
  if(behavior==='mark' && /蟹|螯|泥|蚌|虾/u.test(name)) return 'crab';
}
const K='#231927',sky='#9dd6ce',bone='#ffedbf',sun='#ffda76',shade='#1e3542';
const fur={k:K,h:'#f0d8a4',s:'#97785e',b:'#906043',w:'#ffedbf',r:'#633634',n:'#423043',l:'#d3af80',g:sun,e:'#ffda76',a:'#fff5da',o:'#e89963',t:'#246545',m:'#91a864'};
function star(p:Pixels,x:number,y:number,big:boolean) {
  if(big) {p.rect(x-1,y,3,1,sun);p.rect(x,y-1,1,3,sun);}
  p.rect(x,y,1,1,smallLight);
}
const smallLight='#fff5da';
function highland(p:Pixels,f:number,pose:WildPose,dir:Direction) {
  const side=dir==='left'||dir==='right',alert=pose==='windup',stunned=pose==='dazed',step=f%4,rest=pose==='rest';
  const tilt=stunned?[-1,0,1,0][step]:alert?step%2:0,bob=step===1?1:0;
  const x=side?12:16;
  if(rest) {
    p.oval(15,24,14,3,'#205343');
    for(const x of [4,7,12,19,23,27]){
      const y=24+x%3;
      p.rect(x-2,y,4,1,'#91a864');p.rect(x-2,y-1,2,1,x%2?bone:'#d7adac');
    }
    p.ctx.translate(0,2);
  } else for(const a of [-1,1]) for(const b of [-1,1]) {
    const px=x+a*(side?5:4)+b,py=25-(alert && step===0 && a>0?2:b>0?0:1);
    p.rect(px-1,py-6,3,7,K);p.rect(px,py-5,2,4,'#775140');
    p.rect(px-1,py-1,4,2,K);p.rect(px,py-1,2,1,'#97785e');
  }
  if(side) p.stamp(['.kkk.','kwwhk','khlsk','.kkk.'],fur,1,10+bob);
  p.stamp([
    '......kkkkkk......',
    '....kkwwwwhhkk....',
    '..kkwwwwwhhhhlkk..',
    '.kwwwhhhwwhhhllsk.',
    '.kwhhhhhhhhlhlllsk',
    'kwlhhhhlhllllllssk',
    'khllhlllllssllssbk',
    'klllsslllssssssbbk',
    '.kssllssssbbsbbbk.',
    '.kbsbssbbsbbbrbrk.',
    '..kkbbrrbbrrbkkk..',
    '....kk.kkkkkk.....'
  ],fur,x-9,10+bob);
  const hx=(side?21:16)+tilt,hy=(rest||alert?8:stunned?7:4)+bob;
  if(dir==='up') {
    p.oval(hx,hy+6,6,5,K);p.oval(hx,hy+6,5,4,'#d3af80');
    p.rect(hx-3,hy+3,6,2,bone);
  } else {
    p.stamp([
      '...kkkkkk...',
      '..kwwwwhlk..',
      '.kwhwhhlhsk.',
      'kwwhlwllssk.',
      'kslbnlnbbbk.',
      '.knnnbnnnk..',
      '.keknnkekk..',
      '..kbrnrbk...',
      '..kbrbrbk...',
      '..ksslsbk...',
      '..kbnbrnk...',
      '...kkkkk....'
    ],fur,hx-6,hy+2);
    if(stunned||rest) p.rect(hx-4,hy+8,8,1,K);
    else if(!alert) {p.rect(hx+2,hy+8,1,1,bone);p.rect(hx-3,hy+8,1,1,bone);}
  }
  for(const sign of [-1,1]) {
    if(side && sign===1) continue;
    p.ctx.save();p.ctx.translate(hx,hy);p.ctx.scale(-sign,1);
    p.stamp([
      '...kkkkk..',
      '..kagwhlkk',
      '.khlbsbhhk',
      'khlrkkkkbk',
      'khbk.kkrbk',
      'klbkkolk.k',
      '.khblsbk..',
      '..kbbbk...',
      '...kkk....'
    ],fur,-10,1);
    p.ctx.restore();
  }
  if(rest) {
    p.rect(hx-7,hy+1,4,2,'#d7adac');p.rect(hx-6,hy,2,4,'#fff5da');p.rect(hx-6,hy+1,1,1,sun);
  } else if(dir!=='up') {
    p.rect(hx-3,hy+14,6,1,'#a33740');p.rect(hx-1,hy+15,2,2,sun);
    if(alert) {p.rect(hx+2,hy+8,2,1,'#e67547');p.rect(hx-4,hy+8,2,1,'#e67547');}
  }
  if(stunned) {star(p,hx-4,hy-2+step%2,step<2);star(p,hx+3,hy-2,step>=2);}
  else if(alert) p.rect(3+step,24-step,2,1,'#e4c79b');
}
function glasswing(p:Pixels,f:number,pose:WildPose) {
  if(pose==='rest') {
    p.oval(16,24,12,2,'#215371');
    p.oval(16,22,11,3,'#205343');p.oval(16,21,9,2,'#318044');p.rect(10,20,11,1,'#91a864');
    p.line(15,19,12,12,K);p.rect(12,12,1,1,sun);
    p.line(15,19,8,16,K);p.rect(8,16,1,1,sun);
    const t=f%4===1?1:0;
    p.poly([[15,20],[18,10],[25+t,6],[26+t,13],[23,19]],K);
    p.poly([[16,19],[19,11],[24+t,8],[25+t,13],[22,18]],'#407787');
    p.line(17,19,24+t,8,sky);p.line(18,19,23,17,'#d7adac');
    p.rect(21+t,13,3,3,K);p.rect(22+t,14,1,1,bone);
    p.rect(12,18,10,3,K);p.rect(13,19,7,1,sun);p.rect(14,20,2,1,bone);
    return;
  }
  const step=f%4,flare=pose==='windup',dazed=pose==='dazed';
  const top=(dazed?8:3)+[0,-1,0,1][step];
  const eye=flare?'#f6b44f':'#69bfc2';
  for(const sign of [-1,1]) {
    p.ctx.save();p.ctx.translate(16,top);p.ctx.scale(sign,1);
    const w=dazed?7:[14,11,7,12][step],tip=dazed?7:[2,0,1,5][step];
    const wing=(x:number,y:number,c:string)=>p.poly([[1,7],[x-4,y],[x,y],[x-1,y+5],[x-3,9],[4,11],[1,10]],c);
    p.poly([[1,8],[w-2,10],[w-4,16],[w-6,18],[w-6,15],[2,14]],K);
    p.poly([[2,9],[w-3,11],[w-5,15],[3,13]],'#784663');
    p.line(3,11,Math.max(3,w-5),13,eye);
    wing(w,tip,K);wing(w-1,tip+1,'#365769');
    p.line(2,7,w-3,tip+2,sky);p.line(2,8,w-4,tip+5,'#407787');
    if(w>8) {
      p.oval(w-5,tip+5,3,3,shade);p.oval(w-5,tip+5,2,2,eye);
      p.rect(w-5,tip+4,1,2,K);p.rect(w-6,tip+4,1,1,bone);
      p.rect(w-3,tip+1,2,1,'#a0cdbe');
    }
    p.line(0,5,4,1,K);p.rect(4,0,1,2,sun);
    p.ctx.restore();
  }
  p.stamp(['.kkkk.','kheenK','kehhbk','.ksbk.','.khsk.','.ksbk.','.khsk.','.kbbk.','..kk..'],{...fur,K},13,top+4);
  p.rect(14,top+6,1,1,K);p.rect(17,top+6,1,1,K);
  if(flare) {star(p,4+step,18-step*2,true);star(p,24+step,12+step*2,true);}
  else if(!dazed) p.rect(8+4*step,top+17,1,1,sky);
}
function lanternFox(p:Pixels,f:number,pose:WildPose,dir:Direction) {
  const furs={k:K,d:'#492929',r:'#914b39',c:'#cf5142',o:'#e67547',y:'#f39030',g:sun,w:bone,m:smallLight,
    b:'#284758',t:'#407787',h:sky};
  const lit=pose==='windup',rest=pose==='rest',down=pose==='dazed',side=dir==='right'||dir==='left';
  const y=down?15:rest?14:12-(f===1?1:0);
  // A white brush with a little brass lantern knotted to the end.
  const ty=(lit?3:rest?11:6)+[0,-1,0,1][f];
  p.stamp([
    '...kk..........',
    '..kwmk.........',
    '.kwwwwk........',
    '.kwmgmwk.......',
    'kwwwwywk.......',
    'kwgwyoyyk......',
    'kyyyoocyk......',
    'kyyoocrook.....',
    '.koocryoyok....',
    '..kocrooyyk....',
    '...krccooyyk...',
    '....kkcrroook..',
    '......kkrrccrk.',
    '........kkkkk..'
  ],furs,1,ty);
  if(lit) {
    star(p,4,ty+3,true);star(p,10+f,ty+6-f,false);
    p.rect(4,ty+5,3,1,'#ffda76');p.rect(3,ty+6,1,1,'#ffedbf');
  }
  if(!rest)for(let j=0;j<4;j++){
    const x=10+j*3+(side?1:0),h=down?4:6-(j+f)%2;
    p.rect(x,25-h,3,h,K);p.rect(x+1,24-h,1,h-1,'#914b39');p.rect(x,24,4,1,K);
  }
  p.stamp([
    '....kkkkkkkkk.....',
    '..kkgyyyyyyyyk....',
    '.kyyyoooyyyyook...',
    'kyyooccccccooyyk..',
    'kyoocrroooowwwwk..',
    'kooccroooowwwwmk..',
    'kccrrcocrrwwwmwk..',
    '.krdrrcrrrrwwwk...',
    '..kkddddddrwwk....',
    '....kkkkkkkkk.....'
  ],furs,side?7:8,y);
  const fx=side?21:16,fy=y+(rest?0:down?-3:-8);
  if(dir==='up'&&!down&&!rest){
    p.stamp(['kk..........kk','koik......kikk','koyykkkkkkyyok','.koyyyyyyyyok.','.kyyyoyyoyyyk.',
      'kyooyoooooyook','kyoocoooocoook','.koocooocoock.','..kroococoork.','...kwwwwwwk...','....kkkkkk....'],{...furs,i:'#722438'},fx-7,fy);
  }else{
    p.stamp([
      'kk............kk',
      'kyk..........kyk',
      'krok........kork',
      'kwrokkkyykkkorwk',
      '.krooyyyyyyoork.',
      '.koyyyoggyyyyok.',
      'kyoorryggyrrooyk',
      'kyooyyoggyyooyyk',
      '.kwrkkyooykkrwk.',
      '.kwkmyoooymkwwk.',
      '..kwwyyyyyywwk..',
      '...kwwmwwmwwk...',
      '....krwkkwrk....',
      '......kkkk......'
    ],furs,fx-8,fy);
    if(rest||down) for(const d of [-4,3]) {
      p.rect(fx+d,fy+8,2,2,bone);p.rect(fx+d-1,fy+9,4,1,K);
    }
    if(lit) {
      p.rect(fx-4,fy+9,2,1,sun);p.rect(fx+2,fy+9,2,1,sun);
      star(p,fx-1,fy+5,true);
    }
  }
  if(!rest&&!down) {
    p.rect(fx-5,fy+14,10,1,'#407787');p.rect(fx-2,fy+14,3,3,K);p.rect(fx-1,fy+15,2,2,sun);
    if(lit)star(p,fx,fy+15,true);
  }
  if(down)star(p,fx+3-f*2,fy-2,true);
}
function crab(p:Pixels,f:number,pose:WildPose) {
  const up=pose==='windup',y=f%3===1?13:14;
  for(const side of [-1,1]) {
    p.ctx.save();p.ctx.translate(16,y);p.ctx.scale(side,1);
    for(let j=0;j<3;j++) {
      const end=13-j*2;
      p.line(4,6,end,6+j,K);p.line(end,6+j,end-1,9+j,K);p.rect(end-2,7+j,2,1,'#cf5142');
    }
    const claw=up?-7:0;
    p.line(5,7,11,claw+4,K);p.line(5,6,11,claw+3,'#af6145');
    p.stamp(['.kk..kk','kook.kb','khlkkok','kbboork','.krrbk.','..kkk..'],fur,7,claw);
    p.ctx.restore();
  }
  p.stamp(['.....kkkkkk.....','...kkmmlmhbkk...','..ktmhhmhmsrbk..','.ktmlmmmtmtttbk.','kktttmmttttbrbkk','ksrkarkbrkarkrsk','kbbkkkrbrkkkbbbk','.kshhllhhllhsbk.','..kbbssllssbbk..','...kkkbbbbkkk...','......kkkk......'],fur,8,y-1);
  if(up) {
    const v=f%2?7:6;
    p.oval(16,v,5,4,K);p.oval(16,v,4,3,'#775140');
    p.oval(15,v-1,3,2,'#b67257');p.rect(14,v-2,3,1,'#daba8d');
    p.rect(18,v+1,2,1,'#c78054');p.rect(14,v+2,1,2,'#906043');
    p.rect(10,v-3,2,2,'#d3af80');p.rect(21,v-1,2,1,sky);
  }
}
export function wildArt(kind:WildShape,frame:number,pose:WildPose='idle',dir:Direction='right') {
  const p=new Pixels(32,32);
  p.oval(16,24,kind==='glasswing'?6:10,2,shade);
  if(dir==='left') {p.ctx.translate(32,0);p.ctx.scale(-1,1);}
  if(kind==='ram') highland(p,frame,pose,dir);
  else if(kind==='glasswing') glasswing(p,frame,pose);
  else if(kind==='fox') lanternFox(p,frame%4,pose,dir);
  else if(kind==='buckler') buckler(p,frame%4,pose);
  else if(kind==='sentinel') sentinel(p,frame%4,pose,dir);
  else crab(p,frame,pose);
  return p.canvas;
}
