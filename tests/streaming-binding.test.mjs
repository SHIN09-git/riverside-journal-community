// Real proposals and input replay, with a local world and synthetic event envelopes.
// No server, saved game, chat session or network is needed.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { white } from '../src/contracts/whitebriar.ts';
import { addFieldFacts, bindField, verifyFieldOptions } from '../src/server/field-author.mjs';
import { parseDestinationDraft } from '../src/server/journey-agent.mjs';
import { authorWorld } from '../src/world/episodes.ts';
import { replayField } from '../src/world/field.ts';
import { signals } from '../src/world/signal.ts';
import { newAdventure, WorldStore } from '../src/world/store.ts';

const tape = new URL('../docs/streaming/take.json', import.meta.url);
const [station, luggage, pier] = JSON.parse(await readFile(tape, 'utf8'));

function order(store, stop) {
  const world = authorWorld(store.state, store.catalog);
  const anchor = world.places.find(p => p.id === white.ivy);
  const choice = { eventId: 'demo:1' };
  return {
    journey: { kind: 'chapter', goal: stop.goal, intentEventId: choice.eventId,
      anchorId: anchor.id, sourceRegion: anchor.region },
    story: { origin: anchor.region },
    target: { worldId: store.state.worldId, branchId: store.state.branchId },
    activity: { world, clues: [choice], causalEvents: [choice] },
    planningFacts: { capabilities: ['choice-actions/v1'] },
    deliveryScope: 'complete_scene',
    upcoming: { selectedAtEventId: choice.eventId }
  };
}

// Keep the recorded action fixed. A different installed map must invalidate its evidence.
function afterChapter(request, kind, result, installed = 'source-v1') {
  const { worldId } = request.target;
  const region = 'prior-scene';
  const action = {
    worldId, eventId: 'demo:2', eventSeq: 2, kind: 'choice_committed', origin: 'player', targetIds: [region],
    payload: { terminal: true, opportunityId: region, nodeId: 'field-' + kind, field: { kind, hash: 'source-v1', result } }
  };
  const end = {
    worldId, eventSeq: 3, kind: 'chapter_transition', origin: 'world',
    targetIds: [region], causeEventIds: [action.eventId], payload: { state: 'completed' }
  };
  const branch = {
    events: new Map([[action.eventId, action]]),
    latest: { worldSummary: { candidateFacts: { packages: { [region]: installed } } } }
  };
  return addFieldFacts(branch, structuredClone(request), { result: end });
}

function replay(field, actions) {
  const inputs = actions.map(([at, key], i) => ({ at, key, serial: i + 1 }));
  return replayField(field, { inputs }).result;
}

test('同一份行李房交稿，等玩家落闸再决定玩法', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'rv-late-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new WorldStore(newAdventure('offline'));
  const before = order(store, luggage);
  const draft = parseDestinationDraft(before, luggage.draft);
  const checked = await verifyFieldOptions(before, draft, root, 'river/event-000001', new AbortController().signal);
  assert.deepEqual(Object.keys(checked).sort(), ['care', 'rail']);
  assert.notEqual(checked.care.hash, checked.rail.hash);

  const relay = parseDestinationDraft(order(store, station), station.draft).episode.field;
  assert.equal(replay(relay, [['right', 'right']]), undefined);
  assert.throws(() => bindField(before, before, draft, checked), /等待实际结算凭据/);

  const cases = [
    ['left', 'care', 'audit', 'verified', '守闸人',
      [['witness', 'number'], ['right', 'punch'], ['desk', 'try-1'], ['desk', 'claim']]],
    ['right', 'rail', 'shunt', 'transferred', '末班车司机', luggage.actions]
  ];
  for (const [side, power, task, handoff, helper, actions] of cases) {
    const result = replay(relay, [[side, side], ['desk', 'lock']]);
    assert.equal(result, power);
    const stale = afterChapter(before, relay.kind, result, 'source-v2');
    assert.equal(stale.fieldSource, undefined);
    assert.throws(() => bindField(before, stale, draft, checked), /等待实际结算凭据/);
    const after = afterChapter(before, relay.kind, result);
    const { draft: bound, variant } = bindField(before, after, draft, checked);
    assert.equal(variant.checkedHash, checked[result].hash);
    assert.equal(bound.episode.field.kind, task);
    assert.equal(bound.arrival, luggage.draft.proposal.content.arrival);
    assert.deepEqual(bound.episode.field.source, after.fieldSource);
    const receipt = replay(bound.episode.field, actions);
    assert.equal(receipt, handoff);
    const onward = afterChapter(order(store, pier), task, receipt);
    const harbour = parseDestinationDraft(onward, pier.draft).episode.field;
    assert.equal(signals(harbour).helper, helper);
    const other = result === 'care' ? 'rail' : 'care';
    assert.throws(() => bindField(before, after, draft, { [result]: checked[other] }), /未经预检/);
    t.diagnostic([result, task, receipt, helper].join(' → '));
  }
});
