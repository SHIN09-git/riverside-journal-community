import {collectWorldPlayerText} from '../src/server/player-text.mjs';
import {describeGoal,goals} from '../src/world/goals.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {white,firstStops,freshWarden} from '../src/contracts/whitebriar.ts';
import {dirs,distance,RegionCatalog,same,seedCatalog} from '../content/seed/regions.ts';
import {worldContext} from '../src/contracts/episode.ts';
import {whiteBattle} from '../src/world/whitebriar.ts';
import {dangerTiles,installEncounters} from '../src/world/encounters.ts';
import {appendEvent} from '../src/world/events.ts';
import {forkWorld} from '../src/world/versions.ts';
import {newAdventure,newWorld,validateSave,WorldStore} from '../src/world/store.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {sampleEpisode} from '../content/authoring/sample-episode.mjs';
import {writeEpisode} from '../src/server/episode-author.mjs';

const build='riverside-m3-white-test';
function duringBattle(medicine='kept') {
  const s=newAdventure(build);
  s.whitebriar.alarm=true;s.whitebriar.sword=true;s.whitebriar.medicine=medicine;
  s.whitebriar.soldiers.forEach(f=>f.hp=0);
  Object.assign(s.player,{region:white.pass,x:18,y:11});s.facts.visited.push(white.pass);
  return new WorldStore(s);
}
const state=w=>w.state.whitebriar;
function walkTo(w,test) {
  const p=w.state.player,foe=whiteBattle(w.state)?.foes.find(f=>f.boss && f.hp);
  const route=w.catalog.route(p.region,p,test,foe?[foe]:[]);
  assert.ok(route);
  for(const tile of route) {
    const from=w.state.player;
    const dir=Object.keys(dirs).find(key=>from.x+dirs[key].x===tile.x && from.y+dirs[key].y===tile.y);
    assert.ok(w.step(dir));
  }
  return route.length;
}
function fightTo(w,hp) {
  for(let tick=0;tick<100 && state(w).boss.hp>hp;tick++) {
    w.enemyTurn();
    const b=state(w).boss,foe=whiteBattle(w.state).foes[0];
    if(b.targets.some(tile=>same(tile,w.state.player)))
      assert.ok(walkTo(w,tile=>!b.targets.some(q=>same(tile,q)))<=2);
    if(b.pose==='stunned' && !b.struck) {
      walkTo(w,tile=>distance(tile,foe)===1);
      assert.ok(w.attack(white.warden).ok);
      assert.equal(w.attack(white.warden).ok,false);
    }
  }
  assert.equal(state(w).boss.hp,hp);
}
test('旧版战斗表现随写盘提交，震击救回保留原始判定与位置', async()=>{
  const seed=duringBattle().state;
  seed.whitebriar.boss=freshWarden(1);
  seed.whitebriar.boss.hp=4;
  seed.whitebriar.boss.nextPattern='slam';
  seed.player.hp=2;
  let reject=false;
  const rows=[];
  const w=new WorldStore(seed,undefined,async()=>{
    if(reject) throw Error('写盘失败');
  });
  w.subscribe((next,_change,_events,cues)=>{
    rows.push(...(cues ?? []).map(cue=>({cue,revision:next.stateRevision,hp:next.player.hp})));
  });
  const turn=()=>w.perform(draft=>draft.enemyTurn());
  await turn();
  await w.perform(draft=>draft.step('down'));
  await turn();
  await turn();
  assert.equal(w.state.player.hp,2);
  while(state(w).boss.pose!=='idle') await turn();
  await w.perform(draft=>draft.step('up'));
  await turn();await turn();
  const before=w.state;
  reject=true;
  await assert.rejects(turn(),/写盘失败/);
  assert.equal(w.state,before);
  assert.equal(rows.filter(row=>row.cue.phase==='resolve').length,1);
  reject=false;
  await turn();
  const [warn,echo]=rows.filter(row=>row.cue.attackKind==='landing_shock');
  assert.equal(warn.cue.actionId,echo.cue.actionId);
  assert.notEqual(warn.cue.id,echo.cue.id);
  assert.deepEqual(warn.cue.dangerTiles,echo.cue.dangerTiles);
  assert.equal(echo.cue.stateRevision,echo.revision);
  assert.equal(echo.hp,6);
  assert.deepEqual(echo.cue.outcomes,[{targetId:'player',targetTile:{x:18,y:11},result:'hit',damage:2,rescued:true}]);
  assert.deepEqual([w.state.player.x,w.state.player.y],[3,12]);
});
function tickTo(w,pose) {
  for(let i=0;i<20 && state(w).boss.pose!==pose;i++) w.enemyTurn();
  assert.equal(state(w).boss.pose,pose);
}
test('新旧开场分别恢复自己的路口和目标，第一次问路保存原话及其行动编号',async()=>{
  const fresh=new WorldStore(newAdventure(build)),legacy=new WorldStore(newWorld(build));
  assert.deepEqual(Object.keys(fresh.catalog.all).sort(),[white.pass,white.village].sort());
  assert.ok(legacy.catalog.all.town && !legacy.catalog.all[white.village]);
  assert.equal(fresh.chooseFirstStop(firstStops[0]).ok,false);
  Object.assign(fresh.state.player,{x:17,y:12});assert.ok(fresh.step('right'));
  assert.ok(state(fresh).alarm);assert.equal(fresh.attack().ok,false);
  Object.assign(fresh.state.player,{x:7,y:12});assert.ok(fresh.whiteAction('sword',white.mara).ok);
  fresh.state.whitebriar.soldiers.forEach((s,i)=>{
    Object.assign(fresh.state.player,{x:s.x-1,y:s.y});assert.ok(fresh.attack(white.soldiers[i]).ok);
  });
  Object.assign(fresh.state.player,{x:14,y:11});assert.ok(fresh.whiteAction('later',white.ivy).ok);
  const words='去边境城接一份公会悬赏。';assert.ok(fresh.chooseFirstStop(words).ok);
  const before=state(fresh).destination;assert.equal(before.eventId,fresh.state.intentEvents[white.ivy]);
  assert.equal(fresh.storyLeads()[0].detail,words);
  const restored=await restoreWorld(structuredClone(fresh.state),build,()=>assert.fail());
  const world=worldContext.parse(authorWorld(restored.state,restored.catalog));
  assert.deepEqual(restored.state.whitebriar.destination,before);assert.equal(world.frontier.destination,words);
  assert.equal(restored.catalog.walkable(white.pass,{x:23,y:12}),false);
  assert.equal(validateSave(legacy.state,build).player.region,'town');
});
test('碑文独立于短历史，旧档回签与分支恢复不重发行动或物品',async()=>{
  const w=duringBattle();
  const at=w.catalog.locate(white.inscription).place;
  Object.assign(w.state.player,{x:at.x,y:at.y+1});
  const earlier=structuredClone(w.state);
  assert.match(whiteDialogue(w.state,white.inscription).lines.join(''),/露出半行/);
  assert.doesNotMatch(whiteDialogue(w.state,white.inscription).lines.join(''),/停止攻击/);
  const result=w.whiteAction('read',white.inscription);
  assert.match(whiteDialogue(w.state,white.inscription).lines.join(''),/停止攻击/);
  const visible=collectWorldPlayerText({
    region:w.catalog.get(w.state.player.region),
    dialogues:[{id:white.inscription,...whiteDialogue(w.state,white.inscription)}],
    goals:goals(w.state,w.catalog).map(goal=>describeGoal(w.state,w.catalog,goal)),
    readings:Object.values(w.state.readingRecords)
  });
  assert.ok(visible.some(line=>line.path==='region.name'));
  assert.ok(visible.some(line=>line.path.endsWith('.action') && line.text));
  assert.ok(visible.some(line=>line.use==='结果'));
  assert.ok(visible.some(line=>line.use==='当前对白' && line.text.includes('停止攻击')));
  assert.ok(visible.some(line=>line.use==='文书正文' && line.text.includes('锤印')));
  assert.ok(visible.every(line=>!line.path.endsWith('.id')));

  assert.ok(result.ok);
  const record=result.reading;
  assert.equal(record.id,'white:inscription');
  assert.equal(record.eventId,w.state.history.at(-1).eventId);
  assert.equal(record.sequence,w.state.eventSeq);
  assert.match(record.body.join(''),/听见停战的钟声.*一道锤印压着另一道/);
  const readState=w.state;
  const original=structuredClone(readState);
  assert.equal(w.whiteAction('read',white.inscription).ok,false);
  assert.equal(w.state,readState);

  for(let index=0;index<52;index++) appendEvent(w.state,w.state,'find','检查现场 '+index,
    {kind:'landmark_reached',targetIds:[white.gate],payload:{landmarkId:white.gate}},'player');
  assert.equal(w.state.history.length,50);
  assert.ok(!w.state.history.some(e=>e.eventId===record.eventId));
  Object.assign(w.state.player,{region:white.village,x:8,y:12});
  const restored=await restoreWorld(JSON.parse(JSON.stringify(w.state)),build,()=>assert.fail());
  assert.deepEqual(restored.state.readingRecords[record.id],record);
  assert.deepEqual(forkWorld(restored.state).readingRecords[record.id],record);
  assert.equal(forkWorld(earlier).readingRecords,undefined);

  const legacy=structuredClone(w.state);
  delete legacy.readingRecords;
  const migrated=(await restoreWorld(legacy,build,()=>assert.fail())).state;
  assert.deepEqual(migrated.readingRecords[record.id].body,record.body);
  assert.equal(migrated.stateRevision,legacy.stateRevision+1);
  assert.equal(migrated.eventSeq,legacy.eventSeq);
  assert.deepEqual(migrated.player,legacy.player);
  assert.deepEqual(migrated.history,legacy.history);
  assert.deepEqual((await restoreWorld(migrated,build,()=>assert.fail())).state,migrated);

  delete original.readingRecords;
  const readingEvent=original.history.find(event=>event.eventId===record.eventId);
  readingEvent.text='石碑最后一行仍能辨认：“闻停兵钟，即止进击。”旁边一道深沟在同一条线上留下了两层锤印。';
  const compatible=(await restoreWorld(original,build,()=>assert.fail())).state;
  assert.equal(compatible.readingRecords[record.id].eventId,record.eventId);
  assert.match(compatible.readingRecords[record.id].body.join(''),/闻停兵钟/);
  assert.equal(compatible.eventSeq,original.eventSeq);
  assert.deepEqual(compatible.player.bag,original.player.bag);
});
test('带走的伤药只治疗实际伤势，失败后补回尝试内消耗的伤药',()=>{
  const w=duringBattle('undecided');
  Object.assign(w.state.player,{region:white.village,x:14,y:11});
  assert.ok(w.chooseFirstStop(firstStops[2]).ok);
  const lead=structuredClone(state(w).destination),goal=w.state.chapters;
  Object.assign(w.state.player,{region:white.village,x:21,y:12});
  assert.ok(w.whiteAction('keep',white.rowan).ok);
  Object.assign(w.state.player,{region:white.pass,x:18,y:11});
  assert.equal(w.whiteAction('use').ok,false);
  w.enemyTurn();assert.equal(state(w).boss.pose,'windup');
  const line=whiteBattle(w.state).danger;assert.equal(line.length,6);
  assert.ok(line.some(t=>t.x===18 && t.y===11));assert.equal(w.attack(white.warden).ok,false);
  tickTo(w,'impact');assert.equal(w.state.player.hp,4);
  assert.ok(w.whiteAction('use').ok);assert.equal(w.state.player.hp,6);assert.equal(w.whiteAction('use').ok,false);
  for(let i=0;i<30 && state(w).used;i++) w.enemyTurn();
  assert.equal(w.state.player.hp,6);
  assert.deepEqual([w.state.player.x,w.state.player.y],[13,12]);
  assert.deepEqual(state(w).destination,lead);
  assert.deepEqual(w.state.chapters,goal);
  assert.deepEqual(state(w).boss,freshWarden(2));
  assert.equal(state(w).medicine,'kept');assert.equal(state(w).used,false);assert.equal(state(w).victory,undefined);
  for(let i=0;i<3;i++) w.enemyTurn();
  assert.equal(state(w).boss.pose,'idle','重试点在唤醒范围外');
  assert.ok(w.step('right'));w.enemyTurn();assert.equal(state(w).boss.pose,'windup');
});
test('新守门人可只用短剑和步行无伤打完，前后两阶段的攻击与反击顺序不同',async()=>{
  const w=duringBattle('kept'),tape=[];
  state(w).used=true;
  assert.equal(w.whiteAction('use').ok,false);
  w.subscribe((_s,_change,_events,cues)=>tape.push(...(cues ?? [])));
  assert.equal(whiteBattle(w.state).foes[0].maxHp,12);
  assert.equal(w.catalog.walkable(white.pass,{x:23,y:12}),false);
  fightTo(w,0);
  const beats=tape.flatMap(cue=>cue.kind==='opening'?['反击']:
    cue.kind==='attack' && cue.phase==='telegraph'?[cue.attackKind]:[]);
  assert.deepEqual(beats,['warden_slam','反击','landing_shock','反击','warden_slam','反击',
    ...Array.from({length:3},()=>['landing_shock','warden_echo','反击']).flat()]);
  const attacks=tape.filter(cue=>cue.kind==='attack' && cue.phase==='telegraph');
  assert.equal(new Set(attacks.map(cue=>cue.actionId)).size,attacks.length);
  for(const cue of attacks) {
    const matches=tape.filter(other=>other.phase==='resolve' && other.actionId===cue.actionId);
    assert.equal(matches.length,1);
    assert.deepEqual(matches[0].dangerTiles,cue.dangerTiles);
    assert.deepEqual(matches[0].impactTile,cue.impactTile);
    assert.equal(matches[0].outcomes[0].result,'evaded');
  }
  assert.equal(tape.filter(cue=>cue.kind==='phase').length,1);
  assert.equal(tape.filter(cue=>cue.kind==='attack' && cue.attackKind==='player_slash' && cue.outcomes[0]?.result==='hit').length,6);
  assert.equal(w.state.player.hp,6);assert.equal(w.state.abilities,undefined);assert.equal(state(w).bellEvent,undefined);
  assert.equal(state(w).used,true);
  const before=state(w).victory;assert.ok(before);assert.equal(state(w).boss.pose,'kneel');
  const restored=await restoreWorld(w.state,build,()=>assert.fail());
  assert.ok(restored.catalog.walkable(white.pass,{x:23,y:12}));
  const resumed=new WorldStore(restored.state,restored.catalog);resumed.enemyTurn();
  assert.equal(state(resumed).victory,before);assert.equal(resumed.attack(white.warden).ok,false);
});
test('第二锤在预警开始时重新瞄准，中途抢刀无效，读档接着结算一次',async()=>{
  let w=duringBattle();
  fightTo(w,6);tickTo(w,'shock');
  const shock=structuredClone(state(w).boss);
  walkTo(w,tile=>!shock.targets.some(q=>same(tile,q)));
  tickTo(w,'combo');
  walkTo(w,tile=>same(tile,{x:19,y:10}));
  assert.match(w.attack(white.warden).text,/还有一锤/);assert.equal(state(w).boss.hp,6);
  w.enemyTurn();
  const echo=structuredClone(state(w).boss);
  assert.equal(echo.pose,'echo');assert.equal(echo.facing,'up');assert.notEqual(echo.actionId,shock.actionId);
  assert.ok(echo.targets.some(tile=>same(tile,{x:19,y:10})));assert.ok(!same(echo.aim,shock.aim));
  assert.ok(w.step('left'));w.enemyTurn();
  assert.deepEqual(state(w).boss.targets,echo.targets);
  const raw=JSON.parse(JSON.stringify(w.state)),restored=await restoreWorld(raw,build,()=>assert.fail());
  w=new WorldStore(restored.state,restored.catalog);
  assert.deepEqual(state(w).boss,{...echo,ticks:1});
  const cues=[];
  w.subscribe((_s,_change,_events,shown)=>cues.push(...(shown ?? [])));
  w.enemyTurn();
  assert.equal(state(w).boss.pose,'impact');
  assert.equal(w.state.player.hp,6);
  assert.ok(w.step('right'));
  assert.match(w.attack(white.warden).text,/短剑被胸甲弹开/);
  w.enemyTurn();
  assert.equal(cues.filter(cue=>cue.actionId===echo.actionId).length,1);
  assert.equal(state(w).boss.pose,'stunned');
});

test('赠药使洛安中断第二锤，战败才恢复协助且剧情只记首次钟声',async()=>{
  let w=duringBattle('undecided');
  const events=[];
  async function capture(action) {
    const durable=new WorldStore(w.state,w.catalog,async(_before,_after,added)=>events.push(...added));
    const result=await durable.perform(action);
    w=new WorldStore(durable.state,durable.catalog);
    return result;
  }
  Object.assign(w.state.player,{region:white.village,x:14,y:11});assert.ok(w.chooseFirstStop(firstStops[2]).ok);
  Object.assign(w.state.player,{region:white.village,x:21,y:12});assert.ok((await capture(d=>d.whiteAction('give',white.rowan))).ok);
  Object.assign(w.state.player,{region:white.pass,x:8,y:11});assert.ok(w.whiteAction('read',white.inscription).ok);
  walkTo(w,tile=>same(tile,{x:18,y:11}));
  const {destination,guardEvent}=state(w),reading=w.state.readingRecords;
  async function useHelp() {
    fightTo(w,6);tickTo(w,'shock');
    walkTo(w,tile=>!state(w).boss.targets.some(q=>same(tile,q)));
    tickTo(w,'combo');await capture(d=>d.enemyTurn());
    assert.equal(state(w).boss.pose,'stunned');assert.equal(state(w).boss.bellOpening,true);
    assert.equal(state(w).boss.bellUsed,true);
  }
  await useHelp();
  const first=state(w).bellEvent;
  assert.ok(first);
  walkTo(w,tile=>same(tile,{x:0,y:12}));assert.equal(w.state.player.region,white.village);
  walkTo(w,tile=>same(tile,{x:29,y:12}));assert.equal(w.state.player.region,white.pass);
  assert.equal(state(w).boss.bellUsed,true);
  walkTo(w,tile=>same(tile,{x:18,y:11}));
  tickTo(w,'echo');
  assert.equal(state(w).bellEvent,first);assert.equal(w.whiteAction('use').ok,false);
  for(let i=0;i<40 && state(w).boss.bellUsed;i++) w.enemyTurn();
  assert.deepEqual(state(w).boss,freshWarden(2));
  assert.deepEqual({destination:state(w).destination,guardEvent:state(w).guardEvent}, {destination,guardEvent});
  assert.deepEqual(w.state.readingRecords,reading);
  const restored=await restoreWorld(JSON.parse(JSON.stringify(w.state)),build,()=>assert.fail());
  w=new WorldStore(restored.state,restored.catalog);
  walkTo(w,tile=>same(tile,{x:18,y:11}));await useHelp();
  assert.equal(state(w).bellEvent,first);
  assert.equal(events.filter(e=>e.kind==='frontier_action' && e.payload.action==='give').length,1);
  assert.deepEqual(events.filter(e=>e.kind==='frontier_action' && e.payload.action==='bell').map(e=>e.eventId),[first]);
  const retried=events.filter(e=>e.kind==='frontier_action' && e.payload.action==='bell-retry');
  assert.equal(retried.length,1);assert.ok(retried[0].causeEventIds.includes(first));
  assert.equal(w.whiteAction('use').ok,false);
  fightTo(w,0);
  assert.ok(state(w).victory);
});

test('无规则编号的半血档和通关档继续用旧规则',async()=>{
  const w=duringBattle();state(w).boss=freshWarden(1);
  fightTo(w,4);
  const raw=JSON.parse(JSON.stringify(w.state)),resumed=await restoreWorld(raw,build,()=>assert.fail());
  assert.deepEqual(resumed.state.whitebriar.boss,raw.whitebriar.boss);
  assert.equal(whiteBattle(resumed.state).foes[0].maxHp,8);
  const old=new WorldStore(resumed.state,resumed.catalog);
  const beats=[];
  old.subscribe((_s,_change,_events,cues)=>beats.push(...(cues ?? [])));
  fightTo(old,0);
  assert.equal(beats.some(cue=>cue.attackKind==='warden_echo'),false);
  const finished=await restoreWorld(JSON.parse(JSON.stringify(old.state)),build,()=>assert.fail());
  assert.equal(finished.state.whitebriar.victory,state(old).victory);
  assert.deepEqual(finished.state.whitebriar.boss,state(old).boss);
  assert.ok(finished.catalog.walkable(white.pass,{x:23,y:12}));
});
test('钟响前可以查看布袋，头炉面包的两种去向各有战后反馈且只能确认一次',async()=>{
  for(const [choice,to,revisit,grain] of [
    ['bread-village','village',white.mara,1],['bread-old-post','old-post',white.wagon,0]
  ]) {
    const events=[];
    const persist=async(_before,_after,batch)=>events.push(...batch);
    let w=new WorldStore(newAdventure(build),undefined,persist);
    const act=(action,at)=>w.perform(draft=>draft.whiteAction(action,at));
    const approach=id=>{
      const place=w.catalog.locate(id).place;
      Object.assign(w.state.player,{x:place.x,y:place.y+1});
    };
    assert.equal(validateSave(w.state,build).whitebriar.breadSack,undefined);
    approach(white.mara);
    assert.equal((await act(choice,white.mara)).ok,false);
    assert.equal((await act('bread-find',white.breadSack)).ok,false);
    const sack=w.catalog.locate(white.breadSack).place;
    Object.assign(w.state.player,{x:8,y:sack.y+1});
    for(let x=8;x<sack.x;x++) assert.ok(await w.perform(draft=>draft.step('right')));
    assert.equal(w.nearby()?.id,white.breadSack);
    assert.ok((await act('bread-find',white.breadSack)).ok);
    assert.equal(state(w).alarm,false);
    const found=events.at(-1);
    assert.equal(state(w).breadSack.foundEvent,found.eventId);
    assert.equal((await act('bread-find',white.breadSack)).ok,false);
    approach(white.mara);
    assert.ok((await act(choice,white.mara)).ok);
    const decision=events.at(-1);
    assert.deepEqual(state(w).breadSack.decision,{to,eventId:decision.eventId});
    assert.deepEqual(decision.causeEventIds,[found.eventId]);
    assert.equal((await act(to==='village'?'bread-old-post':'bread-village',white.mara)).ok,false);
    approach(revisit);
    assert.equal((await act('bread-receipt',revisit)).ok,false);
    const resumed=await restoreWorld(structuredClone(w.state),build,()=>assert.fail());
    w=new WorldStore(resumed.state,resumed.catalog,persist);
    assert.deepEqual(state(w).breadSack.decision,{to,eventId:decision.eventId});
    state(w).alarm=true;state(w).sword=true;state(w).soldiers.forEach(f=>f.hp=0);
    Object.assign(w.state.player,{region:white.pass,x:18,y:11});
    Object.assign(state(w).boss,{hp:2,pose:'stunned',ticks:2});
    assert.ok((await w.perform(draft=>draft.attack(white.warden))).ok);
    Object.assign(w.state.player,{region:white.village});
    const other=to==='village'?white.wagon:white.mara;
    approach(other);
    assert.equal((await act('bread-receipt',other)).ok,false);
    approach(revisit);
    const before=w.state.player.bag.grain;
    assert.ok((await act('bread-receipt',revisit)).ok);
    const receipt=events.at(-1);
    assert.deepEqual(receipt.causeEventIds,[decision.eventId,state(w).victory]);
    assert.equal(state(w).breadSack.receiptEvent,receipt.eventId);
    assert.equal(w.state.player.bag.grain,before+grain);
    assert.equal((await act('bread-receipt',revisit)).ok,false);
    assert.equal(w.state.player.bag.grain,before+grain);
    const witness=to==='village'?white.breadNeighbor:white.postReceiver;
    const clue=to==='village'?white.villageTrail:white.postTag;
    assert.equal(w.catalog.locate(clue),undefined);
    approach(witness);
    assert.ok((await act('bread-followup',witness)).ok);
    assert.equal((await act('bread-followup',witness)).ok,false);
    const place=w.catalog.locate(clue);
    assert.ok(place);
    Object.assign(w.state.player,{region:place.region.id,x:place.place.x,y:place.place.y});
    assert.ok((await act('bread-inspect',clue)).reading);
    assert.equal((await act('bread-inspect',clue)).ok,false);
  }
});
test('震击锁定近、远两个斜角；只走一格仍在范围，两步能避开',()=>{
  for(const initial of [{x:18,y:12},{x:16,y:13}]) {
    const w=duringBattle();
    Object.assign(w.state.player,initial);
    w.enemyTurn();assert.equal(state(w).boss.pose,'windup');
    assert.ok(!state(w).boss.targets.some(tile=>same(tile,initial)));
    while(state(w).boss.pose!=='stunned') w.enemyTurn();
    const close=w.catalog.route(white.pass,w.state.player,p=>distance(p,{x:19,y:11})===1);
    for(const tile of close) {
      const p=w.state.player,d=Object.keys(dirs).find(k=>p.x+dirs[k].x===tile.x && p.y+dirs[k].y===tile.y);
      assert.ok(w.step(d));
    }
    assert.ok(w.attack(white.warden).ok);
    Object.assign(w.state.player,initial);
    tickTo(w,'shock');
    const warning=structuredClone(state(w).boss.targets);
    assert.deepEqual(warning[0],initial);
    assert.ok(w.step('down'));assert.ok(warning.some(t=>same(t,w.state.player)));
    w.enemyTurn();assert.deepEqual(state(w).boss.targets,warning);
    assert.ok(w.step('down'));assert.ok(!warning.some(t=>same(t,w.state.player)));
    w.enemyTurn();assert.equal(w.state.player.hp,6);
    const prior=w.state.player.hp;
    Object.assign(w.state.player,initial);
    tickTo(w,'shock');w.enemyTurn();w.enemyTurn();assert.equal(w.state.player.hp,prior-2);
  }
});

test('先看绳或先看碑都能拉响钟；旧档重试仍沿用原先的一次军钟',async()=>{
  for(const order of [[white.ropeTrace,white.inscription],[white.inscription,white.ropeTrace]]) {
    const w=duringBattle();
    state(w).boss=freshWarden(1);
    function approach(id) {
      const at=w.catalog.locate(id);
      Object.assign(w.state.player,{region:at.region.id,x:at.place.x,y:at.place.y+1});
    }
    approach(white.bellRope);
    Object.assign(state(w).boss,{hp:4,pose:'windup',ticks:2,targets:[{x:16,y:10}]});
    assert.equal(w.whiteAction('bell-rope',white.bellRope).ok,false);
    const evidence=[];
    for(const id of order) {
      approach(id);
      evidence.push(w.whiteAction(id===white.inscription?'read':'rope-trace',id).reading.eventId);
      if(evidence.length===1) assert.equal(goals(w.state,w.catalog).find(g=>g.id==='seed/white/bell').target,order[1]);
    }
    approach(white.bellRope);
    const turn=await w.perform(draft=>draft.whiteAction('bell-rope',white.bellRope));
    assert.ok(turn.ok);
    assert.equal(state(w).boss.pose,'stunned');assert.ok(state(w).bellEvent);
    assert.deepEqual(state(w).boss.bell,{eventId:state(w).bellEvent,by:'player'});
    const restored=await restoreWorld(structuredClone(w.state),build,()=>assert.fail());
    assert.equal(restored.state.whitebriar.bellEvent,state(w).bellEvent);
    w.state.player.hp=1;
    Object.assign(state(w).boss,{pose:'shock',ticks:1,aim:{x:16,y:10},targets:[{x:16,y:10}]});
    w.enemyTurn();assert.equal(w.state.player.hp,6);assert.ok(state(w).boss.bellUsed);
    approach(white.bellRope);
    assert.equal(w.whiteAction('bell-rope',white.bellRope).ok,false);
    assert.equal(Object.values(w.state.readingRecords).filter(r=>evidence.includes(r.eventId)).length,2);
  }
});

test('战败重试后胜利台词和事件取本场军钟，旧档的来源保持未知',async()=>{
  const events=[];
  const w=new WorldStore(duringBattle('undecided').state,undefined,async(_before,_after,batch)=>events.push(...batch));
  const act=(action,at)=>w.perform(draft=>draft.whiteAction(action,at));
  Object.assign(w.state.player,{region:white.village,x:21,y:12});
  assert.ok((await act('give',white.rowan)).ok);
  Object.assign(w.state.player,{x:17,y:9});
  assert.ok((await act('rope-trace',white.ropeTrace)).ok);
  Object.assign(w.state.player,{region:white.pass,x:8,y:11});
  assert.ok((await act('read',white.inscription)).ok);
  Object.assign(w.state.player,{x:16,y:10});
  Object.assign(state(w).boss,{hp:6,phase:'second',pose:'shock',ticks:2});
  assert.ok((await act('bell-rope',white.bellRope)).ok);
  const first=state(w).boss.bell;
  assert.equal(first.by,'player');

  w.state.player.hp=1;
  Object.assign(state(w).boss,{pose:'shock',ticks:1,targets:[{x:16,y:10}]});
  await w.perform(draft=>draft.enemyTurn());
  assert.equal(state(w).bellEvent,first.eventId);
  assert.equal(state(w).boss.bell,undefined);
  assert.equal(goals(w.state,w.catalog).find(g=>g.id==='seed/white/bell').done,false);

  Object.assign(w.state.player,{x:18,y:11});
  Object.assign(state(w).boss,{hp:2,phase:'second',pose:'combo',ticks:1});
  await w.perform(draft=>draft.enemyTurn());
  const final=state(w).boss.bell;
  assert.notEqual(final.eventId,first.eventId);
  assert.equal(final.by,'rowan');
  assert.ok((await w.perform(draft=>draft.attack(white.warden))).ok);
  assert.deepEqual(events.find(e=>e.eventId===state(w).victory).causeEventIds,[state(w).guardEvent,final.eventId]);
  assert.deepEqual(worldContext.parse(authorWorld(w.state,w.catalog)).frontier.bell,final);
  assert.match(whiteDialogue(w.state,white.rowan).lines[0],/我才有机会敲钟/);

  const old=structuredClone(w.state);
  delete old.whitebriar.boss.bell;
  const restored=await restoreWorld(old,build,()=>assert.fail());
  assert.match(whiteDialogue(restored.state,white.rowan).lines[0],/^钟一响/);
  assert.equal(authorWorld(restored.state,restored.catalog).frontier.bell,undefined);
});
test('新档知道铃绳线索后，可在第二锤预警时拉响军钟',()=>{
  const w=duringBattle();
  Object.assign(w.state.player,{region:white.village,x:17,y:9});
  assert.ok(w.whiteAction('rope-trace',white.ropeTrace).ok);
  Object.assign(w.state.player,{region:white.pass,x:8,y:11});
  assert.ok(w.whiteAction('read',white.inscription).ok);
  walkTo(w,tile=>same(tile,{x:16,y:10}));
  assert.equal(w.whiteAction('bell-rope',white.bellRope).ok,false);
  fightTo(w,6);tickTo(w,'shock');
  walkTo(w,tile=>!state(w).boss.targets.some(q=>same(tile,q)));
  tickTo(w,'echo');
  const cancelled=state(w).boss.actionId;
  walkTo(w,tile=>same(tile,{x:16,y:10}));
  assert.ok(whiteDialogue(w.state,white.bellRope).replies.some(reply=>reply.includes('拉响军钟')));
  const cues=[];
  w.subscribe((_s,_change,_events,presentation)=>cues.push(...(presentation ?? [])));
  assert.ok(w.whiteAction('bell-rope',white.bellRope).ok);
  assert.equal(state(w).boss.pose,'stunned');assert.deepEqual(state(w).boss.targets,[]);
  assert.equal(w.whiteAction('bell-rope',white.bellRope).ok,false);
  tickTo(w,'idle');
  assert.equal(cues.some(c=>c.actionId===cancelled),false);
  assert.equal(w.state.player.hp,6);
});

test('洛安在进关时上墙，开门后仍可补学；独立存档只能带走一项',async()=>{
  const w=duringBattle('undecided');
  const people=()=>worldContext.parse(authorWorld(w.state,w.catalog)).people;
  for(const [id,occupation] of [[white.ivy,'引路人'],[white.mara,'旅店掌柜'],[white.rowan,'守卫']]) {
    const person=people().find(p=>p.entityId===id);
    assert.equal(person.occupation,occupation);
    assert.equal(person.homeRegion,white.village);
    assert.equal(person.movable,false);
  }
  assert.equal(w.catalog.locate(white.rowan).region.id,white.village);
  Object.assign(w.state.player,{region:white.village,x:21,y:12});
  assert.ok(w.whiteAction('give',white.rowan).ok);
  assert.equal(w.catalog.locate(white.rowan).region.id,white.village);
  walkTo(w,p=>p.x===29 && p.y===12);
  assert.equal(w.state.player.region,white.pass);
  assert.equal(w.catalog.locate(white.rowan).region.id,white.pass);
  assert.equal(people().find(p=>p.entityId===white.rowan).currentRegion,white.pass);
  assert.equal(w.catalog.get(white.village).places.filter(p=>p.id===white.rowan).length,0);
  Object.assign(w.state.player,{region:white.pass,x:18,y:11});
  Object.assign(state(w).boss,{hp:2,pose:'stunned',ticks:2});
  assert.ok(w.attack(white.warden).ok);
  const trainer=w.catalog.locate(white.rowan).place;
  Object.assign(w.state.player,{x:trainer.x-1,y:trainer.y});
  assert.ok(w.whiteAction('rowan-followup',white.rowan).ok);
  const note=w.catalog.locate(white.rowanNote).place;
  Object.assign(w.state.player,{x:note.x,y:note.y});
  assert.ok(w.whiteAction('rowan-note',white.rowanNote).reading);
  Object.assign(w.state.player,{x:trainer.x-1,y:trainer.y});
  assert.equal(w.useAbility().ok,false);
  const before=structuredClone(w.state);
  assert.ok(w.whiteAction('try-brace',white.rowan).ok);
  assert.ok(w.useAbility('right').ok);w.enemyTurn();assert.equal(w.state.player.hp,6);
  assert.ok(w.whiteAction('learn-brace',white.rowan).ok);
  assert.equal(w.whiteAction('learn-quick-step',white.rowan).ok,false);
  const restored=await restoreWorld(structuredClone(w.state),build,()=>assert.fail());
  assert.equal(restored.state.abilities.learned,'ability/brace');
  assert.equal(forkWorld(before).abilities,undefined);
  const quick=new WorldStore(before,w.catalog);
  assert.ok(quick.whiteAction('learn-quick-step',white.rowan).ok);
  Object.assign(quick.state.player,{x:20,y:10});
  assert.ok(quick.useAbility('right').ok);assert.equal(quick.state.player.x,21);
  assert.equal(quick.useAbility('left').ok,false);
  for(let i=0;i<3;i++) quick.enemyTurn();
  assert.ok(quick.useAbility('left').ok);assert.equal(quick.state.player.x,19);
  Object.assign(quick.state.player,{x:10,y:4});
  for(let i=0;i<3;i++) quick.enemyTurn();
  assert.equal(quick.useAbility('up').ok,false);
});

test('洛安按剩下的伤药说话，玛菈等到阿诺确已回村才提起面盆',()=>{
  const w=duringBattle('undecided');
  Object.assign(w.state.player,{region:white.village,x:21,y:12,hp:3});
  assert.ok(w.whiteAction('keep',white.rowan).ok);
  assert.match(whiteDialogue(w.state,white.rowan).lines[0],/药收好/);
  assert.ok(w.whiteAction('use').ok);
  assert.match(whiteDialogue(w.state,white.rowan).lines[0],/伤口包好了/);
  const ano='chapter/ano',stamp={hash:'a'.repeat(64),eventId:w.state.branchId+':2'};
  w.state.edits={people:{[ano]:{region:white.pass,x:4,y:12,...stamp}},roads:{},services:{},
    evidence:{'chapter/post-baker':{at:ano,text:'阿诺回村帮玛菈和面。',...stamp}}};
  assert.doesNotMatch(whiteDialogue(w.state,white.mara).lines.join(''),/阿诺/);
  w.state.edits.people[ano].region=white.village;
  assert.match(whiteDialogue(w.state,white.mara).lines[0],/阿诺.*面盆/);
});

test('后续守卫用同一锁定与伤害结算，格挡有方向和时机',()=>{
  const s=newWorld(build),id='example/guard',region={...seedCatalog.get('town'),encounters:[
    {id,name:'石场守卫',behavior:'guard',loot:'grain',x:14,y:14}]};
  const catalog=new RegionCatalog({...seedCatalog.all,town:region},seedCatalog.connections);
  installEncounters(s.encounters,region);
  s.abilities={version:1,learned:'ability/brace'};
  Object.assign(s.player,{x:13,y:14});
  const w=new WorldStore(s,catalog),guard=()=>w.state.encounters.members[id];
  assert.equal(w.attack(id).ok,false);
  w.enemyTurn();const first=dangerTiles(guard());assert.ok(first.some(p=>same(p,w.state.player)));
  w.enemyTurn();assert.ok(w.useAbility('right').ok);w.enemyTurn();assert.equal(w.state.player.hp,5);
  assert.ok(w.attack(id).ok);assert.equal(guard().hp,3);
  w.enemyTurn();assert.equal(guard().guard.kind,'shock');
  const landing=structuredClone(dangerTiles(guard()));assert.deepEqual(landing[0],{x:13,y:14});
  assert.ok(w.step('up'));w.enemyTurn();assert.deepEqual(dangerTiles(guard()),landing);
  assert.ok(w.step('up'));w.enemyTurn();assert.equal(w.state.player.hp,5);assert.equal(guard().dodges,1);
});
test('两份首站稿件按同一发布规则接受；伪造承诺、不可用入口和远程自动改写会退稿',async()=>{
  const w=duringBattle(),activity={world:authorWorld(w.state,w.catalog),clues:[{kind:'quest',text:'当面告诉伊芙想去哪里。'}]};
  const dir=await mkdtemp(path.join(tmpdir(),'whitebriar-draft-'));
  try {
    for(const detail of firstStops.slice(0,2)) {
      const request={activity,target:{worldId:w.state.worldId,branchId:w.state.branchId},story:{origin:white.village,choice:'custom',detail}};
      const raw=sampleEpisode(request),write=d=>writeEpisode(dir,d,request,'river/event-ea3111');
      await write(raw);const wrong=structuredClone(raw);wrong.episode.site.open=false;
      await assert.rejects(write(wrong),/首站/);
      const auto=structuredClone(raw);auto.episode.moments.find(m=>m.on==='reach').choices[0].outcome='你答应替车夫把金币交给工人。';
      await assert.rejects(write(auto),/明确操作/);
      const remote=structuredClone(raw);remote.episode.changes[0].at=white.mara;
      await assert.rejects(write(remote),/绑定现场/);
      if(raw.episode.playContract?.promises.some(p=>p.id==='north-storehouse')) {
        const empty=structuredClone(raw);
        empty.episode.site.encounters=[];
        await assert.rejects(write(empty),/实际敌人/);
        const badGain=structuredClone(raw);
        badGain.episode.moments.find(m=>m.id==='shield').choices[0].gain.amount=1;
        await assert.rejects(write(badGain),/数量或世界变化/);
        const undeclared=structuredClone(raw);
        delete undeclared.episode.playContract;
        const bounty=undeclared.episode.moments[0];
        bounty.choices[0].next=null;
        bounty.choices[0].witness={at:'clerk',text:'悬赏已登记，等下一封消息。'};
        undeclared.episode.moments=undeclared.episode.moments.filter(m=>m.id!=='shield');
        undeclared.episode.changes=undeclared.episode.changes.filter(p=>p.node!=='shield');
        undeclared.episode.site.encounters=[];
        await assert.rejects(write(undeclared),/bounty.+未实现/);
        bounty.choices[0].gain={item:'gold',amount:1};
        await assert.rejects(write(undeclared),/bounty.+未实现/);
        bounty.choices[0].label='点头';
        bounty.choices[0].outcome='你接下替我带药的差事。';
        await assert.rejects(write(undeclared),/bounty.+未实现/);
        bounty.choices[0].outcome='泰丝将登记册翻到下一页。';
        bounty.text='公会愿付三枚金币，请你暂接这份差事。';
        await assert.rejects(write(undeclared),/bounty.+未实现/);
        bounty.text='守册人把草药束好。';
        bounty.choices[0].label='接过包裹';
        bounty.choices[0].outcome='泰丝递给你两株草药。';
        await assert.rejects(write(undeclared),/bounty.+实际背包变化不符/);
        bounty.choices[0].outcome='车夫指了指东边挂布的青叶，顺手往你手里塞了两枚金币。';
        bounty.choices[0].gain=null;
        await assert.rejects(write(undeclared),/bounty.+实际背包变化不符/);
        bounty.choices[0].gain={item:'gold',amount:2};
        await write(undeclared);
      }
    }
    assert.throws(()=>sampleEpisode({activity,story:{origin:white.village,detail:'去学院研究星图'}}),e=>e.capabilityGap);
  } finally {await rm(dir,{recursive:true,force:true});}
});
