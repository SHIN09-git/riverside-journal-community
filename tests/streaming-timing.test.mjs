// Only the two captured transitions are observations. Controls mutate copies of the trace.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { analyze } from '../scripts/continuity-report.mjs';

const trace = JSON.parse(await readFile(new URL('../docs/streaming/timing.json', import.meta.url), 'utf8'));
const lookup = (report, id) => report.rows.find(row => row.order === 'choice-' + id);

test('两次录制都在选通道之前通路，交稿、通路、进入各有记录', t => {
  const report = analyze(trace);
  assert.deepEqual(report.clocks.drift, []);
  assert.deepEqual(report.clocks.errors, []);
  assert.equal(report.rows.length, 2);
  for (const [id, prepared, eligible, route, demand, entered, lead, writeBytes, reviewBytes] of [
    ['viaduct', 19783, 50193, 51659, 57571, 57695, 5911.5, 2880, 48165],
    ['courtyard', 27916, 43077, 44725, 55021, 55140, 10295.9, 123728, 60053]
  ]) {
    const row = lookup(report, id);
    assert.deepEqual(row.errors, []);
    assert.equal(row.delivery, true);
    assert.equal(row.demandVia, 'passage');
    const time = row.time;
    assert.deepEqual([time.preparedReady, time.bindingReady, time.playable, time.departureDemand, time.entered],
      [prepared, eligible, route, demand, entered]);
    assert.ok(time.entered < time.firstAction && time.firstAction < time.resolved);
    assert.equal(row.waitMs, 0);
    assert.equal(row.voluntaryStayMs, lead);
    const calls = trace.calls.filter(c => c.worldId === id);
    assert.deepEqual(calls.map(c => [c.purpose, c.promptBytes]), [['author', writeBytes], ['review', reviewBytes]]);
    for (const { promptBytes, excerpt: x } of calls) {
      assert.equal(x.schemaLineBytes + x.contextLineBytes + x.remainingBytes, promptBytes);
    }
    t.diagnostic(`${id} · 提前通路 ${lead} ms · 写稿与审读请求合计 ${writeBytes + reviewBytes} B`);
  }
});

test('对照实验 · 激活的是另一版地图，不能从收稿或进入推算零等待', () => {
  const otherMap = structuredClone(trace);
  otherMap.marks.find(m => m.worldId === 'viaduct' && m.kind === 'activated').hash = 'old-map';
  const report = analyze(otherMap);
  const row = lookup(report, 'viaduct');
  assert.equal(row.delivery, false);
  assert.equal(row.time.playable, null);
  assert.equal(row.readyAtDemand, null);
  assert.equal(row.waitMs, null);
  assert.equal(lookup(report, 'courtyard').waitMs, 0);
});

test('对照实验 · 提前 6.5 秒从手记要求出发，能测出等路的时间', () => {
  const early = structuredClone(trace);
  const i = early.marks.findIndex(m => m.worldId === 'viaduct' && m.kind === 'packageLoaded');
  const passage = early.marks.find(m => m.worldId === 'viaduct' && m.kind === 'departureDemand');
  // Insert a first demand before the map loads, keeping the original passage and entry.
  const { worldId, branchId, run, order, origin, at, tick } = passage;
  for (const m of early.marks.slice(i)) if (m.run === run) m.seq++;
  early.marks.splice(i, 0, { worldId, branchId, run, order, origin, at: at - 6500, tick: tick - 6500,
    seq: early.marks[i].seq - 1, kind: 'departureDemand', reason: 'book' });
  const row = lookup(analyze(early), 'viaduct');
  assert.deepEqual(row.errors, []);
  assert.equal(row.demandVia, 'book');
  assert.equal(row.preparedAtDemand, true);
  assert.equal(row.readyAtDemand, false);
  assert.equal(row.waitMs, 588.5);
});
