import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneRouteReadings,supplyReadings} from '../scripts/quality-supply.mjs';

const target={worldId:'world',branchId:'branch'};
const upstream={jobId:'a',chapterId:'root',regionId:'inn',arrival:{at:10},hash:'hash-a',choices:[],outcomes:[{id:'decision'}]};
const states=[{id:'b',source:'codex',stage:'published',request:{upcoming:{planId:'plan',parentChapterRoot:'root',selectedAtEventId:'select',sourceRegion:'inn'}},
  times:{prepared:70,binding:130},attempts:[{turnStarted:40,turnCompleted:70}]}];
const events=[{kind:'chapter_transition',recordedAt:110,payload:{rootEventId:'root',state:'completed'}}];
const windows=[[25,55],[45,65],[80,100]].map(([start,end])=>({start,end,kind:'reading',chapterRoot:'root',region:'inn',evidence:'event'}));
const capture={target,jobs:[upstream],states,calls:[],events,handoffs:[{jobId:'b',actuallyPlayableAt:160}],observation:{target,operator:'automated_browser',windows}};

test('只计算可核对的作者与操作区间交集，保留未知需求和真实人测空项',()=>{
  const [p]=supplyReadings(capture);
  assert.equal(p.productiveOverlapMs,25);assert.equal(p.observedActionMs,60);assert.equal(p.preparedResidenceMs,60);
  assert.equal(p.sceneMeaningfulPlayMs,null);assert.equal(p.supplyGapMs,null);assert.equal(p.boundaryToPlayableMs,50);
  assert.equal(p.authorStartedBeforeParentOutcome,true);assert.equal(p.observedForcedWaitMs,null);
  const reviewed={...states[0],attempts:[{...states[0].attempts[0],storyReview:{turnStarted:60,turnCompleted:90}}]};
  assert.equal(supplyReadings({...capture,states:[reviewed]})[0].productiveOverlapMs,35);
  const different={...capture,observation:{...capture.observation,target:{...target,branchId:'old'}}};
  assert.equal(supplyReadings(different)[0].productiveOverlapMs,null);
});

test('保留所走短路线，逐条关联结章和人测覆盖；演练时长不会转成人类体验分',()=>{
  const results=[{id:'end',rootEventId:'root',regionId:'inn',at:110,causeEventIds:['decision']}];
  const [r]=sceneRouteReadings({...capture,results});
  assert.equal(r.rawElapsedMs,100);assert.equal(r.elapsedUnder300s,true);assert.equal(r.ordinaryRouteUnder300s,null);
  const [h]=sceneRouteReadings({...capture,results,observation:{target,operator:'human',windows,
    reviewedRoutes:[{contentHash:'hash-a',resultEventId:'end',completeCoverage:true,evidence:'review-timeline'}]}});
  assert.equal(h.sceneMeaningfulPlayMs,60);assert.equal(h.ordinaryRouteUnder300s,true);
});

test('同一请求重拟成功后仍报告被弃旧稿，只归入旧稿期间发生的调用',()=>{
  const calls=[{jobId:'b',started:40,usage:{output_tokens:320}},{jobId:'b',started:71,usage:{output_tokens:210}}];
  const invalidations=new Map([['b',[{at:70,reason:'送信人已经离开',preparedArtifactHash:'old'}]]]);
  const [p]=supplyReadings({...capture,calls,invalidations});
  assert.equal(p.invalidatedWork.stage,'replanned');
  assert.equal(p.invalidatedWork.calls,1);assert.equal(p.invalidatedWork.outputTokens,320);
  assert.equal(p.invalidatedWork.drafts[0].sha256,'old');
});
