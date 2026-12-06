import {execFile} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs,promisify} from 'node:util';
import {caseEventsForJob,readPlayReport,requestReadings} from './play-report.mjs';
import {readQualityCases} from './quality-cases.mjs';
import {hasCaseEvidence,loadCasePackages,readCaseEvidence} from './quality-case-evidence.mjs';
import {archiveAuthorArtifacts} from './review-artifacts.mjs';

const exec=promisify(execFile);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const readJSON=async file=>JSON.parse(await readFile(file,'utf8'));
const writeJSON=(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n');
const absent=error=>{if(error.code==='ENOENT')return null;throw error;};
const sameBuild=(job,build)=>Boolean(build.buildId && build.authorRuntimeRevision && job.buildId===build.buildId &&
  job.authorRuntimeRevision===build.authorRuntimeRevision);
const milestone=(at,proof,job)=>proof==null?{status:'not_observed',at:null,proof:null}:
  {status:'observed',at:at ?? null,proof,jobId:job?.jobId ?? null,contentHash:job?.hash ?? null,intentRevision:job?.intentRevision ?? null};
const dimensions=['intent','agency','causality','guidance','pacing','continue_and_presentation'];
const technicalFailures=new Set(['failed','timed_out','rejected','capability_gap','asset_gap','budget_exhausted']);

export async function qualityBuild({root,health,baselineCommit,playerZip,installed=false}) {
  const git=async args=>(await exec('git',args,{cwd:root,windowsHide:true})).stdout.trim();
  const catalogDir=path.join(root,'content','presentation');
  const catalogs=await Promise.all(((await readdir(catalogDir).catch(absent)) ?? []).filter(name=>name.endsWith('.json')).sort()
    .map(async name=>({name,sha256:digest(await readFile(path.join(catalogDir,name)))})));
  const [commit,status]=installed ? [null,null] : await Promise.all([
    git(['rev-parse','HEAD']).catch(()=>null),git(['status','--porcelain','--untracked-files=normal']).catch(()=>null)
  ]);
  const assetCatalog=catalogs.find(item=>item.name==='adventure-v1.json');
  return {baselineCommit,commit,dirty:status===null ? null : status.length>0,buildId:health?.buildId ?? null,
    authorRuntimeRevision:health?.authorRuntimeRevision ?? null,assetCatalogVersion:assetCatalog?.name ?? null,
    assetCatalogHash:assetCatalog?.sha256 ?? null,presentationManifests:catalogs,
    playerZipHash:playerZip ? digest(await readFile(playerZip)) : null};
}

export function measureCost(records,externalModelCalls=null) {
  const tokens=field=>records.length && records.every(call=>Number.isSafeInteger(call.usage?.[field])) ?
    records.reduce((sum,call)=>sum+call.usage[field],0) : null;
  const inputTokens=tokens('input_tokens'), outputTokens=tokens('output_tokens');
  return {calls:records.length || externalModelCalls,externalModelCalls,inputTokens,outputTokens,
    cachedInputTokens:tokens('cached_input_tokens'),reasoningTokens:tokens('reasoning_output_tokens'),
    unknownUsage:records.length ? inputTokens==null || outputTokens==null : externalModelCalls===0?false:null,
    source:records.length?'author_usage_ledger':externalModelCalls===0?'local_author':null,records};
}

function requestStatus(last,events,chapter,payoff,accepted,arrival) {
  if(last.stage==='superseded') return events.some(event=>event.reason==='changed_intent')?'changed_intent':'superseded';
  if(last.stage==='cancelled' || last.deliveryState==='declined' || last.production?.stop?.reason==='cancel') return 'cancelled';
  if(technicalFailures.has(last.stage)) return 'technical_failure';
  if(chapter?.state==='abandoned') return 'abandoned';
  if(chapter?.state==='failed') return 'chapter_failed';
  if(chapter?.state==='completed') return payoff && accepted && arrival ? 'fulfilled' : 'chapter_completed';
  if(['queued','running','validating','publishing','replanning','repairing'].includes(last.stage)) return 'in_progress';
  if(['suspended','interrupted'].includes(last.stage)) return 'interrupted';
  return 'not_observed';
}

function checkAccepted(event,job) {
  return event.kind==='accepted' && event.jobId===job.jobId && event.requestId===job.requestId &&
    event.intentRevision===job.intentRevision;
}

function readPerformanceChoice(evidence,job,chapter) {
  if(evidence?.schemaVersion!=='quality-performance/v1' || !job.hash || !Number.isFinite(job.arrival?.at)) return null;
  const isLocal=frame=>frame?.status==='sampled' && frame.regionId===job.regionId && frame.contentHash===job.hash &&
    frame.target?.worldId===job.target.worldId && frame.target?.branchId===job.target.branchId &&
    Number.isFinite(frame.at) && frame.at>=job.arrival.at && Number.isSafeInteger(frame.eventSeq);
  for(const action of (evidence.choices ?? []).slice().reverse()) {
    const {before,after,nodeId,option}=action;
    if(action.contentHash!==job.hash || action.regionId!==job.regionId || action.intentEventId!==job.intentEventId ||
        !isLocal(before) || !isLocal(after) || action.actionId!==`event:${job.regionId}:${nodeId}:${option}:${job.hash}`) continue;
    const choice=job.choices?.find(event=>event.nodeId===nodeId && event.option===option &&
      event.sequence>before.eventSeq && event.sequence<=after.eventSeq && event.at>=before.at && event.at<=after.at);
    if(!choice) continue;
    const basis=after.playingEvidence ? after : before;
    if(!['matched_audio_output','fixture_readout'].includes(basis.playingEvidence)) continue;
    const ending=chapter?.state==='completed' && choice.terminal && chapter.causeEventIds.includes(choice.id) &&
      before.chapterResult===null && after.chapterResult?.eventId===chapter.id && after.chapterResult.state==='completed';
    return {at:basis.at,source:'quality-performance.json',kind:basis.playingEvidence,
      observed:before===basis?'before_choice':'after_choice',nodeId,option,choiceEventId:choice.id,
      chapterTransitionId:ending?chapter.id:null};
  }
  return null;
}

export function qualityRequests({report,jobEvents,caseId,build,startedAt,startSave,installedStages,externalModelCalls,performanceEvidence,caseCapture}) {
  if(!report || report.build!==build.buildId) return [];
  const handoffs=new Map(report.handoffs.map(row=>[row.jobId,row]));
  const intents=new Map(report.journeyIntents.map(event=>[event.id,event]));
  const jobs=report.jobs.filter(job=>sameBuild(job,build) && (job.journeyKind || job.intentEventId));
  const byId=new Map(jobs.map(job=>[job.jobId,job]));
  const startIntent=startSave?.chapters?.at(-1);
  const resumedIntent=startIntent?.result ? null : startIntent?.intentEventId ?? startSave?.whitebriar?.destination?.eventId;
  const scopeJobs=new Set(Object.values(installedStages ?? {}).map(stage=>stage?.jobId).filter(Boolean));
  const selected=requestReadings(jobs,[...handoffs.values()]).filter(row=>row.jobIds.some(id=>{
    const job=byId.get(id), intent=intents.get(job.intentEventId);
    return scopeJobs.has(id) || job.intentEventId && job.intentEventId===resumedIntent ||
      Number.isFinite(startedAt) && job.times.planStarted>=startedAt ||
      intent && Number.isFinite(startSave?.eventSeq) && intent.sequence>startSave.eventSeq;
  }));
  const rows=selected.map((row,index)=>{
    const lineage=row.jobIds.map(id=>byId.get(id)), first=lineage[0], last=lineage.at(-1);
    const provesChapter=(result,job)=>result.rootEventId===job.chapterId &&
      (result.state==='abandoned' ? result.causeEventIds.includes(job.intentEventId) :
        job.hash && job.regionId===result.regionId && job.outcomes.some(event=>result.causeEventIds.includes(event.id)));
    const chapter=report.chapterResults.findLast(result=>lineage.some(job=>provesChapter(result,job)));
    const final=lineage.findLast(job=>chapter && provesChapter(chapter,job) && job.hash) ??
      lineage.findLast(job=>job.arrival && job.hash) ?? lineage.findLast(job=>job.hash) ?? last;
    const intent=intents.get(final.intentEventId) ?? intents.get(first.intentEventId);
    const receipt=lineage.flatMap(job=>(jobEvents[job.jobId] ?? []).filter(event=>checkAccepted(event,job)))[0];
    const delivery=handoffs.get(final.jobId);
    const fromInstall=stage=>{
      const proof=installedStages?.[stage];
      return proof?.requestId===row.requestId && proof?.intentEventId===final.intentEventId && proof?.contentHash===final.hash ? proof : null;
    };
    const operations=final.fixtureActions ?? [];
    const concert=caseId==='S-01' || caseId==='O-04';
    const afterEntry=event=>Number.isFinite(final.arrival?.at) && Number.isFinite(event.at) && event.at>=final.arrival.at;
    const stageChange=(event,before,after)=>event.receipt.transitions.some(change=>
      change.fixtureId===event.receipt.targetId && change.before===before && change.after===after);
    const finish=concert && operations.find(event=>afterEntry(event) && event.receipt.operation==='rest-stage' &&
      stageChange(event,'playing','resting'));
    const start=concert && operations.find(event=>afterEntry(event) && event.receipt.operation==='start-performance' &&
      stageChange(event,'resting','playing') && (!finish || event.at<=finish.at && event.receipt.targetId===finish.receipt.targetId));
    // A stage that was already playing also proves the performance when the player ends it.
    const performance=concert ? readPerformanceChoice(performanceEvidence,final,chapter) : null;
    const localCase=readCaseEvidence(caseId,final,chapter,caseCapture);
    const activity=start || finish || performance || fromInstall('wishFulfilled') || localCase?.activity;
    const payoff=finish || fromInstall('wishFulfilled') || localCase?.payoff;
    const stopped=last.production?.stop ?? null;
    const stopConfirmed=stopped?.providerStopped===true || stopped?.state==='confirmed_stopped' && last.author!=='host';
    const calls=report.cost.records.filter(call=>row.jobIds.includes(call.jobId));
    return {requestId:row.requestId,lineageJobId:row.lineageJobId,identity:row.identity,target:row.target,
      role:caseId==='M-01'?'chapter':index===0?'primary':'followup',
      status:requestStatus(last,jobEvents[last.jobId] ?? [],chapter,concert && payoff,receipt,final.arrival),
      intent:{verbatim:intent?.words ?? null,eventId:intent?.id ?? final.intentEventId,revision:final.intentRevision,acceptedAt:receipt?.at ?? null},
      jobIds:row.jobIds,jobs:lineage.map(job=>({jobId:job.jobId,requestId:job.requestId,previousJobId:job.previousJobId,
        contentHash:job.hash,intentRevision:job.intentRevision,stage:job.stage,error:job.error,attempts:job.attempts})),
      contentHashes:[...new Set(lineage.map(job=>job.hash).filter(Boolean))],contentHash:final.hash,
      milestones:{accepted:milestone(receipt?.at,receipt,byId.get(receipt?.jobId)),
        validDraft:milestone(final.times.validated,final.times.validated==null?null:'playReport.jobs.times.validated',final),
        published:milestone(final.times.offered,final.times.offered==null?null:'playReport.jobs.times.offered',final),
        resourcesReady:milestone(final.times.clientReady,final.times.clientReady==null?null:'playReport.jobs.times.clientReady',final),
        activated:milestone(final.activation?.at,final.activation,final),
        actuallyPlayable:milestone(delivery?.actuallyPlayableAt,delivery?.actuallyPlayableAt==null?null:'playReport.handoffs.actuallyPlayableAt',final),
        entered:milestone(final.arrival?.at,final.arrival,final),
        caseSpecificActivity:milestone(activity?.at,activity || null,final),caseSpecificPayoff:milestone(payoff?.at,payoff || null,final),
        chapterOutcome:milestone(chapter?.at,chapter,final), nextIntent:milestone(null,null)},
      chapterResult:chapter ?? null,...(performance && {performance}),...(localCase && {caseEvidence:localCase.trace}),cancellation:stopped && {reason:stopped.reason,
        scope:stopped.scope ?? (stopConfirmed?'provider_stop_confirmed':stopped.reason==='cancel' || stopped.state==='local_delivery_revoked'?'local_delivery_revoked':null),
        providerStopped:stopped.providerStopped ?? (stopConfirmed?true:'unknown'),receipt:stopped},
      failures:lineage.filter(job=>job.error || technicalFailures.has(job.stage))
        .map(job=>({jobId:job.jobId,stage:job.stage,reason:job.error})),
      timing:{requestToActuallyPlayableMs:delivery?.actuallyPlayableAt==null || row.requestedAt==null ? null :
        Math.max(0,delivery.actuallyPlayableAt-row.requestedAt),
        firstNeedToActuallyPlayableMs:delivery?.actuallyPlayableAt==null || delivery.playerFirstWantedNextAt==null ? null :
        Math.max(0,delivery.actuallyPlayableAt-delivery.playerFirstWantedNextAt),
        productionBudgetUsedMs:row.productionBudgetUsedMs,confirmedWaitMs:row.confirmedWaitMs,
        forcedIdleDueToGenerationMs:delivery?.forcedIdleDueToGenerationMs ?? null,
        unknownWait:row.unknownWait,explicitWaitWindows:lineage.flatMap(job=>handoffs.get(job.jobId)?.explicitWaitWindows ?? [])},
      cost:measureCost(calls,externalModelCalls===0 ? 0 : calls.length || null)};
  });
  for(const row of rows) {
    if(!row.chapterResult) continue;
    const next=rows.find(candidate=>candidate.requestId && candidate.requestId!==row.requestId &&
      candidate.milestones.accepted.status==='observed' &&
      intents.get(candidate.intent.eventId)?.causeEventIds.includes(row.chapterResult.id));
    if(next) row.milestones.nextIntent=milestone(next.intent.acceptedAt,{requestId:next.requestId,
      eventId:next.intent.eventId,causedBy:row.chapterResult.id,contentHash:next.contentHash});
  }
  return rows;
}

export async function reassessQualityCase(sourceFile,outputFile) {
  const file=path.resolve(sourceFile), art=path.dirname(file), bytes=await readFile(file), record=JSON.parse(bytes);
  if(record.schemaVersion!=='quality-run/v1' || !hasCaseEvidence(record.caseId)) throw Error('只可离线复判 S-02 或 S-03 的质量运行记录。');
  const [play,raw,endSave]=await Promise.all([
    record.evidence.playReportPath ? readJSON(path.join(art,record.evidence.playReportPath)).catch(absent) : null,
    readJSON(path.join(art,record.evidence.acceptedEventsPath ?? '原始交接.json')).catch(absent),
    record.evidence.endSavePath ? readJSON(path.join(art,record.evidence.endSavePath)).catch(absent) : null
  ]);
  const targetMatches=target=>!!target && target.worldId===record.target?.worldId && target.branchId===record.target?.branchId;
  const events=raw?.buildId===record.build.buildId && targetMatches(raw.target) && Array.isArray(raw.batches) ? raw.batches.flatMap(batch=>
    batch.events.map(event=>({...event,acceptedAt:batch.receivedAt}))) : [];
  const jobs=play?.build===record.build.buildId && targetMatches(play.target) ? play.jobs.filter(job=>sameBuild(job,record.build)) : [];
  const candidates=jobs.map(job=>({...job,caseEvents:job.caseEvents ?? caseEventsForJob(job,events)}));
  const packages=await loadCasePackages(candidates,path.join(art,'实际接入内容'));
  const requests=record.requests.map(request=>{
    const job=candidates.findLast(job=>job.hash && job.hash===request.contentHash && request.jobIds.includes(job.jobId));
    const chapter=job && request.chapterResult?.rootEventId===job.chapterId && request.chapterResult?.regionId===job.regionId ? request.chapterResult : null;
    const candidate=job ?? {target:request.target,hash:null,regionId:null};
    const found=readCaseEvidence(record.caseId,candidate,chapter,{packages,endSave});
    return {...request,caseEvidence:found.trace,milestones:{...request.milestones,
      caseSpecificActivity:found.activity ? milestone(found.activity.at,found.activity,candidate) : request.milestones.caseSpecificActivity,
      caseSpecificPayoff:found.payoff ? milestone(found.payoff.at,found.payoff,candidate) : request.milestones.caseSpecificPayoff}};
  });
  const updated={...record,requests,reviewedAt:Date.now(),reassessment:{sourceRecord:file,sourceSha256:digest(bytes),externalModelCalls:0,
    reviewScope:'archived_game_evidence'}};
  await writeFile(outputFile,JSON.stringify(updated,null,2)+'\n',{flag:'wx'});
  return outputFile;
}

export async function writeQualityRun({art,root,runtime,qualityCase,health,build:capturedBuild,mode,kind,startedAt,endedAt=Date.now(),sessionId=randomUUID(),
    startSave,endSave,browser,viewport,routeSource,routeReport='实机路线.json',error,pace,continueAfterGap=false,
    sampleMode='natural',installedStages,playerZip,requestedModel=null,requestedEffort=null,recordedEnvironment,audioSettings}) {
  const reasons={};
  const installed=kind==='fixed_fixture' && Boolean(installedStages);
  const externalModelCalls=['mock','fixed_fixture','archive_replay'].includes(kind)?0:null;
  const build=capturedBuild ?? await qualityBuild({root,health,baselineCommit:qualityCase.baselineCommit,playerZip,installed});
  if(!build.commit || build.dirty==null) reasons.git=installed?'安装目录没有对应的 Git 元数据。':'未取得 Git 版本。';
  if(!build.buildId || !build.authorRuntimeRevision) reasons.build='未读到后台健康检查的构建标识。';
  if(!build.assetCatalogHash) reasons.assetCatalog='未读取此运行目录的资源清单。';
  if(!build.playerZipHash) reasons.playerZip=installed?'未关联安装时使用的 ZIP。':'此次运行从源码启动。';
  if(!browser || !viewport) reasons.browser='浏览器或视口未能采集。';
  const environment=installed ? {os:recordedEnvironment?.os ?? null,node:recordedEnvironment?.node ?? null} :
    {os:{platform:os.platform(),release:os.release(),arch:os.arch()},node:process.version};
  if(!environment.os || !environment.node) reasons.process='安装包测试回执未记录 Node 或操作系统。';
  if(!audioSettings) reasons.audioSettings='未采集此浏览器的完整音频设置。';
  await mkdir(art,{recursive:true});
  const savePath=async (name,save)=>{
    if(!save) return null;
    await writeJSON(path.join(art,name),save);
    return name;
  };
  const sameTarget=endSave ?? startSave;
  const target=sameTarget?.worldId && sameTarget?.branchId?{worldId:sameTarget.worldId,branchId:sameTarget.branchId}:null;
  let report=null;
  const observed=await readJSON(path.join(art,'lookahead-observations.json')).catch(absent);
  if(target) report=await readPlayReport(runtime,target,observed).catch(e=>{reasons.playReport=e.message;return null;});
  else reasons.playReport='没有可定位世界和分支的存档。';
  if(report && report.build!==build.buildId) reasons.playReport='观察分支的客户端构建与本次后台构建不同。';
  const jobEvents={}, artifacts=[];
  for(const job of report?.jobs ?? []) {
    const jobDir=path.join(runtime,'journeys',job.jobId);
    const relative=path.join('稿件',job.jobId);
    const destination=path.join(art,relative);
    const files=await archiveAuthorArtifacts(jobDir,destination).catch(absent) ?? [];
    for(const name of ['state.json','events.jsonl']) {
      const bytes=await readFile(path.join(jobDir,name)).catch(absent);
      if(!bytes) continue;
      await mkdir(destination,{recursive:true});
      await writeFile(path.join(destination,name),bytes);
      files.push({path:name,bytes:bytes.length,sha256:digest(bytes)});
      if(name==='events.jsonl') {
        jobEvents[job.jobId]=[];
        for(const line of bytes.toString('utf8').trim().split('\n').filter(Boolean)) {
          try {
            const {event}=JSON.parse(line);
            if(event) jobEvents[job.jobId].push(event);
          } catch { (reasons.incompleteJobLogs ??= []).push(job.jobId);break; }
        }
      }
    }
    artifacts.push({jobId:job.jobId,requestId:job.requestId,contentHash:job.hash,directory:relative.split(path.sep).join('/'),files});
  }
  const playReportPath=report?'quality-play-report.json':null;
  if(playReportPath) await writeJSON(path.join(art,playReportPath),report);
  const artifactIndexPath='quality-artifact-index.json';
  await writeJSON(path.join(art,artifactIndexPath),{target,artifacts});
  const performanceEvidence=qualityCase.id==='S-01' ? await readJSON(path.join(art,'quality-performance.json')).catch(error=>{
    reasons.performance=error.code==='ENOENT'?'此场次没有采集演出观察。':error.message;
    return null;
  }) : null;
  const rawEvents='原始交接.json';
  const acceptedEventsPath=hasCaseEvidence(qualityCase.id) ? await readFile(path.join(art,rawEvents)).then(()=>rawEvents).catch(absent) : null;
  const caseCapture=hasCaseEvidence(qualityCase.id) && {endSave,packages:await loadCasePackages(
    (report?.jobs ?? []).filter(job=>sameBuild(job,build)),path.join(runtime,'packages'))};
  const requests=qualityRequests({report,jobEvents,caseId:qualityCase.id,build,startedAt,startSave,installedStages,externalModelCalls,performanceEvidence,caseCapture});
  const expressed=(report?.journeyIntents ?? []).find(event=>Number.isFinite(startSave?.eventSeq) && event.sequence>startSave.eventSeq);
  const intent=requests[0]?.intent ?? {verbatim:expressed?.words ?? null,eventId:expressed?.id ?? null,revision:null,acceptedAt:null};
  const ids=new Set(requests.flatMap(request=>request.jobIds));
  const calls=(report?.cost.records ?? []).filter(call=>ids.has(call.jobId));
  const identities=[...new Map([
    ...(report?.jobs ?? []).filter(job=>ids.has(job.jobId)).flatMap(job=>[job.production?.runIdentity,...job.attempts.map(attempt=>attempt.runIdentity)]),
    ...calls.map(call=>call.runIdentity)
  ].filter(Boolean).map(identity=>[JSON.stringify(identity),identity])).values()];
  const single=field=>{
    const values=[...new Set(identities.map(identity=>identity[field]).filter(Boolean))];
    return values.length===1 ? values[0] : null;
  };
  const reportedModel=single('modelReported'), reportedEffort=single('effortConfirmed');
  const modelRequest=single('modelRequested') ?? requestedModel;
  const effortRequest=single('effortRequested') ?? requestedEffort;
  if(!reportedModel) reasons.reportedModel='未取得单一的实际模型回执。';
  if(!reportedEffort) reasons.reportedEffort='未取得单一的原生档位回执。';
  if(!modelRequest) reasons.requestedModel='未发现单一的显式模型请求。';
  if(!effortRequest) reasons.requestedEffort='未发现单一的显式档位请求。';
  if(!identities.length) reasons.authorIdentity='运行证据无作者身份回执。';
  const evidence={playReportPath,artifactIndexPath,...(performanceEvidence && {performancePath:'quality-performance.json'}),
    ...(acceptedEventsPath && {acceptedEventsPath}),
    routeReportPath:await readFile(path.join(art,routeReport)).then(()=>routeReport).catch(absent),
    startSavePath:await savePath('quality-start-save.json',startSave),endSavePath:await savePath('quality-end-save.json',endSave),
    screenshots:(await readdir(art)).filter(name=>name.endsWith('.png')).sort(),humanNotesPath:null};
  if(!evidence.screenshots.length) reasons.screenshots='本次运行未留截图。';
  const file=path.join(art,'quality-run.json');
  await writeJSON(file,{schemaVersion:'quality-run/v1',recordStatus:'recorded',sessionId,caseId:qualityCase.id,
    variant:qualityCase.variant ?? null,requestedIntent:qualityCase.intent ?? null,startedAt:startedAt ?? null,endedAt,build,
    ...(installed && {reviewedAt:Date.now()}),
    environment:{...environment,browser:browser ?? null,viewport:viewport ?? null,
      input:{methods:['mouse','keyboard'],text:installed?'fixture_selection':'automated_fill',ime:'not_used'},audioSettings:audioSettings ?? null},
    author:{kind,route:mode,requestedModel:modelRequest,reportedModel,
      requestedEffort:effortRequest,reportedEffort,configurationSource:{route:routeSource ?? null,
        model:single('modelRequested')?'runtime_request_identity':requestedModel?'launch_environment':null,
        effort:[...new Set(identities.map(identity=>identity.effortSource).filter(Boolean))]},identityEvidence:identities},
    operation:{operator:'automated_browser',sampleMode,pace:pace ?? null,injectedState:false,continueAfterGap},
    target,intent,externalModelCalls,requests,evidence,supply:report?.supply ?? [],sceneRoutes:report?.sceneRoutes ?? [],
    excludedJobs:(report?.jobs ?? []).filter(job=>!ids.has(job.jobId)).map(job=>({jobId:job.jobId,requestId:job.requestId,
      buildId:job.buildId,authorRuntimeRevision:job.authorRuntimeRevision,reason:sameBuild(job,build)?'outside_case':'unmatched_build'})),
    results:{technicalStatus:error?'failed':installedStages?.nextStep || qualityCase.id==='M-03' && observed?.entries?.length===3 &&
      report?.supply?.filter(p=>p.firstEnteredAt!=null && p.authorStartedBeforeParentOutcome===true).length===2?'passed':'not_observed',runnerStatus:error?'failed':'finished',
      error:error?.message ?? error ?? null,experience:dimensions.map(dimension=>({dimension,score:null,status:'not_observed',evidence:null}))},
    cost:measureCost(calls,externalModelCalls),unknownReasons:reasons});
  return file;
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const {values}=parseArgs({options:{installed:{type:'string'},'install-dir':{type:'string'},'player-zip':{type:'string'},
      reassess:{type:'string'},out:{type:'string'}}});
    if(values.reassess) {
      if(!values.out) throw Error('请用 --out 指定一个独立的复判文件。');
      console.log(await reassessQualityCase(values.reassess,values.out));
    } else {
      if(!values.installed || !values['install-dir']) throw Error('用法：node --import tsx scripts/quality-run.mjs --installed <installed-journey.json> --install-dir <游戏目录>');
      const art=path.dirname(path.resolve(values.installed));
      const receipt=await readJSON(values.installed);
      const manifest=await readQualityCases();
      console.log(await writeQualityRun({art,root:path.resolve(values['install-dir']),runtime:path.join(art,'runtime'),
        qualityCase:{id:'O-04',baselineCommit:manifest.baselineCommit},health:receipt,mode:'mock',kind:'fixed_fixture',
        startedAt:receipt.startedAt ?? null,endedAt:receipt.endedAt ?? null,
        sessionId:receipt.sessionId ?? 'installed-'+digest(JSON.stringify([receipt.startedAt,receipt.target,receipt.buildId])),
        startSave:await readJSON(path.join(art,'quality-start-save.json')).catch(absent),
        endSave:await readJSON(path.join(art,'quality-end-save.json')).catch(absent),browser:receipt.browser,viewport:receipt.viewport,
        routeSource:receipt.environment?.authorConfigSource ?? 'installed_runner',routeReport:path.basename(values.installed),installedStages:receipt.stages ?? {},
        recordedEnvironment:receipt.environment,
        sampleMode:'installed_first_stop',error:receipt.status==='passed'?null:receipt.error ?? '安装包路线未通过。',playerZip:values['player-zip']}));
    }
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
