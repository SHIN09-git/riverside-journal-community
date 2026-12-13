import {Pixels,random} from './pixels';
import type {LightTone} from '../world/river-lights';
import {inkCanvas} from './world-ink';

const soot='#170f21',ink='#231927',plum='#302336',far='#584b71',dusk='#4d3054',pine='#1e3542',sea='#365769',
  foam='#59909b',pale='#c2e4d1',flame='#ffda76',silk='#fff5da',clay='#914b39',oak='#633634',sand='#e9a881',
  russet='#a33740',sun='#f6b44f',cedar='#407787',twilight='#784663';
const lamps=[[oak,'#f39030',flame],['#205343','#4dabb8','#9dd6ce'],['#722438','#cf5142','#ffbc9d']] as const;

// Miniature worn by the traveller, lit from the inside. Attached to the
// walking body, never a floating quest icon.
export function beltLight(tone:LightTone) {
  const p=new Pixels(8,10),[dark,mid,lit]=lamps[tone];
  p.rect(2,0,3,2,ink);p.rect(3,0,1,2,sand);
  p.rect(1,1,5,7,ink);p.rect(0,2,7,5,ink);
  p.rect(1,2,5,5,dark);p.rect(2,2,3,5,mid);p.rect(1,3,5,3,mid);
  p.rect(2,3,3,3,lit);p.rect(3,3,1,2,silk);p.rect(2,7,3,1,oak);
  p.rect(3,8,1,2,mid);
  return inkCanvas(p.canvas);
}

function shore(p:Pixels,x:number,y:number,w:number,h:number,top:string,shade:string) {
  p.rect(x,y-h,w,h,shade);
  const peak=x+Math.floor(w*.46);
  p.poly([[x-3,y-h],[peak,y-h-w*.38],[x+w+3,y-h]],top);
  p.line(x-2,y-h,peak,y-h-w*.38,twilight);
  p.rect(x-1,y-h+1,w+2,1,soot);p.rect(x+2,y-h-6,2,6,top);
  for(let u=x+2;u<x+w-3;u+=5){
    p.rect(u,y-6,3,4,ink);p.rect(u,y-6,2,3,sun);p.rect(u,y-6,1,2,flame);
  }
  p.rect(x,y-1,w,1,ink);
}
function pineTree(p:Pixels,x:number,y:number,h:number,col:string){
  p.rect(x-1,y-h,2,h,col);
  for(let i=0;i<4;i++){
    const w=Math.floor(h*(i+3)/30),v=y-h+Math.floor(h*i*.19);
    p.poly([[x,v],[x-w,v+h*.35],[x,v+h*.3],[x+w,v+h*.35]],col);
  }
}
function lamp(p:Pixels,x:number,y:number,tone:LightTone,lit:boolean,t:number){
  const [shadow,body,light]=lamps[tone];
  const edge=lit?body:far,core=lit?light:sea;
  for(let j=0;j<10;j++) {
    const r=(t+j)%12,dx=r<6?r-3:9-r;
    p.rect(x-5+Math.round(dx*.8),y+3+j*2,8-(j%3)*2,1,j%3?edge:core);
  }
  p.oval(x,y,13,2,ink);
  p.poly([[x-12,y-6],[x-6,y-4],[x+6,y-4],[x+12,y-6],[x+8,y],[x-7,y]],shadow);
  p.poly([[x-11,y-5],[x-4,y-2],[x+9,y-4],[x+6,y-1],[x-7,y-1]],edge);
  p.rect(x-5,y-12,11,10,shadow);p.rect(x-4,y-11,9,8,edge);
  p.rect(x-3,y-11,7,7,core);p.rect(x-1,y-10,3,6,lit?silk:foam);
  p.rect(x-6,y-13,13,2,plum);p.rect(x-5,y-13,11,1,lit?sand:far);
  p.rect(x-4,y-3,9,1,shadow);p.rect(x-1,y-15,3,2,shadow);
  for(const d of [-1,1]){
    p.poly([[x+d*2,y-2],[x+d*7,y-9],[x+d*8,y-5],[x+d*6,y-2]],edge);
    p.line(x+2*d,y-3,x+7*d,y-8,core);
  }
  if(lit){
    p.rect(x-1,y-17,2,2,flame);p.rect(x,y-18-(t%5===0?1:0),1,3,silk);
    for(let j=0;j<3;j++)p.rect(x+(j-1)*8,y-12-((t+8*j)%24),1,1,j===1?flame:light);
  }
}
function couple(p:Pixels,x:number,y:number,traveller:boolean){
  // Seen from the back on the landing.
  const coat=traveller?cedar:russet,belt=traveller?oak:clay;
  for(const d of [-1,1]){
    p.rect(x+2*d-2,y-6,4,7,soot);p.rect(x+2*d-1,y-3,3,2,belt);
  }
  p.poly([[x-8,y-4],[x-5,y-16],[x+5,y-16],[x+8,y-4]],soot);
  p.poly([[x-7,y-5],[x-4,y-15],[x+4,y-15],[x+7,y-5]],coat);
  p.rect(x-4,y-15,8,5,traveller?'#246545':oak);
  p.rect(x-5,y-14,10,2,traveller?flame:pale);
  p.oval(x,y-19,7,6,soot);p.oval(x,y-20,6,5,oak);p.oval(x-1,y-21,5,3,traveller?clay:twilight);
  if(traveller){
    p.line(x-6,y-20,x-3,y-24,sand);p.rect(x-5,y-17,2,3,oak);
    p.rect(x-4,y-12,8,7,ink);p.rect(x-3,y-11,6,5,clay);p.rect(x-3,y-11,6,2,sand);p.rect(x,y-10,1,2,flame);
  }else{
    p.poly([[x-8,y-21],[x-2,y-28],[x+5,y-25],[x+7,y-17],[x-2,y-20]],ink);
    p.poly([[x-7,y-21],[x-2,y-27],[x+4,y-24],[x+6,y-19],[x-2,y-21]],pale);
    p.oval(x+5,y-18,4,4,ink);p.oval(x+5,y-19,3,3,clay);p.rect(x+5,y-21,2,1,sand);
    p.line(x-5,y-13,x+4,y-7,sand);
  }
}
const bob=(i:number)=>Math.round(Math.sin(i*Math.PI/12));
export function lightNight(seed:number,lit:readonly number[],frame=0,kept?:number,drift=0) {
  const p=new Pixels(288,108),rnd=random(seed),t=frame%24;
  for(const [i,y] of [0,9,18,24,30,34,39,44].entries())p.rect(0,y,288,56-y,[ink,plum,dusk,far,twilight,'#b97a88',sand,flame][i]);
  for(let i=0;i<95;i++){
    const x=Math.floor(rnd()*288),y=Math.floor(rnd()*31);
    if(i%8===0&&y>12)p.rect(x,y,19*rnd(),1,y>24?'#b97a88':far);
    else p.rect(x,y,1,1,(t+i)%12===0?flame:i%3===0?silk:'#977d9e');
  }
  p.oval(159,29,14,14,twilight);p.oval(159,29,12,12,flame);p.oval(159,29,11,11,'#ffedbf');
  p.rect(139,32,15,1,'#e4c79b');p.rect(164,34,28,1,'#ffedbf');p.rect(170,24,12,1,'#b97a88');
  for(let n=0;n<2;n++)for(let x=-40;x<340;x+=16+Math.floor(rnd()*25)){
    const y=Math.round(31+rnd()*15+6*n-9*Math.min(1,Math.abs(x-155)/90));
    p.poly([[x-39,58],[x,y],[x+11,y+5],[x+18,y+4],[x+43,58]],n?dusk:far);
  }
  for(let i=0;i<79;i++){
    const x=rnd()*288;
    if(x<116||x>180)pineTree(p,Math.round(x),54,6+Math.floor(18*rnd()),pine);
  }
  // Distant sawmill, belfry and the low arch that joins the two banks.
  for(const [x,w,h] of [[8,25,17],[33,15,12],[48,18,8],[87,20,10],[185,15,8],[206,17,10],[228,21,13],[254,23,13]]){
    shore(p,x,55,w,h,ink,plum);
  }
  p.rect(68,22,12,32,plum);p.rect(70,23,7,27,oak);p.rect(71,24,5,8,sun);p.rect(73,24,1,8,clay);
  p.poly([[64,24],[74,6],[83,24]],ink);p.line(65,23,74,6,far);p.rect(73,6,2,4,flame);p.rect(74,4,6,3,russet);
  for(let i=0;i<6;i++){
    p.rect(73,34+i*3,1,1,sand);p.rect(78,33+i*3,1,1,ink);
  }
  for(let i=-52;i<=52;i++){
    const height=Math.round(13*(1-i*i/2704)),x=i+146;
    p.rect(x,54-height,1,4,ink);p.rect(x,54-height,1,1,clay);p.rect(x,49-height,1,1,ink);
    if(i%8===0)p.rect(x,48-height,1,8,ink);
    if(i%16===0){p.rect(x-1,46-height,3,3,clay);p.rect(x,46-height,1,2,flame);}
    if(Math.abs(i)>46)p.rect(x,54-height,1,8,ink);
  }
  p.rect(0,55,288,53,pine);
  for(let i=0;i<405;i++){
    const x=Math.floor(rnd()*288),y=55+Math.floor(rnd()*53),bias=rnd();
    const near=Math.abs(x-157)<(15+(y-55)*.27)*bias,lit=i%9===0&&y<68;
    p.rect(x+bob(t+i)*(i%3),y,1+Math.floor(rnd()*(near?11:8)),1,
      near?(i%4?sand:flame):lit?clay:i%4===0?foam:i%3===0?dusk:sea);
  }
  for(const side of [0,1]){
    p.poly(side?[[172,54],[288,53],[288,71],[215,62]]:[[0,51],[125,54],[69,62],[0,69]],plum);
    for(let i=0;i<8;i++)pineTree(p,side?285-i*9:6+i*7,65-i%4,Math.round(18+rnd()*22),ink);
    for(let i=0;i<12;i++)p.rect(side?191+i*9:6+i*8,56+i%4,2,1,i%3?sun:flame);
  }
  for(let i=0;i<9;i++) {
    const x=35+i*23+bob(t+i*7),y=65+Math.floor(rnd()*10)+bob(t+i*9);
    p.oval(x,y,3,1,clay);p.rect(x-1,y-3,3,3,flame);p.rect(x,y-4,1,3,silk);p.rect(x-1,y+3,3,1,sand);
  }
  // Old jetty and a brass mooring ring.
  p.poly([[195,108],[209,85],[287,85],[287,108]],soot);
  for(let i=0;i<5;i++){
    p.rect(208-i*2,86+i*5,93,4,i%2?oak:'#503332');
    p.rect(208-i*2,86+i*5,86,1,clay);
    p.rect(213+(i%3)*12,87+i*5,17,1,ink);
  }
  for(const [x,y] of [[199,103],[264,92],[282,102]]){
    p.rect(x-3,y-14,7,15,soot);p.rect(x-2,y-13,5,13,oak);p.rect(x-2,y-13,1,11,clay);
    p.oval(x,y-14,3,2,ink);p.oval(x,y-14,2,1,sand);
    p.rect(x-3,y-10,7,3,clay);p.rect(x-3,y-10,7,1,sand);
  }
  couple(p,226,91,true);couple(p,243,92,false);
  for(const k of [0,1,2] as const){
    const x=[42,97,158][k]+bob(t+9*k)*2;
    if(kept!==k && drift>0) {
      const boat=new Pixels(28,44),u=drift/18,w=Math.round(28-15*u);
      lamp(boat,14,21,k,true,t);
      const cx=Math.round(x+(110-x)*.35*u),cy=Math.round(93-u*(24-k*2)+bob(t+6*k));
      p.ctx.drawImage(boat.canvas,cx-Math.floor(w/2),cy-Math.round(w*.75),w,Math.round(w*44/28));
      continue;
    }
    lamp(p,x,93-(kept===k?5:0)+bob(t+6*k),k,lit.includes(k),t);
    if(kept===k){
      for(const d of [-1,1]){
        p.line(x+15*d,77,x+18*d,81,flame);p.line(x+15*d,85,x+18*d,81,flame);
      }
    }
  }
  for(let i=0;i<26;i++){
    const x=Math.floor(rnd()*42),y=108-Math.floor(rnd()*24);
    p.line(x,108,x-4,y,ink);p.line(x+1,108,x-3,y+3,sea);
    if(i%5===0)p.rect(x-4,y-4,2,5,clay);
  }
  for(const x of [0,280]){
    for(let j=0;j<7;j++)p.oval(x+Math.floor(18*rnd()),6,9+Math.floor(19*rnd()),7+Math.floor(10*rnd()),soot);
    for(let j=0;j<22;j++)p.oval(x-12+Math.floor(52*rnd()),Math.floor(9*rnd()),4,6,ink);
  }
  return inkCanvas(p.canvas);
}
