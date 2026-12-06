import assert from 'node:assert/strict';
import test from 'node:test';
import {readQualityCases,selectQualityCase} from '../scripts/quality-cases.mjs';
import {summarizeQualityRuns} from '../scripts/quality-report.mjs';
import {qualityRequests} from '../scripts/quality-run.mjs';

const manifest=await readQualityCases();
const build={commit:'commit',dirty:false,buildId:'new',authorRuntimeRevision:'author-revision'};
const target={worldId:'world',branchId:'branch'};
const proof=(name,hash='hash')=>({status:'observed',at:10,proof:name,contentHash:hash});
const input=(source,requests,{kind='real_provider',version=build,sessionId='session',endedAt=10,technicalStatus='not_observed'}={})=>
  ({source,run:{schemaVersion:'quality-run/v1',recordStatus:'recorded',caseId:'S-01',sessionId,endedAt,build:version,target,
    author:{kind,route:'codex'},operation:{operator:'automated_browser'},requests,results:{technicalStatus}}});
const request=(jobId,fields={})=>({requestId:fields.requestId ?? null,target,contentHash:'hash',role:'primary',
  jobs:[{jobId,requestId:fields.requestId ?? null,previousJobId:fields.previousJobId ?? null}],
  milestones:{accepted:proof('queued')},timing:{forcedIdleDueToGenerationMs:null,unknownWait:true},...fields});

test('同世界的重试和重复快照共用一个受理分母，每条真实调用和失败各保留一次',()=>{
  const calls=[{id:'draft',stage:'failed',ended:9,usage:{input_tokens:20,output_tokens:3}},
    {id:'repair',stage:'completed',ended:15,usage:{input_tokens:10,output_tokens:7}}];
  const draft=request('first',{requestId:'intent-a',status:'technical_failure',failures:[{jobId:'first',reason:'invalid draft'}],
    cost:{records:[calls[0]]}});
  const retry=request('second',{previousJobId:'first',status:'fulfilled',chapterResult:{state:'completed'},
    milestones:{accepted:proof('requeued'),entered:proof('entry'),caseSpecificPayoff:proof('performance'),chapterOutcome:proof('ending')},
    cost:{records:[{...calls[0],ended:null,usage:null},calls[1]]}});
  const [cohort]=summarizeQualityRuns([input('first.json',[draft]),input('retry.json',[retry],{endedAt:20}),
    input('same-retry.json',[retry],{endedAt:20})],manifest).cohorts;
  assert.deepEqual([cohort.sessions,cohort.requests,cohort.accepted,cohort.funnel.chapterOutcome],[1,1,1,1]);
  const [reading]=cohort.requestDetails;
  assert.deepEqual([reading.requestId,reading.identity,reading.status],['intent-a','request_id','fulfilled']);
  assert.deepEqual(reading.jobIds,['first','second']);
  assert.deepEqual(reading.failures,draft.failures);
  assert.equal(reading.cost.calls,2);
  assert.equal(reading.cost.inputTokens,30);
  assert.equal(reading.cost.outputTokens,10);
  assert.equal(reading.cost.reasoningTokens,null);
  assert.equal(reading.timing.forcedIdleDueToGenerationMs,null);
});

test('不同作者、旧构建与取消分别计数，未知身份和未知用量不充当成功或零',()=>{
  const cancelled=request('cancelled',{requestId:'intent-b',status:'cancelled',cancellation:{providerStopped:'unknown'},
    cost:{records:[{id:'partial',usage:{}}]},milestones:{accepted:proof('queued'),published:proof('published'),
      entered:{status:'not_observed',at:null,proof:null}}});
  const unknown=request('legacy',{status:'unknown',milestones:{published:{status:'unknown',at:null,proof:null}}});
  const failure=request('old',{requestId:'intent-c',status:'technical_failure',failures:[{jobId:'old',reason:'timeout'}]});
  const result=summarizeQualityRuns([input('cancelled.json',[cancelled,unknown]),
    input('mock.json',[{...cancelled,status:'in_progress',cost:{calls:0,records:[]}}],{kind:'mock'}),
    input('old.json',[failure],{version:{...build,buildId:'old'},technicalStatus:'failed'})],manifest);
  const [current,mock,old]=result.cohorts;
  assert.deepEqual([current.authorKind,mock.authorKind,old.build.buildId],['real_provider','mock','old']);
  assert.deepEqual({...current.requestStatuses},{cancelled:1,unknown:1});
  assert.equal(current.funnel.published,1);
  assert.equal(current.funnel.entered,0);
  assert.equal(current.funnel.chapterOutcome,0);
  assert.equal(current.accepted,1);
  assert.equal(current.unknownRequestIdentity,1);
  assert.equal(current.requestedCost.inputTokens.total,null);
  assert.equal(current.requestDetails[0].milestones.entered.status,'not_observed');
  assert.equal(current.requestDetails[0].cancellation.providerStopped,'unknown');
  assert.equal(mock.requestedCost.calls.total,0);
  assert.equal(old.requestDetails[0].failures[0].reason,'timeout');
  assert.equal(result.cases.find(item=>item.caseId==='S-02').status,'not_run');
});

test('已在演奏的舞台由玩家结束并实际结章，普通中间选择和旧稿不会被算作兑现',()=>{
  const arrival={id:'arrived',at:5,kind:'region_entered'};
  const choice={id:'choice',at:6,kind:'choice_committed'};
  const action={...choice,receipt:{operation:'rest-stage',targetId:'instruments',transitions:[{fixtureId:'instruments',before:'playing',after:'resting'}]}};
  const job={jobId:'job',requestId:'request',buildId:build.buildId,authorRuntimeRevision:build.authorRuntimeRevision,target,
    stage:'published',hash:'map-hash',regionId:'region',chapterId:'intent',journeyKind:'opening',intentEventId:'intent',
    intentRevision:2,times:{planStarted:2,offered:4},attempts:[],arrival,outcomes:[choice],fixtureActions:[action]};
  const result={id:'ending',state:'completed',at:7,rootEventId:'intent',regionId:'region',causeEventIds:['intent','choice']};
  const receipt={kind:'accepted',jobId:'job',requestId:'request',intentRevision:2,at:2};
  const handoff={jobId:'job',stagedAt:4,contentHash:'map-hash',explicitWaitWindows:[],attempts:0,authorCalls:0};
  const report={build:build.buildId,handoffs:[handoff],journeyIntents:[{id:'intent',words:'想听一场',sequence:2}],
    jobs:[job,{...job,jobId:'old-job',buildId:'old'}],chapterResults:[result],cost:{records:[]}};
  const args={report,jobEvents:{job:[receipt]},caseId:'S-01',build,startedAt:1,externalModelCalls:0};
  const [confirmed]=qualityRequests(args);
  assert.equal(confirmed.status,'fulfilled');
  assert.equal(confirmed.milestones.caseSpecificPayoff.proof.receipt.operation,'rest-stage');
  assert.deepEqual(confirmed.jobIds,['job']);
  const [intermediate]=qualityRequests({...args,report:{...report,jobs:[{...job,arrival:null,fixtureActions:[]}],chapterResults:[]}});
  assert.equal(intermediate.milestones.published.status,'observed');
  assert.equal(intermediate.milestones.entered.status,'not_observed');
  assert.equal(intermediate.milestones.chapterOutcome.status,'not_observed');
  assert.equal(intermediate.cost.externalModelCalls,0);
  assert.equal(intermediate.timing.forcedIdleDueToGenerationMs,null);
});

test('案例选择只下发玩家愿望，变体和三章配置由清单确定',async()=>{
  const args=['--author-play','--case=S-01'];
  const main=await selectQualityCase(args,{});
  const variant=await selectQualityCase([...args,'--case-variant=inn'],{});
  assert.notEqual(main.intent,variant.intent);
  assert.equal(main.chapters,1);
  assert.equal(Object.hasOwn(main,'hardChecks'),false);
  assert.equal((await selectQualityCase(['--author-play','--case=M-01'],{})).chapters,3);
  await assert.rejects(selectQualityCase([...args,'--opening-route=music:0'],{}),/冲突/);
  await assert.rejects(selectQualityCase(['--author-play','--case=M-01','--continue-after-gap'],{}),/单独运行/);
});
