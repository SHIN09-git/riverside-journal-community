// Original pixel artwork. World pixels (not screen CSS pixels) are integers.
// Shared palette and brushes keep the village, locks and river legible together.
import {W,H,T,fromTile,floor,point,tile,logs} from '../content/isle.ts';

export type C=CanvasRenderingContext2D;
export const ink='#122334',shadow='#142334',indigo='#203345',wood='#915643',gold='#f8b75a',honey='#ffdb81',cream='#fff4c5',
  aqua='#74e1c0',teal='#2a877c',red='#cc5840',cool='#568da2';
export function noise(x:number,y:number,k=1){
  let n=Math.imul(x+48041,1597334677)^Math.imul(y+52711,3812015801)^Math.imul(k,12107);
  n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^n>>>16)>>>0)/4294967296;
}
export const box=(c:C,x:number,y:number,w:number,h:number,color:string)=>{
  c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
};
export function line(c:C,x:number,y:number,a:number,b:number,color:string,w=1){
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(x-a),Math.abs(y-b))));
  c.fillStyle=color;
  for(let i=0;i<=n;i++)c.fillRect(Math.round(x+(a-x)*i/n),Math.round(y+(b-y)*i/n),w,w);
}
export function oval(c:C,x:number,y:number,rx:number,ry:number,color:string){
  c.fillStyle=color;
  for(let j=-ry;j<=ry;j++){
    const a=Math.round(Math.sqrt(Math.max(0,1-(j/(ry+0.4))**2))*rx);
    c.fillRect(Math.round(x)-a,Math.round(y)+j,a*2+1,1);
  }
}
export function shine(c:C,x:number,y:number,r:number,color:string,alpha:number){
  const g=c.createRadialGradient(x,y,1,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,color+'00');
  c.save();c.globalAlpha=alpha;c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);c.restore();
}
export function peg(c:C,x:number,y:number){
  box(c,x-4,y-9,9,12,ink);box(c,x-3,y-9,7,10,wood);
  box(c,x-3,y-9,2,10,'#d69255');box(c,x+2,y-7,1,7,'#502f36');
  box(c,x-3,y-6,7,2,'#362b37');box(c,x-4,y-6,7,1,'#e4a463');
  oval(c,x,y-10,4,2,ink);oval(c,x,y-10,3,1,'#e0a15f');box(c,x,y-10,2,1,'#9a503d');
}
export function lamp(c:C,x:number,y:number,light=true){
  box(c,x-1,y-10,3,11,ink);box(c,x-4,y-16,9,10,ink);
  box(c,x-3,y-15,7,8,light?red:teal);
  box(c,x-2,y-14,5,6,light?gold:cool);
  if(light){box(c,x-1,y-13,2,4,cream);shine(c,x,y-12,18,gold,.45)}
  box(c,x-5,y-16,11,2,ink);box(c,x-3,y-18,7,2,indigo);
  box(c,x-2,y-18,4,1,light?honey:aqua);
}
function tree(c:C,x:number,y:number,s:number,k:number){
  oval(c,x,y+2,s,4,'#13283a');box(c,x-3,y-s,7,s,ink);box(c,x-2,y-s,2,s,'#724341');
  const leaves=k%3?['#153b45','#20575a','#317464','#589064']:['#493242','#795044','#a45340','#d37a47'];
  for(let j=0;j<3;j++){
    const r=s-j*3;
    const u=x+Math.floor(noise(x,j)*7)-3,v=y-s-4-j*s*.52;
    for(let t=0;t<8;t++){
      const z=t*Math.PI/4;
      const a=u+Math.round(Math.cos(z)*r*.7),b=v+Math.round(Math.sin(z)*r*.5);
      oval(c,a,b,Math.ceil(r*.6),Math.ceil(r*.53),leaves[0]);
      oval(c,a,b-3,Math.ceil(r*.58),Math.ceil(r*.47),leaves[j===2?2:1]);
      for(let i=0;i<5;i++)box(c,a+noise(a,i)*10-5,b-3-noise(b,i)*6,2+i%3,1+i%2,leaves[j===2?3:2]);
    }
  }
}
export function roof(c:C,x:number,y:number,r:number,h:number,blue=false){
  const colors=blue?['#243348','#27475a','#3d636d','#64a5a0']:['#422839','#803943','#b34b39','#ef874b'];
  for(let j=h;j>=0;j--){
    const a=Math.round(r/3+(r-r/3)*(j/h)**1.22);
    box(c,x-a-2,y+j,2*a+5,3,j===h?ink:colors[0]);
    box(c,x-a,y+j,2*a+1,1,j%5===0?colors[1]:colors[2]);
    for(let n=-a;n<a;n+=5)box(c,x+n,y+j,1,1,n<0?colors[3]:colors[1]);
  }
  box(c,x-r/3-3,y-2,r*2/3+7,3,ink);box(c,x-r/3-1,y-2,r*2/3+3,1,colors[3]);
  for(const sign of [-1,1]){
    line(c,x+sign*(r-3),y+h,x+sign*(r+4),y+h-4,ink,2);
    box(c,x+sign*(r+3),y+h-6,2,3,gold);
  }
  box(c,x-r,y+h,2*r,2,ink);box(c,x-r+1,y+h,2*r-2,1,colors[3]);
}
function cottage(c:C,x:number,y:number,blue=false){
  oval(c,x,y,37,7,'#142738'); box(c,x-29,y-25,58,26,ink);box(c,x-26,y-24,52,22,'#7a493b');
  for(let j=0;j<5;j++)box(c,x-24,y-j*4-5,48,1,'#9c6141');
  for(const k of [-19,15]){
    box(c,x+k-4,y-18,12,12,ink);box(c,x+k-3,y-17,10,9,gold);
    box(c,x+k-2,y-17,8,5,honey);box(c,x+k+1,y-17,2,9,wood);box(c,x+k-4,y-13,11,1,wood);
    shine(c,x+k+1,y-12,18,gold,.25);
  }
  box(c,x-7,y-21,14,21,ink);box(c,x-5,y-20,10,19,'#3b2936');box(c,x+2,y-9,2,2,gold);
  box(c,x+16,y-50,7,18,ink);box(c,x+17,y-49,4,15,'#6a4144');
  roof(c,x,y-47,35,23,blue); lamp(c,x-8,y-4);
}
function wetland(c:C,x:number,y:number,w:number,h:number,k:number){
  oval(c,x,y+6,w+1,h,ink);oval(c,x,y+2,w,h,'#27404b');
  oval(c,x,y,w-2,h,'#305854');oval(c,x-2,y-2,w-5,h-3,'#486b50');
  for(let i=0;i<54;i++){
    const u=x+Math.round((noise(x,i)-.5)*w*1.6),v=y+Math.round((noise(y,i)-.5)*h);
    box(c,u,v,3,2,i%3===0?'#749451':'#335952');
    if(i%5===0){line(c,u,v,u-2,v-5,'#8fa55c');box(c,u-2,v-6,2,2,'#ebbf6a')}
  }
  for(let j=-1;j<=1;j++)tree(c,x+j*Math.floor(w*.55),y+Math.floor(noise(k,j)*10),14+(j+1)*2,k+j);
}
function planks(c:C,x:number,y:number,type:number){
  const u=x*T,v=y*T;
  const a=floor[tile(point(x-1,y))],b=floor[tile(point(x+1,y))],d=floor[tile(point(x,y+1))];
  const quiet=x>44;
  if(!d){
    box(c,u,v+T,T,9,ink);box(c,u,v+T,T,3,'#442f38');
    box(c,u+3,v+T+2,5,10,ink);box(c,u+4,v+T+1,2,7,'#85503c');
  }
  const tone=quiet?['#77533e','#895d44','#8b654b','#915e41']:['#955c43','#a96c47','#bf7848','#a35f40'];
  box(c,u,v,T,T,'#4b3540');
  for(let i=0;i<4;i++){
    const j=v+i*6,r=noise(x,y,i);
    box(c,u,j,T,5,tone[Math.floor(4*r)]);
    box(c,u,j,22,1,quiet?'#986f52':'#d99358');
    box(c,u+Math.floor(r*12),j+2,2+Math.floor(r*9),1,r>.6?'#794241':'#98583d');
    box(c,u+23,j,1,5,'#603846');
    if(r>.35)box(c,u+2,j+2,1,1,ink);
  }
  if(type===3)for(let k=0;k<24;k+=6){
    box(c,u,v+k,24,2,'#5a3435');box(c,u,v+k+2,24,1,'#efb265');
  }
  if(!a||!b){const z=!a?u:u+T-3;box(c,z,v,3,T,'#643742');box(c,z+1,v,1,T,'#d9894d')}
  if(!d)box(c,u,v+T-1,T,2,'#f1a759');
  if(!floor[tile(point(x,y-1))])box(c,u,v,T,2,'#ffbf75');
}
export function makeWorld(){
  const sheet=document.createElement('canvas');sheet.width=W*T;sheet.height=H*T;
  const c=sheet.getContext('2d')!;
  const g=c.createLinearGradient(0,0,W*T,H*T);
  for(const [a,col] of [[0,'#302947'],[.22,'#265160'],[.5,'#236168'],[.78,'#184256'],[1,'#171d37']] as const)g.addColorStop(a,col);
  c.fillStyle=g;c.fillRect(0,0,W*T,H*T);
  for(let i=0;i<41000;i++){
    const x=Math.floor(noise(i,7)*W*T),y=Math.floor(noise(13,i)*H*T);
    const z=noise(x,y);
    box(c,x,y,Math.floor(z*17)+1,1+i%2,i%5===0?'#80c4a747':i%2?'#0d253c47':'#2e8f8a44');
    if(i%47===0)box(c,x-2,y+3,7,1,'#8cdcc987');
  }
  for(const [x,y,s] of [[2,14,2],[13,16,1],[7,34,2],[20,8,3],[17,32,1],[37,20,2],[41,32,3],
    [59,11,3],[68,34,2],[51,36,1],[26,45,3],[73,13,3],[44,14,3],[26,3,2],[63,41,2]]){
    wetland(c,x*T,y*T,25+s*11,10+s*3,x+y);
  }
  for(let x=1;x<W-1;x++)for(let y=1;y<H-1;y++){
    if(!floor[tile(point(x,y))])continue;
    oval(c,x*T+12,y*T+18,20,22,'#152f41a6');
  }
  floor.forEach((k,i)=>{if(k){const p=fromTile(i);planks(c,p.x,p.y,k)}});
  floor.forEach((k,i)=>{
    if(!k)return;const {x,y}=fromTile(i);
    if(!floor[i-W]&&x%3===0){peg(c,x*T+3,y*T+3);if(x%2)lamp(c,x*T+3,y*T-6)}
    if(!floor[i+W]&&x%3===1){peg(c,x*T+T-3,y*T+T-2);if(x%2===0)lamp(c,x*T+T-3,y*T+T-9)}
    if(!floor[i+1]&&y%3===0)peg(c,x*T+T-2,y*T+15);
  });
  cottage(c,6*T,20*T+8);cottage(c,9*T,20*T+3,true);cottage(c,25*T,21*T+5,true);
  tree(c,3*T+2,22*T,16,2);tree(c,10*T,21*T-3,12,3);
  cottage(c,75*T,22*T+3,true);cottage(c,67*T,22*T,true);
  for(const [x,y,x2,y2] of logs){
    for(let j=0;j<2;j++){
      const a=x*T+2+j*5,b=y*T+6+j*7,e=x2*T+16+j*4,f=y2*T+12+j*7;
      line(c,a,b,e,f,ink,6);line(c,a+1,b,e+1,f,'#75423b',4);line(c,a,b,e,f,'#e29a5c',2);
      box(c,a,b,2,6,'#e0b481');
    }
  }
  return sheet;
}
