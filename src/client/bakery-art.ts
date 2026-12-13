import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';

const line='#302336',oak='#633634',brick='#914b39',orange='#c78054',caramel='#e89963',rim='#f6b44f',
  cream='#ffedbf',white='#fff5da',sun='#ffda76',syrup='#af6145',red='#cf5142',cherry='#a33740',
  sage='#729460',leaf='#246545',pear='#9bd65d',blue='#407787',night='#284758',foam='#9dd6ce';

export function apple(p:Pixels,x:number,y:number,green=false) {
  p.oval(x,y,4,3,line);p.rect(x-3,y-3,7,6,line);p.oval(x,y,3,3,green?leaf:cherry);
  p.rect(x-3,y-2,5,4,green?sage:red);p.rect(x-2,y-2,3,2,green?pear:'#e67547');
  p.rect(x-2,y-2,2,1,cream);p.rect(x,y-5,1,4,oak);p.line(x+1,y-4,x+3,y-6,leaf);p.rect(x+2,y-6,2,1,pear);
}

// The last plank of the pier doubles as the deck. No shift of the NPC,
// interaction square or walkable cells is involved.
export function mooredCutter() {
  const p=new Pixels(62,39);
  p.oval(29,35,26,3,'#215371');
  for(const [x,y]of [[3,36],[16,38],[32,37]])p.rect(x,y,9,1,foam);
  p.rect(10,11,21,18,line);p.rect(11,12,19,15,brick);
  p.rect(13,15,15,9,night);p.rect(14,16,13,6,sun);
  p.rect(15,16,3,5,white);p.rect(19,15,3,8,oak);p.rect(12,23,17,1,caramel);
  p.poly([[5,15],[10,7],[29,7],[35,15]],line);
  p.poly([[7,14],[11,8],[28,8],[33,14]],night);
  for(let i=0;i<4;i++){p.line(11+i*5,8,8+i*7,13,blue);p.rect(11+i*5,8,4,1,foam);}
  p.rect(33,4,2,25,line);p.rect(34,5,1,22,orange);p.rect(31,6,11,2,oak);
  p.rect(37,8,6,9,line);p.rect(38,9,4,7,red);p.rect(39,10,2,5,cream);
  p.poly([[1,21],[14,25],[49,25],[61,22],[57,31],[47,36],[10,35],[5,31]],line);
  p.poly([[3,23],[14,26],[49,26],[59,24],[54,31],[46,34],[11,33],[7,30]],brick);
  p.rect(11,27,44,2,orange);p.rect(10,30,40,1,oak);p.line(4,24,12,30,caramel);
  p.line(13,31,45,31,orange);p.rect(45,28,10,2,cream);p.rect(29,28,13,2,oak);
  p.rect(16,28,7,1,caramel);p.rect(19,32,16,1,oak);p.rect(34,24,25,2,line);
  return inkCanvas(p.canvas);
}
export function bun(p:Pixels,x:number,y:number,deep=false){
  p.oval(x,y,8,4,line);p.oval(x,y,7,3,deep?brick:orange);p.oval(x,y-1,6,2,deep?orange:rim);
  p.rect(x-5,y-2,10,1,deep?caramel:sun);
  for(const dx of [-4,0,4]){
    p.line(x+dx-1,y-2,x+dx,y,deep?oak:syrup);p.line(x+dx,y-2,x+dx+1,y,cream);
  }
}
export function leek(p:Pixels,x:number,y:number,lean=1){
  for(const dx of [-1,1,0]){
    const u=x+lean*5+dx*3,v=y+Math.abs(dx)*2-14;
    for(let i=-1;i<2;i++) p.line(x+dx+i,y,u+i,v,i?leaf:i===0&&dx===0?pear:'#51ad47');
  }
  p.rect(x-2,y-4,5,5,leaf);p.rect(x-1,y-5,3,5,'#b5be74');p.rect(x-1,y-3,2,4,cream);
  p.rect(x-2,y-6,6,2,cherry);p.rect(x-2,y-6,5,1,orange);
}
export function ingredientBasket(green:boolean,used=false){
  const p=new Pixels(24,green?25:22),h=p.canvas.height;
  p.oval(12,h-2,11,2,'#514352');
  for(const [rx,ry,c] of [[8,8,oak],[7,7,orange]] as const)
    for(let i=-rx;i<=rx;i++)p.rect(12+i,h-11-Math.floor(Math.sqrt(rx*rx-i*i)),1,2,c);
  p.oval(12,h-9,10,3,line);p.oval(12,h-9,9,2,brick);
  if(green){leek(p,7,17,-1);if(!used)leek(p,11,16,0);leek(p,16,17);}
  else {
    apple(p,7,11);if(!used)apple(p,13,8,true);apple(p,17,11);apple(p,11,13);
  }
  for(let i=0;i<4;i++){
    const span=i===3?8:i===2?9:10,y=h-9+i*2;
    p.rect(12-span,y,span*2+1,2,line);
    p.rect(13-span,y,span*2-1,1,brick);p.rect(13-span,y,span,1,i?orange:cream);
    for(let x=0;x<3;x++)p.rect(14-span+x*5+i%2*2,y,2,1,i===0?white:caramel);
  }
  p.rect(9,h-8,5,3,green?leaf:cherry);p.rect(11,h-8,1,4,sun);
  return inkCanvas(p.canvas);
}

export function brickOven(baked=false) {
  const p=new Pixels(34,32);
  p.oval(17,29,16,2,'#514352');p.rect(22,0,7,16,line);p.rect(23,1,5,14,brick);
  p.rect(21,1,9,4,line);p.rect(22,2,7,2,orange);p.rect(23,5,2,4,caramel);
  p.oval(16,20,15,14,line);p.oval(16,20,14,13,brick);p.oval(15,19,13,12,orange);
  for(let i=-5;i<=5;i++) {
    const a=i*.25;
    p.line(16+Math.sin(a)*13,20-Math.cos(a)*13,16+Math.sin(a)*10,20-Math.cos(a)*10,brick);
  }
  p.oval(16,20,11,10,oak);p.oval(16,20,10,9,cream);p.oval(16,20,8,8,line);
  p.rect(2,20,29,9,line);p.rect(3,20,5,7,brick);p.rect(25,20,5,7,brick);
  for(const x of [7,24])p.rect(x,19,2,5,cream);
  for(const x of [11,15,18,21]){
    const y=15+x%4;
    p.oval(x,21,3,4,cherry);p.line(x-2,21,x,y,red);p.oval(x,21,2,3,red);
    p.line(x+1,21,x+1,y+1,rim);p.rect(x,20,2,2,sun);
  }
  p.rect(0,23,33,4,line);p.rect(1,24,31,2,'#97785e');p.rect(2,24,26,1,'#daba8d');
  for(const x of [3,26])p.rect(x,27,4,3,oak);
  for(let i=0;i<4;i++){p.oval(10+i*4,28,2,2,line);p.oval(10+i*4,28,1,1,caramel);}
  if(baked)bun(p,16,22,true);
  return inkCanvas(p.canvas);
}
export function recipeStand() {
  const p=new Pixels(26,22);
  p.oval(13,20,12,1,'#514352');p.rect(5,4,4,16,line);p.rect(17,4,4,16,line);
  for(const a of [6,18])p.rect(a,6,2,14,brick);
  p.rect(1,3,24,14,line);p.rect(2,4,22,12,oak);
  for(const a of [3,13]){
    p.rect(a,2,10,13,orange);p.rect(a,1,9,13,cream);p.rect(a+1,0,8,13,white);
    for(const i of [0,1,2])p.rect(a+1,8+i*2,6-i%2*2,1,'#85665a');
  }
  apple(p,7,5);p.oval(17,4,4,2,orange);p.rect(15,3,5,1,sun);p.rect(17,13,2,6,red);
  return inkCanvas(p.canvas);
}

// Sloping red-tile roof, a seed loaf above the oven and a linen awning.
export function bakery() {
  const p=new Pixels(70,61);
  p.oval(35,58,33,2,'#514352');
  p.rect(46,2,11,22,line);p.rect(47,3,9,18,brick);
  for(let i=0;i<5;i++)p.rect(47,4+i*3,5+i%2,2,orange);
  p.rect(44,1,15,5,line);p.rect(45,2,13,3,syrup);p.rect(45,2,12,1,caramel);
  p.rect(7,21,56,37,line);p.rect(8,23,54,33,oak);p.rect(11,23,48,32,'#daba8d');
  for(const x of [10,32,56]){p.rect(x,25,4,31,oak);p.rect(x,28,1,23,orange);}
  p.rect(13,29,16,27,line);p.rect(14,30,14,25,brick);p.oval(21,33,7,5,oak);
  for(let i=0;i<4;i++)p.rect(15+i*3,38,2,15,syrup);
  p.rect(16,32,10,9,oak);p.rect(17,33,8,7,rim);p.rect(18,33,6,4,sun);
  p.rect(20,33,1,7,brick);p.rect(17,36,8,1,brick);p.rect(24,45,3,3,line);p.rect(24,45,2,2,sun);
  p.rect(12,54,18,3,line);p.rect(13,55,16,1,caramel);
  p.rect(37,28,18,24,oak);p.rect(38,29,16,21,night);p.rect(39,30,14,10,blue);
  for(let x=40;x<54;x+=5)p.rect(x,34,3,6,rim);
  for(const y of [35,40])p.rect(37,y,18,1,oak);
  for(let i=0;i<7;i++){
    const w=19+i*2,y=5+i*3;
    p.rect(34-w,y,2*w+1,5,line);p.rect(35-w,y+1,2*w-1,3,i===6?cherry:brick);
    for(let x=36-w;x<32+w;x+=5){
      p.rect(x,y+1,4,2,red);p.rect(x,y+1,3,1,i>4?'#e67547':caramel);
    }
  }
  p.rect(13,4,43,3,line);p.rect(14,5,41,1,orange);
  p.oval(33,18,15,9,line);p.oval(33,17,14,8,caramel);p.oval(33,17,13,7,oak);
  for(const side of [-1,1]) for(let i=0;i<3;i++)p.rect(32+side*(8+i),20-2*i,2,1,sun);
  bun(p,33,17);
  p.rect(33,26,31,8,line);
  for(let i=0;i<7;i++){
    const x=34+i*4;
    p.rect(x,27,4,6,i%2?cream:cherry);
    p.rect(x,27,4,4,i%2?white:red);
    p.oval(x+2,33,2,2,i%2?cream:cherry);
  }
  p.rect(32,45,35,13,line);p.rect(33,46,33,10,brick);
  for(let x=34;x<65;x+=6)p.rect(x,48,5,7,orange);
  for(let i=0;i<4;i++){
    const x=56+i*2;
    p.line(x,43,x+i,36-i%2,oak);p.line(x+1,43,x+i+1,37-i%2,sun);
  }
  p.rect(55,42,10,4,oak);bun(p,43,44);bun(p,51,46,true);
  p.rect(32,47,35,2,line);p.rect(33,47,33,1,'#daba8d');p.rect(48,50,6,5,night);p.rect(49,50,4,4,blue);
  p.rect(50,51,2,2,cream);p.rect(14,57,20,2,'#97785e');
  apple(p,8,51,true);apple(p,4,52);p.rect(0,54,12,4,line);p.rect(1,54,10,2,orange);
  p.rect(7,31,2,9,oak);p.rect(4,37,8,10,line);p.rect(5,38,6,7,rim);p.rect(6,39,4,5,sun);p.rect(7,40,2,3,white);
  return inkCanvas(p.canvas);
}
