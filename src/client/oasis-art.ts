import {type Region,TILE} from '../../content/seed/regions';
import type {PropKind} from '../contracts/scenery';
import {noise,Pixels,random} from './pixels';

const ink='#302336',shadow='#503332',cedar='#775140',bark='#97785e',brick='#b67257',
  clay='#d59074',earth='#c6a27a',sand='#daba8d',dawn='#e4c79b',sun='#ffedbf',
  gold='#ffda76',brass='#f6b44f',saffron='#e67547',cherry='#722438',red='#cf5142',
  sea='#215371',tile='#309ab3',mint='#9dd6ce',blue='#23698b',jade='#205343',leaf='#318044',lime='#a4b66f';

// Use the same set of occupied cells as the underlying grove. Only the
// canopy can extend into a neighbouring tile, so the cutaway still works.
export function datePalm(p:Pixels,x:number,y:number,h:number,bend:number,seed:number) {
  const rng=random(seed);
  const tip=x+bend,v=y-h;
  p.oval(x,y-1,7,2,cedar);
  for(let n=0;n<h;n++) {
    const t=n/h,cx=x+Math.round(bend*t*t);
    const radius=n<5?3:n%4===3?3:2;
    p.rect(cx-radius,y-n,2*radius+1,1,shadow);
    p.rect(cx-radius+1,y-n,2*radius-1,1,n%4===0?cedar:bark);
    if(n%4!==0)p.rect(cx-1,y-n,1,1,n%3?earth:clay);
    if(n%4===2)p.rect(cx+1,y-n,1,1,cedar);
  }
  const scale=h/34;
  for(const d of [-1,1])for(const [u,drop,rise,k] of [[11,13,2,0],[21,10,6,1],[25,3,9,2],[18,-4,10,3],[8,-8,6,4]]){
    const w=Math.round(scale*u*(.82+rng()*.38));
    const depth=Math.round(scale*(drop+rng()*4-2));
    const height=(rise+rng()*2)*scale;
    for(let j=w;j>=0;j--){
      const t=j/w,a=tip+d*j,b=v+Math.round(depth*t-Math.sin(t*Math.PI)*height);
      const span=1+Math.round((k>2?3:5)*scale*Math.sin(t*Math.PI));
      const teeth=(j+k)%4===1 && j>3;
      p.rect(a,b-1,1,span+Number(!teeth),jade);
      if(!teeth)p.rect(a,b,1,Math.max(1,span-1),k<2?leaf:'#507153');
      if(j>2&&j<w) p.rect(a,b,1,1,k<1?'#819e62':k===4?lime:'#91a864');
      if(!teeth && j%3===2 && t>.33)p.rect(a,b+1,1,Math.max(1,span-3),k<2?'#597951':'#819e62');
    }
  }
  for(let n=0;n<5;n++){
    const a=tip-4+n*2,b=v+Math.abs(2-n)+1+Math.floor(rng()*3);
    p.oval(a,b,2,3,shadow);p.oval(a,b-1,1,2,n%2?brick:saffron);p.rect(a-1,b-2,1,1,gold);
  }
}
function dome(p:Pixels,x:number,top:number,r:number){
  p.rect(x-1,top-8,3,10,ink);
  p.oval(x,top-5,2,2,brass);p.rect(x-1,top-6,2,1,gold);
  for(let j=0;j<=r;j++){
    const w=Math.round(Math.sin(j/r*1.51)*r);
    p.rect(x-w-1,top+j,2*w+3,1,ink);
    p.rect(x-w,top+j,2*w+1,1,sea);
    p.rect(x-w+1,top+j,Math.max(1,1.49*w),1,blue);
    p.rect(x-w+1,top+j,Math.max(1,w),1,tile);
    if(j%4===2)for(let k=0;k<5;k++)p.rect(x-w+Math.round(.4*w*k),top+j,1,1,k<3?mint:tile);
    if(j>2)p.rect(x-w+3,top+j,2,1,j<r-2?mint:tile);
  }
}
function starGate(tint:number){
  const p=new Pixels(74,66);
  const arch=(x:number,y:number,w:number,z:string)=>{
    for(let j=0;j<=w;j++){
      const width=Math.round((1-(1-j/w)**2)*w);
      p.rect(x-width,y+j,width*2+1,63-y-j,z);
    }
  };
  p.oval(37,63,35,2,cedar);
  dome(p,37,8,17);
  for(const d of [-1,1]){
    const x=37+d*27;
    p.rect(x-6,18,13,46,ink);p.rect(x-5,19,11,44,brick);p.rect(x-4,20,6,42,clay);
    p.rect(x-4,19,2,44,dawn);p.rect(x-3,25,5,13,shadow);p.rect(x-2,24,3,15,shadow);
    p.rect(x-2,25,3,12,ink);p.rect(x-1,28,1,6,tint%2?gold:sun);
    dome(p,x,11,6);
    for(const y of [17,40,57]){
      p.rect(x-7,y,15,4,shadow);p.rect(x-6,y+1,13,1,y===40?tile:sand);
      p.rect(x-5,y+1,4,1,y===40?mint:sun);
    }
    p.rect(x-4,46,6,9,cherry);p.rect(x-3,45,4,9,red);
    p.stamp(['010','101','010'],{'1':gold},x-2,48);
  }
  p.rect(15,24,45,40,ink);p.rect(16,25,43,38,brick);p.rect(16,25,38,37,clay);
  p.rect(15,26,43,3,dawn);p.rect(16,26,3,37,sand);p.rect(54,29,3,32,brick);
  p.rect(13,23,49,4,shadow);p.rect(14,24,47,1,brass);p.rect(16,24,32,1,sun);
  for(let k=16;k<59;k+=3)p.rect(k,26,1,1,dawn);
  for(let k=17;k<59;k+=5)p.rect(k,29,2,2,brick);
  arch(37,29,16,cedar);arch(37,30,15,dawn);arch(37,32,14,blue);
  arch(37,34,12,mint);arch(37,36,11,shadow);arch(37,38,10,ink);
  for(const i of [-1,1]){
    const x=37+i*13;
    for(let j=0;j<4;j++)p.stamp(['010','101','010'],{'1':gold},x-1,45+4*j);
  }
  p.rect(36,36,2,9,cedar);p.oval(37,46,4,5,shadow);p.oval(37,46,3,4,brass);
  p.oval(37,46,1,3,sun);p.rect(35,50,5,1,brick);
  for(let i=0;i<3;i++){
    p.rect(27-i*2,59+i*2,21+i*4,2,cedar);
    p.rect(27-i*2,59+i*2,21+i*4,1,i===2?sand:brick);
  }
  return p.canvas;
}
export function stoneWell(){
  const p=new Pixels(36,39);
  for(const x of [6,26]){
    p.rect(x,8,4,22,shadow);p.rect(x+1,9,1,20,clay);
  }
  p.rect(5,11,25,3,ink);p.rect(6,11,23,1,cedar);
  for(let i=13;i<22;i+=2)p.rect(i,10,1,5,sand);
  p.rect(17,14,1,13,cedar);
  p.poly([[0,8],[5,2],[31,2],[35,9]],ink);
  p.rect(4,4,27,4,cherry);
  for(let j=1;j<34;j+=5){
    p.rect(j,7,4,4,shadow);p.rect(j+1,7,3,3,j%2?tile:gold);
    p.line(j+2,7,4+j*.76,3,j%2?mint:dawn);
  }
  p.oval(17,33,16,5,shadow);p.rect(1,25,33,9,shadow);p.rect(2,27,31,6,brick);
  p.oval(16,32,13,4,clay);
  for(const i of [7,15,26])p.rect(i,30,1,6,cedar);
  p.oval(17,25,16,6,shadow);p.oval(17,25,15,5,dawn);p.oval(17,25,12,4,ink);p.oval(17,26,10,2,blue);
  p.rect(13,26,5,1,mint);p.rect(20,25,3,1,mint);
  p.rect(12,19,11,6,shadow);p.rect(13,20,9,4,bark);p.rect(14,20,4,4,brass);
  return p.canvas;
}

// Resting one-humped pack animal. The long neck stays above the folded legs
// so the silhouette still reads at two screen pixels per painted pixel.
export function restingCamel(frame:number){
  const p=new Pixels(44,32),rise=frame===1?1:0,nod=frame===2?1:0;
  p.oval(22,29,20,2,cedar);
  p.line(39,20,42,27,shadow);p.rect(41,26,2,3,shadow);
  p.oval(27,22,14,7,ink);p.oval(27,21,13,7,ink);
  p.oval(28,20,12,6,brick);p.oval(28,19,11,5,earth);
  p.oval(26,16-rise,7,7,shadow);p.oval(26,16-rise,6,6,clay);
  p.poly([[10,9+nod],[15,6+nod],[16,12],[18,15],[23,17],[21,27],[16,27],[12,22],[11,15]],ink);
  p.poly([[11,9+nod],[14,8+nod],[15,13],[19,17],[23,18],[20,25],[16,25],[13,21],[12,14]],clay);
  p.line(12,12,14,20,dawn);p.line(14,20,17,24,sand);
  p.rect(14,2+nod,2,5,ink);p.rect(13,3+nod,2,4,clay);
  p.oval(10,7+nod,6,4,ink);p.oval(10,7+nod,5,3,clay);
  p.oval(6,10+nod,5,3,ink);p.oval(6,10+nod,4,2,dawn);
  p.rect(3,9+nod,2,1,shadow);p.rect(3,11+nod,5,1,cedar);
  p.rect(7,6+nod,4,1,sand);p.rect(8,7+nod,3,1,ink);if(frame!==2)p.rect(9,8+nod,1,1,ink);
  p.line(11,14,15,12,cherry);p.line(11,15,15,13,red);p.rect(10,15,2,3,brass);p.rect(10,16,1,1,sun);
  for(const x of [16,29]){
    p.oval(x,27,6,2,ink);p.oval(x,27,5,1,clay);p.rect(x-5,27,3,1,cedar);
    p.oval(x+4,24,4,3,brick);p.oval(x+4,23,4,2,earth);
  }
  p.rect(20,14-rise,14,10,shadow);p.rect(21,14-rise,12,9,sea);p.rect(21,14-rise,12,2,tile);
  for(const x of [21,26,31]){p.rect(x,16-rise,2,9,red);p.rect(x,22-rise,2,2,gold);}
  p.oval(26,13-rise,7,2,shadow);p.oval(26,12-rise,6,2,red);p.rect(22,11-rise,8,1,saffron);
  for(const x of [23,29])p.rect(x,10-rise,1,5,dawn);
  return p.canvas;
}

function clayJars(tint:number){
  const p=new Pixels(30,23);
  for(const [x,y,k]of [[18,12,8],[8,15,5],[24,17,4]]){
    p.oval(x,y,k,k+1,shadow);p.oval(x,y,k-1,k,brick);p.oval(x-1,y-1,k-2,k-2,clay);
    p.rect(x-k+1,y,2*k-1,4,tint%2?cherry:sea);p.rect(x-k+2,y+1,2*k-4,1,brass);
    p.rect(x-3,y-k-2,7,3,cedar);p.rect(x-2,y-k-1,5,1,ink);p.rect(x-2,y-k-2,5,1,sand);
    p.rect(x-k+2,y-3,1,2,dawn);
  }
  return p.canvas;
}
export function oasisProp(kind:PropKind,tint:number){
  if(kind==='ruin')return starGate(tint);
  if(kind==='well')return stoneWell();
  if(kind==='log'||kind==='barrel')return clayJars(tint);
  if(kind==='verge'){
    const p=new Pixels(20,16);
    p.oval(10,14,8,1,brick);p.oval(9,14,6,1,bark);
    for(let i=-3;i<4;i++){
      const h=12-2*Math.abs(i);
      p.line(9,13,9+i*2,13-h,jade);p.line(10,13,10+i*2,13-h,i%2?leaf:lime);
    }
    p.oval(7+tint,5,2,2,cherry);p.rect(6+tint,3,3,2,red);p.rect(7+tint,3,1,1,gold);
    return p.canvas;
  }
  if(kind==='rock'){
    const p=new Pixels(38,26);
    for(const [x,y,h] of [[16,23,13+tint*2],[26,23,11],[6,24,5]]){
      const w=Math.floor(h*.53);
      p.poly([[x-w,y],[x-w+1,y-h+4],[x-2,y-h],[x+4,y-h],[x+w,y-3],[x+w,y]],shadow);
      p.poly([[x-w+1,y-1],[x-w+2,y-h+5],[x-2,y-h+1],[x+3,y-h+1],[x+4,y-3],[x+1,y-1]],brick);
      if(h>7){
        p.poly([[x-w+2,y-h+5],[x-2,y-h+1],[x+3,y-h+1],[x,y-h+5]],clay);
        p.line(x-2,y-h+5,x-4,y-h+8,cedar);
        p.rect(x-4,y-h+6,1,2,earth);
        p.rect(x+1,y-5,2,1,clay);
        p.line(x+3,y-3,x+w-1,y-3,bark);
      }
      for(const n of [3,7,13])if(n<h-1){
        p.rect(x-w+2,y-n,w+1,1,cedar);
        p.rect(x-w+2,y-n-1,Math.max(1,w-3),1,clay);
        p.rect(x+3,y-n,1,1,brick);
      }
      p.line(x-2,y-h+1,x+3,y-h+1,dawn);p.line(x-w+2,y-h+5,x-2,y-h+1,sand);
    }
    return p.canvas;
  }
  if(kind==='pine'||kind==='oak'||kind.endsWith('-grove')){
    const pair=kind==='entry-grove',x=pair?54:29,p=new Pixels(x*2,61);
    if(pair)datePalm(p,x-32,59,26+tint,-3,tint+4);
    datePalm(p,x,59,32+2*tint,tint%2?4:-4,tint*13+1);
    return p.canvas;
  }
}

export function sandFloor(p:Pixels,r:Region) {
  const {terrain,width,height}=r.grid!,seed=r.seed,rng=random(seed+3617);
  const img=p.ctx.getImageData(0,0,p.canvas.width,p.canvas.height),d=img.data;
  const colors=[0xad8c67,0xb99670,0xc6a27a,0xd3af80,0xdaba8d,0xe4c79b,0xf0d8a4];
  const nearWater=terrain.map((row,j)=>[...row].map((_,i)=>{
    let dist=6;
    for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++)if(terrain[j+v]?.[i+u]==='w')dist=Math.min(dist,u*u+v*v);
    return dist;
  }));
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const k=terrain[j][i];
    if(!'gpsc'.includes(k))continue;
    const x=i*TILE,y=j*TILE;
    for(let b=y;b<y+TILE;b++)for(let a=x;a<x+TILE;a++){
      const f=noise(a>>1,b>>1,seed),idx=(b*p.canvas.width+a)*4;
      const wind=b+Math.sin(a*.042+Math.cos(b*.065)+seed%29)*4+Math.cos(a*.017+b*.033)*6;
      const ripple=Math.sin(wind*.23)+Math.sin(wind*.081+a*.014);
      const ridge=Math.cos(a*.062+b*.026)+Math.sin(a*.047-wind*.121);
      const patch=ridge+f*.45;
      let color=colors[(patch<-.7?3:patch>1.14?5:4)+
        Number(ripple>1.48 && f>.15)-Number(ripple< -1.27 && f>.22)];
      if(k==='p') {
        const u=a+Math.round(3*Math.sin(b*.084)+1.1*f),v=b+Math.round(2*Math.cos(a*.073)-1.5*f);
        if(terrain[v>>4]?.[u>>4]==='p')color=colors[patch>1.5?3:patch<-.74?1:2];
      }else if(k==='s'||k==='c'){
        const u=(a+(b>>3)%2*7)%16,v=b%8;
        const level=1+Math.round(2*noise((a-u)>>4,b>>3,seed));
        color=colors[u===0||v===0?0:v===1||u===1?level+1:level];
      }else if(nearWater[j][i]<=2 && patch>-.2){
        color=patch>.8?0x91a864:0xb5be74;
      }
      d[idx]=color>>16;d[idx+1]=color>>8&255;d[idx+2]=color&255;d[idx+3]=255;
    }
  }
  p.ctx.putImageData(img,0,0);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const k=terrain[j][i],x=i*TILE+4+Math.floor(rng()*8),y=j*TILE+4+Math.floor(rng()*8);
    if(k==='p' && rng()<.32){
      const vertical=terrain[j-1]?.[i]==='p'&&terrain[j+1]?.[i]==='p';
      for(const d of [-1,1]){
        const u=vertical?x+d*2:x+d*3,v=vertical?y+d*3:y+d*2;
        p.oval(u,v,vertical?1:2,vertical?2:1,'#ad8c67');
        p.rect(u-1,v+1,3,1,'#d3af80');
      }
    }
    if(k!=='g')continue;
    if(rng()<.27){
      const width=4+Math.floor(7*rng());
      p.rect(x-4,y,width,1,'#d3af80');p.rect(x-3,y-1,width-3,1,dawn);
      p.rect(x+4,y+2,4,1,dawn);
    }
    if(rng()<.19){
      p.rect(x,y,4,2,'#ad8c67');p.rect(x,y-1,3,2,'#c6a27a');p.rect(x,y-1,2,1,'#f0d8a4');
      p.rect(x+5,y+2,2,1,'#b99670');
    }
    if(nearWater[j][i]<2 && rng()<.45){
      for(let t=0;t<4;t++)p.line(x,y,x-4+t*3,y-2-rng()*5,t%2?leaf:'#819e62');
    }
  }
}

// The fixed dune silhouettes lie behind the navigable bank.
export function duneEdge(p:Pixels,w:number,h:number,px:number,py:number,seed:number,night:boolean) {
  const rng=random(seed+317);
  const ramp=night?[ink,'#333548','#414758','#536172','#687685','#8995a0']:
    [shadow,'#784663','#b67257','#d59074','#d3af80','#f0d8a4'];
  const prep=night?['#1e2131','#284758','#365769','#407787']:['#9dd6ce','#c2e4d1','#ffedbf','#f0d8a4'];
  p.rect(-px,-py,w+2*px,h+2*py,ramp[2]);
  for(let i=0;i<4;i++)p.rect(-px,-py+i*21,w+2*px,22,prep[i]);
  const sunX=Math.round(.64*w),y=-py+26;
  p.oval(sunX,y,16,16,sun);
  if(night)p.oval(sunX-6,y-2,14,15,prep[1]);
  for(let i=0;i<73;i++){
    const a=rng()*(w+2*px)-px,b=-py+rng()*66;
    if(night)p.rect(a,b,1,1,sun);
    else p.rect(a,b,4+rng()*42,1+rng()*2,b<-py+24?'#c2e4d1':sun);
  }
  for(let x=-px;x<w+px;x+=12){
    const v=-42-rng()*18,top=rng()>.61;
    p.rect(x,v,12,34,ramp[3]);
    if(top) {
      p.oval(x+6,v,6,6,ramp[3]);p.rect(x+6,v-10,1,5,ramp[3]);
      p.rect(x+6,v-10,5,2,ramp[4]);
    }
    p.rect(x+4,v+4,2,4,ramp[2]);
  }
  for(let row=-1;row<(h+py)/30+2;row++) {
    for(let x=-px-56;x<w+px+36;x+=57+Math.floor(rng()*45)){
      const b=row*30+Math.floor(8*rng()),a=b-13-Math.floor(17*rng()),u=x+Math.floor(rng()*30);
      const left=x-52-rng()*30,right=x+79+rng()*40;
      p.poly([[left,b+12],[x-27,a+6],[x,a],[u+20,a+4],[right,b],[right,b+34],[left,b+34]],ramp[2]);
      p.poly([[left,b+12],[x-27,a+6],[x,a],[x-11,a+9],[x+3,b+3],[x-42,b+17]],ramp[3]);
      p.line(x-26,a+6,x,a,ramp[4]);p.line(x,a,u+20,a+4,ramp[3]);
      p.rect(x-22,b-3,7,1,ramp[4]);p.rect(x-32,b-1,10,1,ramp[4]);
      for(let i=0;i<10;i++)p.rect(x-42+rng()*89,b+rng()*15,2+rng()*17,1,ramp[i%2?3:2]);
    }
  }
  for(const d of [-1,1])for(let i=0;i<12;i++){
    const y=Math.floor(i*(h+56)/12),x=(d>0?w:0)+d*(5+Math.floor(rng()*20)),s=9+rng()*25;
    p.poly([[x-22,y],[x-10,y-s],[x-4,y-s-3],[x+9,y-s-2],[x+14,y]],ramp[1]);
    p.poly([[x-21,y-1],[x-9,y-s],[x-4,y-s-2],[x+3,y-s-1],[x,y-11],[x+6,y-3]],ramp[2]);
    p.line(x-9,y-s,x+6,y-s-1,ramp[4]);p.rect(x-10,y-s+3,6,1,ramp[3]);
  }
}
export function sandTile(){
  const p=new Pixels(96,80),rng=random(417);
  p.rect(0,0,96,80,brick);
  for(let i=0;i<81;i++)p.rect(rng()*93,rng()*79,2+rng()*13,1,i%3?clay:'#97785e');
  return p.canvas;
}
