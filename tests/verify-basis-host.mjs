import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {newWorld,WorldStore} from '../src/world/store.ts';
import {distance,seedCatalog} from '../content/seed/regions.ts';
import {river} from '../content/seed/water-day.ts';
import {authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {readPlayReport} from '../scripts/play-report.mjs';

const runtime=await mkdtemp(path.join(os.tmpdir(),'riverside-basis-host-'));
const socket=createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,origin=`http://127.0.0.1:${port}`;
await new Promise(resolve=>socket.close(resolve));
const worker=crypto.randomUUID(), provider='offline-fixture', model='local-basis-replay';
const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.toUpperCase().startsWith('RIVERSIDE_')));
const host=spawn(process.execPath,['src/server/start.mjs','--author','host','--host',provider,'--worker',worker,'--model',model],{
  windowsHide:true,stdio:['ignore','ignore','inherit'],env:{...env,RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_PORT:String(port),RIVERSIDE_AUTONOMY:'on'}});
const stopped=once(host,'exit');
const json=async file=>JSON.parse(await readFile(file,'utf8'));
const until=async (operation,label)=>{
  for(let i=0;i<300;i++) {
    const result=await operation();
    if(result) return result;
    assert.equal(host.exitCode,null,'本地 Host 已退出');
    await delay(35);
  }
  assert.fail('未观测到 '+label);
};
async function post(route,body,headers={}) {
  const response=await fetch(origin+'/'+route,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
  if (!response.ok) assert.fail(await response.text());
  return response.status===204?undefined:response.json();
}

try {
  const health=await until(async()=>{
    const response=await fetch(origin+'/api/health').catch(()=>null);
    if (response?.ok) return response.json();
  },'Host 启动');
  const keyHeader={'x-riverside-host':await readFile(path.join(runtime,'host-author.key'),'utf8')};
  const transport=body=>post('api/play/host-author',{worker,...body},keyHeader);
  const states=[],events=[];
  const persist=async (_before,_after,batch)=>events.push(...batch.map(event=>({...event,recordedAt:Date.now()})));
  const initial=newWorld(health.buildId), game=new WorldStore(initial,seedCatalog,persist);
  const target={worldId:initial.worldId,branchId:initial.branchId}, urlParams=new URLSearchParams(target);
  const elder=game.catalog.locate(river.elder);
  Object.assign(game.state.player,{region:elder.region.id,x:elder.place.x-1,y:elder.place.y});
  const snapshot=async()=>{
    const state=game.state;
    const batch=events.splice(0);
    return post('api/journey/activity',{target,schemaVersion:2,events:batch,observedAt:Date.now(),playing:true,
      snapshotStateRevision:state.stateRevision,snapshotEventSeq:state.eventSeq,worldSummary:{world:authorWorld(state,game.catalog),
        region:game.catalog.get(state.player.region).name,known:['关外驿亭','白垣城南门'],candidateFacts:factsForCandidate(state,game.catalog),
        quest:state.quest.stage,donated:state.facts.donated,position:{x:state.player.x,y:state.player.y},leads:game.storyLeads(),gameTick:state.gameTick}});
  };
  const status=async()=>fetch(origin+'/api/journey/director?'+urlParams).then(response=>response.json());
  assert.ok((await game.perform(draft=>draft.accept())).ok);
  await snapshot();
  const author=await until(()=>transport({action:'next',host:provider,model}),'待写草稿');
  assert.equal(author.phase,'author');
  states.push(author.phase);
  const accepted=(await status()).latest;
  const dir=path.join(runtime,'journeys',accepted.id), {request}=await json(path.join(dir,'request.json'));
  assert.equal(request.activity.clues.length,1);
  assert.deepEqual(request.previous,['关外驿亭','白垣城南门']);

  const raw=await json(new URL('./fixtures/concert-replay/draft-2.json',import.meta.url));
  const clue=request.activity.clues[0].eventId;
  raw.proposal.causes=[clue];
  raw.proposal.reads=[];
  const content=raw.proposal.content;
  content.name='白垣城·王宫侧门';
  content.basisIndex=8;
  content.editorial=null;
  const episode=content.episode;
  episode.anchor=elder.place.id;
  const contract=episode.playContract;
  contract.intentEventRefs=[];
  contract.factsUsed=[clue];
  delete contract.chapterEnds;
  await transport({action:'reply',id:author.id,text:JSON.stringify(raw)});

  const review=await until(()=>transport({action:'next',host:provider,model}),'待审读草稿');
  assert.equal(review.phase,'review','宿主应自行修正唯一有效索引');
  states.push(review.phase);
  await delay(35);
  await transport({action:'reply',id:review.id,text:'{"issues":[]}'});
  const published=await until(async()=>{
    const job=(await status()).latest;
    if (job?.stage==='failed') assert.fail(JSON.stringify(job.checkpoint?.errors));
    if (job?.stage==='published') return job;
  },'地图发布');
  assert.equal(published.requestId,accepted.requestId);
  assert.equal(published.unitId,accepted.unitId);
  assert.equal(published.intentRevision,accepted.intentRevision);
  const [first,repaired]=published.attempts;
  assert.equal(repaired.basisRepair.value,0);
  assert.equal(repaired.basisRepair.eventId,clue);
  assert.equal(repaired.artifact.parentArtifactHash,first.artifact.sha256);
  assert.equal(repaired.parentAttemptId,first.token);
  assert.ok(published.budget.productionBudgetUsedMs>=repaired.basisRepair.productionBudgetUsedMs);
  const load=file=>readFile(path.join(runtime,'packages',published.hash,file));
  const [offer]=await fetch(origin+'/api/packages?'+new URLSearchParams({...target,protocol:'2'})).then(response=>response.json());
  const descriptor=await checkDescriptor(JSON.parse(await load('descriptor.json')),published.hash);
  const pack=await checkPayload(descriptor,new Map(await Promise.all(descriptor.payloadFiles.map(async file=>[file.path,await load(file.path)]))));
  const clientTimingId=crypto.randomUUID(),tick=performance.now();
  for(const kind of ['received','ready','safeToActivate']) {
    await post('api/journey/event',{target,kind,at:Date.now(),eventId:crypto.randomUUID(),clientTimingId,
      duration:Math.round(performance.now()-tick),detail:published.hash});
  }
  assert.equal((await game.activate(pack,persist,offer)).phase,'active');
  await post('api/offers/decision',game.state.offerDecisions[published.hash]);
  assert.equal(distance(game.state.player,elder.place),1);
  assert.ok((await game.perform(draft=>draft.takePassage(pack.region.id))).ok);
  await snapshot();
  const report=await until(async()=>{
    const report=await readPlayReport(runtime,target), job=report.jobs.find(entry=>entry.jobId===published.id);
    if (job?.arrival && job.timing?.spans.some(span=>span.stage==='final_publish' && span.outcome==='complete')) return report;
  },'已写入复盘和入图证据');
  const job=report.jobs.find(entry=>entry.jobId===published.id);
  const check=await json(path.join(dir,first.validation.path));
  assert.deepEqual(check.errors.map(issue=>[issue.code,issue.pointer]),[['invalid_basis_index','/proposal/content/basisIndex']]);
  assert.deepEqual(report.cost.records.map(record=>record.purpose),['author','review']);
  const stages=new Set(job.timing.spans.filter(span=>span.outcome==='complete').map(span=>span.stage));
  for(const stage of ['production_event_persist','validate_draft_shape','write_episode','bind_candidate','collect_player_text',
    'validate_player_text','pack_candidate','story_review','final_publish','client_ready']) assert.ok(stages.has(stage),stage);
  const reviewStage=job.timing.spans.find(span=>span.stage==='story_review');
  assert.deepEqual(reviewStage.points.map(point=>point.name),['submitted','claimed','first_result','provider_completed']);
  assert.equal(reviewStage.endDetails.usage,null);
  assert.ok(job.timing.spans.find(span=>span.stage==='client_ready').points.some(point=>point.name==='entered'));
  assert.equal(job.timing.damagedRecords.length,0);
  const evidence={mode:'offline_windows_host_fixture',externalModelCalls:0,client:'scripted_http_and_world_store',
    os:{platform:os.platform(),release:os.release(),arch:os.arch()},node:process.version,
    sourceBaseCommit:'d7e7d82031455c3eca961d22ad10e1d5a67fb379',implementation:'working_tree',
    buildId:health.buildId,authorRuntimeRevision:health.authorRuntimeRevision,job,hostPhases:states,firstCheck:check};
  if (process.argv[2]) {
    const dir=path.resolve(process.argv[2]);
    await mkdir(dir,{recursive:true});
    await writeFile(path.join(dir,'Windows-Host.json'),JSON.stringify(evidence,null,2)+'\n');
  }
  console.log('本地 Host 离线 8→0 回放通过，验证 '+stages.size+' 个阶段和入图回执。');
} finally {
  host.kill();
  await stopped;
  await rm(runtime,{recursive:true,maxRetries:5,retryDelay:100});
}
