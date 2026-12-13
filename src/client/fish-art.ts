import {Pixels,random,type XY} from './pixels';
import {type Fish,type Water,type Sketch} from '../contracts/fish';

const ink='#24233d',snow='#fff7da',glint='#ffffeb';
// dorsal shadow, skin, flash, fin root and light
const scales:Record<Fish,string[]>={
  paper:['#405289','#8fc5dd','#d9f6ec','#b04444','#ff8558'],
  poppy:['#b43940','#ff974e','#ffe49c','#b53147','#f76442'],
  crescent:['#384a90','#508acb','#c0fcff','#597bcd','#84ede0'],
  plum:['#5b295c','#d85689','#ffcfce','#872673','#ff8f9a'],
  honey:['#a44132','#f5a339','#ffed76','#ad3826','#ed7034'],
  scoop:['#8f3f3b','#e57b48','#ffe3a3','#8e3a48','#ffbf64'],
  torch:['#90344c','#ff633a','#ffce58','#d3373f','#ffa941'],
  sail:['#264085','#45bcbc','#bef8c0','#216488','#51dabc'],
  opal:['#5145a4','#8675d7','#a7fffd','#0c8698','#52e7ce'],
  eel:['#52347c','#996cd2','#eaacf0','#663985','#f48dcb'],
  fern:['#206a67','#7dbd5b','#fff585','#408258','#cde963'],
  mirror:['#9a4550','#df8155','#ffe793','#215371','#4dabb8'],
  swallow:['#1d445d','#48a7ae','#bfe9d5','#9d472c','#f6b44f'],
  owl:['#6f3745','#bd6943','#ffdf97','#743043','#f99750']
};

function fin(p:Pixels,points:XY[],fill:string,line=ink) {
  p.poly(points,fill);
  for(let i=0;i<points.length;i++){
    const [[x,y],[u,v]]=[points[i],points[(i+1)%points.length]];
    p.line(x,y,u,v,line);
  }
}

export function fishAvatar(id:Fish,beat=0) {
  const p=new Pixels(44,28),[dark,back,side,red,finLight]=scales[id];
  const wave=[0,2,0,-2][beat%4],w=wave/2;
  const disk=id==='mirror'||id==='plum'||id==='sail'||id==='torch',slender=id==='swallow'||id==='paper'||id==='crescent'||id==='opal';
  const r=id==='owl'||disk?9:slender?5:id==='scoop'?6:7,b=14+w;
  if(id==='eel'){
    const line:XY[]=[[1,10+wave],[4,14+wave],[9,16],[14,10-wave],[18,9-wave],[25,b+1],[31,b]];
    for(let band=0;band<3;band++)for(let i=1;i<line.length;i++) {
      const [[x,y],[u,v]]=[line[i-1],line[i]];
      for(let j=0;j<u-x;j++) {
        const mid=Math.round(y+(v-y)*j/(u-x)),t=Math.floor((x+j)/8)+2-band;
        p.rect(x+j,mid-t,1,t*2+1,[ink,red,back][band]);
        if(band===2)p.rect(x+j,mid+t,1,1,side);
      }
    }
    p.oval(32,b,8,6,ink);p.oval(32,b,7,5,back);
    p.oval(33,b+2,6,2,side);p.line(29,b-4,31,b-4,snow);
    for(let x=11;x<29;x+=5)p.rect(x,13+Math.round(Math.sin(x*.3)*3)+w,2,1,glint);
  }else{
    if(id==='plum'||id==='poppy'||id==='scoop') {
      fin(p,[[13,b],[8,6+wave],[4,5+wave],[1,8+wave],[3,14+wave],[1,20+wave],[5,23+wave],[8,22+wave]],red);
      for(const y of [8,12,16,20])p.line(4,y+wave,11,b,finLight);
      p.rect(3,8+wave,2,3,side);p.rect(4,19+wave,2,2,side);
    }else{
      const edge=id==='crescent'||id==='sail'?11:8;
      fin(p,[[14,b-2],[3,b-edge],[6+Math.abs(wave),14+wave],[2,b+edge],[14,b+2]],finLight);
      p.line(5,b-edge+3,11,b-1,red);p.line(5,b+edge-3,11,b+1,red);
      p.rect(9,b-1,4,3,red);
    }
    if(id==='sail') {
      fin(p,[[12,10],[17,8],[16,1],[24,2],[31,6],[31,11]],red);
      for(let i=0;i<3;i++)p.line(18+i*3,3+i,21+i*3,9,finLight);
    }else if(id==='owl'||id==='torch'||id==='fern'){
      fin(p,[[13,b-3],[14,4],[18,7],[20,3],[23,6],[27,2],[31,b-5]],red);
      p.line(17,7,25,6,finLight);
    }else fin(p,[[17,b-r+3],[15+w,b-r-3],[22,b-r-2],[29,b-r+2]],finLight);
    fin(p,[[16,b+r-2],[12,b+r+3],[22,b+r-1]],red);
    if(disk)fin(p,[[23,b+7],[20,26],[30,b+6]],finLight);
    fin(p,[[10,b-2],[19,b-r+2],[25,b],[18,b+r-2],[10,b+2]],dark);
    p.oval(25,b,14,r,ink);p.oval(25,b,13,r-1,dark);p.oval(26,b+1,12,r-2,back);
    p.oval(26,b+2,11,Math.max(2,r-3),side);p.oval(26,b+r-2,6,1,snow);
    p.line(12,b,19,b-1,back);
    for(let i=0;i<5;i++) {
      const x=15+i*3,y=b-1+i%2;
      p.rect(x,y+1,2,1,back);p.rect(x+1,y,1,1,glint);
      if(r>6)p.rect(x+1,y+3,2,1,back);
    }
    if(id==='torch'||id==='sail'||id==='fern'||id==='owl')for(const x of [17,22,27]) {
      const color=id==='torch'?snow:dark;
      p.line(x,b-r+2,x-1,b+2,color);p.line(x+1,b-r+2,x,b-1,color);
    }
    if(id==='mirror'){
      p.oval(22,b,6,6,dark);p.oval(22,b,5,5,side);p.oval(22,b,4,4,finLight);
      p.oval(22,b,3,3,side);p.oval(21,b-1,2,2,glint);
      for(const x of [15,29])p.line(x,b-4,x,b+3,dark);
    }
    if(id==='swallow'){
      for(const d of [-1,1]){
        fin(p,[[17,b],[4,b+4*d],[1,b+11*d-w],[9,b+7*d-w]],finLight);
        p.line(16,b,28,b+2*d,glint);
      }
      p.line(13,b,26,b,dark);p.rect(28,b,2,1,side);
    }
    if(id==='poppy'||id==='plum'||id==='honey'||id==='opal'){
      for(const [x,y] of [[15,0],[19,-3],[22,1],[25,-3],[27,2],[30,-4]]) {
        const c=id==='opal'?side:id==='honey'?red:dark;
        p.oval(x,b+y,id==='honey'||id==='opal'?1:2,1,c);
        if(id==='opal'||id==='plum')p.rect(x,b+y,1,1,glint);
      }
    }
    if(id==='paper'||id==='crescent')p.line(13,b,27,b-1,glint);
    p.rect(21,b-r+1,8,1,side);p.rect(24,b-r+1,4,1,glint);
    if(id==='scoop') {
      p.oval(37,b+1,5,3,ink);p.oval(37,b+1,4,2,side);p.rect(39,b-2,3,3,ink);
      p.rect(39,b-1,2,1,snow);
    }
    if(id==='honey') {p.line(36,b+3,41,b+5,ink);p.line(36,b+2,42,b+2,ink);}
    if(id==='torch') {p.line(30,b-6,34,b-11,ink);p.oval(35,b-11,3,2,red);p.oval(35,b-11,2,1,snow);}
    p.line(29,b+1,30,b+3,dark);
  }
  const eye=id==='owl'?4:2,ex=33,ey=b-1;
  p.oval(ex,ey,eye+1,eye+1,ink);p.oval(ex,ey,eye,eye,id==='owl'?finLight:snow);
  p.oval(ex+1,ey,eye-1,eye-1,ink);p.rect(ex,ey-1,1,1,glint);
  p.rect(32,b+3,2,1,id==='poppy'?red:'#ff9178');
  p.rect(37,b+1,id==='scoop'?5:3,1,ink);
  fin(p,[[27,b+1],[23,b+1],[19-w,b+4+w],[23,b+5+w],[26,b+4]],finLight,dark);
  p.line(22,b+4,25,b+2,side);
  return p.canvas;
}

const banks:Record<Water,string[]>={
  // sky, horizon, far bank, near bank, shallows, deep, lake bed, foliage, glimmer
  river:['#7fcbda','#f1f2bd','#75a882','#376963','#3caba5','#286379','#202f51','#4c9963','#ade490'],
  mill:['#f6aa70','#ffe6a3','#c4795a','#684451','#508f83','#315965','#2c2b49','#7e8758','#ffcb68'],
  tarn:['#655688','#e99b96','#986585','#464369','#4e80a4','#294977','#211e49','#525c92','#ffbebb'],
  tide:['#363767','#b76e7d','#685276','#312f52','#347492','#28456a','#201c3e','#3c6984','#ffce6b'],
  cave:['#242442','#716ab5','#4b4b89','#292655','#5979c9','#37396e','#1d193c','#45498a','#78ffed'],
  oasis:['#69a2b7','#ffdb85','#d59074','#88464a','#4dabb8','#24657a','#1e3542','#498565','#ffe477'],
  grove:['#94c684','#f4d689','#81a458','#29544c','#5d9f6e','#28665e','#1d3443','#468052','#dfec72']
};

function pine(p:Pixels,x:number,base:number,h:number,shade:string,light:string){
  p.rect(x,base-h,2,h,shade);
  for(let j=1;j<=3;j++){
    const t=base-h+Math.floor(h*(j-1)/5),w=Math.round(h*(j+1)/12);
    p.poly([[x,t],[x+w,t+h*.48],[x-w,t+h*.48]],shade);p.line(x,t,x+w-1,t+Math.floor(h*.42),light);
  }
}
function shed(p:Pixels,x:number,y:number,h:number,shadow:string,lit:string) {
  p.rect(x-7,y-h,15,h,shadow);p.rect(x,y-h,7,h-1,lit);
  p.rect(x-5,y-h-4,2,5,shadow);
  fin(p,[[x-9,y-h],[x-4,y-h-5],[x+3,y-h-5],[x+8,y-h]],shadow,shadow);
  p.line(x-4,y-h-5,x+3,y-h-5,lit);
  p.rect(x-4,y-h+2,3,3,'#ffcb64');p.rect(x-3,y-h+2,1,2,snow);
  p.rect(x+2,y-h+2,2,h-2,shadow);
}

export function riverBank(key:Water) {
  const p=new Pixels(256,100),rng=random(2641+key.charCodeAt(0));
  const [sky,light,far,bank,top,deep,bed,weeds,shine]=banks[key],cave=key==='cave';
  p.rect(0,0,256,16,sky);p.rect(0,10,256,15,light);
  const night=key==='tide'||key==='tarn';
  if(night||cave)for(let i=0;i<60;i++)p.rect(rng()*255,rng()*16,1,1,snow);
  if(!cave) {
    p.oval(166,12,9,9,night?snow:'#fffbd0');
    if(key==='tide')p.oval(162,9,8,8,sky);
    for(let i=0;i<25;i++) {
      const x=rng()*256,y=rng()*6+5;p.rect(x,y,5+rng()*20,1,night?light:snow);
      if(i%5===0)p.rect(x+4,y-1,5,1,night?light:snow);
    }
  }
  for(let x=-4;x<274;x+=8){
    const h=4+Math.floor(5*Math.sin(x*.087)+rng()*6);
    p.oval(x,24,14,Math.max(1,h),far);
    if(x%3===0)p.oval(x,26,16,6,bank);
    if(key==='grove'||key==='river'||key==='tarn'){
      if(Math.abs(x-160)>20)pine(p,x-2,23,rng()*18+5,bank,far);
    }
    if(cave){
      p.poly([[x-7,0],[x,6+rng()*12],[x+8,0]],bank);
      if(x%3===0){const d=16-rng()*8;
        p.poly([[x-4,22],[x,d],[x+4,22]],shine);
        p.poly([[x,22],[x,d],[x+4,22]],top);p.line(x-1,d+3,x-1,d+5,glint);
      }
    }
  }
  if(key==='oasis'){
    for(const x of [12,60,72,210,242]){
      const y=6+Math.floor(rng()*8);
      p.line(x-2,25,x,y,bank);p.line(x-1,25,x+1,y,bank);
      for(const d of [-1,1])for(const k of [-1,1]){
        p.poly([[x,y],[x+6*d,y+3*k-2],[x+11*d,y+4*k+2],[x+5*d,y+2*k+1]],bank);
        p.line(x,y,x+6*d,y+3*k-2,weeds);
      }
    }
    p.rect(101,14,19,10,bank);p.oval(110,14,8,7,bank);
    p.rect(106,18,7,7,far);p.rect(108,8,4,1,shine);p.rect(110,3,1,5,bank);
    p.rect(126,9,5,14,bank);p.rect(125,9,7,3,bank);p.rect(128,5,1,5,bank);
  }
  if(cave)p.rect(0,0,256,5,bank);
  if(key==='tide'){
    for(let i=0;i<8;i++)shed(p,9+i*16,24,5+Math.round(rng()*9),bank,far);
    p.rect(184,9,1,15,bank);p.rect(178,22,16,3,bank);
    p.poly([[183,10],[174,20],[183,20]],snow);p.poly([[186,11],[193,20],[186,20]],light);
  }else if(key==='mill'){
    shed(p,85,23,14,bank,far);shed(p,102,23,10,bank,far);
    p.oval(74,19,10,10,bank);p.oval(74,19,8,8,light);
    for(let i=0;i<10;i++){const a=i*Math.PI/5;p.line(74,19,74+8*Math.cos(a),19+8*Math.sin(a),bank);}
  }else if(key==='river') {
    for(const x of [61,85,96])shed(p,x,24,x===85?12:8,bank,far);
    for(let x=110;x<151;x+=6)p.rect(x,19,1,6,bank);
    p.rect(107,21,43,2,bank);p.rect(109,19,39,1,bank);
  }else if(key==='tarn') {
    pine(p,86,23,22,bank,far);p.rect(100,11,7,14,bank);
    p.poly([[99,11],[103,4],[108,11]],bank);p.rect(102,13,2,4,snow);
    p.rect(107,18,11,6,bank);p.line(107,16,118,17,bank);
  }
  if(!cave){
    for(const x of [1,14,20,28,218,233,249,256]){
      p.rect(x,4,4,24,bed);p.oval(x,6,10+rng()*6,9+rng()*5,bank);
      p.oval(x+4,4,9,7,weeds);p.oval(x+6,2,6,4,shine);
      p.line(x+1,17,x+8,10,bed);
    }
  }
  p.rect(0,24,256,76,top);p.rect(0,34,256,66,deep);p.rect(0,72,256,28,bed);
  p.rect(0,24,256,1,light);
  for(let i=0;i<114;i++) {
    const x=rng()*256,y=25+rng()*9;
    p.rect(x,y,2+rng()*9,1,Math.abs(164-x)<13?light:i%4===0?shine:deep);
  }
  // Drifting reflections just below the surface, long slanted seams of light.
  p.ctx.globalAlpha=.21;
  for(const [x,w] of [[14,8],[34,5],[63,30],[107,4],[150,16],[175,4],[201,19],[232,6]]) {
    p.poly([[x,32],[x+w,32],[x+w-42,88],[x-52,88]],top);
    p.line(x,34,x-41,88,shine);
  }
  p.ctx.globalAlpha=1;
  for(let i=0;i<185;i++)p.rect(rng()*256,33+rng()*57,rng()>.84?2:1,1,i%6===0?top:bed);
  for(let x=0;x<264;x+=4) {
    const y=89+Math.round(3*Math.sin(x*.05)+rng()*2);
    p.oval(x,y,5,3,deep);p.rect(x,y,4,20,deep);
    p.oval(x,y,3,2,bank);p.rect(x-1,y-2,3,1,top);
    p.oval(x,y+8,6,5,bed);
    if(x%8===0)p.line(x,y+3,x+2,y+2,shine);
  }
  for(const x of [4,11,18,26,50,59,98,102,156,190,214,227,237,244,253]){
    const base=95+Math.floor(rng()*4),h=6+Math.floor(rng()*((x<36||x>218)?35:11));
    for(let i=0;i<h;i++){
      const a=Math.round(x+Math.sin(i*.31)*2);
      p.rect(a-1,base-i,3,1,bed);p.rect(a+1,base-i,1,1,weeds);
      if(i%5===0){
        const sign=i%2===0?-1:1;
        p.line(a,base-i,a+sign*5,base-i-4,weeds);
        p.line(a,base-i-1,a+sign*4,base-i-4,top);
        p.rect(a+sign*5,base-i-5,1,2,shine);
      }
    }
  }
  for(const x of [6,22,232,250]){
    for(let i=0;i<4;i++){
      const tip=x+Math.floor(rng()*16)-8;
      p.line(x,33,tip,18+rng()*11,bed);p.rect(tip,17+rng()*3,2,6,weeds);
    }
    p.oval(x,30,8,1,bank);p.oval(x-2,30,4,1,weeds);
  }
  for(const x of [39,71,209]){p.oval(x,29,7,1,bank);p.oval(x-1,28,6,1,weeds);p.rect(x+1,27,2,1,shine);}
  return p.canvas;
}

export class FishView {
  private readonly plate:HTMLCanvasElement;
  private readonly frames:HTMLCanvasElement[];
  private readonly p=new Pixels(256,100);
  constructor(readonly water:Water,readonly sketch:Sketch) {
    this.plate=riverBank(water);this.frames=[0,1,2,3].map(i=>fishAvatar(sketch.species,i));
  }
  get canvas(){return this.p.canvas;}
  paint(quiet:boolean) {
    const p=this.p,s=this.sketch,t=quiet?0:Math.floor(s.elapsed*9),x=s.x,y=59+Math.round(Math.sin(t*.21)*2);
    const bright=banks[this.water][8];
    p.ctx.drawImage(this.plate,0,0);
    for(let i=0;i<22;i++) {
      const a=i*89%254,b=23+(i*67)%11;
      p.rect(a+Math.round(3*Math.sin(t*.28+i)),b,1+(i+t)%6,1,i%3===0?bright:snow);
      if(i>13)continue;
      const f=(t*.5+19*i)%54,k=Math.round(5*Math.sin(i+f*.2)),j=83-f;
      p.rect(a+k,j,1,1,'#bdede0');
      if(i%5===0){p.oval(a+k,j,2,2,'#7ac6bf');p.oval(a+k,j,1,1,banks[this.water][5]);p.rect(a+k-1,j-1,1,1,glint);}
    }
    for(let i=0;i<4;i++) {
      const u=((i*9+Math.floor(t*.8))%290)-36,v=43+Math.round(4*Math.sin(i+t*.15));
      p.oval(u,v,3,1,banks[this.water][6]);p.rect(u-4,v-1,1,3,banks[this.water][6]);
    }
    p.ctx.save();p.ctx.translate(x,y);p.ctx.scale(s.facing,1);
    p.ctx.drawImage(this.frames[Math.floor(t/2)%4],-24,-14);p.ctx.restore();
    if(!s.done){
      const u=Math.round(s.cursor),v=59,focus=s.focused && s.engaged;
      const brass=focus?'#fff8f1':s.waiting?'#abc4d4':'#ffce67';
      for(const layer of [1,0])for(let i=0;i<8;i++) {
        const a=Math.PI*(i+.15)/4,b=Math.PI*(i+.85)/4,r=(s.quick?20:22);
        const f=i/8<s.ink;
        const color=layer?ink:f?snow:brass;
        for(let j=0;j<=20;j++) {
          const angle=a+(b-a)*j/20;
          p.rect(u+r*Math.cos(angle),v+r*Math.sin(angle)+layer,1,1,color);
        }
      }
      for(const k of [-1,1]){
        const edge=v+k*(s.quick?20:22);
        for(let n=0;n<4;n++)p.rect(u-n,edge+k*n,2*n+1,1+n%2,ink);
        for(let n=0;n<3;n++)p.rect(u-n,edge+k*n,2*n+1,1,brass);
      }
    }
  }
}
