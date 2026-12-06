import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

test('慢任务及排队的口信能发布，主动取消和恢复仍按原任务处理', async (t) => {
  const temp = await mkdtemp(path.join(tmpdir(), 'riverside-post-'));
  Object.assign(process.env, {
    RIVERSIDE_RUNTIME_DIR: temp,
    RIVERSIDE_AGENT: 'mock',
    RIVERSIDE_MOCK_MS: '180'
  });
  const { startJourney, cancelJourney, journeyFor, restoreJobs } = await import('../src/server/journeys.mjs');
  const { offersFor } = await import('../src/server/packages.mjs');
  const req = () => ({
    target: { worldId: randomUUID(), branchId: randomUUID() },
    intent: '北岸的蓝帆',
    quest: 'available',
    donated: 0
  });
  try {
    await restoreJobs();
    const first = req(),
      second = req(),
      third = req();
    const [a, b] = await Promise.all([startJourney(first, 'test'), startJourney(first, 'test')]);
    assert.equal(a.id, b.id);
    await cancelJourney(first.target);
    const clock = Date.now.bind(Date);
    let offset = 0;
    t.mock.method(Date, 'now', () => clock() + offset);
    const running = await startJourney(second, 'test');
    const queued = await startJourney(third, 'test');
    assert.equal(journeyFor(third.target).stage, 'queued');
    offset = 8 * 60 * 1000;
    const until = clock() + 45_000;
    const receiptPath = path.join(temp, 'journeys', queued.id, 'package-receipt.json');
    let receipt;
    while (!receipt) {
      assert.notEqual(journeyFor(third.target).stage, 'failed');
      assert.ok(clock() < until, '等待测试任务的发布回执落盘');
      try {
        receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await sleep(20);
      }
    }
    assert.equal(receipt.contentHash, journeyFor(third.target).hash);
    assert.equal(journeyFor(first.target).stage, 'cancelled');
    assert.deepEqual(await offersFor(first.target), []);
    assert.equal(journeyFor(second.target).stage, 'published');
    assert.equal(journeyFor(second.target).attempt, 1);
    assert.equal((await offersFor(second.target)).length, 1);
    assert.ok(journeyFor(second.target).times.published - running.times.submitted >= offset);
    const restarted = await import('../src/server/journeys.mjs?restart-journey-queue');
    await restarted.restoreJobs();
    assert.equal((await restarted.startJourney(second, 'test')).id, running.id);
    assert.equal(restarted.journeyFor(second.target).stage, 'published');
  } finally {
    if (path.dirname(temp) === path.resolve(tmpdir()) && path.basename(temp).startsWith('riverside-post-'))
      await rm(temp, { recursive: true, force: true });
  }
});
