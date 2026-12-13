import {Pixels,noise} from './pixels';
import {inkCanvas} from './world-ink';

const ink='#231927',deep='#34232c',beam='#633634',wood='#914b39',edge='#c78054',sun='#f4bd93';
const stone=['#687685','#808881','#8995a0','#95988a'];
const roof=['#1e3542','#284758','#365769','#407787','#59909b'];
function timber(p:Pixels,x:number,y:number,w:number,h=4) {
  p.rect(x,y,w,h,deep);p.rect(x+1,y+1,w-2,h-2,wood);
  p.rect(x+1,y+1,w-2,1,edge);
  for(let u=x+2;u<x+w-2;u+=9) p.rect(u,y+2,1,1,beam);
}
function post(p:Pixels,x:number,y:number,h:number) {
  p.rect(x,y,4,h,ink);p.rect(x+1,y,2,h-1,wood);p.rect(x+1,y+2,1,h-5,edge);
  for(const v of [y+1,y+h-5])p.rect(x+1,v,2,1,beam);
}
function bricks(p:Pixels,x:number,y:number,w:number,h:number) {
  p.rect(x,y,w,h,'#414758');
  for(let v=y;v<y+h-2;v+=4) for(let u=x+1+((v-y)%8===0?-5:0);u<x+w-1;u+=10) {
    const l=Math.max(u,x+1),span=Math.min(x+w-1,u+9)-l,k=Math.floor(noise(u,v,31)*4);
    p.rect(l,v,span,3,stone[k]);p.rect(l,v,span,1,k>1?'#aeb7b6':'#8995a0');
    if(k===2&&span>4)p.rect(l+1,v+2,2,1,'#687685');
  }
}
function streamer(p:Pixels,x:number,y:number,len:number) {
  p.poly([[x,y],[x+10,y],[x+10,y+len],[x+5,y+len-4],[x,y+len]],deep);
  p.poly([[x+1,y+1],[x+9,y+1],[x+9,y+len-2],[x+5,y+len-5],[x+1,y+len-2]],'#a33740');
  p.rect(x+2,y+1,1,len-5,'#cf5142');
  p.rect(x+7,y+2,1,len-6,'#722438');
  p.rect(x+1,y+2,8,1,'#f6b44f');
  p.stamp(['..o..','.obo.','obobo','.obo.','..o..'],{o:'#ffda76',b:'#d59074'},x+3,y+5);
}
function herbBox(p:Pixels,x:number,y:number,w:number) {
  timber(p,x,y,w,5);
  for(let i=1;i<w-2;i+=2) {
    const up=Math.floor(noise(x+i,y,7)*4);
    p.rect(x+i,y-2-up,3,3+up,'#205343');
    p.rect(x+i-1,y-2-up,3,2,'#51ad47');
    p.rect(x+i,y-3-up,1,2,'#9bd65d');
    if(up!==1) p.rect(x+i,y-3-up,2,2,up===2?'#fff5da':'#f6b44f');
  }
}
function inn(p:Pixels,house:HTMLCanvasElement) {
  const c=p.ctx;c.drawImage(house,0,0);
  const pane=c.getImageData(0,0,70,114);
  for(let i=0;i<pane.data.length;i+=4) {
    const b=pane.data[i+2];
    if(pane.data[i]===0 && (b===220 || b===249)) pane.data.set(b===249?[255,218,118]:[230,117,71],i);
  }
  c.putImageData(pane,0,0);
  // The upper gable is still the atlas cottage. The porch marks the inn at a distance.
  herbBox(p,26,72,18);herbBox(p,43,105,15);
  post(p,9,84,28);post(p,36,84,28);
  p.rect(7,79,33,12,deep);
  for(let i=0;i<6;i++){
    const a=9+i*5,red=i%2===0;
    p.rect(a,80,5,9,red?'#a33740':'#daba8d');
    p.rect(a,81,4,6,red?'#cf5142':'#ffedbf');
    p.rect(a+1,82,2,3,red?'#e67547':'#fff5da');
    p.rect(a,87,5,1,red?'#f6b44f':'#fff5da');
    p.rect(a+1,89,3,2,red?'#722438':'#b99670');
  }
  timber(p,6,76,35);
  timber(p,43,77,27);
  p.rect(51,80,1,4,deep);p.rect(64,80,1,4,deep);
  p.rect(48,83,20,10,deep);p.rect(49,84,18,8,'#633634');p.rect(50,85,16,6,'#7c4036');
  p.oval(57,88,6,2,'#f6b44f');
  for(let x=54;x<62;x+=3) p.line(x,87,x+1,88,'#fff5da');
  p.rect(53,90,10,1,'#c78054');
  p.rect(17,110,16,2,'#775140');p.rect(16,112,18,1,edge);
  for(const x of [3,60]) {
    p.rect(x,107,6,6,beam);p.rect(x-1,106,8,3,wood);p.rect(x,109,4,2,'#cf5142');
    herbBox(p,x-1,103,8);
  }
}
function watch(p:Pixels,house:HTMLCanvasElement) {
  bricks(p,13,70,44,43);
  // Reuse the beams and entrance at native resolution. Masonry occupies the wider base.
  p.ctx.drawImage(house,14,81,22,32,24,81,22,32);
  for(const x of [14,52])post(p,x,66,46);
  for(const x of [19,47]) {
    p.rect(x,83,4,13,'#414758');p.rect(x+1,84,2,10,ink);p.rect(x,96,4,1,'#cccfbf');
  }
  for(const d of [1,-1]) {
    for(let v=0;v<4;v++)p.line(35+d*(25-v),67,35+d*(16-v),80,[ink,beam,wood,edge][v]);
  }
  p.rect(10,38,50,23,'#49303c');p.rect(12,41,46,18,'#284758');
  p.rect(12,48,46,9,'#407787');p.rect(12,54,46,3,'#59909b');
  for(const x of [9,21,45,57])post(p,x,34,29);
  p.rect(34,38,2,8,ink);p.rect(33,43,4,5,'#c78054');
  p.poly([[31,46],[39,46],[41,54],[29,54]],'#906043');
  p.rect(32,46,6,6,'#f6b44f');p.rect(33,46,2,5,'#fff5da');
  p.rect(29,51,12,3,'#f6b44f');p.rect(30,52,8,1,'#ffda76');p.rect(34,54,2,2,deep);
  timber(p,5,62,60,7);timber(p,5,55,60);
  for(let x=6;x<64;x+=6) post(p,x,54,11);
  for(const x of [10,50])streamer(p,x,57,22);
  // Taper each row of slate into the cap. A one-pixel lip separates the courses.
  for(let row=0;row<7;row++){
    const half=row*4+5,y=10+row*4;
    for(let v=0;v<5;v++){
      const x=35-half-v,w=(half+v)*2;
      p.rect(x,y+v,w,1,'#142533');
      if(v===4) continue;
      p.rect(x+2,y+v,half+v-2,1,roof[v?2:3]);
      p.rect(35,y+v,half+v-2,1,roof[v?1:2]);
      for(let u=35-row%2*3;u>x+2;u-=6) {
        p.rect(u,y+v,1,1,roof[1]);p.rect(69-u,y+v,1,1,roof[0]);
      }
    }
  }
  timber(p,1,38,68,5);
  p.rect(33,1,4,10,ink);p.rect(34,2,2,9,edge);p.rect(32,9,6,3,beam);
  p.poly([[36,1],[44,3],[54,1],[51,6],[54,9],[44,11],[36,9]],'#722438');
  p.poly([[36,1],[44,3],[53,1],[49,6],[42,7],[36,6]],'#cf5142');p.rect(37,3,4,1,'#ffda76');
  for(let i=0;i<2;i++) timber(p,21-i,110+i*2,28+i*2,3);
}
function granary(p:Pixels,house:HTMLCanvasElement) {
  // A low barn leaves the southern path visible when the player is in the square.
  p.ctx.drawImage(house,3,78,64,34,3,77,64,34);
  p.rect(5,81,60,28,beam);
  for(let i=6;i<64;i+=4) {
    p.rect(i,82,3,26,wood);p.rect(i,83,1,23,edge);
    p.rect(i,85+Math.floor(noise(i,3,7)*18),1,5,beam);
  }
  for(const x of [4,20,46,62])post(p,x,80,33);
  timber(p,3,107,64,4);
  p.rect(23,88,24,24,deep);
  for(const x of [24,35]) {
    p.rect(x,89,10,21,'#775140');
    for(let u=x+2;u<x+9;u+=3)p.rect(u,90,1,18,'#503332');
    timber(p,x-1,90,12,3);timber(p,x-1,106,12,3);
    p.line(x,105,x+9,94,'#906043');p.line(x,104,x+9,93,'#c78054');
    p.rect(x+4,99,3,2,'#f6b44f');
  }
  for(let y=0;y<34;y++) {
    const w=Math.min(34,19+Math.floor(y/2));
    p.rect(35-w,y+49,w*2,1,deep);
    p.rect(36-w,y+49,w*2-2,1,['#906043','#c78054','#b99670','#daba8d'][y>31?0:y%8>5?1:y>20?2:3]);
    for(let u=37-w;u<34+w;u+=2) {
      const n=noise(u,Math.floor(y/5),17);
      if(n<.3)p.rect(u,49+y,1,1,y<16?'#e4c79b':'#b99670');
      if(n>.8)p.rect(u,49+y,1,1,y<23?'#ad8c67':'#97785e');
    }
  }
  timber(p,13,46,44,5);
  for(const x of [19,32,48]) {
    p.line(x,50,x-3,82,beam);p.line(x+1,50,x-2,82,edge);
  }
  p.rect(25,60,20,19,deep);p.rect(26,61,18,17,wood);p.rect(28,63,14,13,ink);
  for(let x=29;x<=40;x+=4)p.rect(x,62,2,14,beam);
  for(let i=0;i<3;i++){
    const y=77-i*3;p.oval(34+i*2,y,6,2,'#daba8d');p.rect(31+i*2,y-1,4,1,'#ffda76');
  }
  timber(p,23,78,24);timber(p,23,58,24);
  for(const x of [1,49,54]) {
    const y=x===54?103:108;
    p.rect(x,y-4,14,8,deep);p.rect(x+1,y-4,12,7,'#c78054');
    p.rect(x+1,y-4,12,4,'#f6b44f');p.rect(x+2,y-4,7,1,'#ffda76');
    p.rect(x+3,y-4,1,7,beam);p.rect(x+10,y-4,1,7,beam);
  }
}
function mill(p:Pixels,house:HTMLCanvasElement) {
  // A raised stone foundation, a timber drying loft and the sack hoist.
  bricks(p,6,70,58,43);
  p.ctx.drawImage(house,14,81,22,32,13,81,22,32);
  for(const x of [6,34,59])post(p,x,74,38);
  for(const x of [39,53]) {
    p.rect(x,85,5,12,'#33434d');p.rect(x+1,85,2,9,ink);
    p.rect(x-1,96,7,2,'#aeb7b6');
  }
  p.rect(6,50,58,26,deep);
  for(let x=7;x<62;x+=4) {
    p.rect(x,52,3,22,beam);p.rect(x,53,2,19,noise(x,0,8)<.6?wood:'#af6145');
  }
  for(let i=0;i<5;i++) for(const x of [9,48]) {
    p.rect(x,56+i*3,12,2,ink);p.rect(x+1,58+i*3,11,1,edge);
  }
  for(const x of [6,22,44,60])post(p,x,48,29);
  p.rect(26,53,18,23,deep);p.rect(28,55,14,20,'#423043');
  p.rect(29,56,12,10,'#f6b44f');p.rect(30,57,10,7,'#ffda76');
  p.rect(34,55,2,10,wood);p.rect(28,60,14,1,wood);
  for(const x of [26,38]) post(p,x,67,10);
  timber(p,23,66,23,4);timber(p,2,74,66,6);
  // Irregular weathered copper shingles.
  const green=['#284758','#205343','#318044','#407787','#77b8b3'];
  for(let row=0;row<7;row++) {
    const y=19+row*4,w=20+row*2;
    for(let v=0;v<5;v++) {
      const left=35-w-Math.floor(v/2);
      p.rect(left,y+v,70-2*left,1,ink);
      if(v===4) continue;
      p.rect(left+1,y+v,68-2*left,1,green[v===0?4:v===3?1:3]);
      for(let x=left+3;x<68-left;x+=6) {
        p.rect(x,y+v,1,1,green[0]);
        if(noise(x,row,32)>.73) p.rect(x+1,y+v,4,1,green[v?1:2]);
      }
    }
  }
  timber(p,13,16,44);timber(p,1,47,68,6);
  // Hoist and roof of the projecting winch.
  for(let i=0;i<20;i++) {
    const y=i+24,x=35-Math.floor(i*.8);
    p.rect(x,y,71-2*x,1,i%4?wood:beam);
  }
  for(const d of [-1,1]) for(let i=0;i<6;i++)
    p.line(35,20+i,35+d*20,44+i,[ink,green[4],green[3],green[0],edge,deep][i]);
  p.oval(35,40,7,7,deep);p.oval(35,40,6,6,'#97785e');p.oval(35,40,4,4,beam);
  for(const dx of [-1,1]) p.line(35-4*dx,36,35+4*dx,44,'#e4c79b');
  p.oval(35,40,2,2,deep);p.rect(34,39,2,2,'#ffda76');
  for(let i=0;i<3;i++) p.line(48+i,89,61+i,76,[deep,edge,beam][i]);
  timber(p,43,76,27);
  p.rect(63,80,2,15,beam);p.rect(63,81,1,13,'#e4c79b');
  p.rect(61,91,6,6,deep);p.rect(62,92,4,5,'#e4c79b');p.rect(61,95,6,2,wood);
  p.oval(62,102,7,7,deep);p.oval(62,102,6,6,'#daba8d');p.oval(61,101,4,4,'#ffedbf');
  p.line(58,103,63,99,'#c78054');p.rect(60,100,1,4,'#97785e');
  herbBox(p,38,104,16);
  p.rect(11,110,25,3,'#775140');p.rect(12,110,23,1,'#d59074');
}

export function hamletBuilding(house:HTMLCanvasElement,kind:'inn'|'watch'|'granary'|'mill') {
  const p=new Pixels(70,114);
  ({inn,watch,granary,mill})[kind](p,house);
  return inkCanvas(p.canvas);
}
