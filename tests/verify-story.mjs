import { enterGame, revealReply } from './game-input.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

export async function verifyStory({
  page,
  saved,
  btn,
  tile,
  travel,
  until,
  whenState,
  profile,
  origin,
  art,
  mode,
  errors,
  choice,
  water,
  explore
}) {
  const before = await saved(),
    navigation = await page.evaluate(() => performance.timeOrigin);
  const record = 'story-' + mode + '-' + choice + (water ? '-water' : '') + (explore ? '-explore' : '');
  const target = new URLSearchParams({ worldId: before.worldId, branchId: before.branchId });
  const status = async () => (await fetch(origin + '/api/journey/director?' + target)).json();
  const manual = [];
  page.on('request', (r) => {
    if (/^\/api\/(journey\/start$|deliveries\/)/.test(new URL(r.url()).pathname)) manual.push(r.url());
  });
  const getJob = (from, done = false) =>
    until(
      async () => {
        const s = await status(),
          j = s.recent.find((job) => job.story?.origin === from);
        if (j?.error) throw Error(j.error);
        return j && (!done || j.stage === 'published') && j;
      },
      '来自 ' + from + ' 的船讯',
      600000
    );
  const mapOf = async (j) => (await fetch(origin + '/packages/' + j.hash + '/regions/landing.json')).json();
  assert.equal(await page.locator('.play-column [data-panel], #letter-open, #ferry-routes').count(), 0);
  await page.keyboard.press('e');
  await btn('我去芦湾找药船').waitFor();
  const opening = await status();
  assert.equal(opening.total, 0);
  if (mode === 'codex') assert.ok(opening.author?.started, '开局已经开始准备作者');
  const intent = '我想去白鹭渡找一条挂蓝灯的药船，问船工药要送给谁。';
  if (choice === 'custom') {
    await page.getByLabel('我有自己的打算').fill(intent);
    await btn('告诉婆婆').click();
  } else await btn(choice === 'reeds' ? '我去芦湾找药船' : '我去梯田找粮仓').click();
  const first = await getJob('town');
  assert.equal(first.story.choice, choice);
  if (choice === 'custom') assert.equal(first.story.detail, intent);
  assert.equal((await saved()).quest.stage, 'active');
  console.log('井边的答话已启动第一处 ' + first.id);
  await travel('林地', 'woods');
  for (const [x, y, count] of [
    [6, 10, 1],
    [10, 9, 2],
    [13, 7, 3]
  ]) {
    await tile(x, y);
    await whenState((s) => s.player.bag.grain === count, '在东林收麦');
  }
  await travel('河岸镇', 'town');
  await tile(18, 10);
  await btn('捐出 3 份粮食').click();
  await whenState((s) => s.quest.outcome === 'donated', '回井边交粮');
  await tile(26, 15);
  await page.getByRole('heading', { name: '陶叔的货摊' }).waitFor();
  const talkedAt = Date.now();
  const dialog = page.locator('#dialog-body');
  const asked = [await dialog.innerText()];
  let waterReturned;
  if (water && (await btn('去问阿芦水痕的事').isVisible())) {
    await btn('去问阿芦水痕的事').click();
    await btn('去望台看水痕').click();
    await travel('北路', 'road');
    await tile(28, 6);
    await btn('记下水痕').click();
    await travel('河岸镇', 'town');
    await tile(9, 15);
    await btn('报水痕，领 3 金币').click();
    await whenState((s) => s.ferryErrand === 'paid', '看过水痕，向阿芦回话');
    await tile(26, 15);
    await page.getByRole('heading', { name: '陶叔的货摊' }).waitFor();
    waterReturned = Date.now();
  }
  const stations = [];
  let from = 'town',
    lastErrand,
    inTown = true,
    atFirstGuide,
    endState;
  for (let n = 1; n <= 3; n++) {
    const job = await getJob(from, true);
    const map = await mapOf(job),
      q = map.story.errand;
    assert.equal(map.story.origin, from);
    assert.equal(job.basis.text, job.story.detail);
    assert.ok(map.places.some((p) => p.id.endsWith('/notice') && p.text.includes(job.story.detail)));
    if (lastErrand) {
      assert.notEqual(q.title, lastErrand.title);
      assert.equal(job.story.detail, lastErrand.onward);
      assert.equal(job.story.after.title, lastErrand.title);
      assert.ok(
        job.evidence.some((e) => e.kind === 'quest' && e.text.includes('接下「' + lastErrand.title + '」'))
      );
    }
    const embark = btn('坐你的船去' + map.name);
    const landmark = map.places.find((p) => p.id.endsWith('/landmark'));
    if (inTown) {
      await btn('去渡口找阿芦').waitFor({ timeout: 15000 });
      assert.ok((await dialog.innerText()).includes(map.name));
      assert.ok((await dialog.innerText()).includes(landmark.name));
      if (n === 1) await page.screenshot({ path: path.join(art, record + '-news.png') });
      await btn('去渡口找阿芦').click();
    }
    await embark.waitFor();
    assert.ok((await dialog.innerText()).includes(landmark.name));
    await embark.click();
    await whenState((s) => s.player.region === map.id, '坐船抵达' + map.name);
    const giver = map.places.find((p) => p.id === map.story.giverId);
    await tile(giver.x, giver.y);
    await revealReply(page,'我来跑这一趟');
    if (n === 1) atFirstGuide = await saved();
    if (n === 3) await page.screenshot({ path: path.join(art, record + '-next.png') });
    assert.equal((await status()).stories[map.id], undefined, '尚未接这份差事时不应先猜下一站');
    await btn('我来跑这一趟').click();
    await whenState((s) => ['active', 'found'].includes(s.errands?.[map.id]), '接下' + q.title);
    assert.ok((await dialog.innerText()).includes(q.onward));
    const following = await getJob(map.id);
    assert.equal(following.story.detail, q.onward);
    assert.equal(following.story.after.title, q.title);
    assert.equal(following.trigger.kind, 'quest');
    console.log('抵达第 ' + n + ' 站「' + map.name + '」，接下「' + q.title + '」后启动下一站。');
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'hidden' });
    const goal = map.places.find((p) => p.id === map.story.objectiveId);
    const visits = [];
    if (explore) {
      for (const place of map.places.filter(
        (p) => /\/(notice|keeper|landmark)$/.test(p.id) && p.id !== goal.id
      )) {
        await tile(place.x, place.y);
        await page.locator('dialog[open]').waitFor();
        visits.push(place.name);
        await page.keyboard.press('Escape');
        await page.locator('dialog').waitFor({ state: 'hidden' });
      }
    }
    await tile(goal.x, goal.y);
    await whenState((s) => s.errands?.[map.id] === 'found', '执行' + goal.name + '的任务动作');
    if (q.task !== 'gather') {
      await page.locator('dialog[open]').waitFor();
      await page.keyboard.press('Escape');
    }
    await page.locator('dialog').waitFor({ state: 'hidden' });
    inTown = q.returnTo !== 'guide';
    if (inTown) await travel('河岸镇', 'town');
    const recipient = !inTown ? giver : q.returnTo === 'elder' ? { x: 18, y: 10 } : { x: 26, y: 15 };
    await tile(recipient.x, recipient.y);
    const purse = (await saved()).player.gold;
    await (await revealReply(page,'说起「' + q.title + '」')).click();
    endState = await whenState((s) => s.errands?.[map.id] === 'done', '交付' + q.title);
    const copy = await dialog.innerText();
    asked.push(copy);
    assert.equal(endState.player.gold, purse + 2);
    assert.ok(copy.includes(q.reply));
    assert.equal(await btn('说起「' + q.title + '」').count(), 0);
    stations.push({ job, map, q, goal: goal.name, giver, visits });
    from = map.id;
    lastErrand = q;
  }
  assert.equal(await page.evaluate(() => performance.timeOrigin), navigation);
  assert.deepEqual(manual, []);
  const author = (await status()).author;
  await profile();
  const restored = await saved();
  assert.equal(restored.player.region, endState.player.region);
  for (const { map } of stations) assert.equal(restored.errands[map.id], 'done');
  assert.equal(restored.quest.outcome, 'donated');
  assert.equal(restored.player.gold, endState.player.gold);
  const { map, giver } = stations[0];
  let resumedAtGuide;
  if (mode === 'mock') {
    const returning = await profile('at-the-guide');
    await btn('打开游戏菜单').click();
    await btn('读取游戏').click();
    await returning.locator('#backup-file').setInputFiles({
      name: '船工旁的存档.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(atFirstGuide))
    });
    await btn('确认载入').click();
    const branch = await whenState(
      (s) => s.worldId === before.worldId && s.player.region === map.id && s.branchId !== before.branchId,
      '从已经抵达的泊口续玩'
    );
    await enterGame(returning);
    const query = new URLSearchParams({ worldId: branch.worldId, branchId: branch.branchId });
    const localStatus = async () => (await fetch(origin + '/api/journey/director?' + query)).json();
    assert.equal((await localStatus()).total, 0);
    await tile(giver.x, giver.y);
    await (await revealReply(returning,'我来跑这一趟')).click();
    const localJob = await until(async () => (await localStatus()).latest, '当地对话自行启动下一站');
    assert.equal(localJob.story.origin, map.id);
    assert.ok(['talk', 'quest'].includes(localJob.trigger.kind));
    resumedAtGuide = { speaker: giver.name, trigger: localJob.trigger, lead: localJob.story.detail };
  }
  assert.deepEqual(errors, []);
  const measured = await until(async () => {
    const { recent } = await status();
    const jobs = stations.map(({ job }) => recent.find((item) => item.id === job.id));
    return jobs.every((j) => j?.readyMs != null && j.bufferMs != null) && jobs;
  }, '三段分别记录问路和浏览器就绪的时刻');
  if (mode === 'codex') {
    assert.ok(author?.ready && opening.author.started <= first.times.submitted);
    const turns = measured.flatMap((job) => job.attempts);
    assert.ok(turns.every((a) => a.sessionId === author.sessionId));
    const firstTurn = author.firstTurn === 'scene' ? 1 : 2;
    assert.deepEqual(
      turns.map((a) => a.sessionTurn),
      turns.map((_, i) => i + firstTurn)
    );
  }
  const report = {
    buildId: before.buildId,
    source: mode,
    choice,
    manualRequests: manual.length,
    author,
    firstChoiceAfterWarmStartedMs: author ? first.times.submitted - author.started : null,
    firstReturnMs: talkedAt - first.times.submitted,
    waterReturnMs: waterReturned ? waterReturned - first.times.submitted : null,
    samePageThroughoutJourney: true,
    jobs: measured.map((j, i) => ({
      name: j.name,
      origin: j.story.place,
      lead: j.story.detail,
      trigger: j.trigger,
      model: j.model,
      feature: stations[i].map.places.find((p) => p.id.endsWith('/landmark'))?.text,
      visits: stations[i].visits,
      errand: stations[i].q,
      objective: stations[i].goal,
      received: 2,
      turns: j.attempts.map((a) => ({ sessionId: a.sessionId, turn: a.sessionTurn, usage: a.usage })),
      readyMs: j.readyMs,
      bufferMs: j.bufferMs,
      gapMs: j.gapMs,
      routeVisibleAtFirstQuestion:
        asked[i].includes('坐你的船去' + j.name) ||
        (asked[i].includes('去渡口找阿芦') && asked[i].includes(j.name))
    })),
    resumedAtGuide,
    restored: true
  };
  await writeFile(path.join(art, record + '.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
