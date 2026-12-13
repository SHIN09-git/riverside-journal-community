// A queue calculation only. These are assumptions in minutes, not deadlines
// or predictions for the game. Ready stock is charged separately.
export function schedule({stations=8,work=8,play=5,workers=1,stock=0,fromZero=false,bind=0}={}) {
  if(!Number.isSafeInteger(stations)||stations<2||!Number.isSafeInteger(workers)||workers<1||
     !Number.isSafeInteger(stock)||stock<0||stock>=stations||
     ![work,play,bind].every(x=>Number.isFinite(x)&&x>=0))throw RangeError('无效的推演参数');
  const lanes=Array(workers).fill(0),rows=[],entry=[0,0];
  let total=0;
  for(let n=2;n<=stations;n++) {
    const ready=n<=stock+1;
    const release=ready||fromZero?0:entry[Math.max(1,n-2)];
    const lane=lanes.indexOf(Math.min(...lanes));
    const start=ready?null:Math.max(lanes[lane],release);
    const finished=ready?0:start+work;
    if(!ready)lanes[lane]=finished;
    const demand=entry[n-1]+play;
    const path=ready?0:Math.max(finished,demand)+bind;
    const wait=Math.max(0,path-demand);
    entry[n]=demand+wait;total+=wait;
    rows.push({n,ready,release,lane:ready?null:lane,start,finished,demand,path,wait,entered:entry[n],total});
  }
  return {parameters:{stations,work,play,workers,stock,fromZero,bind},preheatLaneMinutes:stock*work,
    firstWait:rows.find(r=>r.wait>0)??null,rows};
}

export function bindingDelay({prepared=8,facts=10,demand=10,laneFreeAt=0,binding=.25}={}) {
  const start=Math.max(prepared,facts,laneFreeAt),playable=start+binding;
  return {prepared,facts,demand,laneFreeAt,binding,start,playable,wait:Math.max(0,playable-demand),
    netWait:Math.max(0,playable-Math.max(demand,facts))};
}

export const pressureExamples=()=>({
  units:'minutes',type:'queue calculation only',zero:schedule(),strict:schedule({stock:2}),
  optimum:schedule({stock:2,fromZero:true}),twoCold:schedule({workers:2}),
  local:bindingDelay(),blocked:bindingDelay({laneFreeAt:14}),readyButNotBound:schedule({work:3,bind:.25}),
  capacityExamples:[
    {workers:1,lost:0,repair:0},{workers:2,lost:0,repair:0},{workers:2,lost:.2,repair:0},
    {workers:2,lost:.2,repair:1},{workers:2,lost:.2,repair:1,quota:10}
  ].map(x=>({...x,stationsPerHour:Math.min(60*x.workers/(8/(1-x.lost)+x.repair),(x.quota??Infinity)*(1-x.lost))}))
});
