import assert from 'node:assert/strict';
import test from 'node:test';
import {worldContext} from '../src/contracts/episode.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {episodePrompt} from '../src/server/episode-author.mjs';
import {authorWorld} from '../src/world/episodes.ts';
import {deriveQuestMarkers,describeGoal,goals} from '../src/world/goals.ts';
import {newAdventure, WorldStore} from '../src/world/store.ts';
import {breadPlacement} from '../src/world/whitebriar.ts';
import {restoreWorld} from '../src/runtime/packages.ts';

function village() {
  return new WorldStore(newAdventure('bread-context-test'));
}

function at(world, id) {
  const {region, place} = world.catalog.locate(id);
  Object.assign(world.state.player, {region: region.id, x: place.x, y: place.y + 1});
}

function openGate(world) {
  const opening = world.state.whitebriar;
  opening.alarm = opening.sword = true;
  opening.soldiers.forEach(soldier => { soldier.hp = 0; });
  Object.assign(world.state.player, {region: white.pass, x: 18, y: 11});
  Object.assign(opening.boss, {hp: 2, pose: 'stunned', ticks: 2});
  assert.ok(world.attack(white.warden).ok);
}

const context = world => worldContext.parse(authorWorld(world.state, world.catalog));
const breadGoal = world => goals(world.state, world.catalog).find(goal => goal.id === 'seed/white/bread');
const maraMemory = world => context(world).people.find(person => person.entityId === white.mara).witnessed;

test('白棘村面包袋仅在发现后进入作者上下文，未选去向也可结束旅途条目', () => {
  const world = village();
  assert.equal(context(world).frontier.breadSack, undefined);
  assert.equal(breadGoal(world), undefined);

  at(world, white.breadSack);
  assert.ok(world.whiteAction('bread-find', white.breadSack).ok);
  const foundEvent = world.state.whitebriar.breadSack.foundEvent;
  assert.deepEqual(context(world).frontier.breadSack, {foundEvent});
  assert.deepEqual(maraMemory(world), []);
  assert.equal(breadGoal(world).target, white.mara);
  assert.equal(breadGoal(world).done, false);

  openGate(world);
  assert.equal(breadGoal(world).done, true);
  assert.equal(breadGoal(world).target, white.breadSack);
  assert.equal(breadPlacement(world.state.whitebriar), 'on-wagon');
  assert.deepEqual(context(world).frontier.breadSack, {foundEvent});
  assert.deepEqual(maraMemory(world), []);
});

test('面包架与空布袋分别留证，观察木签后仍能向玛菈核实', () => {
  const world = village();
  const shelf = world.catalog.locate(white.breadShelf).place;
  assert.deepEqual([shelf.x, shelf.y], [10, 10]);
  assert.ok(world.catalog.walkable(white.village, shelf));
  assert.ok(world.catalog.route(white.village, world.state.player, tile => tile.x === shelf.x && tile.y === shelf.y));
  assert.equal(world.whiteAction('bread-shelf', white.breadShelf).ok, false);
  at(world, white.breadSack);
  const bag = world.whiteAction('bread-find', white.breadSack);
  assert.ok(bag.reading);
  assert.doesNotMatch(whiteDialogue(world.state, white.breadSack).lines.join(''), /架上|柜台/);

  at(world, white.breadShelf);
  const observation = world.whiteAction('bread-shelf', white.breadShelf);
  assert.ok(observation.reading);
  assert.equal(observation.reading.eventId, context(world).frontier.breadShelfSeenEvent);
  assert.equal(observation.reading.sourceId, white.breadShelf);
  assert.equal(world.whiteAction('bread-shelf', white.breadShelf).ok, false);

  at(world, white.mara);
  const questions = whiteDialogue(world.state, white.mara).moreReplies.join('');
  assert.match(questions, /white:bread-ask/);
  assert.match(questions, /white:bread-ask-missing/);
  const answer = world.whiteAction('bread-ask-missing', white.mara);
  assert.match(answer.text, /一块也没少/);
  assert.equal(answer.reading.id, 'white:bread-ask');
  assert.equal(context(world).frontier.breadSack.foundEvent, bag.reading.eventId);
  assert.equal(context(world).frontier.breadSack.testimonyEvent, answer.reading.eventId);
  assert.ok(world.whiteAction('bread-village', white.mara).ok);
  assert.equal(breadPlacement(world.state.whitebriar), 'inn');
});

test('只询问玛菈也能订下面包去向，回档可核对装车', async () => {
  let world = village();
  at(world, white.mara);
  assert.match(whiteDialogue(world.state, white.mara).replies.join(''), /white:bread-ask/);
  const answer = world.whiteAction('bread-ask', white.mara);
  assert.ok(answer.reading);
  assert.deepEqual(context(world).frontier.breadSack, {testimonyEvent: answer.reading.eventId});
  assert.deepEqual(maraMemory(world), [answer.reading.eventId]);
  assert.ok(world.whiteAction('bread-old-post', white.mara).ok);
  const restored = await restoreWorld(structuredClone(world.state), world.state.buildId, () => assert.fail());
  world = new WorldStore(restored.state, restored.catalog);
  assert.equal(breadPlacement(world.state.whitebriar), 'packed');
  assert.equal(world.state.whitebriar.breadShelfSeenEvent, undefined);
  openGate(world);
  at(world, white.wagon);
  assert.equal(breadPlacement(world.state.whitebriar), 'on-wagon');
  assert.equal(world.catalog.locate(white.postReceiver), undefined);
  assert.equal(context(world).frontier.breadSack.receipt, undefined);
  assert.ok(world.whiteAction('bread-receipt', white.wagon).ok);
  assert.ok(world.catalog.locate(white.postReceiver));
  assert.equal(context(world).frontier.breadSack.receipt.kind, 'loaded-for-old-post');
});

for (const [to, action, returnTo, kind] of [
  ['village', 'bread-village', white.mara, 'ration-collected'],
  ['old-post', 'bread-old-post', white.wagon, 'loaded-for-old-post']
]) {
  test('作者记忆与旅途条目跟随面包的实际去向 ' + to, () => {
    const world = village();
    at(world, white.breadSack);
    assert.ok(world.whiteAction('bread-find', white.breadSack).ok);
    at(world, white.mara);
    assert.ok(world.whiteAction(action, white.mara).ok);

    const {foundEvent, decision} = world.state.whitebriar.breadSack;
    assert.deepEqual(context(world).frontier.breadSack, {foundEvent, decision});
    assert.deepEqual(maraMemory(world), [decision.eventId]);
    assert.equal(breadGoal(world).done, false);
    assert.equal(describeGoal(world.state,world.catalog,breadGoal(world)).nextAction.state,'waiting');

    openGate(world);
    assert.equal(context(world).frontier.breadSack.receipt, undefined);
    assert.equal(breadGoal(world).target, returnTo);
    assert.equal(breadGoal(world).done, false);
    const ready=describeGoal(world.state,world.catalog,breadGoal(world));
    assert.equal(ready.nextAction.state,to==='village'?'ready_to_turn_in':'active');
    assert.equal(ready.nextAction.actionKind,to==='village'?'turn_in':'inspect');
    assert.equal(ready.nextAction.targetId,returnTo);
    assert.ok(ready.nextAction.nextExit);
    const turnIn=()=>deriveQuestMarkers(world.state,world.catalog).find(m=>m.goalId===ready.goal.id && m.kind==='turn_in');
    assert.equal(turnIn()?.targetId,to==='village'?white.mara:undefined);
    at(world, returnTo);
    const grain=world.state.player.bag.grain;
    assert.ok(world.whiteAction('bread-receipt', returnTo).ok);
    assert.equal(world.whiteAction('bread-receipt', returnTo).ok,false);
    assert.equal(world.state.player.bag.grain,grain+(to==='village'?1:0));
    assert.equal(turnIn(),undefined);

    const eventId = world.state.whitebriar.breadSack.receiptEvent;
    assert.deepEqual(context(world).frontier.breadSack.receipt, {eventId, kind});
    assert.deepEqual(maraMemory(world), to === 'village' ? [decision.eventId, eventId] : [decision.eventId]);
    assert.equal(breadGoal(world).done, true);
    assert.match(breadGoal(world).text, to === 'village' ? /领走了一份口粮/ : /扎在马车上/);
    const prompt=episodePrompt({activity:{world:context(world)}});
    const visible=JSON.parse(prompt.split('\n\n').find(part=>part.startsWith('{')));
    assert.deepEqual(visible.world.frontier.breadSack,{foundEvent,decision,receipt:{eventId,kind}});
    assert.match(prompt,/装车[^。]*送达/);
  });
}
