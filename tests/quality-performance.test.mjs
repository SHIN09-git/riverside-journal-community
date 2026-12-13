import assert from 'node:assert/strict';
import test from 'node:test';
import {qualityRequests} from '../scripts/quality-run.mjs';
import {marketReel,reelDurationMs} from '../src/client/market-music.ts';
import {matchesMarketReel} from './observe-performance.mjs';

const target={worldId:'world',branchId:'branch'};
const build={buildId:'build',authorRuntimeRevision:'runtime'};
const choice={id:'choice',at:10,sequence:5,kind:'choice_committed',nodeId:'seat',option:0,terminal:true};
const chapter={id:'ending',at:10,state:'completed',rootEventId:'intent',regionId:'room',causeEventIds:['intent','choice']};
const job={...build,target,jobId:'job',requestId:'request',stage:'published',hash:'hash',regionId:'room',chapterId:'intent',journeyKind:'opening',
  intentEventId:'intent',intentRevision:2,times:{planStarted:2,offered:3},attempts:[],arrival:{id:'arrival',at:5,kind:'region_entered'},
  outcomes:[choice],choices:[choice],fixtureActions:[]};
const report={build:build.buildId,journeyIntents:[{id:'intent',words:'我想听一场曲子',sequence:2}],jobs:[job],
  chapterResults:[chapter],cost:{records:[]},handoffs:[{jobId:'job',stagedAt:3,explicitWaitWindows:[],attempts:1,authorCalls:0}]};
const receipt={kind:'accepted',jobId:'job',requestId:'request',intentRevision:2,at:2};
const frame={status:'sampled',target,regionId:'room',contentHash:'hash'};
const sample={regionId:'room',contentHash:'hash',intentEventId:'intent',nodeId:'seat',option:0,
  actionId:'event:room:seat:0:hash',label:'坐下，听完下一支曲子',
  before:{...frame,at:8,eventSeq:4,playingEvidence:'matched_audio_output',chapterResult:null},
  after:{...frame,at:12,eventSeq:6,playingEvidence:null,chapterResult:{eventId:'ending',state:'completed'}}};

function readRequest(raw,playReport=report) {
  return qualityRequests({report:playReport,jobEvents:{job:[receipt]},caseId:'S-01',build,startedAt:1,
    performanceEvidence:{schemaVersion:'quality-performance/v1',choices:[raw]}})[0];
}

test('已在演奏的现场和实际入座选择绑定到同一次结章，通用选择不证明听完一首',()=>{
  const result=readRequest(sample);
  assert.equal(result.milestones.caseSpecificActivity.status,'observed');
  assert.deepEqual(result.performance,{at:8,source:'quality-performance.json',kind:'matched_audio_output',
    observed:'before_choice',nodeId:'seat',option:0,choiceEventId:'choice',chapterTransitionId:'ending'});
  assert.equal(result.milestones.caseSpecificPayoff.status,'not_observed');
  assert.equal(result.status,'chapter_completed');
  const mislabeled=readRequest({...sample,before:{...sample.before,playingEvidence:null}});
  assert.equal(mislabeled.milestones.caseSpecificActivity.status,'not_observed');
});

test('选择后才演奏或静音时看到舞台读数也可取证，排除其他版本、分支与选项',()=>{
  const after={...sample,before:{...sample.before,playingEvidence:null},after:{...sample.after,playingEvidence:'fixture_readout'}};
  const observed=readRequest(after);
  assert.equal(observed.performance.observed,'after_choice');
  assert.equal(observed.performance.kind,'fixture_readout');
  for(const invalid of [
    {...after,contentHash:'another-hash'},
    {...after,after:{...after.after,target:{...target,branchId:'another-branch'}}},
    {...after,option:1,actionId:'event:room:seat:1:hash'},
    {...after,before:{...after.before,eventSeq:choice.sequence}}
  ]) assert.equal(readRequest(invalid).milestones.caseSpecificActivity.status,'not_observed');
  const noCausalEnd=readRequest(after,{...report,chapterResults:[{...chapter,causeEventIds:['intent','another-event']}]});
  assert.equal(noCausalEnd.performance.chapterTransitionId,null);
  assert.equal(noCausalEnd.milestones.chapterOutcome.status,'not_observed');
});

test('曲目匹配核对实际波形，等长静音与别的声源都无法代替该曲目',()=>{
  const sampleRate=24000;
  const music=marketReel({sampleRate,createBuffer(_channels,length) {
    const data=new Float32Array(length);
    return {getChannelData:()=>data};
  }}).getChannelData(0);
  const taps=Array.from({length:16},(_,i)=>{const index=Math.floor((i+1)*music.length/17);return [index,music[index]];});
  const buffer={sampleRate,length:music.length,taps};
  assert.equal(music.length,sampleRate*reelDurationMs/1000);
  assert.ok(reelDurationMs>=60_000);
  assert.ok(Math.abs(music[0]-music.at(-1))<.025);
  const part=music.length/8;
  const phrases=Array.from({length:8},(_,i)=>music.subarray(i*part,(i+1)*part));
  for(const [i,sound] of phrases.entries()) {
    const energy=sound.reduce((total,x)=>total+x*x,0)/part;
    assert.ok(energy>.001 && energy<.025);
    assert.ok(sound.every(x=>Math.abs(x)<.9));
    if(i>0) assert.notDeepEqual(sound,phrases[0]);
  }
  assert.equal(matchesMarketReel(buffer),true);
  assert.equal(matchesMarketReel({...buffer,taps:taps.map(([index])=>[index,0])}),false);
  assert.equal(matchesMarketReel({...buffer,taps:taps.map(([index,value])=>[index,-value])}),false);
});
