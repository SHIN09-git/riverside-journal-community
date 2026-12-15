// Measure author work through publication. Waiting for the player to open a gate is outside this interval.
export function generationTiming(jobs, mode, current) {
  if (current?.production) return measuredTiming(jobs,current);
  const samples = [];
  for (const job of jobs) {
    if (job === current || job.stage !== 'published' || job.source !== mode ||
        job.model !== current?.model || Boolean(job.request.story) !== Boolean(current?.request.story)) continue;
    const duration = job.times.published - job.times.started;
    if (Number.isFinite(duration) && duration > 0) samples.push({at:job.times.published,duration});
  }
  const recent = samples.sort((a,b)=>b.at-a.at).slice(0,12).map(x=>x.duration).sort((a,b)=>a-b);
  const result = {samples:recent.length};
  if (recent.length) {
    result.lowMs = recent[Math.floor((recent.length-1)*.2)];
    result.highMs = recent[Math.ceil((recent.length-1)*.8)];
  }
  if (mode === 'mock') result.mockWriteMs = Number(process.env.RIVERSIDE_MOCK_MS || 3500);
  return result;
}

function timingIdentity(job) {
  const p = job.production, config = job.request.authorConfig ?? {};
  const first = job.attempts?.find(attempt=>attempt.kind==='author') ?? job.attempts?.[0];
  const provider = first?.runIdentity ?? p.runIdentity ?? {};
  const effort = provider.effort ?? provider.effectiveEffort ?? {};
  const session = first?.sessionTurn == null ? 'unknown' : first.sessionTurn===1?'cold':'warm';
  return [job.source,provider.adapterId ?? null,provider.providerId ?? config.providerId ?? null,
    provider.endpointIdentity ?? config.endpointIdentity ?? null,provider.modelReported ?? job.model ?? config.model ?? null,
    effort.confirmed ?? provider.effortConfirmed ?? null,effort.applied ?? provider.effortApplied ?? null,
    effort.requested ?? provider.effortRequested ?? config.explicitEffort ?? null,p.budget.profile,
    job.request.journey?.kind ?? (job.request.story?'story':'activity'),session].join('|');
}

function measuredTiming(jobs,current) {
  const identity = timingIdentity(current);
  const observed = [...jobs].filter(job=>job!==current && job.production &&
    ['published','failed','timed_out','cancelled','superseded','interrupted','asset_gap','capability_gap','budget_exhausted'].includes(job.stage) &&
    timingIdentity(job)===identity).sort((a,b)=>b.times.submitted-a.times.submitted).slice(0,12);
  const success = observed.filter(job=>job.stage==='published' && job.times.published)
    .map(job=>job.production.budget.productionBudgetUsedMs-job.production.budget.unitStartedAtMs)
    .filter(duration=>Number.isFinite(duration) && duration>0).sort((a,b)=>a-b);
  const result = {samples:success.length,observations:observed.length,
    successRate:observed.length?success.length/observed.length:null,
    cancelled:observed.filter(job=>job.stage==='cancelled' || job.stage==='superseded').length,
    failed:observed.filter(job=>job.stage!=='published' && job.stage!=='cancelled' && job.stage!=='superseded').length};
  if (success.length>=5) {
    result.lowMs=success[Math.floor((success.length-1)*.2)];
    result.highMs=success[Math.ceil((success.length-1)*.8)];
  }
  if (current.source==='mock') result.mockWriteMs = Number(process.env.RIVERSIDE_MOCK_MS || 3500);
  return result;
}

// Ranges describe optional authored activities, not a required duration or a player deadline.
export function writingScope(world,trigger,timing) {
  const frontier=world.frontier;
  const promise=world.promises?.find(p=>['progress','deferred'].includes(p.state) && p.nextStep);
  let availableAction=null,estimatedMs=null;
  if(frontier && !frontier.victory&&!frontier.caravan && frontier.destination) {
    availableAction=frontier.sword?'护住村口，去断旗关查看守门人或军令':'看看停在村东的马车，再去找掌柜玛菈';
    estimatedMs=[30000,150000];
  } else if(promise) {
    availableAction=promise.nextStep;estimatedMs=[10000,60000];
  } else if(trigger?.kind==='clue_found' || trigger?.kind==='clues_compared') {
    availableAction='回看刚找到的证据和已有证词';estimatedMs=[5000,25000];
  }
  const slowerSample=timing.highMs ?? timing.mockWriteMs ?? null;
  if(world.availableActivities) {
    availableAction=world.availableActivities[0]?.action ?? null;
    if(!availableAction) estimatedMs=null;
  }
  const compact=slowerSample!=null && (!estimatedMs || slowerSample>estimatedMs[0]);
  return {availableAction,availableActivities:world.availableActivities ?? null,estimatedMs,
    estimateSource:estimatedMs?'设计参考，未经真人标定':null,slowerSampleMs:slowerSample,compact,
    ...(compact && {firstDelivery:'一处现成布局、一个主要人物、一项能亲手完成的活动，以及一个回访可见的结果。保留必要线索、对白和代价。'})};
}
import {randomUUID} from 'node:crypto';
import {appendFile,mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {generationClock as clock} from './generation-budget.mjs';

const timingFilename = 'stage-timing.jsonl';
export const processRunId = randomUUID();
const batches = new Map();
let spanNumber = 0;

// Timing is buffered separately from the production journal. It never holds up a draft or an offer.
function recordTiming(dir, row) {
  let batch = batches.get(dir);
  if (batch) { batch.push(row); return; }
  batch = [row];
  batches.set(dir,batch);
  setImmediate(async()=>{
    try {
      await mkdir(dir,{recursive:true});
      while (batch.length) {
        const data = '\n'+batch.splice(0).map(record=>JSON.stringify(record)).join('\n')+'\n';
        await appendFile(path.join(dir,timingFilename),data);
      }
    } catch (error) {
      console.warn('阶段计时无法保存。',error.code ?? error.message);
    } finally { batches.delete(dir); }
  });
}

const active = new Set();
let heartbeat, lastBeat;
const beatMs = 50;
function sampleEventLoop() {
  const now = performance.now(), delay = Math.max(0,now-lastBeat-beatMs);
  if (delay>10) for (const span of active) span.loopDelayMs = Math.max(span.loopDelayMs,delay);
  lastBeat = now;
}

const millis = value => Math.round(value*1000)/1000;
export const timingIdentityFor = job => ({processRunId,jobId:job.id,requestId:job.production.requestId,
  worldId:job.request?.target?.worldId,branchId:job.request?.target?.branchId,
  order:job.request?.upcoming?.selectedAtEventId??job.request?.journey?.intentEventId,
  planId:job.request?.upcoming?.planId,revision:job.request?.upcoming?.revision,
  chapter:job.request?.upcoming?.parentChapterRoot??job.request?.journey?.rootEventId,
  unitId:job.production.unitId,intentRevision:job.production.intentRevision,attemptId:job.attemptToken ?? job.attempts?.at(-1)?.token ?? null});

export function beginStageTiming(job, dir, stage, details = {}) {
  const tag = {...timingIdentityFor(job),spanId:++spanNumber,stage};
  const started = {at:clock.now(),tick:clock.monotonic(),cpu:process.cpuUsage()};
  const span = {loopDelayMs:0};
  active.add(span);
  if (!heartbeat) {
    lastBeat = performance.now();
    heartbeat = setInterval(sampleEventLoop,beatMs).unref();
  }
  recordTiming(dir,{...tag,type:'begin',at:started.at,tick:started.tick,details});
  const elapsed = () => millis(Math.max(0,clock.monotonic()-started.tick));
  return {
    point(name,details = {}) {
      recordTiming(dir,{...tag,type:'point',name,at:clock.now(),elapsedMs:elapsed(),details});
    },
    finish(outcome,details = {}) {
      const at = clock.now(), durationMs = elapsed(), cpu = process.cpuUsage(started.cpu);
      const loopDelayMs = millis(Math.max(span.loopDelayMs,performance.now()-lastBeat-beatMs));
      const wallSkewMs = millis(at-started.at-durationMs);
      active.delete(span);
      if (!active.size) { clearInterval(heartbeat); heartbeat = undefined; }
      recordTiming(dir,{...tag,type:'end',at,tick:clock.monotonic(),durationMs,outcome,details,wallSkewMs,loopDelayMs,
        processCpuMs:{user:cpu.user/1000,system:cpu.system/1000},
        anomalies:[...(Math.abs(wallSkewMs)>1000?['wall_clock_gap']:[]),...(loopDelayMs>1000?['possible_pause_or_event_loop_stall']:[])]});
    }
  };
}

export function recordTimingRestart(job,dir,previousStage) {
  recordTiming(dir,{...timingIdentityFor(job),type:'restart',at:clock.now(),previousStage});
}

export async function readStageTimings(dir) {
  const content = await readFile(path.join(dir,timingFilename),'utf8').catch(error=>{
    if (error.code==='ENOENT') return null;
    throw error;
  });
  if (content===null) return null;
  const spans = new Map(), restarts = [], damagedRecords = [];
  for (const [i,line] of content.split('\n').entries()) {
    if (!line) continue;
    let row;
    try { row = JSON.parse(line); } catch { damagedRecords.push(i+1); continue; }
    if (!row || typeof row!=='object') { damagedRecords.push(i+1); continue; }
    const {type,spanId,processRunId,at,details,...identity} = row;
    if (type==='restart') { restarts.push({processRunId,at,previousStage:row.previousStage}); continue; }
    const key = processRunId+':'+spanId;
    if (type==='begin') {
      spans.set(key,{...identity,spanId,processRunId,startedAt:at,endedAt:null,durationMs:null,
        outcome:'missing_end',details,points:[]});
      continue;
    }
    const span = spans.get(key);
    if (!span) { damagedRecords.push(i+1); continue; }
    if (type==='point') span.points.push({name:row.name,at,elapsedMs:row.elapsedMs,details});
    if (type==='end') Object.assign(span,{endedAt:at,durationMs:row.durationMs,outcome:row.outcome,endDetails:details,
      wallSkewMs:row.wallSkewMs,loopDelayMs:row.loopDelayMs,processCpuMs:row.processCpuMs,anomalies:row.anomalies});
  }
  return {spans:[...spans.values()].map(span=>({...span,
    interruptedByRestart:span.outcome==='missing_end' && restarts.some(restart=>restart.processRunId!==span.processRunId)})),
    restarts,damagedRecords};
}
