import assert from 'node:assert/strict';
import test from 'node:test';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { FERRY_DOCK, RegionCatalog, seedCatalog } from '../content/seed/regions.ts';
import { WorldStore, newWorld, sceneErrand } from '../src/world/store.ts';
import { writeDestination } from '../src/server/destination.mjs';
import { checkPayload, describe, manifestSchema } from '../src/contracts/content.ts';
import { storyDialog } from '../src/client/story-dialog.ts';
import { deriveQuestMarkers, describeGoal, goals } from '../src/world/goals.ts';
import {languageProfileVersion} from '../src/server/author-language.mjs';
import { Authors } from '../src/server/authors.mjs';

async function removeFixture(temp) {
  if (
    path.dirname(path.resolve(temp)) !== path.resolve(tmpdir()) ||
    !path.basename(temp).startsWith('riverside-story-')
  )
    throw Error('测试目录不符');
  await rm(temp, { recursive: true, force: true });
}

test('作者在开局准备，重复打开、取消待写的去处和读入另一个分支各自正确处理', async () => {
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-story-author-'));
  const connections = [];
  const authors = new Authors(async ({ branchId }) => {
    const warm = Promise.withResolvers();
    const writer = {
      id: branchId + connections.length, closed: false, warms: 0, lines: [],
      async warm() { this.warms++; await warm.promise; },
      async draft(_dir, _shape, prompt) { this.lines.push(prompt); return this.id; },
      close() { this.closed = true; }
    };
    connections.push({ writer, warm });
    return writer;
  });
  const target = { worldId: 'same-world', branchId: 'original' };
  const write = (target, prompt, signal = new AbortController().signal) =>
    authors.draft(target, dir, {}, prompt, signal, () => {}, {});
  try {
    authors.prepare(target, 'page-one');
    await Promise.resolve();
    authors.prepare(target, 'page-two');
    const first = connections[0];
    assert.equal(first.writer.warms, 1);
    assert.deepEqual(first.writer.lines, []);
    const cancel = new AbortController();
    const discarded = write(target, '取消的口信', cancel.signal);
    cancel.abort();
    await assert.rejects(discarded, { name: 'AbortError' });
    const promised = write(target, '井边约好的药船');
    authors.release(target, 'page-one');
    first.warm.resolve();
    assert.equal(await promised, first.writer.id);
    assert.equal(await write(target, '接药船上的委托'), first.writer.id);
    const restored = { ...target, branchId: 'restored' };
    assert.notEqual(await write(restored, '恢复后另一处去向'), first.writer.id);
    assert.deepEqual(first.writer.lines,['井边约好的药船', '接药船上的委托']);
    await authors.draft(target,dir,{},'审读这份候选',new AbortController().signal,()=>{},{reviewAttempt:1});
    assert.equal(first.writer.lines.at(-1),'审读这份候选');
    const profile=JSON.parse(await readFile(path.join(dir,'language-profile.json'),'utf8'));
    assert.equal(profile.languageProfileVersion,languageProfileVersion);
    assert.equal(profile.additionalInstructionBytes,0);
    assert.equal(profile.workspaceIdentity,'zh-CN-simple-v1-8e97cd957219');
    assert.equal(authors.status(restored).firstTurn, 'scene');
    assert.equal(connections[1].writer.warms, 0);
    first.writer.close();
    assert.notEqual(await write(target, '原作者退出后沿已保存的线索续写'), first.writer.id);
  } finally {
    authors.closeAll();
    await removeFixture(dir);
  }
  assert.ok(connections.every(({ writer }) => writer.closed));
});

test('玩家亲口选的地点和实物随存档传给作者', () => {
  const store = new WorldStore(newWorld('riverside-m3-words'));
  assert.equal(store.chooseElder({ words: ' ' }).ok, false);
  const words = '去白鹭渡找一条挂蓝灯的船';
  assert.equal(store.chooseElder({ words: ' ' + words + ' ' }).ok, true);
  const resumed = new WorldStore(structuredClone(store.state));
  assert.deepEqual(resumed.storyLeads()[0], {
    origin: 'town', place: '河岸镇', speaker: '桑婆婆', choice: 'custom', detail: words
  });
  assert.equal(resumed.state.quest.stage, 'available');
  assert.ok(resumed.accept().ok);
  assert.equal(resumed.state.quest.stage,'active');
  assert.deepEqual(resumed.storyLeads(),store.storyLeads());
});

test('井边的约定和三种现场任务按地点结算，旧泊口也能接差事', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'riverside-story-test-'));
  try {
    const seed = new WorldStore(newWorld('riverside-m3-story'));
    seed.state.quest = { stage: 'complete', outcome: 'donated' };
    seed.state.facts.donated = 3;
    assert.equal(seed.chooseElder('terraces').ok, true);
    assert.equal(seed.chooseElder('reeds').ok, false);
    assert.equal(seed.state.quest.outcome, 'donated');
    const elder = seed.catalog.get('town').places.find((p) => p.kind === 'elder');
    const other = { id: 'river/other/landing', hash: 'f'.repeat(64), name: '别处的石滩' };
    const waiting = storyDialog(seed, elder, [other]);
    assert.match(waiting.lines.join('\n'), /梯田粮仓/);
    assert.ok(waiting.lines.every((line) => !line.includes(other.name)));
    const promisedRoute = {
      id: 'river/chosen/landing',
      hash: 'b'.repeat(64),
      name: '试验粮仓',
      origin: 'town'
    };
    const arrived = storyDialog(seed, elder, [other, promisedRoute]);
    assert.ok(arrived.lines.some((line) => line.includes(promisedRoute.name)));
    const lead = seed.storyLeads()[0];
    const target = { worldId: seed.state.worldId, branchId: seed.state.branchId };
    const sample = JSON.parse(
      await readFile(new URL('../content/authoring/ferry-sample.json', import.meta.url), 'utf8')
    );
    await assert.rejects(writeDestination(temp, { ...sample, merchant: '陶叔' }, target,
      'river/voyage-previous', FERRY_DOCK), /河岸镇/);
    await assert.rejects(writeDestination(temp, { ...sample, errand: { ...sample.errand,
      request: '看看木斗，回来告诉我。', returnTo: 'elder' } }, target,
      'river/voyage-previous', FERRY_DOCK), /收信人/);
    await assert.rejects(
      writeDestination(temp, sample, target, 'river/voyage-previous', FERRY_DOCK, lead),
      /梯田/
    );
    await writeDestination(temp, sample, target, 'river/voyage-previous', FERRY_DOCK);
    const raw = JSON.parse(await readFile(path.join(temp, 'regions/landing.json'), 'utf8'));
    const manifest = manifestSchema.parse(
      JSON.parse(await readFile(path.join(temp, 'manifest.json'), 'utf8'))
    );
    const encode = (v) => new TextEncoder().encode(JSON.stringify(v));
    async function prepare(map) {
      const files = new Map(
        await Promise.all(
          manifest.files.map(async (name) => [
            name,
            name.startsWith('regions/')
              ? encode(map)
              : name.endsWith('.js')
                ? new TextEncoder().encode('export const evaluate = () => null;')
                : await readFile(path.join(temp, name))
          ])
        )
      );
      return checkPayload(await describe(manifest, files, seed.state.buildId), files);
    }
    const { story: omitted, ...legacy } = raw;
    assert.ok((await prepare(legacy)).region.story);
    await assert.rejects(
      prepare({ ...raw, story: { ...raw.story, objectiveId: raw.story.giverId } }),
      /目标/
    );
    for (const [task, role, ending] of [
      ['inspect', 'landmark', 'elder'],
      ['gather', 'herbs', 'merchant'],
      ['ask', 'keeper', 'guide']
    ]) {
      const map = structuredClone(raw);
      Object.assign(map.story.errand, { task, returnTo: ending });
      map.story.objectiveId = manifest.packageId + '/' + role;
      const pack = await prepare(map),
        store = new WorldStore(structuredClone(seed.state), seedCatalog);
      await store.activate(pack, async () => {});
      const region = pack.region,
        q = sceneErrand(region);
      const approach = (where, person) =>
        Object.assign(store.state.player, { region: where, x: person.x, y: person.y + 1 });
      const marker=kind=>deriveQuestMarkers(store.state,store.catalog).find(m=>m.goalId===region.id && m.kind===kind);
      assert.equal(store.takeErrand().ok, false);
      approach(region.id, q.giver);
      assert.equal(store.leadFrom(region.id), undefined);
      assert.equal(marker('offer').targetId,q.giver.id);
      assert.ok(storyDialog(store,q.giver,[]).replies.some(b=>b.includes('take-errand:'+region.id)));
      assert.equal(store.leadFrom(region.id), undefined);
      assert.equal(store.takeErrand().ok, true);
      assert.equal(store.takeErrand().ok, false);
      assert.equal(marker('offer'),undefined);
      assert.equal(store.reportErrand(region.id, q.receiver.id).ok, false);
      assert.equal(store.storyLeads().at(-1).detail, q.onward);
      assert.equal(store.leadFrom(region.id).after.progress, 'active');
      assert.equal(store.leadFrom(region.id).after.finding, undefined);
      const herb = store.state.player.bag.herb,
        gold = store.state.player.gold;
      approach(region.id, q.objective);
      assert.equal(store.interact(q.objective.id).ok, true);
      assert.equal(store.state.errands[region.id], 'found');
      assert.equal(store.leadFrom(region.id).after.finding, q.finding);
      assert.equal(store.state.player.bag.herb, herb + (task === 'gather' ? 1 : 0));
      assert.equal(store.reportErrand(region.id, q.receiver.id).ok, false);
      assert.equal(marker('turn_in').targetId,q.receiver.id);
      const ready=()=>describeGoal(store.state,store.catalog,goals(store.state,store.catalog).find(g=>g.id===region.id));
      assert.equal(ready().nextAction.actionKind,'turn_in');
      if(ending==='merchant') {
        const all=store.catalog.all, woods=all.woods, town=all.town;
        const moved={...q.receiver,x:11,y:9};
        store.catalog=new RegionCatalog({...all,town:{...town,places:town.places.filter(p=>p.id!==moved.id)},
          woods:{...woods,places:[...woods.places,moved]}},store.catalog.connections);
        assert.equal(marker('turn_in').regionId,'woods');
        assert.equal(ready().nextAction.regionId,'woods');
        assert.equal(marker('turn_in').marker.x,moved.x);
        assert.ok(ready().nextAction.nextExit);
        approach('woods',moved);
      } else approach(ending === 'guide' ? region.id : 'town', q.receiver);
      assert.equal(store.reportErrand(region.id, q.receiver.id).ok, true);
      assert.equal(store.leadFrom(region.id).after.progress, 'done');
      assert.equal(marker('turn_in'),undefined);
      assert.equal(store.reportErrand(region.id, q.receiver.id).ok, false);
      assert.equal(store.state.player.gold, gold + 2);
      if (task === 'gather') {
        delete store.state.errands[region.id];
        approach(region.id, q.giver);
        assert.equal(store.takeErrand().ok, true);
        assert.equal(store.state.errands[region.id], 'found');
        assert.equal(store.state.player.bag.herb, herb + 1);
      }
    }
  } finally {
    await removeFixture(temp);
  }
});

test('信使忙时仍接下 NPC 的约定，重发和服务恢复只兑现一次', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'riverside-story-queue-'));
  try {
    Object.assign(process.env, {
      RIVERSIDE_RUNTIME_DIR: temp,
      RIVERSIDE_AGENT: 'mock',
      RIVERSIDE_MOCK_MS: '160'
    });
    const { restoreJobs, playerActivity, directorFor, journeyEvent } = await import(
      '../src/server/journeys.mjs'
    );
    const w = new WorldStore(newWorld('riverside-m3-story'));
    const target = { worldId: w.state.worldId, branchId: w.state.branchId };
    const base = {
      target,
      donated: 0,
      quest: 'available',
      region: '河岸镇',
      known: [],
      observedAt: Date.now(),
      evidence: [{ kind: 'walk', text: '在井边走动。' }]
    };
    await restoreJobs();
    await playerActivity(base, w.state.buildId);
    w.chooseElder('reeds');
    const story = w.storyLeads()[0];
    const promised = {
      ...base,
      quest: 'active',
      story,
      observedAt: Date.now(),
      evidence: [{ kind: 'quest', text: story.detail }]
    };
    assert.equal((await playerActivity({ ...promised, anticipating: true }, w.state.buildId)).total, 1);
    await Promise.all([playerActivity(promised, w.state.buildId), playerActivity(promised, w.state.buildId)]);
    assert.equal(directorFor(target).total, 2);
    const deadline = Date.now() + 15000;
    while (directorFor(target).latest.stage !== 'published') {
      assert.notEqual(directorFor(target).latest.stage, 'failed');
      assert.ok(Date.now() < deadline);
      await delay(25);
    }
    await restoreJobs();
    const both = directorFor(target).recent;
    const prompt=await readFile(path.join(temp,'journeys',both[1].id,'prompt.txt'),'utf8');
    assert.match(prompt,/由渡船人接入航线/);
    assert.doesNotMatch(prompt,/85 字/);
    const text=JSON.parse(await readFile(path.join(temp,'journeys',both[1].id,'player-text-1.json'),'utf8'));
    for(const field of ['name','arrival','merchant','greeting','donorGreeting','guide','rumor','featureName','featureText','errand.request','errand.finding','errand.reply','errand.onward'])
      assert.ok(text.some(line=>line.path===field && line.text),field);
    assert.ok(both[1].times.started >= both[0].times.published);
    assert.equal(both[1].basis.text, story.detail);
    const mark = (kind, detail, at) =>
      journeyEvent({
        target,
        origin: story.origin,
        kind,
        detail,
        at,
        eventId: crypto.randomUUID()
      });
    await mark('ready', both[1].hash, both[1].times.published);
    const later = await mark('demand', '向婆婆问路', Date.now());
    assert.equal(later.id, both[1].id);
    assert.ok(later.bufferMs >= later.readyMs);
    assert.equal(later.gapMs, 0);
    assert.equal(directorFor(target).recent[0].readyMs, null);
    assert.equal((await playerActivity({ ...promised, observedAt: Date.now() }, w.state.buildId)).total, 2);
  } finally {
    await removeFixture(temp);
  }
});
