import type {Point} from '../../content/seed/regions';
import type {Connection} from '../contracts/connections';
import {white} from '../contracts/whitebriar';
import {vale} from '../contracts/moon-vale';

const size={x:164,y:111};
const clearance=(p:Point,a:Point,b:Point)=>{
  const v=(b.x-a.x)/size.x,w=(b.y-a.y)/size.y,x=(p.x-a.x)/size.x,y=(p.y-a.y)/size.y;
  const t=Math.min(1,Math.max(0,(x*v+y*w)/(v*v+w*w||1)));
  return Math.hypot(t*v-x,t*w-y);
};
const side=(a:Point,b:Point,p:Point)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
const crosses=(a:Point,b:Point,c:Point,d:Point)=>
  side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0;

// Append in order of discovery from the home region, independent of which
// map the save opens on. New sites must not displace a place already drawn.
export function extendChart(points:Map<string,Point>,geo:{known:Set<string>;edges:Connection[]}) {
  const todo=new Set([...geo.known].filter(id=>!points.has(id)));
  if(!todo.size)return false;
  const near=new Map<string,Set<string>>();
  for(const {ends:[a,b]} of geo.edges) {
    for(const [u,v] of [[a.region,b.region],[b.region,a.region]]) {
      if(!near.has(u))near.set(u,new Set());
      near.get(u)!.add(v);
    }
  }
  const queue=[white.village,'town',...geo.known].filter(id=>geo.known.has(id));
  const ordered=new Set<string>();
  for(const root of queue) {
    if(ordered.has(root))continue;
    const visit=new Set([root]);
    for(const id of visit){
      ordered.add(id);
      for(const neighbor of near.get(id)??[])visit.add(neighbor);
    }
  }
  for(const id of ordered) {
    if(!todo.has(id))continue;
    if(!points.size){points.set(id,{x:0,y:0});continue;}
    const existing=[...points.values()],neighbors=[...(near.get(id)??[])].flatMap(n=>points.get(n)??[]);
    const parent=neighbors[0]??existing[0];
    const lines=geo.edges.flatMap(({ends:[a,b]})=>{
      const u=points.get(a.region),v=points.get(b.region);
      return u && v ? [{u,v}] : [];
    });
    const offsets=id===vale.id?[[-87,130],[86,130]]:id===white.pass?[[207,-38]]:[];
    let score=Infinity,choice:Point|undefined;
    for(let ring=1;ring<=3 && score>=16;ring++){
      const options=ring===1?[...offsets,[211,-48],[191,73],[65,-133],[99,128],[-93,-132],[-200,61],[-209,-49],[-86,131]]:
        Array.from({length:ring*9},(_,n)=>[Math.round(185*ring*Math.cos(n*2*Math.PI/(ring*9))),
          Math.round(126*ring*Math.sin(n*2*Math.PI/(ring*9)))]);
      for(const [i,[dx,dy]] of options.entries()) {
        const pos={x:parent.x+dx,y:parent.y+dy};
        if(existing.some(q=>Math.abs(pos.x-q.x)<size.x && Math.abs(pos.y-q.y)<size.y))continue;
        let cost=2*ring+i*.16+5*(ring-1);
        cost+=Math.abs(pos.y)*.003+Math.abs(pos.x)*.001;
        if(id===vale.id||id===white.pass)cost+=i*3;
        for(const {u,v} of lines) if(clearance(pos,u,v)<.59) cost+=40;
        for(const p of neighbors) {
          cost+=Math.hypot((pos.x-p.x)/185,(pos.y-p.y)/126);
          for(const q of existing)if(q!==p && clearance(q,p,pos)<.68)cost+=40;
          for(const {u,v} of lines)if(crosses(p,pos,u,v))cost+=13;
        }
        if(cost<score){score=cost;choice=pos;}
      }
    }
    points.set(id,choice??{x:Math.max(...existing.map(q=>q.x))+205,y:parent.y});
  }
  return true;
}
