import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readTrace} from './continuity-trace.mjs';
import {worldCosts} from './world-costs.mjs';

const finite=Number.isFinite, round=v=>Math.round(v*1000)/1000;
const axis=e=>[e.worldId,e.branchId,e.order].join('/');
const sameWorld=(a,b)=>a.worldId===b.worldId && a.branchId===b.branchId;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const byTime=(a,b)=>a.at-b.at;
const unique=(xs,key)=>[...new Map(xs.map(x=>[key(x),x])).values()];
const badStages=new Set(['failed','timed_out','budget_exhausted','capability_gap','asset_gap','stale']);
const dropped=new Set(['cancelled','superseded','expired']);
const choices=new Set(['intentExpressed','offerAccepted','derived','departureDemand']);
const first=(es,k)=>es.find(e=>e.kind===k);
const withinClock=e=>finite(e.at)&&(!finite(e.tick)||!finite(e.origin)||Math.abs(e.at-e.origin-e.tick)<=150)
  &&(!finite(e.serverOrigin)||Math.abs(e.receivedAt-e.receivedTick-e.serverOrigin)<=150)
  &&(!finite(e.receivedAt)||e.at-e.receivedAt<=150);

// Use one monotonic clock wherever possible. Keep evidence of clock movement
// instead of converting a bad reading to "the player didn't have to wait".
function delta(a,b,errors,label,signed=false) {
  if(!a||!b)return null;
  const shared=a.run&&a.run===b.run || a.processRunId&&a.processRunId===b.processRunId;
  const local=shared&&finite(a.tick)&&finite(b.tick);
  const elapsed=local?b.tick-a.tick:b.at-a.at;
  if(!finite(elapsed) || (!signed && elapsed<0) || (!local&&(!withinClock(a)||!withinClock(b)))) {
    errors.push({label,elapsed,from:a.at,to:b.at});return null;
  }
  return round(elapsed);
}
export function distribution(data) {
  const values=data.filter(finite).sort((a,b)=>a-b);
  const p=q=>values[Math.ceil(values.length*q)-1]??null;
  return {n:values.length,missing:data.length-values.length,mean:values.length?round(sum(values)/values.length):null,
    p50:p(.5),p90:p(.9),p95:p(.95),values};
}

function checks(jobs) {
  const entries=[];
  for(const j of jobs) {
    const seen=new Map();
    for(const e of j.events) {
      const hash=e.preparedArtifactHash;
      if(e.kind==='upcoming_binding'&&hash&&!seen.has(hash))
        seen.set(hash,{jobId:j.jobId,hash,result:'unknown',deferrals:0,checks:0});
      const row=hash?seen.get(hash):[...seen.values()].at(-1);
      if(!row)continue;
      if(e.kind==='upcoming_binding')row.checks++;
      if(e.kind==='upcoming_binding_deferred')row.deferrals++;
      if(e.kind==='upcoming_binding_checked'){
        row.result='compatible';row.variant=e.variant?.choice;
        row.publishedHash=e.contentHash??e.hash;
      }
      if(e.kind==='upcoming_binding_stale')row.result='conflict';
    }
    entries.push(...seen.values());
  }
  return entries;
}
const activities=['field','dialogue','instrument','menu','tutorial','readback','wait'];
function timeInScene(entered,resolved,errors){
  if(!entered?.screens||!resolved?.screens||!entered.run||entered.run!==resolved.run)return null;
  const buckets=Object.fromEntries(activities.map(k=>[k,resolved.screens[k]-entered.screens[k]]));
  const duration=resolved.tick-entered.tick;
  const visible=sum(Object.values(buckets));
  // Seven independently rounded counters can differ by up to seven ms.
  if(!finite(duration)||duration<0||!finite(visible)||Object.values(buckets).some(n=>n<0)||visible>duration+7){
    errors.push({label:'screen totals',from:entered.at,to:resolved.at});return null;
  }
  const residual=round(duration-visible);
  // Keep the signed difference when it cannot be distinguished from counter
  // rounding. It is not usable evidence of time spent outside the game.
  return {...buckets,focused:visible,foregroundPlay:buckets.field+buckets.dialogue+buckets.instrument,
    ...(Math.abs(residual)<=activities.length ? {outside:null,roundingResidual:residual} : {outside:residual})};
}

function summarizeRow(key,trace,readings,jobs){
  const errors=[],journeys=jobs.filter(j=>axis(j)===key);
  const all=journeys.flatMap(j=>j.events).sort(byTime);
  const hashMap=new Set([...journeys.map(j=>j.hash),...all.filter(e=>e.kind==='staged').map(e=>e.contentHash)].filter(Boolean));
  const selected=readings.filter(m=>axis(m)===key);
  const current=journeys.at(-1)??selected[0];
  const client=readings.filter(m=>sameWorld(current,m) && (axis(m)===key || (!m.order&&hashMap.has(m.hash))));
  const C=k=>first(client,k),S=k=>first(all,k);
  const accepted=C('offerAccepted')??C('intentExpressed')??C('derived');
  const lead=accepted?.trigger&&readings.find(m=>sameWorld(m,accepted)&&m.kind==='leadShown'&&m.trigger===accepted.trigger);
  const D=C('departureDemand'),gate=C('gateOpen')??C('parentResult');
  const routes=client.filter(m=>m.kind==='playable' && m.hash && hashMap.has(m.hash));
  const live=routes.find(m=>client.some(c=>c.kind==='activated'&&c.hash===m.hash&&
    (c.run===m.run&&finite(c.tick)&&finite(m.tick)?c.tick<=m.tick:c.at<=m.at))&&
    all.some(e=>e.kind==='staged'&&(e.contentHash??e.hash)===m.hash)&&
    (!D?.hash||D.hash===m.hash));
  // An old compatible hash, an offer, or a load alone is never a route.
  const T=live;
  const hash=T?.hash??current.hash;
  const matches=e=>!!hash && (e.contentHash??e.hash)===hash;
  const forHash=k=>client.find(e=>e.kind===k&&matches(e));
  const publication=all.find(e=>e.kind==='staged'&&(e.contentHash??e.hash)===hash);
  const entered=forHash('entered'),acted=forHash('firstAction'),resolved=C('resolved');
  const interrupted=!!(C('interrupted')||S('suspend_requested')||S('interrupted')||current.stage==='interrupted');
  const rejected=C('superseded')??C('withdrawn')??S('cancelled')??S('superseded');
  const failure=all.find(e=>badStages.has(e.kind))??C('loadFailed');
  const state=T?'playable':rejected||dropped.has(current.stage)?'changed':badStages.has(current.stage)?'failed':
    current.stage==='interrupted'||(C('interrupted')&&!C('resumed'))?'interrupted':C('loadFailed')?'loadFailed':'pending';
  const screened=checks(journeys);
  const ready=all.find(e=>e.kind==='upcoming_prepared' && screened.some(s=>s.hash===e.preparedArtifactHash &&
    s.result==='compatible'&&(!hash||s.publishedHash===hash)));
  const stalled=D&&!T;
  const dt=(a,b,k,signed)=>delta(a,b,errors,k,signed);
  let distance=dt(D,T,'T-D',true);
  if(D&&entered&&dt(D,entered,'demand-to-entry')===null)distance=null;
  if(T&&entered&&dt(T,entered,'route-to-entry')===null)distance=null;
  const gateOffset=dt(D,gate,'G-D',true);
  const through=ready&&D?dt(ready,D,'D-prepared',true):null;
  const bound=all.find(e=>e.kind==='upcoming_binding_checked' && matches(e));
  const begin=bound && all.filter(e=>e.kind==='upcoming_binding'&&e.at<=bound.at&&e.preparedArtifactHash===bound.preparedArtifactHash).at(-1);
  const prep=S('upcoming_prepared');
  const localReady=C('bindingReady');
  const times={leadShown:lead,decision:accepted,arcAccepted:C('arcAccepted'),queued:S('accepted'),authorStarted:S('authoring'),
    preparedReady:ready??prep,parentResult:C('parentResult'),bindingReady:localReady,bindingStarted:begin??S('upcoming_binding'),
    bindingChecked:bound,published:publication,packageLoaded:forHash('packageLoaded'),safeToActivate:forHash('safeToActivate'),
    activated:forHash('activated'),gateOpen:C('gateOpen'),playable:T,departureDemand:D,entered,firstAction:acted,resolved,
    withdrawn:C('withdrawn'),superseded:C('superseded'),failed:failure,interrupted:C('interrupted')??S('interrupted'),resumed:C('resumed')??S('resumed')};
  const wait=finite(distance)?Math.max(0,distance):null;
  const closing=trace.cutoffs?.findLast(e=>sameWorld(e,current) && e.at>=D?.at);
  const cutoff=(rejected && rejected.at<=trace.until)?rejected:closing??{at:trace.until};
  return {key,kind:accepted?.kind??'unknown',opening:journeys.some(j=>j.opening),order:current.order,
    journeyIds:journeys.map(j=>j.jobId),planId:current.planId,revision:current.revision,hash,stage:current.stage,state,
    time:Object.fromEntries(Object.entries(times).map(([k,e])=>[k,e?.at??null])),
    // Do not count a ready route as a verified entry. Legacy waitMs still measures D→T.
    entryWaitMs:D&&entered&&finite(distance)?(distance<=0?0:dt(D,entered,'demand-to-entry')):null,
    entryLowerBoundMs:D&&!entered?dt(D,cutoff,'unentered'):null,
    demandVia:D?.reason,demands:client.filter(m=>m.kind==='departureDemand').length,waitMs:wait,
    netWaitMs:finite(distance)&&finite(gateOffset)?round(Math.max(0,distance-Math.max(0,gateOffset))):null,
    observedWaitMs:stalled?dt(D,cutoff,'unresolved'):null,observationEnd:stalled?cutoff.at:null,
    voluntaryStayMs:finite(distance)?Math.max(0,-distance):null,
    routeToEntryMs:dt(T,entered,'route-to-entry'),entryToActionMs:dt(entered,acted,'arrival-to-action'),
    enteredToResolvedMs:dt(entered,resolved,'entry-to-resolution'),
    screenMs:timeInScene(entered,resolved,errors),
    serviceMs:dt(accepted,T,'choice-to-ready'),
    afterFactsMs:dt(localReady,T,'binding-ready-to-path'),
    afterPreparationMs:dt(ready??prep,T,'preparation-to-path'),
    bindMs:dt(begin,bound,'binding'),downloadMs:dt(publication,forHash('packageLoaded'),'package'),
    authoredMs:dt(S('authoring'),ready??publication,'author-to-package'),
    preparedAtDemand:finite(through)?through>=0:null,readyAtDemand:wait===null?null:wait===0,
    prepared:!!prep,privatePath:!!(current.planId||prep),screened,entered:!!entered,interrupted,everFailed:!!failure,
    delivery:!!(publication&&T&&times.activated&&times.packageLoaded&&times.safeToActivate),
    requests:journeys.map(j=>({jobId:j.jobId,requestId:j.requestId,unitId:j.unitId,attempts:j.attempts.length,stage:j.stage})),
    interruptions:client.filter(m=>['interrupted','resumed','loadFailed'].includes(m.kind)).map(({at,kind,reason})=>({at,kind,reason})),
    hands:client.filter(m=>m.kind==='operation'&&m.activity&&matches(m)).map(m=>m.activity),errors};
}

export function summarizeWait(rows){
  const demand=rows.filter(r=>r.demands),stat=prop=>distribution(demand.map(r=>r[prop]));
  return {targets:rows.length,demand:demand.length,noDemand:rows.length-demand.length,
    repeatedButtons:sum(demand.map(r=>r.demands-1)),
    failed:demand.filter(r=>['failed','loadFailed'].includes(r.state)).length,
    interrupted:demand.filter(r=>r.state==='interrupted').length,interruptedAtLeastOnce:rows.filter(r=>r.interrupted).length,
    failuresIncludingRecovered:rows.filter(r=>r.everFailed).length,
    changed:demand.filter(r=>r.state==='changed').length,pending:demand.filter(r=>r.state==='pending').length,
    unknownClock:demand.filter(r=>r.state==='playable'&&r.waitMs===null).length,
    coverage:{denominator:demand.length,privateAtDemand:demand.filter(r=>r.preparedAtDemand).length,
      privateNotVerified:demand.filter(r=>r.privatePath&&r.preparedAtDemand===null).length,
      direct:demand.filter(r=>!r.privatePath).length,pathAtDemand:demand.filter(r=>r.readyAtDemand).length},
    waitMs:stat('waitMs'),gateAdjustedWaitMs:stat('netWaitMs'),censoredMs:distribution(demand.map(r=>r.observedWaitMs).filter(finite)),
    voluntaryStayMs:stat('voluntaryStayMs'),toFirstActionMs:stat('entryToActionMs'),entryToEndMs:stat('enteredToResolvedMs')};
}

function resourceAccount(trace,used) {
  const ledger=unique(trace.calls,c=>c.id),calls=ledger.filter(c=>c.stage!=='not_submitted');
  const jobs=new Map(trace.jobs.map(j=>[j.jobId,j]));
  const count=used.length,adopted=new Set(used.flatMap(r=>r.journeyIds));
  const artifacts=new Set(trace.jobs.filter(j=>adopted.has(j.jobId)).flatMap(j=>j.attempts
    .flatMap(a=>[a.artifact?.sha256,a.artifact?.parentArtifactHash])).filter(Boolean));
  const fate=c=>{
    const j=jobs.get(c.jobId);
    if(c.purpose==='prepare')return 'warmup';
    if(!j)return 'unknown';
    if(j.attempts.some(a=>artifacts.has(a.artifact?.sha256))&&!adopted.has(j.jobId))return 'reused';
    if(!adopted.has(j.jobId)&&(dropped.has(j.stage)||
      badStages.has(j.stage)&&j.retainedDraft===false))return 'discarded';
    if(!adopted.has(j.jobId)&&badStages.has(j.stage))return 'failed_retained';
    if(!adopted.has(j.jobId))return 'undecided';
    return 'delivery';
  };
  const unit=(measure)=>{
    const pairs=calls.map(c=>[fate(c),measure(c)]).filter(([,n])=>finite(n)&&n>=0);
    const part=t=>sum(pairs.filter(([kind])=>kind===t).map(([,v])=>v));
    const total=sum(pairs.map(([,n])=>n)),discarded=part('discarded'),failed=part('failed_retained');
    const undecided=part('undecided')+part('unknown')+failed;
    const missing=calls.length-pairs.length;
    return {observed:pairs.length?total:null,reported:pairs.length,missing,discarded,failedRetained:failed,
      unusedAtCutoff:discarded+undecided,reused:part('reused'),warmup:part('warmup'),undecided,
      discardedFraction:total&&!missing&&!undecided?discarded/total:null,knownDiscardedFraction:total?discarded/total:null,
      perPlayable:count&&pairs.length&&!missing?round(total/count):null};
  };
  const tokens=Object.fromEntries(['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens'].map(k=>[k,unit(c=>c.usage?.[k])]));
  return {ledgerEntries:ledger.length,notSubmitted:ledger.length-calls.length,calls:unit(()=>1),authorMs:unit(c=>c.ended-c.started),tokens,
    authorFailures:calls.filter(c=>c.stage!=='completed').map(c=>({id:c.id,stage:c.stage})),
    byPurpose:Object.fromEntries([...new Set(calls.map(c=>c.purpose))].map(p=>{
      const group=calls.filter(c=>c.purpose===p);
      return [p,{count:group.length,ms:distribution(group.map(c=>c.ended>=c.started?c.ended-c.started:null))}];
    })),fates:calls.map(c=>({id:c.id,result:fate(c)}))};
}

export function analyze(trace) {
  const marks=unique(trace.marks,m=>[m.worldId,m.branchId,m.run,m.seq].join('/')).sort(byTime);
  const jobs=[...trace.jobs].sort((a,b)=>a.events[0]?.at-b.events[0]?.at);
  const keys=new Set([...jobs,...marks.filter(m=>choices.has(m.kind))].filter(r=>r.order).map(axis));
  const rows=[...keys].map(k=>summarizeRow(k,trace,marks,jobs));
  const adopted=unique(rows.filter(r=>r.delivery&&r.hash),r=>r.hash);
  const plans=unique(trace.plans,p=>p.id).map(p=>{
    if(p.result!=='activated')return {...p,verified:false};
    const job=jobs.find(j=>j.jobId===p.jobId&&sameWorld(j,p)&&j.hash===p.hash);
    return {...p,verified:!!job&&adopted.some(r=>r.hash===p.hash)&&job.events.some(e=>
      e.kind==='upcoming_binding_checked' && e.coastUse?.id===p.id && !!p.componentHash && e.coastUse.componentHash===p.componentHash)};
  });
  const privateChecks=unique(rows.flatMap(r=>r.screened),s=>s.hash);
  const errors=[...trace.errors,...rows.flatMap(r=>r.errors.map(e=>({...e,key:r.key})))];
  const clocks=[...marks,...jobs.flatMap(j=>j.events)].filter(e=>!withinClock(e)).map(e=>({at:e.at,kind:e.kind,who:e.run??e.processRunId}));
  const events=jobs.flatMap(j=>j.events);
  const stages=jobs.flatMap(j=>j.spans??[]).filter(s=>s.type==='end');
  return {version:1,until:trace.until,quantiles:'nearest rank, ceil(n*p)',rows,
    all:summarizeWait(rows),opening:summarizeWait(rows.filter(r=>r.opening)),subsequent:summarizeWait(rows.filter(r=>!r.opening)),
    screenMs:Object.fromEntries([...activities,'foregroundPlay','focused','outside'].map(k=>[k,distribution(rows.filter(r=>r.entered).map(r=>r.screenMs?.[k]))])),
    operations:{manual:sum(rows.map(r=>r.hands.filter(h=>h.handsOn&&h.mode==='manual').length)),
      reply:sum(rows.map(r=>r.hands.filter(h=>h.kind==='reply').length)),
      unknown:sum(rows.map(r=>r.hands.filter(h=>h.mode==='unknown').length)),
      assisted:sum(rows.map(r=>r.hands.filter(h=>h.mode==='assisted').length)),
      skipped:sum(rows.map(r=>r.hands.filter(h=>h.mode==='skipped').length))},
    clocks:{browserRuns:new Set(marks.map(e=>e.run)).size,serverRuns:new Set(events.map(e=>e.processRunId).filter(Boolean)).size,
      redeliveries:trace.marks.length-marks.length,drift:clocks,errors},
    delivered:adopted.length,neverEntered:adopted.filter(r=>!r.entered).map(r=>r.hash),
    privateChecks:{inspected:privateChecks.length,compatible:privateChecks.filter(s=>s.result==='compatible').length,
      deferred:privateChecks.filter(s=>s.deferrals).length,conflicts:privateChecks.filter(s=>s.result==='conflict').length,
      unresolved:privateChecks.filter(s=>s.result==='unknown').length},
    blueprints:{finalized:plans.filter(p=>p.result!=='open').length,reused:plans.filter(p=>p.verified).length,
      pending:plans.filter(p=>p.result==='open').length,records:plans},
    costs:resourceAccount(trace,adopted),worldCosts:worldCosts(rows,trace),
    stageDurations:Object.fromEntries([...new Set(stages.map(s=>s.stage))].map(k=>[k,distribution(stages.filter(s=>s.stage===k).map(s=>s.durationMs))])),
    phases:Object.fromEntries([...new Set(jobs.flatMap(j=>Object.keys(j.phases??{})))].map(k=>[k,distribution(jobs.map(j=>j.phases[k]).filter(finite))])),
    activeMs:sum(jobs.map(j=>j.events.at(-1)?.activeMs??0)),
    localRepairs:events.filter(e=>e.kind==='local_repair').length,
    retries:events.filter(e=>e.kind==='repair_selected').map(e=>({jobId:e.jobId,at:e.at,mode:e.mode}))};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [source,output]=process.argv.slice(2);
  if(!source)throw Error('请指定试玩记录目录，或已去掉私人信息的计时样本文件。');
  const json=source.endsWith('.json');
  const data=json?JSON.parse(await readFile(source,'utf8')):await readTrace(source);
  const base=output??(json?path.dirname(source):source),result=analyze(data);
  if(!json)await writeFile(path.join(base,'计时样本.json'),JSON.stringify(data,null,2));
  await writeFile(path.join(base,'连续性.json'),JSON.stringify(result,null,2));
  console.log('交付',result.delivered,'明确出发',result.all.demand,'未通路或无法对时',result.all.waitMs.missing,
    '已知等待毫秒',result.all.waitMs.values,'校时异常',result.clocks.drift.length+result.clocks.errors.length);
}
