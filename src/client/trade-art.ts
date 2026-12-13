import {Pixels,type XY} from './pixels';
import {inkCanvas} from './world-ink';
import type {TradeFront} from '../contracts/landscape';
import {glasshouse,paneClue,pipeValve,planter} from './nursery-art';
import {belfry,chapel,comb,listener} from './hill-art';
import {bakery,brickOven,ingredientBasket,recipeStand} from './bakery-art';
import {bridgeDrum,saltHouse,shellDoor,sunkBell,tideStone} from './reef-art';
import {iceMark,ribbonFlag,snowTent,wardrobe} from './rink-art';

const ink='#231927',night='#142533',timber='#503332',oak='#914b39',tan='#c78054',gold='#ffda76',butter='#fff5da';
const plaster='#f0d8a4',rust='#722438',red='#cf5142',coral='#e67547',sky='#9dd6ce',glaze='#407787',deep='#284758';
const light='#f6b44f',copper='#e89963',blue='#23698b',canvas='#ffedbf',slate='#414758',rock='#8995a0';

function box(p:Pixels,x:number,y:number,w:number,h:number,fill:string,edge=ink) {
  p.rect(x,y,w,h,edge);p.rect(x+1,y+1,w-2,h-2,fill);
}
function peg(p:Pixels,x:number,y:number,h:number) {
  p.rect(x,y,4,h,ink);p.rect(x+1,y+1,2,h-2,oak);p.rect(x+1,y+1,1,h-2,tan);
  p.rect(x,y+3,4,2,timber);p.rect(x+1,y+3,3,1,plaster);
}
export function letter(p:Pixels,x:number,y:number,w=9,h=6) {
  box(p,x,y,w,h,plaster,timber);
  p.rect(x+1,y+1,w-2,h-3,butter);
  const m=x+Math.floor(w/2),v=y+Math.floor(h/2);
  p.line(x+1,y+1,m,v,tan);p.line(m,v,x+w-2,y+1,tan);
  p.rect(m-1,v,2,2,rust);p.rect(m-1,v,1,1,red);
}
export function diamondKite(p:Pixels,x:number,y:number,r:number,face:string,wing:string) {
  const outline:XY[]=[[x,y-r],[x+r,y-1],[x,y+r+2],[x-r,y-1]];
  p.poly(outline,face);p.poly([[x-r,y-1],[x+r,y-1],[x,y+r+2]],wing);
  p.poly([[x,y-r],[x+r,y-1],[x,y-1]],butter);
  p.poly([[x,y-1],[x-r,y-1],[x,y+r+2]],butter);
  for(let i=0;i<4;i++)p.line(...outline[i],...outline[(i+1)%4],ink);
  p.line(x,y-r+1,x,y+r,tan);p.line(x-r+1,y-1,x+r-1,y-1,timber);
  p.rect(x-1,y-2,3,3,red);p.rect(x,y-1,1,1,gold);
}
export function signalLamp(p:Pixels,x:number,y:number,lit:boolean,cool=false) {
  p.rect(x-2,y-6,5,13,night);p.rect(x-3,y-5,7,10,ink);
  p.rect(x-2,y-4,5,8,lit?cool?glaze:coral:slate);
  p.rect(x-1,y-3,3,6,lit?cool?sky:gold:rock);
  p.rect(x,y-2,1,4,lit?butter:deep);
  p.rect(x-3,y-5,7,1,tan);p.rect(x-3,y+4,7,1,timber);
  if(lit)p.rect(x-1,y-2,1,2,butter);
}
function sail(p:Pixels,x:number,y:number,left:boolean) {
  const d=left?-1:1;
  p.poly([[x,y],[x+d*4,y+6],[x+d*9,y+13],[x+d,y+15]],ink);
  p.poly([[x+d,y+4],[x+d*7,y+12],[x+d,y+14]],canvas);
  p.line(x+d,y+10,x+d*5,y+10,coral);
}
function spool(p:Pixels,x:number,y:number) {
  box(p,x,y,7,9,tan);p.rect(x-1,y+2,9,5,deep);
  p.rect(x,y+2,7,4,blue);p.rect(x+1,y+2,2,4,sky);p.rect(x,y+4,7,1,'#309ab3');
  p.rect(x+1,y+1,5,1,gold);
}
function table(p:Pixels){
  const m=p.canvas.width/2,h=p.canvas.height;
  p.oval(m,h-2,15,2,night);peg(p,m-11,h-11,10);peg(p,m+8,h-11,10);
  box(p,m-14,h-13,29,8,oak);p.rect(m-13,h-12,27,4,tan);
  p.rect(m-13,h-9,22,1,copper);p.rect(m-11,h-6,24,1,timber);
  p.rect(m-12,h-7,2,1,gold);p.rect(m+10,h-7,2,1,gold);
}
export const tradeClues=['hornWest','hornEast','kiteBench','kiteRail','mailbox','clips','worktable','casement','valve','bluepot','planter',
  'comb','echoStone','sunStone','apples','scallions','oven','recipe','shellDoor','bridgeDrum','diveBell','tideStone',
  'costumes','blueFlag','redFlag','iceStar','startLine'] as const;
export type TradeClue=typeof tradeClues[number];
export function tradeClue(kind:TradeClue){
  switch(kind){
    case 'apples':case 'scallions':return ingredientBasket(kind==='scallions');
    case 'recipe':return recipeStand();
    case 'oven':return brickOven();
    case 'shellDoor':return shellDoor();
    case 'bridgeDrum':return bridgeDrum();
    case 'diveBell':return sunkBell();
    case 'tideStone':return tideStone();
    case 'costumes':return wardrobe();
    case 'iceStar':case 'startLine':return iceMark(kind==='startLine');
    case 'blueFlag':case 'redFlag':return ribbonFlag(kind==='redFlag');
    case 'echoStone':case 'sunStone':return listener(kind==='sunStone');
    case 'comb':return comb();
    case 'casement':return paneClue();
    case 'bluepot':case 'planter':return planter(kind==='bluepot');
    case 'valve':return pipeValve();
    case 'hornWest':case 'hornEast': {
      const east=kind==='hornEast',p=new Pixels(34,30);
      const metal=east?'#8995a0':tan,shine=east?'#c2e4d1':gold,dark=east?'#365769':oak;
      p.oval(16,27,14,2,night);box(p,4,23,24,5,timber);
      box(p,8,21,16,5,metal);peg(p,14,12,12);p.rect(13,18,6,2,shine);
      p.poly([[3,1],[13,8],[24,13],[31,13],[30,19],[20,19],[14,17],[4,18]],ink);
      p.poly([[5,4],[13,9],[25,14],[29,14],[29,18],[21,18],[13,15],[6,16]],dark);
      p.poly([[6,6],[16,11],[25,15],[13,14],[7,14]],metal);
      p.line(6,5,17,11,shine);p.line(15,11,22,14,shine);
      p.oval(5,10,5,9,ink);p.oval(5,10,4,8,metal);p.oval(4,10,3,7,shine);
      p.oval(4,10,2,6,night);p.rect(3,7,1,8,dark);p.rect(6,4,2,1,butter);
      p.rect(13,9,2,8,ink);p.rect(14,10,1,6,shine);box(p,27,12,5,8,dark);p.rect(28,13,3,2,shine);
      p.oval(16,16,3,3,ink);p.oval(16,16,2,2,metal);p.rect(15,15,2,2,shine);
      p.line(23,18,23,22,ink);p.rect(22,21,3,3,red);p.rect(23,21,1,1,shine);
      if(!east)return inkCanvas(p.canvas);
      const q=new Pixels(34,30);q.ctx.translate(34,0);q.ctx.scale(-1,1);q.ctx.drawImage(p.canvas,0,0);
      return inkCanvas(q.canvas);
    }
    case 'clips': {
      const p=new Pixels(50,34);
      p.oval(25,31,22,2,deep);
      // Copper ridge and the seven hanging picture cards.
      for(let i=0;i<6;i++){
        const y=14+3*i;
        p.rect(8-i,y,34+i*2,4,ink);p.rect(9-i,y,32+i*2,3,i%2?red:'#a33740');
        for(let j=10-i%2*3;j<41+i;j+=7){p.rect(j,y,4,1,coral);p.rect(j+4,y,1,2,rust);}
      }
      for(const x of [3,43])peg(p,x,4,25);
      p.line(4,7,24,11,ink);p.line(24,11,45,7,ink);
      for(let i=0;i<7;i++){
        const x=5+i*6,y=7+Math.round(4*Math.sin(i*Math.PI/6));
        box(p,x,y+1,6,9,i%2?plaster:canvas,timber);p.rect(x+1,y+4,3,2,i%3?blue:red);
        p.rect(x+2,y-1,2,5,oak);p.rect(x+2,y,2,2,light);p.rect(x+2,y,1,1,butter);
      }
      for(const x of [3,42]){p.rect(x,1,5,4,ink);p.rect(x+1,2,3,2,gold);}
      return inkCanvas(p.canvas);
    }
    case 'mailbox':{
      const p=new Pixels(24,30);
      p.oval(12,28,10,2,night);peg(p,10,12,16);box(p,6,25,12,4,oak);
      box(p,4,5,16,17,rust);p.oval(11,6,7,5,ink);p.oval(11,6,6,4,red);
      p.rect(5,6,13,13,red);p.rect(6,4,2,13,coral);p.rect(6,8,11,3,ink);p.rect(6,7,11,1,gold);
      letter(p,7,13);p.rect(19,2,2,12,ink);p.rect(19,2,4,4,light);
      return inkCanvas(p.canvas);
    }
    case 'kiteRail':{
      const p=new Pixels(38,37);
      p.oval(19,35,17,2,night);box(p,2,23,34,9,oak);p.rect(3,24,32,1,copper);
      for(const x of [4,30])peg(p,x,18,17);
      p.line(7,22,22,6,butter);diamondKite(p,22,9,8,red,blue);
      p.line(22,19,26,22,rust);p.rect(25,21,4,2,coral);
      spool(p,13,22);p.line(18,26,25,27,sky);p.rect(17,26,4,1,sky);
      return inkCanvas(p.canvas);
    }
    case 'worktable':case 'kiteBench': {
      const p=new Pixels(36,30);
      table(p);p.rect(8,15,18,5,plaster);p.rect(10,16,16,3,butter);
      if(kind==='kiteBench'){
        spool(p,24,12);p.rect(13,3,1,14,timber);sail(p,13,2,true);sail(p,13,1,false);
        p.poly([[4,15],[24,15],[20,19],[8,19]],rust);p.rect(5,15,18,1,light);
        p.rect(12,17,4,1,sky);p.rect(10,16,1,2,sky);
      } else {
        peg(p,5,5,13);peg(p,27,5,13);box(p,3,3,30,6,oak);p.rect(4,4,28,1,tan);
        for(const x of [7,14,22]){
          p.rect(x+1,6,2,8,tan);p.rect(x,8,4,4,slate);p.rect(x+1,8,2,3,rock);
        }
        p.line(10,17,20,16,rust);p.rect(24,13,5,6,deep);p.rect(25,14,2,2,sky);
      }
      return inkCanvas(p.canvas);
    }
  }
}

// One-pixel staggered shingles. The pitched roof, timber and brass are
// shared across the three trades, with different silhouettes for each.
function shingles(p:Pixels,cx:number,y:number,w:number,rows:number,paint:readonly string[]){
  const [shadow,shade,face,rim]=paint,half=Math.floor(w/2);
  for(let j=0;j<rows;j++){
    const l=cx-half+(rows-j-1)*2,r=cx+half-(rows-j-1)*2,v=y+3*j;
    p.rect(l,v,r-l+1,4,ink);p.rect(l+1,v,r-l-1,3,shade);
    for(let i=l+1;i<r-3;i+=5){
      const k=(i+j*2)%13;
      p.rect(i,v,4,2,k>5?face:shade);p.rect(i,v+2,3,1,shadow);
      if(k>3)p.rect(i,v,3,1,rim);
      p.rect(i+4,v,1,2,shadow);
    }
    for(const [x,s] of [[l,1],[r,-1]]) {
      p.rect(x,v,1,3,ink);p.rect(x+s,v,1,3,tan);p.rect(x+2*s,v,1,3,timber);p.rect(x+s,v,1,1,gold);
    }
  }
  const l=cx-half;
  box(p,l,y+rows*3-1,w+1,5,timber);p.rect(l+1,y+rows*3,w-1,1,tan);
  box(p,l+rows*2-4,y-3,w-rows*4+9,4,shadow);
  p.rect(l+rows*2-3,y-2,w-rows*4+7,1,rim);
}
function casement(p:Pixels,x:number,y:number){
  box(p,x,y,10,13,oak);p.rect(x+1,y+1,8,10,coral);p.rect(x+2,y+2,6,8,gold);
  p.rect(x+2,y+2,3,3,butter);p.rect(x+2,y+7,1,3,butter);p.rect(x+5,y+1,1,10,timber);
  p.rect(x+1,y+5,8,1,oak);p.rect(x-1,y+12,12,2,timber);p.rect(x,y+12,9,1,tan);
}
function parcel(p:Pixels,x:number,y:number,w:number,h:number){
  box(p,x,y,w,h,oak);p.rect(x+1,y+1,w-3,h-3,tan);p.rect(x+1,y+1,w-2,2,copper);
  p.rect(x+1,y+3,w-2,1,plaster);p.rect(x+Math.floor(w/2)-1,y+1,1,h-2,canvas);
  p.rect(x+2,y+4,2,2,rust);
}
function workshop(post:boolean) {
  const p=new Pixels(70,64);
  p.oval(35,60,34,3,'#33434d');
  // A short chimney or the tiny letter vane, centered above the gable.
  if(post){
    p.rect(34,6,2,12,timber);p.line(25,6,47,6,ink);
    p.poly([[25,2],[29,6],[25,10]],red);p.poly([[43,3],[49,6],[43,9]],light);
    letter(p,29,1,12,9);
  }else{
    box(p,47,8,9,17,oak);box(p,46,7,11,4,red);p.rect(47,8,7,1,coral);
    p.rect(49,12,3,7,tan);p.rect(49,16,5,1,timber);
  }
  box(p,7,28,56,33,oak);
  p.rect(9,33,51,20,plaster);p.rect(10,33,50,4,tan);
  for(const x of [8,22,45,58])peg(p,x,31,28);
  for(const y of [53,57]){
    box(p,6,y,58,5,oak);p.rect(7,y+1,55,1,tan);
    for(const x of [9,14,36,54,59])p.rect(x,y+2,1,1,timber);
  }
  shingles(p,35,14,66,6,post?[rust,'#a33740',red,coral]:[night,'#333548','#584b71','#977d9e']);
  casement(p,12,37);casement(p,48,37);
  if(post){
    box(p,23,34,24,19,timber);
    for(let i=0;i<6;i++){
      const x=24+i%3*7,y=36+Math.floor(i/3)*7;
      p.rect(x,y,7,6,ink);p.rect(x,y+6,7,1,tan);
      if(i!==2){
        p.rect(x+1,y+2,5,4,plaster);p.rect(x+1,y+2,5,1,butter);p.rect(x+3,y+3,2,2,i%2?blue:red);
      }
      p.rect(x+6,y,1,6,oak);
    }
    // Winged postmark, also readable on the miniature scale.
    for(let i=0;i<3;i++){
      p.rect(17+i*3,19+i*3,36-i*6,3,deep);
      p.rect(18+i*3,19+i*3,34-i*6,2,plaster);
      p.rect(18+i*3,19+i*3,34-i*6,1,butter);
    }
    box(p,25,17,20,13,blue);letter(p,27,18,16,11);
    box(p,19,50,33,6,timber);p.rect(20,51,31,2,copper);
    letter(p,32,47,12,6);p.rect(27,47,3,5,deep);p.line(28,47,25,41,butter);
    p.rect(23,41,3,3,canvas);
    parcel(p,46,54,14,8);parcel(p,50,47,9,8);
    p.oval(9,42,6,6,ink);p.oval(9,42,5,5,red);box(p,3,41,13,19,rust);
    p.rect(4,42,9,16,red);p.rect(5,39,2,18,coral);p.rect(4,43,11,1,gold);
    p.rect(5,44,9,2,night);letter(p,5,48);box(p,2,58,15,4,rock);
  } else {
    box(p,24,32,22,29,deep);
    p.rect(26,34,18,24,night);p.rect(32,41,6,18,oak);
    casement(p,30,39);
    for(let i=0;i<3;i++){
      p.rect(24-i*2,55+i*3,22+i*4,3,timber);p.rect(24-i*2,55+i*3,22+i*4,1,tan);
    }
    for(let i=0;i<5;i++){
      const x=20+i*6;
      box(p,x,31,6,9,i%2?rust:red,timber);p.rect(x+2,35,2,2,plaster);
    }
    p.line(25,29,17,38,light);p.rect(16,37,7,2,coral);
    diamondKite(p,35,19,10,red,blue);
    p.line(6,48,14,32,ink);diamondKite(p,9,37,7,'#77b8b3',red);
    for(const [x,y] of [[6,53],[14,53],[10,45]])spool(p,x,y);
    box(p,50,52,16,9,tan);
    for(let i=0;i<4;i++){
      const x=51+i*4;
      p.line(x,53,x+(i-1)*2,37+i%3*2,timber);
      p.rect(x,46+i%3*2,3,8,[red,plaster,blue,gold][i]);
    }
  }
  return inkCanvas(p.canvas);
}
function lighthouse(){
  const p=new Pixels(68,86);
  p.oval(34,82,33,3,'#33434d');
  p.rect(22,1,2,13,ink);p.rect(22,1,2,2,gold);
  p.poly([[24,3],[37,4],[34,6],[38,8],[24,7]],rust);p.rect(24,3,7,2,red);
  for(let j=0;j<51;j++){
    const y=30+j,off=Math.floor(j/9),x=11-off,w=24+off*2,band=j<10||j>=25&&j<35;
    p.rect(x,y,w,1,ink);p.rect(x+1,y,w-2,1,band?rust:'#687685');
    p.rect(x+2,y,w-7,1,band?red:'#cccfbf');p.rect(x+4,y,6,1,band?coral:butter);
    if(j%5===3)p.rect(x+(j*3%(w-5))+1,y,3,1,band?'#a33740':'#aeb7b6');
  }
  box(p,5,29,36,6,slate);p.rect(6,30,34,2,rock);
  for(let i=0;i<7;i++)p.rect(6+i*5,25,1,6,ink);
  p.rect(5,24,36,2,deep);p.rect(5,24,36,1,rock);
  box(p,12,13,22,17,deep);p.rect(14,15,18,12,coral);p.rect(15,16,16,11,gold);
  p.oval(23,21,6,5,canvas);p.rect(20,17,6,9,'#ffffff');
  for(const x of [16,29])p.rect(x,15,1,13,oak);
  p.poly([[9,15],[18,8],[28,8],[37,15]],ink);
  p.poly([[12,14],[19,9],[27,9],[34,14]],rust);
  p.poly([[14,14],[20,9],[25,9],[27,14]],red);
  p.line(16,13,20,9,coral);p.rect(9,14,28,2,ink);p.rect(10,14,18,1,red);
  box(p,16,40,8,12,slate);p.rect(17,41,6,10,deep);p.rect(18,42,4,7,light);p.rect(19,42,3,5,butter);
  p.rect(16,45,8,1,timber);p.rect(14,50,12,2,slate);
  box(p,3,77,39,6,slate);p.rect(5,78,36,1,rock);
  box(p,13,64,14,18,timber);p.oval(20,65,7,6,ink);p.oval(20,65,6,5,oak);
  p.rect(15,65,10,15,oak);p.rect(17,64,6,5,deep);p.rect(18,65,4,3,gold);
  p.rect(22,73,2,2,gold);p.rect(11,80,18,3,rock);p.rect(11,80,18,1,'#cccfbf');
  box(p,30,59,32,24,tan);p.rect(31,65,30,12,plaster);
  for(const x of [30,44,58])peg(p,x,59,22);
  casement(p,34,64);casement(p,48,64);
  shingles(p,46,48,40,4,[deep,glaze,'#59909b','#77b8b3']);
  ring(p,42,77);peg(p,61,70,13);p.line(47,80,63,73,canvas);
  return inkCanvas(p.canvas);
}
function ring(p:Pixels,x:number,y:number) {
  p.oval(x,y,7,7,ink);p.oval(x,y,6,6,red);
  p.rect(x-2,y-6,5,13,plaster);p.rect(x-6,y-2,13,5,plaster);
  p.rect(x-2,y-6,5,1,butter);p.oval(x,y,3,3,ink);p.oval(x,y,2,2,timber);
}
function quayside(post:boolean) {
  const p=new Pixels(56,49);
  p.oval(28,46,27,2,'#33434d');
  for(const x of [5,44])peg(p,x,8,39);
  if(post){
    box(p,4,7,47,4,tan);p.rect(7,10,41,1,timber);
    for(let i=0;i<9;i++){
      const h=12+Math.round(Math.sin(i/8*Math.PI)*10),v=10+i*4;
      for(let j=0;j<h;j++){
        const dx=Math.abs(j%8-4);
        if(i!==8)p.rect(v+dx,11+j,1,1,glaze);
        if(i!==0)p.rect(v-dx,11+j,1,1,deep);
      }
      p.rect(v,9,3,4,oak);p.rect(v,9,2,3,light);
    }
    for(const [x,y] of [[12,19],[23,25],[33,16]]){
      p.line(x,y-5,x,y,timber);p.oval(x,y,2,4,blue);p.rect(x,y-2,2,4,sky);p.rect(x,y-2,1,1,ink);
      p.poly([[x-3,y+6],[x,y+2],[x+3,y+6]],glaze);
    }
    parcel(p,2,36,16,11);parcel(p,6,30,8,7);
    for(let i=0;i<3;i++)parcel(p,21+i*10,35+i%2*3,11,11-i%2*3);
    letter(p,22,31);signalLamp(p,46,8,true);
  }else{
    p.rect(7,18,41,23,deep);
    for(let i=0;i<6;i++)p.rect(10+i*6,19,2,22,night);
    shingles(p,26,7,50,4,[night,deep,'#365769',glaze]);
    p.rect(25,18,2,21,tan);sail(p,24,18,true);sail(p,27,19,false);
    p.poly([[9,33],[43,33],[37,42],[16,42]],ink);p.poly([[11,34],[41,34],[36,41],[17,41]],oak);
    p.rect(11,34,30,2,tan);p.rect(15,38,22,1,red);
    box(p,1,40,54,6,oak);p.rect(2,41,52,1,tan);signalLamp(p,8,26,true,true);
    ring(p,44,39);
  }
  return inkCanvas(p.canvas);
}
function windArch() {
  const p=new Pixels(58,53);
  for(const x of [6,48]){
    p.oval(x+2,50,7,2,'#405e50');peg(p,x,7,43);box(p,x-3,45,10,7,slate);p.rect(x-2,46,8,1,rock);
    p.rect(x-2,47,6,2,'#687685');p.rect(x,45,4,1,'#cccfbf');p.rect(x-1,49,8,1,'#536172');
  }
  box(p,2,10,54,5,oak);p.rect(3,11,52,1,tan);
  for(const x of [10,44]){
    for(let j=0;j<3;j++)p.line(x,23+j,x===10?18:36,14+j,[ink,oak,tan][j]);
    p.rect(x,8,4,12,red);p.rect(x+1,9,2,11,coral);
    p.line(x+2,19,x+7,26,rust);p.line(x+2,19,x+8,26,red);p.rect(x+5,25,5,2,red);
  }
  diamondKite(p,28,10,9,'#407787',red);
  for(const x of [15,21,36,42]){
    const v=24+x%4*2;p.line(x,14,x,v,ink);p.rect(x-1,v-3,3,7,tan);p.rect(x,v-3,1,7,gold);
    p.line(x,v+3,x+4,v+7,x>30?red:sky);
  }
  return inkCanvas(p.canvas);
}
export function tender() {
  const p=new Pixels(31,19);
  p.oval(15,16,13,2,deep);p.oval(14,12,14,5,ink);p.oval(14,11,13,5,oak);
  p.oval(14,9,13,5,tan);p.oval(14,9,11,4,timber);p.oval(14,10,9,2,oak);
  for(const x of [7,18])box(p,x,5,5,9,tan);
  p.rect(5,14,17,1,rust);p.rect(4,13,21,1,coral);
  p.line(14,4,25,16,ink);p.line(15,4,26,16,plaster);p.rect(24,14,4,3,tan);
  signalLamp(p,26,6,true,true);p.rect(5,17,7,1,sky);p.rect(13,18,6,1,glaze);
  return inkCanvas(p.canvas);
}
export function tradeFacade(front:TradeFront) {
  switch(front){
    case 'bakery':return bakery();
    case 'reef':return saltHouse();
    case 'rink':return snowTent();
    case 'chapel':return chapel();
    case 'belfry':return belfry();
    case 'glass':return glasshouse();
    case 'post': return workshop(true);
    case 'kite': return workshop(false);
    case 'pilot': return lighthouse();
    case 'net': return quayside(true);
    case 'boathouse': return quayside(false);
    case 'wind-gate': return windArch();
  }
}
