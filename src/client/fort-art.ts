import {TILE,type Region} from '../../content/seed/regions';
import {Pixels,noise} from './pixels';
const line='#1e2131',deep='#333548',dark='#414758',shadow='#536172',slate='#687685',rock='#8995a0',
  edge='#aeb7b6',chalk='#cccfbf',steel='#365769',blue='#407787',teal='#77b8b3',
  gold='#ffda76',brass='#f6b44f',umber='#633634',wine='#722438',red='#a33740',rose='#cf5142',
  white='#fff5da',mint='#9dd6ce';

function masonry(p:Pixels,x:number,y:number,width:number,rows:number,tint:number) {
  p.rect(x,y,width,rows*5,line);
  for(let i=0;i<rows;i++){
    let u=x;
    while(u<x+width-1) {
      const w=Math.min(x+width-1-u,i%2===0&&u===x?4:8);
      const v=y+i*5,seed=Math.floor(noise(u,v,tint)*4);
      p.rect(u+1,v+1,w-1,4,[shadow,slate,rock,slate][seed]);
      p.rect(u+1,v+1,w-1,1,seed===2?chalk:edge);
      if(w>5) p.rect(u+2+seed,v+3,2,1,seed===2?rock:shadow);
      u+=w;
    }
  }
}

// Only the two feet of the arch are solid on the map.
export function nightGate(tint:number) {
  const p=new Pixels(64,72);
  for(const x of [8,40]) {
    p.oval(x+8,69,11,3,deep);
    masonry(p,x,30,16,8,tint);
    p.rect(x-1,65,18,5,line);p.rect(x,66,16,3,slate);p.rect(x,66,16,1,rock);
    for(const u of [x-1,x+13]){
      p.rect(u,27,4,37,deep);p.rect(u+1,28,2,35,rock);
      for(let v=29;v<65;v+=9)p.rect(u,v,4,1,shadow);
    }
    p.rect(x+4,41,8,16,line);p.rect(x+6,39,4,2,line);
    p.rect(x+5,42,6,12,umber);p.rect(x+6,42,4,10,brass);p.rect(x+7,43,2,8,gold);
    p.rect(x+6,47,4,1,umber);p.rect(x+7,44,1,2,white);
    p.rect(x+3,55,10,3,deep);p.rect(x+4,55,8,1,chalk);
    p.line(x+5,60,x+8,63,shadow);p.line(x+8,63,x+11,60,shadow);
  }
  for(let d=0;d<9;d++) {
    const h=46-Math.round(Math.sqrt(81-d*d));
    p.rect(31-d,26,1,h-22,d%3===1?shadow:slate);p.rect(32+d,26,1,h-22,d%3===1?rock:edge);
    p.rect(31-d,h+1,1,3,line);p.rect(32+d,h+1,1,3,line);
  }
  p.rect(6,23,52,11,line);p.rect(7,24,50,7,deep);
  p.rect(6,31,52,1,rock);
  for(let x=9;x<=54;x+=5)p.rect(x,25,2,6,shadow);
  for(const x of [16,48]){
    p.rect(x-1,1,2,12,line);p.rect(x,2,1,8,brass);
    p.poly([[x+1,2],[x+9,3],[x+6,5],[x+8,7],[x+1,6]],red);
    p.rect(x+1,2,4,1,rose);
    for(let y=0;y<19;y++) {
      const half=Math.floor((y+2)*.66)+(y>15?2:0),v=7+y;
      p.rect(x-half,v,half*2+1,1,line);
      if(half<2)continue;
      p.rect(x-half+1,v,half-1,1,y%4===0?steel:blue);
      p.rect(x,v,half,1,y%4===0?deep:steel);
      p.rect(x-half+1,v,1,1,teal);
      if(y%4===2)p.rect(x+1,v,1,1,blue);
    }
    p.rect(x-14,26,29,3,line);p.rect(x-13,26,27,1,brass);
    for(const dx of [-10,-6,6,10])p.rect(x+dx,28,2,3,deep);
  }
  p.poly([[24,23],[32,17],[40,23],[40,32],[32,39],[24,32]],line);
  p.poly([[26,24],[32,20],[38,24],[38,31],[32,36],[26,31]],wine);
  p.line(26,24,32,20,brass);p.line(32,20,38,24,brass);
  p.rect(28,26,3,3,gold);p.rect(34,26,3,3,gold);
  p.line(29,30,32,33,brass);p.line(32,33,35,30,brass);p.rect(32,28,1,2,white);
  return p.canvas;
}

export function battlement(tint:number,ends:number) {
  const p=new Pixels(16,22);
  masonry(p,0,6,17,3,tint);
  p.rect(0,20,16,2,deep);p.rect(0,6,16,3,shadow);p.rect(0,6,16,1,edge);
  for(const x of [0,8]){
    const h=(tint===2&&x===8)?3:6;
    p.rect(x,7-h,6,h,line);p.rect(x+1,8-h,5,h-1,rock);
    p.rect(x+1,8-h,5,1,chalk);p.rect(x+1,10-h,4,1,slate);
  }
  for(const i of [0,1])if(ends>>i&1) {
    const x=i?11:0;
    p.rect(x,4,5,17,deep);p.rect(x+1,5,3,15,slate);p.rect(x+1,5,1,14,rock);
    p.rect(x,4,5,1,chalk);p.rect(x,12,5,1,shadow);p.rect(x,19,5,1,shadow);
  }
  if(tint===0) {
    p.line(4,7,6,13,'#246545');p.line(6,13,4,16,'#246545');
    for(const [x,y] of [[2,8],[6,9],[3,12],[7,14],[4,16]])p.rect(x,y,3,2,'#819e62');
  }
  return p.canvas;
}

// Broken paving at the edges, heather around the old watch and a compass
// medallion beneath the owls. Keep the original terrain and actor slots intact.
export function fortFloor(p:Pixels,r:Region) {
  const {width,height,terrain}=r.grid!;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const roll=noise(x,y,r.seed),kind=terrain[y][x];
    const u=x*TILE+7,v=y*TILE+8;
    if(kind==='p'||kind==='s'||kind==='c'){
      for(let i=0;i<3;i++){
        const j=u+Math.floor(noise(x+i,y,87)*10)-5,k=v+Math.floor(noise(x,y+i,26)*12)-6;
        if(kind==='c' ? i>0 || roll>.33 : i>0 && roll>.3)continue;
        const w=3+Math.floor(noise(y,x+i,r.seed)*5);
        p.rect(j-2,k,w,2,'#867f55');p.rect(j-1,k-1,w-2,2,'#c3b493');p.rect(j,k-1,1,1,'#dacd9f');
      }
    } else if(kind==='g') {
      if(roll<.15) {
        const h=Math.floor(noise(x,y,58)*8)-4,k=Math.floor(noise(y,x,83)*5)-2;
        const n=1+Math.floor(noise(y,x,4)*3);
        for(let d=-n;d<=n;d++){
          const a=u+h+2*d,c=v+k+Math.floor(noise(d,x,y)*5),b=c-(Math.floor(noise(a,y,11)*4)+2);
          p.rect(a-2,c,5,1,'#42545b');
          p.line(a,c,a+d,b,'#819e62');p.rect(a-1,c-1,3,1,'#91a864');
          if((d&1)===0){p.rect(a+d-1,b,3,2,roll<.13?'#977d9e':'#9dd6ce');p.rect(a+d,b-1,1,2,roll<.13?'#d7adac':white);}
        }
      } else if(roll>.9) {
        p.oval(u,v+1,6,2,dark);p.oval(u,v,5,2,slate);
        p.rect(u-3,v-2,5,1,edge);p.rect(u+2,v+2,4,1,rock);
      }
    }
  }
  const device=r.episode?.moments?.find(m=>m.trial==='patrol');
  const pivot=device && r.places.find(o=>o.id.endsWith('/'+device.at));
  if(!pivot)return;
  const u=pivot.x*TILE+8,v=pivot.y*TILE+13;
  for(let i=-16;i<=16;i++) for(let j=-10;j<=10;j++){
    const k=terrain[(v+j)>>4]?.[(u+i)>>4];
    if(!k||k==='b'||k==='w')continue;
    const d=i*i+j*j*2.56;
    if(d<250)p.rect(u+i,v+j,1,1,d>=222||d<169&&d>148?'#f6b44f':d>=168?deep:steel);
    if(d<241&&d>54&&(!i||!j||Math.abs(i)===Math.abs(j)))p.rect(u+i,v+j,1,1,'#daba8d');
  }
  for(const x of [-12,12])p.rect(u+x-1,v-1,3,3,mint);
}
