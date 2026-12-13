import {blocks,TILE,type Region,type Point} from '../../content/seed/regions';
import {clueFor} from '../contracts/landscape';
import {noise,Pixels,random} from './pixels';

// Sand pockets, exposed seams and flat slate belong to the same rock bed.
// Tones are specified before the shared light and shadow pass.
export function rockFloor(p:Pixels,r:Region) {
  const {terrain,width,height}=r.grid!;
  const tile=(x:number,y:number)=>terrain[y]?.[x];
  const dim=['#626e68','#707c72','#808881','#808881','#95988a'];
  const stone=['#808881','#95988a','#95988a','#9d8c72','#b0a084'];
  const haul=['#97785e','#ad8c67','#b99670','#b99670','#c6a27a'];
  const salt=['#85665a','#97785e','#9d8c72','#ad8c67','#b99670'];
  const palettes:Record<string,string[]>={g:dim,c:stone,p:haul,s:salt};
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    const tileCode=tile(i,j),colors=palettes[tileCode];
    if(!colors) continue;
    const x=i*TILE,y=j*TILE,roll=random(noise(i,j,r.seed+91)*1e9);
    for(let a=x;a<x+TILE;a+=2) for(let b=y;b<y+TILE;b+=2) {
      const blot=Math.sin(a*.076+b*.09)+Math.cos(b*.157-a*.048)+noise(a>>2,b>>1,r.seed)*1.55;
      const index=Math.max(0,Math.min(4,Math.floor(1.55+.82*blot)));
      const edge=(a-x<2?tile(i-1,j):a-x>12?tile(i+1,j):b-y<2?tile(i,j-1):b-y>12?tile(i,j+1):'');
      const pick=palettes[edge] && roll()<.29 ? palettes[edge] : colors;
      p.rect(a,b,2,2,edge==='w'?'#56625f':pick[index]);
    }
    const xx=x+2+Math.floor(roll()*6),yy=y+3+Math.floor(roll()*10);
    if(roll()<.35) {
      p.line(xx,yy,xx+3,yy-2,colors[0]);p.line(xx+3,yy-2,xx+6,yy-1,colors[0]);
      p.rect(xx+4,yy-3,3,1,colors[4]);p.rect(xx-2,yy+1,3,1,colors[1]);
      if(tileCode==='c' && roll()<.3) p.rect(xx-1,yy,3,1,'#77b8b3');
    }
    if(roll()<(tileCode==='g'?.8:.26)){
      for(let n=0;n<3;n++) {
        const u=xx-1+Math.floor(roll()*7),v=yy+Math.floor(roll()*4);
        const w=n+1;
        p.rect(u,v,w+1,1,'#56625f');p.rect(u,v-1,w,1,colors[4]);
      }
    }
    if(tileCode==='c' && roll()<.21) {
      const z=y+4+Math.floor(roll()*5);
      p.poly([[x+1,z],[x+5,z-3],[x+13,z-2],[x+14,z],[x+10,z+3],[x+3,z+3]],'#707c72');
      p.poly([[x+2,z],[x+5,z-3],[x+12,z-2],[x+13,z],[x+10,z+2],[x+4,z+2]],'#95988a');
      p.rect(x+5,z-3,5,1,'#b0a084');p.rect(x+4,z-2,2,1,'#b0a084');
    }
  }
}

// Only join points that exist. No tracks cross water, impassable decorations
// or other non-walkable evidence. Prefer long straight runs on level ground.
export function haulLine(r:Region):Point[] {
  const {width,height,terrain,blocked}=r.grid!;
  const signs=(r.places ?? []).filter(p=>p.kind==='sign');
  const cart=signs.find(p=>clueFor(p.name)==='cart');
  const dock=signs.find(p=>clueFor(p.name)==='chock') ?? signs.find(p=>clueFor(p.name)==='winch');
  const portal=r.props.find(p=>p.kind==='ruin');
  const from=cart ?? portal,to=dock ?? (cart?portal:undefined);
  if(!from || !to) return [];
  const idx=(x:number,y:number)=>x+y*width,point=(i:number)=>({x:i%width,y:Math.floor(i/width)});
  const start=idx(from.x,from.y),end=idx(to.x,to.y);
  const depth=Array.from({length:width*height},(_,i)=>{
    const at=point(i),code=terrain[at.y][at.x];
    if(code==='w'||blocked?.[at.y]?.[at.x]==='1'||r.props.some(p=>blocks(p,at))) return 0;
    if(i!==start && i!==end && r.places?.some(p=>!p.walkThrough && p.x===at.x && p.y===at.y)) return 0;
    return code==='g'?6:code==='b'?4:3;
  });
  if(!depth[start]||!depth[end]) return [];
  const prev=new Map<number,number>(),cost=new Map([[start,0]]),open=new Set([start]);
  while(open.size) {
    let i=-1;
    for(const entry of open) if(i<0||cost.get(entry)!<cost.get(i)!) i=entry;
    if(i===end) {
      const path:Point[]=[];
      for(let k:number|undefined=i;k!==undefined;k=prev.get(k)) path.unshift(point(k));
      return path;
    }
    open.delete(i);
    const {x,y}=point(i);
    for(const [u,v] of [[1,0],[0,-1],[-1,0],[0,1]]) {
      const a=x+u,b=y+v,n=idx(a,b);
      if(a<0||a>=width||b<0||b>=height||!depth[n]) continue;
      const earlier=prev.get(i);
      const bend=earlier!==undefined && i-earlier!==n-i;
      const c=cost.get(i)!+depth[n]+(bend?7:0);
      if(c>=(cost.get(n)??Infinity)) continue;
      cost.set(n,c);prev.set(n,i);open.add(n);
    }
  }
  return [];
}

export function layTrack(p:Pixels,route:Point[]) {
  if(route.length<2)return;
  const mid=(n:number)=>n*TILE+8;
  const between=(u:Point,v:Point)=>({x:v.x-u.x,y:v.y-u.y});
  for(const [index,a] of route.entries()) {
    const before=route[index-1],after=route[index+1];
    const start=before?between(before,a):between(a,after),end=after?between(a,after):start;
    const x=mid(a.x),y=mid(a.y);
    function tie(i:number,{x:u,y:v}:Point) {
      const left=x+u*i-(u?1:7),top=y+v*i-(u?7:1);
      p.rect(left,top,u?3:15,u?15:3,'#302336');
      p.rect(left,top,u?2:14,u?14:2,'#775140');
      p.rect(left,top,u?1:14,u?14:1,'#ad8c67');
    }
    tie(-5,start);tie(1,start);tie(6,end);
    for(const side of [4,-4]) {
      const draw=(size:number,c:string,lift:number)=>{
        const originX=x-start.x*8+start.y*side,originY=y-start.y*8-start.x*side;
        const destX=x+end.x*8+end.y*side,destY=y+end.y*8-end.x*side;
        const cornerX=x+(start.y+(end.y!==start.y?end.y:0))*side;
        const cornerY=y-(start.x+(end.x!==start.x?end.x:0))*side;
        for(let t=0;t<33;t++) {
          const q=t/32,s=1-q;
          const u=s*s*originX+2*q*s*cornerX+q*q*destX;
          const v=s*s*originY+2*q*s*cornerY+q*q*destY;
          p.rect(u+lift,v+lift,size,size,c);
        }
      };
      draw(3,'#1e2131',-1);draw(2,'#687685',-1);draw(1,'#aeb7b6',-1);
      p.rect(x-5*start.x+start.y*side,y-5*start.y-start.x*side,1,1,'#cccfbf');
    }
  }
}
