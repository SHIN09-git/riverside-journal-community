import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fieldDuration } from '../src/contracts/field-activity.ts';
import { roadGoals } from '../src/contracts/living-road.ts';
import { white } from '../src/contracts/whitebriar.ts';
import { fieldOptions, replayField } from '../src/world/field.ts';
import { newAdventure, WorldStore, validateSave } from '../src/world/store.ts';
import { canTravel } from '../src/world/caravan.ts';
import { transferEvidence, verifyTransfer } from '../src/world/save.ts';
import { stageStatus, stagePitch } from '../src/world/stage.ts';
import { whiteDialogue } from '../src/client/white-dialogue.ts';
import { installationId } from '../src/server/installation.mjs';
import { fieldDraft } from '../src/server/field-author.mjs';
import { current, composeStop, enter, express, migrate, rebind, restore, submit } from '../src/world/next/book.ts';
import { bakery, relay } from '../src/world/next/samples.ts';

const build = 'preview-013-test';
function ticket() {
  const store = new WorldStore(newAdventure(build));
  const { place, region } = store.catalog.locate(white.ivy);
  Object.assign(store.state.player, { region:region.id, x:place.x, y:place.y + 1 });
  for (const command of ['interest:investigation', 'detail:3', 'confirm'])
    assert.equal(store.answerOpening(white.ivy, command).ok, true, command);
  return store;
}
test('收好路引不等于同意战斗，伊芙保留两种选择', () => {
  const store = ticket();
  assert.equal(store.finishOpeningConversation(white.ivy,false).ok,true);
  assert.equal(store.state.whitebriar.alarm,false);
  assert.equal(store.state.caravan,undefined);
  const replies=whiteDialogue(store.state,white.ivy,store.catalog).replies.join(' ');
  assert.match(replies,/caravan:join/);
  assert.match(replies,/caravan:defend/);
});
test('商队记录能载入；不用击败守卫，不得重复报名', () => {
  const store=ticket();
  assert.equal(store.caravan('join').ok,true);
  assert.equal(store.caravan('join').ok,false);
  const next=validateSave(structuredClone(store.state),build);
  assert.equal(canTravel(next),true);
  assert.ok(!next.whitebriar.victory && !next.whitebriar.alarm);
  assert.equal(canTravel({...next,caravanEvent:undefined}),false);
});
test('主动选择守村才进入战斗', () => {
  const store=ticket();
  assert.equal(store.caravan('defend').ok,true);
  assert.equal(store.state.whitebriar.alarm,true);
  assert.equal(canTravel(store.state),false);
  assert.equal(store.caravan('join').ok,false);
});

// Use the actual author's structured drafts, without an author account or model.
function scene(key,source) {
  const req={journey:{goal:roadGoals[key],intentEventId:'test:1'},activity:{clues:[{eventId:'test:1'}]}};
  if(source)req.fieldSource={hash:'origin',region:'last',eventId:'test:2',result:source};
  return fieldDraft(req).episode.field;
}
const input=(key,at='desk',x=13,duration)=>({at,key,x,y:10,duration});
const replay=(field,...inputs)=>replayField(field,{inputs});
const has=(spec,state,key)=>fieldOptions(spec,state,'desk').some(row=>row.key===key);

test('试接不算落闸；最后一次选择决定同一件行李的两种玩法',()=>{
  const f=scene('relay'),left=input('left','left'),right=input('right','right');
  assert.equal(replay(f,left,right).result,undefined);
  const a=replay(f,right,left,input('lock')),b=replay(f,left,right,input('lock'));
  assert.equal(a.result,'care');
  assert.equal(b.result,'rail');
  assert.equal(scene('luggage',a.result).kind,'audit');
  assert.equal(scene('luggage',b.result).kind,'shunt');
  assert.throws(()=>replay(f,left,input('lock'),right),/现场/);
});
test('行李房没有号码或没有孔形都不能领包，错误柜子也不能交还',()=>{
  const f=scene('luggage','care'),num=input('number','witness'),hole=input('punch','right');
  for(const moves of [[num],[hole],[]])assert.equal(has(f,replay(f,...moves,input('try-1')),'claim'),false);
  assert.equal(has(f,replay(f,num,hole,input('try-0')),'claim'),false);
  assert.equal(replay(f,hole,num,input('try-1'),input('claim')).result,'verified');
});
test('道岔抢电会卡住，复位后可通过司机、白框、接货闸取回',()=>{
  const f=scene('luggage','rail'),gate=input('gate','right');
  assert.equal(replay(f,gate).jam,true);
  const result=replay(f,gate,input('reset'),input('consult','witness'),
    input('switch','left'),input('roll'),gate,input('freight'));
  assert.equal(result.result,'transferred');
});
test('旧票、送、等、收：少等一拍不触发回信；风暴还需营救',()=>{
  const moves=[input('schedule','ticket'),input('send','left'),input('wait'),input('receive','right')];
  const quiet=scene('harbour','verified'),storm=scene('storm','transferred');
  assert.equal(replay(quiet,moves[0],moves[1],moves[3]).received,false);
  assert.equal(replay(quiet,...moves,input('letter')).result,'returned');
  const state=replay(storm,...moves);
  assert.equal(has(storm,state,'letter'),false);
  assert.equal(has(storm,state,'start'),true);
});
test('回声井两拍示范不能跳；失败可重试，救人与挑战的最后一步不同',()=>{
  const rescue=scene('echo'),boss=scene('boss');
  const start=[input('start'),input('model','floor',13,1900),input('model','floor',13,1900)];
  const pulse=x=>input('pulse','floor',x,2100);
  assert.throws(()=>replay(rescue,input('start'),pulse(14)),/现场/);
  const fail=[...start,pulse(13)];
  assert.equal(replay(rescue,...fail).started,false);
  const route=[...fail,...start,...[14,14,13,13,14,13].map(pulse)];
  assert.equal(replay(rescue,...route,input('help','floor',13,350),input('close')).result,'rescued');
  assert.equal(replay(boss,...route,input('help','floor',13,350)).rescued,false);
  assert.equal(replay(boss,...route,input('strike','floor',13,350),input('close')).result,'defeated');
});
test('乐台 32 段及离席恢复：未满一节、提前收场都不算完整观演',()=>{
  const stage=scene('recital'),sit=input('sit'),phrase=input('phrase','floor',13,1880);
  assert.throws(()=>replay(stage,sit,input('phrase','floor',13,1879)),/没唱完/);
  const paused=[sit,phrase,input('leave','floor')];
  assert.equal(replay(stage,...paused).music,1);
  assert.throws(()=>replay(stage,...paused,phrase),/现场/);
  const full=replay(stage,...paused,sit,...Array(31).fill(phrase),input('curtain'));
  assert.equal(full.result,'heard');
  assert.equal(stageStatus(fieldDuration-1),'主动收场 · 尚未听至尾声');
  assert.equal(stageStatus(fieldDuration),'完整观演');
  assert.ok(Array.from({length:256},(_,i)=>stagePitch(i)).every(note=>note>=0&&note<=4));
});
test('有预约或现场结果的迁移必须验证；请求被拒时不能误报成功',async t=>{
  const state=newAdventure(build);
  assert.equal(transferEvidence(state),undefined);
  state.fields={a:{kind:'relay',region:'city',result:'care',eventId:'one'},b:{kind:'audit',region:'left'}};
  const proof=transferEvidence(state);
  assert.deepEqual(proof.fields,[{hash:'a',region:'city',kind:'relay',result:'care',eventId:'one'}]);
  let sent;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'/api/transfer/check');
    sent=JSON.parse(options.body);
    return {ok:false};
  });
  await assert.rejects(verifyTransfer(state),/整个运行目录/);
  assert.equal(sent.worldId,state.worldId);
  assert.deepEqual(sent.fields,proof.fields);
});
test('运行目录标识：并发首次启动相同、不同目录不同、损坏不覆盖',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-source-013-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const ids=await Promise.all(Array.from({length:4},()=>installationId(dir)));
  assert.equal(new Set(ids).size,1);
  assert.notEqual(await installationId(path.join(dir,'other')),ids[0]);
  const file=path.join(dir,'installation-id');
  await writeFile(file,'not-an-id');
  await assert.rejects(installationId(dir),/安装编号已损坏/);
  assert.equal(await readFile(file,'utf8'),'not-an-id');
});
test('跨海路书：交稿后跨存档保留“未出发”，另行出发且不能重复',async()=>{
  const b=migrate({worldId:'demo',branchId:'preview'});
  await express(b,'去面包房');
  const draft=await composeStop(b,bakery(b));
  await submit(b,draft);
  const restored=await restore(structuredClone(b));
  assert.equal(restored.current,null);
  assert.equal(restored.pending.kind,'installed');
  await enter(restored);
  assert.equal(current(restored).draft.fingerprint,draft.fingerprint);
  await assert.rejects(enter(restored),/尚无/);
  await express(restored,'去记忆城');
  await composeStop(restored,relay(restored));
  await assert.rejects(rebind(restored),/没有待核对/);
});
