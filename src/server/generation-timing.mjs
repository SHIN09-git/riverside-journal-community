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
  if(frontier && !frontier.victory && frontier.destination) {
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
