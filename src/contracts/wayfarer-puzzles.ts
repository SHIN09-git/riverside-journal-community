// Input transcripts are the sole source of truth. The browser and save
// transaction run the same simulation, without clocks or client completion flags.
type Random=(limit:number)=>number;
function shuffle<T>(items:T[],rand:Random) {
  for(let i=items.length-1;i>0;i--) {
    const j=rand(i+1);
    [items[j],items[i]]=[items[i],items[j]];
  }
  return items;
}
function pathTo(start:number,goal:number,advance:(id:number,move:number)=>number) {
  if(start===goal) return [];
  const queue=[start],parents=new Map([[start,{from:start,move:-1}]]);
  for(const state of queue) for(let i=0;i<4;i++) {
    const next=advance(state,i);
    if(parents.has(next)) continue;
    parents.set(next,{from:state,move:i});
    if(next===goal) {
      const path:number[]=[];
      for(let at=next;at!==start;){
        const {from,move}=parents.get(at)!;
        path.push(move);at=from;
      }
      return path.reverse();
    }
    queue.push(next);
  }
  return [];
}

// Rotate a mill race. Each pipe joins two edges (N=1, E=2, S=4, W=8).
const runs=[
  [0,1,2,5,4,3,6,7,8],[0,3,6,7,4,1,2,5,8],
  [0,1,4,3,6,7,8,5,2],[0,3,6,7,8,5,4,1,2]
];
const direction=(n:number)=>n===-3?1:n===1?2:n===3?4:8;
const rotate=(mask:number)=>((mask<<1)|(mask>>3))&15;
export function millrace(rand:Random,log:readonly number[]) {
  const route=runs[rand(runs.length)],reflect=rand(2);
  const path=reflect?route.map(i=>i%3+6-3*Math.floor(i/3)):route;
  const goal=Array<number>(9);
  path.forEach((v,i)=>goal[v]=(i?direction(path[i-1]-v):8)|(i<8?direction(path[i+1]-v):2));
  const pipes=[...goal],mixed=shuffle([0,1,2,3,4,5,6,7,8],rand);
  for(const index of mixed.slice(0,5+rand(2))) pipes[index]=rotate(rotate(rotate(goal[index])));
  if(pipes[mixed[0]]!==5 && pipes[mixed[0]]!==10)
    pipes[mixed[0]]=rotate(rotate(goal[mixed[0]]));
  for(const n of log) pipes[n]=rotate(pipes[n]);
  const inlet=path[0],outlet=path[8],flow:number[]=[];
  let at=inlet,needs=8;
  while(at>=0 && at<9 && !flow.includes(at) && (pipes[at]&needs)) {
    flow.push(at);
    const edge=pipes[at]^needs;
    if(edge===2 && at%3===2 || edge===8 && at%3===0) break;
    at+={1:-3,2:1,4:3,8:-1}[edge as 1|2|4|8];
    needs=rotate(rotate(edge));
  }
  const done=flow.length===9 && flow.at(-1)===outlet && (pipes[outlet]&2)!==0;
  return {kind:'millrace' as const,inlet,outlet,flow,pipes,done,hint:path.find(n=>goal[n]!==pipes[n])??-1};
}

const convoys=[
  ['狐狸','母鸡','小米'],['山猫','信鸽','麦粒'],['猎犬','灰兔','菜苗'],['水獭','河鱼','虾米']
];
export function boatman(rand:Random,log:readonly number[],compress=false) {
  const chain=convoys[rand(convoys.length)];
  const cargo=shuffle([...chain],rand);
  const pairs=chain.slice(0,2).map((a,i)=>[cargo.indexOf(a)+1,cargo.indexOf(chain[i+1])+1]);
  const location=(mask:number,i:number)=>(mask>>i)&1;
  const conflict=(mask:number)=>pairs.find(([hunter,prey])=>location(mask,hunter)===location(mask,prey) &&
    location(mask,hunter)!==location(mask,0));
  function sail(mask:number,passenger:number) {
    if(location(mask,passenger)!==location(mask,0)) return {mask,error:'小船在另一岸，先把船划回来。'};
    const next=mask^(1|(1<<passenger)),bad=conflict(next);
    if(bad) return {mask,error:'你刚解开缆绳，'+cargo[bad[0]-1]+'就扑向'+cargo[bad[1]-1]+'。换个安排吧。'};
    return {mask:next,error:''};
  }
  const waiting=rand(3)===0?1<<(cargo.indexOf(chain[1])+1):0;
  let mask=waiting,error='';
  for(const move of log) ({mask,error}=sail(mask,move));
  const advance=(state:number,n:number)=>sail(state,n).mask;
  return {kind:'boatman' as const,mask,chain,cargo,done:mask===15,error,
    hint:pathTo(mask,15,advance)[0]??-1,...(compress && {route:pathTo(waiting,mask,advance)})};
}

// Each rail layout has a 6–9 move route. All reachable stops can return to
// the loading platform, including after a wrong turn and a full circuit.
export const railYards:[number[],number[]][]=[
  [[0,9,13,7,24,12,8],[11,1,2]],[[11,22,19,24,12,2,13],[23,18,15]],
  [[16,11,1,2,0,8],[15,4,7]],[[18,19,1,16,23,4],[17,12,13]],
  [[4,10,5,3,17,0],[22,1,15]],[[14,13,5,0,24,16],[8,2,10]],
  [[1,19,17,5],[24,22,14]],[[7,14,12,23,13,22,17],[11,10,9]],
  [[10,8,0,24,13],[1,19,17]],[[12,9,4,23,5],[18,17,1]],
  [[18,7,12,14,24,23],[1,21,0]],[[15,7,24,4,8,10],[16,19,17]],
  [[3,0,2,11,13,14],[6,19,4]],[[0,21,7,5],[4,24,16]],
  [[14,12,21,2,11],[15,5,8]],[[0,14,2,1],[10,15,13]]
];
export const railDirs=['左','上','下','右'];
export function quarry(rand:Random,log:readonly number[],compress=false) {
  const [rocks,gems]=railYards[rand(railYards.length)],home=20;
  function coast(state:number,move:number) {
    let tile=state>>3,load=state&7;
    for(let i=0;i<4;i++) {
      const next=tile+[-1,-5,5,1][move];
      if(next<0 || next>=25 || Math.abs(next%5-tile%5)>1 || rocks.includes(next)) break;
      tile=next;
      const gem=gems.indexOf(tile);
      if(gem>=0) load|=1<<gem;
    }
    return (tile<<3)|load;
  }
  const start=home<<3,goal=start|7;
  let state=start,blocked=false;
  for(const input of log) {
    const after=coast(state,input);
    blocked=after===state;
    state=after;
  }
  return {kind:'quarry' as const,rocks,gems,home,tile:state>>3,load:state&7,
    done:state===goal,blocked,hint:pathTo(state,goal,coast)[0]??-1,...(compress && {route:pathTo(start,state,coast)})};
}

export const trailSigns=['野兔','山雀','松鼠','刺猬','幼鹿'];
export function tracks(rand:Random,log:readonly number[]) {
  const pairs=shuffle([0,0,1,1,2,2,3,3,4],rand);
  const paired:number[]=[],face:number[]=[];
  for(const n of log) {
    if(paired.includes(n)) continue;
    if(face.length===2) face.length=0;
    if(face.includes(n)) continue;
    face.push(n);
    if(face.length===2 && pairs[face[0]]===pairs[n]) {paired.push(...face);face.length=0;}
  }
  const done=paired.length===8;
  const hint=face.length===1 && pairs[face[0]]!==4?pairs.findIndex((v,i)=>i!==face[0]&&v===pairs[face[0]]):
    pairs.findIndex((v,i)=>v!==4 && !paired.includes(i));
  return {kind:'tracks' as const,pairs,paired,face,done,hint};
}
