import type {Prop} from '../../content/seed/regions';
import {grovePieces} from '../contracts/assets';
import {noise,Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';
import {smallLantern} from './clue-art';
import {crystals} from './landmarks';

const dark='#142533',slate='#1e3542',slate2='#284758',face='#365769',ridge='#536172';
const timber='#775140',cedar='#914b39',ochre='#c78054',edge='#daba8d';
const depth='#1e2131',iron='#333548',bolt='#aeb7b6',rust='#623337';

function boulder(p:Pixels,x:number,y:number,w:number,h:number,n:number) {
  const a=x-Math.round(w/2),b=a+w,k=x+n,t=y-h;
  p.poly([[a-1,y],[a-2,t+h*.57],[k-4,t-1],[k+4,t-1],[b,t+h*.32],[b+2,y-3],[b,y+1]],dark);
  p.poly([[a,y-1],[a,t+h*.6],[k-3,t],[k+4,t],[b-1,t+h*.38],[b+1,y-4],[b-1,y]],slate2);
  p.poly([[a,t+h*.6],[k-3,t],[k+4,t],[b-2,t+h*.35],[x+1,t+h*.5],[x-3,y-5],[a,y-1]],face);
  p.poly([[k-3,t],[k+4,t],[b-2,t+h*.34],[k+1,t+h*.27],[a+1,t+h*.54]],ridge);
  p.poly([[x+1,t+h*.54],[b-1,t+h*.38],[b+1,y-4],[b-1,y],[x+4,y]],slate);
  p.line(k-3,t,a,t+h*.6,'#59909b');p.line(k-3,t,k+3,t,'#8995a0');
  if(h>11) {
    p.line(x-3,t+3,x-1,t+6,slate);p.line(x-1,t+6,x-4,t+10,slate);
    p.rect(a+1,y-6,5,1,slate2);p.rect(x-2,t+7,2,1,'#77b8b3');
  }
  p.rect(x-5,y-2,8,1,slate);
}
export function oreBank(variant:number,large=false) {
  const w=large?46:34,h=large?45:27,mid=w/2;
  const p=new Pixels(w,h),rng=random(472+variant);
  p.oval(mid,h-3,mid-1,3,depth);
  boulder(p,mid-3,h-5,large?27:18,h-7-Math.floor(rng()*5),variant%3-1);
  boulder(p,mid+7,h-4,16,11+Math.floor(rng()*(large?20:9)),2);
  boulder(p,mid-8,h-3,13,8+Math.floor(rng()*3),1);
  for(let i=0;i<(variant%3)+1;i++) {
    const x=mid-2+i*3,y=h-6-Math.floor(rng()*10);
    p.poly([[x-3,h-4],[x-2,y+3],[x,y],[x+2,y+3],[x+2,h-4]],'#407787');
    p.line(x-1,h-6,x-1,y+2,'#77b8b3');p.rect(x-1,y+1,2,3,'#c2e4d1');
  }
  return inkCanvas(p.canvas);
}

// The ruin's collision mask is two posts with a clear central tile.
// An open timber headframe keeps that gap legible from either direction.
export function headframe() {
  const p=new Pixels(64,66);
  for(const x of [11,44]) {
    p.rect(x-3,57,14,9,depth);p.rect(x-2,58,12,7,ridge);p.rect(x-1,59,6,2,bolt);
    p.rect(x-1,13,10,48,depth);p.rect(x,13,8,47,timber);
    p.rect(x+1,13,4,47,cedar);p.rect(x+1,15,1,40,ochre);p.rect(x+5,34,1,9,rust);
    for(const y of [27,49,56]) {
      p.rect(x-2,y,12,4,depth);p.rect(x-1,y,10,3,ridge);p.rect(x+1,y+1,2,1,bolt);p.rect(x+6,y+1,1,1,bolt);
    }
    const t=x===11?1:-1,u=x===11?13:50;
    for(let i=0;i<6;i++)p.line(u,43-i,u+t*14,29-i,i===5||!i?depth:i===4?ochre:timber);
  }
  p.poly([[4,18],[15,6],[27,6],[31,2],[40,3],[54,10],[60,19],[60,28],[3,28]],depth);
  for(let i=0;i<5;i++)boulder(p,12+i*10,22,15,[9,14,19,16,10][i],1);
  p.rect(4,21,56,8,depth);p.rect(5,22,54,5,cedar);p.rect(5,22,54,1,ochre);
  for(let i=0;i<5;i++)p.rect(9+i*10,25,5,1,rust);
  for(const x of [10,43]) {
    p.rect(x,20,11,9,iron);p.rect(x+1,21,9,7,ridge);
    for(const dx of [2,7])for(const dy of [2,6])p.rect(x+dx,20+dy,2,1,bolt);
  }
  p.oval(32,14,9,9,depth);p.oval(32,14,8,8,ochre);p.oval(32,14,6,6,iron);
  for(let i=0;i<4;i++){
    const a=Math.PI*i/4,x=Math.cos(a)*6,y=Math.sin(a)*6;
    p.line(32+x,14+y,32-x,14-y,ochre);
  }
  p.oval(32,14,3,3,timber);p.rect(31,13,3,3,edge);
  p.line(2,22,29,5,depth);p.line(2,21,29,4,edge);
  p.rect(40,14,1,7,'#97785e');
  p.rect(6,28,1,6,depth);smallLantern(p,6,38);
  p.rect(56,28,1,8,depth);smallLantern(p,56,40,true);
  boulder(p,54,64,12,8,0);
  return inkCanvas(p.canvas);
}

function rig(p:Pixels,cx:number,y:number,flip:number) {
  const at=(n:number)=>cx+n*flip;
  p.rect(cx-4,y-40,8,39,depth);p.rect(cx-3,y-40,6,39,timber);
  p.rect(cx-2,y-40,2,39,ochre);
  for(const n of [7,30,36]) {
    p.rect(cx-5,y-n,10,3,depth);
    p.rect(cx-4,y-n,8,2,ridge);p.rect(cx-3,y-n,2,1,bolt);
  }
  for(let q=0;q<4;q++)p.line(cx,y-19-q,at(17),y-36-q,!q?depth:q===3?ochre:timber);
  p.rect(Math.min(at(-8),at(20)),y-39,29,6,depth);
  p.rect(Math.min(at(-7),at(19)),y-38,27,4,cedar);
  p.rect(Math.min(at(-7),at(19)),y-38,27,1,edge);
  p.oval(at(16),y-36,4,4,iron);p.oval(at(16),y-36,3,3,ridge);
  p.rect(at(16),y-36,1,21,edge);p.rect(at(16)-1,y-37,3,3,depth);
  smallLantern(p,at(16),y-14);
  boulder(p,at(-6),y-3,15,13,0);
}
export function mineProp(kind:Prop['kind'],variant:number) {
  if(kind==='ruin') return headframe();
  if(kind==='rock') return variant%3===0?oreBank(variant):crystals(variant);
  if(kind==='verge'){
    const p=new Pixels(16,16);
    boulder(p,7,14,10,5+variant%4,-1);
    p.rect(11,11,3,2,'#407787');p.rect(12,10,1,2,'#77b8b3');
    return inkCanvas(p.canvas);
  }
  if(kind==='wall-fragment')return oreBank(variant,true);
  if(kind==='entry-grove') {
    const p=new Pixels(88,52);
    p.ctx.drawImage(oreBank(variant),-5,24);rig(p,44,51,1);
    return inkCanvas(p.canvas);
  }
  if(kind==='shelter-grove'||kind==='roadside-grove'||kind==='oak'||kind==='pine'){
    const p=new Pixels(52,49);
    if(kind==='shelter-grove'||kind==='pine')rig(p,26,48,-1);
    else p.ctx.drawImage(oreBank(variant,true),3,4);
    return inkCanvas(p.canvas);
  }
}

const needles=[
  ['#1b3534','#1b3534','#205343','#246545','#318044','#3c9546','#51ad47'],
  ['#1b3534','#205343','#246545','#318044','#3c9546','#51ad47','#70c34e'],
  ['#1e3542','#1b3534','#205343','#246545','#318044','#318044','#3c9546'],
  ['#1b3534','#205343','#246545','#405e50','#507153','#618359','#91a864']
];
function pineLayer(p:Pixels,x:number,y:number,radius:number,h:number,seed:number,tones:string[]) {
  const left=radius,right=radius-1;
  for(let v=0;v<=h;v++) {
    const t=v/h;
    const w=Math.round(radius*(t*.73+t*t*.29))+1;
    for(let u=-w;u<=w;u++) {
      if(u < -left || u>right) continue;
      const k=Math.abs(u),jag=Math.floor(3*noise((u+37)>>1,seed,51));
      const y1=y+v+Math.floor(k*.16)+jag;
      let band=Math.floor(5.8-3*t-(u>0?1:0)+noise((u+21)>>1,v>>1,seed)*1.6);
      if(k===w || v===h)band=0;
      if(v===0)band=2;
      p.rect(x+u,y1,1,2,tones[Math.max(0,Math.min(6,band))]);
    }
  }
  for(let a=0;a<10;a++){
    const t=noise(seed,a,51),u=Math.floor((t-.58)*radius*1.17),yy=y+Math.round(h*.56+Math.abs(u)*.35+noise(seed,a,3)*3);
    p.rect(x+u,yy,2,1,tones[u<0?6:4]);
  }
}
export function pine(young=false,variant=0) {
  const p=new Pixels(young?28:44,young?35:56),x=p.canvas.width/2,y=p.canvas.height;
  p.oval(x,y-2,young?6:10,2,'#314b49');
  p.rect(x-4,y-21,8,20,depth);p.rect(x-3,y-21,6,19,'#633634');p.rect(x-2,y-19,3,17,cedar);
  for(const q of [1,-1]) {
    p.line(x,y-7,x+6*q,y-1,rust);p.line(x,y-8,x+6*q,y-2,cedar);p.line(x-2,y-6,x-4,y-3,ochre);
  }
  const v=variant%4,lean=[0,-1,1,-1][v],narrow=[0,1,3,2][v],short=[0,3,1,5][v];
  for(const [i,[a,b,h]] of (young?[[13,12,11],[6,10,10],[0,7,10]]:[[22,20,16],[14,17,15],[7,13,13],[0,8,13]]).entries())
    pineLayer(p,x+Math.round(lean*i*.78),a+Math.round(short*(i+1)/4),b-narrow,h-Number(v===3),i*35+variant*9,needles[v]);
  if(v===1 || v===3) for(const [dx,dy] of [[-8,0],[-6,2],[6,-2]]) {
    const u=x+dx,t=y+dy-5;
    p.rect(u,t,1,3,'#e4c79b');p.rect(u-1,t-1,3,2,'#a33740');p.rect(u,t-2,1,2,'#e67547');
  }
  return inkCanvas(p.canvas);
}

export function pines(kind:Prop['kind'],variant:number) {
  const trees=grovePieces(kind);
  if(!trees) return pine(kind==='oak'?variant%2===1:variant%2===0,variant);
  const p=new Pixels(kind==='entry-grove'?92:52,56);
  for(const {x,y,asset} of trees){
    if(!asset.endsWith('oak'))continue;
    const tree=pine(asset==='small-oak',variant+Number(x!==0));
    p.ctx.drawImage(tree,(p.canvas.width-tree.width)/2+x,p.canvas.height-tree.height+y);
  }
  return inkCanvas(p.canvas);
}

export function mossGate(variant=0) {
  const p=new Pixels(64,57),rng=random(4687+variant*289);
  const shadow='#314b49',wall='#56625f',face='#808881',lit='#b0a084',rim='#d3af80',cap='#c3b493';
  // Keep both stone feet centred on their blocked tiles. No sill across the path.
  for(const x of [16,48]) {
    p.oval(x,54,10,2,shadow);
    p.rect(x-6,17,12,36,shadow);
    for(let j=0;j<4;j++){
      const y=19+j*8;
      p.rect(x-5,y,10,7,wall);p.rect(x-5,y,7,7,face);p.rect(x-5,y,1,7,lit);
      p.rect(x-4,y,6,1,j===0?wall:lit);p.rect(x-1,y+3,2,2,'#626e68');
      if(j===1){ p.line(x-3,y,x,y+3,shadow);p.line(x,y+3,x-1,y+6,shadow); }
    }
    for(const y of [16,46,50]) {
      p.rect(x-8,y,16,5,shadow);p.rect(x-7,y+1,14,3,wall);p.rect(x-7,y+1,10,3,face);
      p.rect(x-7,y,13,1,lit);p.rect(x-6,y,7,1,cap);
    }
    const s=x===16?1:-1;
    p.poly([[x,18],[x+16*s,9],[x+16*s,20],[x+9*s,26],[x+5*s,32],[x,27]],shadow);
    p.poly([[x,17],[x+15*s,9],[x+15*s,18],[x+9*s,23],[x+5*s,29],[x,25]],face);
    p.line(x+5*s,17,x+9*s,23,wall);p.line(x+8*s,16,x+13*s,20,cap);
    for(let i=0;i<6;i++){
      const a=x-8+Math.floor(rng()*15),b=54-Math.floor(rng()*4);
      p.rect(a,b-2,4,3,'#205343');p.rect(a,b-4,3,3,'#318044');p.rect(a,b-4,2,1,'#91a864');
    }
  }
  p.poly([[4,17],[6,11],[23,10],[27,6],[36,5],[40,10],[58,10],[60,17]],shadow);
  for(let i=0;i<5;i++){
    const x=7+10*i,y=(i===2?7:11);
    p.rect(x,y,10,17-y,wall);p.rect(x,y,9,15-y,face);p.rect(x,y,9,1,cap);
  }
  p.poly([[25,9],[32,3],[39,9],[37,19],[32,23],[27,19]],shadow);
  p.poly([[26,9],[32,4],[38,9],[36,18],[32,21],[28,18]],lit);
  p.line(27,9,32,4,'#f0d8a4');p.line(27,9,29,17,cap);
  p.poly([[28,12],[32,7],[36,12],[32,18]],wall);
  p.poly([[30,12],[32,9],[34,12],[32,15]],rim);
  for(const x of [7,10,13,17,20,23,40,44,47,50,54,57]){
    const y=6+Math.floor(rng()*5),length=6+Math.floor(rng()*((variant%2===0?x<17:x>46)?17:6));
    p.rect(x,y+1,1,length,'#205343');
    for(let j=0;j<length;j+=3) {
      const a=x+(j%2?-2:0),b=y+j;
      p.rect(a,b,3,3,'#205343');p.rect(a,b,3,2,'#318044');p.rect(a,b,2,1,j===0?'#91a864':'#51ad47');
    }
  }
  return inkCanvas(p.canvas);
}
