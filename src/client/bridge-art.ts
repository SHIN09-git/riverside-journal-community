import {channels,glide,newRun,voyage,type BridgeRun} from '../contracts/bridge-run';
import {warmPanel} from './ui-ink';
import {Pixels,random} from './pixels';

export function skiff() {
  const p=new Pixels(24,24);
  p.oval(12,19,11,3,'#1f5e69');
  p.stamp([
    '      eeeeeee      ',
    '    eehhhhhhhhe    ',
    '   ehhwwwwwwwhhe   ',
    '  ehwwbbbbbbbwwhe  ',
    ' ehwbdhhhhhhhdbwhe ',
    ' ehwbdbbbbbbbdbwhe ',
    'ehwbbdwwwwwwwdbbwhe',
    'ehwwwdddddddddwwwhe',
    'ehhhhhhhhhhhhhhhhhe',
    ' edwwwwwwwwwwwwwde ',
    '  eddddddddddddde  ',
    '   eeeeeeeeeeeee   '
  ],{e:'#402836',h:'#ffd48b',w:'#c78047',d:'#81432d',b:'#422d2c'},3,9);
  p.rect(11,1,2,12,'#39293b');
  p.rect(12,2,1,10,'#e5b678');
  p.poly([[13,1],[22,1],[19,4],[21,6],[13,6]],'#742e3e');
  p.rect(13,2,6,3,'#ffc352');
  p.line(1,19,9,11,'#452b2c');p.line(1,20,9,12,'#ffcf7a');
  p.rect(0,19,4,3,'#ab5a31');p.rect(0,19,3,1,'#f6bc64');
  return p.canvas;
}
export function brassBell(p:Pixels,x:number,y:number) {
  p.stamp(['   bbb   ','  bygyb  ',' byyggdb ',' bygggdb ',' bygggdb ','byyyyygdb','bbbbbbbbb','   bgb   '],
    {b:'#63323a',y:'#fff4a4',g:'#f7b537',d:'#be652c'},x,y);
}
export function chick() {
  const p=new Pixels(12,11);
  p.stamp(['     dddd   ','    dffyyd  ','    dfyyed  ',' dddyyyyydr ',' dyymmyyyrrr','  dymfmyyd  ',
    '  dyyyymmd  ','   dmmmmmd  ','    ddddd   ','     r r    ','    rr rr   '],
    {d:'#78432b',m:'#f2a237',y:'#ffde52',f:'#fff7af',e:'#322530',r:'#e86f27'},0,0);
  return p.canvas;
}

const size=24;
function islet(p:Pixels,x:number,y:number,seed:number) {
  const rng=random(seed+133);
  p.oval(x,y+6,12,6,'#77d8d5');
  p.oval(x,y+5,12,6,'#185a70');
  p.oval(x,y+3,11,7,'#273c51');
  p.oval(x,y+2,10,6,'#466077');
  p.oval(x,y-2,10,7,'#9eb6a9');
  p.oval(x,y-2,9,6,'#74909a');
  p.rect(x-6,y+5,5,2,'#364d68');
  p.rect(x+3,y+5,2,4,'#304860');
  p.oval(x-1,y-4,8,5,'#388161');
  p.oval(x-2,y-6,7,4,'#9bc960');
  for(let i=0;i<8;i++) {
    const left=x-7+rng()*11,top=y-7+rng()*4;
    p.rect(left,top,2,2,i%3?'#6eaa4b':'#d4e675');
  }
  if(seed%3===1) {p.rect(x+3,y-7,3,3,'#f58a63');p.rect(x+4,y-7,1,1,'#fff8b0');}
}
function current(p:Pixels,x:number,y:number,d:number) {
  const dx=[0,1,0,-1][d],dy=[-1,0,1,0][d];
  for(const n of [-2,4]) for(const a of [-1,1]) for(let j=0;j<2;j++) {
    const u=x+(n+j)*dx,v=y+(n+j)*dy;
    p.line(u,v,u-4*dx+a*5*dy,v-4*dy+a*5*dx,n>0?'#f3fff6':'#91efed');
  }
}
function jetty(p:Pixels,x:number,y:number) {
  p.rect(x-9,y-9,21,15,'#4b3540');
  for(let i=0;i<3;i++) {
    p.rect(x-8,y-8+i*4,20,3,'#bd6a40');
    p.rect(x-8,y-8+i*4,20,1,'#ffcd7b');
  }
  for(const dx of [-7,8]) {
    p.rect(x+dx,y-4,3,12,'#593944');p.rect(x+dx,y-3,2,10,'#885035');
    p.rect(x+dx,y-5,3,2,'#ffe08b');
  }
  p.rect(x,y-12,2,12,'#3d3541');p.rect(x+1,y-12,8,5,'#de343a');
  p.rect(x+2,y-11,6,1,'#ffa566');
  p.line(x-2,y+6,x,y+8,'#ffe58f');p.line(x,y+8,x+3,y+5,'#ffe58f');
}
export function paintRiver(root:HTMLElement,run:BridgeRun=newRun(),bird:CanvasImageSource,toby:CanvasImageSource,
  hero:CanvasImageSource) {
  const lake=root.querySelector<HTMLElement>('.river-lake');
  if(!lake || lake.dataset.painted) return;
  lake.dataset.painted='true';
  const {log,channel}=run,c=channels[channel],b=voyage(c,log),cols=c.width,rows=c.map.length;
  const p=new Pixels(cols*size,rows*size),rng=random(258+channel);
  const night=channel===3;
  for(let i=0;i<c.tiles.length;i++) {
    const x=i%cols*size,y=Math.floor(i/cols)*size;
    p.rect(x,y,size,size,night?'#194465':'#247e9a');
    p.rect(x+1,y+1,size-1,size-1,night?'#1c5273':'#278caa');
    for(let n=0;n<8;n++) p.rect(x+1+rng()*18,y+1+rng()*21,2+rng()*4,1,
      (night?['#265e83','#1c4c70','#3783a2']:['#379bb2','#2783a3','#5db6c6'])[n%3]);
    if(i%cols===0 || i%cols===cols-1 || y===0 || y===size*(rows-1)) for(let j=0;j<size;j+=3) {
      const h=Math.floor(rng()*3)+1,t=night?'#4085a1':'#70c6c6';
      if(!y) p.rect(x+j,y,3,h,t);
      if(y===size*(rows-1)) p.rect(x+j,y+size-h,3,h,t);
      if(!(i%cols)) p.rect(x,y+j,h,3,t);
      if(i%cols===cols-1) p.rect(x+size-h,y+j,h,3,t);
    }
  }
  for(let i=0;i<c.tiles.length;i++) {
    const x=i%cols*size+12,y=Math.floor(i/cols)*size+12,t=c.tiles[i];
    if(t==='#') islet(p,x,y,i);
    if(t==='E') jetty(p,x,y);
    if('^>v<'.includes(t)) current(p,x,y,'^>v<'.indexOf(t));
    if(t==='o' && !b.bottle) {
      p.oval(x,y+5,7,2,'#1b5872');
      p.stamp(['   eee   ','   ege   ','   ewe   ','  ewaae  ',' ewwwabe ',' ewgggge ',' eagggae ',' eaabbbe ','  eeeee  '],
        {e:'#144360',a:'#5df1cb',w:'#efffff',b:'#36ab95',g:'#ffcf6b'},x-4,y-4);
      p.rect(x+6,y-6,1,5,'#fff0ab');p.rect(x+5,y-4,3,1,'#fff0ab');
    }
    if(t!=='*' || b.aboard & 1<<c.targets.indexOf(i)) continue;
    p.oval(x,y+3,10,6,'#1f5364');p.oval(x,y+2,10,6,'#ffd974');p.oval(x,y+2,9,5,'#ba6b38');
    if(c.mark==='bell') brassBell(p,x-4,y-6);
    else if(c.mark==='chick') p.ctx.drawImage(chick(),x-6,y-7);
    else if(c.mark==='toby') p.ctx.drawImage(toby,x-11,y-15,22,23);
    else p.ctx.drawImage(bird,x-9,y-10,18,17);
    p.rect(x-2,y-11,5,1,'#fff7a1');p.rect(x-1,y-10,3,1,'#fff7a1');
  }
  const canvas=lake.querySelector<HTMLCanvasElement>('.river-water')!;
  canvas.width=p.canvas.width;canvas.height=p.canvas.height;
  lake.style.setProperty('--sheet-width',canvas.width+'px');
  const water=canvas.getContext('2d')!;
  warmPanel(p.canvas);
  const clear=()=>water.drawImage(p.canvas,0,0);
  clear();
  // Let the player inspect the bend before committing a stroke.
  root.querySelectorAll<HTMLButtonElement>('.oar').forEach((button,d)=>{
    const trace=()=>{
      clear();
      const {wake}=glide(c,b,d);
      for(const [j,at] of wake.entries()) {
        if(!j) continue;
        const x=at%cols*size+12,y=Math.floor(at/cols)*size+12;
        water.fillStyle='#fff9bf';
        if(j===wake.length-1) {
          water.strokeStyle='#ffed89';
          water.strokeRect(x-10.5,y-10.5,21,21);
        } else if(c.tiles[at]==='.') water.fillRect(x-1,y-1,3,3);
        const prev=wake[j-1];
        water.fillRect(x-1+12*(prev%cols-at%cols),y-1+12*(Math.floor(prev/cols)-Math.floor(at/cols)),2,2);
      }
    };
    button.onpointerenter=trace;button.onpointerleave=clear;
  });
  const ship=lake.querySelector<HTMLCanvasElement>('.river-skiff')!;
  ship.width=ship.height=size;
  ship.style.width=100/cols+'%';
  const deck=ship.getContext('2d')!;
  deck.imageSmoothingEnabled=false;
  deck.drawImage(skiff(),0,0);
  deck.drawImage(hero,1,0,16,16);
  if(b.aboard) {
    if(c.mark==='bell') {const bell=new Pixels(9,8);brassBell(bell,0,0);deck.drawImage(bell.canvas,13,7);}
    else if(c.mark==='chick') {
      if(b.aboard===3) deck.drawImage(chick(),8,5,9,8);
      deck.drawImage(chick(),14,9,9,8);
    }
    else deck.drawImage(c.mark==='toby'?toby:bird,11,4,12,12);
  }
  warmPanel(ship);
  const transform=(at:number)=>'translate('+(at%cols*100)+'%,'+(Math.floor(at/cols)*100)+'%)';
  ship.style.transform=transform(b.at);
  const before=root.dataset.riverChannel===String(channel)?root.dataset.riverLog ?? '':log;
  root.dataset.riverChannel=String(channel);
  root.dataset.riverLog=log;
  if(Math.abs(log.length-before.length)===1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const undo=log.length<before.length,path=undo?before:log;
    const {wake}=glide(c,voyage(c,path.slice(0,-1)),Number(path.at(-1)));
    if(undo) wake.reverse();
    ship.animate(wake.map(at=>({transform:transform(at),easing:'steps('+size+',end)'})),{duration:Math.min(440,70*wake.length)});
  }
}
