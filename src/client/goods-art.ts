import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';

// The outdoor sheet's top row is seed packets. Reserve it for crops.
export function goodsArt(kind:'crate'|'barrel'|'basket'|'empty-sack') {
  const p=new Pixels(20,20),ink='#423043',shade='#775140',wood='#af6145',light='#d59074',linen='#e4c79b';
  p.oval(10,17,9,2,'#514352');
  if(kind==='crate') {
    p.rect(2,4,16,14,ink);p.rect(3,4,14,13,wood);p.rect(4,3,12,2,ink);p.rect(4,4,12,2,light);
    p.rect(3,6,14,1,ink);p.rect(4,8,12,8,shade);p.rect(5,8,10,7,wood);
    for(let i=0;i<3;i++) p.rect(6+i*4,8,1,8,shade);
    p.line(5,15,14,8,shade);p.line(5,14,14,7,linen);p.line(5,15,14,8,light);
    for(const x of [3,16]) {p.rect(x,8,1,9,light);p.rect(x,7,1,1,'#ffedbf');p.rect(x,15,1,1,ink);}
    p.rect(3,7,14,1,light);
  } else if(kind==='barrel') {
    p.oval(10,16,6,2,ink);p.rect(3,5,15,11,ink);
    p.rect(4,6,13,9,wood);p.rect(5,12,11,5,wood);
    for(const x of [5,8,11,14]){p.rect(x,6,1,10,shade);p.rect(x+1,6,1,9,light);}
    for(const y of [7,13]){p.rect(3,y,15,2,'#536172');p.rect(5,y,10,1,'#8995a0');p.rect(6,y,2,1,'#cccfbf');}
    p.oval(10,5,7,3,ink);p.oval(10,5,6,2,light);p.oval(10,5,5,1,shade);p.rect(7,5,6,1,'#c78054');
  } else if(kind==='empty-sack') {
    p.poly([[5,3],[15,3],[13,8],[17,12],[16,18],[4,18],[3,12],[7,7]],ink);
    p.poly([[6,4],[14,4],[12,8],[16,12],[15,17],[5,17],[4,12],[8,7]],'#b99670');
    p.oval(9,13,4,3,linen);p.oval(10,4,5,2,linen);p.oval(10,4,4,1,'#695456');
    p.rect(6,7,8,2,'#914b39');p.rect(6,7,8,1,'#c78054');p.rect(13,8,2,3,shade);
    p.line(6,15,9,10,'#ffedbf');p.line(12,16,14,14,'#97785e');
  } else {
    p.oval(10,11,8,7,ink);p.oval(10,10,6,5,light);p.oval(10,10,5,4,'#775140');
    p.rect(2,10,16,6,ink);p.rect(3,11,14,5,wood);
    for(let i=4;i<=16;i+=3) p.rect(i,11,1,5,light);
    p.rect(3,10,14,1,linen);
  }
  return inkCanvas(p.canvas);
}
