import type {boatman,millrace,quarry} from '../contracts/wayfarer-puzzles';
import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';
import {canalBoat} from './landmarks';
import {clueArt} from './clue-art';

const soot='#1e2131',dark='#302336',brass='#f6b44f',wood='#914b39',pale='#ffedbf',light='#d59074';

export function channelTile(puzzle:ReturnType<typeof millrace>,i:number) {
  const p=new Pixels(20,20),wet=puzzle.flow.includes(i);
  const pipe=puzzle.pipes[i],rock=wet?'#6895a0':'#97785e';
  p.rect(0,0,20,20,'#423043');
  p.rect(1,1,18,18,rock);p.rect(1,1,18,1,wet?'#9dd6ce':'#daba8d');
  for(const [x,y] of [[2,3],[16,3],[2,16],[16,16]]) p.rect(x,y,2,1,'#514352');
  const groove=(radius:number,color:string)=>{
    const start=10-radius,d=2*radius;
    p.rect(start,start,d,d,color);
    if(pipe&1) p.rect(start,0,d,10,color);
    if(pipe&2) p.rect(10,start,10,d,color);
    if(pipe&4) p.rect(start,10,d,10,color);
    if(pipe&8) p.rect(0,start,10,d,color);
  };
  groove(5,dark);groove(4,wet?'#215371':'#503332');groove(3,wet?'#4dabb8':'#695456');
  if(wet) {
    p.rect(8,8,3,1,'#c2e4d1');
    if(pipe&1) p.rect(8,2,1,3,'#9dd6ce');
    if(pipe&2) p.rect(15,8,3,1,'#c2e4d1');
    if(pipe&4) p.rect(8,14,1,3,'#9dd6ce');
    if(pipe&8) p.rect(2,8,3,1,'#c2e4d1');
  }
  if(i===puzzle.inlet||i===puzzle.outlet) {
    const a=i===puzzle.inlet?0:14;
    p.poly([[a,5],[a+6,10],[a,15]],'#492929');p.poly([[a,6],[a+5,10],[a,14]],brass);
    p.rect(a,9,3,1,pale);
  }
  return inkCanvas(p.canvas);
}

function cart(p:Pixels,x:number,y:number) {
  p.rect(x-5,y-4,10,7,dark);p.rect(x-4,y-3,8,5,wood);
  p.rect(x-4,y-3,8,2,light);p.rect(x-2,y,4,1,'#f39030');
  for(const dx of [-3,3]) {p.oval(x+dx,y+3,2,2,soot);p.rect(x+dx,y+3,1,1,pale);}
  p.rect(x-3,y-5,6,2,brass);p.rect(x-2,y-5,3,1,pale);
}
function ore(p:Pixels,x:number,y:number) {
  p.poly([[x,y-5],[x-4,y],[x,y+5],[x+4,y]],'#407787');
  p.poly([[x,y-4],[x-3,y],[x,y+3],[x+3,y]],'#77b8b3');
  p.line(x-2,y,x,y-3,'#c2e4d1');p.rect(x-1,y-1,2,2,'#fff5da');
}
export function rails(v:ReturnType<typeof quarry>) {
  const p=new Pixels(66,66);p.rect(0,0,66,66,soot);
  for(let i=0;i<25;i++){
    const x=i%5*13,y=Math.floor(i/5)*13;
    for(const dy of [3,9]) p.rect(x,y+dy,13,1,'#536172');
    for(const dx of [3,9]) p.rect(x+dx,y,1,13,'#536172');
    if(v.rocks.includes(i)) {
      p.rect(x+1,y+1,12,11,'#414758');p.rect(x+2,y+2,10,8,'#687685');
      p.rect(x+2,y+2,9,1,'#aeb7b6');p.line(x+7,y+4,x+3,y+8,'#536172');
    }
    if(i===v.home) {
      p.rect(x+1,y+1,12,12,brass);p.rect(x+2,y+2,10,10,'#633634');
      p.rect(x+4,y+4,6,6,light);p.rect(x+5,y+5,4,4,'#722438');
    }
    const gem=v.gems.indexOf(i);
    if(gem!==-1&&!(v.load>>gem&1)) ore(p,x+6,y+6);
    if(i===v.tile) cart(p,x+6,y+6);
  }
  return inkCanvas(p.canvas);
}

export function boatDiagram(v:ReturnType<typeof boatman>) {
  const p=new Pixels(84,48);
  p.rect(0,0,84,48,'#215371');p.rect(0,12,84,32,'#23698b');
  for(let j=1;j<11;j++) p.rect(j*17%69,j*11%43,7+j%3,1,'#4dabb8');
  for(const x of [0,70]) {
    p.rect(x,2,14,44,'#633634');p.rect(x,1,14,2,light);
    for(let y=4;y<44;y+=4){p.rect(x,y,14,3,'#906043');p.rect(x,y,14,1,'#c78054');}
  }
  const right=v.mask&1;
  const boat=canalBoat(0);
  p.ctx.drawImage(boat,right?33:10,11,41,26);
  for(let i=1;i<=3;i++) {
    const x=v.mask>>i&1?77:7,y=1+11*i;
    p.oval(x,y,5,5,dark);p.oval(x,y,4,4,[brass,'#d7adac','#70c34e'][v.chain.indexOf(v.cargo[i-1])]);
    for(let n=0;n<i;n++) p.rect(x-i+1+n*2,y-1,1,3,soot);
  }
  return inkCanvas(p.canvas);
}

export function wayfarerDevice(kind:'millrace'|'boatman'|'quarry'|'tracks',done:boolean) {
  const p=new Pixels(32,28);
  p.oval(16,25,14,2,soot);
  if(kind==='millrace') {
    p.rect(3,21,26,4,wood);p.rect(4,21,24,1,light);
    for(const x of [7,22]) {p.rect(x,1,3,23,dark);p.rect(x+1,2,1,20,light);}
    p.oval(16,12,11,11,dark);p.oval(16,12,10,10,light);p.oval(16,12,8,8,'#633634');
    for(const [u,v] of [[8,0],[0,8],[6,6],[-6,6]]) p.line(16-u,12-v,16+u,12+v,done?'#9dd6ce':'#c78054');
    p.oval(16,12,3,3,dark);p.oval(16,12,2,2,brass);
    if(done) p.rect(4,23,24,2,'#4dabb8');
  }
  if(kind==='quarry') {
    for(const y of [20,24]) p.rect(1,y,30,2,'#8995a0');
    p.rect(4,10,23,11,soot);p.rect(5,11,21,8,wood);p.rect(5,11,21,2,light);
    for(const x of [9,22]) {p.oval(x,21,4,4,soot);p.oval(x,21,2,2,'#aeb7b6');}
    for(const x of [6,24]) p.rect(x,10,1,10,brass);
    if(done) for(const x of [9,16,22]) ore(p,x,x===16?6:8);
  }
  if(kind==='tracks'||kind==='boatman') {
    p.ctx.drawImage(clueArt(kind==='tracks'?'trail':'rope'),4,1);
    if(kind==='tracks') {
      p.rect(4,22,23,2,'#405e50');p.line(8,22,5,17,'#a4b66f');
      p.line(21,23,25,18,'#91a864');
    } else {
      p.rect(21,3,3,21,dark);p.rect(22,2,1,20,light);
      p.poly([[22,3],[31,6],[22,10]],done?'#70c34e':'#cf5142');
    }
    if(done) {p.line(9,12,13,16,pale);p.line(13,16,19,8,pale);}
  }
  return inkCanvas(p.canvas);
}
