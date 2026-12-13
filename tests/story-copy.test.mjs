import test from 'node:test';
import assert from 'node:assert/strict';
import {canRecheckGameplay,validationDependencies} from '../src/server/generation-recovery.mjs';
import {z} from 'zod';
import {reviewedStoryCopyPatch,assertReviewedStoryRevision} from '../src/server/story-review.mjs';

test('收场仍须回舞台操作，审读只能把提前写成的完成句换成明确路引',()=>{
  const path='episode.moments[0].choices[0].outcome',quote='你鞠躬谢幕，回小戏台收场。',replacement='你鞠躬谢幕。该回小戏台收场了。';
  const e={choiceContract:'choice-actions/v1',site:{people:[{id:'stage',name:'浮台',text:'琴架',role:'sign',
    fixture:{kind:'music-stage',initial:'playing',changes:[]}}]},moments:[
    {id:'mime',on:'choice',at:'local/bill',text:'演给大家看',choices:[{label:'鞠躬',outcome:quote,next:'curtain',action:{kind:'decision'}}]},
    {id:'curtain',on:'choice',at:'local/stage',text:'轮到你收场。',choices:[{action:{kind:'fixture',operation:'rest-stage',cost:null}}]}]};
  const issue={kind:'fixture_conflict',path,quote,fix:'明确前往舞台。',replacement};
  const check=(episode,issues=[issue])=>reviewedStoryCopyPatch({episode},issues);
  assert.deepEqual(check(e).paths,['/episode/moments/0/choices/0/outcome']);
  const fixed=structuredClone(e);fixed.moments[0].choices[0].outcome=replacement;
  const validate=()=>assertReviewedStoryRevision({episode:e},{episode:fixed},[issue]);
  assert.deepEqual(validate(),[path]);
  fixed.moments[1].choices[0].action.operation='start-performance';
  assert.throws(validate,/保留人物/);
  fixed.moments[1].choices[0].action.operation='rest-stage';
  fixed.moments[0].choices[0].outcome='舞台上的灯都熄灭了。';
  assert.throws(validate,/原句|整句|审读/);
  for(const changed of [{replacement:null},{quote:'演出完了'},{path:'episode.moments[0].text'}])
    assert.equal(check(e,[{...issue,...changed}]),undefined);
  for(const change of [c=>c.moments[1].at='local/other',c=>c.moments[1].choices[0].action.operation='open-door',
    c=>c.moments[0].choices[0].pay={item:'gold',amount:1},c=>c.moments[0].choices[0].next=null,
    c=>c.site.people[0].fixture=null]){
    const edited=structuredClone(e);change(edited);assert.equal(check(edited),undefined);
  }
});

test('允许把未收费的两步操作说明白。费用、承诺、节点和动作不能随改字改变',()=>{
  const label='撑稳顶梁再救人',ref='episode.moments[0].choices[0].label';
  const choice={action:{kind:'decision'},label,outcome:'梁已撑稳。',next:'lift'};
  const episode={choiceContract:'choice-actions/v1',moments:[{id:'brace',on:'choice',at:'local/winch',
    choices:[choice],text:'先用哪一根绳？'}],playContract:{promises:[],settlements:[]}};
  const issues=[{kind:'unbound_promise',path:ref,quote:label,fix:'还有一步需亲手操作',replacement:'撑稳顶梁，再决定要不要拉吊篮'}];
  const reviewed=e=>reviewedStoryCopyPatch({episode:e},issues);
  assert.deepEqual(reviewed(episode).errors.map(e=>e.pointer),['/episode/moments/0/choices/0/label']);
  const updated=structuredClone(episode);updated.moments[0].choices[0].label=issues[0].replacement;
  assert.deepEqual(assertReviewedStoryRevision({episode},{episode:updated},issues),[ref]);
  updated.moments[0].choices[0].next=null;
  assert.throws(()=>assertReviewedStoryRevision({episode},{episode:updated},issues),/保留人物/);
  assert.equal(reviewed(updated),undefined);
  for(const patch of [{open:true},{action:{kind:'fixture'}},{pay:{item:'gold',amount:1}},{gain:{item:'herb',amount:1}},
    {visitor:'somebody'},{land:{x:1,y:2}}]){
    const modified=structuredClone(episode);Object.assign(modified.moments[0].choices[0],patch);
    assert.equal(reviewed(modified),undefined);
  }
  for(const field of ['promises','settlements'])assert.equal(reviewed({...episode,playContract:{[field]:[{}]}}),undefined);
  assert.equal(reviewedStoryCopyPatch({episode},[{...issues[0],replacement:null}]),undefined);
});

test('同行路引和到站文字可同步纠错，只能改动已审过的原句',()=>{
  const c={possibility:'去听船在向谁求援。',arrival:'去见守灯人。',episode:{choiceContract:'choice-actions/v1',
    moments:[{id:'pier',on:'choice',text:'她把画在帆上的鱼指给你看。',choices:[]}]}};
  const raw={proposal:{kind:'episode',content:c}};
  const first={kind:'intent',path:'possibility',quote:'向谁求援',fix:'需要辨认船只',replacement:'去听哪条船在求援。'};
  const second={kind:'knowledge',path:'episode.moments[0].text',quote:'帆上',fix:'鱼画在船底',replacement:'她指给你看船底的小鱼。'};
  const check=issues=>reviewedStoryCopyPatch(raw,issues), pair=[first,second];
  assert.deepEqual(check(pair).paths,['/proposal/content/possibility','/proposal/content/episode/moments/0/text']);
  assert.equal(check([second]).paths.includes('/proposal/content/possibility'),false);
  for(const invalid of [[first,{...second,replacement:null}],[{...first,quote:'不存在'}],[{...first,replacement:null}],[first,first]])
    assert.equal(check(invalid),undefined);
  const updated=structuredClone(raw),fixed=updated.proposal.content;
  const confirm=()=>assertReviewedStoryRevision(raw,updated,pair);
  fixed.possibility=first.replacement;
  assert.throws(confirm,/审读/);
  fixed.episode.moments[0].text=second.replacement;
  assert.deepEqual(confirm(),[first.path,second.path]);
  fixed.arrival='去另一处。'; assert.throws(confirm,/保留人物/);
  fixed.arrival=c.arrival; fixed.possibility='另写一条建议。';assert.throws(confirm,/审读/);
});

test('版本升级只重验上次玩法检查对应的完整原稿，不复用其他版本的改写',()=>{
  const artifact={kind:'draft',sha256:'a'.repeat(64),complete:true,internal:false};
  const pendingRepair={kind:'full',baseDraftHash:artifact.sha256,errors:[{code:'gameplay',message:'槽位 rest 已占用'}]};
  const checkpoint={artifact,pendingRepair,dependencies:{validatorVersion:'old'}};
  assert.ok(canRecheckGameplay(checkpoint));
  const error={code:'unrecognized_keys',oldValue:null,expected:'absent',pointer:'/proposal/content/episode/moments/1/reading'};
  const patch={...pendingRepair,kind:'patch',errors:[error]};
  assert.ok(canRecheckGameplay({...checkpoint,pendingRepair:patch}));
  for(const change of [{errors:[{...error,oldValue:'真实的信'}]},{errors:[{...error,pointer:'/proposal/content/episode/moments/1/choices'}]},
    {rejected:true},{reviewAttemptId:'review'},{baseDraftHash:'b'.repeat(64)}])
    assert.equal(canRecheckGameplay({...checkpoint,pendingRepair:{...patch,...change}}),false);
  for(const change of [{dependencies:validationDependencies({},z.string(),'new')},{recoveredOutput:artifact},
    {artifact:{...artifact,complete:false}},{artifact:{...artifact,internal:true}},{artifact:{...artifact,kind:'patch'}},
    {pendingRepair:{...pendingRepair,baseDraftHash:'b'.repeat(64)}},
    {pendingRepair:{...pendingRepair,errors:[{code:'unbound_promise'}]}},{pendingRepair:{...pendingRepair,mergedArtifact:artifact}}])
    assert.equal(canRecheckGameplay({...checkpoint,...change}),false);
});
