// Supplements (does not redefine) 0.12's route-to-ready metric. The ledger,
// not attempts or echoed deltas, is the only source for submitted token costs.
const finite=Number.isFinite;
const uniq=xs=>[...new Set(xs)];
const types=['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens'];
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const duration=(a,b)=>finite(a)&&finite(b)&&b>=a?b-a:null;
function stats(xs) {
  const n=xs.filter(finite).sort((a,b)=>a-b);
  return {n:n.length,unknown:xs.length-n.length,median:n[Math.ceil(n.length/2)-1]??null,worst:n.at(-1)??null};
}
function amount(xs) {
  const known=xs.filter(x=>finite(x)&&x>=0);
  return {reported:known.length,missing:xs.length-known.length,observed:known.length?sum(known):null,
    total:xs.length&&xs.length===known.length?sum(known):null};
}
export function phaseTimes(row,jobs,calls){
  // Raw inclusive timings can overlap. Report a separate, priority-independent
  // union of all known intervals; never sum the columns into "elapsed".
  const intervals=[],inc={};
  function note(name,a,b){
    if(duration(a,b)===null)return;
    (inc[name]??=[]).push([a,b]);intervals.push([a,b]);
  }
  const t=row.time??{};
  note('queue',t.queued,t.authorStarted);
  note('integration',t.bindingStarted,t.bindingChecked);
  note('loading',t.published,t.packageLoaded);
  note('activate',t.safeToActivate,t.activated);
  for(const j of jobs){
    let start;
    for(const event of j.events??[]){
      if(event.kind==='sync_started')start=event;
      if(event.kind==='sync_finished'){
        const from=finite(event.pureSyncMs)?event.at-event.pureSyncMs:
          start?.processRunId===event.processRunId?start?.at:undefined;
        note('pureSync',from,event.at);start=undefined;
      }
    }
    for(const s of j.spans??[]){
      if(s.type!=='end'||s.outcome==='aborted'||!finite(s.durationMs)||Math.abs(s.wallSkewMs??0)>150)continue;
      if(/validat|local|assembl|packag|compile|render|replay/.test(s.stage))note('local',s.at-s.durationMs,s.at);
      if(/publish|binding|integrat/.test(s.stage))note('integration',s.at-s.durationMs,s.at);
    }
    for(const a of j.attempts??[]){
      note('firstDelta',a.turnSubmitted??a.turnStarted,a.firstDelta);
      note('reviewFirstDelta',a.review?.turnSubmitted??a.review?.turnStarted,a.review?.firstDelta);
      // Bare host handoffs do not always have a provider ledger.
      if(!calls.some(c=>c.jobId===j.jobId)){
        note(/repair|patch/.test(a.kind)?'repair':'author',a.turnSubmitted??a.turnStarted,a.turnCompleted);
        note('review',a.review?.started,a.review?.ended);
      }
    }
  }
  for(const c of calls)if(['author','review','repair','prepare','tool'].includes(c.purpose))note(c.purpose,c.started,c.ended);
  function union(xs){
    let end=-Infinity,total=0;
    for(const [a,b] of [...xs].sort(([a],[b])=>a-b)){
      total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);
    }
    return xs.length?total:null;
  }
  const phases=['queue','firstDelta','author','pureSync','local','review','reviewFirstDelta','repair','integration','loading','activate','prepare','tool'];
  return {inclusiveMs:Object.fromEntries(phases.map(k=>[k,union(inc[k]??[])])),observedUnionMs:union(intervals),
    deliveryMs:row.serviceMs??duration(t.decision,t.playable),playerWaitMs:row.entryWaitMs??null,
    unenteredLowerBoundMs:row.entryLowerBoundMs??null};
}
function byPurpose(calls,purpose) {
  const cs=calls.filter(c=>c.purpose===purpose);
  return {calls:cs.length,promptBytes:amount(cs.map(c=>c.promptBytes)),separateSchemaBytes:amount(cs.map(c=>c.schemaBytes))};
}
function config(calls){
  const pick=fn=>uniq(calls.map(fn)).sort().join('+')||'unknown';
  return {model:pick(c=>c.modelReported??c.model??'unknown'),
    effort:pick(c=>c.effortConfirmed??(c.effortApplied?'applied:'+c.effortApplied:'unknown')),
    cache:pick(c=>!finite(c.usage?.cached_input_tokens)?'unknown':c.usage.cached_input_tokens?'hit':'miss')};
}
function perStop(row,jobs,calls) {
  const accounting=Object.fromEntries(['author','tool','review','repair','prepare'].map(k=>[k,byPurpose(calls,k)]));
  return {key:row.key,relation:row.relation??'unknown',...config(calls),state:row.state,entry:!!(row.delivery&&row.entered),
    everFailed:!!row.everFailed,accounting,promptBytes:amount(calls.map(c=>c.promptBytes)),
    time:phaseTimes(row,jobs,calls),tokens:Object.fromEntries(types.map(k=>[k,amount(calls.map(c=>c.usage?.[k]))]))};
}
export function grouped(stops){
  const groups=new Map();
  for(const r of stops){
    const k=JSON.stringify([r.relation,r.model,r.effort,r.cache]);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(r);
  }
  return [...groups.values()].map(xs=>{
    const {relation,model,effort,cache}=xs[0],entered=xs.filter(r=>r.entry).length;
    const perEntry=values=>entered&&values.every(finite)?sum(values)/entered:null;
    return {relation,model,effort,cache,n:xs.length,entered,deliveryRate:entered/xs.length,
      failed:xs.filter(x=>x.everFailed).length,notEntered:xs.filter(x=>!x.entry).length,
      waitMs:stats(xs.map(x=>x.time.playerWaitMs)),deliveryMs:stats(xs.map(x=>x.time.deliveryMs)),
      slowest:xs.filter(x=>finite(x.time.deliveryMs)).sort((a,b)=>b.time.deliveryMs-a.time.deliveryMs)[0]?.key??null,
      promptBytes:stats(xs.map(x=>x.promptBytes.total)),perEntryPromptBytes:perEntry(xs.map(x=>x.promptBytes.total)),
      perEntryTokens:Object.fromEntries(types.map(k=>[k,perEntry(xs.map(x=>x.tokens[k].total))]))};
  });
}
export function worldCosts(rows,trace) {
  const submitted=[...new Map(trace.calls.filter(c=>c.stage!=='not_submitted').map((c,i)=>[c.id??'no-id:'+i,c])).values()];
  const stops=rows.map(row=>{
    const ids=new Set(row.journeyIds);
    return perStop(row,trace.jobs.filter(j=>ids.has(j.jobId)),submitted.filter(c=>ids.has(c.jobId)));
  });
  const entered=stops.filter(r=>r.entry).length;
  const perEntry=values=>entered&&values.length&&values.every(finite)?sum(values)/entered:null;
  return {version:1,unit:'ms; UTF-8 text bytes (schemas sent separately shown apart); provider-reported tokens; inclusive phases overlap',
    caution:'Unknown is not zero. No cache inference from session IDs. Ledger totals include failed and unassigned calls.',
    stops,groups:grouped(stops),ledger:{calls:submitted.length,entered,
      perEntryPromptBytes:perEntry(submitted.map(c=>c.promptBytes)),
      perEntryTokens:Object.fromEntries(types.map(k=>[k,perEntry(submitted.map(c=>c.usage?.[k]))]))}};
}
