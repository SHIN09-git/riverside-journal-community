import type { Direction, Region } from '../../content/seed/regions';
import type { WhiteOpening } from '../contracts/whitebriar';
import type {breadPlacement} from '../world/whitebriar';
import { Pixels, noise, random } from './pixels';
import {watchHouse} from './pass-art';
import {inkCanvas} from './world-ink';
import {clueArt,smallLantern} from './clue-art';

export const isWhiteMap = (id: string) => id === 'whitebriar' || id === 'banner-pass';
const cool = {light:'#8c9aa1', face:'#677683', edge:'#485663', dark:'#323d4c', void:'#222c38'};
const warm = {light:'#e4ba86', face:'#b2815b', edge:'#8f6148', dark:'#644538', void:'#453b32'};
const heath = ['#414a55','#49545d','#4c5860','#535d64'];
const stone = ['#606674','#69727e','#717b86','#75818b'];

export function whiteTerrain(region: Region) {
  const grid = region.grid!, p = new Pixels(grid.width * 16, grid.height * 16);
  for (let j=0; j < grid.height; j++) for (let i=0; i < grid.width; i++) {
    const tile = grid.terrain[j][i], x=i*16, y=j*16;
    const rng = random(region.seed + i * 229 + j * 571);
    const ground = tile==='c' ? stone : heath;
    const field = (Math.sin(x*.014+Math.sin(y*.026)) + Math.cos(y*.023-x*.016))*.19+.5;
    const patch = Math.max(0,Math.min(3,Math.floor((field+noise(i,j,region.seed)*.24)*4)));
    p.rect(x,y,16,16,ground[patch]);
    if (tile==='c') {
      p.rect(x,y,16,16,'#505968');
      for(let row=0;row<2;row++) for(let col=-1;col<2;col++) {
        const start=Math.max(0,col*9+(row ? 5 : 0)), end=Math.min(16,col*9+(row ? 5 : 0)+8);
        if(end<=start) continue;
        const top=y+row*8+1;
        p.rect(x+start,top,end-start,7,stone[Math.floor(rng()*4)]);
        p.rect(x+start,top,end-start,1,'#89929a');
      }
    } else {
      for(let sy=0;sy<16;sy+=2) for(let sx=0;sx<16;sx+=2) {
        const v=(Math.sin((x+sx)*.014+Math.sin((y+sy)*.026)) + Math.cos((y+sy)*.023-(x+sx)*.016))*.19+.5;
        const shade=Math.max(0,Math.min(3,Math.floor((v+rng()*.15)*4)));
        p.rect(x+sx,y+sy,2,2,ground[shade]);
      }
      for(let k=0;k<3;k++) {
        const at=x+2+rng()*13, top=y+2+rng()*13;
        p.rect(at,top,2+rng()*3,1,ground[(patch+3)%4]);
        if(tile==='g' && rng()<.4) p.rect(at+1,top-2,1,2,ground[(patch+3)%4]);
      }
    }
  }
  for (let i=0;i<30;i++) {
    masonry(p,i*16,60,16,17, i % 5 === 0 ? 4 : 0);
    masonry(p,i*16,285,16,22, i % 4 === 0 ? 5 : 0);
  }
  for(let j=4;j<=17;j++) if(j<11 || j>13)
    masonry(p,364,j*16-4,21,19,j%3*2);
  for(const [x,y] of [[62,103],[101,259],[196,129],[223,270],[276,99],[328,257],[416,156]]) {
    p.oval(x,y,10,4,'#414750');
    p.poly([[x-9,y-2],[x-7,y-8],[x+2,y-11],[x+8,y-6],[x+10,y+1],[x-5,y+2]],'#68747e');
    p.line(x-6,y-7,x+2,y-10,'#8c99a0');
  }
  for(const [x,y] of [[151,134],[168,256],[308,147],[321,254]]) masonry(p,x,y,12,19,2);
  return p.canvas;
}

function masonry(p: Pixels, x:number, y:number, w:number, h:number, shift:number) {
  p.rect(x,y,w,h,cool.edge);
  p.rect(x,y,w,3,cool.light);
  for(let j=3;j<h-2;j+=5) {
    p.rect(x+1,y+j,w-2,3,cool.face);
    p.rect(x+((j*3+shift) % (w-4))+2,y+j,1,3,cool.dark);
  }
  p.rect(x,y+h-2,w,2,cool.dark);
}

function wagon(blocked: boolean) {
  const p=new Pixels(59,36);
  p.oval(29,32,27,3,'#564a37');
  p.rect(3,24,53,2,'#46372d');p.rect(28,24,28,1,'#927353');
  p.rect(8,13,34,13,'#62452f');p.rect(10,16,32,8,'#996f48');
  p.poly([[6,15],[9,7],[16,3],[36,3],[44,8],[45,16]],'#554b3b');
  p.poly([[8,14],[11,7],[17,4],[35,4],[41,7],[44,14]],'#bc9e72');
  p.rect(16,5,21,3,'#e3c594');p.rect(9,13,34,1,'#e3c594');
  for(const x of [18,31,41]) p.line(x,5,x+1,14,'#8e7358');
  for(const x of [14,37]) {
    p.oval(x,26,7,7,'#46392d');p.oval(x,26,5,5,'#987449');p.oval(x,26,4,4,'#624a37');
    p.rect(x-4,26,9,1,'#ad8857');p.rect(x,22,1,9,'#ad8857');p.rect(x-1,25,3,3,'#c49b65');
  }
  if(blocked) {
    p.line(45,31,56,20,'#61402d');p.line(45,29,56,19,'#a3774d');
    p.line(45,20,55,27,'#8e6340');p.rect(53,15,5,2,'#bd7154');
  }
  return p.canvas;
}

export function loadedBreadCrate() {
  const p = new Pixels(19,15);
  p.rect(0,3,19,11,'#674735'); p.rect(1,4,17,8,'#b78e60');
  p.rect(0,2,19,3,'#d6ab78'); p.rect(1,8,16,1,'#97714f');
  p.rect(3,1,2,13,'#805c47'); p.rect(14,1,2,13,'#805c47');
  p.rect(4,1,1,12,'#e2c38f'); p.rect(15,1,1,12,'#e2c38f');
  p.rect(9,4,5,6,'#fff0c3'); p.rect(10,5,1,1,'#ab5740'); p.rect(10,7,3,1,'#9c7d5b');
  return p.canvas;
}

type BreadPlacement=ReturnType<typeof breadPlacement>;
function loaf(p:Pixels,x:number,y:number) {
  p.oval(x,y,4,2,'#865233');
  p.oval(x,y-1,3,2,'#ca8d54');
  p.line(x-2,y-2,x-1,y-1,'#f5c17c');
  p.line(x,y-2,x+1,y-1,'#f5c17c');
}
export function breadDisplay(placement:BreadPlacement) {
  const p=new Pixels(32,28);
  p.oval(16,25,14,2,'#53463b');
  for(const x of [5,24]) {
    p.rect(x,7,4,18,'#513730');
    p.rect(x+1,7,1,16,'#a3704d');
  }
  p.rect(4,19,24,3,'#5d4031');
  p.rect(5,19,22,1,'#b17b51');
  p.poly([[3,13],[26,13],[30,17],[2,18],[2,15]],'#584033');
  p.rect(3,14,24,2,'#cb9360');
  p.rect(3,16,26,1,'#a7704b');
  if(placement==='shelf') {
    loaf(p,8,13);loaf(p,16,12);loaf(p,23,13);
    p.rect(4,16,21,1,'#ebc486');
  }
  if(placement==='packed') p.ctx.drawImage(loadedBreadCrate(),7,1);
  return p.canvas;
}

export function breadAtInn(shared:boolean) {
  const p=new Pixels(23,16);
  p.oval(11,14,11,2,'#644c37');
  p.poly([[2,6],[20,6],[19,12],[15,14],[6,13]],'#755240');
  p.rect(4,7,15,2,'#c59767');
  for(const x of [5,8,11,14,17]) p.line(x,9,x+1,12,'#ad7a53');
  loaf(p,7,6);
  if(!shared) {loaf(p,12,4);loaf(p,16,6);}
  return p.canvas;
}

export function packDonkey(sack:CanvasImageSource,left:number,right:number) {
  const p=new Pixels(38,31),tilt=Math.sign(left-right);
  p.oval(19,28,15,2,'#584f40');
  for(const x of [11,15,24,28]) {
    p.rect(x,19,3,9,warm.dark);p.rect(x,26,3,2,warm.void);
  }
  p.poly([[7,11],[12,9],[25,10],[28,7],[32,9],[29,16],[26,21],[10,21]],'#867967');
  p.line(8,12,5,20,warm.dark);p.rect(4,19,3,4,warm.dark);
  p.poly([[26,10],[27,4],[30,2],[33,7],[36,11],[35,14],[31,14]],'#a69a80');
  p.rect(27,0,2,6,warm.dark);p.rect(31,0,2,6,warm.face);p.rect(32,7,1,2,warm.void);
  p.rect(33,11,3,2,'#dac5a1');p.rect(12,10,13,5,'#6e493b');p.rect(13,10,11,2,'#ba8957');
  if(left) p.ctx.drawImage(sack,8,8+tilt*2,12,14);
  if(right) p.ctx.drawImage(sack,18,8-tilt*2,12,14);
  return p.canvas;
}

export function whitePlace(id: string, gateOpen: boolean, finished: boolean) {
  if (id==='wagon') return wagon(!finished);
  if (id==='bread-shelf') return breadDisplay('shelf');
  if(id==='pass-crank') return clueArt('winch');
  if(id==='pass-signal') return clueArt('bell');
  if(id==='watch-signals') {
    const p=new Pixels(34,34);
    p.oval(17,31,16,3,cool.dark);
    p.rect(2,26,29,5,cool.void);p.rect(3,27,27,3,cool.face);p.rect(4,26,26,1,'#aeb7b6');
    for(const x of [11,23]) p.rect(x,27,1,3,cool.edge);
    p.rect(7,2,4,24,'#423043');p.rect(8,2,2,24,'#af6145');p.rect(8,3,1,18,'#e9a881');
    p.rect(6,1,6,3,'#633634');p.rect(7,1,4,2,'#ffda76');
    p.poly([[11,4],[18,3],[23,5],[29,4],[23,10],[27,12],[18,12],[11,14]],'#722438');
    p.poly([[11,5],[17,4],[22,6],[26,5],[21,10],[16,10],[11,13]],'#cf5142');
    p.line(12,7,17,6,'#ffda76');p.rect(17,7,3,1,'#ffda76');p.rect(18,6,1,3,'#ffedbf');
    p.rect(5,22,23,4,'#503332');p.rect(4,22,24,1,'#d59074');
    p.rect(10,15,15,2,'#633634');p.rect(11,15,14,1,'#b67257');
    p.rect(13,16,1,7,'#ad8c67');p.rect(18,16,1,7,'#ad8c67');
    p.rect(15,18,1,3,'#ffebac');p.rect(16,19,1,1,'#fff5da');
    if(finished) smallLantern(p,25,19);
    else {
      p.rect(20,15,10,1,'#302336');p.rect(21,16,8,6,'#503332');
      p.rect(22,16,6,5,'#97785e');p.rect(23,17,3,3,'#e4c79b');p.rect(20,22,10,1,'#302336');
    }
    return inkCanvas(p.canvas);
  }
  if (id==='bread-rest') {
    const p=new Pixels(30,18);
    p.rect(2,11,26,4,warm.edge);p.rect(3,10,24,2,warm.light);
    p.rect(4,15,3,3,warm.dark);p.rect(23,15,3,3,warm.dark);
    if(!finished) {loaf(p,11,8);loaf(p,18,8);}
    return p.canvas;
  }
  if(id==='pass-screen') {
    const p=new Pixels(26,24);
    p.oval(13,21,12,2,cool.dark);p.rect(2,20,22,2,cool.light);
    if(gateOpen) {
      const height=finished?4:17;
      for(let i=0;i<4;i++) {
        const x=4+5*i,y=21-height+(i%2);
        p.rect(x,y,5,21-y,warm.dark);p.rect(x+1,y,3,20-y,warm.face);
        p.rect(x+1,y,3,2,warm.light);
      }
      p.rect(3,finished?18:13,20,2,cool.edge);
    } else {
      p.rect(2,18,22,5,cool.void);p.rect(3,18,20,3,warm.face);
      p.rect(4,18,18,1,warm.light);
      for(const x of [6,16]){p.rect(x,16,3,6,cool.dark);p.rect(x,16,2,3,cool.light);}
      p.line(9,19,13,16,'#ffedbf');p.line(13,16,15,19,'#ffedbf');
    }
    return p.canvas;
  }
  if(id==='reading-desk' || id==='letter') {
    const p=new Pixels(24,23);
    p.oval(12,20,10,2,cool.dark);
    const dy=id==='letter'?5:0;
    p.rect(5,12+dy,3,9-dy,warm.dark);p.rect(17,12+dy,3,9-dy,warm.dark);
    p.poly([[2,13+dy],[5,5+dy],[20,5+dy],[22,14+dy]],warm.edge);
    p.poly([[4,12+dy],[6,6+dy],[19,6+dy],[20,12+dy]],'#e6d4a1');
    if(id==='letter') {p.line(6,12,12,16,warm.face);p.line(12,16,18,12,warm.face);p.rect(11,15,3,2,'#9c4f42');}
    else {p.rect(12,6,1,7,warm.face);for(const x of [6,14]) for(const y of [8,10]) p.rect(x,y,4,1,warm.face);}
    return p.canvas;
  }
  if(id==='gate' || id==='ivy-waymark') {
    const p=new Pixels(23,27);
    p.oval(11,25,8,2,'#49515a');p.rect(10,6,3,18,'#544d49');p.rect(10,7,1,16,'#a08160');
    p.poly([[3,7],[15,7],[20,11],[15,15],[3,15]],'#50443e');
    p.poly([[4,8],[15,8],[18,11],[15,14],[4,14]],'#ac8254');
    p.rect(6,10,9,1,'#f1d29b');p.line(12,9,15,11,'#f1d29b');p.line(12,13,15,11,'#f1d29b');
    return p.canvas;
  }
  const p=new Pixels(26,27);
  p.oval(13,24,10,3,'#384450');
  if(['rope-trace','bell-rope','crank'].includes(id)) {
    p.rect(11,4,5,19,'#50433d');p.rect(12,4,2,19,'#796256');
    p.oval(13,8,6,5,'#423934');p.oval(13,8,4,4,'#ad8054');p.rect(12,6,2,4,'#483933');
    p.line(16,10,16,19,'#e1be83');p.line(16,19,9,21,'#d4a669');p.line(9,21,8,17,'#a1714d');
    if(id==='crank') {
      p.oval(12,10,5,5,cool.edge);p.oval(12,10,3,3,warm.light);
      p.line(12,10,6,13,cool.light);p.rect(4,12,3,4,warm.face);
    }
    if(id==='bell-rope') {
      p.poly([[8,6],[11,0],[16,0],[19,6]],finished?'#e2a85e':'#b8874d');
      p.rect(8,5,11,1,'#f0cc87');
      if(finished) p.line(16,11,16,19,'#fff1a8');
    }
  } else if(id==='village-trail' || id==='post-tag' || id==='rowan-note') {
    p.rect(11,9,4,14,'#7e5b45');p.poly([[6,7],[18,5],[20,15],[6,17]],'#544c44');
    p.poly([[8,7],[17,6],[18,14],[8,15]],'#c49b67');p.line(10,9,15,8,'#f9dfa8');p.line(10,12,15,11,'#f9dfa8');
  } else if(id==='inscription') {
    p.poly([[3,23],[4,8],[8,4],[16,4],[21,8],[23,23]],cool.dark);
    p.poly([[6,21],[7,9],[10,6],[16,6],[19,9],[20,21]],cool.face);
    p.line(7,9,10,6,cool.light);p.rect(10,6,6,1,cool.light);
    p.rect(9,11,8,1,'#bac3bb');p.rect(9,14,7,1,'#a4afa9');
    p.rect(9,17,5,1,'#a4afa9');p.line(18,7,14,10,cool.dark);
  } else {
    p.rect(4,13,17,9,warm.void);p.rect(5,10,15,10,warm.edge);
    p.rect(7,10,11,2,warm.face);p.rect(5,14,15,1,warm.void);
    p.rect(8,11,1,8,'#d0a069');p.rect(17,11,1,8,'#d0a069');
    p.rect(12,13,2,3,gateOpen ? '#838674' : '#e1ba71');
  }
  if(id==='post-tag' && !finished) {
    p.oval(19,21,4,3,'#85714c');p.line(18,20,20,14,'#548052');p.rect(17,16,3,2,'#89a35e');
  }
  return p.canvas;
}

type WhitePose = WhiteOpening['boss']['pose'];
export function guardian(boss: boolean, pose: WhitePose, phase: boolean, frame: number, facing:Direction='right') {
  const p=new Pixels(62,63);
  const down=pose==='kneel', stagger=pose==='stunned', lift=pose==='windup'||pose==='echo';
  const shift = down ? 12 : stagger ? 3 : frame;
  const w = (x:number,y:number,width:number,height:number,c:string) => p.rect(x,y+shift,width,height,c);
  const poly = (points:[number,number][],c:string) => p.poly(points.map(([x,y])=>[x,y+shift]),c);
  p.oval(33,58,25,4,'#28323c');
  poly([[23,27],[39,24],[48,40],[47,55-shift],[36,52-shift],[25,56-shift],[17,51-shift]],'#6b514e');
  poly([[20,33],[26,29],[41,32],[43,53-shift],[25,48-shift],[24,54-shift],[18,51-shift]],'#493e49');
  if(down) {
    p.rect(19,49,9,10,cool.void);p.rect(22,52,8,5,cool.face);
    p.rect(34,54,18,5,cool.void);p.rect(35,54,12,3,cool.face);
  } else {
    for(const x of [20,34]) {
      p.rect(x,40,10,17,cool.void);p.rect(x+1,43,8,10,cool.edge);
      p.rect(x+2,44,4,8,cool.face);p.rect(x-2,54,13,4,cool.dark);
      p.rect(x-1,54,9,1,cool.light);
    }
  }
  poly([[20,20],[31,17],[42,21],[46,30],[42,40],[37,44],[25,43],[20,39],[17,29]],cool.void);
  poly([[20,23],[29,20],[39,20],[43,25],[43,31],[39,39],[26,40],[21,36]],cool.face);
  poly([[21,23],[28,20],[39,21],[42,24],[39,28],[30,30],[22,27]],cool.light);
  poly([[16,21],[24,22],[26,27],[22,35],[13,35],[11,29]],cool.dark);
  poly([[15,22],[22,22],[23,26],[19,30],[12,29]],cool.light);
  poly([[39,21],[47,21],[51,26],[51,31],[43,35],[39,29]],cool.dark);
  poly([[40,22],[46,22],[49,26],[49,28],[43,29]],cool.face);
  // The same split banner and brass clasp as the wall above the road.
  const red=down?'#633634':phase?'#784663':'#a33740';
  poly([[23,20],[32,19],[30,24],[21,26],[18,37],[13,43],[16,35],[15,29]],'#503332');
  poly([[22,21],[30,20],[29,23],[20,25],[17,36],[14,40],[17,31],[16,28]],red);
  w(20,23,6,1,'#e89963');w(18,26,2,2,'#daba8d');
  w(22,23,4,4,'#775140');w(22,23,3,3,'#f6b44f');w(23,23,1,2,'#ffedbf');
  w(26,42,12,5,'#633634');w(27,43,10,3,red);w(27,45,7,1,'#e89963');
  w(41,23,6,1,'#cccfbf');w(43,26,4,1,'#aeb7b6');
  w(28,37,12,4,cool.dark);w(27,39,13,1,cool.light);
  const rune = down ? '#414351' : phase ? '#edb5e6' : '#8ad3c6';
  w(30,29,7,7,cool.void);w(33,27,1,10,rune);w(31,31,5,1,rune);
  if(phase) {
    p.line(39,28+shift,35,31+shift,cool.void);
    p.line(32,35+shift,29,38+shift,down?cool.dark:'#cb85d9');
  }
  poly([[25,20],[23,14],[24,8],[29,5],[35,5],[40,9],[41,15],[38,20],[34,23],[29,22]],cool.void);
  poly([[25,14],[26,9],[30,7],[35,7],[38,10],[39,14]],cool.light);
  poly([[26,15],[28,16],[28,19],[31,21],[34,21],[36,17],[38,15],[39,19],[35,22],[29,22],[26,19]],cool.face);
  w(28,14,9,3,cool.void);
  poly([[32,8],[32,3],[27,0],[21,1],[16,5],[21,4],[18,10],[24,6],[29,6]],'#503332');
  poly([[31,6],[31,3],[26,1],[21,2],[18,4],[22,3],[21,7],[25,4]],red);
  w(24,2,4,1,down?'#906043':'#e67547');w(30,6,5,2,'#775140');
  w(31,6,3,1,'#ffda76');w(32,8,1,5,'#daba8d');
  w(28,10,2,1,'#cccfbf');w(36,19,2,1,'#536172');
  if(!down) {w(28,15,2,1,rune);w(35,15,2,1,rune);}
  if(boss) {
    const left=facing==='left',vertical=facing==='up' || facing==='down', impact=pose==='impact' || pose==='combo';
    const hammerX=lift?(left?13:49):impact?(vertical ? 32 : left?8:54):53;
    const hammerY=lift?8:impact?(facing==='up'?39:facing==='down'?56:52):28;
    const gripX=lift?(left?18:45):impact&&left?18:45,gripY=(lift?21:35)+shift;
    p.line(gripX,gripY,hammerX,hammerY,'#393336');
    p.line(gripX+1,gripY,hammerX+1,hammerY,'#a1805d');
    const hx=hammerX-7,hy=hammerY-6;
    p.poly([[hx,hy+3],[hx+3,hy],[hx+10,hy],[hx+14,hy+3],[hx+14,hy+9],[hx+11,hy+12],[hx+2,hy+12],[hx,hy+9]],'#513b36');
    p.rect(hx+2,hy+3,10,6,'#9d6a46');p.rect(hx+4,hy+1,7,3,'#d1995c');
    p.rect(hx+3,hy+3,2,7,'#d59555');p.rect(hx+9,hy+4,2,5,'#704b42');
    p.rect(gripX-2,gripY-2,5,5,cool.light);
    return inkCanvas(p.canvas);
  }
  const small=new Pixels(25,30);
  small.ctx.drawImage(p.canvas,7,2,52,60,0,0,25,30);
  small.rect(19,16,2,10,'#9ca8a6');small.rect(17,24,6,1,'#b49a6b');
  return small.canvas;
}

export function gateArt(open: boolean) {
  const p=new Pixels(74,68);
  const face = cool.face, dark = cool.dark;
  p.oval(36,63,35,4,'#353b46');
  p.poly([[1,60],[1,24],[7,17],[17,15],[20,10],[29,5],[47,5],[55,10],[59,17],[70,21],[73,59],[56,60],[55,42],[49,32],[45,28],[30,28],[25,33],[19,41],[18,60]],cool.void);
  for(let y=21;y<61;y+=6){
    masonry(p,3,y,16,6,0);masonry(p,56,y-1,15,6,3);
  }
  p.poly([[15,36],[18,21],[25,13],[33,9],[43,8],[51,13],[57,20],[60,32],[56,42],[50,32],[44,28],[30,28],[24,33],[19,42]],face);
  p.poly([[18,28],[22,19],[28,14],[35,11],[44,11],[52,16],[55,21],[48,19],[42,17],[36,17],[28,21]],cool.light);
  p.line(23,22,28,27,dark);p.line(33,15,35,22,dark);p.line(45,15,43,22,dark);p.line(52,19,48,26,dark);
  p.rect(32,21,11,5,cool.light);p.rect(36,20,3,7,dark);
  for(const u of [2,56]){
    p.rect(u,20,16,3,cool.void);p.rect(u+1,20,14,1,'#aeb7b6');
    p.rect(u,46,16,2,cool.dark);p.rect(u+1,46,14,1,'#8995a0');
    p.rect(u+3,23,10,19,'#423043');
    p.poly([[u+4,24],[u+12,24],[u+12,40],[u+9,39],[u+7,45],[u+4,42]],open?'#365769':'#a33740');
    p.rect(u+5,24,1,15,open?'#59909b':'#cf5142');p.rect(u+10,24,1,13,'#722438');
    p.rect(u+3,23,10,2,'#daba8d');
    p.rect(u+7,28,2,8,'#ffda76');p.rect(u+5,30,6,2,'#ffda76');
    p.rect(u+7,30,2,2,'#fff5da');
    p.rect(u+1,59,14,2,'#8995a0');p.rect(u,61,16,1,cool.void);
  }
  p.poly([[31,9],[43,9],[42,19],[37,23],[32,19]],cool.void);
  p.poly([[32,10],[42,10],[41,18],[37,21],[33,18]],'#775140');
  p.rect(36,11,2,8,open?'#77b8b3':'#ffda76');p.rect(34,14,6,2,open?'#a0cdbe':'#ffda76');
  p.rect(36,14,2,2,'#fff5da');
  if(!open) {
    p.poly([[19,42],[25,32],[30,27],[45,27],[53,36],[55,42],[55,60],[19,60]],'#322f39');
    for(let i=22;i<55;i+=5) {
      p.rect(i,33+Math.max(0,30-i,i-46),2,27-Math.max(0,30-i,i-46),'#615548');
      p.rect(i,37+Math.max(0,28-i,i-49),1,22,'#947857');
    }
    p.rect(19,44,36,2,'#7c6d62');p.rect(19,55,36,2,'#7c6d62');
    p.rect(32,43,11,10,'#443b45');p.rect(36,43,3,8,'#c27e60');
    p.rect(34,46,7,2,'#e7a16f');
  } else {
    p.rect(20,39,4,21,'#514944');p.rect(51,39,4,21,'#514944');
    p.rect(22,38,2,21,'#9b8363');p.rect(51,38,2,21,'#9b8363');
    p.rect(20,58,35,2,'#85828a');
  }
  return watchHouse(p.canvas,open);
}

function flag(frame: number) {
  const p=new Pixels(26,48), edge= frame ? 2 : 0;
  p.oval(8,46,7,2,'#37424e');p.rect(6,3,3,43,'#303640');p.rect(6,3,1,42,'#8c7d70');
  p.rect(3,5,22,2,'#a4876e');
  p.poly([[8,7],[23,7],[23-edge,29],[20,27],[15,36-edge],[12,29],[8,31]],'#68444c');
  p.poly([[9,7],[18,7],[18-edge,21],[15,28],[12,25],[9,27]],'#8f595c');
  p.rect(12,10,1,15,'#a87467');p.rect(11,10,7,1,'#a87467');
  p.line(14,14,18,18,'#c79c75');p.line(18,14,14,18,'#c79c75');
  return p.canvas;
}

export const whiteScenery = {
  flag: () => flag(0),
  flagWave: () => flag(1)
};

export const isWhitePerson = (id: string): id is 'ivy'|'rowan'|'mara' =>
  id==='ivy' || id==='rowan' || id==='mara';

export function whitePortrait(kind: 'ivy'|'rowan'|'mara') {
  const p=new Pixels(48,48), east=kind==='ivy', guard=kind==='rowan';
  const bg=east?['#537060','#89a384']:guard?['#4e626f','#7d8b95']:['#6a5849','#a18e69'];
  p.rect(0,0,48,48,bg[0]);p.oval(24,42,29,42,bg[1]);p.rect(3,3,42,1,'#beaf86');
  p.rect(3,43,42,1,'#564f47');
  p.poly([[0,43],[11,35],[17,31],[31,31],[37,35],[48,43],[48,48],[0,48]],'#39383a');
  p.poly([[2,44],[12,37],[18,33],[30,33],[36,37],[46,44],[46,48],[2,48]],
    east?'#a34640':guard?'#637b87':'#8c9a82');
  p.poly([[7,44],[16,37],[22,36],[20,45],[16,48],[3,48]],east?'#ce6350':guard?'#b2b8ad':'#b6b38b');
  p.poly([[30,36],[39,40],[42,48],[30,48]],east?'#753535':guard?'#455a69':'#70795d');
  p.rect(18,27,12,10,'#ac785f');p.rect(20,29,8,8,'#c29172');p.rect(17,35,14,2,guard?'#a2b2bc':'#53433d');
  const hair=east?'#6e443e':guard?'#634b3c':'#646366';
  const highlight=east?'#a76554':guard?'#8b7053':'#a7a19a';
  p.poly([[12,13],[15,7],[21,5],[28,5],[34,8],[36,15],[34,27],[28,33],[21,34],[15,30],[12,24]],'#453736');
  p.poly([[15,16],[18,11],[30,10],[33,15],[32,26],[28,31],[23,32],[18,29],[15,24]],'#d69b7a');
  p.poly([[18,17],[20,12],[28,13],[30,18],[29,25],[26,29],[21,30],[18,27]],'#f0b993');
  p.poly([[13,21],[12,14],[15,8],[21,6],[28,6],[34,9],[35,16],[32,21],[30,16],[26,12],[19,16],[17,21]],hair);
  p.poly([[14,13],[16,9],[21,7],[29,7],[32,10],[26,9],[22,11],[18,13]],highlight);
  p.rect(18,19,4,1,'#714a42');p.rect(26,18,4,1,'#714a42');
  p.rect(19,21,2,1,'#4b3a3b');p.rect(27,20,2,1,'#4b3a3b');
  p.rect(24,21,1,4,'#ba8468');p.rect(23,25,3,1,'#af735e');
  p.line(21,28,27,27,'#9e675b');p.rect(23,29,3,1,'#eac29b');
  if(east) {
    p.rect(14,22,2,8,hair);p.rect(30,23,3,7,hair);
    p.rect(16,35,3,5,'#dbb272');p.rect(17,36,1,3,'#f7d397');
    p.rect(31,25,1,2,'#e1bc75');
  } else if(guard) {
    p.poly([[15,20],[16,27],[22,32],[28,31],[32,25],[31,22],[28,27],[20,28],[17,25]],'#9d735d');
    p.line(13,45,24,38,'#e4dcca');p.line(15,46,26,39,'#bdb6aa');
  } else {
    p.rect(13,15,3,10,highlight);p.rect(32,14,3,11,highlight);
    p.rect(19,41,13,7,'#bb9f78');p.rect(20,41,11,2,'#e0c5a0');
    p.rect(28,34,2,2,'#e2bc7f');
  }
  return p.canvas;
}
