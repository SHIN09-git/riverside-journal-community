import {trailGuestArt} from './trail-guest';
import {stampArt,tree,chartSymbol} from './atlas-art';
import {datePalm} from './oasis-art';
import {Pixels,random} from './pixels';
import type {SongLetter,AlbumTrack} from './box-letters';
import {lightNight} from './river-light-art';
import {proscenium} from './theatre-art';
import {diamondKite,letter,tender} from './trade-art';

const palettes={
  rose:['#27233f','#46365e','#854765','#c16c64','#f6ab65','#ffdc88','#684765','#503e59','#372d47','#df8663'],
  apricot:['#351832','#592648','#883252','#bb4851','#eb844e','#ffeaa0','#97505b','#733955','#542440','#ffb762'],
  ink:['#131a38','#23275b','#4e4681','#78649d','#b685ab','#ffc6a2','#735886','#4b3f69','#282447','#ac77a3'],
  dusk:['#241d46','#2c3362','#375082','#627c9a','#a4afb0','#ffe2a4','#506684','#34476e','#222d4e','#7798b3']
};
const times:Record<AlbumTrack,keyof typeof palettes>={
  oasis:'rose',reel:'rose',lights:'ink',clock:'dusk',hearth:'rose',village:'apricot',gate:'rose',chase:'rose',moon:'ink',quarry:'ink',ruins:'dusk',
  quay:'ink',mill:'apricot',wood:'apricot',road:'rose',post:'rose',pilot:'dusk',kite:'apricot',glass:'apricot',chapel:'rose',belfry:'dusk',
  bakery:'rose',reef:'dusk',rink:'apricot'
};

export function eveningCard({region,theme}:SongLetter){
  const p=new Pixels(156,84),rand=random(region.seed||71);
  if(theme==='lights'){
    p.ctx.drawImage(lightNight(region.seed,[0,1,2],2),-30,-14);
    return p.canvas;
  }
  const color=times[theme],c=palettes[color],gold='#ffedb1',umber='#291f31';
  const x=(n:number)=>Math.floor(rand()*n);
  for(const [i,y] of [0,9,17,25,31,37].entries())p.rect(0,y,156,55-y,c[i]);
  for(let i=0;i<92;i++){
    const a=x(156),b=x(31);
    if(i%4===0 && b>8)p.rect(a,b,x(13)+1,1,c[b<17?1:b<26?3:4]);
    else p.rect(a,b,1,1,i%3?c[4]:gold);
  }
  const mx=107+x(17),my=14+x(6);
  p.oval(mx,my,9,9,c[4]);p.oval(mx,my,8,8,gold);
  if(color==='ink'||color==='dusk')p.oval(mx-3,my-2,7,7,c[2]);
  for(const [a,b] of [[42,15],[18,23],[82,9],[131,31]]){
    p.rect(a-2,b,5,1,gold);p.rect(a,b-2,1,5,gold);
  }
  for(let i=0;i<11;i++)p.rect(x(145),23+x(15),x(18)+4,1,c[4]);
  for(let i=0;i<2;i++) {
    for(let a=-14;a<175;a+=8+x(10)){
      const h=17+x(14)+i*6;
      p.poly([[a-22,51],[a,h],[a+25,51]],c[6+i]);
      p.line(a,h+1,a+6,h+7,c[5-i]);
    }
  }
  for(let a=-1;a<159;a+=1+x(4)){
    const b=x(12)+29;
    p.poly([[a-4,50],[a,b],[a+4,50]],c[8]);
  }
  p.rect(0,49,156,36,c[7]);
  p.rect(0,49,156,2,c[9]);
  for(let i=0;i<112;i++){
    p.rect(x(156),51+x(32),1+x(8),1,c[[6,8,9][i%3]]);
    if(i%6===0)p.rect(mx-6+x(9),53+x(24),x(6)+1,1,i%12?c[4]:gold);
  }
  p.oval(76,56,43,10,c[8]);p.oval(76,54,39,8,'#294844');
  p.oval(73,55,33,6,'#648056');p.oval(75,54,27,4,'#b28d5e');
  for(const [a,b] of [[49,51],[42,55],[104,54],[97,51]])tree(p,a,b,12+x(7));
  if(theme==='oasis'){
    p.oval(76,53,40,8,'#d3af80');p.oval(73,55,22,4,'#309ab3');
    datePalm(p,47,54,25,-4,33);datePalm(p,105,55,28,4,93);
  }
  if(theme==='clock') {
    p.oval(74,54,36,6,'#bad9de');p.oval(74,53,29,4,'#edede1');
  }
  if(theme==='reel'){
    const curtain=proscenium(9*16);
    p.ctx.drawImage(curtain,2,7);
    for(let i=0;i<3;i++){
      const tx=68+i*11,ty=41-(i%2)*6;
      p.oval(tx,ty,2,1,gold);p.rect(tx+2,ty-5,1,6,gold);p.rect(tx+2,ty-6,3,1,gold);
    }
  }else{
    const stamp=stampArt(theme==='post'||theme==='pilot'||theme==='kite'||theme==='glass'||theme==='belfry'||theme==='chapel'||
      theme==='bakery'||theme==='reef'||theme==='rink'?theme:chartSymbol(region));
    p.ctx.drawImage(stamp,49,24);
  }
  if(theme==='post'){
    p.line(42,29,66,32,umber);p.line(66,32,93,27,umber);
    for(let n=0;n<7;n++){
      const left=42+n*8,v=30-Math.abs(n-3);
      letter(p,left,v,8,6);p.rect(left+3,v-1,2,3,'#f6b44f');
    }
  }else if(theme==='kite'){
    p.line(69,46,42,14,gold);diamondKite(p,42,14,8,'#cf5142','#407787');
    p.line(42,24,37,29,c[5]);p.rect(36,28,5,2,'#cf5142');
  }else if(theme==='belfry'){
    for(const [a,b] of [[34,50],[98,41],[40,22],[79,57]]) {
      p.oval(a,b,13,2,c[4]);p.oval(a-3,b-2,5,3,c[4]);p.rect(a-8,b-3,8,1,c[5]);
    }
    for(const [a,b] of [[58,24],[96,18],[44,36]]) {
      p.rect(a,b-2,1,5,gold);p.rect(a-2,b,5,1,gold);
    }
  }else if(theme==='chapel'){
    for(const a of [38,47,104,113]) {
      const b=a===47||a===104?31:38;
      p.rect(a-2,b,5,21,c[1]);p.oval(a,b,2,4,c[1]);p.rect(a-1,b,3,15,gold);
      p.rect(a-1,b+4,3,6,c[5]);p.rect(a-3,b+15,7,2,c[2]);
    }
  }else if(theme==='glass'){
    for(let j=0;j<28;j++){
      const a=37+x(84),b=13+x(51);
      if(a>53&&a<98&&b>30&&b<52)continue;
      p.line(a,b,a-1,b+3,c[4]);p.rect(a-1,b+3,1,1,gold);
    }
    for(const a of [49,59,92,103]){
      const b=53+x(6);
      p.rect(a,b-5,1,5,c[4]);p.rect(a-1,b-6,4,3,'#df8663');p.rect(a,b-6,2,2,gold);
    }
  }else if(theme==='pilot'){
    for(let j=0;j<5;j++)p.rect(19+j*6,29+j%2*2,31,1,c[4]);
    p.ctx.drawImage(tender(),84,46);
    for(let n=0;n<10;n++)p.rect(67+n%3,55+n*2,x(5)+1,1,n%2?c[4]:gold);
  }
  for(const a of [34,45,76,119]) {
    const b=67+x(10);
    p.oval(a,b+1,5,1,c[6]);p.rect(a-1,b-3,3,4,'#be6944');p.rect(a-1,b-4,3,3,gold);p.rect(a-2,b,5,1,umber);
  }
  for(const a of [0,155]){
    const dir=a===0?1:-1;
    for(let n=0;n<4;n++)tree(p,a+dir*(5+n*5),74+n*2,18+x(14));
    p.oval(a,84,41,13,umber);p.oval(a,84,30,15,c[8]);
    for(let j=0;j<22;j++){
      const q=a+x(31)*dir,b=80+x(6);
      p.line(q,b,q+dir*x(5),b-7-x(6),j%2?umber:'#365256');
      if(j%4===0)p.rect(q,b-9,2,2,gold);
    }
  }
  if(theme==='clock') {
    for(let n=0;n<59;n++)p.rect(x(156),x(68),n%7?1:2,1,n%3?'#e7f5fc':gold);
    p.rect(27,65,36,2,'#684334');p.rect(27,64,36,1,'#f1eedd');
    p.ctx.drawImage(trailGuestArt('woodbird',0),35,49);
  }
  return p.canvas;
}
