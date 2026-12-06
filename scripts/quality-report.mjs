import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {readQualityCases} from './quality-cases.mjs';
import {groupRequestJobs} from './request-lineage.mjs';

const stages=['accepted','validDraft','published','resourcesReady','activated','actuallyPlayable','entered',
  'caseSpecificActivity','caseSpecificPayoff','chapterOutcome','nextIntent'];
const measures=['calls','inputTokens','cachedInputTokens','outputTokens','reasoningTokens'];
const usageFields={inputTokens:'input_tokens',cachedInputTokens:'cached_input_tokens',outputTokens:'output_tokens',reasoningTokens:'reasoning_output_tokens'};
const hasProof=milestone=>milestone?.status==='observed' && milestone.proof!=null;
const recordedAt=run=>run.reviewedAt ?? run.endedAt ?? 0;
function countBy(values) {
  const counts=Object.create(null);
  for(const value of values) counts[value]=(counts[value] ?? 0)+1;
  return counts;
}

function cohortOf(run) {
  const {build,author,operation}=run;
  return {caseId:run.caseId,variant:run.variant ?? null,
    build:{commit:build?.commit ?? null,dirty:build?.dirty ?? null,buildId:build?.buildId ?? null,
      authorRuntimeRevision:build?.authorRuntimeRevision ?? null,assetCatalogHash:build?.assetCatalogHash ?? null,
      playerZipHash:build?.playerZipHash ?? null},
    authorKind:author?.kind ?? 'unknown',route:author?.route ?? null,requestedModel:author?.requestedModel ?? null,
    requestedEffort:author?.requestedEffort ?? null,operator:operation?.operator ?? 'unknown',
    sampleMode:operation?.sampleMode ?? null,pace:operation?.pace ?? null,continueAfterGap:operation?.continueAfterGap ?? null};
}

function collectRequestSnapshots(sources) {
  const worlds=new Map();
  for(const {source,run} of sources) for(const [index,request] of run.requests.entries()) {
    const target=request.target ?? run.target;
    const key=JSON.stringify(target?.worldId && target.branchId ? [target.worldId,target.branchId] : [run.sessionId ?? source,index]);
    if(!worlds.has(key)) worlds.set(key,[]);
    worlds.get(key).push({source,sessionId:run.sessionId,request,target,at:recordedAt(run),index});
  }
  return worlds;
}

function mergeRequests(sources) {
  const rows=[];
  for(const snapshots of collectRequestSnapshots(sources).values()) {
    snapshots.sort((a,b)=>a.at-b.at || a.source.localeCompare(b.source));
    const jobs=new Map();
    for(const snapshot of snapshots) {
      const {request}=snapshot;
      const readings=request.jobs?.length ? request.jobs : (request.jobIds ?? []).map(jobId=>({jobId,requestId:request.requestId}));
      snapshot.jobIds=readings.map(job=>job.jobId);
      if(!readings.length) {
        const key=JSON.stringify([snapshot.sessionId ?? snapshot.source,snapshot.index,request]);
        snapshot.jobIds.push(key);
        jobs.set(key,{jobId:key,requestId:request.requestId,placeholder:true});
      }
      for(const job of readings) {
        const previous=jobs.get(job.jobId);
        const attempts=new Map((previous?.attempts ?? []).map(attempt=>[attempt.attemptId ?? attempt.number,attempt]));
        for(const attempt of job.attempts ?? []) attempts.set(attempt.attemptId ?? attempt.number,attempt);
        jobs.set(job.jobId,{...previous,...job,requestId:job.requestId ?? previous?.requestId ?? null,attempts:[...attempts.values()]});
      }
    }
    for(const group of groupRequestJobs([...jobs.values()])) {
      const ids=new Set(group.jobs.map(job=>job.jobId));
      const members=snapshots.filter(snapshot=>snapshot.jobIds.some(id=>ids.has(id)) &&
        (!snapshot.request.requestId || snapshot.request.requestId===group.requestId));
      if(!members.length) continue;
      const last=members.at(-1).request;
      const milestones={...last.milestones};
      const compatible=members.filter(({request})=>request.contentHash===last.contentHash &&
        request.intent?.revision===last.intent?.revision);
      for(const stage of stages) if(!hasProof(milestones[stage]) && !['not_run','unknown'].includes(milestones[stage]?.status)) {
        const earlier=(stage==='accepted' ? members : compatible).findLast(member=>hasProof(member.request.milestones?.[stage]));
        if(earlier) milestones[stage]=earlier.request.milestones[stage];
      }
      const calls=new Map();
      for(const {source,sessionId,request} of members) for(const [index,call] of (request.cost?.records ?? []).entries()) {
        const id=call.id ?? JSON.stringify([sessionId ?? source,index,call]);
        const old=calls.get(id);
        if(old?.ended!=null && call.ended==null) continue;
        const usage=call.usage && old?.usage ? {...old.usage,...call.usage} : call.usage ?? old?.usage ?? null;
        calls.set(id,{...call,usage});
      }
      const records=[...calls.values()];
      const cost={...last.cost,records};
      if(records.length) {
        cost.calls=records.length;
        for(const [metric,field] of Object.entries(usageFields)) cost[metric]=records.every(call=>Number.isSafeInteger(call.usage?.[field])) ?
          records.reduce((total,call)=>total+call.usage[field],0) : null;
        cost.unknownUsage=cost.inputTokens==null || cost.outputTokens==null;
      }
      const realJobs=group.jobs.filter(job=>!job.placeholder);
      const chapterResult=last.chapterResult ?? compatible.findLast(member=>member.request.chapterResult)?.request.chapterResult ?? null;
      const confirmedPayoff=hasProof(milestones.accepted) && hasProof(milestones.entered) &&
        hasProof(milestones.caseSpecificPayoff) && hasProof(milestones.chapterOutcome) && chapterResult?.state==='completed' &&
        Boolean(last.contentHash) && ['entered','caseSpecificPayoff','chapterOutcome'].every(stage=>milestones[stage].contentHash===last.contentHash);
      const status=last.status==='fulfilled' && !confirmedPayoff ? 'unknown' : last.status ?? 'unknown';
      rows.push({...last,requestId:group.requestId,lineageJobId:group.identity==='retry_link'?group.lineageJobId:null,identity:group.identity,
        target:members.at(-1).target ?? null,jobIds:realJobs.map(job=>job.jobId),jobs:realJobs,milestones,chapterResult,status,cost,
        contentHashes:[...new Set(members.flatMap(member=>member.request.contentHashes ?? []))],
        failures:[...new Map(members.flatMap(member=>member.request.failures ?? []).map(failure=>[JSON.stringify(failure),failure])).values()],
        evidenceSources:members.map(({source,sessionId,index})=>({source,sessionId,requestIndex:index}))});
    }
  }
  return rows;
}

function countCohort(key,sources) {
  const requests=mergeRequests(sources);
  const knownRequests=requests.filter(request=>request.identity!=='unknown');
  const accepted=knownRequests.filter(request=>hasProof(request.milestones.accepted));
  const latestRuns=new Map(sources.map(({source,run})=>[run.sessionId ?? source,run]));
  const cost=Object.fromEntries(measures.map(metric=>{
    const values=requests.map(request=>request.cost?.[metric]).filter(Number.isFinite);
    const knownTotal=values.length ? values.reduce((sum,value)=>sum+value,0) : null;
    return [metric,{total:values.length===requests.length ? knownTotal : null,knownTotal,unknownRequests:requests.length-values.length}];
  }));
  return {...key,sessions:latestRuns.size,sessionStatuses:countBy([...latestRuns.values()].map(run=>run.results?.technicalStatus ?? 'unknown')),
    requests:requests.length,unknownRequestIdentity:requests.length-knownRequests.length,
    accepted:accepted.length,primaryAccepted:accepted.filter(request=>request.role==='primary').length,
    requestStatuses:countBy(requests.map(request=>request.status)),
    funnel:Object.fromEntries(stages.map(stage=>[stage,accepted.filter(request=>hasProof(request.milestones[stage])).length])),
    observedWithoutAcceptance:Object.fromEntries(stages.map(stage=>[stage,requests.filter(request=>
      !accepted.includes(request) && hasProof(request.milestones[stage])).length])), requestedCost:cost,requestDetails:requests};
}

export function summarizeQualityRuns(sources,manifest) {
  const runs=sources.slice().sort((a,b)=>recordedAt(a.run)-recordedAt(b.run) || a.source.localeCompare(b.source));
  const sessions=new Map();
  for(const {source,run} of runs) {
    if(run.schemaVersion!=='quality-run/v1' || !run.caseId || !Array.isArray(run.requests)) throw Error('质量运行记录格式无效：'+source);
    if(run.recordStatus==='not_run') continue;
    const cohort=cohortOf(run);
    const key=JSON.stringify([run.sessionId ?? source,cohort.caseId,cohort.variant,cohort.build,cohort.authorKind,cohort.route,cohort.operator]);
    if(!sessions.has(key)) sessions.set(key,[]);
    sessions.get(key).push({source,run});
  }
  const buckets=new Map();
  for(const snapshots of sessions.values()) {
    const {source,run}=snapshots.at(-1), cohort=cohortOf(run);
    const identified=cohort.build.buildId && cohort.build.authorRuntimeRevision && cohort.authorKind!=='unknown' && cohort.operator!=='unknown';
    const id=JSON.stringify([cohort,identified ? null : run.sessionId ?? source]);
    if(!buckets.has(id)) buckets.set(id,{cohort,sources:[]});
    buckets.get(id).sources.push(...snapshots);
  }
  const cases=new Map(manifest.cases.map(item=>[item.id,item.title]));
  for(const {run} of runs) if(!cases.has(run.caseId)) cases.set(run.caseId,run.caseId);
  const cohorts=[...buckets.values()].map(bucket=>countCohort(bucket.cohort,bucket.sources));
  return {schemaVersion:'quality-report/v1',baselineCommit:manifest.baselineCommit,externalModelCalls:0,
    cases:[...cases].map(([caseId,title])=>{
      const batches=cohorts.filter(cohort=>cohort.caseId===caseId);
      return {caseId,title,status:batches.length?'recorded':'not_run',cohorts:batches.length};
    }),cohorts,runs};
}

function qualityCSV(report) {
  const columns=['row','caseId','variant','session','buildId','authorRuntimeRevision','commit','authorKind','route','operator',
    'requestId','identity','worldId','branchId','role','status','chapterResult',...stages,
    'requestToActuallyPlayableMs','firstNeedToActuallyPlayableMs','forcedIdleDueToGenerationMs','unknownWait','planId','nextAuthorStartedAt','parentOutcomeAt','preparedAt','productiveOverlapMs','preparedResidenceMs','supplyGapMs','observedForcedWaitMs','sceneMeaningfulPlayMs',...measures,'source'];
  columns.push('scope','kit','routeChoices','rawElapsedMs','observedActivityMs','humanEvidence','outcomeEventId','designTarget','invalidatedCalls','invalidatedOutputTokens');
  const lines=[columns];
  for(const item of report.cases) if(item.status==='not_run') lines.push(columns.map(key=>({row:'case',...item})[key]));
  for(const {source,run} of report.runs) lines.push(columns.map(key=>({row:'session',...run,...run.build,session:run.sessionId,
    authorKind:run.author?.kind,route:run.author?.route,operator:run.operation?.operator,status:run.results?.technicalStatus,source})[key]));
  for(const {source,run} of report.runs) for(const plan of run.supply ?? []) lines.push(columns.map(key=>
    ({row:'reservation',caseId:run.caseId,session:run.sessionId,...run.build,...run.target,...plan,
      invalidatedCalls:plan.invalidatedWork?.calls,invalidatedOutputTokens:plan.invalidatedWork?.outputTokens,source})[key]));
  for(const {source,run} of report.runs) for(const route of run.sceneRoutes ?? []) lines.push(columns.map(key=>
    ({row:'scene_route',caseId:run.caseId,session:run.sessionId,...run.build,...route,kit:route.kit?.id,
      routeChoices:JSON.stringify(route.route),designTarget:route.designTarget?JSON.stringify(route.designTarget):null,source})[key]));
  for(const cohort of report.cohorts) for(const request of cohort.requestDetails) {
    const values={row:'request',...cohort,...cohort.build,...request,...request.target,...request.timing,...request.cost,
      ...Object.fromEntries(stages.map(stage=>[stage,request.milestones[stage]?.status ?? 'unknown'])),
      chapterResult:request.chapterResult?.state ?? null,session:request.evidenceSources.at(-1).sessionId,
      source:request.evidenceSources.map(evidence=>evidence.source).join(' | ')};
    lines.push(columns.map(key=>values[key]));
  }
  const cell=value=>value==null?'':'"'+String(value).replaceAll('"','""')+'"';
  return lines.map(line=>line.map(cell).join(',')).join('\n')+'\n';
}

function qualityMarkdown(report) {
  const clean=value=>String(value ?? 'unknown').replaceAll('|','\\|').replace(/[\r\n]+/g,' ');
  const states=counts=>Object.entries(counts).map(([status,count])=>`${status} ${count}`).join('、') || '—';
  const lines=['# 游玩质量基线','',`基准提交 ${report.baselineCommit}。生成这份报告只读取本地记录，外部模型调用为 0。游玩时的作者调用和用量按场次列在下文。`,
    '', '| 案例 | 状态 | 批次 |','| --- | --- | ---: |',
    ...report.cases.map(item=>`| ${clean(item.caseId+' '+item.title)} | ${item.status} | ${item.cohorts} |`)];
  for(const cohort of report.cohorts) {
    const calls=cohort.requestedCost.calls;
    lines.push('',`## ${clean(cohort.caseId)} · ${clean(cohort.authorKind)} · ${clean(cohort.operator)}`,'',
      `构建 ${clean(cohort.build.buildId)}，作者运行版本 ${clean(cohort.build.authorRuntimeRevision)}，作者渠道 ${clean(cohort.route)}。`,
      `记录 ${cohort.sessions} 个会话，${cohort.requests} 个请求记录。已确认受理 ${cohort.accepted} 个，请求身份未知 ${cohort.unknownRequestIdentity} 个。`,
      `会话状态 ${states(cohort.sessionStatuses)}。请求状态 ${states(cohort.requestStatuses)}。`,
      `已登记的作者调用合计 ${clean(calls.knownTotal)} 次。${calls.unknownRequests} 个请求的调用数未知。`,'',
      '| 阶段 | 已确认受理的请求 | 缺受理证据的请求 |','| --- | ---: | ---: |',
      ...stages.map(stage=>`| ${stage} | ${cohort.funnel[stage]} | ${cohort.observedWithoutAcceptance[stage]} |`));
  }
  for(const {run} of report.runs) {
    if(!run.supply?.length) continue;
    lines.push('',`## 下一站预约 · ${clean(run.caseId)} · ${clean(run.operation?.operator)}`,'',
      '| 请求 | 前章结束前已开工 | 实际交互与作者重叠（毫秒） | 私有稿驻留（毫秒） | 出发需求至可玩缺口（毫秒） | 已实际入图 |',
      '| --- | --- | ---: | ---: | ---: | --- |',...run.supply.map(p=>`| ${clean(p.requestId)} | ${clean(p.authorStartedBeforeParentOutcome)} | ${clean(p.productiveOverlapMs)} | ${clean(p.preparedResidenceMs)} | ${clean(p.supplyGapMs)} | ${p.firstEnteredAt==null?'未观察到':'是'} |`));
  }
  for(const {run} of report.runs) {
    if(!run.sceneRoutes?.length) continue;
    lines.push('',`## 实走路线 · ${clean(run.caseId)} · ${clean(run.operation?.operator)}`,'',
      '| 地点 | 交付范围 | 素材组合 | 选择次数 | 入场至结算（毫秒） | 真人有效时长（毫秒） |','| --- | --- | --- | ---: | ---: | ---: |',
      ...run.sceneRoutes.map(r=>`| ${clean(r.name)} | ${clean(r.scope)} | ${clean(r.kit?.id)} | ${r.route.length} | ${clean(r.rawElapsedMs)} | ${clean(r.sceneMeaningfulPlayMs)} |`));
  }
  return lines.join('\n')+'\n';
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const {values,positionals}=parseArgs({options:{out:{type:'string'}},allowPositionals:true});
    const output=path.resolve(values.out ?? 'output/quality');
    const sources=await Promise.all([...new Set(positionals.map(file=>path.resolve(file)))].map(async source=>
      ({source,run:JSON.parse(await readFile(source,'utf8'))})));
    const report=summarizeQualityRuns(sources,await readQualityCases());
    await mkdir(output,{recursive:true});
    await Promise.all([writeFile(path.join(output,'quality-report.json'),JSON.stringify(report,null,2)+'\n'),
      writeFile(path.join(output,'quality-report.csv'),'\uFEFF'+qualityCSV(report)),
      writeFile(path.join(output,'quality-report.md'),qualityMarkdown(report))]);
    console.log(path.join(output,'quality-report.md'));
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
