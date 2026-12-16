// No eval, URLs, fabricated witnesses, navigation edits or callback fields.
import {canonical,hash} from '../core/hash.ts';
import {isEmitter,type State,type Observation,version} from '../core/model.ts';
import {effects,verbs,type Brief,type Patch,type EvidenceMethod} from './protocol.ts';
import {route,spawn} from '../content/isle.ts';

const size=(x:unknown)=>new TextEncoder().encode(canonical(x)).length;
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>
  !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const literal=(x:unknown,n:number)=>typeof x==='string'&&x.length>0&&x.length<=n&&
  /^[\p{Script=Han}0-9，。！？、·「」：—— ]+$/u.test(x);
const nodeId=(n:unknown)=>typeof n==='string'&&/^[a-z][a-z0-9]{0,15}$/.test(n);
const relevant=(s:State)=>s.events.filter(e=>['CodeAgreed','SignalSent','SignalObserved','HelpAsked','CrewOpened','Diverted'].includes(e.type)).map(e=>e.id).sort();
export const basis=(s:State)=>hash([version,s.buildHash,s.seed,s.branchId,s.orderRev,relevant(s),s.entered?'locked':'crossing']);
export function evidence(s:State):{secret?:Observation,decoy?:Observation}{
  const m=s.observations.filter(o=>o.receiver==='lookout');
  const secret=s.observations.find(o=>o.station==='cove.lamp'&&o.receiver==='pilot'&&o.code===s.code);
  const decoy=[...m].reverse().find(o=>o.code!==s.code);
  return m.some(o=>o.code===s.code)?{}:{secret,decoy};
}
// No keys are needed, even in the local simulation. Reject credential-shaped
// input before it could become a saved action or appear in a mock brief.
export const safeRequest=(text:string)=>text.length<=96&&!/[\x00-\x1f]|(?:api[_ -]?key|authorization|bearer|access[_ -]?token|password|secret|密钥|口令)\s*[:=： ]|(?:sk|ghp|github_pat)[-_][a-zA-Z0-9_-]{10,}|https?:\/\//i.test(text);
export function brief(s:State,requestId:string,text:string):Brief{
  if(!safeRequest(text))throw Error('PRIVATE');
  const {secret,decoy}=evidence(s);
  const allowedFacts=[secret,decoy].filter((o):o is Observation=>!!o&&isEmitter(o.station));
  const b:Brief={protocol:'GateBrief/v1',worldId:s.worldId,branchId:s.branchId,orderRev:s.orderRev,requestId,
    buildHash:s.buildHash,basisHash:basis(s),allowedFacts,anchors:['gate.reply','gate.observer'],
    capabilities:[...verbs,...effects],forbidden:['changeMap','pay','network','history','revealWinner'],requestedChange:text};
  if(size(b)>3072)throw Error('BRIEF_SIZE');
  return b;
}
// Reject *any* fields outside the allowlist before trying to interpret a node.
// The shape verifier below constrains effects to a local method, never world state.
export function validate(s:State,value:unknown):Patch{
  const b=s.request;
  if(!b||!s.orderSpent||s.entered||b.basisHash!==basis(s)||b.branchId!==s.branchId||
    b.worldId!==s.worldId||b.orderRev!==s.orderRev||b.buildHash!==s.buildHash||b.protocol!=='GateBrief/v1')throw Error('STALE');
  if(!exact(value,['protocol','requestId','basisHash','label','cueText','reads','nodes','start','completion','reason']))throw Error('SCHEMA');
  if(size(value)>5120)throw Error('SIZE');
  const p=value as unknown as Patch;
  if(p.protocol!=='GatePatch/v1'||p.requestId!==b.requestId||p.basisHash!==b.basisHash)throw Error('ENVELOPE');
  if(!literal(p.label,18)||!literal(p.cueText,42))throw Error('TEXT');
  if(!['witness','reflection'].includes(p.reason))throw Error('METHOD');
  const {secret,decoy}=evidence(s);
  if(!secret||!decoy||!Array.isArray(p.reads)||p.reads.length!==2||
    ![secret,decoy].every(o=>p.reads.includes(o.sourceId)&&b.allowedFacts.some(f=>f.sourceId===o.sourceId&&f.receiver===o.receiver)))
    throw Error('FALSE_FACT');
  if(!Array.isArray(p.nodes)||p.nodes.length<2||p.nodes.length>6||!nodeId(p.start)||!nodeId(p.completion))throw Error('NODES');
  const ids=new Set<string>();
  for(const n of p.nodes){
    if(!exact(n,['id','at','actions'])||!nodeId(n.id)||ids.has(n.id))throw Error('NODE');
    if(!b.anchors.includes(n.at)||!route(spawn,n.at,{entered:true,crew:false}))throw Error('ANCHOR');
    if(!Array.isArray(n.actions)||!n.actions.length||n.actions.length>3)throw Error('COUNT');
    ids.add(n.id);
    for(const a of n.actions){
      if(!exact(a,['label','verb','effect','next'])||!literal(a.label,16)||!nodeId(a.next))throw Error('ACTION');
      if(!verbs.includes(a.verb)||!effects.includes(a.effect))throw Error('VOCABULARY');
      if((n.id===p.completion)!==(a.effect==='addLocalEvidence')||
          (n.id===p.completion&&(a.verb!=='compare'||a.next!=='end')))throw Error('NO_PROOF');
    }
  }
  if(ids.has('end')||!ids.has(p.start)||!ids.has(p.completion)||p.start===p.completion)throw Error('NO_TERMINAL');
  // All reachable paths must reach completion and must actually retrieve the
  // decoy first. Ordinary exits & retry remain outside this additive graph.
  const seen=new Set<string>();
  function walk(id:string,stack:string[],shown:boolean){
    if(id==='end')return;
    if(stack.includes(id))throw Error('CYCLE');
    const n=p.nodes.find(n=>n.id===id);
    if(!n)throw Error('UNREACHABLE');
    if(id===p.completion&&!shown)throw Error('NO_OBSERVATION');
    seen.add(id);
    for(const a of n.actions){
      const showing=a.effect==='showCue'&&((p.reason==='witness'&&a.verb==='askWitness'&&n.at==='gate.reply')||
        (p.reason==='reflection'&&a.verb==='reflect'&&n.at==='gate.observer'));
      if(a.next==='end'&&n.id!==p.completion)throw Error('NO_EXIT');
      walk(a.next,[...stack,id],shown||showing);
    }
  }
  walk(p.start,[],false);
  if(seen.size!==ids.size)throw Error('DEAD_NODE');
  // Even a syntactically sound label must not be an arbitrary claim about
  // the world. The words are drawn exclusively from the cue library below.
  if(!approvedText(p))throw Error('UNVERIFIED_CUE');
  return structuredClone(p);
}
const phrases={
  witness:['借遮片问话','两船各放一叠木签，谁也看不见对方。','请他先交暗号','对照假暗号'],
  reflection:['从镜中看船','把水镜转到岸边闪动的那道光。','回照那道反光','比对镜中灯号']
};
function approvedText(p:Patch){
  const a=phrases[p.reason];
  return p.label===a[0]&&p.cueText===a[1]&&p.nodes.every(n=>n.actions.every(row=>
    row.label===(n.id===p.completion?a[3]:row.effect==='showCue'?a[2]:'再看一眼')));
}
// Local stand-in, purposely does not classify player strings or contact a model.
export function propose(b:Brief,reason:EvidenceMethod):Patch{
  const a=phrases[reason];
  const at=reason==='witness'?'gate.reply':'gate.observer';
  return {protocol:'GatePatch/v1',requestId:b.requestId,basisHash:b.basisHash,
    reads:b.allowedFacts.map(o=>o.sourceId),reason,label:a[0],cueText:a[1],start:'collect',completion:'match',
    nodes:[{id:'collect',at,actions:[{label:a[2],verb:reason==='witness'?'askWitness':'reflect',effect:'showCue',next:'match'}]},
      {id:'match',at,actions:[{label:a[3],verb:'compare',effect:'addLocalEvidence',next:'end'}]}]};
}
