import assert from 'node:assert/strict';
import path from 'node:path';
import { cp, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export async function verifyContinuousPlay({ page, saved, until, origin, art, btn, tile, whenState }) {
  const first = await saved(),
    query = new URLSearchParams({ worldId: first.worldId, branchId: first.branchId });
  const status = async () => (await fetch(origin + '/api/journey/director?' + query)).json();
  await page.keyboard.press('ArrowRight', { delay: 55 });
  await page.keyboard.press('ArrowLeft', { delay: 55 });
  await tile(18, 10);
  await btn('先替你收麦').waitFor();
  assert.equal((await status()).total, 0, '开场走动不会替玩家选去处');
  await btn('先替你收麦').click();
  await until(async () => (await status()).latest?.stage === 'published', '采粮委托带来第一条自由航线');
  const deadline = Date.now() + 35000;
  let turns = 0;
  while ((await status()).total < 4) {
    assert.ok(Date.now() < deadline, '持续行走期间应当连续发起四趟探路');
    await page.keyboard.press(turns++ % 2 === 0 ? 'ArrowRight' : 'ArrowLeft', { delay: 55 });
    await delay(180);
  }
  const jobs = await until(async () => {
    const s = await status();
    return s.latest?.stage === 'published' && s.recent;
  }, '最后一条航线发布');
  await delay(2200);
  assert.equal((await status()).total, 4);
  assert.deepEqual(
    jobs.map((j) => j.number),
    [1, 2, 3, 4]
  );
  const idle = jobs.slice(1).map((j, i) => j.times.started - jobs[i].times.published);
  assert.ok(idle.every((n) => n >= 0));
  assert.equal(jobs[0].basis.kind, 'quest');
  assert.ok(jobs.slice(1).every((j) => j.trigger.kind === 'walk'));
  assert.ok(jobs.every((j) => j.evidence.some((e) => e.kind === j.basis.kind && e.text === j.basis.text)));
  await btn('打开游戏菜单').click();
  await page.locator('#delivery summary').click();
  await btn('暂停主动开发').click();
  await whenState((s) => s.directorPaused, '暂停新增航线');
  await btn('继续游戏').click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await tile(9, 15);
  await btn('查看渡口航线').click();
  const chosen = jobs.at(-1);
  await btn('乘船去' + chosen.name).click();
  const arrived = await whenState(
    (s) => s.activePackages.some((p) => p.contentHash === chosen.hash && p.regionId === s.player.region),
    '第一站直接选择第四处'
  );
  assert.deepEqual(
    arrived.facts.visited.filter((id) => id.startsWith('river/voyage-')),
    [arrived.player.region]
  );
  const report = {
    source: 'mock',
    buildId: first.buildId,
    turns,
    idleBetweenJobsMs: idle,
    jobCountWhenStopped: 4,
    firstDestinationNumber: chosen.number,
    times: jobs.map((j) => ({
      number: j.number,
      submitted: j.times.submitted,
      started: j.times.started,
      published: j.times.published
    }))
  };
  await writeFile(path.join(art, 'director-continuous.json'), JSON.stringify(report, null, 2));
  console.log(
    '连续移动时完成四趟开发，任务之间的空闲毫秒数 ' +
      idle.join('、') +
      '。停步后没有新增任务，第一站直接去了第四处。'
  );
}

export async function verifyAutonomousRoutes({
  page,
  saved,
  btn,
  travel,
  tile,
  whenState,
  until,
  origin,
  art,
  mode,
  temp,
  errors,
  profile
}) {
  const seed = await saved(),
    query = new URLSearchParams({ worldId: seed.worldId, branchId: seed.branchId });
  const status = async () => (await fetch(origin + '/api/journey/director?' + query)).json();
  const doc = await page.evaluate(() => performance.timeOrigin);
  let letters = 0;
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/api/journey/start') letters++;
  });
  async function waitProject(number, stage) {
    return until(
      async () => {
        const s = await status(),
          j = s.recent.find((t) => t.number === number);
        if (j?.error) throw Error(j.error);
        return j && (!stage || j.stage === stage) && j;
      },
      '主动任务 ' + number + ' ' + (stage ?? ''),
      320000
    );
  }
  async function mapOf(j) {
    const base = origin + '/packages/' + j.hash + '/';
    const descriptor = await (await fetch(base + 'descriptor.json')).json();
    assert.equal(descriptor.manifest.attachment.anchorId, 'seed/town/ferryman');
    const map = await (
      await fetch(base + descriptor.manifest.files.find((p) => p.startsWith('regions/')))
    ).json();
    return {
      map,
      merchant: map.places.find((p) => p.kind === 'merchant'),
      guide: map.places.find((p) => p.appearance === 'ferryman')
    };
  }
  async function sail(name, id) {
    await btn('查看渡口航线').click();
    await btn('乘船去' + name).click();
    await whenState((s) => s.player.region === id, '抵达' + name);
  }
  await delay(2200);
  assert.equal((await status()).total, 0);
  await page.keyboard.press('e');
  await btn('先替你收麦').click();
  const start = await waitProject(1);
  console.log('第一趟由开场行动触发 ' + start.id);
  await travel('林地', 'woods');
  for (const [x, y, n] of [
    [6, 10, 1],
    [10, 9, 2],
    [13, 7, 3]
  ]) {
    await tile(x, y);
    await whenState((s) => s.player.bag.grain === n, '采麦');
  }
  await tile(10, 15);
  await whenState((s) => s.player.bag.herb === 2, '采药');
  await travel('河岸镇', 'town');
  await tile(18, 10);
  await btn('捐出 3 份粮食').click();
  await whenState((s) => s.quest.outcome === 'donated', '捐粮');
  await btn('打开游戏菜单').click();
  const first = await waitProject(1, 'published');
  await delay(2300);
  assert.equal((await status()).total, 1, '结果到达和暂停页轮询不能启动第二个任务');
  await btn('继续游戏').click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await whenState((s) => s.activePackages.some((p) => p.contentHash === first.hash), '首条航线写入存档');
  await tile(26, 15);
  await btn('卖出').click();
  await btn('卖出 · 3 金币').click();
  await page.keyboard.press('Escape');
  const next = await waitProject(2);
  assert.ok(next.evidence.some((e) => e.text.includes('捐出 3 份粮食')));
  const beforeVisit = await saved();
  assert.ok(!beforeVisit.facts.visited.some((r) => r.startsWith('river/voyage-')));
  console.log('第二趟已经开始，角色还没走进第一处；后台拿到了捐粮记录 ' + next.id);
  await btn('打开游戏菜单').click();
  await page.locator('#delivery summary').click();
  await btn('暂停主动开发').click();
  await whenState((s) => s.directorPaused === true, '暂停新增任务');
  await btn('继续游戏').click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  const one = await mapOf(first);
  await tile(9, 15);
  await sail(first.name, one.map.id);
  await tile(one.merchant.x, one.merchant.y);
  const buy = page.getByRole('button', { name: /^买 1 份 · \d+ 金币$/ });
  await buy.click();
  await whenState((s) => s.player.bag.grain === 1, '在第一处成交');
  await btn('离开货摊').click();
  const second = await waitProject(2, 'published'),
    two = await mapOf(second);
  assert.ok(second.times.started >= first.times.published);
  assert.notEqual(first.hash, second.hash);
  assert.notEqual(first.name, second.name);
  assert.notEqual(second.basis.kind, 'walk', '已有捐粮和采集记录时，用具体行动为开发依据');
  for (const j of [first, second]) {
    assert.ok(j.evidence.some((e) => e.kind === j.basis.kind && e.text === j.basis.text));
    assert.ok(j.possibility);
    await cp(path.join(temp, 'runtime', 'packages', j.hash), path.join(art, 'generated', j.hash), {
      recursive: true
    });
  }
  await tile(one.guide.x, one.guide.y);
  await sail(second.name, two.map.id);
  await page.screenshot({ path: path.join(art, 'director-' + mode + '-landing.png') });
  await travel('河岸镇', 'town');
  await tile(9, 15);
  await sail(first.name, one.map.id);
  const before = await saved();
  assert.equal(before.activePackages.length, 2);
  assert.equal(before.quest.outcome, 'donated');
  assert.equal(await page.evaluate(() => performance.timeOrigin), doc);
  assert.equal(letters, 0);
  assert.equal((await status()).total, 2);
  await profile();
  assert.deepEqual(await saved(), before);
  assert.deepEqual(errors, []);
  const report = {
    buildId: before.buildId,
    source: mode,
    manualRequests: letters,
    idleJobs: 0,
    secondStartedBeforeFirstVisit: true,
    returnedToFirst: true,
    fullSaveMatched: true,
    jobs: [first, second],
    itinerary: [one.map.name, two.map.name, '河岸镇', one.map.name]
  };
  await writeFile(path.join(art, 'director-' + mode + '.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      report.jobs.map((j) => ({
        name: j.name,
        basis: j.basis.text,
        possibility: j.possibility,
        ms: j.times.published - j.times.submitted
      }))
    )
  );
}
