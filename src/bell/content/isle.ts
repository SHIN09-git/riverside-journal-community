// The map, collisions and route finder are shared by the painting, controls,
// action validator and off-line reachability search. Y grows towards the sea.
export const W=80, H=48, T=24;
export type Point={x:number,y:number};
export const point=(x:number,y:number):Point=>({x,y});
export const dirs=[point(1,0),point(0,1),point(-1,0),point(0,-1)];
export const distance=(a:Point,b:Point)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
export const tile=(p:Point)=>p.x+p.y*W;
export const fromTile=(n:number)=>point(n%W, Math.floor(n/W));
export const spawn=point(13,24);
export type Zone='bridge'|'bell'|'cove'|'gate'|'dock';
const place=(x:number,y:number,name:string)=>({x,y,name});
export const fixtures={
  'bridge.rope':place(14,24,'回声铃'),
  'bridge.practice':place(13,23,'试音木'),
  'bridge.home':place(7,24,'伊芙'),
  'bell.wheel':place(29,11,'大钟绳轮'),
  'bell.shutter':place(34,11,'挡声板'),
  'cove.mirror':place(27,36,'分光镜'),
  'cove.lamp':place(32,39,'近水灯台'),
  'cove.reflect':place(35,35,'反光灯台'),
  'cove.far':place(31,32,'对岸灯台'),
  'gate.entrance':place(45,24,'入闸处'),
  'gate.reply':place(51,24,'回拍帘'),
  'gate.catwalk':place(54,18,'栈桥'),
  'gate.service':place(54,30,'检修道'),
  'gate.observer':place(60,23,'观测窗'),
  'gate.baffleLeft':place(58,19,'左挡板'),
  'gate.baffleRight':place(62,19,'右挡板'),
  'dock.winch':place(67,28,'浮标绞盘'),
  'dock.berth':place(69,24,'泊位'),
  'dock.cargo':place(74,24,'船工'),
} as const;
export type Anchor=keyof typeof fixtures;
export const anchors=Object.keys(fixtures) as Anchor[];
export const treeMap=anchors.map(id=>({id,...fixtures[id]}));
export const exists=(v:unknown):v is Anchor=>typeof v==='string'&&Object.hasOwn(fixtures,v);
export const near=(p:Point)=>anchors.filter(id=>distance(fixtures[id],p)<=1);
export const zone=(p:Point):Zone=>p.x>=66?'dock':p.x>=42?'gate':p.y<=17?'bell':p.y>=31?'cove':'bridge';
export const names:Record<Zone,string>={bridge:'木桥村',bell:'暮钟楼',cove:'萤火湾',gate:'雾闸',dock:'浮灯泊'};
export const floor=new Uint8Array(W*H);
type Rect=[number,number,number,number];
function deck(rects:Rect[],type:number){
  for(const [x1,y1,x2,y2] of rects){
    for(let x=x1;x<=x2;x++) for(let y=y1;y<=y2;y++)floor[x+y*W]=type;
  }
}
deck([[3,20,10,28],[11,23,20,25],[12,22,15,26],[21,21,28,27],[29,23,47,25],
      [23,13,25,20],[23,28,25,35],[21,8,37,13],[38,10,39,11],[21,36,34,40],[24,34,37,36],
      [29,31,33,33],[33,33,36,34],[47,21,53,27],[50,17,52,20],[50,28,52,31],
      [53,17,59,18],[53,30,61,31],[60,28,61,29],[56,19,64,27],[65,24,65,25],[66,22,76,29]],1);
deck([[4,21,9,27],[22,22,27,26],[22,9,36,12],[25,35,36,36],[26,37,32,39],
      [48,22,52,26],[57,20,63,26],[67,23,75,28]],2);
deck([[23,14,25,17],[23,31,25,33],[57,17,58,18],[60,28,61,29]],3);
export const logs:Rect[]=[[23,32,24,32],[25,35,25,37],[29,34,29,35],[31,37,32,37]];
deck(logs,0);
for(const f of Object.values(fixtures))floor[tile(f)]=4;
// The chain cuts just the shortcut, never the public service path.
export type Access={entered:boolean,crew:boolean};
export const chain=(p:Point)=>p.x===55&&p.y>=17&&p.y<=18;
export const boundary=(p:Point)=>p.x===47&&p.y>=23&&p.y<=25;
export function open(p:Point,a:Access){
  if(!Number.isInteger(p.x)||!Number.isInteger(p.y)||p.x<0||p.x>=W||p.y<0||p.y>=H)return false;
  const ft=floor[tile(p)];
  return ft>0&&ft<4&&(a.entered||!boundary(p))&&(a.crew||!chain(p));
}
export type PathGraph={start:number, predecessor:Int32Array};
export function explore(start:Point,a:Access):PathGraph{
  const previous=new Int32Array(W*H).fill(-1);
  const queue=new Int32Array(W*H);
  let head=0,end=0;
  if(open(start,a)){queue[end++]=tile(start); previous[tile(start)]=tile(start)}
  while(head<end){
    const here=queue[head++],p=fromTile(here);
    for(const d of dirs){
      const q=point(p.x+d.x,p.y+d.y),j=tile(q);
      if(previous[j]===-1&&open(q,a)){previous[j]=here;queue[end++]=j}
    }
  }
  return {start:tile(start),predecessor:previous};
}
export function trace(g:PathGraph,to:Point):Point[]|null{
  let n=tile(to);
  if(g.predecessor[n]===undefined||g.predecessor[n]<0)return null;
  const path=[];
  while(n!==g.start){path.push(fromTile(n));n=g.predecessor[n]}
  return path.reverse();
}
export function route(from:Point,to:Point|Anchor,a:Access):Point[]|null{
  const g=explore(from,a);
  if(typeof to!=='string')return open(to,a)?trace(g,to):null;
  const p=fixtures[to];
  return dirs.map(d=>trace(g,point(p.x+d.x,p.y+d.y))).filter((r):r is Point[]=>!!r)
    .sort((a,b)=>a.length-b.length)[0]??null;
}
