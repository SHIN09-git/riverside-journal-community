import {capabilities,stopSchema,worldSchema,type Node,type PixelPart,type WorldSpec,type Pos,type Step,type Stop,type Site,type Order,type Proposal} from './contract';

export class WorldIssue extends Error {
  constructor(readonly path:string,message:string,readonly trace:string[]=[]){super(path+' · '+message);}
}
export const here=(p:Pos)=>p[1]*24+p[0];
export const same=(a:Pos,b:Pos)=>here(a)===here(b);
export const near=(a:Pos,b:Pos)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])<=1;
const fail=(path:string,message:string,trail:string[]=[]):never=>{throw new WorldIssue(path,message,trail);};
const unique=(xs:string[],at:string)=>{if(new Set(xs).size!==xs.length)fail(at,'重复的标识');};
export const findNode=(s:Stop,id:string):Node=>s.states.find(n=>n.id===id)??fail('states.'+id,'没有这个状态');
export const findSite=(s:Stop,id:string):Site=>s.map.fixtures.find(f=>f.id===id)??fail('map.fixtures.'+id,'没有这件设施');
const partFor=(s:Stop,f:Site)=>s.map.parts.find(p=>p.id===f.part);
export function raster(part:PixelPart,frame=0) {
  const {layers,colors}=part;
  const grid=layers[0].frames[0].map(row=>[...row].map(()=>'' as string));
  for(const layer of layers) layer.frames[frame%layer.frames.length].forEach((row,y)=>[...row].forEach((c,x)=>{
    if(c!=='0')grid[y][x]=colors[parseInt(c,16)-1];
  }));
  return grid;
}
export function collision(s:Stop,node:Node) {
  const blocked=new Set(s.map.walls.map(here));
  for(const f of s.map.fixtures){
    const p=partFor(s,f);
    if(p && !p.solid) continue;
    if((f.role==='gate' || p?.method==='gate') && node.view.open.includes(f.id))continue;
    blocked.add(here(f.at));
  }
  return blocked;
}
export function pathTo(s:Stop,n:Node,start:Pos,goal:Pos,adjacent=false):Pos[]|undefined {
  const blocked=collision(s,n);
  if(blocked.has(here(start)))return;
  const todo:Pos[]=[start],from=new Map<number,Pos|null>([[here(start),null]]);
  for(const at of todo) {
    if((adjacent?near:same)(at,goal)) {
      const path:Pos[]=[];
      for(let p:Pos|null=at;p;p=from.get(here(p))??null)path.unshift(p);
      return path;
    }
    for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
      const p:Pos=[at[0]+dx,at[1]+dy],k=here(p);
      if(p[0]<0 || p[0]>23 || p[1]<0 || p[1]>9 || blocked.has(k) || from.has(k)) continue;
      from.set(k,at);todo.push(p);
    }
  }
}
export function previewStep(s:Stop,n:Node,id:string) {
  const a=n.actions.find(x=>x.id===id)??fail('actions.'+id,'该动作不存在或已经结束');
  if(a.requires?.some(k=>!n.view.proof.includes(k)))fail('actions.'+id+'.requires','前置证据不足');
  return {action:a,next:findNode(s,a.to)};
}
export function simulate(s:Stop,ids:string[]){
  let n=findNode(s,s.start),at=s.map.entry;
  const trail:string[]=[];
  for(const id of ids) {
    const {action:a,next}=previewStep(s,n,id);
    const path=pathTo(s,n,at,findSite(s,a.at).at,true);
    if(!path)fail('actions.'+id+'.at','到不了操作位置',trail);
    at=path!.at(-1)!;
    if(collision(s,next).has(here(at)))fail('actions.'+id,'切换后玩家被卡住',trail);
    n=next;trail.push(id);
  }
  return n;
}
const shape=(n:Node,s:Stop)=>[n.view.on.map(x=>findSite(s,x).role).sort(),n.view.open.length,n.view.people,n.view.traffic,n.view.level,n.view.proof.length];
export function signature(s:Stop) {
  const edges=s.states.map(n=>n.actions.map(a=>{
    const next=findNode(s,a.to);
    return [a.verb,a.mode,n.view.proof.length,next.view.proof.length,next.view.on.length,
      next.view.open.length,next.view.people,next.view.level,next.view.traffic];
  }).sort()).sort();
  const layout=s.map.fixtures.map(f=>[f.role,Math.floor(f.at[0]/6),Math.floor(f.at[1]/5)]).sort();
  return {mechanics:JSON.stringify(edges),layout:JSON.stringify(layout)};
}
export function validateStop(s:Stop,w:WorldSpec,o:Order,p:Proposal,recent:Stop[]=[]){
  s=stopSchema.parse(s);w=worldSchema.parse(w);
  const {fixtures,parts,entry,returnAt,exit,walls}=s.map;
  const rules=[...w.rules,...(p.exception?[p.exception.rule]:[])];
  unique(rules.map(r=>r.id),'rules');
  unique(s.states.map(n=>n.id),'states');unique(fixtures.map(f=>f.id),'map.fixtures');unique(parts.map(a=>a.id),'map.parts');
  if(s.world!==w.id || p.exception && p.exception.district!==s.district)fail('world','地点与规则范围不一致');
  const offered=new Set(fixtures.flatMap(f=>capabilities[f.role]));
  for(const tag of [...w.requires,...o.requires]) if(!offered.has(tag))fail('map.fixtures','缺少真实设施或可操作的能力：'+tag);
  for(const f of fixtures) {
    if([...w.bans,...o.forbid].includes(f.role))fail('map.fixtures.'+f.id,'禁止用这种设施替代玩家的要求');
    if((f.role==='custom')!==!!f.part || f.part && !partFor(s,f))fail('map.fixtures.'+f.id+'.part','未登记的像素部件');
    if(walls.some(pt=>same(pt,f.at)))fail('map.fixtures.'+f.id,'设施埋在障碍里');
  }
  unique(fixtures.map(f=>String(here(f.at))),'map.fixtures.at');
  const used=new Set<string>(),reached=new Map<string,string[]>([[s.start,[]]]);
  const results:Node[]=[],outcomes=new Set<string>(),grants=new Set<string>();
  let errors=0,recoveries=0;
  const route=(n:Node,start:Pos,to:Pos,path:string,adjacent=false)=>{
    const way=pathTo(s,n,start,to,adjacent);
    if(!way)fail('states.'+n.id+'.'+path,'路线不通，目标 '+to.join(','),reached.get(n.id));
    return way!;
  };
  for(const [id,trace] of reached) {
    const n=findNode(s,id),base='states.'+id;
    route(n,entry,returnAt,'return');route(n,entry,exit,'exit');
    unique(n.actions.map(a=>a.id),base+'.actions');
    for(const x of [...n.view.on,...n.view.open,...(n.view.focus?[n.view.focus]:[])])findSite(s,x);
    for(const x of n.view.open){
      const f=findSite(s,x);
      if(f.role!=='gate' && partFor(s,f)?.method!=='gate')fail(base+'.view.open','只能开启已声明的闸机',trace);
      route(n,entry,f.at,'gate');
    }
    if(n.result){
      if(n.actions.length)fail(base,'结算后不能重复领取奖励',trace);
      for(const x of n.result.witnesses)if(!findSite(s,x).speaker)fail(base+'.witnesses','见证人须在场',trace);
      if(n.result.grant && grants.has(n.result.grant))fail(base+'.grant','重复奖励标识',trace);
      if(n.result.grant) grants.add(n.result.grant);
      results.push(n);outcomes.add(JSON.stringify(shape(n,s)));
    } else if(!n.actions.length) fail(base+'.actions','空选择无法继续',trace);
    for(const a of n.actions){
      const at=findSite(s,a.at);
      const path=route(n,entry,at.at,'actions.'+a.id+'.at',true);
      const {next}=previewStep(s,n,a.id);
      if(!s.ruleIds.includes(a.rule) || !rules.some(r=>r.id===a.rule))fail(base+'.actions.'+a.id+'.rule','规则不存在',trace);
      used.add(a.rule);
      if(['commit','quiet','refuse'].includes(a.mode)!==!!next.result)fail(base+'.actions.'+a.id,'结算方式和结果不符',trace);
      if(a.mode==='error'){
        errors++;
        if(next.view.proof.every(k=>n.view.proof.includes(k)) || next.line===n.line)fail(base+'.'+a.id,'错误后必须给出新线索',trace);
      }
      if(a.mode==='recover')recoveries++;
      if(a.verb==='dodge' && n.view.cue!=='danger')fail(base+'.cue','危险须提前预告',trace);
      route(next,path.at(-1)!,returnAt,'after.'+a.id);
      for(const [dx,dy] of [[0,0],[-1,0],[1,0],[0,-1],[0,1]]){
        const p:Pos=[at.at[0]+dx,at.at[1]+dy];
        if(p[0]<0||p[0]>=24||p[1]<0||p[1]>=10||collision(s,next).has(here(p))||!pathTo(s,n,entry,p))continue;
        route(next,p,returnAt,'after.'+a.id+'@'+p.join(','));
      }
      if(!reached.has(next.id))reached.set(next.id,[...trace,a.id]);
    }
  }
  if(reached.size!==s.states.length)fail('states','存在无法到达的状态');
  if(!results.length)fail('states','没有可达的结算');
  const endable=new Set(results.map(n=>n.id));
  for(let i=0;i<s.states.length;i++)for(const n of s.states)if(n.actions.some(a=>endable.has(a.to)))endable.add(n.id);
  if(endable.size!==s.states.length)fail('states','存在不能恢复的死循环');
  if(s.ruleIds.some(id=>!used.has(id)) || !used.size)fail('ruleIds','规则没有可执行的后果');
  for(const r of rules)if(!offered.has(r.observable) || !used.has(r.id))fail('rules.'+r.id,'声明的规则缺少可观察结果');
  if(s.type==='decision' && (results.length<2 || outcomes.size<2 || new Set(results.map(n=>n.result!.fact)).size<2))
    fail('states','两个决定不能只有文案不同');
  if(s.type==='puzzle' && (!errors || !recoveries))fail('states','误判后应有证据和纠正途径');
  if(s.type==='action' && !s.states.some(n=>n.actions.some(a=>a.verb==='dodge' && findNode(s,a.to).actions.some(b=>b.verb==='counter'))))
    fail('states','需要能躲避并反击的动作链');
  if(s.module){
    if(s.module.read.some(r=>!s.references.includes(r)))fail('module.read','未获准读取这个事件');
    for(const test of s.module.tests)if(simulate(s,test.actions).result?.fact!==test.expect)fail('module.tests','回放与预期不符',test.actions);
  }
  const sig=signature(s);
  if(!o.repeat && recent.slice(-3).some(prev=>signature(prev).mechanics===sig.mechanics))fail('actions','换名或换贴图后操作与结果仍重复');
  return {states:reached.size,paths:[...reached].map(([id,actions])=>({id,actions})),
    terminal:results.map(n=>({id:n.id,actions:reached.get(n.id)!,fact:n.result!.fact})),signature:sig};
}
