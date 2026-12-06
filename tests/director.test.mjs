import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

test('主动任务按分支去重，在新行动时续接，两处泊口和旧驿门可在同一存档恢复', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'riverside-director-test-'));
  Object.assign(process.env, {
    RIVERSIDE_RUNTIME_DIR: temp,
    RIVERSIDE_AGENT: 'mock',
    RIVERSIDE_MOCK_MS: '70',
    RIVERSIDE_AUTONOMY: 'on'
  });
  const { restoreJobs, playerActivity, directorFor, startJourney, cancelJourney } = await import(
    '../src/server/journeys.mjs'
  );
  const { packageFile, packCandidate, publishBuilt, marketSource } = await import(
    '../src/server/packages.mjs'
  );
  const { WorldStore, newWorld } = await import('../src/world/store.ts');
  const { checkDescriptor, checkPayload } = await import('../src/contracts/content.ts');
  const { restoreWorld } = await import('../src/runtime/packages.ts');
  async function load(hash) {
    const descriptor = await checkDescriptor(JSON.parse(await packageFile(hash, 'descriptor.json')), hash);
    const files = new Map(
      await Promise.all(descriptor.payloadFiles.map(async (f) => [f.path, await packageFile(hash, f.path)]))
    );
    return checkPayload(descriptor, files);
  }
  const store = new WorldStore(newWorld('riverside-m2-test')),
    target = { worldId: store.state.worldId, branchId: store.state.branchId };
  const pulse = (text) => ({
    target,
    observedAt: Date.now(),
    region: '河岸镇',
    known: [],
    quest: 'donated',
    donated: 3,
    evidence: [{ kind: 'quest', text }]
  });
  // A play heartbeat received while publication is finishing is intentionally ignored.
  // Send the next heartbeat with the same evidence, as the client does during play.
  async function nextActivity(activity, buildId, number) {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const state = await playerActivity({...activity, observedAt:Date.now()}, buildId);
      if (state.total >= number) {
        assert.equal(state.total, number);
        assert.equal(state.latest.number, number);
        return;
      }
      await delay(25);
    }
    assert.fail('新行动没有触发第 '+number+' 项任务：'+JSON.stringify(directorFor(target).latest));
  }
  const wait = async (expected = 'published') => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const { latest } = directorFor(target);
      if (latest.stage === expected) return latest;
      if (latest.stage === 'failed') throw Error(latest.error);
      await delay(15);
    }
    throw Error('测试任务未发布');
  };
  try {
    await restoreJobs();
    assert.equal(directorFor(target).total, 0);
    const old = await publishBuilt(await packCandidate(marketSource, target, store.state.buildId));
    await store.activate(await load(old.contentHash), async () => {});
    const migrated = await restoreWorld(store.state, 'riverside-m3-test', load);
    const current = new WorldStore(migrated.state, migrated.catalog);
    const event = pulse('把三份粮捐给镇上的粮仓。');
    const both = await Promise.all([
      playerActivity(event, current.state.buildId),
      playerActivity(event, current.state.buildId)
    ]);
    assert.equal(both[0].latest.id, both[1].latest.id);
    const letter = await startJourney(
      { target, intent: '一封独立口信', quest: 'active', donated: 0 },
      current.state.buildId
    );
    assert.equal(letter.stage, 'queued');
    await cancelJourney(target);
    const first = await wait();
    await delay(60);
    await restoreJobs();
    assert.equal((await playerActivity(event, current.state.buildId)).total, 1);
    const secondEvent = pulse('在货摊买了口粮。');
    await nextActivity(secondEvent, current.state.buildId, 2);
    const second = await wait();
    assert.equal(second.number, 2);
    assert.deepEqual(second.basis, secondEvent.evidence[0]);
    assert.ok(second.times.started >= first.times.published);
    assert.equal(directorFor({ ...target, branchId: crypto.randomUUID() }).total, 0);
    for (const job of [first, second])
      assert.equal((await current.activate(await load(job.hash), async () => {})).phase, 'active');
    const refs = current.state.activePackages;
    assert.deepEqual(
      refs.map((p) => p.anchorId),
      ['seed/north-road/exit', 'seed/town/ferryman', 'seed/town/ferryman']
    );
    assert.equal(
      current.catalog.get('road').exits.some((e) => e.to === refs[0].regionId),
      true
    );
    assert.equal(current.boardFerry(refs[1].regionId).ok, false);
    Object.assign(current.state.player, { x: 10, y: 15 });
    assert.equal(current.boardFerry(refs[2].regionId).ok, true);
    const loaded = await restoreWorld(current.state, current.state.buildId, load);
    assert.deepEqual(loaded.state, current.state);
    assert.equal(loaded.catalog.get(refs[2].regionId).exits[0].to, 'town');
    await restoreJobs();
    assert.equal(directorFor(target).total, 2);
    await nextActivity({ ...pulse('又一次去渡口。'), known: ['芦湾第3埠'] }, current.state.buildId, 3);
    const failed = await wait('failed');
    assert.match(failed.error,/可以重试/);
    const statePath=path.join(temp,'journeys',failed.id,'state.json');
    let snapshot;
    for(let attempt=0;attempt<80;attempt++) {
      snapshot=JSON.parse(await readFile(statePath,'utf8'));
      if(snapshot.stage==='failed') break;
      await delay(10);
    }
    assert.match(snapshot.failureDetail,/与已有地点同名/);
    assert.deepEqual(snapshot.production.checkpoint.errors.map(({code,pointer})=>[code,pointer]),
      [['duplicate_destination_name','/name']]);
    assert.equal((await playerActivity(pulse('继续行走。'), current.state.buildId)).latest.id, failed.id);
    const retry={...pulse('回去找船工。'),retryId:failed.id};
    const retried=await Promise.all([playerActivity(retry,current.state.buildId),playerActivity(retry,current.state.buildId)]);
    assert.equal(retried[0].latest.id,retried[1].latest.id);
    assert.equal((await wait()).number, 4);
  } finally {
    if (
      path.dirname(temp) === path.resolve(tmpdir()) &&
      path.basename(temp).startsWith('riverside-director-test-')
    )
      await rm(temp, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
});
