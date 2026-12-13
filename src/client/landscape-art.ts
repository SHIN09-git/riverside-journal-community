import {TILE,type Region} from '../../content/seed/regions';
import {landscapeFor,sceneLight,type Light} from '../contracts/landscape';
import {mistyHorizon} from './trade-winds';
import {noise,Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';
import {seasonalFloor,seasonHere} from './seasons';
import {fortFloor} from './fort-art';
import {haulLine,layTrack} from './quarry-floor';
import {localTrade,playhouse} from '../contracts/venue';
import {houseFloor} from './theatre-art';
import {iceCourt} from './rink-art';
import {reefFloor} from './reef-art';

export function settingFor(r:Region){
  const terrain=landscapeFor(r.name ?? '',r.episode?.site?.soundscape);
  const place=r.episode?.site ? {...terrain,light:sceneLight(r.name,terrain.light,r.places ?? [])} : terrain;
  if(place.light==='sun' && localTrade(r)==='reef' && /最后一盏灯|巡夜|灯影|入夜|夜灯/u.test(r.name))return {...place,light:'moon' as const};
  if(place.light==='shade' && seasonHere(r)==='snow')return {...place,light:'sun' as const};
  return place;
}
type Pool={x:number;y:number;radius:number};

function lighting(p:Pixels,light:Light,pools:Pool[]=[],facade=false) {
  if(light==='sun') return p.canvas;
  const {width:w,height:h}=p.canvas;
  const lightmap=new Uint8Array(w*h);
  // Quantized ellipses, drawn once on the native grid. The levels are exclusive
  // so a row of adjacent lanterns will never wash out the stones underfoot.
  for(const {x,y,radius:r} of pools) {
    for(let v=Math.max(0,y-r);v<Math.min(h,y+r);v++) for(let u=Math.max(0,x-r);u<Math.min(w,x+r);u++){
      const distance=((x-u)**2+2.2*(y-v)**2)/(r*r);
      if(distance>1) continue;
      const reach=1-Math.sqrt(distance);
      // Fade to the local ink at the rim. A fixed, low-frequency break in
      // the contour avoids both perfect rings and per-frame shimmer.
      const band=Math.round(6*reach*(.72+.28*reach)+(noise(u>>2,v>>1,53)-.5)*.82+(noise(u>>1,v,27)-.5)*.42);
      lightmap[u+v*w]=Math.max(lightmap[u+v*w],band);
    }
  }
  const pixels=p.ctx.getImageData(0,0,w,h),d=pixels.data,table=new Map<number,number>();
  for(let i=0;i<d.length;i+=4) {
    if(!d[i+3]) continue;
    const x=(i>>2)%w,y=Math.floor((i>>2)/w);
    const sun=facade||light!=='shade'?0:Math.floor(Math.max(0,Math.min(4,1.1+Math.sin(x*.043+y*.052)+
      Math.cos(x*.125-y*.016)+Math.sin((x+y)*.16)*.65+noise(x>>1,y>>1,18)*.78)));
    const power=lightmap[i>>2];
    const r=d[i],g=d[i+1],b=d[i+2],id=((power+sun*8)<<24)+(r<<16)+(g<<8)+b;
    let color=table.get(id);
    if(color===undefined) {
      let red=0,green=0,blue=0;
      const glows=facade && r>224 && g>=133 && (r>b+55 || light==='mist' && g>=242 && r>245);
      if(glows) { red=r;green=g;blue=b; }
      else if(light==='shade') {
        const path=r>g*1.06 && r>b*1.14;
        red=r*((path?.81:.72)+.054*sun);
        green=g*((path?.83:.86)+.038*sun);
        blue=b*(path?.85:.94)+(path?2:6);
      }
      else if(light==='mist') {
        const cool=r>g?0:6,sign=facade && r>g*1.45 && r>120;
        red=sign?r*.93:r*(facade?.74:.51)+10+g*.055;
        green=g*(facade?.73:.49)+14+b*.085+cool;
        blue=b*(facade?.69:.49)+25+g*.14+cool;
      }
      else if(light==='amber') { red=r*.94+12;green=g*.79+4;blue=b*.75+17; }
      else {
        const cold=light==='grotto',mist=facade?.09:0;
        red=r*(.38+mist)+g*.035+6;green=g*((cold?.56:.50)+mist)+b*.075+7;blue=b*(.57+mist)+g*.19+21;
        if(cold) {red+=5;blue+=4;}
        if(b>r*1.4 && g>r*1.1) {red-=4;green*=.91;blue+=6;}
      }
      const amount=Math.min(1,power*.17);
      const channel=(base:number,lit:number)=>Math.min(255,Math.max(0,Math.round(base+amount*(lit-base))));
      color=channel(red,r*1.18+39)*65536+channel(green,g*.91+10)*256+channel(blue,b*.63+8);
      table.set(id,color);
    }
    d[i]=color>>16;d[i+1]=(color>>8)&255;d[i+2]=color&255;
  }
  p.ctx.putImageData(pixels,0,0);
  return inkCanvas(p.canvas);
}
export function gradeProp(source:HTMLCanvasElement,light:Light) {
  if(light==='sun') return source;
  const p=new Pixels(source.width,source.height);
  p.ctx.drawImage(source,0,0);
  return lighting(p,light,[],true);
}

export function eveningMeadow(source:HTMLCanvasElement,light:Light){
  if(light==='sun')return source;
  const p=new Pixels(source.width,source.height);
  p.ctx.drawImage(source,0,0);
  const lamps=[[104,165,88],[146,162,72],[214,158,78],[268,137,86],[386,168,84],
    [47,181,66],[48,210,60],[129,274,72],[319,262,60],[459,185,58]];
  return lighting(p,light,lamps.map(([x,y,radius])=>({x,y,radius})));
}

function bridge(p:Pixels,r:Region) {
  const grid=r.grid!,tile=(x:number,y:number)=>grid.terrain[y]?.[x];
  const wood=['#b67257','#af6145','#ad8c67','#b67257','#97785e'];
  // A skewed crossing must have one orientation. Count the banks of the
  // whole deck rather than letting individual corner tiles choose the grain.
  const decks=new Map<number,boolean>();
  const horizontalAt=(x:number,y:number)=>{
    const id=(i:number,j:number)=>i+j*grid.width,known=decks.get(id(x,y));
    if(known!==undefined) return known;
    const queue=[[x,y]],seen=new Set([id(x,y)]);
    let rows=0,columns=0;
    for(const [a,b] of queue) for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const key=id(a+u,b+v),c=tile(a+u,b+v);
      if(c==='b') {if(!seen.has(key)) {seen.add(key);queue.push([a+u,b+v]);}}
      else if(c==='w') {if(u) rows--;else columns--;}
      else if(c) {const n=c==='p'||c==='c'?3:1;if(u) rows+=n;else columns+=n;}
    }
    const xs=queue.map(([a])=>a),ys=queue.map(([,b])=>b);
    const w=Math.max(...xs)-Math.min(...xs)+1,h=Math.max(...ys)-Math.min(...ys)+1;
    const horizontal=w>=h*1.6 || h<w*1.6 && rows>columns;
    for(const k of seen) decks.set(k,horizontal);
    return horizontal;
  };
  for(let j=0;j<grid.height;j++) for(let i=0;i<grid.width;i++) {
    if(tile(i,j)!=='b') continue;
    const x=i*TILE,y=j*TILE;
    const rng=random(Math.floor(noise(i,j,r.seed)*1e9));
    const here=(u:number,v:number)=>tile(i+u,j+v);
    if(r.surfaceKey==='moon-crossing' && j===12) {
      const b=y+6+Math.round(rng()*3);
      p.oval(x+8,b+2,7,4,'#215371');p.oval(x+8,b+1,7,4,'#407787');
      p.oval(x+8,b,7,4,'#b0a084');p.oval(x+8,b-1,6,3,'#ffedbf');
      p.rect(x+6,b-3,5,1,'#fff5da');continue;
    }
    const horizontal=horizontalAt(i,j);
    p.ctx.save();
    p.ctx.translate(x,y);
    if(horizontal){p.ctx.translate(16,0);p.ctx.rotate(Math.PI/2);}
    p.rect(0,0,16,16,'#503332');
    for(let j=0;j<4;j++) {
      const t=j*4;
      p.rect(0,t,16,3,wood[Math.floor(rng()*wood.length)]);
      p.rect(0,t,16,1,rng()<.5?'#d59074':'#c78054');
      p.rect(Math.floor(rng()*10),t+1,2+Math.floor(rng()*4),1,'#906043');
      if(rng()<.4) p.rect(Math.floor(rng()*13),t+2,2,1,'#d59074');
    }
    for(const edge of [-1,1]) {
      const kind=horizontal?here(0,edge):here(edge,0);
      if(kind==='b') continue;
      const u=edge<0?0:13;
      p.rect(u,0,3,16,'#492929');
      p.rect(u+1,0,2,16,'#905741');
      p.rect(u+1,0,1,16,'#d59074');
      for(const v of [2,12]) {
        p.rect(u+1,v,2,2,'#423043');p.rect(u+1,v,1,1,'#cccfbf');
      }
    }
    p.ctx.restore();
  }
  // The outside uprights are one post per end or bend, all on the water
  // side of the crossing. They never cut across the player's route.
  for(let j=0;j<grid.height;j++) for(let i=0;i<grid.width;i++){
    if(tile(i,j)!=='b'||(r.surfaceKey==='moon-crossing' && j===12))continue;
    const horizontal=horizontalAt(i,j);
    for(const sign of [-1,1]){
      if(tile(i+(horizontal?0:sign),j+(horizontal?sign:0))!=='w') continue;
      const along=(d:number)=>horizontal?tile(i+d,j):tile(i,j+d);
      if(along(1)==='b'&&along(-1)==='b'&&(horizontal?i:j)%3!==0)continue;
      const x=i*TILE+(horizontal?8:8+sign*8),y=j*TILE+(horizontal?8+sign*8:9);
      p.rect(x-3,y-7,6,10,'#423043');p.rect(x-2,y-6,4,8,'#775140');
      p.rect(x-2,y-5,1,6,'#af6145');p.rect(x-3,y-4,6,2,'#b99670');p.rect(x-3,y-4,4,1,'#e4c79b');
      p.rect(x-2,y-8,4,1,'#423043');p.rect(x-2,y-7,4,2,'#c6a27a');
      p.rect(x-2,y-7,3,1,'#e4c79b');
    }
  }
}

function water(p:Pixels,r:Region) {
  const {width,height,terrain}=r.grid!,mood=settingFor(r);
  const wet=(x:number,y:number)=>terrain[y]?.[x]==='w';
  const green=mood.kind==='wood'||mood.kind==='road'||mood.kind==='mill';
  const pool=mood.kind==='quarry',oasis=mood.kind==='oasis';
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    if(!wet(i,j)) continue;
    const x=i*TILE,y=j*TILE,seed=r.seed+53;
    const rng=random(Math.floor(noise(i,j,seed)*1e9));
    const left=i>0&&!wet(i-1,j),right=i+1<width&&!wet(i+1,j),
      top=j>0&&!wet(i,j-1),bottom=j+1<height&&!wet(i,j+1);
    for(let v=0;v<TILE;v++) for(let u=0;u<TILE;u+=2) {
      const a=x+u,b=y+v;
      const bank=Math.min(left?u:19,right?14-u:19,top?v:19,bottom?15-v:19);
      const edge=bank+noise(a>>2,b>>2,seed)*2;
      if(edge<1.45) continue;
      const current=Math.sin(.064*a+.57*b)+Math.sin(.016*a-.28*b)+noise(a>>3,b>>1,seed);
      let tone=pool?'#23698b':current>1.6?'#309ab3':current<-.7?'#23698b':'#2683a4';
      if(oasis)tone=current>1.6?'#69bfc2':current<-.68?'#2683a4':'#309ab3';
      if(top && v<4+noise(a>>2,j,seed)*4 || left && u<2) tone='#215371';
      if(edge<3.8) tone=top?'#23698b':'#4dabb8';
      if(edge<2.3 && rng()<.47) tone='#9dd6ce';
      p.rect(a,b,2,1,tone);
    }
    for(let dot=0;dot<3;dot++) {
      const xx=x+2+Math.floor(rng()*10),yy=y+2+Math.floor(rng()*11);
      if(rng()<.65) p.rect(xx,yy,2+rng()*5,1,pool?'#407787':dot===0?'#69bfc2':'#309ab3');
    }
    if(top && (terrain[j-1][i]!=='b')){
      const rock=terrain[j-1][i]==='c';
      for(let u=0;u<TILE;u+=4) {
        const h=1+Math.floor(rng()*3);
        p.rect(x+u,y-1,4,h+1,rock?'#536172':'#695456');
        p.rect(x+u,y-1,4,h,rock?'#808881':'#97785e');
        p.rect(x+u,y-2,4,1,rock?'#aeb7b6':'#c6a27a');
        p.rect(x+u+1,y+h+1,3,1,'#69bfc2');
      }
    }
    if(green && (left||right||bottom) && rng()<.42 && terrain[j+1]?.[i]!=='b') {
      const a=x+(left?4:right?10:7),b=y+(bottom?12:8);
      p.oval(a,b,5,2,'#215371');
      p.oval(a,b-1,4,2,'#318044');p.rect(a-3,b-2,6,1,'#70c34e');
      p.rect(a,b-1,3,1,'#23698b');
      if(rng()<.38) {p.rect(a-2,b-3,3,2,'#d7adac');p.rect(a-1,b-4,1,2,'#fff5da');}
    }
  }
}

function tailrace(p:Pixels,r:Region) {
  const {width,height,terrain}=r.grid!,rng=random(6551+r.seed);
  // Put the damp strip, stepping stones and reeds along the actual banks.
  // Each bridge landing stays clear regardless of the chosen layout.
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    const cell=terrain[j][i],x=i*TILE,y=j*TILE;
    if(cell==='c') {
      if(rng()<.25) {
        p.rect(x,y-1,7,1,'#597951');p.rect(x+2,y-2,3,1,'#729460');
        p.line(x+2,y,x+1,y-4,'#91a864');
      }
      continue;
    }
    if(cell!=='p' && cell!=='s')continue;
    const side=terrain[j-1]?.[i]==='w'?-1:terrain[j+1]?.[i]==='w'?1:0;
    if(!side)continue;
    const edge=y+(side<0?0:TILE-1);
    for(let k=0;k<TILE;k+=2) {
      const deep=2+Math.floor(2*Math.sin((x+k)*.115)+rng()*3);
      p.rect(x+k,edge-(side>0?deep:0),2,deep+1,'#ad8c67');
      if(rng()<.32)p.rect(x+k,edge-side*(deep+1),2,1,'#daba8d');
    }
    const a=x+5+Math.floor(rng()*7),b=edge-side*2;
    if(i===0 || !(terrain[j+side][i-1]==='w' && terrain[j+side][i+1]==='w'))continue;
    if(rng()<.43) {
      p.oval(a,b,6,2,'#775140');p.oval(a,b-1,5,2,'#95988a');
      p.rect(a-3,b-3,4,1,'#dacd9f');p.rect(a+4,b,3,1,'#b0a084');
    } else {
      p.oval(a,b,7,2,'#405e50');
      for(let n=-5;n<=5;n+=2){
        const h=3+Math.floor(rng()*8),u=a+n,v=b-h;
        p.line(a+Math.floor(n*.6),b,u,v,'#205343');p.line(a+Math.floor(n*.6),b-1,u+1,v,'#91a864');
        if(h>7){p.rect(u,v-2,2,4,'#775140');p.rect(u,v-3,1,3,'#f6b44f');}
      }
    }
  }
}

function wornQuay(p:Pixels,r:Region) {
  const {terrain,width,height}=r.grid!;
  const lane=(u:number,v:number)=>terrain[v>>4]?.[u>>4]==='p';
  // Offset stone courses on the main path. Leave the old quayside bricks
  // on the sea wall and the timber grain on the jetties.
  for(let y=0;y<height*TILE;y+=6) {
    let x=-(y%12?9:3);
    while(x<width*TILE) {
      const n=noise(x,y,r.seed+52),w=8+Math.floor(n*9);
      if(lane(x+(w>>1),y+2)) {
        const tint=n<.3?'#b0a084':n>.78?'#b99670':'#c3aa87';
        for(let v=0;v<6;v++)for(let u=0;u<w;u++) {
          const a=x+u,b=y+v;
          if(!lane(a,b))continue;
          const corner=(u<=1 || u===w-2) && (v===0||v===4);
          const joint=v===5||u===w-1||corner;
          const edge=!(lane(a-4,b)&&lane(a+4,b)&&lane(a,b-3)&&lane(a,b+3));
          if(edge && noise(a>>1,b>>1,r.seed+93)>.53)continue;
          const chip=noise(a>>1,b,r.seed);
          if(joint && chip<.18)continue;
          p.rect(a,b,1,1,joint?'#9d8c72':(v===0 && chip>.48)?'#daba8d':chip>.976?'#b0a084':tint);
        }
      }
      x+=w;
    }
  }
  // Woven runners project a few pixels in front of the stalls. Clip each
  // row to dry paving so a small, author-placed tent never paints the river.
  if(localTrade(r)==='pilot')return;
  for(const o of r.props)if(o.kind==='stall'){
    const x=o.x*TILE+8,y=o.y*TILE+12,blue=noise(o.x,o.y,r.seed)<.5;
    const base=blue?'#407787':'#a33740',dark=blue?'#284758':'#722438';
    for(let j=0;j<13;j++)for(let u=-18;u<=18;u++){
      const at=terrain[(y+j)>>4]?.[(x+u)>>4];
      if(!at || at==='w'||at==='b')continue;
      const v=Math.abs(u);
      const diamond=Math.abs(v%8-4)+Math.abs(j-5);
      const c=j===12?(v%3===1?'#daba8d':''):j===11||v===18?dark:
        j===9||v===16?'#daba8d':diamond===2?'#d59074':diamond===0?'#f0d8a4':base;
      if(c)p.rect(x+u,y+j,1,1,c);
    }
  }
}

function flowers(p:Pixels,r:Region) {
  const {width,height,terrain}=r.grid!,mood=settingFor(r);
  const rng=random(r.seed+247);
  const field=r.id==='whitebriar'||mood.kind==='wood'||mood.kind==='mill'||mood.kind==='road' && r.id!=='banner-pass';
  const rock=mood.kind==='quarry';
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    if(terrain[j][i]!=='g' || rng()>(mood.kind==='wood'?.23:.17)) continue;
    const x=i*TILE+6+Math.floor(rng()*4),y=j*TILE+5+Math.floor(rng()*9);
    if(rock) {
      p.oval(x,y,7,2,'#414758');
      for(let n=-1;n<=1;n++) {
        const u=x+n*4,v=y-3-Math.floor(rng()*9);
        p.poly([[u-2,y],[u-2,v+3],[u,v],[u+2,v+2],[u+2,y]],'#407787');
        p.line(u-1,y-2,u,v,'#77b8b3');p.rect(u,v+1,1,3,'#c2e4d1');
      }
    } else if(mood.kind==='wood' && rng()<.32) {
      const spots=rng()<.5?'#e67547':'#d59074';
      p.oval(x,y,6,2,'#405e50');
      for(const [u,n] of [[x-3,3],[x+2,6]]){
        p.rect(u,y-n,2,n,'#daba8d');p.rect(u+1,y-1,2,1,'#97785e');
        p.rect(u-2,y-n,6,2,'#633634');p.rect(u-2,y-n-1,6,2,spots);
        p.rect(u-1,y-n-2,4,2,spots);p.rect(u-1,y-n-1,2,1,'#fff5da');
      }
    } else if(field) {
      const petals=rng()>.5?'#d7adac':'#f0d8a4';
      p.oval(x,y,7,2,'#507153');
      for(let n=0;n<5;n++) {
        const a=x-6+Math.floor(rng()*12),b=y+Math.floor(rng()*4)-2;
        p.line(a,b,a-2,b-3,'#819e62');p.rect(a-1,b,3,1,'#a4b66f');
        if(n%2===0) {p.rect(a-3,b-4,3,2,petals);p.rect(a-2,b-4,1,1,'#f6b44f');}
      }
    }
  }
}

// This is the sole post-paint stage for both built-in and authored tile maps.
// Choose an open three-tile patch by the far bank. Never paint the
// reflection over a footbridge or move a fishing spot to make it fit.
function stillMoon(p:Pixels,r:Region){
  const {width,height,terrain}=r.grid!,wet=(x:number,y:number)=>terrain[y]?.[x]==='w';
  let best=Infinity,cx=0,cy=0;
  for(let j=1;j<height-1;j++)for(let i=1;i<width-1;i++){
    if(!wet(i,j))continue;
    const a=i*TILE+8,b=j*TILE+8;
    const k=(i-width*.52)**2+(j-height*.39)**2;
    if(k<best && [-1,0,1].every(y=>[-1,0,1].every(x=>wet(i+x,j+y)))){
      best=k;cx=a;cy=b;
    }
    if(noise(i,j,r.seed+11)<.67)continue;
    const u=a-4+(i*47+j*17)%9,v=b-3+(i*7+j*9)%6;
    p.rect(u-3,v,7,1,'#4397ad');p.rect(u-1,v,3,1,'#a9e2d9');
    p.rect(u,v-1,1,3,'#7dcac8');
  }
  if(!cx)return;
  for(let i=-16;i<=16;i++){
    const dx=Math.round(1.3*Math.sin(i*1.67));
    const w=Math.round(Math.sqrt(16*16-i*i));
    const x=cx+dx,y=cy+i;
    if(i%3)p.rect(x-w,y,w*2+1,1,'#2c829d');
    if(i%4===0)p.rect(x-w-3,y,w+3,1,'#4099ac');
    for(let j=-9;j<=9;j++){
      if((j-3)**2+(i+3)**2<72)continue;
      const d=j*j+i*i;
      if(d<=79)p.rect(x+j,y,1,1,i===3||i===-4?'#7dcac8':d>66?'#a9e2d9':'#ffeebc');
    }
    if(i>8&&i%3===0)p.rect(x-9+dx*4,y,7+dx*3,1,i===12?'#cde6cc':'#77bdc2');
  }
}

export function finishLandscape(p:Pixels,r:Region,illumination?:Light) {
  const place=settingFor(r),light=illumination??place.light,kind=place.kind;
  const trade=localTrade(r);
  if(kind==='quay') wornQuay(p,r);
  if(kind==='fort' && trade!=='chapel') fortFloor(p,r);
  const season=seasonHere(r);
  if(season!=='snow' && kind!=='oasis')flowers(p,r);
  if(season)seasonalFloor(p,r,season);
  water(p,r);
  if(kind==='mill') tailrace(p,r);
  if(trade==='rink')iceCourt(p,r);
  if(trade==='reef')reefFloor(p,r);
  bridge(p,r);
  if(trade==='chapel') {
    // Small sunlit patches from the clerestory, set into the paved court.
    const stones=r.grid!.terrain;
    for(const row of r.props.filter(t=>t.kind==='ruin'||t.kind==='wall-fragment')){
      if(row.kind==='wall-fragment' && row.x%2 && (r.props.some(v=>v.x===row.x && v.y>row.y && v.kind===row.kind)||row.x%3))continue;
      for(let off=1;off<=3;off++) {
        const x=row.x*TILE+5-off*3,y=(row.y+off)*TILE;
        if(!/[pcs]/.test(stones[y>>4]?.[x>>4]??'') || r.props.some(v=>v.x===row.x && v.y===row.y+off))continue;
        const glow=['#daba8d','#d7adac','#e4c79b','#dadc9f'][(row.x+off)%4];
        p.ctx.globalAlpha=.58;
        p.poly([[x,y],[x+6,y],[x+4,y+9],[x+2,y+11],[x-1,y+11],[x-3,y+9]],glow);
        p.ctx.globalAlpha=1;
        p.rect(x+1,y+3,3,1,'#f0d8a4');p.rect(x-1,y+7,1,1,'#ffedbf');
      }
    }
  }
  if(trade==='belfry' && r.grid) {
    for(const [row,tiles] of r.grid.terrain.entries()){
      for(const [col,tile] of [...tiles].entries()){
        if(!/[sp]/.test(tile))continue;
        const x=col*TILE,y=row*TILE;
        const stone=tile==='s'||noise(col,row,r.seed)>.89;
        if(stone){
          for(const [j,dx] of [1,6,0].entries()){
            const a=x+dx,b=y+j*5+1,n=6+Math.floor(noise(col,row+j,r.seed)*5);
            p.rect(a,b+1,n,4,'#9d8c72');p.rect(a,b,n,4,'#c3b493');
            p.rect(a+1,b,n-3,1,'#e4c79b');p.rect(a,b+3,2,1,'#b0a084');
          }
        }
      }
    }
  }
  const venue=playhouse(r);
  if(venue)houseFloor(p,r,venue);
  const pools:Pool[]=[];
  if(trade==='belfry'){
    for(const v of r.props)if(v.kind==='ruin')pools.push({x:v.x*TILE+8,y:v.y*TILE+17,radius:47});
    for(const v of r.places)if(v.kind==='sign' && /钟|听声|报晓/.test(v.name))pools.push({x:v.x*TILE+8,y:v.y*TILE+10,radius:27});
  }
  const fort=kind==='fort';
  for(const {kind,x,y} of r.props) {
    if(kind==='ruin'&&fort)for(const dx of [-16,16]){
      pools.push({x:x*TILE+8+dx,y:y*TILE+12,radius:32});
    }
    const radius=kind==='lantern'?37:kind==='stall'?35:kind==='boat'?25:kind==='lodge'||kind==='cottage'?31:0;
    if(radius) pools.push({x:x*TILE+8,y:y*TILE+(kind==='boat'?10:16),radius});
  }
  const patrol=r.episode?.moments?.find(m=>m.trial==='patrol');
  for(const o of r.places ?? []) {
    if(patrol && o.id.endsWith('/'+patrol.at))pools.push({x:o.x*TILE+8,y:o.y*TILE+13,radius:36});
    if(light!=='shade' && (o.kind==='speaker'||o.kind==='merchant')) pools.push({x:o.x*TILE+8,y:o.y*TILE+13,radius:20});
    if(o.id==='seed/vale/island') pools.push({x:o.x*TILE+8,y:o.y*TILE+13,radius:50});
  }
  lighting(p,light,light==='shade'?[]:pools);
  if(light==='mist' && kind==='quay' && withHorizon(r))mistyHorizon(p,0,p.canvas.width,0,r.seed);
  if(kind==='oasis' && light==='moon')stillMoon(p,r);
  if(kind==='quarry') layTrack(p,haulLine(r));
  if(light==='moon'||light==='grotto'||light==='amber'||light==='mist') {
    if(r.surfaceKey==='moon-crossing') for(let x=0;x<r.grid!.width;x++) if(r.grid!.terrain[12][x]==='b') {
      const a=x*TILE+8,b=12*TILE+8;
      p.oval(a,b,5,2,'#a0cdbe');p.rect(a-3,b-2,5,1,'#fff5da');
    }
    for(const {x,y} of pools) for(let i=0;i<14;i++) {
      const v=y+2+i*2;
      if(r.grid!.terrain[v>>4]?.[x>>4]!=='w') continue;
      const width=1+Math.floor(noise(x,i,r.seed)*10),u=x-5+noise(i,x,r.seed)*11;
      p.rect(u-width/2,v,width,1,i===1?'#ffda76':i%4?'#e67547':'#f6b44f');
    }
  }
  return inkCanvas(p.canvas);
}

export function withHorizon(r:Region) {
  return !!r.grid && r.grid.height>3 && r.grid.terrain.slice(0,3).every(row=>/^w+$/.test(row));
}
