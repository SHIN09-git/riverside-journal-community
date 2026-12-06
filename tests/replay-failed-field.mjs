import assert from 'node:assert/strict';
import {cp,mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {register} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {transport} from './fixtures/historic-replan-transport.mjs';

const [source,jobId,mode='publish']=process.argv.slice(2);
if (!source || !jobId || !['publish','call-limit','token-limit','rereview-rejected'].includes(mode))
  throw Error('用法 node --import tsx tests/replay-failed-field.mjs <原运行目录> <失败任务编号> [publish|call-limit|token-limit|rereview-rejected]');
const readJSON=async file=>JSON.parse(await readFile(file,'utf8'));
const original=await readJSON(path.join(source,'journeys',jobId,'state.json'));
assert.equal(original.stage,'failed');
const target=original.request.target, base=original.production.checkpoint.artifact;
const originalReport=original.production.checkpoint.pendingRepair.errors;
const copyRepair=originalReport.some(issue=>issue.code==='consequence');
assert.ok(copyRepair || mode==='publish');
const runtime=await mkdtemp(path.join(tmpdir(),'riverside-failed-field-'));
try {
  for (const dir of ['observations','journeys','author-usage','generation-controls','offer-decisions','offers','packages']) {
    await cp(path.join(source,dir),path.join(runtime,dir),{recursive:true}).catch(error=>{
      if(error.code!=='ENOENT') throw error;
    });
  }
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AUTONOMY:'on',RIVERSIDE_AGENT:'deepseek'});
  register('./fixtures/recovery-loader.mjs',import.meta.url,{data:{transport:'./historic-replan-transport.mjs'}});
  const api=await import('../src/server/journeys.mjs');
  const {offersFor}=await import('../src/server/packages.mjs');
  const {readArtifact,applyDraftPatch}=await import('../src/server/generation-recovery.mjs');
  const {authorUsage}=await import('../src/server/author-usage.mjs');
  const usage=authorUsage(target);
  await usage.ready;
  const beforeUsage=usage.snapshot();
  if (mode==='call-limit') process.env.RIVERSIDE_AUTHOR_MAX_CALLS=String(beforeUsage.calls+1);
  if (mode==='token-limit') process.env.RIVERSIDE_AUTHOR_MAX_OUTPUT_TOKENS=String(beforeUsage.output_tokens);
  const sourceDraft=JSON.parse(await readArtifact(path.join(runtime,'journeys',base.jobId),base));
  const observations=path.join(runtime,'observations',target.worldId,target.branchId);
  const {buildId,...latest}=await readJSON(path.join(observations,'latest.json'));
  const ancestry=await readJSON(path.join(observations,'ancestry.json')).catch(error=>{
    if(error.code!=='ENOENT') throw error;
    return [];
  });
  const required=[
    ['episode.changes[4].text','商车申时换马，车辙往北直到旧仓门前。两匹驿马出东岔，柳渡没有回签。'],
    ['episode.moments[5].text','岔路图上标着北边旧仓和东岔。往北的车辙压得很深，一直连到旧仓门前。东岔路上只有马蹄印。']
  ];
  const echoes=[
    ['episode.moments[7].text','车辙停在北边旧仓的门前。签号七的两匹驿马走了东岔，柳渡的回签栏仍是空的。'],
    ['episode.moments[8].choices[0].label','记下商车停在旧仓门前'],
    ['episode.moments[8].choices[0].outcome','你在账页边写下：商车申时换马，向北到了旧仓门前。两匹驿马出东岔，柳渡没有回签。']
  ];
  const plan=['experiencePlan.routes[0].segments[4].information','往北的车辙压得最深，一直连到旧仓门前'];
  const pointer=field=>'/proposal/content/'+field.split(/[.\[\]]+/u).filter(Boolean).join('/');
  const pathValue=(field,raw=sourceDraft)=>field.split(/[.\[\]]+/u).filter(Boolean).reduce((value,key)=>value[key],raw.proposal.content);
  const updates=mode==='rereview-rejected'?required:[...required,...echoes,plan];
  const paths=updates.map(([field])=>pointer(field));
  let written;
  transport.onDraft=({phase,patch})=>{
    assert.equal(phase,'field_patch');
    assert.ok(copyRepair);
    assert.equal(patch.baseDraftHash,base.sha256);
    assert.equal(Object.hasOwn(patch,'draft'),false);
    assert.deepEqual(patch.requiredPatchPaths,required.map(([field])=>pointer(field)));
    assert.ok(paths.every(path=>patch.allowedPatchPaths.includes(path)));
    const originalText=new Map([...patch.errors,...patch.relatedText].map(issue=>[issue.pointer,issue.oldValue]));
    written={baseDraftHash:base.sha256,operations:updates.map(([field,value])=>({op:'replace',path:pointer(field),
      oldValue:originalText.get(pointer(field)),value}))};
    assert.deepEqual(written.operations.map(operation=>operation.oldValue),updates.map(([field])=>pathValue(field)));
    return JSON.stringify(written);
  };
  transport.onReview=async ({dir})=>{
    const text=(await readdir(dir)).find(name=>/^player-text-\d+\.json$/u.test(name));
    const fields=new Map((await readJSON(path.join(dir,text))).map(({path,text})=>[path,text]));
    if (copyRepair) for (const [field,value] of required) assert.equal(fields.get(field),value);
    if (mode==='rereview-rejected') {
      return {issues:echoes.map(([field])=>{
        const quote=fields.get(field);
        assert.equal(quote,pathValue(field));
        return {path:field,kind:'consequence',quote,fix:'此处也须区分商车和驿马。'};
      })};
    }
    if (copyRepair) for (const [field,value] of echoes) assert.equal(fields.get(field),value);
    return {issues:[]};
  };
  const offersBefore=await offersFor(target,true);
  await api.restoreJobs('offline-retry');
  const snapshot={...latest,schemaVersion:2,target,events:[],playing:true,observedAt:Date.now(),ancestry,retryId:jobId};
  const ack=await api.playerActivity(snapshot,buildId);
  assert.equal(ack.needsFullSync,false);
  let done;
  const until=performance.now()+(mode==='token-limit'?1000:15_000);
  while(performance.now()<until) {
    done=api.directorFor(target).latest;
    if(done?.id!==jobId && ['published','failed','budget_exhausted','superseded'].includes(done?.stage)) break;
    await wait(25);
  }
  if (mode==='token-limit') assert.equal(done.id,jobId);
  else assert.notEqual(done.id,jobId);
  assert.equal(done.stage,mode==='publish'?'published':mode==='call-limit'?'budget_exhausted':'failed',JSON.stringify(done.attempts));
  const output=path.join(runtime,'journeys',done.id);
  const terminalEvent=done.stage==='published'?'staged':done.stage;
  const durableBy=performance.now()+3000;
  while (performance.now()<durableBy) {
    const events=(await readFile(path.join(output,'events.jsonl'),'utf8')).split('\n');
    if(events.slice(0,-1).some(line=>JSON.parse(line).event.kind===terminalEvent)) break;
    await wait(30);
  }
  const saved=await readJSON(path.join(output,'state.json'));
  assert.equal(saved.stage,done.stage);
  const attempts=saved.attempts, reviewHash=attempts.at(-1)?.storyReview?.draftHash;
  assert.equal(saved.production.requestId,original.production.requestId);
  assert.equal(saved.production.unitId,original.production.unitId);
  assert.equal(saved.production.budget.approvedProductionLimitMs,original.production.budget.approvedProductionLimitMs);
  const callsExpected=['call-limit','token-limit'].includes(mode)?[]:copyRepair?['field_patch','review']:['review'];
  assert.deepEqual(transport.calls.map(call=>call.phase),callsExpected);
  if (written) {
    const merged=JSON.parse(await readArtifact(output,saved.production.checkpoint.artifact));
    assert.deepEqual(merged,applyDraftPatch(base,sourceDraft,written,paths));
  }
  if (!copyRepair) assert.ok(attempts.some(attempt=>attempt.kind==='revalidate' && attempt.patch?.parentArtifactHash===base.sha256));
  assert.equal((await offersFor(target,true)).length,offersBefore.length+Number(mode==='publish'));
  let repeatStage;
  if (mode==='rereview-rejected') {
    await api.playerActivity({...snapshot,observedAt:Date.now(),retryId:done.id},buildId);
    const retryBy=performance.now()+3000;
    while (performance.now()<retryBy) {
      const retry=api.directorFor(target).latest;
      if (retry.id!==done.id && ['failed','budget_exhausted'].includes(retry.stage)) {
        repeatStage=retry.stage;
        break;
      }
      await wait(25);
    }
    assert.ok(repeatStage);
    assert.deepEqual(transport.calls.map(call=>call.phase),callsExpected);
    assert.equal((await offersFor(target,true)).length,offersBefore.length);
  }
  console.log(JSON.stringify({sourceJobId:jobId,replayJobId:done.id,stage:done.stage,sourceHash:base.sha256,reviewHash,
    calls:callsExpected,externalModelCalls:0,patchPaths:written?.operations.map(({path})=>path),usageBefore:beforeUsage,
    stagedHash:done.hash,reason:saved.failureDetail ?? saved.error,repeatStage}));
} finally {
  await wait(100);
  await rm(runtime,{recursive:true,force:true});
}
