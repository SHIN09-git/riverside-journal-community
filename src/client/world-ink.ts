import { TILE, type Region } from '../../content/seed/regions';
import { villageYard } from '../../content/seed/white-maps';
import { grovePieces } from '../contracts/assets';
import {localTrade} from '../contracts/venue';
import {tradeFronts} from '../contracts/landscape';
import { noise, Pixels, random } from './pixels';

// Native paint, before camera scaling. Terrain ramps run from cool shade to sun.
export const earth = [
  0x314b49,0x405e50,0x507153,0x597951,0x618359,0x688a5c,0x729460,0x819e62,
  0x91a864,0xa4b66f,0xb5be74,0xcaca83,0x6e7952,0x867f55,0xa19a60,0xb6a360,
  0x514352,0x695456,0x85665a,0x97785e,0xad8c67,0xb99670,0xc6a27a,0xd3af80,
  0xdaba8d,0xe4c79b,0xf0d8a4,0xffedbf,0x9d8c72,0xb0a084,0xc3b493,0xdacd9f,
  0x33434d,0x42545b,0x4b5e62,0x56625f,0x626e68,0x707c72,0x808881,0x95988a,
  0x215371,0x23698b,0x2683a4,0x309ab3,0x4dabb8,0x69bfc2,0x9dd6ce,0xc2e4d1,
];
export const inks = earth.concat([
  0x170f21,0x231927,0x302336,0x423043,0x503332,0x5e403a,0x775140,0x906043,
  0x34232c,0x492929,0x633634,0x7c4036,0x914b39,0xaf6145,0xc78054,0xe89963,
  0x722438,0xa33740,0xcf5142,0xe67547,0xf39030,0xf6b44f,0xffda76,0xfff5da,
  0x814d4b,0xb67257,0xd59074,0xe9a881,0xf4bd93,0xffcfa5,0xffdeba,0xffffff,
  0x142533,0x1e3542,0x284758,0x365769,0x407787,0x59909b,0x77b8b3,0xa0cdbe,
  0x1b3534,0x205343,0x246545,0x318044,0x3c9546,0x51ad47,0x70c34e,0x9bd65d,
  0x1e2131,0x333548,0x414758,0x536172,0x687685,0x8995a0,0xaeb7b6,0xcccfbf,
  0x4d3054,0x784663,0x98536a,0xb97a88,0x584b71,0x796a8c,0x977d9e,0xd7adac
]);
function matcher(palette:readonly number[]) {
  const cache = new Map(palette.map(c=>[c,c]));
  return (rgb:number) => {
    const known=cache.get(rgb);
    if(known!==undefined) return known;
    let best=0,dist=Infinity;
    for(const c of palette) {
      const r=(rgb>>16)-(c>>16),g=(rgb>>8&255)-(c>>8&255),b=(rgb&255)-(c&255);
      const d=3*r*r+5*g*g+2*b*b;
      if(d<dist) {dist=d;best=c;}
    }
    if(cache.size<8192) cache.set(rgb,best);
    return best;
  };
}
const nearest = matcher(inks);
// Map furniture borrows the same 112 inks as scenery, with a separate
// lookup cache so matching a tree stamp can never change the forest.
const onPaper = matcher(inks.filter(c=>{
  const r=c>>16,g=c>>8&255,b=c&255;
  return g<=r || g-r<(b-r)*.45;
}));
export function inkCanvas(canvas:HTMLCanvasElement,surface:'world'|'paper'='world') {
  const match=surface==='world'?nearest:onPaper;
  const ctx=canvas.getContext('2d')!;
  const frame=ctx.getImageData(0,0,canvas.width,canvas.height), d=frame.data;
  for(let i=0;i<d.length;i+=4) if(d[i+3]) {
    const c=match(d[i]*65536+d[i+1]*256+d[i+2]);
    d[i]=c>>16;d[i+1]=c>>8&255;d[i+2]=c&255;
  }
  ctx.putImageData(frame,0,0);
  return canvas;
}

export const isHeath=(r:Region)=>r.id==='banner-pass'||(r.episode?.site?.soundscape==='ruined-post' && localTrade(r)!=='chapel');

// Cut a small window around each obscured figure, preserving the roof and walls.
// Coordinates are integer pixels relative to this prop, measured at each figure's feet.
export function cutaway(source:CanvasImageSource,w:number,h:number,feet:readonly {x:number;y:number}[],
  canvas=new Pixels(w,h).canvas) {
  const ctx=canvas.getContext('2d')!;
  ctx.clearRect(0,0,w,h);
  ctx.drawImage(source,0,0);
  const img=ctx.getImageData(0,0,w,h);
  for(const foot of feet) {
    const cx=Math.round(foot.x),cy=Math.round(foot.y)-10;
    for(let y=Math.max(0,cy-18);y<=cy+18 && y<h;y++)
      for(let x=Math.max(0,cx-15);x<=cx+15 && x<w;x++) {
        const r=(x-cx)**2*1.6+(y-cy)**2;
        if(r<138 || r<206 && (x+2*y)%4!==0 || r<260 && (x+y)%2!==0 || r<322 && (x+2*y)%4===0)
          img.data[(y*w+x)*4+3]=0;
      }
  }
  ctx.putImageData(img,0,0);
  return canvas;
}

// One mask per baked map. Intersecting silhouettes never stack or obscure the path.
function shadows(region:Region,w:number,h:number) {
  const mask=new Pixels(w,h);
  const tree=(x:number,y:number,r:number)=>{
    mask.oval(x+3,y-3,Math.round(r*.6),3,'black');
    mask.oval(x+r,y+2,r,Math.ceil(r*.45),'black');
    mask.oval(x+r+6,y-1,r-5,Math.ceil(r*.4),'black');
  };
  const pieces=region.id==='whitebriar'?[...villageYard,...region.props]:region.props;
  const storefronts=tradeFronts(localTrade(region),pieces,region.episode?.site?.soundscape==='tidal-quay');
  for(const p of pieces) {
    const x=Math.round((p.x+.5)*TILE),y=Math.round((p.y+1)*TILE);
    const grove=grovePieces(p.kind);
    if(storefronts.has(p))mask.oval(x+3,y-1,27,4,'black');
    else if(grove) {
      for(const piece of grove) if(piece.asset.endsWith('oak')) tree(x+piece.x,y+piece.y,piece.asset==='oak'?17:11);
    } else if(p.kind==='oak'||p.kind==='pine') tree(x,y,Boolean(p.variant)===(p.kind==='pine')?17:11);
    else if(['cottage','lodge','inn','watch','granary'].includes(p.kind))
      mask.poly([[x-30,y-9],[x+35,y-10],[x+60,y+1],[x+40,y+8],[x-16,y+8]],'black');
    else if(!['beds','dock','garden','boat','verge'].includes(p.kind))
      mask.oval(x+6,y-1,p.kind==='fence'?15:9,3,'black');
  }
  return mask.ctx.getImageData(0,0,w,h).data;
}
export function finishGround(p:Pixels,r:Region,arid=false) {
  const {width:w,height:h}=p.canvas, heath=isHeath(r);
  const {terrain}=r.grid!;
  const shadow=shadows(r,w,h);
  const img=p.ctx.getImageData(0,0,w,h), pixels=img.data;
  const grass=heath?0x626e68:0x688a62;
  const shade=new Map<number,number>([[0x688a62,0x507153],[0x626e68,0x4b5e62],[0xdac79d,0xb0a084]]);
  for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4) {
    let c=pixels[i]*65536+pixels[i+1]*256+pixels[i+2];
    const cell=terrain[y>>4][x>>4];
    const u=x>>1,v=y>>1;
    if(c===grass) {
      // Broad patches, with a two-pixel stippled transition fixed to world coordinates.
      const wave=Math.sin(u*.14+v*.085)+Math.cos(v*.19-u*.04)+Math.cos(u*.08+v*.11);
      const edge=Math.min(x,y,w-1-x,h-1-y);
      const rim=edge<8+2*wave && cell==='g';
      const sum=wave+(noise(u,v,r.seed)-.5)*.8;
      if(rim) c=heath?0x4b5e62:0x507153;
      else if(sum>1.2) c=heath?0x707c72:0x729460;
      else if(sum< -1) c=heath?0x56625f:0x618359;
    }
    if(shadow[i+3]) {
      let tint=shade.get(c);
      if(!tint) {
        tint=nearest(Math.floor((c>>16)*.71+5)*65536+Math.floor((c>>8&255)*.76+5)*256+Math.floor((c&255)*.8+10));
        shade.set(c,tint);
      }
      c=tint;
    }
    pixels[i]=c>>16;pixels[i+1]=c>>8&255;pixels[i+2]=c&255;
  }
  p.ctx.putImageData(img,0,0);
  if(arid)return;
  const rng=random(r.seed+501);
  for(let ty=0;ty<terrain.length;ty++) for(let tx=0;tx<terrain[ty].length;tx++) {
    const kind=terrain[ty][tx];
    const x=tx*TILE+4+Math.floor(rng()*8), y=ty*TILE+5+Math.floor(rng()*7);
    if(shadow[(y*w+x)*4+3]) continue;
    if(kind==='c'&&heath&&rng()<.22) {
      // Frost cracks split a few stone faces. Their lit lip stays on the north-west side.
      p.line(x-2,y-2,x+1,y,'#626e68');
      p.line(x-1,y-3,x+2,y-1,'#aeb7b6');
      p.line(x+1,y,x-1,y+3,'#626e68');
      p.rect(x+3,y+2,2,1,'#95988a');
    }
    if(kind==='g'&&heath&&rng()<.07) {
      p.oval(x,y,4,2,'#42545b');p.rect(x-3,y-2,5,2,'#808881');
      p.rect(x-2,y-3,3,1,'#aeb7b6');p.rect(x+5,y+1,2,1,'#95988a');
    }
    if(kind==='g') {
      const edge=Math.min(tx,ty,terrain.length-1-ty,terrain[ty].length-1-tx)===0;
      if(!edge&&rng()>.38) continue;
      const flower=!heath && rng()<.17;
      for(let j=0;j<(edge?5:2);j++) {
        const a=x+Math.floor(rng()*14)-7,b=y+Math.floor(rng()*8)-4;
        p.rect(a-2,b,5,1,heath?'#56625f':'#507153');
        p.line(a,b,a-1,b-3,heath?'#707c72':'#91a864');
        p.line(a+1,b-1,a+2,b-2,heath?'#95988a':'#819e62');
        if(flower) {p.rect(a-2,b-4,3,2,j?'#fff5da':'#ffda76');p.rect(a-1,b-3,1,1,'#e89963');}
      }
    }
    if((kind==='p'||kind==='s') && rng()<.49) {
      for(let j=0;j<3;j++) {
        const a=x+Math.floor(rng()*10)-5,b=y+Math.floor(rng()*6)-3;
        const width=1+Math.floor(rng()*(j?3:6));
        p.rect(a,b,width,1,kind==='s'?'#c3b493':'#b99670');
        p.rect(a-1,b-1,width,1,kind==='s'?'#f0d8a4':'#daba8d');
      }
    }
  }
  return inkCanvas(p.canvas);
}
