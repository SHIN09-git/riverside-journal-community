import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {activityBasisIssue,applyDraftPatch,basisRepairIdentity,digest,duplicateDestinationIssue,repairablePaths} from '../src/server/generation-recovery.mjs';
import {readStageTimings} from '../src/server/generation-timing.mjs';

const pointer='/proposal/content/basisIndex';
const palaceIntent='af16d8d4-6306-477c-9654-9cea247c2653:82';
const otherEvent='af16d8d4-6306-477c-9654-9cea247c2653:81';
const unrelated='af16d8d4-6306-477c-9654-9cea247c2653:80';
const eventIds=[palaceIntent,otherEvent,unrelated];
// The v0.9.5 report exposes the old index, name and sequence. Geometry and NPC entries below are a minimal fixture.
const request={intentRevision:82,story:{detail:'到王宫门前，问清公主去了哪里。'},previous:['关外驿亭','白垣城南门'],
  activity:{clues:[{eventId:palaceIntent,text:'问清公主去了哪里'},{eventId:otherEvent,text:'取得南门的线索'},
    {eventId:unrelated,text:'另一条行动'}]}};
const draft={proposal:{kind:'episode',causes:[palaceIntent,otherEvent],reads:[],content:{name:'白垣城·王宫侧门',basisIndex:8,
  episode:{site:{people:[{id:'watch',name:'门卫'}]},moments:[{choices:[{gain:{item:'gold',amount:1},next:null}]}]}}}};
const base={sha256:digest(JSON.stringify(draft))};
const patch=(value,oldValue=8)=>({baseDraftHash:base.sha256,operations:[{op:'replace',path:pointer,oldValue,value}]});

test('多项可选时以真实因果事件限制作者补丁，并可选择非零索引',()=>{
  const issue=activityBasisIssue(draft,request,new Set(eventIds.slice(0,2)));
  assert.equal(issue.code,'invalid_basis_index');
  assert.deepEqual(issue.repair.candidateReferences.map(({value,eventId})=>[value,eventId]),[[0,palaceIntent],[1,otherEvent]]);
  const allowed=repairablePaths([issue],draft);
  assert.deepEqual(allowed,[pointer]);
  const repaired=applyDraftPatch(base,draft,patch(1),allowed,[issue]);
  const expected=structuredClone(draft);
  expected.proposal.content.basisIndex=1;
  assert.deepEqual(repaired,expected);
  assert.equal(activityBasisIssue(repaired,request,new Set(eventIds)),undefined);
  assert.throws(()=>applyDraftPatch(base,draft,patch(2),allowed,[issue]),/已列出/);
  assert.throws(()=>applyDraftPatch(base,draft,patch(1,7),allowed,[issue]),/单独替换/);
  assert.throws(()=>applyDraftPatch(base,draft,{...patch(1),baseDraftHash:'e'.repeat(64)},allowed,[issue]),/另一份原稿/);

  for (const [extraPath,oldValue,value] of [
    ['/proposal/content/episode/site/people/0/id','watch','impostor'],
    ['/proposal/content/episode/moments/0/choices/0/gain/amount',1,9],
    ['/proposal/content/episode/moments/0/choices/0/next',null,'other'],
    ['/proposal/causes/0',palaceIntent,unrelated]
  ]) {
    const change=patch(1);
    change.operations.push({op:'replace',path:extraPath,oldValue,value});
    assert.throws(()=>applyDraftPatch(base,draft,change,allowed,[issue]),/单独替换/);
    assert.throws(()=>applyDraftPatch(base,draft,change,[...allowed,extraPath],[issue]),/单独替换/);
  }
  const noCause=activityBasisIssue(draft,request,new Set());
  assert.deepEqual(repairablePaths([noCause],draft),[]);
  assert.throws(()=>applyDraftPatch(base,draft,patch(0),[pointer]),/单独替换/);
});

test('索引诊断和地点重名有各自的路径，旧原稿和旧意图授权具有不同身份',()=>{
  const job={request,production:{requestId:'request',unitId:'unit',intentRevision:82},buildId:'build'};
  const grant=basisRepairIdentity(job,base);
  assert.notDeepEqual(basisRepairIdentity(job,{sha256:'a'.repeat(64)}),grant);
  const newIntent={...job,production:{...job.production,intentRevision:83}};
  assert.notDeepEqual(basisRepairIdentity(newIntent,base),grant);
  const newClues={...job,request:{...request,activity:{clues:[...request.activity.clues].reverse()}}};
  const reordered=basisRepairIdentity(newClues,base);
  assert.notEqual(reordered.factsHash,grant.factsHash);
  assert.notEqual(reordered.cluesHash,grant.cluesHash);
  const issue=duplicateDestinationIssue(draft,'白垣城南门');
  assert.deepEqual([issue.code,issue.pointer],['duplicate_destination_name','/proposal/content/name']);
  assert.deepEqual(repairablePaths([issue],draft),[]);
});

test('阶段复盘分别保留缺失的终点、跨进程中断和破损行',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'river-stage-timing-'));
  try {
    assert.equal(await readStageTimings(dir),null);
    await writeFile(path.join(dir,'stage-timing.jsonl'),[
      JSON.stringify({type:'begin',stage:'story_review',spanId:1,processRunId:'old',at:10,details:{}}),
      '{"spanId":',
      JSON.stringify({type:'restart',processRunId:'new',at:100,previousStage:'validating'}),
      JSON.stringify({type:'begin',stage:'final_publish',spanId:1,processRunId:'new',at:110,details:{}}),
      JSON.stringify({type:'end',stage:'final_publish',spanId:1,processRunId:'new',at:120,durationMs:10,outcome:'complete',details:{}}),
      ''
    ].join('\n'));
    const result=await readStageTimings(dir);
    assert.deepEqual(result.damagedRecords,[2]);
    assert.deepEqual(result.spans.map(({stage,durationMs,outcome,interruptedByRestart})=>
      [stage,durationMs,outcome,interruptedByRestart]),[['story_review',null,'missing_end',true],['final_publish',10,'complete',false]]);
  } finally { await rm(dir,{recursive:true}); }
});
