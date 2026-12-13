import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';

const ink='#302336',iron='#423043',walnut='#633634',red='#a33740',oak='#af6145',brass='#f6b44f',
  sun='#ffda76',cream='#fff5da',lake='#284758',mist='#77b8b3',aligned='#ffedbf',ground='#1e3542';
const turn=Math.PI*2;
type Train={wheels:{correct:boolean;goal:boolean;reverse:boolean}[];crossed:number;done:boolean};

function cog(p:Pixels,x:number,y:number,r:number,angle:number,ring:string) {
  const point=(a:number,d:number):[number,number]=>[Math.round(x+d*Math.cos(a)),Math.round(y+d*Math.sin(a))];
  for(let i=0;i<8;i++){
    const [u,v]=point(angle+i*turn/8,r);
    p.rect(u-2,v-2,5,5,ink);p.rect(u-1,v-1,3,3,brass);
  }
  p.oval(x,y,r,r,ink);p.oval(x,y,r-1,r-1,ring);
  p.oval(x,y,r-3,r-3,walnut);p.oval(x,y,r-4,r-4,iron);
  for(let i=0;i<4;i++){
    const [u,v]=point(angle+i*turn/4,r-3);
    p.line(x,y,u,v,brass);p.line(x,y-1,u,v-1,i?oak:cream);
  }
  p.oval(x,y,3,3,ink);p.oval(x,y,2,2,sun);
  const [u,v]=point(angle,r-2);p.rect(u-1,v-1,3,3,cream);p.rect(x,y-1,1,1,cream);
}

// The timber shop keeps the village's atlas siding, stilt feet, a copper
// mansard and a brass wind-up key. Its footprint is the kit's existing gate.
export function walkingShop(house:HTMLCanvasElement) {
  const p=new Pixels(72,78);
  p.oval(36,74,33,3,'#514352');
  for(const side of [-1,1]) {
    const x=36+side*24;
    p.rect(x-7,54,12,16,ink);p.rect(x-5,55,8,12,walnut);
    p.rect(x-3,55,3,12,oak);
    p.rect(x-8,69,15,6,ink);p.rect(x-6,70,11,3,brass);
    p.rect(x-5,72,9,1,oak);p.rect(x-4,70,3,1,sun);
    cog(p,x,63,5,.25,sun);
    p.rect(x-4,48,9,9,walnut);
  }
  p.rect(9,31,54,28,ink);p.rect(11,32,50,25,walnut);
  p.ctx.drawImage(house,12,79,46,24,13,33,46,24);
  for(const x of [10,21,47,58]) {
    p.rect(x,32,4,27,ink);p.rect(x+1,32,2,25,oak);p.rect(x+1,34,1,20,brass);
  }
  p.rect(7,55,58,6,ink);p.rect(8,56,56,3,oak);p.rect(10,56,52,1,brass);
  for(const x of [11,21,30,40,49,59])p.rect(x,57,2,2,walnut);
  for(const x of [15,52]) {
    p.rect(x,39,6,13,ink);p.rect(x+1,40,4,9,brass);p.rect(x+1,41,3,7,sun);
    p.rect(x+1,45,4,1,walnut);p.rect(x+2,41,1,3,cream);
  }
  p.rect(50,9,9,22,ink);p.rect(51,10,7,20,walnut);p.rect(52,10,2,18,red);
  p.rect(48,7,13,6,ink);p.rect(49,8,11,3,oak);p.rect(50,8,5,1,brass);
  for(let row=0;row<6;row++) {
    const y=13+row*4,x=17-row*2;
    p.rect(x-2,y,76-2*x,7,ink);
    p.rect(x,y,72-2*x,5,lake);p.rect(x,y+1,72-2*x,1,'#407787');
    for(let u=x+row%2*3;u<70-x;u+=6){
      p.rect(u,y+1,1,4,'#1e3542');p.rect(u+1,y+1,1,3,'#59909b');
    }
    p.rect(x-1,y,2,5,brass);p.rect(71-x,y,2,5,oak);
  }
  p.rect(4,38,64,4,ink);p.rect(6,38,60,2,oak);p.rect(7,38,57,1,brass);
  p.rect(33,4,6,25,ink);p.rect(34,5,4,23,brass);p.rect(34,6,1,16,sun);
  for(const x of [29,43]) {
    p.oval(x,7,7,6,ink);p.oval(x,7,6,5,brass);p.oval(x,6,5,4,sun);
    p.oval(x,7,4,3,ink);p.oval(x,7,2,2,'#59909b');
  }
  p.rect(29,28,14,28,ink);p.rect(30,29,12,26,walnut);p.rect(31,33,9,22,lake);
  p.oval(36,32,12,12,ink);p.oval(36,32,11,11,oak);p.oval(36,32,9,9,walnut);
  cog(p,36,32,7,.36,sun);p.rect(35,42,2,7,brass);
  p.oval(36,49,4,4,ink);p.oval(36,49,3,3,brass);p.rect(35,47,2,2,cream);
  return inkCanvas(p.canvas);
}

// A copper bird on two eccentric pins. Its spring and folded wing stay visible
// when the game renders one still frame for reduced motion.
export function clockBird(p:Pixels,x:number,y:number,beat:number,awake:boolean) {
  const rise=awake && (beat%6<3)?1:0,wing=awake?Math.round(2*Math.sin(turn*beat/12)):0;
  for(const i of [-1,1]) {
    const u=x+i*3,v=u+(rise?1:-1)*i;
    p.line(u,y-6,v,y,ink);p.rect(v-1,y-1,5,2,ink);p.rect(v,y-1,3,1,brass);
  }
  y-=rise;
  p.line(x-5,y-7,x-10,y-16,ink);p.line(x-4,y-7,x-9,y-16,brass);
  for(const side of [-1,1]) {
    p.oval(x-9+side*2,y-15,3,3,ink);p.oval(x-9+side*2,y-15,2,2,sun);
    p.rect(x-10+side*2,y-16,2,2,walnut);
  }
  p.poly([[x-4,y-8],[x-17,y-13+wing],[x-14,y-7],[x-8,y-4],[x-3,y-5]],ink);
  p.line(x-14,y-10+wing,x-6,y-7,brass);p.line(x-13,y-8+wing,x-6,y-6,red);
  p.oval(x,y-8,10,6,ink);p.oval(x+1,y-8,8,5,oak);
  p.oval(x+3,y-9,6,4,brass);p.rect(x+2,y-6,4,1,sun);
  p.oval(x+6,y-13,6,6,ink);p.oval(x+6,y-13,5,5,brass);
  p.rect(x+4,y-17,5,2,sun);p.rect(x+1,y-14,2,2,red);
  p.rect(x+6,y-15,5,5,cream);
  p.rect(x+8,y-14,2,awake && beat!==9?3:1,ink);if(awake)p.rect(x+8,y-14,1,1,'#ffffff');
  p.rect(x+11,y-13,5,3,ink);p.rect(x+12,y-12,4,1,sun);
  p.rect(x+1,y-9,9,2,red);p.rect(x+2,y-9,4,1,'#e67547');
  const w=y-11-wing;
  p.poly([[x-9,w-2],[x-3,w],[x+3,y-10],[x+2,y-6],[x-4,y-5],[x-8,y-7]],ink);
  p.poly([[x-8,w],[x-2,w+1],[x+1,y-9],[x+1,y-7],[x-5,y-6]],lake);
  p.line(x-7,w,x-1,w+2,cream);p.line(x-6,w+2,x-2,y-7,mist);
  p.rect(x,y-9,2,2,sun);
}

export function watchBench(frame=0,awake=false,empty=false) {
  frame%=12;
  const p=new Pixels(32,28);
  p.oval(16,25,15,2,ground);
  for(const x of [4,23]) {
    p.rect(x,17,5,9,ink);p.rect(x+1,18,3,7,oak);p.rect(x+1,22,2,1,brass);
  }
  p.rect(1,14,30,8,ink);p.rect(2,15,28,2,sun);p.rect(2,17,28,4,oak);
  p.rect(4,18,10,3,walnut);p.rect(9,18,2,1,sun);
  p.rect(16,18,12,3,walnut);p.rect(21,18,2,1,sun);
  p.rect(5,2,4,14,ink);p.rect(6,4,2,11,brass);
  p.rect(1,2,11,5,ink);p.rect(2,3,9,3,oak);p.rect(3,3,5,1,sun);
  p.rect(24,9,5,7,ink);p.rect(25,10,3,4,lake);p.rect(26,10,1,2,mist);
  if(empty) {
    p.rect(12,13,10,2,walnut);p.rect(14,12,2,2,brass);p.rect(18,11,2,3,brass);
    return p.canvas;
  }
  const t=awake && frame%6<3?1:0;
  p.oval(17,11-t,6,4,ink);p.oval(17,11-t,5,3,brass);
  p.rect(17,4-t,7,7,ink);p.rect(18,5-t,5,5,sun);
  p.rect(20,7-t,2,awake?2:1,ink);p.rect(23,8-t,3,1,brass);
  p.line(10,8+t,15,11,ink);p.line(13,10-t,17,12-t,cream);
  p.rect(15,12-t,3,1,lake);
  if(awake){p.rect(25,frame%8,1,3,sun);p.rect(24,1+frame%8,3,1,cream);}
  return p.canvas;
}

export function movementDrawing(train:Train,frame:number,p=new Pixels(160,72),bell=false) {
  p.rect(0,0,160,72,ink);p.rect(1,1,158,70,walnut);p.rect(2,2,156,68,brass);p.rect(3,3,154,66,ground);
  for(let u=5;u<158;u+=5) p.rect(u,27,2,1,oak);
  for(let x=7;x<155;x+=9)p.rect(x,24,7,2,iron);
  const y=48;
  for(let i=0;i<4;i++) {
    const x=16+i*32,cross=!!(train.crossed>>i&1);
    for(const s of [-1,1]){
      const a=y+s*8,b=y+(cross?-s:s)*8;
      for(let d=-2;d<=2;d++)p.line(x,a+d,x+32,b+d,Math.abs(d)===2?ink:d===-1?sun:oak);
    }
  }
  for(let i=0;i<5;i++) {
    const state=train.wheels[i-1],x=16+i*32;
    const color=!i?sun:state.correct?aligned:'#e67547';
    cog(p,x,y,9,turn*frame/36*(state?.reverse?-1:1),color);
    if(!i){
      p.rect(10,62,12,3,oak);p.rect(12,61,8,1,sun);continue;
    }
    const sign=state.goal?-1:1,u=x+sign*6;
    p.line(x-6,32,x+6,32,cream);p.line(x-6,33,x+6,33,brass);
    for(let d=0;d<4;d++)p.rect(u-sign*d,32-d,1,1+d*2,cream);
    if(state.correct) {
      p.line(x-3,63,x,66,color);p.line(x,66,x+4,61,color);
      p.line(x-3,62,x,65,color);p.line(x,65,x+4,60,color);
    } else for(const d of [-1,1]){
      p.line(x-3,63-3*d,x+3,63+3*d,color);p.line(x-2,63-3*d,x+4,63+3*d,color);
    }
  }
  const x=train.done?Math.min(136,24+frame*2):26;
  if(bell){
    p.rect(20,7,120,3,oak);p.rect(20,7,120,1,sun);
    for(const center of [58,104]){
      const tilt=train.done?Math.round(Math.sin(frame*.8+(center===58?0:2))*3):0;
      p.rect(center-1,8,3,7,brass);
      p.oval(center+tilt,16,6,5,ink);
      p.oval(center+tilt,16,5,4,brass);
      p.rect(center-5+tilt,16,11,5,oak);
      p.rect(center-4+tilt,14,3,6,sun);
      p.rect(center-7+tilt,20,15,2,brass);
      p.rect(center-1-tilt,22,3,2,cream);
    }
  }else clockBird(p,x,23,frame%12,train.done);
  if(train.done)for(let j=0;j<4;j++){
    const u=x-20-j*9,y=12+(j%2)*4;
    if(u>6){p.rect(u,y-2,1,5,sun);p.rect(u-2,y,5,1,cream);}
  }
  return p.canvas;
}
