import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';

const ink='#231927',night='#302336',iron='#414758',rose='#784663',oak='#633634',red='#a33740',clay='#af6145',
  pine='#1e3542',jade='#407787',tide='#77b8b3',ice='#c2e4d1',sky='#69bfc2',
  stone='#b0a084',brass='#b67257',ochre='#c78054',cream='#ffedbf',white='#fff5da',
  sun='#ffda76',gold='#f6b44f',slate='#536172',pale='#daba8d',deep='#695456';
const box=(p:Pixels,x:number,y:number,w:number,h:number,c:string,edge=night)=>{
  p.rect(x,y,w,h,edge);p.rect(x+1,y+1,w-2,h-2,c);
};
function hex(p:Pixels,x:number,y:number,r:number,c:string){
  for(let j=-r;j<=r;j++){
    const w=r-Math.max(0,Math.abs(j)-Math.floor(r/2));
    p.rect(x-w,y+j,w*2+1,1,c);
  }
}
function lance(p:Pixels,x:number,y:number,w:number,h:number,c:string) {
  p.poly([[x-w,y+w+1],[x,y-1],[x+1,y-1],[x+w+1,y+w+1]],c);p.rect(x-w,y+w,w*2+1,h-w,c);
}
function pane(p:Pixels,x:number,y:number,high:number,warm:boolean) {
  lance(p,x,y-1,4,high+2,cream);lance(p,x,y,4,high+1,deep);lance(p,x,y+1,3,high-1,pine);
  lance(p,x,y+2,2,high-4,warm?gold:jade);
  p.rect(x-1,y+5,3,high-7,warm?sun:tide);p.rect(x-1,y+5,1,high-8,warm?white:ice);
  p.rect(x,y+5,1,high-7,warm?ochre:jade);p.rect(x-2,y+8,5,1,oak);
  p.rect(x-1,y+7,3,3,night);p.rect(x,y+8,1,1,warm?sun:ice);
  p.rect(x-5,y+high,11,3,deep);p.rect(x-4,y+high,9,1,cream);
}
function spire(p:Pixels,x:number,y:number,w:number,h:number){
  p.poly([[x-w-1,y],[x-2,y-h],[x+3,y-h],[x+w+2,y]],night);
  p.poly([[x-w+1,y-1],[x,y-h],[x+w,y-1]],jade);
  p.poly([[x,y-h],[x+w,y-1],[x,y-1]],pine);
  for(let v=4;v<h;v+=4){
    const j=Math.floor(v*w/h);
    p.rect(x-j,y-h+v,2*j+1,1,pine);p.rect(x-j+1,y-h+v-1,j,1,tide);
  }
  p.rect(x-1,y-h-5,3,7,night);p.rect(x,y-h-4,1,6,gold);
  p.rect(x-2,y-h-2,5,1,ochre);p.rect(x-1,y-h-3,3,1,sun);p.rect(x,y-h-3,1,2,white);
  box(p,x-w-1,y-1,2*w+3,4,brass);
  p.rect(x-w,y,2*w-3,1,gold);
}
function rosette(p:Pixels,x:number,y:number) {
  for(const [r,c] of [[12,cream],[11,deep],[10,pine],[9,gold],[8,night]] as const)p.oval(x,y,r,r,c);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,u=Math.round(x+6*Math.cos(a)),v=Math.round(y+6*Math.sin(a));
    hex(p,u,v,2,i%2?clay:jade);
    hex(p,u,v,1,i%2?gold:sky);p.rect(u,v-1,1,1,i%2?white:ice);
  }
  hex(p,x,y,4,night);hex(p,x,y,3,brass);hex(p,x,y,2,sun);p.rect(x-1,y-1,3,2,white);
}
export function chapel() {
  const p=new Pixels(68,72);
  p.oval(34,68,31,3,slate);
  box(p,3,32,62,37,stone);
  for(const x of [10,57]){
    box(p,x-7,23,15,46,pale);
    p.rect(x+2,25,4,41,stone);p.rect(x-6,25,2,37,cream);
    for(const y of [29,34,39,44,49,54,59,64]){
      p.rect(x-5,y,11,1,'#b99670');p.rect(x+(y%2?-3:2),y,1,5,'#b99670');
    }
    for(const y of [27,47,62,66]){
      box(p,x-8,y,17,4,stone);p.rect(x-7,y+1,11,1,cream);
    }
    pane(p,x,31,14,true);pane(p,x,50,11,false);
    spire(p,x,24,8,17);
  }
  // Deep-set west door and a wheel window. Leave a dark threshold under the gold.
  lance(p,34,5,18,65,ink);lance(p,34,8,17,61,jade);lance(p,34,11,17,58,pine);
  lance(p,34,13,16,55,cream);lance(p,34,15,15,53,pale);
  for(let k=0;k<5;k++){
    const u=k*3;
    p.rect(19+u,29-u,1,4,ochre);p.rect(48-u,29-u,1,4,ochre);
    p.rect(20+u,28-u,2,1,white);
  }
  p.rect(32,3,5,8,night);p.rect(33,2,3,8,ochre);p.rect(34,0,1,9,cream);
  p.rect(31,4,7,2,gold);p.rect(33,3,3,3,white);
  p.rect(19,41,30,26,stone);p.rect(21,42,24,23,pale);
  rosette(p,34,32);
  for(const x of [20,48]){
    box(p,x-2,38,5,30,stone,deep);p.rect(x-1,39,1,28,cream);p.rect(x-3,41,7,2,deep);
    p.rect(x-2,41,5,1,white);p.rect(x-3,62,7,5,deep);p.rect(x-2,63,4,3,pale);
  }
  lance(p,34,44,10,24,cream);lance(p,34,45,10,23,deep);lance(p,34,47,8,21,gold);
  lance(p,34,48,7,19,pine);lance(p,34,50,5,16,oak);
  p.rect(29,56,5,10,clay);p.rect(34,53,1,13,ink);
  for(const x of [29,36])for(const y of [57,63])p.rect(x,y,4,1,ink);
  p.rect(32,60,1,2,sun);p.rect(36,60,1,2,sun);
  for(const [i,y] of [66,68].entries()) {
    const x=24-i*4;p.rect(x,y,69-x*2,3,deep);p.rect(x,y,66-x*2,1,cream);
  }
  for(const x of [1,13,51,63]) {
    const y=x===1||x===63?65:67;
    p.rect(x,y,4,3,'#205343');p.rect(x+1,y-1,2,3,'#729460');p.rect(x+1,y-2,2,2,sun);
  }
  return inkCanvas(p.canvas);
}
function bronze(p:Pixels,x:number,y:number,r:number,lit=false){
  const h=Math.round(1.24*r);
  p.rect(x-1,y-2,3,h+6,ink);p.rect(x,y-1,1,h+4,brass);
  p.oval(x,y+h+3,Math.ceil(r/4),Math.ceil(r/5),ink);
  p.rect(x,y+h+3,1,1,lit?white:gold);
  for(let k=0;k<h;k++){
    const a=k/h,w=Math.max(1,Math.round(r*(a<.25?.34+a*1.45:.7+(a-.25)**3*.79)));
    p.rect(x-w-1,y+k,w*2+3,1,ink);p.rect(x-w,y+k,w*2+1,1,brass);
    p.rect(x-w,y+k,1+w,1,lit?white:gold);
    p.rect(x-w+1,y+k,Math.max(1,w>>2),1,lit?white:sun);
    if(w>3)p.rect(x+1,y+k,Math.round(w*.4),1,ochre);
    if(k===2 || k===h-3) p.rect(x-w,y+k,2*w+1,1,k===2?sun:clay);
  }
  p.rect(x-r-1,y+h,2*r+3,3,night);p.rect(x-r,y+h+1,r*2+1,1,lit?white:gold);
  if(r>=6){hex(p,x,y+Math.round(h*.51),2,oak);hex(p,x,y+Math.round(h*.51),1,sun);}
}
export function bellRack(note?:number,done=false) {
  const p=new Pixels(42,31);
  p.oval(21,28,20,2,iron);box(p,1,24,40,5,oak);p.rect(3,25,36,1,ochre);
  for(const x of [2,36]){
    box(p,x,4,4,23,clay);p.rect(x+1,7,1,13,brass);
    for(const y of [6,21,24])p.rect(x,y,4,1,night);
    p.rect(x+1,22,2,1,gold);
  }
  box(p,0,3,42,5,pine);p.rect(2,4,38,1,jade);p.rect(4,6,34,1,brass);
  for(let i=0;i<5;i++){
    const x=9+i*6,active=note===i;
    p.rect(x,7,1,11,ink);p.rect(x,9,1,3,active||done?white:gold);
    p.rect(x-2,2,5,2,night);p.rect(x-1,1,3,2,active?white:gold);
    if(active){
      p.rect(x-3,8,7,15,ochre);p.rect(x-2,8,5,14,sun);
      p.rect(x-2,0,5,1,cream);
    }
    bronze(p,x,13+Math.floor((4-i)*.8)-(active?2:0),2,active);
    p.rect(x-1,25,3,2,night);p.rect(x-1,25,2,1,done?ice:active?white:brass);
  }
  return inkCanvas(p.canvas);
}
function hip(p:Pixels,x:number,y:number,w:number,h:number){
  for(let k=0;k<h;k++) {
    const r=4+Math.floor((w-4)*(k/h)**1.33),b=y-h+k;
    p.rect(x-r-2,b,2*r+4,1,night);p.rect(x-r,b,r*2,1,k%4===3?pine:jade);
    p.rect(x+1,b,r,1,k%4===3?pine:'#284758');p.rect(x-r,b,2,1,tide);
    if(k%4===0)p.rect(x-r+1,b,r-2,1,tide);
    if(r>8)for(const z of [-1,1])p.rect(x+z*Math.floor(r*.53),b,1,1,pine);
  }
  p.rect(x-1,y-h,2,h,pine);p.rect(x-1,y-h,1,h,tide);
  box(p,x-w-1,y,2*w+2,5,oak);p.rect(x-w,y+1,w*2,1,ochre);
  for(const z of [-1,1]){
    const u=z===1?x+w-3:x-w;
    box(p,u-1,y-3,5,5,oak);p.rect(u,y-2,2,2,gold);
  }
}
export function belfry(){
  const p=new Pixels(70,60);
  p.oval(35,56,32,3,iron);
  for(const x of [4,49]){
    box(p,x,39,17,17,oak);p.rect(x+2,43,12,6,pine);
    for(const i of [2,6,10])p.rect(x+i,42,2,7,i===6?sun:ochre);
    p.rect(x,48,16,2,night);box(p,x-1,51,19,5,stone);
    hip(p,x+8,38,10,9);
  }
  box(p,16,19,38,38,oak);p.rect(20,23,30,26,night);
  p.rect(24,24,22,22,'#4d3054');p.rect(25,32,20,15,rose);
  for(const x of [21,49]){
    p.line(x,35,35,20,brass);p.line(x,34,35,19,ochre);p.line(x,33,35,18,oak);
  }
  for(const x of [15,47]){
    box(p,x,18,8,38,clay);p.rect(x+1,24,2,23,ochre);p.rect(x+6,25,1,16,oak);
    for(const y of [21,27,44]){box(p,x-1,y,10,4,night);p.rect(x,y+1,7,1,gold);}
    box(p,x-2,48,12,9,slate);p.rect(x-1,49,9,2,stone);p.rect(x,52,6,3,'#8995a0');
  }
  p.rect(32,20,6,10,ink);p.rect(33,24,4,4,brass);p.rect(34,25,2,2,sun);
  bronze(p,35,28,10);
  p.rect(34,44,2,9,oak);p.rect(34,45,1,7,sun);
  p.poly([[34,49],[36,49],[38,54],[32,54]],red);
  p.rect(22,54,26,4,night);p.rect(23,54,23,1,pale);p.rect(23,55,23,1,stone);
  hip(p,35,18,28,13);
  box(p,27,4,16,4,oak);p.rect(29,4,11,1,gold);
  p.rect(33,1,5,6,night);p.rect(34,0,3,5,gold);p.rect(35,0,1,4,cream);
  for(const x of [10,58]){
    p.rect(x,22,2,9,night);p.rect(x,24,1,5,sun);p.rect(x-1,29,4,5,red);p.rect(x,29,1,3,ochre);
  }
  for(let i=0;i<5;i++){
    const x=25+5*i;
    p.rect(x-1,20,3,4,night);p.rect(x,21,1,2,gold);
  }
  return inkCanvas(p.canvas);
}

export function comb() {
  const p=new Pixels(23,27);
  p.oval(11,24,11,2,iron);
  for(const x of [4,16])box(p,x,19,4,7,clay);
  box(p,0,18,23,5,oak);p.rect(1,19,21,1,pale);
  hex(p,11,10,10,night);hex(p,11,10,9,brass);hex(p,11,10,8,oak);
  for(const [i,[x,y]] of [[8,5],[14,5],[5,10],[11,10],[17,10],[8,15],[14,15]].entries()) {
    hex(p,x,y,3,night);hex(p,x,y,2,i===3?white:gold);hex(p,x,y,1,i===3?sun:i%2?clay:oak);
    p.rect(x-1,y-2,2,1,i%2?white:sun);
  }
  p.rect(9,16,2,5,gold);p.rect(9,17,1,2,sun);
  return inkCanvas(p.canvas);
}
export function listener(warm:boolean) {
  const p=new Pixels(22,18);
  p.oval(11,15,10,2,iron);
  const base=warm?pale:'#8995a0',side=warm?brass:slate;
  for(const [x,y,w,h] of [[2,9,18,8],[4,6,14,7],[3,4,16,6]]) {
    box(p,x,y,w,h,side);p.rect(x+1,y+1,w-6,h-3,base);
  }
  if(warm) {
    p.rect(3,5,15,1,sun);p.rect(6,3,10,1,white);p.rect(7,2,7,1,pale);
    for(const x of [6,10,14]){p.rect(x,5,2,1,oak);p.rect(x,6,2,1,cream);}
    for(const x of [2,6,18]){p.rect(x,14,2,2,'#507153');p.rect(x,13,2,1,sun);}
  }else{
    p.oval(11,7,7,6,pine);p.oval(11,7,6,5,ice);p.oval(11,7,5,4,jade);p.oval(11,7,4,3,pine);
    p.oval(10,7,2,2,tide);p.rect(10,6,3,2,pine);p.rect(9,7,1,1,white);
    p.rect(8,13,6,2,iron);p.rect(9,13,4,1,sky);
  }
  return inkCanvas(p.canvas);
}
export function cloisterWall(tint:number,ends:number) {
  const p=new Pixels(16,23);
  p.rect(0,3,16,20,deep);p.rect(0,4,16,15,stone);p.rect(0,19,16,2,pale);
  for(let j=0;j<3;j++) {
    const x=(j+1)%2*5,y=j*4+8;
    p.rect(0,y,16,1,'#9d8c72');p.rect(x,y,1,4,'#9d8c72');
    p.rect(x+1,y+1,7,1,pale);
  }
  p.rect(0,1,16,6,night);p.rect(0,1,16,1,pine);p.rect(0,2,16,2,jade);
  p.rect(0,2,15,1,tide);p.rect(0,5,16,1,gold);
  for(const x of [0,8])p.rect(x,2,1,2,pine);
  if(!ends) {
    if(tint!==1){
      hex(p,8,12,4,cream);hex(p,8,12,3,deep);hex(p,8,12,2,tint===2?tide:gold);
      p.rect(7,11,2,2,tint===2?ice:white);
    }
  }else for(const side of [1,2])if(ends&side) {
    const x=side===1?0:10;
    box(p,x,2,6,21,stone,deep);p.rect(x+1,3,2,19,cream);
    box(p,x,0,6,5,jade);p.rect(x+1,1,4,1,sky);p.rect(x,17,6,1,deep);
    p.rect(x+1,8,4,7,oak);p.rect(x+2,9,2,5,sun);
  }
  return inkCanvas(p.canvas);
}
// Keep the gate narrow. The open frame exposes the full walkable threshold.
export function sunDoor(open:boolean){
  const p=new Pixels(16,23);
  if(!open) {
    box(p,0,2,16,21,oak);
    for(const x of [2,5,8,11]){p.rect(x,4,2,18,clay);p.rect(x,5,1,14,ochre);}
    hex(p,8,7,6,night);hex(p,8,7,5,brass);hex(p,8,7,4,gold);hex(p,8,7,3,sun);hex(p,8,7,2,white);
    box(p,0,14,16,4,deep);p.rect(3,15,10,1,pale);
    for(const x of [1,12]) {p.rect(x,13,3,6,ink);p.rect(x,13,2,5,gold);}
  }else{
    for(const x of [0,14]){
      p.rect(x,1,2,19,oak);p.rect(x,3,1,13,ochre);p.rect(x,15,2,1,sun);
    }
    p.rect(2,20,12,1,stone);p.rect(3,19,10,1,cream);
  }
  return inkCanvas(p.canvas);
}
export function hillStamp(p:Pixels,tower:boolean){
  p.oval(27,28,22,4,stone);
  if(tower){
    p.oval(11,22,9,3,tide);p.oval(44,22,8,3,tide);
    p.oval(14,19,6,3,ice);p.oval(43,20,6,3,ice);
    box(p,15,12,24,17,oak);p.rect(18,13,18,14,night);
    for(const x of [16,36])p.rect(x,14,2,14,ochre);
    bronze(p,27,14,5,true);hip(p,27,9,14,6);p.rect(26,1,3,4,gold);
    p.rect(19,27,16,2,brass);
  }else{
    for(const x of [14,40]){
      box(p,x-4,11,9,18,pale);spire(p,x,11,4,6);
      lance(p,x,16,2,9,pine);p.rect(x-1,18,2,6,sun);
    }
    lance(p,27,4,9,25,night);lance(p,27,6,8,22,cream);
    hex(p,27,15,5,oak);hex(p,27,15,4,gold);hex(p,27,15,3,clay);
    p.rect(25,15,5,1,sun);p.rect(27,13,1,5,sun);
    lance(p,27,21,3,8,oak);
  }
}
