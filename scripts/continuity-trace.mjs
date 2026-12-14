import path from 'node:path';
import {readFile,readdir} from 'node:fs/promises';

// The reviewer needs clocks, immutable references and outcomes, never prompts,
// chat/session IDs, player-supplied wishes, full saves or provider logs.
const pick=(v,keys)=>Object.fromEntries(keys.split(' ').filter(k=>v?.[k]!==undefined).map(k=>[k,v[k]]));
const list=async dir=>readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code!=='ENOENT')throw e;return []});
const file=async p=>readFile(p,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return ''});
const identity='worldId branchId order planId revision chapter jobId requestId unitId attemptId processRunId';
async function* walk(dir,depth) {
  for(const f of await list(dir)){
    const p=path.join(dir,f.name);
    if(f.isDirectory()&&depth>0)yield* walk(p,depth-1);
    else if(f.isFile()&&!depth)yield p;
  }
}
export async function readTrace(dir) {
  const runtime=path.join(dir,'runtime'),errors=[];
  const lines=async p=>{
    const result=[];
    for(const [i,line] of (await file(p)).split(/\r?\n/).entries()){
      if(!line.trim())continue;
      try{result.push(JSON.parse(line))}
      catch{errors.push({file:path.basename(p),line:i+1,reason:'invalid JSONL'})}
    }
    return result;
  };
  const history=await lines(path.join(dir,'游玩记录.jsonl'));
  const jobs=[],marks=[],calls=[],plans=[];
  for await(const p of walk(path.join(runtime,'continuity'),1)){
    if(!p.endsWith('.jsonl'))continue;
    for(const row of await lines(p)) {
      marks.push({...pick(row,'version worldId branchId run seq at tick origin kind order chapter planId revision trigger eventId hash region receivedAt receivedTick server serverOrigin'),
        ...(row.screens&&{screens:pick(row.screens,'field dialogue instrument menu tutorial readback wait')}),
        ...(row.activity&&{activity:pick(row.activity,'kind mode handsOn steps elapsedMs')}),
        ...(/^[\w-]{1,56}$/.test(row.reason??'')&&{reason:row.reason})});
    }
  }
  for(const sub of await list(path.join(runtime,'journeys'))){
    if(!sub.isDirectory())continue;
    const d=path.join(runtime,'journeys',sub.name);
    const raw=await file(path.join(d,'state.json'));
    const events=(await lines(path.join(d,'events.jsonl'))).flatMap(({event:e,generationSeq})=>e?[{
      generationSeq,...pick(e,identity+' kind at tick origin phase activeMs hash contentHash privateContentHash preparedArtifactHash bindingEventId parentResultEventId mode errorCode code stopState notSubmitted draftRevision pureSyncMs'),
      ...(e.coastUse&&{coastUse:pick(e.coastUse,'id componentHash')}),
      ...(e.variant&&{variant:pick(e.variant,'choice changed checkedHash sources')}),
      ...(/^[\w-]{1,64}$/.test(e.reason??'') && {reason:e.reason})}]:[]);
    if(!raw)errors.push({jobId:sub.name,reason:'missing state'});
    const j=raw?JSON.parse(raw):{},a=events[0],r=j.request;
    const spans=(await lines(path.join(d,'stage-timing.jsonl'))).map(e=>pick(e,
      'type processRunId attemptId at stage spanId outcome durationMs wallSkewMs elapsedMs previousStage name'));
    if(!a)errors.push({jobId:sub.name,reason:'no identity in journal'});
    const attempts=(j.attempts??[]).map(v=>({
      ...pick(v,'number kind turnSubmitted turnStarted firstDelta turnCompleted generated validated promptBytes'),
      ...(/^[a-f0-9-]{36}$/i.test(v.token??'')&&{attemptId:v.token}),
      calls:v.providerCalls?.map(c=>pick(c,'phase at notSubmitted'))??[],
      artifact:pick(v.artifact,'kind sha256 parentArtifactHash at'),
      review:pick(v.storyReview,'started ended turnSubmitted turnStarted firstDelta turnCompleted promptBytes reused'),
      issues:v.storyReview?.issues?.map(i=>pick(i,'kind path'))??[]
    }));
    jobs.push({worldId:r?.target?.worldId,branchId:r?.target?.branchId,order:r?.upcoming?.selectedAtEventId??r?.journey?.intentEventId,
      jobId:sub.name,...pick(a,identity),...pick(j,'hash stage source buildId authorRuntimeRevision'),
      retainedDraft:!!(j.prepared?.artifact?.sha256||j.production?.checkpoint?.artifact?.sha256||
        j.production?.checkpoint?.previousArtifact?.sha256||j.production?.checkpoint?.partialArtifact?.sha256),
      opening:r?.journey?.kind==='opening',phases:j.production?.phaseUsedMs??{},attempts,events,spans});
  }
  for await(const p of walk(path.join(runtime,'author-usage'),2)){
    if(!p.endsWith('.json'))continue;
    const c=JSON.parse(await file(p));
    calls.push({worldId:path.basename(path.dirname(path.dirname(p))),branchId:path.basename(path.dirname(p)),
      ...pick(c,'jobId id started ended purpose stage model promptBytes schemaBytes'),...pick(c.runIdentity,'effortRequested effortApplied effortConfirmed modelReported adapterId'),
      usage:pick(c.usage,'input_tokens cached_input_tokens output_tokens reasoning_output_tokens')});
  }
  for await(const p of walk(path.join(runtime,'blueprints'),2)){
    if(path.basename(p)!=='single.json')continue;
    const v=JSON.parse(await file(p));
    const source={worldId:path.basename(path.dirname(path.dirname(p))),branchId:path.basename(path.dirname(p))};
    for(const h of v.history)plans.push({...source,...pick(h,'id at order componentHash result hash jobId')});
    if(v.active)plans.push({...source,...pick(v.active,'id componentHash'),result:'open'});
  }
  const times=[...history.map(e=>e.at),...calls.flatMap(c=>[c.started,c.ended]),...marks.map(e=>e.receivedAt),
    ...jobs.flatMap(j=>j.events.map(e=>e.at))].filter(Number.isFinite);
  const until=times.reduce((a,b)=>Math.max(a,b),0);
  const cutoffs=history.filter(e=>['本轮完成','未通过','同档五站完成'].includes(e.label))
    .map(e=>({...pick(e,'at worldId branchId'),status:e.label==='未通过'?'stopped':'finished'}));
  return {version:1,until,errors,jobs,marks,calls,plans,cutoffs};
}
