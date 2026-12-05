import {Worker} from 'node:worker_threads';
import {isDeepStrictEqual} from 'node:util';
import {z} from 'zod';
import {checkBinding,projectResult} from '../contracts/interaction.ts';
import {distance,same,RegionCatalog} from '../../content/seed/regions.ts';

const field=z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
export const sluiceCases=z.strictObject({
  inlet:field,outlet:field,upper:field,lower:field,crossing:field,
  examples:z.array(z.strictObject({inlet:z.number().int().min(0).max(4),outlet:z.number().int().min(0).max(4),
    ticks:z.number().int().min(1).max(60),field,expected:z.number().int()})).min(1).max(6)
});
function expect(ok,text) {if(!ok) throw Error(text);}
export function validationWorker(code) {
  const worker=new Worker(new URL('./mechanic-worker.mjs',import.meta.url),{workerData:code,execArgv:[],
    resourceLimits:{maxOldGenerationSizeMb:96,stackSizeMb:4}});
  let stopped=false,waiting;
  function finish(err,response) {
    if(!waiting) return;
    const {resolve,reject,timer}=waiting;waiting=undefined;clearTimeout(timer);
    if(err) reject(err);else resolve(response);
  }
  worker.on('message',m=>finish(m.error && Error(m.error),m.result));
  worker.on('error',e=>finish(e));
  worker.on('exit',()=>{stopped=true;finish(Error('机关校验进程已结束。'));});
  return {evaluate(input) {
    if(stopped || waiting) return Promise.reject(Error('机关校验进程不可用。'));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{finish(Error('机关校验进程超时。'));void worker.terminate();},3000);
      waiting={resolve,reject,timer};worker.postMessage(input);
    });
  },close:()=>worker.terminate()};
}
// This oracle is publisher-owned and stays out of the game build. The program supplies the water algorithm.
export async function verifyMechanic(rule,code,rawCases,{seed=71,roadsOpen=true}={}) {
  checkBinding(rule);
  const c=sluiceCases.parse(rawCases),range=name=>rule.stateSchema.find(f=>f.key===name);
  expect(c.inlet!==c.outlet && c.upper!==c.lower && [c.inlet,c.outlet].every(k=>rule.controls.some(f=>f.key===k && f.min===0 && f.max===4)) &&
    [c.upper,c.lower].every(k=>range(k)) && rule.land.some(g=>g.id===c.crossing && g.allowed.includes('w') && g.allowed.some(t=>t!=='w')),
    '双闸用例要指定两个独立的 0 至 4 档闸门、两处水位与授权踏脚处。');
  const worker=validationWorker(code), record=[];
  function start() {
    return {state:{...rule.initialState},tick:0,revision:0,
      view:{land:Object.fromEntries(rule.land.map(g=>[g.id,g.initial])),roads:Object.fromEntries(rule.roads.map(k=>[k,roadsOpen])),
      facts:Object.fromEntries(rule.facts.map(k=>[k,false])),
      player:{grain:rule.items.includes('grain')?2:0,herb:rule.items.includes('herb')?1:0},chest:{grain:0,herb:0}}};
  }
  async function apply(s,action,delta) {
    const input={actionId:'verification-'+s.revision,moduleId:rule.moduleId,moduleRevision:s.revision,mode:'commit',
      action,deltaTicks:delta,gameTick:s.tick+delta,seed,state:s.state,view:s.view};
    const result=projectResult(rule,input,await worker.evaluate(input));
    if(action.kind==='interact') expect([c.upper,c.lower].every(k=>s.state[k]===result.result.nextState[k]),'调闸本身不能追溯改变已经过去的水量。');
    expect([c.upper,c.lower].every(k=>result.result.ui.meters.some(m=>m.key===k)),'仪表需要显示上下游两处实测水位。');
    return {state:result.result.nextState,view:result.view,tick:input.gameTick,revision:s.revision+1};
  }
  const gate=(s,k,value)=>apply(s,{kind:'interact',targetId:k,value},0);
  const advance=(s,ticks)=>apply(s,{kind:'advance',targetId:rule.objectId},ticks);
  async function sequence(s,a,b,ticks) {
    const first=await gate(s,c.inlet,a),second=await gate(first,c.outlet,b);
    return [first,second,await advance(second,ticks)];
  }
  async function run(a,b,ticks) {return (await sequence(start(),a,b,ticks)).at(-1);}
  try {
    const zero=start(),same=await advance(zero,0);
    expect(isDeepStrictEqual(same.state,zero.state),'零时间观察不能凭空推进机关。');
    for(const x of c.examples) {
      const result=await run(x.inlet,x.outlet,x.ticks);
      expect(result.state[x.field]===x.expected,'所交用例的 '+x.field+' 应为 '+x.expected+'，算得 '+result.state[x.field]+'。');
      record.push({example:x,actual:result.state[x.field]});
    }
    const fill=await sequence(zero,4,0,43),drain=await sequence(zero,0,4,43);
    const filled=fill.at(-1),drained=drain.at(-1);
    expect(filled.state[c.upper]!==drained.state[c.upper] && filled.state[c.lower]!==drained.state[c.lower],
      '持续进水得到上/下游 '+filled.state[c.upper]+'/'+filled.state[c.lower]+'，持续排水得到 '+drained.state[c.upper]+'/'+drained.state[c.lower]+
      '。两个读数都应能区分这两种操作，请检查蓄水上限和闸门之间的流量。');
    expect((filled.view.land[c.crossing]==='w')!==(drained.view.land[c.crossing]==='w'),
      '满开进水与满开排水 43 步后，实际踏脚处须分别可走与淹没。');
    const drySettings=filled.view.land[c.crossing]==='w'?[0,4]:[4,0];
    const wetSettings=filled.view.land[c.crossing]==='w'?[4,0]:[0,4];
    const wet=(filled.view.land[c.crossing]==='w'?fill:drain);
    const reopen=await sequence(wet.at(-1),...drySettings,43);
    const close=await sequence(reopen.at(-1),...wetSettings,43);
    expect(reopen.at(-1).view.land[c.crossing]!=='w' && close.at(-1).view.land[c.crossing]==='w',
      '先涨水、再露出踏脚处、再涨水的连续操作中，踏脚处需要重新可走并能再次淹没。');
    const base=await gate(await gate(start(),c.inlet,3),c.outlet,1),whole=await advance(base,13);
    const pieces=await advance(await advance(base,5),8);
    expect(isDeepStrictEqual(whole.state,pieces.state) && isDeepStrictEqual(whole.view,pieces.view),'相同闸位下，分两次计时与一次计时的结果应一致。');
    const switched=await advance(await gate(whole,c.outlet,4),7);
    const late=await run(3,4,20);
    expect([c.upper,c.lower].some(k=>switched.state[k]!==late.state[k]),'先蓄水再排水与一开始就排水，需要产生不同水位。');
    const repeat=await advance(base,13);
    expect(isDeepStrictEqual(whole,repeat),'相同初始状态与输入应当可重现。');
    return {examples:record,independent:{filled,drained,whole,switched,late},
      walkSequence:{crossing:c.crossing,initial:zero,observed:same,fill,drain,wet,reopen,close},executor:'quickjs-wasm-0.32.0'};
  } finally {await worker.close();}
}

export function verifyMechanicMap({region,spawn},conclusion) {
  const {mechanic:rule,episode,id}=region;
  const {crossing,initial,observed,fill,drain,wet,reopen,close}=conclusion.walkSequence;
  const device=region.places.find(p=>p.id===rule.objectId),target=rule.land.find(g=>g.id===crossing);
  const covers=p=>p.x>=target.x && p.x<target.x+target.w && p.y>=target.y && p.y<target.y+target.h;
  const detached=new RegionCatalog({[id]:region});
  const other=episode.route && detached.episodeSidePorts(region,spawn)[0];
  if(episode.route) {
    expect(episode.site.open,'跨岸机关的两端需要在接入时开放，玩家才走得进现场。');
    expect(other,'找不到第二个岸边路口，请从出生点留路到另一处地图边缘。');
  }
  const south={tile:region.exits[0],arrival:spawn};
  const ports=other?[south,other]:[south];
  const checks=new Map();
  function inspect(s,label) {
    if(checks.has(s)) return checks.get(s);
    const exits=ports.filter((_,i)=>s.view.roads[i?'own-b':'own-a']!==false).map(p=>p.tile);
    const base=new RegionCatalog({[id]:{...region,exits}});
    const map=rule.land.reduce((m,g)=>m.changeLand(id,{...g,tile:s.view.land[g.id]}),base);
    const avoid=region.encounters ?? [];
    const route=(from,goal)=>map.walkable(id,from)?map.route(id,from,goal,avoid):null;
    for(const p of ports)
      expect(route(spawn,q=>same(p.tile,q)) && route(p.arrival,q=>same(south.tile,q)),
        label+'截断了岸边路口或回程。请在 '+p.tile.x+','+p.tile.y+' 旁留一条不随水位变化的路。');
    const controls=[[1,0],[-1,0],[0,1],[0,-1]].map(([x,y])=>({x:device.x+x,y:device.y+y}))
      .filter(q=>ports.every(p=>route(p.arrival,v=>same(q,v))) && route(q,v=>exits.some(e=>same(e,v))));
    expect(controls.length,label+'走不到「'+device.name+'」旁的安全操作位。请让控制台和岸上退路相连。');
    const result={controls,route,exits};
    checks.set(s,result);
    return result;
  }
  for(const [label,steps] of [
    ['初次查看',[initial,observed]],['满进',[initial,...fill]],['满排',[initial,...drain]],
    ['连续蓄排',[initial,...wet,...reopen,...close]]
  ]) {
    let previous;
    for(const [i,s] of steps.entries()) {
      const current=inspect(s,label+'第 '+i+' 步');
      expect(!previous || previous.controls.some(p=>current.controls.some(q=>same(p,q))),
        label+'第 '+i+' 步会淹住原操作位置。请在控制台旁留稳固的落脚点。');
      previous=current;
    }
  }
  function checkCrossing(s) {
    const {route,exits}=inspect(s,'检查踏脚处时');
    const flooded=s.view.land[crossing]==='w';
    const walk=route(spawn,covers);
    expect(flooded?!walk:walk,flooded?'涨水后仍能踩到 '+crossing+'，请检查踏脚地块的淹没范围。':
      '落水后，从入口走不到踏脚处 '+crossing+'（'+target.x+','+target.y+'）。请打通固定水面、树木或路牌隔住的岸路。');
    if(!flooded) {
      const end=walk.at(-1) ?? spawn;
      expect(route(end,p=>same(south.tile,p)),'踩到踏脚处后走不回南口，请留出回程。');
      if(other) expect(exits.length===2 && route(end,p=>same(other.tile,p)) &&
        route(other.arrival,covers),'踏脚处需要接通两端的实际路口，请把过渠后的岸路接到地图边缘。');
    }
  }
  for(const s of [fill.at(-1),drain.at(-1),reopen.at(-1),close.at(-1)]) checkCrossing(s);
  return {crossing,states:['dry-reachable','wet-blocked'],return:true,through:!!other};
}
