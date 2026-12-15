import {z} from 'zod';
import {canonical} from '../../contracts/content';
import {body,digest,draftSchema,enabled,key,orderSchema,pos,proposal,ref,short,targetSchema,worldSchema,
  type Body,type Draft,type Node,type Order,type Pos,type Proposal,type Stop,type Switches,type Target,type WorldSpec} from './contract';
import {collision,findNode,findSite,here,near,pathTo,previewStep,simulate,validateStop,WorldIssue} from './engine';

const factSchema=z.strictObject({id:ref,seq:z.int().positive(),type:z.enum(['arrival','action','result','delivery','legacy','revisit']),
  branch:ref,world:key.nullable(),place:ref,what:short,code:key.optional(),source:ref.optional(),witnesses:z.array(key),
  from:key.optional(),to:key.optional(),action:key.optional(),grant:key.optional()});
export type Fact=z.infer<typeof factSchema>;
const recordSchema=z.strictObject({draft:draftSchema,node:key,position:pos,returnTo:key.nullable(),installedAt:z.int().nonnegative()});
const bookSchema=z.strictObject({
  version:z.literal(1),target:targetSchema,sequence:z.int().nonnegative(),forks:z.array(ref),
  locations:z.record(key,recordSchema),worlds:z.record(key,worldSchema),events:z.array(factSchema),
  legacy:z.array(z.strictObject({place:ref,hash:ref})),current:key.nullable(),order:orderSchema.optional(),
  promised:z.array(ref).max(16),pending:z.strictObject({kind:z.enum(['draft','gap','installed','dirty']),reason:short.optional(),draft:draftSchema.optional()}).optional()
});
export type Book=z.infer<typeof bookSchema>;
type Legacy={worldId:string;branchId:string;history?:{seq:number;text:string}[];activePackages?:{regionId:string;contentHash:string}[];
  player?:{region:string};promises?:Record<string,{state?:string;promiseId?:string}>};
export const current=(b:Book)=>b.current?b.locations[b.current]:undefined;
export const last=(b:Book)=>b.events.at(-1);
export const nowIn=(b:Book)=>current(b)?.draft.stop.world??null;
export const knowledge=(b:Book,person:string,place:string)=>b.events.filter(e=>e.place===place && e.witnesses.includes(person));
function event(b:Book,row:Omit<Fact,'id'|'seq'|'branch'>){
  const seq=b.events.length+1;
  const record=factSchema.parse({...row,id:b.target.branchId+':e'+seq,seq,branch:b.target.branchId});
  b.events.push(record);return record;
}
export function migrate(source:Legacy):Book{
  const b:Book={version:1,target:targetSchema.parse({worldId:source.worldId,branchId:source.branchId}),sequence:0,events:[],forks:[],
    worlds:{},locations:{},current:null,legacy:source.activePackages?.map(p=>({place:p.regionId,hash:p.contentHash}))??[],
    promised:Object.values(source.promises??{}).filter(p=>p.state==='deferred' && p.promiseId).map(p=>p.promiseId!).slice(-16)};
  // An old sentence is historical evidence, not permission to mark an action complete.
  for(const h of source.history??[]) if(h.text.trim())event(b,{type:'legacy',world:null,place:source.player?.region??'seed',
    what:h.text.trim().slice(0,105),witnesses:[],source:'legacy:'+h.seq});
  return b;
}
export function fork(b:Book,branchId=String(crypto.randomUUID())){
  if(b.forks.includes(branchId) || branchId===b.target.branchId)throw Error('分支标识已使用');
  const copy=structuredClone(b);
  copy.forks.push(copy.target.branchId);
  copy.target.branchId=branchId;
  delete copy.order;delete copy.pending;copy.sequence++;
  return copy;
}
const parent=(b:Book)=>[...b.events].reverse().find(e=>e.type!=='action')?.id??null;
const basis=(b:Book)=>digest({branch:b.target,current:b.current,parent:parent(b),world:nowIn(b),promised:b.promised,
  here:current(b)?.draft.fingerprint??null,state:current(b)?.draft.stop.world??null});
function limits(words:string,explicit:Order['forbid']=[]){
  const none=words.match(/(?:不要|没有|别放|不想要|拒绝|不含|禁止|不需要|不带)[^，,。；;！!?？但却]*/gu)??[];
  const roles:Record<string,Order['forbid'][number]>={'烤炉':'oven','烤箱':'oven','火炉':'oven','房屋':'house','房子':'house','住宅':'house','灯塔':'tower','诊所':'clinic','列车':'rail','铁路':'rail','电闸':'relay','船':'boat','舞台':'stage','守卫':'sentry'};
  return [...new Set([...explicit,...Object.keys(roles).filter(k=>none.some(x=>x.includes(k))).map(k=>roles[k])])];
}
function dirty(b:Book){
  if(b.order)b.pending={kind:'dirty',draft:b.pending?.draft,reason:'出发条件有变化。路引还在，须按刚才的经历重新核对。'};
}
export async function rebind(b:Book){
  const old=b.order;if(!old||b.pending?.kind!=='dirty')throw new WorldIssue('order','没有待核对的路引');
  const next={...old,basis:await basis(b),parent:parent(b),origin:nowIn(b)};
  if(b.order!==old||old.revision!==b.sequence)throw new WorldIssue('order','路引已变更');
  b.order=next;b.pending={kind:'draft',draft:b.pending?.draft};return next;
}
export async function express(b:Book,words:string,options:Partial<Pick<Order,'requires'|'forbid'|'repeat'>>={}){
  const revision=b.sequence+1;
  const order=orderSchema.parse({id:b.target.branchId+':r'+revision,revision,branch:b.target.branchId,origin:nowIn(b),
    parent:parent(b),words,requires:options.requires??[],forbid:limits(words,options.forbid),repeat:options.repeat??false,
    accepted:Date.now(),basis:await basis(b),promises:b.promised});
  if(revision!==b.sequence+1 || order.parent!==parent(b))throw Error('世界已经变化，请再确认');
  b.sequence=revision;b.order=order;delete b.pending;return order;
}
export function withdraw(b:Book){b.sequence++;delete b.order;delete b.pending;}
export function recent(b:Book){
  return b.events.filter(e=>e.type==='arrival').slice(-3).map(e=>b.locations[e.place].draft.stop);
}
function currentOrder(b:Book,o?:Order):Order {
  if(!b.order || !o || b.order.id!==o.id || o.branch!==b.target.branchId || b.sequence!==o.revision ||
    b.pending?.kind==='dirty'||o.parent!==parent(b) || canonical(o)!==canonical(b.order))throw new WorldIssue('order','原许可已失效，需重新确认意愿');
  return o;
}
export function readBrief(b:Book,budget={calls:null as number|null,milliseconds:null as number|null},ids:string[]=[]) {
  const o=currentOrder(b,b.order);
  const seen=b.events.filter(e=>ids.includes(e.id) || e.id===o.parent ||
    (e.type==='result' && (e.world===o.origin || e.place===b.current))).slice(-8);
  const world=o.origin?b.worlds[o.origin]:null;
  return {version:1,order:o,world:world?structuredClone(world):null,
    locked:seen.map(({id,what,place,type})=>({id,what,place,type})),promises:b.promised,
    recent:b.events.filter(e=>e.type==='action'||e.type==='result').slice(-6).map(e=>({action:e.action,outcome:e.code})),
    budget,tools:['proposeWorld','searchAssets','searchPlay','composeStop','preview','check','patch','submit']};
}
export function proposeWorld(b:Book,raw:unknown,order=b.order){
  const o=currentOrder(b,order),p=proposal.parse(raw),w=p.world,old=b.worlds[w.id];
  if(p.basis.some(id=>!b.events.some(e=>e.id===id)) || o.parent && !p.basis.includes(o.parent))
    throw new WorldIssue('proposal.basis','需要来自当前分支的实际出发记录');
  if(p.mode==='new'){
    if(old || w.version!==1 || w.origin!==o.origin || p.exception)throw new WorldIssue('proposal.world','不可重画旧世界或伪造起点');
    if(o.origin && !p.transport)throw new WorldIssue('proposal.transport','要说明实际怎么过去');
  }else{
    if(!old || w.id!==o.origin || canonical(old)!==canonical(w))throw new WorldIssue('proposal.world','不能改写已确认的全局规则');
    if((p.mode==='district')!==!!p.exception)throw new WorldIssue('proposal.exception','地区例外须有范围、成因、结束条件');
  }
  return p;
}
const depHash=(o:Order,p:Proposal,locks:Record<string,string>)=>digest({schema:1,order:o.basis,world:p.world,exception:p.exception??null,locks});
async function lockParts(s:Stop){
  return Object.fromEntries(await Promise.all(s.map.parts.map(async part=>[part.id,await digest(part)])));
}
async function stamp(input:Omit<Draft,'fingerprint'>):Promise<Draft>{return {...input,fingerprint:await digest(input)};}
export async function composeStop(b:Book,raw:unknown,o=b.order,flags=enabled){
  const order=currentOrder(b,o);
  if(!flags.author)throw new WorldIssue('flags.author','作者工具已关闭，仍可回到旧地点');
  const {proposal:p,stop:s}=body.parse(raw);
  proposeWorld(b,p,order);
  if(b.locations[s.id])throw new WorldIssue('stop.id','已存在的地点请直接回访');
  if(s.map.parts.length && !flags.parts || s.module && !flags.extensions)throw new WorldIssue('flags','此创作能力未开放，未改动已安装的地点');
  const locks=await lockParts(s);
  const draft=await stamp({order,proposal:p,stop:s,locks,dependencies:await depHash(order,p,locks),
    revision:1,review:{kind:'full',paths:['stop'],facts:s.references}});
  currentOrder(b,order);
  b.pending={kind:'draft',draft:structuredClone(draft)};return draft;
}
export function retainGap(b:Book,reason:string) {
  currentOrder(b,b.order);
  b.pending={kind:'gap',reason:short.parse(reason),draft:b.pending?.draft};
}
export async function check(b:Book,candidate:unknown,flags:Switches=enabled) {
  const d=draftSchema.parse(candidate),{fingerprint:fp,...input}=d;
  const o=currentOrder(b,d.order);
  if(!flags.author || d.stop.map.parts.length && !flags.parts || d.stop.module && !flags.extensions)
    throw new WorldIssue('flags','新接入已关闭，旧地图仍在');
  if(b.pending?.draft?.fingerprint!==fp || await digest(input)!==fp || await basis(b)!==o.basis)
    throw new WorldIssue('fingerprint','稿件、版本、原图或出发条件已变化');
  const p=proposeWorld(b,d.proposal,o),s=d.stop;
  const source=s.premise&&b.events.find(e=>e.id===s.premise!.event);
  if(s.premise){
    const prev=source&&b.locations[source.place]?.draft.stop;
    if(!prev||source?.type!=='result'||!source.to||!s.references.includes(source.id)||
       source.code!==s.premise.fact||findNode(prev,source.to).result?.follow!==s.premise.method||
       !s.states.some(n=>n.actions.some(a=>a.mode==='commit'&&a.verb===s.premise?.method)))
      throw new WorldIssue('premise','调查方法与真实来源不符');
  }else if(s.references.some(id=>b.events.some(e=>e.id===id&&e.type==='result'&&['clinic-lit','train-left'].includes(e.code??'')))&&
          s.states.some(n=>n.actions.some(a=>a.mode==='commit'&&['track','compare'].includes(a.verb))))
    throw new WorldIssue('premise','缺少分支依据');
  const locks=await lockParts(s);
  if(canonical(d.locks)!==canonical(locks) || d.dependencies!==await depHash(o,p,locks))
    throw new WorldIssue('locks','素材或世界规则版本不符');
  if(b.locations[s.id] || s.references.some(r=>!b.events.some(e=>e.id===r)))throw new WorldIssue('references','旧地或跨分支引用');
  if(p.transport && !s.map.fixtures.some(f=>f.id===p.transport && ['rail','boat'].includes(f.role)))
    throw new WorldIssue('proposal.transport','没有可见的交通设施');
  for(const f of s.map.fixtures)for(const id of f.witnesses??[]){
    if(!s.references.includes(id) || !b.events.some(e=>e.id===id && e.world===s.world && e.witnesses.includes(f.id)))
      throw new WorldIssue('map.fixtures.'+f.id+'.witnesses','人物没有亲历、目击或收到这项消息');
  }
  for(const part of s.map.parts)for(const loc of Object.values(b.locations)) {
    const previous=loc.draft.stop.map.parts.find(old=>old.id===part.id && old.version===part.version);
    if(previous && loc.draft.locks[part.id]!==locks[part.id])throw new WorldIssue('locks.'+part.id,'同一版本的素材不可替换');
  }
  const report=validateStop(s,p.world,o,p,recent(b));currentOrder(b,o);
  if(b.pending?.draft?.fingerprint!==fp)throw new WorldIssue('fingerprint','有更新的稿件');
  return report;
}
const fixSchema=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('dialogue'),site:key,line:short}),
  z.strictObject({kind:z.literal('replace'),body})
]);
export async function patch(b:Book,base:string,raw:unknown,flags=enabled) {
  const old=b.pending?.draft;
  if(!old || old.fingerprint!==base)throw new WorldIssue('fingerprint','请基于当前原稿修订');
  currentOrder(b,old.order);
  const fix=fixSchema.parse(raw),d=structuredClone(old);
  if(fix.kind==='dialogue'){
    const f=findSite(d.stop,fix.site);f.line=fix.line;
    const affected=d.stop.states.filter(n=>n.actions.some(a=>a.at===f.id));
    const related=new Set(affected.flatMap(n=>[n.id,...n.actions.map(a=>a.to)]));
    d.review={kind:'dialogue',paths:['fixtures.'+f.id+'.line',...[...related].map(id=>'states.'+id)],
      facts:[...new Set([...d.stop.references,...d.order.promises])]};
  } else {
    d.stop=fix.body.stop;d.proposal=fix.body.proposal;
    d.review={kind:'full',paths:['stop','proposal'],facts:d.stop.references};
  }
  d.revision++;
  d.locks=await lockParts(d.stop);d.dependencies=await depHash(d.order,d.proposal,d.locks);
  const {fingerprint:ignored,...input}=d;
  const revised=await stamp(input);
  const sandbox=structuredClone(b);
  sandbox.pending={kind:'draft',draft:revised};
  await check(sandbox,revised,flags);
  currentOrder(b,d.order);
  if(b.pending?.draft?.fingerprint!==base)throw new WorldIssue('fingerprint','另一份修稿已接入');
  b.pending={kind:'draft',draft:structuredClone(revised)};return revised;
}
export function reviewBrief(d:Draft) {
  if(d.review.kind==='full'){
    // Keep causes, visible effects and interactions, not the sprite frames or internal test vectors.
    const {title,goal,type,states,map,ruleIds}=d.stop;
    return {scope:d.review,arrival:d.proposal.arrival,rules:d.proposal.world.rules,exception:d.proposal.exception,
      title,goal,type,ruleIds,fixtures:map.fixtures,states};
  }
  const items=d.review.paths.map(p=>p.split('.')[1]);
  return {scope:d.review,rules:d.proposal.world.rules,characters:d.stop.map.fixtures.filter(f=>items.includes(f.id)),
    states:d.stop.states.filter(n=>items.includes(n.id))};
}
export async function submit(b:Book,input:unknown,flags=enabled) {
  const d=draftSchema.parse(input),s=d.stop;
  const exists=b.locations[s.id];
  if(exists && exists.draft.fingerprint===d.fingerprint && exists.draft.order.branch===b.target.branchId)
    return {id:s.id,duplicate:true};
  await check(b,d,flags);currentOrder(b,d.order);
  if(b.pending?.draft?.fingerprint!==d.fingerprint || b.locations[s.id])throw new WorldIssue('fingerprint','原稿已更新');
  if(b.pending.kind==='installed')return {id:s.id,duplicate:true};
  b.pending={kind:'installed',draft:d};
  return {id:s.id,duplicate:false};
}
export async function enter(b:Book,flags=enabled){
  const d=b.pending?.draft;
  if(!d||b.pending?.kind!=='installed')throw new WorldIssue('enter','尚无可供出发的地图');
  await check(b,d,flags);currentOrder(b,d.order);const s=d.stop;
  if(b.pending?.kind!=='installed'||b.pending.draft?.fingerprint!==d.fingerprint)throw new WorldIssue('enter','路引已变更');
  b.worlds[s.world]??=d.proposal.world;
  b.locations[s.id]={draft:d,node:s.start,position:s.map.entry,returnTo:b.current,installedAt:Date.now()};
  b.current=s.id;
  event(b,{type:'arrival',place:s.id,world:s.world,what:d.proposal.arrival,witnesses:[]});
  delete b.order;delete b.pending;return {id:s.id,duplicate:false};
}
export function revisit(b:Book,id:string) {
  const loc=b.locations[id];
  if(!loc)throw new WorldIssue('place','没有这处旧地');
  if(b.current===id)return;
  dirty(b);
  b.current=id;loc.position=loc.draft.stop.map.returnAt;
  event(b,{type:'revisit',place:id,world:loc.draft.stop.world,what:'重返'+loc.draft.stop.title,witnesses:[]});
}
export function travel(b:Book,to:Pos){
  const dest=pos.parse(to),loc=current(b)!;
  const s=loc.draft.stop,n=findNode(s,loc.node);
  const path=pathTo(s,n,loc.position,dest);
  if(!path)throw new WorldIssue('map','这里无法通行');
  loc.position=dest;return path;
}
export function act(b:Book,from:string,id:string){
  const loc=current(b)!;
  if(loc.node!==from)throw new WorldIssue('action','重复或已经过期的操作');
  const s=loc.draft.stop,n=findNode(s,from);
  const {action:a,next}=previewStep(s,n,id);
  if(!near(loc.position,findSite(s,a.at).at))throw new WorldIssue('action','请先走到设施旁');
  if(collision(s,next).has(here(loc.position)))throw new WorldIssue('action','先离开即将关闭的格子');
  if(!pathTo(s,next,loc.position,s.map.returnAt))throw new WorldIssue('action','这一步会切断返回路线');
  const result=next.result;
  if(result && b.events.some(e=>e.type==='result' && e.place===s.id))throw new WorldIssue('result','不可重复结算');
  const record=event(b,{type:result?'result':'action',world:s.world,place:s.id,what:result?.description??next.line,
    from,to:next.id,action:id,code:result?.fact,witnesses:result?.witnesses??[],grant:result?.grant});
  loc.node=next.id;
  if(result)dirty(b);
  return record;
}
export function deliver(b:Book,id:string,person:string){
  const loc=current(b)!,s=loc.draft.stop,original=b.events.find(e=>e.id===id);
  if(!original || original.type!=='result' || !original.code || !findSite(s,person).speaker)
    throw new WorldIssue('delivery','只能转达已发生的结果');
  const src=original.world && b.worlds[original.world];
  if(!src || !src.carry.includes('message') || !b.worlds[s.world].carry.includes('message'))
    throw new WorldIssue('delivery','这段消息不能跨境携带');
  const duplicate=b.events.find(e=>e.source===id && e.place===s.id && e.witnesses.includes(person));
  if(duplicate)return duplicate;
  if(!near(loc.position,findSite(s,person).at))throw new WorldIssue('delivery','先靠近收信人');
  const sent=event(b,{type:'delivery',world:s.world,place:s.id,what:original.what,source:id,witnesses:[person]});
  dirty(b);
  return sent;
}
export async function restore(raw:unknown,target?:Target):Promise<Book>{
  const b=bookSchema.parse(raw);
  if(target && canonical(target)!==canonical(b.target))throw new WorldIssue('target','此档属于另一条分支');
  if(b.current && !b.locations[b.current])throw new WorldIssue('current','存档位置缺失');
  const trace=new Map<string,string>(),seen=new Set<string>();
  for(const [id,loc] of Object.entries(b.locations)) {
    const {fingerprint:fp,...input}=loc.draft,s=loc.draft.stop;
    if(id!==s.id || !b.worlds[s.world] || canonical(b.worlds[s.world])!==canonical(loc.draft.proposal.world) ||
      await digest(input)!==fp || canonical(await lockParts(s))!==canonical(loc.draft.locks))
      throw new WorldIssue('locations.'+id,'存档地图指纹不匹配，可导出原档');
    validateStop(s,b.worlds[s.world],loc.draft.order,loc.draft.proposal);
    if(!pathTo(s,findNode(s,loc.node),loc.position,s.map.returnAt))throw new WorldIssue('position','无法从本地存档返回');
  }
  for(const [i,e] of b.events.entries()){
    const loc=b.locations[e.place];
    if(e.seq!==i+1 || e.id!==e.branch+':e'+e.seq || ![b.target.branchId,...b.forks].includes(e.branch) ||
      seen.has(e.id) || (e.type!=='legacy' && (!loc || e.world!==loc.draft.stop.world)))throw new WorldIssue('events','无效的历史来源');
    if(e.type==='arrival'){
      if(trace.has(e.place) || loc.draft.order.branch!==e.branch)throw new WorldIssue('events','重复或串档接入');
      trace.set(e.place,loc.draft.stop.start);
    }else if(e.type==='action'||e.type==='result'){
      const s=loc.draft.stop,from=trace.get(s.id);
      if(e.from!==from || !from || !e.action)throw new WorldIssue('events','状态没有来自上一步');
      const {next}=previewStep(s,findNode(s,from),e.action);
      if(next.id!==e.to || !!next.result!==(e.type==='result') || next.result?.fact!==e.code || next.result?.grant!==e.grant ||
        e.what!==(next.result?.description??next.line) || canonical(e.witnesses)!==canonical(next.result?.witnesses??[]))
        throw new WorldIssue('events','结果与操作回放不一致');
      trace.set(s.id,next.id);
    }else if(e.type==='delivery'){
      const original=b.events.find(x=>x.id===e.source);
      if(!e.source || !seen.has(e.source) || original?.type!=='result'|| original.what!==e.what ||
        e.witnesses.length!==1 || !findSite(loc.draft.stop,e.witnesses[0]).speaker)throw new WorldIssue('delivery','来源无效');
    }
    seen.add(e.id);
  }
  for(const [id,loc] of Object.entries(b.locations))if(trace.get(id)!==loc.node)throw new WorldIssue('events','存档结果无法重放');
  if(b.order&&b.pending?.kind!=='dirty')currentOrder(b,b.order);
  return b;
}
