import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newWorld} from '../src/world/store.ts';
import {act,check,composeStop,current,deliver,enter,express,fork,knowledge,last,migrate,patch,readBrief,restore,reviewBrief,revisit,submit,travel,withdraw} from '../src/world/next/book.ts';
import {expand,prepare,preview,tool} from '../src/world/next/tools.ts';
import {bakery,relay,testimony,waterworks,simpleAuthor,watch,refuge} from '../src/world/next/samples.ts';
import {details,searchAssets,searchPlay,partPreview} from '../src/world/next/catalog.ts';
import {enabled,disabled} from '../src/world/next/contract.ts';
import {collision,findNode,findSite,here,pathTo,previewStep,simulate,validateStop} from '../src/world/next/engine.ts';
const make=()=>migrate({worldId:'shore',branchId:'main'});
async function install(b,author,opts={}){
  await express(b,'按现场的选择往前走',opts);
  const raw=expand(author(b)),d=await composeStop(b,raw);
  const checked=await check(b,d);
  assert.ok(checked.terminal.length);
  for(const route of checked.terminal)assert.equal(simulate(raw.stop,route.actions).result.fact,route.fact);
  const before=b.current;
  await submit(b,d);
  assert.equal(b.current,before,'submitting a map cannot move the player');
  assert.equal(b.pending?.kind,'installed');
  await enter(b);return d;
}
function step(b,id){
  const loc=current(b),s=loc.draft.stop,n=findNode(s,loc.node),{action}=previewStep(s,n,id);
  const dest=pathTo(s,n,loc.position,findSite(s,action.at).at,true).at(-1);
  travel(b,dest);
  return act(b,n.id,id);
}
test('普通工具走通跨世界、两种父章结果、同城换玩法、回访和消息边界',async()=>{
  const b=make();
  const loaf=await install(b,bakery);
  assert.equal((await submit(b,loaf)).duplicate,true);
  const old=step(b,'bread');
  assert.throws(()=>act(b,'start','bread'));
  assert.equal(old.grant,'paper-wrap');
  const city=await install(b,relay,{requires:['transport','health','power'],forbid:['house']});
  assert.equal(city.stop.map.parts[0].id,'turnstile');
  const mirror=fork(b,'child');
  step(b,'wire-b');
  assert.equal(collision(city.stop,findNode(city.stop,'b')).has(here([19,6])),false);
  step(b,'wire-a');assert.equal(collision(city.stop,findNode(city.stop,'a')).has(here([19,6])),true);
  step(b,'hold');
  const social=await install(b,testimony);
  assert.equal(social.stop.states[0].actions[0].verb,'compare');
  step(b,'wrong');step(b,'again');const note=step(b,'correct');
  step(mirror,'wire-b');step(mirror,'go');
  const second=await install(mirror,testimony);
  assert.equal(second.stop.states[0].actions[0].verb,'track');
  assert.equal(mirror.events.find(e=>e.code==='clinic-lit'),undefined);
  assert.equal(knowledge(b,'baker','kiln').length,1);
  revisit(b,'kiln');travel(b,[10,5]);deliver(b,note.id,'baker');deliver(b,note.id,'baker');
  assert.equal(knowledge(b,'baker','kiln').length,2);
  assert.equal(current(b).draft.fingerprint,loaf.fingerprint);
  assert.equal(current(b).node,'given');
  assert.equal((await restore(JSON.parse(JSON.stringify(b)),b.target)).events.length,b.events.length);
  await restore(mirror);
  const damage=structuredClone(b);damage.events.push(damage.events.at(-1));
  await assert.rejects(restore(damage),/来源/);
  await assert.rejects(restore(b,mirror.target),/分支/);
});
test('A → B → A 路引同名也要重签，已发生线索不回滚，迟交和跨分支拒收',async()=>{
  const b=make();await install(b,bakery);step(b,'bread');
  await express(b,'A');const old=await composeStop(b,relay(b));
  await express(b,'B');await express(b,'A');const fresh=await composeStop(b,relay(b));
  await assert.rejects(submit(b,old),/许可/);
  await assert.rejects(submit(fork(b,'other'),fresh),/许可/);
  await submit(b,fresh);await enter(b);step(b,'wire-a');
  assert.equal(last(b).to,'a');
  await express(b,'留下线索');const next=await composeStop(b,waterworks(b));
  step(b,'hold');await assert.rejects(submit(b,next),/许可/);
  assert.equal(last(b).code,'clinic-lit');
  assert.equal(b.events.filter(e=>e.grant==='paper-wrap').length,1);
});
test('弱作者一份短 JSON，另一套水位规则，安静探索与预警反击，不靠题目匹配',async()=>{
  for(const author of [simpleAuthor,waterworks,watch,refuge]){
    const b=make();const d=await install(b,author);
    assert.ok(d.stop.states.length>=2);
    const role=d.stop.map.fixtures[0].role;
    assert.ok(role!=='relay');
    if(author===waterworks){
      for(const id of ['sound','net','reset','fields'])step(b,id);
      assert.equal(last(b).code,'rice-watered');
    }
    await restore(b);
  }
});
test('世界例外有边界；世界全局、伪造证据、陌生角色读历史都不放行',async()=>{
  const b=make();await install(b,bakery);step(b,'bread');await install(b,relay);step(b,'wire-a');step(b,'hold');
  await express(b,'去一条停电很久的街');
  const content=testimony(b),old=b.worlds.mneme.rules[0].law;
  const forged=structuredClone(content);forged.proposal.world.rules[0].law='所有记忆都能反复使用';
  await assert.rejects(composeStop(b,forged),/全局/);
  const wrong=structuredClone(content);wrong.stop.map.fixtures[0].witnesses=[last(b).id];
  await assert.rejects(check(b,await composeStop(b,wrong)),/亲历/);
  const original=last(b).id;
  const s=content.stop;
  content.proposal.mode='district';
  content.proposal.exception={district:s.district,cause:'旧线路断裂',until:'换新轨时解除',rule:{id:'backup',law:'静电只供读卡器。',observable:'proof'}};
  s.ruleIds.push('backup');s.states[0].actions[0].rule='backup';
  const d=await composeStop(b,content);await submit(b,d);await enter(b);
  assert.equal(b.worlds.mneme.rules[0].law,old);
  assert.equal(b.events.at(-2).id,original);
});
test('恶意或破损稿：错素材、无路、空选项、空效果、重复奖励、未授权效果与模块、过期修订',async()=>{
  const b=make();await install(b,bakery);step(b,'bread');await express(b,'试试看',{requires:['health']});
  const raw=relay(b);
  for(const mutate of [
    s=>s.map.fixtures.find(f=>f.id==='nurse').role='house',
    s=>s.map.walls.push(s.map.exit),
    s=>s.map.walls.push(s.map.entry),
    s=>s.states[0].actions=[],
    s=>s.states[4].view=s.states[3].view,
    s=>s.states[4].result.grant=s.states[3].result.grant,
    s=>s.module.read=['wrong-branch'],
    s=>s.module.tests[0].expect='wrong',
    s=>s.module.fetch='https://invalid.example',
    s=>s.map.parts[0].license='unknown',
    s=>s.map.parts[0].layers[0].frames[0][0]='f',
    s=>s.map.fixtures[0].at=[999,0],
    s=>s.map.fixtures[0].id='constructor'
  ]){
    const broken=structuredClone(raw);mutate(broken.stop);
    await assert.rejects(async()=>check(b,await composeStop(b,broken)),undefined,mutate.toString());
    assert.equal(b.current,'kiln');
  }
  const base=await composeStop(b,raw);
  assert.ok(preview(b).path);
  const updated=await patch(b,base.fingerprint,{kind:'dialogue',site:'switch',line:'留一边，另一边就会熄灭。'});
  assert.equal(updated.review.kind,'dialogue');
  assert.ok(JSON.stringify(reviewBrief(updated)).length<JSON.stringify(reviewBrief(base)).length);
  await assert.rejects(patch(b,base.fingerprint,{kind:'dialogue',site:'switch',line:'又改过了'}));
  const global=await patch(b,updated.fingerprint,{kind:'replace',body:raw});assert.equal(global.review.kind,'full');
  await assert.rejects(submit(b,updated));await submit(b,global);
});
test('能力开关独立，已生成的版本可离线载入；迁移不补做选择，预备不接受委托',async()=>{
  const native=newWorld('test'),snapshot=structuredClone(native);
  const b=migrate(native);assert.deepEqual(native,snapshot);assert.equal(b.events[0].type,'legacy');
  assert.equal(prepare(b,{play:[],queue:[],writing:[]}),null);
  await install(b,bakery);step(b,'bread');
  const before=structuredClone(b);
  assert.equal(prepare(b,{play:[10],queue:[6],writing:[8]}).scope,'one-loop');
  assert.equal(prepare(b,{busy:true,play:[10],queue:[],writing:[]}),null);
  assert.deepEqual(b,before);
  await express(b,'试一试');
  for(const flag of ['author','parts','extensions']){
    await assert.rejects(composeStop(b,relay(b),b.order,{...enabled,[flag]:false}));
  }
  assert.equal((await tool(b,'readBrief')).locked.length,1);
  await tool(b,'composeStop',relay(b));await tool(b,'check');await tool(b,'submit');await enter(b);
  await restore(b);
  revisit(b,'kiln');assert.equal(current(b).node,'given');
  assert.throws(()=>readBrief(b),/许可/);
});
test('索引按用途、授权与能力过滤，锁版本、回放自制闸机并报告缺口',()=>{
  const gate=searchAssets({words:'从斜上方可读的检票闸机 断电',traits:['power','passage'],width:16,license:['MIT']}).matches[0];
  assert.equal(gate.id,'facility/gate');
  assert.equal(details(gate.id,gate.hash).info.states.length,3);
  assert.throws(()=>details(gate.id,'outdated'));
  assert.ok(searchAssets({words:'树',traits:['unsupported']}).gap);
  assert.ok(searchPlay({words:'跟拍',kind:'verb'}).matches.length);
  const part=relay(make()).stop.map.parts[0];
  const sample=partPreview(part);
  assert.equal(sample.frames.length,2);assert.notDeepEqual(...sample.frames);
});
