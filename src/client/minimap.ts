import { blocks, geometry, trailDistance, TILE, WIDTH, HEIGHT, type Region } from '../../content/seed/regions';
import { villageYard } from '../../content/seed/white-maps';
import { grovePieces } from '../contracts/assets';
import { white } from '../contracts/whitebriar';

export type RegionLandmark = {
  id:string;
  name?:string;
  kind:'building'|'tree'|'bridge'|'wagon'|'feature';
  x:number;
  y:number;
  w:number;
  h:number;
};

const landmarks = new WeakMap<Region, readonly RegionLandmark[]>();
const baseMaps = new WeakMap<Region, HTMLCanvasElement>();
const propNames:Partial<Record<Region['props'][number]['kind'],string>> = {
  lodge:'旅店', cottage:'屋舍', stall:'货摊', ruin:'遗迹', garden:'菜园', dock:'码头', well:'水井', boat:'小船'
};
const buildingKinds:readonly string[] = ['lodge','cottage','stall','ruin'];

export function regionLandmarks(region:Region):readonly RegionLandmark[] {
  const existing=landmarks.get(region);
  if(existing) return existing;
  const result:RegionLandmark[]=[];
  if(region.id===white.village) {
    for(const [i, item] of villageYard.entries()) {
      if(item.map) result.push({...item.map,id:'yard/'+i,kind:item.map.name?'building':'feature'});
    }
  }
  for(const [i, prop] of region.props.entries()) {
    const id='prop/'+i;
    const pieces=grovePieces(prop.kind);
    if(pieces || prop.kind==='oak' || prop.kind==='pine') {
      // Use the same tree offsets as the scene composition, ignoring grass and stones.
      const offsets=pieces?.filter(piece=>piece.asset==='oak' || piece.asset==='small-oak')
        .map(piece=>piece.x/TILE) ?? [0];
      for(const [n, dx] of offsets.entries()) result.push({id:id+'/'+n,kind:'tree',
        x:prop.x+dx-.4,y:prop.y-.7,w:1.8,h:1.8});
      continue;
    }
    const name=propNames[prop.kind];
    if(!name) continue;
    if(!buildingKinds.includes(prop.kind)) {
      result.push({id,kind:'feature',name,x:prop.x,y:prop.y,w:1,h:1});
      continue;
    }
    const footprint=[];
    for(let y=prop.y-2;y<=prop.y;y++) for(let x=prop.x-2;x<=prop.x+2;x++) {
      if(blocks(prop,{x,y})) footprint.push({x,y});
    }
    const x=Math.min(...footprint.map(p=>p.x)),y=Math.min(...footprint.map(p=>p.y));
    result.push({id,kind:'building',name,x,y,
      w:Math.max(...footprint.map(p=>p.x))-x+1,h:Math.max(...footprint.map(p=>p.y))-y+1});
  }
  const wagon=region.places.find(place=>place.id===white.wagon);
  if(wagon) result.push({id:wagon.id,kind:'wagon',name:wagon.name,x:wagon.x-.5,y:wagon.y-1,w:2,h:2});

  const w=region.grid?.width ?? WIDTH,h=region.grid?.height ?? HEIGHT;
  const bridgeCells=new Set<number>();
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if(region.grid?.terrain[y][x]==='b' || geometry(region,x,y)==='bridge') bridgeCells.add(y*w+x);
  }
  for(const cell of bridgeCells) {
    const cluster=[cell];
    bridgeCells.delete(cell);
    let xMin=w,yMin=h,xMax=0,yMax=0;
    for(const index of cluster) {
      const x=index%w,y=Math.floor(index/w);
      xMin=Math.min(xMin,x);xMax=Math.max(xMax,x);
      yMin=Math.min(yMin,y);yMax=Math.max(yMax,y);
      for(const [nx,ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]) {
        if(nx>=0 && nx<w && ny>=0 && ny<h && bridgeCells.delete(ny*w+nx)) cluster.push(ny*w+nx);
      }
    }
    result.push({id:'bridge/'+cell,kind:'bridge',name:'木桥',x:xMin,y:yMin,w:xMax-xMin+1,h:yMax-yMin+1});
  }
  landmarks.set(region,result);
  return result;
}

function makeBaseMap(region:Region) {
  const canvas=document.createElement('canvas');
  const w=region.grid?.width ?? WIDTH,h=region.grid?.height ?? HEIGHT;
  const unit=5;
  canvas.width=w*unit;
  canvas.height=h*unit;
  const ctx=canvas.getContext('2d')!;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const tile=region.grid?.terrain[y][x];
    const surface=tile==='b'?'bridge':geometry(region,x,y);
    const path=tile ? tile==='p' : trailDistance(region,x,y)<0;
    ctx.fillStyle=surface==='water'?'#4a827b':surface==='bridge'?'#967450':
      tile==='c'?'#c3b395':surface==='sand'||path?'#e5c78b':tile && region.grid?.blocked[y][x]==='1'?'#8f9a75':'#aeb787';
    ctx.fillRect(x*unit,y*unit,unit,unit);
  }
  for(const landmark of regionLandmarks(region)) {
    const {kind,x,y,w,h}=landmark;
    if(kind==='bridge') continue;
    if(kind==='tree') {
      ctx.fillStyle='#526f54';
      ctx.beginPath();
      ctx.ellipse((x+w/2)*unit,(y+h/2)*unit,w*unit/2,h*unit/2,0,0,2*Math.PI);
      ctx.fill();
      continue;
    }
    ctx.fillStyle=kind==='building'?'#8c6850':kind==='wagon'?'#755343':'#969166';
    ctx.fillRect(x*unit,y*unit,w*unit,h*unit);
    if(kind==='building' || kind==='wagon') {
      ctx.fillStyle=kind==='building'?'#b08862':'#efc489';
      ctx.fillRect(x*unit+1,y*unit+1,w*unit-2,h*unit-2);
    }
  }
  ctx.fillStyle='#f5dfa2';
  for(const exit of region.exits) ctx.fillRect(exit.x*unit,exit.y*unit,unit,unit);
  return canvas;
}

export function drawMinimap(canvas:HTMLCanvasElement,region:Region) {
  let base=baseMaps.get(region);
  if(!base) {
    base=makeBaseMap(region);
    baseMaps.set(region,base);
  }
  canvas.width=base.width;
  canvas.height=base.height;
  canvas.getContext('2d')!.drawImage(base,0,0);
}
