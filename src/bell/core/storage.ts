import {command,fresh,rulesHash,type Action,type State,type Start} from './model.ts';
import {reduce} from './machine.ts';
import {hash,canonical} from './hash.ts';

const ns='rj-bell/v1/';
export type Data={start:Start,actions:Action[],state:State};
type Copy={start:Start,actions:Action[],digest:string,seq:number,events:State['events'],
  activeBasis:string|null,accepted:string[]};
const entries=(s:State)=>({events:s.events,activeBasis:s.request?.basisHash??null,
  accepted:s.events.filter(e=>e.type==='PatchLocked').map(e=>String(e.payload.requestId))});
type Envelope={schemaVersion:number,rulesHash:string,buildHash:string,head:Copy,previous:Copy|null};
type StoragePort=Pick<Storage,'getItem'|'setItem'>;
type Lock=<T>(work:()=>T)=>Promise<T>;
function seal(d:Data):Copy{
  const {start,actions,state}=d;
  return {start,actions,seq:state.seq,...entries(state),digest:hash([start,actions,state])};
}
export function replay(start:Start,actions:Action[]):Data{
  let state=fresh(start);
  for(const a of actions)state=reduce(state,a).state;
  return {start,actions,state};
}
function check(c:Copy,build:string):Data{
  if(!c||!Array.isArray(c.actions)||c.start?.buildHash!==build||!Number.isSafeInteger(c.start.seed))throw Error('DAMAGED');
  const d=replay(c.start,c.actions);
  const projected=entries(d.state);
  if(c.seq!==d.state.seq||seal(d).digest!==c.digest||canonical(c.events)!==canonical(projected.events)||
      c.activeBasis!==projected.activeBasis||canonical(c.accepted)!==canonical(projected.accepted))throw Error('DAMAGED');
  return d;
}
type Fault='DAMAGED'|'UNKNOWN'|'QUOTA'|'CHANGED'|'NO_LOCK'|'BRANCH'|'ID_COLLISION';
export class VaultError extends Error{
  kind:Fault;raw:string;rescue?:Data;
  constructor(kind:Fault,raw='',rescue?:Data){super(kind);this.kind=kind;this.raw=raw;this.rescue=rescue}
}
const validId=(x:string)=>/^[a-zA-Z0-9_-]{1,64}$/.test(x);
export function unpack(raw:string,build:string):Data{
  let e:Envelope;
  try{e=JSON.parse(raw)}catch{throw new VaultError('DAMAGED',raw)}
  if(!e)throw new VaultError('DAMAGED',raw);
  if(e.schemaVersion!==1||e.rulesHash!==rulesHash||e.buildHash!==build)throw new VaultError('UNKNOWN',raw);
  try{return check(e.head,build)}
  catch{
    let rescue:Data|undefined;
    try{if(e.previous)rescue=check(e.previous,build)}catch{/* original retained */}
    throw new VaultError('DAMAGED',raw,rescue);
  }
}
const nativeLock:Lock=async work=>{
  if(!navigator.locks)throw new VaultError('NO_LOCK');
  return navigator.locks.request(ns+'atomic',{mode:'exclusive'},work);
};
export class Vault{
  port:StoragePort;lock:Lock;build:string;installationId='';slot='';cache?:{raw:string,data:Data};
  constructor(build:string,port=localStorage as StoragePort,lock=nativeLock){this.port=port;this.lock=lock;this.build=build}
  private put(k:string,v:string){
    try{this.port.setItem(k,v)}catch{throw new VaultError('QUOTA')}
  }
  private key(name:string){return ns+this.installationId+'/'+name}
  private keyFor(s:State){return this.key(s.worldId+'/'+s.branchId)}
  private identify(){
    const key=ns+'installation';
    const saved=this.port.getItem(key);
    if(saved&&!validId(saved))throw new VaultError('DAMAGED',saved);
    this.installationId=saved??crypto.randomUUID();
    if(!saved)this.put(key,this.installationId);
  }
  private write(k:string,data:Data,prev:Copy|null){
    const e:Envelope={schemaVersion:1,rulesHash,buildHash:this.build,head:seal(data),previous:prev};
    // An atomic replacement, including its verified previous head. Never repair
    // an unknown or damaged slot in place; recovery is always a new branch.
    const raw=JSON.stringify(e);
    // A torn *whole* JSON value can still fall back one receipt. A failed
    // temporary write or final replacement leaves the active head untouched.
    if(prev)this.put(k+'/prior',JSON.stringify({...e,head:prev,previous:null}));
    this.put(k,raw);this.cache={raw,data};
  }
  private read(k:string){
    const raw=this.port.getItem(k);
    if(!raw)throw new VaultError('DAMAGED');
    let d:Data;
    try{d=this.cache?.raw===raw?this.cache.data:unpack(raw,this.build)}
    catch(e){
      if(e instanceof VaultError&&e.kind==='DAMAGED'){
        const backup=this.port.getItem(k+'/prior');
        if(backup&&!e.rescue){
          try{
            const saved=unpack(backup,this.build);
            if(this.keyFor(saved.state)===k)e.rescue=saved;
          }catch{/* Both invalid copies are read-only. */}
        }
        if(e.rescue&&this.keyFor(e.rescue.state)!==k)e.rescue=undefined;
      }
      throw e;
    }
    if(k!==this.key('manual')&&this.keyFor(d.state)!==k)throw new VaultError('BRANCH',raw);
    this.cache={raw,data:d};return d;
  }
  private select(d:Data){
    const key=this.keyFor(d.state);
    if(this.port.getItem(key)!==null)throw new VaultError('BRANCH');
    this.write(key,d,null);
    this.put(this.key('active'),d.state.worldId+'/'+d.state.branchId);
    this.slot=key;
    return d;
  }
  private create(seed:number){
    const start={seed:seed>>>0,buildHash:this.build,worldId:crypto.randomUUID(),branchId:crypto.randomUUID()};
    return this.select(replay(start,[]));
  }
  start(seed:number,forceNew=false){
    return this.lock(()=>{
      this.identify();const active=this.port.getItem(this.key('active'));
      if(!active||forceNew)return this.create(seed);
      if(!/^[\w-]{1,64}\/[\w-]{1,64}$/.test(active))throw new VaultError('DAMAGED',active);
      this.slot=this.key(active);return this.read(this.slot);
    });
  }
  resume(){return this.lock(()=>this.read(this.slot))}
  commit(a:Action){
    return this.lock(()=>{
      if(a.verb==='fork')throw new VaultError('BRANCH');
      const d=this.read(this.slot);
      const seen=d.actions.find(c=>c.actionId===a.actionId);
      if(seen){
        if(canonical(seen)!==canonical(a))throw new VaultError('ID_COLLISION');
        return {data:d,events:d.state.events.filter(e=>e.actionId===a.actionId),repeated:true};
      }
      if(d.state.seq!==a.expectedSeq||d.state.branchId!==a.branchId)throw new VaultError('CHANGED');
      const {state,events}=reduce(d.state,a);
      const next={start:d.start,actions:[...d.actions,a],state};
      this.write(this.slot,next,JSON.parse(this.cache!.raw).head);
      return {data:next,events,repeated:false};
    });
  }
  hasBookmark(){return !!this.installationId&&!!this.port.getItem(this.key('manual'))}
  mark(expected:number){
    return this.lock(()=>{
      const d=this.read(this.slot);if(d.state.seq!==expected)throw new VaultError('CHANGED');
      this.write(this.key('manual'),d,null);
    });
  }
  fork(rescue?:Data){
    return this.lock(()=>{
      const d=rescue??this.read(this.key('manual'));
      const a=command(d.state,'fork',null,{branchId:crypto.randomUUID()});
      return this.select(replay(d.start,[...d.actions,a]));
    });
  }
  history(){
    return this.lock(()=>{
      const raw=this.port.getItem(this.slot);
      if(!raw)return null;
      this.read(this.slot);
      const e=JSON.parse(raw) as Envelope;
      return e.previous?check(e.previous,this.build):null;
    });
  }
}
