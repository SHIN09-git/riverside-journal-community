// Offline companion to the film. Use the real proposal parser, options and state transitions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { acceptsTrial, previewTrial } from '../src/contracts/field-trial.ts';
import { parseDestinationDraft } from '../src/server/journey-agent.mjs';
import { fieldOptions, replayField } from '../src/world/field.ts';
import { answers, signals, tied } from '../src/world/signal.ts';

const take = JSON.parse(readFileSync(new URL('../docs/streaming/take.json', import.meta.url), 'utf8'));

function parse({ goal, draft }, previous) {
  // A local envelope in place of the live chat and save. Only the previous result crosses this boundary.
  const request = {
    journey: { kind: 'chapter', goal, intentEventId: 'demo:1' },
    activity: {
      world: { places: [], regions: [], people: [], fixtures: [] },
      clues: [{ eventId: 'demo:1' }], causalEvents: [{ eventId: 'demo:1' }]
    },
    planningFacts: { capabilities: ['choice-actions/v1'] }
  };
  if (previous) {
    request.fieldSource = { region: 'prior', hash: 'local-demo', eventId: 'demo:2', result: previous };
  }
  if (draft.proposal.kind === 'episode') request.deliveryScope = 'complete_scene';
  return parseDestinationDraft(request, draft).episode;
}

function compile(stop, previous) {
  return parse(stop, previous).field;
}

function play(field, { region, actions }, length = actions.length) {
  const inputs = actions.slice(0, length).map(([at, key], i) => ({ at, key, serial: i + 1 }));
  return replayField(field, { region, inputs });
}

const canOpen = (field, q) => fieldOptions(field, q, 'desk').some(o => o.key.startsWith('sig-admit-'));

test('从末班车到夜班车，重放影片中的四次结算', t => {
  let previous;
  for (const stop of take) {
    const field = compile(stop, previous);
    const q = play(field, stop);
    assert.equal(q.result, stop.result);
    if (field.kind === 'harbour') {
      assert.equal(signals(field).helper, '末班车司机');
      assert.ok(tied(q.signal));
      assert.equal(q.signal.checks.left, true);
    }
    if (field.kind === 'signal') {
      assert.deepEqual(q.signal.replies, { left: 'ssl', right: 'sll' });
      assert.equal(q.signal.admitted, 'right');
    }
    previous = q.result;
    t.diagnostic(`${stop.region}  ${field.kind} → ${q.result}`);
  }
  assert.equal(previous, 'private-call');
});

test('总闸换一边，行李房就要换一种办法', () => {
  const [first, next] = take;
  const clinic = { ...first, actions: [['left', 'left'], ['desk', 'lock']] };
  const field = compile(first);
  assert.equal(compile(next, play(field, first).result).kind, 'shunt');
  assert.equal(compile(next, play(field, clinic).result).kind, 'audit');
});

test('改变广告牌学哪一次，其他条件不变', t => {
  const original = take.at(-1);
  const changed = structuredClone(original);
  changed.draft.proposal.content.signal.copy = 'latest';
  for (const stop of [original, changed]) {
    const field = compile(stop, take.at(-2).result);
    const q = play(field, stop, 4); // pact, decoy, open broadcast, reveal
    const first = field.signal.copy === 'first';
    assert.equal(tied(q.signal), !first);
    assert.equal(canOpen(field, q), first);
    t.diagnostic(`${field.signal.copy}  ${answers(q.signal)}  ${first ? '可以开闸' : '先查热源'}`);
    if (!first) {
      assert.throws(() => play(field, stop, 5));
      const retry = structuredClone(stop);
      retry.actions.splice(4, 0, ['right', 'sig-probe']);
      assert.equal(play(field, retry, 5).signal.checks.right, true);
      assert.equal(play(field, retry).result, 'private-call');
    }
  }
});

test('交稿不能替玩家写出左右答案', () => {
  const bad = structuredClone(take.at(-1));
  bad.draft.proposal.content.voice = '你去放行右边那辆车。';
  assert.throws(() => compile(bad), /答案/);
});

test('改道去小院，琴谱由游戏出题，邀请谁和说什么由本局交稿决定', t => {
  const encore = JSON.parse(readFileSync(new URL('../docs/streaming/encore.json', import.meta.url), 'utf8'));
  const { seed, keys, decisions, draft } = encore;
  const { moments } = parse(encore);
  const moment = id => moments.find(m => m.id === id);
  const [start, play, invite, finish] = decisions;
  const device = moment(moment('start').choices[start].next);
  const { trial } = device;
  assert.equal(trial, 'echo');
  const moves = keys.map(k => k - 1);
  assert.deepEqual(previewTrial(trial, seed, []).tune, moves);
  assert.ok(acceptsTrial(trial, seed, moves));
  assert.ok(!acceptsTrial(trial, seed, moves.slice(1)));
  assert.ok(!acceptsTrial(trial, seed, [(moves[0] + 1) % 5, ...moves.slice(1)]));

  const fork = moment(device.choices[play].next);
  const written = draft.proposal.content;
  const { call, quiet, visitor, greeting } = written.aftermath;
  assert.equal(fork.text, written.aftermath.fork);
  assert.deepEqual(fork.choices.map(c => c.label), [call, quiet]);
  const invited = moment(fork.choices[invite].next).choices[finish];
  const window = moment(fork.choices[1 - invite].next).choices[finish];
  assert.equal(invited.visitor.name, visitor);
  assert.equal(invited.visitor.text, greeting);
  assert.equal(invited.witness.text, written.publicReply);
  assert.ok(!window.visitor);
  assert.equal(window.witness.text, written.privateReply);
  t.diagnostic(keys.join(' ') + '  ' + call + ' → ' + visitor + '「' + greeting + '」');
  t.diagnostic(quiet + ' → ' + window.witness.text);
});
