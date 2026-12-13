import test from 'node:test';
import assert from 'node:assert/strict';
import {coastBrief,coastDraft,coastShape} from '../src/server/coast.mjs';
import {coastGoals} from '../src/contracts/coast.ts';
import {readStoryCandidate,reviewedCoastCopyPatch,reviewedPlaybookCopyPatch} from '../src/server/story-review.mjs';
import {applyDraftPatch} from '../src/server/generation-recovery.mjs';
import {collectPlayerText} from '../src/server/player-text.mjs';

const req={activity:{world:{},clues:[{eventId:'branch:1'}]},planningFacts:{},journey:{kind:'opening',goal:coastGoals.oven,intentEventId:'branch:1'}};
const art={arrival:'热气扑脸，蜜枣馅香得很。',voice:'帽子在这儿等了三天，谁来带我走？',
  notice:'风大，请扶住缆绳。',weather:'风',action:'撕下纸角留个泊位，递过纸船',response:'老柯笑了。“我该付泊船钱？”',
  memory:'长凳上，一角海图还在风里小声地响。'};
const raw={proposal:{kind:'episode',content:art}};
const issue={kind:'meaning',path:'arrival',quote:art.arrival,fix:'这里只卖苹果面包和葱薯卷。',replacement:'蜜苹果的香气从石炉的门缝里冒出来。'};
const check=(draft,handle)=>readStoryCandidate({draft:(_t,_d,shape,prompt)=>handle(shape,prompt)},'.',req,draft,
  AbortSignal.timeout(10000),()=>{},'a',collectPlayerText(draft),undefined,null,undefined,raw);

test('秤上的收益和代价，与榛婶的约定一致',()=>{
  for(const food of ['葱薯','苹果'])assert.ok(coastBrief(req).includes(food));
  const story=coastDraft(req,art),at=id=>story.episode.moments.find(n=>n.id===id);
  assert.match(at('baker').text,/称准了.*一份口粮/);
  assert.doesNotMatch(at('baker').text,/点心/);
  assert.match(at('weigh').choices[0].outcome,/一份口粮/);
  assert.equal(at('baker').choices[0].pay,null);
  assert.equal(at('weigh').choices[0].pay,null);
  assert.deepEqual(at('weigh').choices[0].gain,{item:'grain',amount:1});
});

test('登记场景仅允许按新稿的原句修字，复用一处原稿的两处画面同时修正',async()=>{
  const draft=coastDraft(req,art);
  const issues=await check(draft,(shape,prompt)=>{
    assert.ok(prompt.includes(art.notice) && prompt.includes(art.memory));
    assert.match(prompt,/葱薯卷/);
    assert.ok(!shape.safeParse({issues:[{...issue,path:'episode.moments[3].text'}]}).success);
    return {issues:[issue]};
  });
  const permit=reviewedCoastCopyPatch(req,raw,issues),base={sha256:'a'.repeat(64)};
  assert.deepEqual(permit.paths,['/proposal/content/arrival']);
  const revised=applyDraftPatch(base,raw,{baseDraftHash:base.sha256,
    operations:[{op:'replace',path:permit.paths[0],oldValue:issue.quote,value:issue.replacement}]},permit.paths,permit.errors);
  const next=coastDraft(req,coastShape.parse(revised).proposal.content);
  assert.equal(next.arrival,issue.replacement);
  assert.equal(next.episode.moments[0].text,issue.replacement);
  assert.deepEqual(next.episode.moments.slice(1),draft.episode.moments.slice(1));
  for(const other of [{quote:'热气'},{path:'weather'},{path:'episode.moments[3].text'},{replacement:issue.quote}])
    assert.equal(reviewedCoastCopyPatch(req,raw,[{...issue,...other}]),undefined);
  await assert.rejects(()=>check(draft,()=>({issues:[{...issue,quote:'不存在的一行'}]})),/核实/);
});

test('内置对白与原版不一致时必须整稿审读，不能拿模板漏掉额外的改写',async()=>{
  const story=coastDraft(req,art);
  story.episode.moments[3].text='有人声称必须再交出两块点心。';
  await check(story,(_,prompt)=>{
    assert.match(prompt,/必须再交出两块点心/);
    assert.match(prompt,/candidate/);
    return {issues:[]};
  });
});

test('同一行在剧情和手记中出现，只有内容一致的两份意见才合成一次本地修字',()=>{
  const data={proposal:{kind:'episode',content:{playbook:'quarry',name:'翠盐矿坑',keeper:'石满',
    hook:'沿着石壁看，三点光在轨道旁。',discovery:'三颗石头都在车里。看来我看错了。',
    next:'我再去看看洞口的岩壁。',publicReply:'夜班能看见洞口啦。',privateReply:'现在能看清药箱了。'}}};
  const ask={...req,journey:{...req.journey,goal:'沿旧轨道找回三颗照明石。'}};
  const issue={kind:'knowledge',path:'episode.changes[0].text',quote:'看来我看错了。',
    fix:'先核对看到的岩壁。',replacement:'三颗石头都在车里。岩壁上也有道光。'};
  const other={...issue,path:'episode.moments[1].choices[0].outcome',
    replacement:'车轮咬上木闸。石满说：“三颗石头都在车里。岩壁上也有道光。”'};
  const patch=(...issues)=>reviewedPlaybookCopyPatch(ask,data,issues);
  const approved=patch(other,issue);
  assert.deepEqual(approved.paths,['/proposal/content/discovery']);
  assert.deepEqual(approved.replacements,[issue.replacement]);
  assert.equal(patch(other),undefined);
  assert.equal(patch(issue,{...other,replacement:'没有异常，岩壁是黑的。'}),undefined);
  assert.equal(patch(issue,{...other,path:'episode.moments[0].text'}),undefined);
  assert.equal(patch({...issue,replacement:'别的台词。岩壁上也有道光。'},other),undefined);
});
