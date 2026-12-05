import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {distance,seedCatalog} from '../content/seed/regions.ts';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {checkPayload,describe,manifestSchema} from '../src/contracts/content.ts';
import {choiceActionContract,fixtureActionOutcome} from '../src/contracts/site-fixtures.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {writeEpisode} from '../src/server/episode-author.mjs';
import {assertDesignReplan,designReplanScope} from '../src/server/generation-recovery.mjs';
import {readStoryCandidate} from '../src/server/story-review.mjs';
import {localEncounters} from '../src/world/encounters.ts';
import {authorWorld,siteInteraction} from '../src/world/episodes.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';

const option=(label,outcome,kind,extra={})=>({label,outcome,action:{kind},next:null,pay:null,gain:null,
  open:false,land:null,witness:null,visitor:null,...extra});
const at=(episode,id)=>episode.moments.find(node=>node.id===id);

function useChoiceActions(draft) {
  const e=draft.episode;
  if(e.choiceContract===choiceActionContract) return draft;
  const {fixtureActions,...episode}=e;
  episode.choiceContract=choiceActionContract;
  for(const node of episode.moments) if(node.on==='choice') node.choices=node.choices.map((choice,index)=>{
    const binding=fixtureActions.find(action=>action.node===node.id && action.option===index);
    if(!binding) return {...choice,action:{kind:node.id==='inspect-sack'?'observe':'decision'}};
    const {label,outcome,pay,gain,...effects}=choice;
    const action={kind:'fixture',operation:binding.kind};
    if(binding.from) action.from='local/'+binding.from;
    if(pay && pay.item!=='grain') action.cost=pay;
    if(node.id.startsWith('rescue-')) action.followup=index===0?'接着送粮':'先看看军徽';
    return {...effects,action,flavor:binding.kind==='open-latch'?outcome:null};
  });
  return {...draft,episode};
}

async function walk(game,place,near=1) {
  const p=game.state.player;
  const route=game.catalog.route(p.region,p,q=>distance(q,place)===near,localEncounters(game.state).filter(e=>e.hp));
  assert.ok(route);
  for(const q of route) assert.ok(await game.perform(w=>w.step(face(w.state.player,q))));
}

async function fixture(t,stop) {
  const initial=newAdventure('riverside-structured-actions');
  initial.whitebriar.victory=initial.branchId+':1';
  initial.player.region=white.pass;
  const events=[];
  let diskFault=false;
  const persist=async(_before,_after,batch)=>{
    if(diskFault) throw Error('写盘失败');
    events.push(...batch);
  };
  const game=new WorldStore(initial,seedCatalog,persist);
  const story={origin:white.village,place:'木桥村',speaker:'伊芙',detail:firstStops[stop],choice:'custom'};
  const request={target:{worldId:initial.worldId,branchId:initial.branchId},story,
    activity:{world:authorWorld(initial,game.catalog),clues:[{kind:'quest',text:story.detail}]}};
  const draft=useChoiceActions(sampleFrontier(request));
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-choice-actions-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const prefix='river/event-c08200',region=prefix+'/scene';
  async function compile(source=draft) {
    await writeEpisode(dir,source,request,prefix);
    const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
    const files=new Map(await Promise.all(manifest.files.map(async file=>[file,await readFile(path.join(dir,file))])));
    const check=async()=>checkPayload(await describe(manifest,files,initial.buildId),files);
    return {pack:await check(),files,check};
  }
  async function enter(pack) {
    assert.equal((await game.activate(pack,async()=>{})).phase,'active');
    await walk(game,game.catalog.locate(white.gate).place);
    assert.ok((await game.perform(w=>w.takePassage(region))).ok);
  }
  const place=id=>game.catalog.locate(id.startsWith('seed/')?id:prefix+'/'+id).place;
  const lastReceipt=node=>events.findLast(e=>e.kind==='choice_committed' && e.payload.nodeId===node);
  async function choose(node,index=0) {
    const step=at(game.catalog.get(region).episode,node);
    await walk(game,place(step.at));
    const result=await game.perform(w=>w.decide(region,node,index));
    assert.ok(result.ok,result.text);
    return result;
  }
  return {dir,game,request,draft,compile,enter,region,place,lastReceipt,choose,
    failWrites:value=>{diskFault=value;},events};
}

test('M03 新稿删除一项或所有动作、并存旧绑定、手填粮食和错目标都不能发布',async t=>{
  const rescue=await fixture(t,2),music=await fixture(t,3);
  for(const [scene,node,index] of [[rescue,'rescue-front',1],[music,'performance',1]]) {
    for(const mutate of [draft=>{delete at(draft.episode,node).choices[index].action;}, draft=>{
      for(const m of draft.episode.moments) for(const c of m.choices) delete c.action;
    }]) {
      const candidate=structuredClone(scene.draft);
      mutate(candidate);
      await assert.rejects(scene.compile(candidate),{code:'missing_choice_action'});
    }
  }
  for(const [mutate,predicate] of [
    [e=>{e.fixtureActions=[{kind:'open-latch',node:'rescue-front',option:0}];},{code:'invalid_choice_action'}],
    [e=>{at(e,'take-cart').choices[0].gain={item:'grain',amount:1};},/gain/],
    [e=>{at(e,'rescue-front').choices[0].action.operation='rest-stage';},/与目标类型不符/],
    [e=>{e.site.people.find(p=>p.id==='safe-post').fixture.initial='empty';},/必须处于 stacked/]
  ]) {
    const candidate=structuredClone(rescue.draft);
    mutate(candidate.episode);
    await assert.rejects(rescue.compile(candidate),predicate);
  }
  const {pack,files,check}=await rescue.compile();
  assert.equal(pack.region.episode.fixtureActions,undefined);
  const file='regions/scene.json',map=JSON.parse(files.get(file));
  const chosen=at(map.episode,'rescue-front').choices[1];
  const action=chosen.action;
  delete chosen.action;
  files.set(file,Buffer.from(JSON.stringify(map)));
  await assert.rejects(check(),{code:'missing_choice_action'});
  chosen.action=action;
  chosen.label='已经救出阿诺';
  files.set(file,Buffer.from(JSON.stringify(map)));
  await assert.rejects(check(),{code:'invalid_choice_action'});
});

test('M03/M04 开门、装粮、取粮和跨图交付由真实事件结算，失败和重发保持原状',async t=>{
  const {compile,enter,choose,game,request,region,place,lastReceipt,failWrites,events}=await fixture(t,2);
  const {pack}=await compile(), hash=pack.descriptor.contentHash;
  await enter(pack);
  await choose('inspect-sack'); await choose('pick-route',1); await choose('lift-latch');
  await walk(game,place('store-door'));
  assert.equal(siteInteraction(game.state,game.catalog,place('store-door')).verb,'抬起门闩');
  const before=game.state, oldCatalog=game.catalog, seen=events.length;
  assert.equal((await game.perform(w=>w.decide(region,'rescue-front',0,'0'.repeat(64)))).ok,false);
  failWrites(true);
  await assert.rejects(game.perform(w=>w.decide(region,'rescue-front',0,hash)),/写盘失败/);
  failWrites(false);
  assert.equal(game.state,before);
  assert.equal(game.catalog,oldCatalog);
  assert.equal(events.length,seen);
  assert.equal(place('store-door').fixture.state,'closed');
  const opened=await choose('rescue-front');
  const openReceipt=lastReceipt('rescue-front');
  assert.equal(opened.text,fixtureActionOutcome['open-latch']);
  assert.equal(opened.reading.eventId,openReceipt.eventId);
  assert.equal(opened.reading.body.length,2);
  assert.deepEqual(openReceipt.payload.fixtureReceipt,{operation:'open-latch',targetId:place('store-door').id,
    transitions:[{fixtureId:place('store-door').id,before:'closed',after:'open'}],resources:[]});
  assert.ok(place('ano'));
  const loadResult=await choose('borrow-cart');
  assert.match(loadResult.text,/你付了 1 枚金币/);
  const loaded=lastReceipt('borrow-cart');
  assert.deepEqual(loaded.payload.fixtureReceipt,{operation:'load-grain',targetId:place('cart').id,
    transitions:[{fixtureId:place('safe-post').id,before:'stacked',after:'empty'},{fixtureId:place('cart').id,before:'empty',after:'loaded'}],
    resources:[{item:'gold',delta:-1}]});
  const cartView=authorWorld(game.state,game.catalog).fixtures.find(f=>f.id===place('cart').id);
  assert.deepEqual(cartView,{id:place('cart').id,region,name:place('cart').name,kind:'grain-cart',state:'loaded',
    contentHash:hash,lastChangedBy:loaded.eventId,actions:['take-grain']});
  assert.equal(game.state.player.bag.grain,0);
  const once=await Promise.all([0,1].map(()=>game.perform(w=>w.decide(region,'take-cart',0,hash))));
  assert.deepEqual(once.map(r=>r.ok),[true,false]);
  assert.equal(place('cart').fixture.state,'empty');
  assert.equal(game.state.player.bag.grain,1);
  assert.deepEqual(lastReceipt('take-cart').payload.fixtureReceipt.resources,[{item:'grain',delta:1}]);
  await walk(game,game.catalog.get(region).exits.find(e=>e.to===white.pass),0);
  await walk(game,game.catalog.get(white.pass).exits.find(e=>e.to===white.village),0);
  await walk(game,place(white.mara));
  const noGrain=structuredClone(game.state);
  noGrain.player.bag.grain=0;
  const poor=new WorldStore(noGrain,game.catalog);
  assert.equal(poor.decide(region,'give-grain',0,hash).ok,false);
  assert.equal(poor.state,noGrain);
  await choose('give-grain');
  const receipt=lastReceipt('give-grain');
  assert.deepEqual(receipt.payload.fixtureReceipt,{operation:'deliver-grain',targetId:white.mara,transitions:[],resources:[{item:'grain',delta:-1}]});
  const saved=await restoreWorld(structuredClone(game.state),game.state.buildId,async()=>pack);
  const restored=new WorldStore(saved.state,saved.catalog);
  assert.equal(restored.decide(region,'give-grain',0,hash).ok,false);
  assert.equal(saved.catalog.locate(cartView.id).place.fixture.state,'empty');
  assert.equal(saved.state.player.bag.grain,0);
  assert.equal(saved.state.readingRecords['episode:outcome:'+receipt.eventId].eventId,receipt.eventId);
  assert.equal(request.target.branchId,receipt.branchId);
  t.diagnostic(JSON.stringify({hash,open:openReceipt.payload.fixtureReceipt,load:loaded.payload.fixtureReceipt,delivery:receipt.eventId,cartView}));
});

test('M03/M05 同一舞台能实际开演收场，也能观察或表达后离场',async t=>{
  const {draft,request,compile,enter,choose,game,place,lastReceipt}=await fixture(t,3);
  request.story.origin=white.pass;
  const stage=draft.episode.site.people.find(p=>p.id==='instruments');
  stage.fixture.initial='resting';
  const start={id:'ready',on:'choice',at:stage.id,text:'乐手已经就位。',choices:[{
    action:{kind:'fixture',operation:'start-performance'},flavor:'阿铃把琴弓搭在弦上。',next:'performance',
    open:false,land:null,witness:null,visitor:null
  }]};
  draft.episode.moments.unshift(start);
  const performance=at(draft.episode,'performance');
  performance.choices[2]=option('看看台上的乐器','你看清了台上的木笛。','observe',{next:'say-which'});
  draft.episode.moments=draft.episode.moments.filter(node=>!['read-cue','lantern-cue'].includes(node.id));
  draft.episode.changes=draft.episode.changes.filter(e=>e.node!=='lantern-cue');
  draft.episode.playContract.chapterEnds=draft.episode.playContract.chapterEnds.filter(e=>e.nodeId!=='lantern-cue');
  const preference={id:'say-which',on:'choice',at:stage.id,text:'凌姨想知道你更喜欢哪种声音。',choices:[
    option('我更喜欢木笛','凌姨轻声说，何冬小时候就学过吹笛。','express'),
    option('我更喜欢小琴','凌姨点点头，说阿铃常给村里的孩子拉琴。','express')
  ]};
  draft.episode.moments.push(preference);
  const fake=structuredClone(draft);
  at(fake.episode,'say-which').choices[0].gain={item:'gold',amount:1};
  await assert.rejects(compile(fake),{code:'invalid_choice_action'});
  for(const path of ['listen','express']) await t.test(path,async()=>{
    const scene=path==='listen'?{draft,compile,enter,choose,game,place,lastReceipt}:await fixture(t,3);
    if(path==='express') {scene.request.story.origin=white.pass;scene.draft.episode=structuredClone(draft.episode);}
    const {pack}=await scene.compile(scene.draft);
    await scene.enter(pack);
    await scene.choose('ready');
    assert.equal(scene.place('instruments').fixture.state,'playing');
    assert.equal(scene.lastReceipt('ready').payload.fixtureReceipt.operation,'start-performance');
    if(path==='listen') {
      await scene.choose('performance',1);
      assert.equal(scene.place('instruments').fixture.state,'resting');
      assert.equal(scene.lastReceipt('performance').payload.fixtureReceipt.operation,'rest-stage');
    } else {
      await scene.choose('performance',2);
      const resources=structuredClone(scene.game.state.player);
      const answer=await scene.choose('say-which',0);
      assert.match(answer.reading.title,/我更喜欢木笛/);
      assert.match(answer.text,/何冬/);
      assert.equal(scene.place('instruments').fixture.state,'playing');
      assert.equal(scene.lastReceipt('say-which').payload.fixtureReceipt,undefined);
      assert.deepEqual(scene.game.state.player,resources);
      assert.match(authorWorld(scene.game.state,scene.game.catalog).memories.at(-1),/我更喜欢木笛/);
    }
  });
});

test('M03/M04 自由文字冲突交给有限审读，审读结论和重拟都需绑定原稿',async t=>{
  const {dir,draft,request,compile}=await fixture(t,3);
  const bad=structuredClone(draft);
  at(bad.episode,'performance').choices[1]=option('先看看木台','你只看了一眼，曲子却已由你收场。','observe');
  const quote='曲子却已由你收场';
  const issue={kind:'fixture_conflict',nodeId:'performance',quote,fix:'该选项只是观察。若要完成这一首，把结果绑定到舞台收场。'};
  let calls=0;
  const authors={draft:async(_target,_dir,schema,prompt)=>{
    calls++;
    assert.match(prompt,/只(?:有|能).*fixture/);
    assert.match(prompt,/authorBasis\.reads/);
    assert.match(prompt,/fixture_conflict/);
    assert.ok(prompt.includes(quote));
    return schema.parse({issues:[issue]});
  }};
  await compile(bad);
  const issues=await readStoryCandidate(authors,dir,request,bad,new AbortController().signal,()=>{},1);
  assert.deepEqual(issues,[issue]);
  assert.equal(calls,1);
  const scope=designReplanScope(bad,{code:issue.kind,designScope:{nodeIds:[issue.nodeId]}});
  assert.deepEqual(scope.rootNodeIds,['performance']);
  assert.doesNotThrow(()=>assertDesignReplan(bad,draft,{scope,reasonCode:issue.kind}));
  await compile(draft);
});

test('M04 旧物件的现时叙述遗漏依赖时，审读读到真实状态与来源',async t=>{
  const {dir,compile,enter,choose,game,request,place,region,lastReceipt}=await fixture(t,3);
  const {pack}=await compile();
  await enter(pack);
  await choose('performance',1);
  const stageId=place('instruments').id;
  const world=authorWorld(game.state,game.catalog);
  const nextRequest={...request,story:{...request.story,origin:region},activity:{...request.activity,world}};
  const claim='台上的琴还在响';
  const draft={name:'木台边的消息',english:'At the Stage',arrival:'到木台旁听凌姨说话。',basisIndex:0,possibility:'问一问台边的消息。',
    authorBasis:{reads:[]},episode:{choiceContract:choiceActionContract,anchor:stageId,site:null,moments:[{
      id:'listen-again',at:stageId,on:'choice',text:'凌姨凑过来，说'+claim+'。',choices:[
        option('看看台边','你看清了台沿靠着的是一支木笛。','observe')
      ]
    }]}};
  await writeEpisode(dir,draft,nextRequest,'river/event-c08201');
  const receipt=lastReceipt('performance');
  const issue={kind:'fixture_conflict',nodeId:'listen-again',quote:claim,fix:'曲子已收场。改用实际的舞台状态，或删去仍在演奏的说法。'};
  const authors={draft:async(_target,_dir,schema,prompt)=>{
    const context=JSON.parse(prompt.slice(prompt.lastIndexOf('\n\n')+2));
    const view=context.facts.fixtures.find(f=>f.id===stageId);
    assert.equal(view.state,'resting');
    assert.equal(view.contentHash,pack.descriptor.contentHash);
    assert.equal(view.lastChangedBy,receipt.eventId);
    assert.deepEqual(context.candidate.authorBasis.reads,[]);
    return schema.parse({issues:[issue]});
  }};
  assert.deepEqual(await readStoryCandidate(authors,dir,nextRequest,draft,new AbortController().signal,()=>{},1),[issue]);
});
