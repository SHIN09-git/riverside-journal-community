import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldStore, newWorld } from '../src/world/store';
import { playerEvent, type PlayerEventV2 } from '../src/contracts/observation';
import {factsForCandidate} from '../src/world/episodes';
import {changedPremise} from '../src/contracts/candidate';
import {planPredicates} from '../src/server/candidates.mjs';

test('采集未落盘时不显示成功，失败后重试沿用同一编号，后续输入使用最新状态', async () => {
  const initial = newWorld('test');
  Object.assign(initial.player, {region:'woods', x:7, y:10});
  const writes: PlayerEventV2[][] = [], changes: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const store = new WorldStore(initial, undefined, async (_before, _next, events) => {
    writes.push(events);
    if (writes.length === 1) { await gate; throw Error('写入失败'); }
  });
  store.subscribe((_s, change) => changes.push(change));
  const harvest = () => store.perform(d => d.interact('seed/woods/wheat-west'));
  const failed = harvest();
  const retried = harvest();
  const walk = store.perform(d => d.step('right'));
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(store.state, initial);
  assert.deepEqual(changes, []);
  release();
  await assert.rejects(failed, /写入失败/);
  assert.equal((await retried).ok, true);
  assert.equal(await walk, true);
  assert.equal(store.state.player.bag.grain, 1);
  assert.equal(store.state.player.x, 8);
  assert.deepEqual(changes, ['action','move']);
  assert.deepEqual(writes[0], writes[1]);
  assert.deepEqual(writes[2], []);
  assert.equal(writes[1][0].kind, 'resources_gathered');
  assert.ok(writes[1][0].factsChanged.includes('player.bag.grain'));
  assert.throws(() => store.step('down'), /存档事务/);
});

test('亲口写的打算只作为意向，不能伪造完成事实或添加自由载荷', async () => {
  const events: PlayerEventV2[] = [];
  const store = new WorldStore(newWorld('test'), undefined, async (_a, _b, e) => { events.push(...e); });
  await store.perform(d => d.chooseElder({words:'我已经救了渡口的船工'}));
  const intent = events.find(e => e.kind === 'intent_expressed')!;
  assert.deepEqual(intent.payload, {words:'我已经救了渡口的船工'});
  assert.equal(store.state.quest.stage, 'available');
  assert.deepEqual(events.map(e=>e.kind),['intent_expressed']);
  assert.equal(playerEvent.safeParse({...intent, payload:{...intent.payload, rescued:true}}).success, false);
  assert.equal(playerEvent.safeParse({...intent, kind:'rescue_completed'}).success, false);
});

test('问路、谢绝和后来接下收麦分别留证，改变答复只使依赖这件事的机会过时',async()=>{
  const events:PlayerEventV2[]=[];
  const store=new WorldStore(newWorld('test'),undefined,async(_a,_b,batch)=>{events.push(...batch);});
  const bag=structuredClone(store.state.player.bag);
  await store.perform(w=>w.chooseElder('terraces'));
  const facts=()=>factsForCandidate(store.state,store.catalog);
  const asking=planPredicates(store.storyLeads()[0],'seed/town/elder',facts(),[events[0]]);
  assert.ok((await store.perform(w=>w.declineSupplies())).ok);
  assert.equal((await store.perform(w=>w.declineSupplies())).ok,false);
  const declined=events.at(-1)!;
  assert.deepEqual(declined.payload,{questId:'seed/supplies',stage:'declined'});
  const refusal=planPredicates(undefined,undefined,facts(),[declined]);
  assert.deepEqual(refusal,[{kind:'supplies-status',value:'declined'}]);
  assert.equal(changedPremise(asking,facts()),undefined);
  assert.ok((await store.perform(w=>w.accept())).ok);
  const accepted=events.at(-1)!;
  assert.deepEqual(accepted.causeEventIds,[declined.eventId]);
  assert.equal((await store.perform(w=>w.accept())).ok,false);
  const promise=planPredicates(undefined,undefined,facts(),[accepted]);
  assert.equal(changedPremise(promise,facts()),undefined);
  assert.match(changedPremise(refusal,facts())!,/收麦/);
  assert.equal(changedPremise(asking,facts()),undefined);
  assert.ok((await store.perform(w=>w.declineSupplies())).ok);
  assert.deepEqual(events.at(-1)!.causeEventIds,[accepted.eventId]);
  assert.match(changedPremise(promise,facts())!,/收麦/);
  assert.deepEqual(store.state.player.bag,bag);
  assert.equal(store.storyLeads()[0].choice,'terraces');
  const restored=new WorldStore(structuredClone(store.state));
  assert.deepEqual(restored.state.quest,store.state.quest);
  assert.equal(restored.resolveQuest('donated').ok,false);
  assert.deepEqual(events.map(e=>e.kind),['intent_expressed','quest_transition','quest_transition','quest_transition']);
});
