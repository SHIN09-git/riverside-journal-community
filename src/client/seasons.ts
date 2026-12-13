import type {Region} from '../../content/seed/regions';
import {TILE} from '../../content/seed/regions';
import {noise,Pixels} from './pixels';
import {inkCanvas} from './world-ink';

export type Season='autumn'|'snow'|'blossom';
export function seasonHere(r:Pick<Region,'name'|'episode'>):Season|undefined {
  if(!r.episode?.site || r.episode.site.soundscape==='hollow-quarry'||r.episode.site.soundscape==='desert-wind')return;
  if(/积雪|大雪|冬雪|冬日|寒冬|雪(?:松|岭|林|谷|山|原|村|地|镇|夜|野|路|渡|中|落|灯|坡|港|驿|桥|季|湾|国|滩|海|城|岛|岸)|冰川|冰湖|冰原|冰港|冰湾|雪域|极地|snow|winter/iu.test(r.name))return 'snow';
  if(/秋(?:灯|日|林|山|风|季|天|夜|叶|水|收|末|分|色|谷)|深秋|金秋|晚秋|红叶|枫|autumn/iu.test(r.name))return 'autumn';
  if(/樱花|花朝|桃花|花海|樱林|春日|春花|早春|春风|blossom/iu.test(r.name))return 'blossom';
}

const foliage={
  autumn:[
    [0x34232c,0x633634,0x914b39,0xcf5142,0xe67547,0xf6b44f],
    [0x34232c,0x775140,0xb67257,0xf39030,0xf6b44f,0xffda76],
    [0x231927,0x492929,0x722438,0xa33740,0xcf5142,0xe67547]
  ],
  blossom:[
    [0x302336,0x4d3054,0x98536a,0xb97a88,0xd7adac,0xffdeba],
    [0x34232c,0x784663,0xb97a88,0xd7adac,0xffcfa5,0xffedbf]
  ],
  snow:[
    [0x142533,0x284758,0x407787,0x77b8b3,0xc2e4d1,0xfff5da],
    [0x1e2131,0x365769,0x536172,0x8995a0,0xcccfbf,0xfff5da]
  ]
};
const meadow={
  autumn:[0x405e50,0x507153,0x6e7952,0x867f55,0xa19a60,0xb6a360],
  blossom:[0x314b49,0x507153,0x688a5c,0x819e62,0x91a864,0xa4b66f],
  snow:[0x536172,0x8995a0,0xaeb7b6,0xaeb7b6,0xcccfbf,0xc2e4d1]
};
const flecks={
  autumn:['#914b39','#cf5142','#e67547','#f6b44f'],
  blossom:['#98536a','#b97a88','#d7adac','#ffdeba'],
  snow:['#59909b','#a0cdbe','#c2e4d1','#fff5da']
};
// Work on vegetation only. Water, animals, buildings and quest markers keep
// their own ramps, and no authored name can introduce a paint or a URL.
function remap(p:Pixels,swatches:number[],canopy:boolean) {
  const image=p.ctx.getImageData(0,0,p.canvas.width,p.canvas.height),d=image.data;
  const stops=canopy?[51,81,118,154,192]:[74,98,126,147,170];
  for(let i=0;i<d.length;i+=4) {
    const g=d[i+1];
    if(!d[i+3] || g<d[i]+4 || g<d[i+2]+6)continue;
    let index=0;
    while(index<stops.length && g>=stops[index])index++;
    const color=swatches[index];
    d[i]=color>>16;d[i+1]=color>>8&255;d[i+2]=color&255;
  }
  p.ctx.putImageData(image,0,0);
}
export function leafTint(source:HTMLCanvasElement,s:Season,seed:number) {
  const p=new Pixels(source.width,source.height);
  p.ctx.drawImage(source,0,0);
  const ramps=foliage[s];
  remap(p,ramps[Math.abs(seed)%ramps.length],true);
  return inkCanvas(p.canvas);
}
export function snowCap(source:HTMLCanvasElement) {
  const p=new Pixels(source.width,source.height);
  p.ctx.drawImage(source,0,0);
  const {width:w,height:h}=source;
  const d=p.ctx.getImageData(0,0,w,h).data;
  for(let x=1;x<w-1;x++){
    for(let y=1;y<h*.76;y++) {
      const n=4*(y*w+x);
      if(!d[n+3])continue;
      if(!d[n-1] && !d[n+7])break;
      const depth=2+Math.round(1.3*Math.sin(x*.38)+noise(x>>1,y,56));
      p.rect(x,y-1,1,depth,'#c2e4d1');
      if(depth>1)p.rect(x,y-1,1,depth-1,'#fff5da');
      break;
    }
  }
  return p.canvas;
}
function snowfield(p:Pixels,r:Region) {
  const w=p.canvas.width,h=p.canvas.height;
  const image=p.ctx.getImageData(0,0,w,h),d=image.data;
  // Keep the outlines of curved paths, quiet the grass detail under drifts.
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=4*(y*w+x);
    const color=d[i]<<16|d[i+1]<<8|d[i+2];
    if(!meadow.snow.includes(color)||color===0x536172)continue;
    const swell=Math.sin(x*.038+y*.16+Math.sin(y*.053))+.7*Math.sin(x*.084-y*.17)+
      .3*Math.cos(y*.37-x*.1)+.33*noise(x>>2,y>>1,r.seed);
    const snow=color===0x8995a0?0x8995a0:
      swell>1.66?0xfff5da:swell>.75?0xcccfbf:swell<-.95?0xaeb7b6:0xc2e4d1;
    d[i]=snow>>16;d[i+1]=snow>>8&255;d[i+2]=snow&255;
  }
  p.ctx.putImageData(image,0,0);
  const {width,height,terrain}=r.grid!;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    if(terrain[y][x]!=='g')continue;
    const n=noise(x,y,r.seed),a=x*TILE+6+Math.round(n*5),b=y*TILE+9;
    if(n<.084) {
      p.oval(a,b,6,2,'#8995a0');p.oval(a,b-1,5,2,'#fff5da');
      for(const dx of [-3,0,3])p.line(a+dx,b-2,a+dx*1.6,b-6+Math.abs(dx),dx?'#775140':'#514352');
      p.rect(a-3,b-5,2,2,'#a33740');p.rect(a,b-7,2,2,'#cf5142');
    }else if(n<.68) {
      p.rect(a-2,b-1,4,1,'#fff5da');p.rect(a+2,b-2,2,1,'#fff5da');
      if(n<.32)p.rect(a-1,b,3,1,'#aeb7b6');
    }else if(n>.91){
      for(let i=0;i<3;i++){p.oval(a-5+i*4,b-i*2+i%2,1,1,'#8995a0');p.rect(a-6+i*4,b+1-i*2+i%2,2,1,'#fff5da');}
    }
  }
}
export function seasonalFloor(p:Pixels,r:Region,s:Season) {
  remap(p,meadow[s],false);
  if(s==='snow'){snowfield(p,r);return;}
  const {terrain}=r.grid!;
  const colors=flecks[s];
  const patches=r.props.filter(o=>/grove$|^oak$|^pine$/.test(o.kind));
  for(const plant of patches)for(let i=0;i<48;i++){
    const dx=Math.round((noise(plant.x,i,r.seed)-.5)*65),dy=Math.round((noise(i,plant.y,r.seed)-.38)*37);
    const x=plant.x*TILE+8+dx,y=plant.y*TILE+dy;
    if(!'gps'.includes(terrain[y>>4]?.[x>>4]??'-'))continue;
    const c=(i+plant.x)%3;
    p.rect(x,y,2,1,colors[c]);p.rect(x+i%2,y-1,1,1,colors[c+1]);
  }
}
export function driftingColor(s:Season,n:number){return foliage[s][0][n%2?5:4];}
