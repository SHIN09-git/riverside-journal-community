import assert from 'node:assert/strict';
import test from 'node:test';
import {compileAuthoredChoices} from '../src/contracts/episode.ts';
import {checkPlayContract} from '../src/contracts/play-contract.ts';
import {applyDraftPatch,chapterEndPatchFromRevision,digest,episodeDiagnostic,repairablePaths} from '../src/server/generation-recovery.mjs';

const anchor='seed/white/mara';
const after=(choiceIndex)=>({nodeId:'after-song',choiceIndex});
const choice=(label,next)=>({label,outcome:label,pay:null,gain:null,open:false,land:null,witness:null,visitor:null,next});
const node=(id,choices)=>({id,at:anchor,on:'choice',tile:null,text:'旅店的琴声。',choices});

function draft(wrapped=true) {
  const episode={anchor,site:null,route:null,changes:[],moments:[
    node('listen',[choice('坐下来听', 'after-song'),choice('这次先不听',null)]),
    node('after-song',[choice('请乐手歇一会儿',null),choice('让乐手继续',null)])
  ],playContract:{purpose:'objective',intentEventRefs:['run:1'],localGoal:'坐下来听一曲',promises:[],factsUsed:['run:1'],settlements:[],
    chapterEnds:[{nodeId:'listen',choiceIndex:0,state:'completed',nextGoals:[{words:'问玛菈找下一处歇脚地',anchorId:anchor}]}]}};
  const content={name:'旅店的琴声',english:'Fireside Music',arrival:'炉旁有琴声。',basisIndex:0,possibility:'坐下来听一曲。',episode};
  return wrapped?{proposal:{kind:'episode',causes:['run:1'],reads:[],content}}:content;
}

const episode=raw=>raw.proposal?.content.episode ?? raw.episode;
const binding=raw=>episode(raw).playContract.chapterEnds;
function diagnosis(raw) {
  let result;
  assert.throws(()=>checkPlayContract(compileAuthoredChoices(episode(raw))),error=>{
    result=episodeDiagnostic(error,raw);
    return result?.code==='chapter_end_binding';
  });
  return result;
}

test('章节结尾局部修复只移动定位，保留原结果、后续目标与整场事件',()=>{
  for(const wrapped of [true,false]) {
    const raw=draft(wrapped), issue=diagnosis(raw), original=structuredClone(raw);
    const path=(wrapped?'/proposal/content':'')+'/episode/playContract/chapterEnds/0';
    assert.equal(issue.pointer,path);
    assert.match(issue.message,/listen.*after-song/);
    assert.deepEqual(issue.repair.chapterEndTargets,[after(0),after(1)]);
    assert.deepEqual(repairablePaths([issue],raw),[path]);
    const base={sha256:digest(JSON.stringify(raw))};
    const revised=applyDraftPatch(base,raw,{baseDraftHash:base.sha256,operations:[{
      op:'replace',path,oldValue:issue.oldValue,value:[after(0),after(1)]
    }]},[path],[issue]);
    const expected=structuredClone(raw);
    const end=binding(raw)[0];
    episode(expected).playContract.chapterEnds=[{...end,...after(0)},{...end,...after(1)}];
    assert.deepEqual(revised,expected);
    assert.deepEqual(raw,original);
    checkPlayContract(compileAuthoredChoices(episode(revised)));
  }
});

test('章节结尾修复拒绝也能单独到达的终点、重复绑定和超出范围的字段',()=>{
  const raw=draft(), issue=diagnosis(raw), base={sha256:digest(JSON.stringify(raw))};
  const operation={op:'replace',path:issue.pointer,oldValue:issue.oldValue,value:[after(0)]};
  const apply=(change,proof=[issue])=>applyDraftPatch(base,raw,{baseDraftHash:base.sha256,operations:change},[issue.pointer],proof);
  assert.throws(()=>apply([operation],[]));
  for(const edit of [
    {oldValue:{...issue.oldValue,state:'failed'}},
    {value:[{nodeId:'listen',choiceIndex:1}]},
    {value:[{nodeId:'post-listen',choiceIndex:0}]},
    {value:[after(2)]},
    {value:[{...after(0),state:'failed'}]},
    {value:[{...after(0),nextGoals:[]}]},
    {value:[after(0),after(0)]},
    {value:[]},
  ]) assert.throws(()=>apply([{...operation,...edit}]),/只能选这条原有分支/);
  assert.throws(()=>apply([operation,{...operation,path:'/proposal/content/episode/site'}]));

  const shared=structuredClone(raw);
  episode(shared).moments[0].choices[1].next='after-song';
  const sharedIssue=diagnosis(shared);
  assert.equal(sharedIssue.repair,undefined);
  assert.deepEqual(repairablePaths([sharedIssue],shared),[]);
  binding(raw).push({...after(0),state:'failed',nextGoals:[]});
  assert.deepEqual(diagnosis(raw).repair.chapterEndTargets,[after(1)]);
});

test('全稿返工只能提供作者明确确认且与首稿一致的结尾位置',()=>{
  const raw=draft(), original=structuredClone(raw), revision=structuredClone(raw);
  const base={sha256:digest(JSON.stringify(raw))}, end=binding(raw)[0];
  const fresh={nodeId:'post-listen',choiceIndex:0};
  const ep=episode(revision);
  ep.moments[0].choices[0].next=fresh.nodeId;
  ep.moments.splice(1,0,node(fresh.nodeId,[choice('回旅店',null),choice('再去问乐手','after-song')]));
  const unrelated={...end,...after(0),state:'failed'};
  ep.playContract.chapterEnds=[{...end,...fresh},unrelated,{...end,...after(1)}];
  revision.proposal.content.name='另起的地名';
  const safe=chapterEndPatchFromRevision(base,raw,revision);
  assert.deepEqual(safe.patch.operations[0].value,[after(1)]);
  const merged=applyDraftPatch(base,raw,safe.patch,safe.paths,safe.errors);
  assert.equal(merged.proposal.content.name,original.proposal.content.name);
  assert.deepEqual(episode(merged).moments,episode(original).moments);
  assert.deepEqual(binding(merged),[{...end,...after(1)}]);
  ep.moments[2].choices[1].gain={item:'gold',amount:1};
  assert.equal(chapterEndPatchFromRevision(base,raw,revision),undefined);
});
