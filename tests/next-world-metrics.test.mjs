import {test} from 'node:test';
import assert from 'node:assert/strict';
import {worldCosts,phaseTimes} from '../scripts/world-costs.mjs';
import {compare,deck,freeze,score} from '../scripts/world-review.mjs';
import {analyze} from '../scripts/continuity-report.mjs';

test('到门不算进门，未出发未知，提前备好记零，中断下限及各阶段并集',()=>{
  function run(demand,entered=true) {
    const axis={worldId:'w',branchId:'b',order:'o',hash:'h'};
    const at=(kind,at)=>({...axis,kind,at,run:'browser',seq:at});
    const marks=[at('offerAccepted',0),at('packageLoaded',30),at('safeToActivate',35),
      at('activated',37),at('playable',40)];
    if(demand!=null)marks.push(at('departureDemand',demand));
    if(entered)marks.push(at('entered',50));else marks.push(at('interrupted',52));
    const jobs=[{...axis,jobId:'job',events:[{...at('staged',20),contentHash:'h'}],attempts:[],stage:'published'}];
    return analyze({jobs,marks,until:80,calls:[],plans:[],errors:[]}).rows[0];
  }
  assert.equal(run(10).entryWaitMs,40);assert.equal(run(48).entryWaitMs,0);
  assert.equal(run(null).entryWaitMs,null);assert.equal(run(10,false).entryWaitMs,null);
  assert.equal(run(10,false).entryLowerBoundMs,70);
  const t=phaseTimes({time:{queued:0,authorStarted:10}},[{events:[{kind:'sync_finished',at:25,pureSyncMs:5}],
    attempts:[{turnSubmitted:10,firstDelta:13}]}],[{purpose:'author',started:10,ended:20}]);
  assert.equal(t.observedUnionMs,25);assert.equal(t.inclusiveMs.firstDelta,3);assert.equal(t.inclusiveMs.pureSync,5);
});
test('计费去重，失败返工计入每个入场，不把未知 token 当成零',()=>{
  const call={id:'a',jobId:'job',stage:'completed',purpose:'author',promptBytes:300,usage:{input_tokens:28}};
  const rows=[{key:'one',journeyIds:['job'],relation:'same',delivery:true,entered:true}];
  const costs=worldCosts(rows,{jobs:[],calls:[call,call,{...call,id:'r',stage:'failed',purpose:'repair',promptBytes:42},
    {...call,id:'u',stage:'not_submitted'}]});
  assert.equal(costs.ledger.calls,2);assert.equal(costs.ledger.perEntryPromptBytes,342);
  assert.equal(costs.groups[0].perEntryTokens.input_tokens,56);assert.equal(costs.ledger.perEntryTokens.output_tokens,null);
  assert.equal(costs.stops[0].accounting.repair.calls,1);
});
test('盲测不可空过、按世界单独计票、禁止重复评委，发给评委的牌面不含条件',async()=>{
  const locked=await freeze(),id=locked.freeze;
  assert.equal(score(locked,id).blindPass,false);
  const input=structuredClone(locked);
  for(let i=0;i<5;i++)input.samples.push({code:'ABC'+i,family:'SET'+i,kind:i===3?'manual':i===4?'old':'candidate',unlabelled:i===1,
    unseen:true,imageHash:String(i).repeat(64),contentHash:String(i+5).repeat(64),
    answers:Array.from({length:5},(_,j)=>({reviewer:'REV'+j,independent:true,hiddenTitle:true,firstActionDone:true,
      recognized:i!==0||j<3,statedRule:true,noHelp:true,consequence:true,alternative:true,wantsNext:null}))});
  assert.equal(score(input,id).blindPass,false);
  input.samples[0].answers[3].recognized=true;
  assert.equal(score(input,id).blindPass,true);
  assert.ok(!JSON.stringify(deck(input,id)).includes('candidate'));
  input.samples[0].answers[2].reviewer='REV1';
  assert.throws(()=>score(input,id),/重复/);
  const sample={wishHash:id,provider:'AAA',model:'BBB',effort:'CCC',cache:'miss',relation:'same',
    before:[{bytes:100,entered:true,failed:false}],after:[{bytes:45,entered:true,failed:false},{bytes:10,entered:false,failed:true}]};
  assert.equal(compare([sample])[0].byteTargetOnly,false);
});
