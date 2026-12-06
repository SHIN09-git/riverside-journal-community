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
