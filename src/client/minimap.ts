import { blocks, geometry, trailDistance, TILE, WIDTH, HEIGHT, type Region } from '../../content/seed/regions';
import { villageYard } from '../../content/seed/white-maps';
import { grovePieces } from '../contracts/assets';
import { white } from '../contracts/whitebriar';
import {landscapeFor,tradeFronts,type TradeFront} from '../contracts/landscape';
import {localTrade,playhouse} from '../contracts/venue';
import {haulLine} from './quarry-floor';
import {Pixels,noise} from './pixels';
import {cottage,tree} from './atlas-art';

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
const storefronts:Record<TradeFront,string>={post:'邮局',net:'晾网架',pilot:'引航灯塔',boathouse:'船坞',kite:'风筝铺','wind-gate':'风铃门',glass:'玻璃花房',
  chapel:'花窗礼堂',belfry:'鸣钟楼',bakery:'面包房',reef:'珊瑚塔楼',rink:'冰场帐篷'};

export function regionLandmarks(region:Region):readonly RegionLandmark[] {
  const existing=landmarks.get(region);
  if(existing) return existing;
  const result:RegionLandmark[]=[];
  const stage=playhouse(region);
  const {kind}=landscapeFor(region.name,region.episode?.site?.soundscape),mine=kind==='quarry';
  const workshops=tradeFronts(localTrade(region),region.props,kind==='quay');
  if(region.id===white.village) {
    for(const [i, item] of villageYard.entries()) {
      if(item.map) result.push({...item.map,id:'yard/'+i,kind:item.map.name?'building':'feature'});
    }
  }
  for(const [i, prop] of region.props.entries()) {
    const id='prop/'+i;
    const pieces=grovePieces(prop.kind);
    if(stage?.quay && pieces){
      result.push({id,kind:'feature',name:'白帆桅杆',x:prop.x,y:prop.y,w:1,h:1});
      continue;
    }
    const shop=workshops.get(prop);
    if(!shop && (pieces || prop.kind==='oak' || prop.kind==='pine')) {
      // Use the same tree offsets as the scene composition, ignoring grass and stones.
      const offsets=pieces?.filter(piece=>piece.asset==='oak' || piece.asset==='small-oak')
        .map(piece=>piece.x/TILE) ?? [0];
      for(const [n, dx] of offsets.entries()) result.push({id:id+'/'+n,kind:mine?'feature':'tree',
        x:prop.x+dx-.4,y:prop.y-.7,w:1.8,h:1.8});
      continue;
    }
    const name=shop?storefronts[shop]:kind==='oasis'&&prop.kind==='ruin'?'琉璃拱门':mine && prop.kind==='ruin'?'井架':kind==='mill' && prop.kind==='lodge'?'磨坊':propNames[prop.kind];
    if(!name) continue;
    if(!shop && !buildingKinds.includes(prop.kind)) {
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
    const platform=stage && stage.a===xMin && stage.top===yMin;
    result.push({id:'bridge/'+cell,kind:'bridge',name:platform?'戏台':'木桥',x:xMin,y:yMin,w:xMax-xMin+1,h:yMax-yMin+1});
  }
  landmarks.set(region,result);
  return result;
}

const charts=new WeakMap<Region,HTMLCanvasElement>();
function makeBaseMap(region:Region,detailed:boolean) {
  const w=region.grid?.width ?? WIDTH,h=region.grid?.height ?? HEIGHT;
  const unit=detailed?10:5,paint=new Pixels(w*unit,h*unit),{ctx,canvas}=paint;
  const {light,kind}=landscapeFor(region.name,region.episode?.site?.soundscape);
  const mine=kind==='quarry',night=light==='moon',desert=kind==='oasis';
  const shop=localTrade(region);
  const stage=playhouse(region);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const tile=region.grid?.terrain[y][x];
    const boards=stage?.quay && (tile==='g'||tile==='p');
    const surface=tile==='b'||boards?'bridge':geometry(region,x,y);
    const path=tile ? tile==='p' : trailDistance(region,x,y)<0;
    const blocked=tile && region.grid?.blocked?.[y]?.[x]==='1';
    ctx.fillStyle=surface==='water'?(mine||night?'#59407e':'#7653a6'):boards?'#ad8c67':surface==='bridge'?'#967450':
      shop==='rink'?(tile==='c'?'#87a7ed':path?'#d3af80':'#d7e0ff'):
      shop==='reef'?(tile==='c'?'#d7adac':'#e4c79b'):
      desert?(path?'#b99670':tile==='s'||tile==='c'?'#d3af80':night?'#a19a60':'#e4c79b'):
      mine?(tile==='c'?'#8995a0':path||tile==='s'?'#b0a084':'#687685'):
      tile==='c'?(night?'#b88a70':'#c3b395'):surface==='sand'||path?(night?'#b0a084':'#e5c78b'):
      blocked?(region.id==='banner-pass'?'#536172':'#d78961'):night?'#ad4541':'#f4bb73';
    ctx.fillRect(x*unit,y*unit,unit,unit);
    if(!detailed)continue;
    const a=x*unit,b=y*unit,n=noise(x,y,region.seed);
    if(surface==='water'){
      const shore=(xx:number,yy:number)=>geometry(region,xx,yy)!=='water'||region.grid?.terrain[yy]?.[xx]==='b';
      const high=night||mine?'#607ec8':'#bcd5ff',low=night||mine?'#452856':'#59407e';
      if(y && shore(x,y-1))paint.rect(a,b,10,2,low);
      if(y<h-1 && shore(x,y+1))paint.rect(a,b+9,10,1,high);
      if(x && shore(x-1,y))paint.rect(a,b,1,10,low);
      if(x<w-1 && shore(x+1,y))paint.rect(a+9,b,1,10,high);
      if(n>.28)paint.rect(a+1+n*3,b+3+n*4,n*4,1,high);
      if(n>.75)paint.rect(a+5,b+4,3,1,'#87a7ed');
    } else if(surface==='bridge'){
      const across=geometry(region,x,y-1)==='water'||geometry(region,x,y+1)==='water';
      for(let i=0;i<10;i+=5){
        paint.rect(a+(across?i:0),b+(across?0:i),across?1:10,across?10:1,'#633634');
        paint.rect(a+(across?i+1:0),b+(across?0:i+1),across?1:10,across?10:1,'#daba8d');
      }
    } else if(path||tile==='s'||surface==='sand'){
      paint.rect(a+2+4*n,b+1+7*n,2,1,mine||night?'#b88a70':'#c6a27a');
      if(n>.6)paint.rect(a+2,b+5,3,1,night||mine?'#c3b493':'#ffedbf');
    } else if(tile==='c'||blocked) {
      paint.rect(a+1,b+2,5,1,mine||blocked?'#86576a':'#b0a084');
      paint.rect(a+5,b+7,4,1,mine||blocked?'#a97274':'#c3b493');
    } else if(n>.5){
      paint.line(a+3,b+6,a+2,b+4,mine?'#414758':night?'#67324c':'#e77640');
      paint.line(a+4,b+6,a+5,b+4,mine?'#536172':night?'#d75842':'#e79751');
      if(n>.9)paint.rect(a+5,b+3,2,1,mine?'#a1baf9':'#f0d8a4');
    }
  }
  if(stage){
    const x=stage.a*unit,y=stage.top*unit,w=(stage.b-stage.a+1)*unit;
    paint.rect(x,y,w,unit,'#a33740');paint.rect(x,y+unit-1,w,1,'#ffda76');
    paint.rect(x,y,unit,unit*2,'#722438');paint.rect(x+w-unit,y,unit,unit*2,'#722438');
  }
  if(mine && region.grid) {
    const route=haulLine(region);
    ctx.fillStyle='#423043';
    for(const [i,q] of route.entries()) {
      const before=route[i-1]??q;
      ctx.fillRect(Math.min(q.x,before.x)*unit+(unit>>1),Math.min(q.y,before.y)*unit+(unit>>1),
        1+unit*Math.abs(q.x-before.x),1+unit*Math.abs(q.y-before.y));
    }
    ctx.fillStyle='#59407e';
    for(const rock of region.props.filter(p=>p.kind==='rock'||p.kind==='wall-fragment'))
      ctx.fillRect(rock.x*unit,rock.y*unit,unit,unit);
  }
  for(const landmark of regionLandmarks(region)) {
    const {kind,x,y,w,h}=landmark;
    if(kind==='bridge') continue;
    if(detailed){
      const a=Math.round((x+w/2)*unit),b=Math.round((y+h/2)*unit),mid=Math.round(y*unit);
      if(kind==='tree'&&desert){
        paint.oval(a,b+6,6,2,'#b99670');paint.line(a+1,b+6,a,b-4,'#633634');
        for(const d of [-1,1])for(const k of [-1,1])paint.poly([[a,b-3],[a+4*d,b-4+k*3],[a+8*d,b-2+k*3],[a+4*d,b-2+k*3]],'#65223d');
        paint.rect(a-1,b-4,3,3,'#e67547');
      }else if(kind==='tree'){
        paint.oval(a,b+5,8,3,night?'#67324c':'#e77640');
        tree(paint,a-3,b+6,5);tree(paint,a+3,b+7,8);
      }else if(kind==='building'){
        const width=Math.max(7,Math.min(15,Math.round(w*unit*.37)));
        paint.oval(a,b+5,width+3,4,mine||night?'#536172':'#97785e');
        if(landmark.name==='琉璃拱门'){
          paint.oval(a,b-3,9,9,'#50307c');paint.oval(a-1,b-3,7,8,'#4786d4');paint.rect(a-1,b-15,2,6,'#f6b44f');
          paint.rect(a-11,b-4,23,11,'#633634');paint.rect(a-10,b-3,21,9,'#d59074');
          paint.rect(a-12,b-5,25,1,'#633634');paint.rect(a-3,b,7,7,'#302336');
          paint.oval(a,b+1,3,3,'#302336');paint.rect(a-1,b,2,3,'#ffda76');
        }else if(landmark.name==='井架'||landmark.name==='遗迹'){
          paint.oval(a,b-3,10,12,'#564163');paint.rect(a-11,b-6,22,12,'#564163');
          paint.rect(a-6,b-6,12,12,'#452856');paint.rect(a-10,b-9,22,3,'#b67257');
          paint.rect(a-11,b-10,24,1,'#633634');
        } else {
          cottage(paint,a,b+5,width,['瞭望楼','屋舍','磨坊'].includes(landmark.name ?? ''));
          if(landmark.name==='磨坊') {
            paint.oval(a+9,b,7,7,'#633634');paint.oval(a+9,b,6,6,'#4c609a');
            for(const [u,v] of [[0,6],[6,0],[4,4],[-4,4]])paint.line(a+9-u,b-v,a+9+u,b+v,'#e4c79b');
            paint.rect(a+8,b-1,3,3,'#503332');
          }
        }
      }else if(kind==='wagon'){
        paint.rect(a-10,b-4,20,9,'#503332');paint.oval(a,b-4,9,6,'#ffedbf');
        for(const dx of [-6,6])paint.oval(a+dx,b+5,3,3,'#633634');
      }else if(landmark.name==='菜园'){
        for(let k=-1;k<=1;k++){
          paint.rect(a-6,mid+3+3*k,14,3,'#97785e');
          for(let u=-5;u<7;u+=4)paint.rect(a+u,mid+3+3*k,3,2,'#ad4541');
        }
      }else if(mine){
        paint.poly([[a-7,b+5],[a-1,b-6],[a+4,b-3],[a+7,b+5]],'#414758');
        paint.line(a-2,b,a,b-4,'#87a7ed');
      }else paint.rect(a-5,b-3,10,6,'#97785e');
      continue;
    }
    if(kind==='tree') {
      ctx.fillStyle='#a13b33';
      ctx.beginPath();
      ctx.ellipse((x+w/2)*unit,(y+h/2)*unit,w*unit/2,h*unit/2,0,0,2*Math.PI);
      ctx.fill();
      continue;
    }
    ctx.fillStyle=kind==='building'?'#8c6850':kind==='wagon'?'#755343':mine?'#414758':'#b57539';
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

export function drawMinimap(canvas:HTMLCanvasElement,region:Region,detailed=false) {
  const cache=detailed?charts:baseMaps;
  let base=cache.get(region);
  if(!base) {
    base=makeBaseMap(region,detailed);
    cache.set(region,base);
  }
  canvas.width=base.width;
  canvas.height=base.height;
  canvas.getContext('2d')!.drawImage(base,0,0);
}
