import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';

test('洛安移动令旧首稿作废后，同一份未兑现路引能再次创作',async t=>{
  const data=JSON.parse(await readFile(new URL('./fixtures/stale-intent.json',import.meta.url),'utf8'));
  const {job,latest,batches}=data, target=job.request.target, intent=job.request.journey.intentEventId;
  const runtime=await mkdtemp(path.join(tmpdir(),'river-replan-'));
  t.after(()=>rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
  const observations=path.join(runtime,'observations',target.worldId,target.branchId);
  const original=path.join(runtime,'journeys',job.id);
  await mkdir(observations,{recursive:true});await mkdir(original,{recursive:true});
  await writeFile(path.join(original,'state.json'),JSON.stringify(job));
  await writeFile(path.join(observations,'latest.json'),JSON.stringify(latest));
  for(const [index,batch] of batches.entries())
    await writeFile(path.join(observations,'batch-'+index+'.json'),JSON.stringify(batch));
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'200'});
  const {restoreJobs,playerActivity,directorFor}=await import('../src/server/journeys.mjs');
  await restoreJobs();
  assert.equal(directorFor(target).latest.stage,'superseded');
  const pulse=()=>playerActivity({schemaVersion:2,target,events:[],ancestry:[],playing:true,observedAt:Date.now(),
    snapshotStateRevision:latest.snapshotStateRevision,snapshotEventSeq:latest.snapshotEventSeq,worldSummary:latest.worldSummary},latest.buildId);
  await pulse();
  for(let i=0;i<120 && !['published','capability_gap'].includes(directorFor(target).latest.stage);i++) await wait(50);
  await pulse();
  const state=directorFor(target);
  assert.equal(state.total,2);
  assert.notEqual(state.latest.id,job.id);
  assert.equal(state.latest.triggerEventId,intent);
  assert.equal(state.latest.chapterId,job.request.journey.rootEventId);
  assert.ok(['published','capability_gap'].includes(state.latest.stage),state.latest.stage);
});
