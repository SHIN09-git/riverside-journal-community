import type {Clue} from '../contracts/landscape';
import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';
import {stoneWell} from './oasis-art';
import {tradeClue} from './trade-art';

const ink='#302336',wood='#633634',oak='#914b39',light='#d59074',gold='#ffda76',sand='#daba8d';
export function smallLantern(p:Pixels,x:number,y:number,blue=false) {
  const mid=blue?'#407787':'#cf5142',warm=blue?'#77b8b3':'#f39030';
  p.rect(x-2,y-5,5,11,ink);
  p.rect(x-4,y-3,9,7,ink);
  p.rect(x-3,y-4,7,9,mid);
  p.rect(x-2,y-3,5,7,warm);
  p.rect(x-1,y-3,3,6,blue?'#c2e4d1':gold);
  p.rect(x-1,y-2,2,3,'#fff5da');
  p.rect(x-1,y+5,3,1,'#af6145');
  p.rect(x,y+6,1,2,mid);
}
function board(p:Pixels,x:number,y:number,w:number=16) {
  p.rect(x,y,w,5,ink);p.rect(x+1,y+1,w-2,3,oak);
  p.rect(x+1,y+1,w-2,1,light);
  p.rect(x+3,y+3,3,1,wood);p.rect(x+w-4,y+2,2,1,wood);
}

function sack(p:Pixels,x:number,y:number) {
  p.poly([[x-3,y-13],[x+3,y-13],[x+2,y-10],[x+5,y-5],[x+5,y],[x-5,y],[x-5,y-6],[x-2,y-10]],ink);
  p.rect(x-4,y-6,8,5,'#97785e');p.rect(x-3,y-8,6,6,sand);p.rect(x-2,y-10,4,6,sand);
  p.rect(x-3,y-7,3,4,'#f0d8a4');p.rect(x-2,y-12,4,2,light);p.rect(x-2,y-10,4,1,oak);
  p.line(x+2,y-6,x,y-3,wood);p.rect(x+2,y-3,1,1,oak);
}

// All of these are field objects, anchored at the same foot as the interaction
// tile. They do not borrow the loot sprite (which implies an inventory reward).
export function clueArt(kind:Clue,emptied=false) {
  if(kind==='well')return stoneWell();
  if(kind==='window')return cottageWindow();
  if(kind==='notice') {
    const p=new Pixels(30,30);
    p.oval(15,28,13,1,'#97785e');
    for(const x of [4,22]){
      p.rect(x,4,4,25,ink);p.rect(x+1,6,2,22,oak);p.rect(x+1,20,1,6,light);
      p.rect(x-1,26,6,3,ink);p.rect(x,26,4,1,'#808881');
    }
    p.rect(2,5,26,17,ink);p.rect(3,6,24,15,wood);
    for(const y of [7,12,17])p.rect(3,y,24,3,oak);
    for(const [x,y,w,h] of [[5,9,6,10],[19,10,6,8],[10,7,10,13]]){
      p.rect(x-1,y+1,w+2,h,wood);p.rect(x,y,w,h,sand);
      p.rect(x+1,y,w-2,h-2,'#ffedbf');p.rect(x+(w>>1)-1,y-1,2,2,gold);
      p.rect(x+1,y+3,w-2,1,oak);p.rect(x+1,y+5,w-3,1,light);
    }
    p.rect(12,10,6,6,'#ffedbf');
    p.poly([[12,10],[18,10],[17,15],[15,17],[13,15]],'#a33740');
    p.rect(14,11,2,3,gold);p.rect(13,12,4,1,gold);
    p.rect(17,17,2,2,'#cf5142');
    board(p,0,3,30);p.rect(2,2,26,2,ink);p.rect(3,2,24,1,light);
    for(const x of [4,24])p.rect(x,4,2,2,gold);
    return inkCanvas(p.canvas);
  }
  if(kind==='waymark'){
    const p=new Pixels(24,27);
    p.oval(12,25,10,1,'#97785e');
    p.rect(9,1,5,25,ink);p.rect(10,2,3,23,wood);p.rect(10,2,1,22,light);
    p.rect(1,4,22,10,ink);p.rect(2,5,20,8,oak);
    p.rect(3,5,18,1,light);
    p.poly([[4,12],[10,6],[14,11],[17,8],[21,12]],'#ffedbf');
    p.rect(16,6,2,2,gold);p.rect(7,11,4,1,light);
    p.rect(8,15,7,3,'#722438');p.rect(8,15,6,1,'#e67547');
    p.line(9,16,5,20,'#a33740');p.line(8,15,4,19,'#cf5142');
    p.rect(6,24,11,2,'#626e68');p.rect(7,23,4,2,'#95988a');
    return inkCanvas(p.canvas);
  }
  if(kind==='coffer'){
    const p=new Pixels(24,23);
    p.oval(12,21,11,1,'#97785e');
    p.rect(1,8,22,13,ink);p.rect(2,9,20,10,wood);
    for(const x of [4,10,16]){
      p.rect(x,4,5,9,ink);p.rect(x+1,3,4,9,'#ffedbf');p.rect(x+1,5,3,1,light);
    }
    board(p,2,11,20);p.rect(3,16,18,3,oak);
    for(const x of [3,18]){p.rect(x,11,2,9,'#536172');p.rect(x,11,2,2,'#aeb7b6');}
    p.rect(8,13,8,5,ink);p.rect(9,14,6,3,sand);p.rect(10,15,4,1,wood);
    return inkCanvas(p.canvas);
  }
  if(kind==='frame') {
    // An open theatre flat, one foot wide. Leave the actor behind it visible.
    const f=new Pixels(18,22);
    f.oval(9,20,8,1,'#695456');
    for(const u of [2,13]){
      f.rect(u,1,3,19,ink);f.rect(u+1,2,1,17,'#c2e4d1');
      f.rect(u-1,18,5,3,ink);f.rect(u,19,3,1,oak);
    }
    for(const y of [1,15]){
      f.rect(1,y,16,4,ink);f.rect(2,y+1,14,2,'#407787');f.rect(2,y+1,13,1,'#c2e4d1');
    }
    for(const i of [0,1]){
      const x=i?12:3;
      f.rect(x,4,3,10,'#722438');f.rect(x,4,2,9,'#cf5142');
      f.rect(i?10:5,4,3,2,'#a33740');f.rect(x,9,3,1,gold);
    }
    f.rect(8,0,2,2,gold);
    return inkCanvas(f.canvas);
  }
  if(kind==='playbill') {
    const b=new Pixels(24,29);
    b.oval(12,26,11,2,'#695456');
    for(const x of [5,16]){
      b.rect(x,1,4,26,ink);b.rect(x+1,2,2,24,oak);b.rect(x+1,0,2,2,gold);
    }
    b.rect(2,4,20,19,ink);b.rect(3,5,18,17,wood);
    board(b,1,2,22);b.rect(5,6,14,15,sand);b.rect(6,6,12,14,'#ffedbf');
    b.rect(5,7,1,9,'#cf5142');b.rect(18,7,1,9,'#cf5142');
    b.poly([[7,8],[12,9],[17,8],[16,13],[12,16],[8,13]],'#a33740');
    b.rect(9,10,2,1,'#fff5da');b.rect(13,10,2,1,'#fff5da');
    b.rect(10,12,4,1,'#fff5da');b.rect(11,13,2,1,gold);
    b.rect(7,17,10,1,oak);b.rect(8,19,6,1,light);b.rect(16,19,2,2,'#cf5142');
    return inkCanvas(b.canvas);
  }
  const p=new Pixels(24,26),x=12;
  p.oval(x,23,9,2,'#514352');
  switch(kind) {
    case 'mail':
      p.rect(9,10,6,14,ink);p.rect(10,12,4,11,oak);p.rect(11,14,1,8,light);
      p.rect(4,6,16,11,ink);p.rect(5,6,14,10,'#a33740');p.rect(6,8,12,2,ink);
      p.rect(7,10,8,5,'#fff5da');p.line(7,10,11,12,sand);p.line(11,12,14,10,sand);
      p.rect(2,4,20,4,ink);p.rect(3,4,18,2,'#cf5142');p.rect(5,3,14,2,'#e67547');
      p.rect(18,1,2,10,ink);p.rect(19,1,4,3,gold);
      break;
    case 'bench':
      for(const u of [3,17]){p.rect(u,13,4,11,ink);p.rect(u+1,14,2,9,wood);}
      p.rect(1,11,22,7,ink);p.rect(2,12,20,4,oak);p.rect(2,12,20,1,light);
      p.rect(6,14,12,2,wood);p.rect(11,14,2,1,gold);
      for(const u of [8,15]){
        p.oval(u,8,5,5,ink);p.oval(u,8,4,4,'#c78054');
        p.oval(u,8,3,3,wood);p.oval(u,8,1,1,gold);
      }
      p.line(8,4,15,4,gold);p.line(8,12,15,12,wood);break;
    case 'basket':
      p.oval(12,13,8,10,ink);p.oval(12,13,7,9,'#c78054');p.oval(12,13,6,8,wood);
      for(const [u,v] of [[7,8],[17,7],[10,11],[14,6]]) {
        p.line(12,15,u,v,'#1b3534');p.oval(u,v,3,3,'#205343');
        p.rect(u-1,v-2,3,3,'#70c34e');p.rect(u,v-2,2,1,'#9bd65d');
      }
      p.rect(4,14,16,9,ink);p.rect(5,15,14,7,oak);
      for(let u=6;u<19;u+=3)p.rect(u,16,1,6,light);
      p.rect(5,19,14,1,wood);board(p,2,12,20);
      p.rect(8,10,4,3,'#98536a');p.rect(9,10,2,2,'#d7adac');break;
    case 'track':
      for(let i=0;i<4;i++) {
        const v=22-i*5;
        p.rect(2+i,v,20-2*i,3,wood);p.rect(2+i,v,20-2*i,1,light);
      }
      for(const u of [7,16]){p.rect(u-1,5,3,20,ink);p.rect(u,6,1,18,'#aeb7b6');}
      for(const [u,v] of [[11,11],[13,14],[11,17]])p.rect(u,v,2,2,gold);
      break;
    case 'cauldron':
      for(const u of [3,18]) {p.rect(u,5,3,19,ink);p.rect(u+1,6,1,17,light);}
      board(p,1,3,22);
      if(emptied){
        for(const x of [8,14]){
          p.rect(x,7,2,9,ink);p.rect(x,8,1,7,light);
          p.rect(x-2,14,3,3,ink);p.rect(x-2,13,1,3,gold);p.rect(x-1,15,2,1,gold);
        }
        p.rect(2,21,19,2,wood);p.rect(3,21,17,1,light);
        break;
      }
      p.rect(11,7,2,5,ink);p.rect(12,7,1,4,gold);
      p.oval(12,16,8,6,ink);p.oval(12,16,7,5,'#af6145');p.oval(11,15,5,4,'#e89963');
      p.rect(9,12,5,1,gold);p.rect(7,14,2,3,'#ffedbf');p.rect(5,18,14,3,'#775140');
      p.rect(3,18,18,2,ink);p.rect(4,18,16,1,'#d59074');p.rect(10,10,4,2,oak);
      break;
    case 'price':
      p.rect(3,17,16,6,wood);p.rect(4,18,14,4,oak);
      for(let j=0;j<2;j++)for(let i=0;i<4;i++){
        const u=5+i*4+(j%2),v=15+j*3;
        p.oval(u,v,2,2,wood);p.rect(u-1,v-1,3,2,'#af6145');p.rect(u,v-1,1,1,'#f4bd93');
      }
      p.rect(2,19,19,2,'#c78054');p.rect(14,8,2,15,wood);
      p.rect(10,6,13,11,ink);p.rect(11,7,11,9,oak);p.rect(12,8,9,7,'#ffedbf');
      p.rect(13,9,4,1,wood);p.rect(13,11,6,1,oak);p.rect(17,13,3,1,'#cf5142');
      break;
    case 'gauge':
      p.oval(12,22,10,3,'#23698b');p.rect(3,21,18,1,'#4dabb8');
      p.rect(8,2,7,22,ink);p.rect(9,3,5,20,'#f0d8a4');p.rect(9,3,1,20,light);
      for(let i=0;i<8;i++)p.rect(10,5+2*i,i%2?2:4,1,i%2?wood:'#cf5142');
      p.rect(6,1,11,4,wood);p.rect(7,2,9,1,light);
      p.rect(5,22,6,1,'#9dd6ce');p.rect(15,20,6,1,'#c2e4d1');
      break;
    case 'badges':
      p.rect(3,7,18,12,ink);p.rect(4,8,16,9,wood);
      for(const u of [4,17]) {p.rect(u,18,3,6,wood);p.rect(u,19,1,4,light);}
      board(p,1,4,22);
      for(const x of [5,10,15]) {
        p.rect(x+1,8,2,4,ink);p.rect(x,10,4,6,x===15?'#536172':'#ad8c67');
        p.rect(x,10,3,5,x===15?'#a0cdbe':'#ffda76');p.rect(x+1,11,1,1,ink);p.rect(x,14,2,1,wood);
      }
      break;
    case 'chock':
      for(const v of [16,22]) {
        p.rect(0,v,24,3,'#333548');p.rect(1,v,22,1,'#aeb7b6');
      }
      p.oval(6,14,6,6,ink);p.oval(6,14,5,5,'#687685');p.oval(6,14,3,3,'#333548');
      p.rect(5,13,2,2,'#aeb7b6');
      p.poly([[10,12],[23,21],[10,21]],ink);p.poly([[11,14],[20,20],[11,20]],oak);
      p.line(11,14,18,19,gold);p.rect(12,17,2,2,'#c78054');p.rect(19,8,2,11,wood);
      p.rect(18,7,4,5,'#cf5142');p.rect(19,7,3,1,sand);
      break;
    case 'pulley':
      board(p,1,21,22);p.rect(10,11,4,11,'#333548');p.rect(11,12,2,9,'#687685');
      p.oval(12,11,8,8,ink);p.oval(12,11,7,7,'#8995a0');p.oval(12,11,5,5,'#333548');
      p.rect(10,4,6,1,'#cccfbf');p.rect(5,9,2,4,'#cccfbf');p.rect(9,2,6,4,sand);
      p.line(2,23,20,14,wood);p.line(2,22,20,13,'#e4c79b');
      break;
    case 'winch':
      board(p,1,20,22);
      for(const u of [4,16]) {p.rect(u,10,4,12,ink);p.rect(u+1,10,2,10,oak);}
      p.rect(4,10,16,8,wood);p.rect(5,10,14,6,light);
      for(let i=6;i<17;i+=2)p.line(i,16,i+2,9,'#ffda76');
      for(const x of [4,18]) {p.rect(x-1,8,3,11,ink);p.rect(x,9,1,7,'#8995a0');}
      p.line(19,13,21,4,ink);p.line(20,13,22,4,'#aeb7b6');p.rect(17,3,7,3,wood);p.rect(17,3,5,1,light);
      break;
    case 'root':
      p.oval(11,21,11,3,'#405e50');
      for(const x of [1,8,19,23]){
        p.line(11,11,x,23,ink);p.line(11,10,x,22,wood);p.line(11,9,x,21,oak);
      }
      p.rect(5,10,13,10,wood);p.rect(6,10,3,10,oak);p.rect(11,10,2,9,'#af6145');
      p.oval(11,10,7,3,ink);p.oval(11,9,6,3,'#daba8d');p.oval(11,9,4,2,'#ad8c67');
      p.rect(9,8,4,1,'#e4c79b');p.rect(4,14,6,3,'#246545');p.rect(5,13,3,2,'#70c34e');
      p.rect(15,20,5,1,'#77b8b3');p.rect(17,21,3,1,'#365769');
      break;
    case 'horn':
      p.poly([[3,10],[9,13],[9,17],[13,19],[18,17],[22,10],[21,17],[18,22],[11,24],[6,22],[3,18]],ink);
      p.poly([[4,12],[8,14],[8,18],[12,20],[17,19],[21,13],[19,19],[15,22],[10,22],[5,19]],'#daba8d');
      p.line(7,18,11,21,'#fff5da');p.line(16,20,19,17,'#fff5da');
      p.oval(6,12,4,3,wood);p.oval(5,11,3,2,sand);p.oval(5,11,2,1,'#514352');
      p.line(5,17,8,15,wood);p.line(11,20,10,22,oak);p.line(14,20,15,22,'#97785e');
      break;
    case 'feather':
      p.poly([[7,20],[7,13],[16,4],[21,3],[19,11],[13,18]],'#365769');
      p.poly([[8,18],[8,13],[16,5],[20,4],[14,14]],'#a0cdbe');
      p.line(4,23,18,6,'#fff5da');p.line(14,15,17,14,'#77b8b3');
      break;
    case 'cart':
      for(const x of [6,17]) {p.oval(x,21,3,3,ink);p.rect(x-1,20,3,3,'#8995a0');}
      for(const x of [6,12,16]){p.oval(x,11,4,4,'#284758');p.rect(x-2,8,3,3,'#77b8b3');}
      p.rect(3,11,18,9,ink);p.rect(4,11,16,7,oak);p.rect(5,12,14,2,light);
      for(const u of [5,16])p.rect(u,12,2,7,'#687685');
      p.rect(1,10,22,2,'#aeb7b6');p.rect(2,9,20,1,'#333548');
      break;
    case 'ledger':
    case 'note':
      p.rect(4,14,3,10,wood);p.rect(17,14,3,10,wood);board(p,2,13,20);
      p.rect(4,9,16,5,'#775140');
      if(kind==='ledger') {
        p.rect(3,7,18,9,ink);p.rect(4,6,7,8,sand);p.rect(12,6,7,8,sand);
        p.rect(4,7,7,6,'#ffedbf');p.rect(13,6,6,7,'#f0d8a4');
        for(const y of [8,10,12]) {p.rect(5,y,4,1,'#97785e');p.rect(14,y,3,1,'#906043');}
        p.rect(12,11,1,6,'#cf5142');p.rect(13,15,1,2,'#a33740');
      } else {
        p.rect(6,4,12,14,ink);p.rect(7,5,10,12,'#ffedbf');
        for(let i=0;i<3;i++) p.rect(8,7+i*2,5+i%2,1,'#97785e');
        p.oval(14,14,2,2,'#a33740');p.rect(13,13,2,1,'#e67547');
      }
      break;
    case 'chest':
      p.rect(3,12,18,12,ink);p.rect(5,10,14,5,ink);
      p.rect(4,13,16,10,oak);p.rect(5,11,14,3,'#c78054');
      p.rect(4,14,16,2,wood);
      for(const y of [12,17,20]) p.rect(4,y,16,1,light);
      for(const u of [5,16]) {
        p.rect(u,11,3,12,'#414758');p.rect(u,11,2,10,'#8995a0');p.rect(u,12,2,2,'#cccfbf');
      }
      p.rect(10,14,4,5,ink);p.rect(10,15,4,2,gold);p.rect(12,17,1,1,'#f39030');
      p.rect(3,22,4,1,'#59909b');p.rect(14,23,6,1,'#407787');
      break;
    case 'sacks':
      sack(p,8,22);sack(p,15,24);
      for(const [a,b] of [[4,23],[6,22],[3,20],[8,24],[11,22]]) p.rect(a,b,2,1,'#f0d8a4');
      break;
    case 'rack':
      for(const u of [3,18]) {p.rect(u,6,3,18,wood);p.rect(u,6,1,17,light);}
      board(p,1,7,22);
      for(const [u,y] of [[6,18],[13,20]]) {
        p.rect(u,8,6,y-8,wood);p.rect(u,9,5,y-10,'#f0d8a4');
        p.rect(u+3,9,2,6,'#c6a27a');p.rect(u,y-4,5,1,'#407787');
      }
      break;
    case 'trail':
      p.ctx.clearRect(0,0,24,26);
      for(const [a,b] of [[5,22],[13,19],[10,14],[17,11],[14,6]]) {
        p.oval(a,b,2,1,'#85665a');p.rect(a-1,b+2,2,1,'#695456');
        p.rect(a-2,b-2,3,1,'#f0d8a4');p.rect(a+3,b+1,1,1,'#906043');
      }
      break;
    case 'planks':
      board(p,2,19,19);board(p,4,15,14);
      p.line(4,19,17,10,ink);p.line(4,18,17,9,oak);p.line(4,17,17,8,light);
      p.rect(14,17,2,6,'#97785e');p.rect(15,17,1,6,sand);
      break;
    case 'stone':
      p.poly([[3,23],[5,15],[10,10],[17,10],[21,18],[19,24]],'#333548');
      p.poly([[4,22],[6,15],[13,12],[18,15],[19,21]],'#687685');
      p.poly([[6,15],[10,11],[16,11],[18,15],[10,17]],'#aeb7b6');
      p.line(10,12,15,12,'#cccfbf');p.line(12,15,14,18,'#536172');
      p.rect(5,21,7,2,'#405e50');p.rect(4,20,4,1,'#91a864');
      break;
    case 'cloth':
      p.rect(5,3,2,21,wood);p.rect(5,4,1,17,light);
      p.poly([[7,5],[14,6],[20,5],[17,8],[21,12],[14,15],[7,12]],ink);
      p.poly([[7,6],[14,7],[18,6],[16,9],[19,12],[14,14],[7,11]],'#a33740');
      p.line(7,6,13,8,'#cf5142');p.rect(8,10,6,1,'#f6b44f');
      break;
    case 'lantern':
    case 'bell':
      p.rect(4,2,3,22,wood);p.rect(4,3,1,19,light);board(p,3,2,17);p.rect(14,6,1,5,ink);
      if(kind==='lantern') smallLantern(p,14,14);
      else {
        p.oval(14,14,5,6,ink);p.oval(14,14,4,5,'#af6145');
        p.rect(9,15,10,4,'#f6b44f');p.rect(12,10,2,7,gold);
        p.rect(8,18,12,2,ink);p.rect(13,20,2,2,'#e67547');
      }
      break;
    case 'rope':
      board(p,4,19,16);p.rect(5,9,4,14,wood);p.rect(6,10,2,12,light);
      for(let i=0;i<3;i++) {
        p.oval(13,18-i*2,8,3,'#775140');p.oval(13,17-i*2,7,2,sand);
        p.oval(13,17-i*2,4,1,'#775140');
      }
      p.line(13,13,19,22,sand);
      break;
    case 'reeds':
      p.oval(12,22,10,3,'#23698b');p.oval(12,21,8,2,'#4dabb8');p.rect(4,21,6,1,'#c2e4d1');
      p.rect(6,8,3,12,wood);p.rect(7,8,2,10,sand);
      for(const y of [9,12,15]) p.rect(6,y,2,1,ink);
      for(let i=0;i<4;i++) {
        p.line(15+i,22,12+3*i,12+i,'#405e50');
        p.line(15+i,22,13+3*i,13+i,'#a4b66f');
        p.rect(12+i*3,10+i,2,3,'#d59074');
      }
      break;
    case 'sprig':
      for(let i=0;i<4;i++) {
        const a=6+i*4,y=[15,10,16,13][i];
        p.line(a,y,12,23,'#1b3534');p.line(a+1,y,13,22,'#91a864');
        p.oval(a,y,3,2,'#246545');p.oval(a,y-1,2,2,'#70c34e');
        p.rect(a-1,y-3,3,2,i%2?'#fff5da':'#d7adac');
      }
      break;
    case 'handle':
      board(p,2,19,19);p.oval(12,17,6,5,'#333548');p.oval(12,17,4,4,'#687685');
      p.line(10,17,17,7,ink);p.line(11,17,18,7,'#cccfbf');
      p.oval(17,7,3,3,ink);p.oval(17,7,2,2,'#cf5142');p.rect(16,6,2,1,sand);
      break;
    case 'fire':
      for(let i=0;i<5;i++) p.oval(4+i*4,22-(i%2)*3,3,2,'#536172');
      p.poly([[5,20],[5,12],[9,15],[11,6],[14,11],[16,9],[19,18],[15,21]],'#cf5142');
      p.poly([[7,19],[7,16],[10,17],[12,10],[13,15],[16,13],[16,20]],'#f39030');
      p.oval(12,18,2,3,gold);p.rect(11,16,2,4,'#fff5da');
      break;
    case 'scale':
      board(p,6,20,12);p.rect(11,5,3,16,wood);p.rect(11,5,1,16,gold);
      p.line(3,7,21,7,ink);p.line(3,6,21,6,gold);
      for(const a of [5,19]) {
        for(const e of [-1,1]) p.line(a,7,a+e*3,14,oak);
        p.oval(a,15,4,2,wood);p.rect(a-3,14,7,2,gold);
      }
      break;
    case 'hornWest':case 'hornEast':case 'kiteBench':case 'kiteRail':
    case 'casement':case 'bluepot':case 'planter':case 'valve':
    case 'comb':case 'echoStone':case 'sunStone':
    case 'apples':case 'scallions':case 'oven':case 'recipe':case 'shellDoor':case 'bridgeDrum':
    case 'diveBell':case 'tideStone':case 'costumes':case 'blueFlag':case 'redFlag':case 'iceStar':case 'startLine':
    case 'mailbox':case 'clips':case 'worktable': return tradeClue(kind);
    default:kind satisfies never;
  }
  return inkCanvas(p.canvas);
}

function cottageWindow() {
  const p=new Pixels(42,43);
  p.oval(21,40,20,2,'#514352');
  p.rect(5,15,32,26,ink);p.rect(6,16,30,23,'#633634');
  for(let y=16;y<39;y+=4) {p.rect(6,y,30,3,oak);p.rect(7,y,28,1,'#af6145');}
  for(const x of [6,34]) {p.rect(x,16,2,23,wood);p.rect(x,17,1,21,light);}
  for(let y=1;y<17;y+=3){
    const w=6+Math.floor(y*.91);
    p.rect(21-w,y,2*w,5,ink);p.rect(22-w,y+1,2*w-2,3,'#284758');
    for(let x=23-w;x<20+w;x+=5)p.rect(x,y+1,3,1,'#59909b');
  }
  p.rect(3,15,36,4,ink);p.rect(4,16,34,1,'#407787');
  p.rect(13,18,16,18,ink);p.rect(14,19,14,16,'#23698b');
  p.rect(15,20,12,14,'#e89963');p.rect(16,23,10,9,gold);
  p.rect(20,20,2,13,'#284758');p.rect(15,25,12,1,'#284758');
  for(const a of [8,28]){
    p.rect(a,20,6,14,ink);p.rect(a+1,21,4,12,'#2683a4');
    for(const b of [22,26,30])p.rect(a+1,b,4,1,'#69bfc2');
  }
  p.rect(10,33,22,4,ink);p.rect(11,34,20,2,'#23698b');p.rect(11,34,14,1,'#9dd6ce');
  p.line(16,31,19,28,'#fff5da');p.rect(18,30,2,1,'#fff5da');
  p.rect(19,9,4,4,wood);p.rect(20,10,2,2,gold);
  return inkCanvas(p.canvas);
}
