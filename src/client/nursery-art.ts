import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';

// A leaded roof picks up the sky. Inside the shaded wall the same colours
// run darker, so the plants read through the panes at native resolution.
const iron='#223343',night='#231927',cedar='#633634',clay='#b45f41',brass='#e89963';
const green='#1e5144',leaf='#3d8746',lime='#95bc4d',reed='#2c646a',glass='#4c9999',sky='#9dd6ce';
const silver='#cff0dd',white='#fff5da',gold='#ffda76',pink='#dc6554',red='#943750';

function posy(p:Pixels,x:number,y:number,i:number) {
  p.rect(x,y-7,1,7,green);p.rect(x-2,y-4,2,2,leaf);p.rect(x+1,y-3,2,2,lime);
  const c=[white,pink,'#ffa648',white][i%4];
  p.rect(x-2,y-8,5,3,i%2?red:green);p.rect(x-1,y-9,3,5,c);
  p.rect(x-2,y-8,5,2,c);p.rect(x,y-7,1,2,i%2?white:'#d07835');
}
function bower(p:Pixels,x:number,y:number,i:number) {
  for(const [dx,dy,r] of [[-4,0,3],[4,0,3],[-1,-2,4],[2,-3,3]]) {
    p.oval(x+dx,y+dy,r,3,green);p.oval(x+dx-1,y+dy-1,r-1,2,leaf);
    p.rect(x+dx-1,y+dy-3,2,1,lime);
  }
  posy(p,x-2,y,i);posy(p,x+3,y+2,i+1);
}
function pane(p:Pixels,x:number,y:number,h:number,i:number) {
  p.rect(x,y,10,h,reed);p.rect(x+1,y,9,h-4,glass);
  p.rect(x+1,y+2,9,3,sky);p.rect(x+1,y+5,7,2,sky);
  if(i%2)p.line(x+2,y+8,x+7,y+3,silver);
  else p.line(x+5,y+6,x+8,y+3,silver);
  p.rect(x+1,y+8,1,4,sky);
  bower(p,x+5,y+h-2,i);p.rect(x,y,1,h,iron);p.rect(x+1,y,1,h,'#567e70');
}
function roof(p:Pixels,x:number) {
  p.poly([[x-2,33],[x+4,17],[x+27,17],[x+31,33]],night);
  p.poly([[x,31],[x+5,18],[x+26,18],[x+29,31]],glass);
  p.poly([[x+7,19],[x+18,19],[x+6,30],[x+2,30]],sky);
  p.line(x+2,29,x+11,20,silver);p.line(x+9,30,x+18,21,silver);
  for(const dx of [0,8,16,24]){
    p.line(x+4+dx,18,x+dx,31,iron);p.line(x+5+dx,18,x+dx+1,31,reed);
    p.rect(x+dx+1,30,2,1,brass);
  }
  p.rect(x+2,24,25,1,reed);p.rect(x+3,17,26,2,iron);p.rect(x+4,17,23,1,brass);
  p.rect(x-2,31,30,4,iron);p.rect(x-1,31,29,1,brass);p.rect(x,32,26,1,green);
}
export function glasshouse() {
  const p=new Pixels(82,66);
  p.oval(41,60,39,4,iron);p.rect(4,31,74,29,night);
  p.rect(5,53,72,6,cedar);p.rect(5,54,72,2,clay);
  for(let i=0;i<8;i++)p.rect(6+9*i,56,6,2,clay);
  for(const x of [5,55]) {
    for(let i=0;i<2;i++)pane(p,x+i*10,34,18,i);
    p.rect(x,41,21,1,iron);p.rect(x,52,21,2,iron);p.rect(x,52,20,1,brass);
    p.rect(x+20,31,2,22,iron);
    roof(p,x-1);
  }
  // A taller central bay with peaked glass and a brass sun.
  p.poly([[18,34],[41,6],[64,34],[59,34],[59,61],[23,61],[23,34]],night);
  p.rect(25,32,32,27,green);p.rect(26,33,30,17,glass);
  p.poly([[23,31],[41,10],[59,31]],sky);
  p.poly([[41,10],[59,31],[41,31]],glass);
  for(const x of [28,34,41,48,54]){
    const top=11+Math.round(Math.abs(41-x)*1.15);
    p.line(x,top,x,31,reed);
  }
  p.rect(24,29,34,1,reed);p.rect(31,22,20,1,reed);
  for(const s of [-1,1]){
    const x=41+s*21;
    p.line(41,8,x,33,cedar);p.line(41,7,x,32,brass);p.line(41,10,x-2*s,33,reed);
    p.rect(x-1,31,3,3,night);p.rect(x,31,1,1,gold);
    p.rect(40+s*18,31,3,28,iron);p.rect(40+s*18,33,1,25,brass);
  }
  p.rect(40,3,3,6,iron);p.oval(41,4,2,2,cedar);p.rect(40,2,3,3,brass);p.rect(40,2,1,1,white);
  p.oval(41,23,6,6,iron);p.oval(41,23,5,5,brass);p.oval(41,23,4,4,green);
  p.rect(37,22,9,3,gold);p.rect(40,19,3,9,gold);p.rect(40,22,3,3,white);
  p.rect(23,31,36,3,iron);p.rect(24,31,34,1,brass);
  // Double doors, slim windows and a pale stone step.
  for(const x of [26,49]) {
    p.rect(x,35,7,18,reed);p.rect(x+1,36,5,8,sky);
    p.rect(x,40,7,1,iron);p.rect(x+3,35,1,18,iron);p.rect(x,54,7,4,clay);
  }
  p.oval(41,41,10,8,night);p.oval(41,41,8,7,clay);p.oval(41,41,7,6,gold);
  p.rect(31,41,21,20,night);p.rect(33,41,17,18,cedar);
  for(const x of [34,42]){
    p.rect(x,42,7,16,clay);p.rect(x+1,42,5,8,'#f9a344');
    p.rect(x+1,42,5,5,gold);p.rect(x+2,42,2,2,white);p.rect(x,45,7,1,cedar);
    p.rect(x+1,52,5,5,cedar);p.rect(x+2,53,4,4,clay);
  }
  p.rect(41,34,1,26,iron);p.rect(34,40,15,1,cedar);
  for(const x of [39,42])p.rect(x,50,2,2,gold);
  for(let i=0;i<2;i++){
    p.rect(30-i*3,59+i*2,23+6*i,3,iron);p.rect(31-i*3,59+i*2,21+6*i,1,'#e4c79b');
  }
  for(const [x,i] of [[13,0],[25,1],[57,2],[69,3]]){
    p.rect(x-6,55,13,6,night);p.rect(x-5,56,11,4,clay);p.rect(x-6,55,13,2,brass);
    bower(p,x,54,i);
  }
  return inkCanvas(p.canvas);
}
export function paneClue() {
  const p=new Pixels(42,40);
  p.oval(21,37,19,2,iron);p.rect(3,4,36,32,night);p.rect(5,6,32,28,cedar);
  p.rect(7,7,28,23,reed);p.rect(7,8,28,12,glass);
  for(const x of [10,24]) {
    p.line(x-2,17,x+6,9,sky);p.line(x,17,x+8,9,sky);
    p.rect(x+4,7,1,11,iron);
  }
  p.rect(6,18,29,2,iron);p.rect(20,7,2,23,iron);
  p.rect(4,4,34,2,brass);p.rect(2,29,38,4,night);p.rect(3,29,36,2,brass);
  bower(p,12,28,0);bower(p,30,28,1);
  p.rect(19,24,14,13,cedar);p.rect(20,24,12,12,white);p.rect(23,24,5,2,clay);
  for(const y of [27,29,31])p.rect(22,y,y===31?4:8,1,'#ad8c67');
  p.oval(29,33,2,2,red);p.rect(28,32,2,1,pink);
  return inkCanvas(p.canvas);
}
export function planter(blue:boolean,covered=false) {
  const p=new Pixels(32,29);
  p.oval(16,26,14,2,iron);p.rect(3,23,26,3,cedar);p.rect(4,23,24,1,brass);
  const base=blue?'#245489':cedar,glaze=blue?'#388ab3':clay;
  p.poly([[5,14],[27,14],[24,24],[8,24]],night);
  p.poly([[7,14],[25,14],[23,22],[9,22]],base);p.rect(10,17,11,5,glaze);
  p.oval(16,14,12,4,night);p.oval(16,14,11,3,glaze);p.oval(16,14,9,2,cedar);
  if(covered) {
    p.oval(16,13,12,4,night);p.oval(16,12,11,4,brass);p.oval(16,12,10,3,cedar);
    p.rect(13,7,6,4,night);p.rect(14,7,4,2,gold);
    p.poly([[1,19],[13,20],[21,26],[3,28]],night);p.rect(4,22,8,3,'#333548');p.rect(8,23,1,1,white);
  }else{bower(p,15,13,0);posy(p,20,11,0);}
  for(const x of [10,15,20])p.rect(x,18,2,2,white);
  p.rect(8,16,13,1,blue?sky:brass);
  return inkCanvas(p.canvas);
}
export function flowerBed(i:number) {
  const p=new Pixels(32,18);
  p.oval(16,15,16,3,'#314b49');p.rect(2,13,28,4,cedar);p.rect(2,13,28,1,brass);
  for(const x of [4,25])p.rect(x,14,2,3,clay);
  bower(p,8,11,i);bower(p,23,10,i+1);posy(p,16,13,i+2);
  return inkCanvas(p.canvas);
}
export function pipeValve(shut=false) {
  const p=new Pixels(32,34);
  p.oval(16,31,15,2,iron);p.rect(3,27,26,4,night);p.rect(4,27,24,2,clay);
  p.rect(8,4,8,24,night);p.rect(9,5,6,22,clay);p.rect(10,6,2,21,brass);
  p.rect(10,2,17,8,night);p.rect(11,3,15,6,clay);p.rect(10,4,15,2,brass);
  for(const y of [9,23]){p.rect(6,y,12,4,iron);p.rect(7,y+1,10,2,brass);}
  p.rect(22,2,5,12,night);p.rect(22,3,3,10,brass);
  p.rect(17,9,13,5,iron);p.rect(18,10,11,3,clay);p.rect(19,10,5,2,brass);
  if(!shut)for(let y=14;y<22;y+=3)p.rect(23,y,2,2,'#c2e4d1');
  p.oval(11,18,5,5,iron);p.oval(11,18,4,4,brass);p.oval(11,18,3,3,cedar);
  const x=shut?19:25,y=shut?27:19;
  p.line(11,18,x,y,night);p.line(11,19,x,y+1,night);p.line(11,18,x,y,brass);
  p.rect(x-5,y-2,9,6,night);p.rect(x-4,y-1,7,4,red);p.rect(x-4,y-1,7,2,pink);
  p.rect(x-3,y-1,3,1,gold);return inkCanvas(p.canvas);
}
