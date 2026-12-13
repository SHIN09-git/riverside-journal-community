import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {replaceSnapshot,runtimeDir} from './local.mjs';
import {worldTarget} from '../contracts/candidate.ts';

const ledgers=new Map();
const worlds=new Map();
const limits={calls:'RIVERSIDE_AUTHOR_MAX_CALLS',input_tokens:'RIVERSIDE_AUTHOR_MAX_INPUT_TOKENS',output_tokens:'RIVERSIDE_AUTHOR_MAX_OUTPUT_TOKENS'};
class WorldUsage {
  branches=new Map();
  constructor(dir) {
    this.dir=dir;
    this.ready=this.load();
    this.tail=this.ready;
  }
  records(branch) {
    if(!this.branches.has(branch)) this.branches.set(branch,new Map());
    return this.branches.get(branch);
  }
  async load() {
    await mkdir(this.dir,{recursive:true});
    for(const branch of await readdir(this.dir,{withFileTypes:true})) {
      if(!branch.isDirectory()) continue;
      const directory=path.join(this.dir,branch.name);
      const records=this.records(branch.name);
      for(const name of await readdir(directory)) {
        if(!name.endsWith('.json')) continue;
        const record=JSON.parse(await readFile(path.join(directory,name),'utf8'));
        records.set(record.id,record);
      }
    }
  }
  snapshot(requiredCalls=1) {
    const totals={calls:0,input_tokens:0,output_tokens:0};
    let missing=0;
    for(const records of this.branches.values()) for(const r of records.values()) {
      if(r.stage==='not_submitted')continue;
      totals.calls++;
      if(!Number.isSafeInteger(r.usage?.input_tokens) || !Number.isSafeInteger(r.usage?.output_tokens)) missing++;
      for(const k of ['input_tokens','output_tokens']) totals[k]+=r.usage?.[k] ?? 0;
    }
    const exhausted=Object.keys(limits).some(k=>{
      const setting=process.env[limits[k]];
      const used=totals[k]+(k==='calls' ? requiredCalls-1 : 0);
      return setting!==undefined && setting!=='' && Number.isFinite(Number(setting)) && used>=Number(setting);
    });
    return {...totals,unreported:missing,exhausted};
  }
  serialize(fn) {
    const work=this.tail.then(fn);
    this.tail=work.catch(()=>this.ready);
    return work;
  }
}
export class AuthorUsage {
  constructor(target,root=runtimeDir) {
    const worldDir=path.join(root,'author-usage',target.worldId);
    if(!worlds.has(worldDir)) worlds.set(worldDir,new WorldUsage(worldDir));
    this.world=worlds.get(worldDir);
    this.dir=path.join(worldDir,target.branchId);
    this.records=this.world.records(target.branchId);
    this.ready=this.world.ready.then(()=>mkdir(this.dir,{recursive:true}));
  }
  snapshot(requiredCalls) {return this.world.snapshot(requiredCalls);}
  async write(record) {
    const dest=path.join(this.dir,record.id+'.json');
    await writeFile(dest+'.tmp',JSON.stringify(record),{flush:true});
    await replaceSnapshot(dest+'.tmp',dest);
    this.records.set(record.id,record);
  }
  serialize(fn) {
    return this.world.serialize(async()=>{
      await this.ready;
      return fn();
    });
  }
  start(info) {
    return this.serialize(async()=>{
      if(this.snapshot().exhausted) {
        const e=Error('本次旅程的创作额度已用完。'); e.budgetExhausted=true; throw e;
      }
      const record={...info,id:randomUUID(),started:Date.now(),stage:'running'};
      await this.write(record);
      return record;
    });
  }
  finish(record,usage,stage) {
    return this.serialize(()=>this.write({...record,usage,stage,ended:Date.now()}));
  }
  settleInterrupted(jobId) {
    return this.serialize(async()=>{
      for(const record of this.records.values()) {
        if(record.jobId===jobId && record.stage==='running')
          await this.write({...record,stage:'interrupted',ended:Date.now()});
      }
    });
  }
}
export function authorUsage(target) {
  const {worldId,branchId}=worldTarget.parse(target),key=worldId+'/'+branchId;
  if(!ledgers.has(key)) ledgers.set(key,new AuthorUsage(target));
  return ledgers.get(key);
}
export function knownAuthorUsage(t) {
  return worlds.get(path.join(runtimeDir,'author-usage',t.worldId))?.snapshot();
}
