// The brass owls only turn with the player. A lit square is a forecast of
// where light will fall on the next beat, including when the player waits.
export const cols=9,rows=5;
const size=cols*rows;
const yards=[
  [1,1,1,'S.....#.X','..A......','.#.......','.....B#..','.K.#..##.'],
  [1,3,1,'..##..##X','..A......','.........','......B#.','S#...K...'],
  [3,0,-1,'..K.#....','.......BX','.#...##..','.A.##..#.','S...#....'],
  [0,2,-1,'S..#.....','....##...','.#....B#.','.A.......','....K.#.X'],
  [1,2,1,'...##....','.A.......','.........','S..#..B..','...K.###X'],
  [2,0,-1,'.#.......','.........','S#....B#X','..A....#.','..#..K#..']
] as const;
export const patrolLayouts=yards.length*2;
const offsets=[-1,-cols,cols,1,0]; // left, up, down, right, wait
const wind=[1,3,2,0]; // clockwise starting north
function neighbour(at:number,move:number) {
  const to=at+offsets[move];
  if(move<0||move>4||to<0||to>=size||Math.abs(at%cols-to%cols)>1)return -1;
  return to;
}
const state=(at:number,beat:number,held:boolean)=>at+size*(beat+(held?4:0));
function buildYard(id:number) {
  const [a,b,spin,...map]=yards[id>>1],mirror=Boolean(id&1);
  const tiles=(mirror?map.reverse():map).join('');
  const start=tiles.indexOf('S'),key=tiles.indexOf('K'),exit=tiles.indexOf('X');
  const owls=[tiles.indexOf('A'),tiles.indexOf('B')];
  const walls=Array.from(tiles,(c,i)=>c==='#'?i:-1).filter(n=>n!==-1);
  const blocked=new Set([...walls,...owls]);
  const phases=Array.from({length:4},(_,beat)=>{
    const facing=[a+beat,b+beat*spin].map(d=>wind[(mirror?2-d:d)&3]);
    const lit=new Set<number>();
    owls.forEach((cell,i)=>{
      for(let at=neighbour(cell,facing[i]);at>=0&&!blocked.has(at);at=neighbour(at,facing[i]))lit.add(at);
    });
    return {facing,light:[...lit]};
  });
  function advance(from:number,move:number) {
    const at=from%size,beat=Math.floor(from/size)&3,held=from>=size*4;
    const dest=neighbour(at,move);
    if(at===exit)return {to:from,error:''};
    if(dest<0||blocked.has(dest))return {to:from,error:'wall'};
    if(phases[beat].light.includes(dest))return {to:from,error:'light'};
    if(dest===exit&&!held)return {to:from,error:'locked'};
    return {to:state(dest,(beat+1)&3,held||dest===key),error:''};
  }
  // A single small graph per layout gives both a shortest hint to the exit
  // and a compact proof of how we got here. Invalid steps never consume a beat.
  const back:number[][]=Array.from({length:size*8},()=>[]);
  const proof:number[][]=[],queue=[start],solved:number[]=[];
  proof[start]=[];
  for(const from of queue) {
    if(from%size===exit) {solved.push(from);continue;}
    for(const move of [4,0,1,2,3]) {
      const {to}=advance(from,move);
      if(to===from)continue;
      back[to].push(from);
      if(proof[to])continue;
      proof[to]=[...proof[from],move];queue.push(to);
    }
  }
  const distance:number[]=[];
  for(const done of solved)distance[done]=0;
  for(const to of solved)for(const from of back[to])if(distance[from]===undefined) {
    distance[from]=distance[to]+1;solved.push(from);
  }
  const hint:number[]=[];
  for(const from of queue) {
    if(from%size===exit)continue;
    const move=[4,0,1,2,3].find(n=>distance[advance(from,n).to]<distance[from]);
    if(move===undefined || proof[from].length>28)throw Error('不可用的巡灯路线 '+id);
    hint[from]=move;
  }
  return {start,key,exit,owls,walls,phases,advance,proof,hint};
}
const cache=new Map<number,ReturnType<typeof buildYard>>();
export function patrol(rand:(limit:number)=>number,log:readonly number[],withRoute=false) {
  const id=rand(patrolLayouts);
  let field=cache.get(id);
  if(!field){field=buildYard(id);cache.set(id,field);}
  const {start,key,exit,owls,walls,phases,advance,proof,hint}=field;
  let current=start,error='';
  for(const n of log) {
    const result=advance(current,n);
    current=result.to;error=result.error;
  }
  const at=current%size,beat=Math.floor(current/size)&3;
  return {kind:'patrol' as const,at,beat,held:current>=size*4,done:at===exit,key,exit,
    owls,walls,...phases[beat],error,hint:hint[current],route:withRoute?proof[current]:undefined};
}
