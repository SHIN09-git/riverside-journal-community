import { clickTile, enterGame, revealReply } from './game-input.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { seedRiverside } from './riverside-profile.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)),
  origin = 'http://127.0.0.1:' + (process.env.RIVERSIDE_PORT || 4317);
const output = path.join(root, 'output', 'playwright');
const profile = await mkdtemp(path.join(tmpdir(), 'riverside-m0-play-'));
let server, context, page, build;
const errors = [],
  external = [];
async function health() {
  return (await fetch(origin + '/api/health')).json();
}
async function openBrowser(slot = 'donation', verifyBeforePlay) {
  const dataDir = path.join(profile, slot);
  const opts = { headless: true, viewport: { width: 1440, height: 900 }, acceptDownloads: true };
  try {
    context = await chromium.launchPersistentContext(dataDir, opts);
  } catch (first) {
    try {
      context = await chromium.launchPersistentContext(dataDir, {
        ...opts,
        channel: process.platform === 'win32' ? 'msedge' : 'chrome'
      });
    } catch {
      throw first;
    }
  }
  await context.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      if (u.origin !== origin) {
        external.push(u.origin);
        return r.abort();
      }
    }
    return r.continue();
  });
  page = context.pages()[0] ?? (await context.newPage());
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  if(build.stage==='M3') await seedRiverside(page,origin,build.buildId,{originalLayout:true});
  await page.goto(origin);
  if(verifyBeforePlay) {
    await page.locator('#opening.playing').waitFor();
    await verifyBeforePlay();
  }
  await enterGame(page);
  await page.locator('#save-status[data-status="saved"]').waitFor();
}
// Read only committed IndexedDB snapshots. All changes to the character go through the player UI.
async function snapshot() {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const db = indexedDB.open('riverside-journal');
        db.onsuccess = () => {
          const conn = db.result,
            tx = conn.transaction('worlds'),
            read = tx.objectStore('worlds').get('current');
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => reject(read.error);
          tx.oncomplete = () => conn.close();
        };
        db.onerror = () => reject(db.error);
      })
  );
}
async function until(check, description, ms = 10000) {
  const end = Date.now() + ms;
  let s;
  do {
    s = await snapshot();
    if (s && check(s)) return s;
    await delay(70);
  } while (Date.now() < end);
  throw Error(
    description +
      '超时。当前位置 ' +
      JSON.stringify(s?.player) +
      '，最近事件 ' +
      JSON.stringify(s?.history.slice(-2))
  );
}
const tile = (x, y) => clickTile(page, x, y);
const button = (name) => page.getByRole('button', { name, exact: true });
async function travel(name, id) {
  await button('走向' + name + '入口').click();
  await until((s) => s.player.region === id, '进入' + name);
  await delay(180);
}
async function exportCurrent() {
  await page.keyboard.press('Escape');
  await button('保存游戏').click();
  await page.getByText('游戏已保存。', { exact: false }).waitFor();
  await button('读取游戏').click();
  const [download] = await Promise.all([page.waitForEvent('download'), button('导出存档 JSON').click()]);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}
async function playAlternateOutcome(choice) {
  await context.close();
  await openBrowser(choice);
  await page.keyboard.press('e');
  await (await revealReply(page,page.locator('[data-act="accept"]'))).click();
  await travel('林地', 'woods');
  for (const [i, [x, y]] of [
    [6, 10],
    [10, 9],
    [13, 7]
  ].entries()) {
    await tile(x, y);
    await until((s) => s.player.bag.grain === i + 1, '备齐任务补给');
  }
  await travel('河岸镇', 'town');
  const sale = choice === 'sold';
  await tile(...(sale ? [26, 15] : [18, 10]));
  await (await revealReply(page,sale ? '出售任务补给 · 3 份换 6 金币' : '留作自己的口粮')).click();
  const done = await until((s) => s.quest.outcome === choice, '确认选择');
  assert.equal(done.player.gold, sale ? 11 : 5);
  assert.equal(done.player.bag.grain, sale ? 0 : 3);
  assert.equal(done.facts.sold, sale ? 3 : 0);
  assert.equal(done.facts.donated, 0);
}
try {
  let running;
  try {
    running = await health();
  } catch {
    server = spawn(process.execPath, ['src/server/start.mjs'], {
      cwd: root,
      stdio: 'inherit',
      windowsHide: true
    });
    for (let i = 0; i < 150; i++) {
      await delay(160);
      try {
        running = await health();
        break;
      } catch {}
    }
  }
  assert.ok(['M0', 'M1', 'M2', 'M3'].includes(running?.stage), '需要可用的无名旅人拒绝终章固定构建');
  build=running;
  await mkdir(output, { recursive: true });
  await openBrowser();
  const initial = await snapshot();
  assert.equal(initial.buildId, running.buildId);
  await page.screenshot({ path: path.join(output, 'town.png') });
  await page.keyboard.press('ArrowLeft');
  await delay(170);
  assert.deepEqual((await snapshot()).player, initial.player, '不能穿过井边的镇民');
  await page.keyboard.press('ArrowDown');
  await until((s) => s.player.y === initial.player.y + 1, '方向键移动');
  await delay(150);
  await page.keyboard.press('w');
  await until((s) => s.player.y === initial.player.y, 'W 返回井边');
  await delay(150);
  await page.keyboard.press('e');
  await (await revealReply(page,page.locator('[data-act="accept"]'))).click();
  await until((s) => s.quest.stage === 'active', '接受委托');
  await travel('林地', 'woods');
  for (const [i, [x, y]] of [
    [6, 10],
    [10, 9],
    [13, 7],
    [17, 10]
  ].entries()) {
    await tile(x, y);
    await until((s) => s.player.bag.grain === i + 1, '采集第 ' + (i + 1) + ' 份粮食');
  }
  await page.screenshot({ path: path.join(output, 'woods.png') });
  await tile(21, 12);
  await until(
    (s) =>
      s.player.hp < 6 &&
      Math.abs(s.entities.enemy.x - s.player.x) + Math.abs(s.entities.enemy.y - s.player.y) === 1,
    '苔团接近并命中'
  );
  await page.keyboard.press('Space');
  await until((s) => s.entities.enemy.hp === 1, '第一剑');
  await delay(380);
  await page.keyboard.press('Space');
  await until((s) => s.entities.enemy.hp === 0 && s.entities.drop, '第二剑');
  await page.keyboard.press('e');
  await until((s) => s.entities.drop === null && s.player.bag.herb === 2, '拾取掉落');
  await page.keyboard.press('i');
  await button('使用草药').click();
  await until((s) => s.player.hp === 6 && s.player.bag.herb === 1, '使用草药');
  await page.keyboard.press('Escape');
  await tile(26, 14);
  await until((s) => s.entities.chestOpened && s.player.gold === 12 && s.player.bag.herb === 2, '打开旧木箱');
  await travel('河岸镇', 'town');
  await tile(26, 15);
  await page.getByRole('heading', { name: '陶叔的货摊' }).waitFor();
  await button('买入 · 6 金币').click();
  await button('买入 · 6 金币').click();
  await until((s) => s.player.gold === 0 && s.player.bag.herb === 4, '固定价格买入');
  assert.ok(await button('买入 · 4 金币').isDisabled());
  await button('卖出').click();
  await button('卖出 · 3 金币').click();
  await until((s) => s.player.gold === 3 && s.player.bag.herb === 3, '固定价格卖出');
  await page.keyboard.press('Escape');
  await tile(18, 10);
  await (await revealReply(page,'捐出 3 份粮食')).click();
  await until(
    (s) =>
      s.quest.stage === 'complete' &&
      s.quest.outcome === 'donated' &&
      s.facts.donated === 3 &&
      s.player.bag.grain === 1,
    '完成补给委托'
  );
  await tile(11, 14);
  await button('休息一夜').click();
  await until((s) => s.facts.rests === 1 && s.entities.harvested.length === 0, '休息与植物再生');
  await page.keyboard.press('m');
  await page.getByRole('heading', { name: '旅行地图' }).waitFor();
  await page.locator('button[data-pin]:not(.atlas-pin)').filter({hasText:'通往北路'}).click();
  await button('走到附近').click();
  await until((s) => s.player.region === 'town' && Math.abs(s.player.x-19)+s.player.y===1, '从地图走到北路口，保留玩家出发的选择');
  await travel('北路','road');
  await tile(15, 2);
  await page.getByRole('heading', { name: '旧驿门' }).waitFor();
  await page.keyboard.press('Escape');
  await tile(28, 6);
  await page.getByRole('heading', { name: '河谷望台' }).waitFor();
  await page.keyboard.press('Escape');
  const exported = await exportCurrent();
  assert.deepEqual(exported, await snapshot());
  await context.close();
  context = undefined;
  await openBrowser('donation',async()=>assert.deepEqual(await snapshot(),exported));
  const reopened = await snapshot();
  assert.equal(await page.locator('#region-name').innerText(), '北路');
  assert.equal(reopened.quest.stage, 'complete');
  const nextChapter = (await page.locator('#quest h2').innerText()) === '井边的约定';
  assert.equal(await page.locator('#quest-tag').innerText(), nextChapter ? '线索' : '已完成');
  await travel('河岸镇', 'town');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(() => document.querySelector('#phaser canvas').height === innerHeight);
  assert.equal((await page.locator('#phaser canvas').boundingBox()).height, 720);
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    '笔记本窗口不应出现横向滚动条'
  );
  await page.keyboard.press('i');
  await page.getByRole('heading', { name: '旅行背包' }).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await button('读取游戏').click();
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), button('载入存档 JSON').click()]);
  await picker.setFiles({
    name: '旅程.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(exported))
  });
  await page.getByText('存档预览', { exact: true }).waitFor();
  assert.equal((await snapshot()).player.region, 'town', '确认前保留当前位置');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), button('确认载入').click()]);
  await enterGame(page);
  const restored = await until(
    (s) => s.player.region === 'road' && s.branchId !== exported.branchId,
    '从 JSON 载入独立分支'
  );
  assert.deepEqual(restored.player, exported.player);
  assert.deepEqual(restored.quest, exported.quest);
  assert.equal(restored.worldId, exported.worldId);
  await playAlternateOutcome('sold');
  await playAlternateOutcome('kept');
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('T01 通过。三份独立存档走通捐赠、售卖、保留，覆盖采集、战斗、拾取、交易和三图往返。');
  console.log(
    'T02 通过。关闭浏览器进程后用原配置重新启动，导出内容与恢复的完整世界相同。另验证 JSON 载入预览和新分支。'
  );
  const receipt = {
    completedAt: new Date().toISOString(),
    buildId: running.buildId,
    passed: ['T01', 'T02'],
    questOutcomes: ['donated', 'sold', 'kept'],
    worldId: reopened.worldId,
    region: reopened.player.region,
    position: [reopened.player.x, reopened.player.y],
    gold: reopened.player.gold,
    bag: reopened.player.bag,
    quest: reopened.quest,
    eventSeq: reopened.eventSeq,
    fullSnapshotMatchedOnReopen: true,
    backupRestoredToNewBranch: true,
    externalRequests: external.length,
    pageErrors: errors.length
  };
  const report = JSON.stringify(receipt, null, 2);
  await writeFile(
    path.join(
      output,
      running.stage === 'M0'
        ? 'm0-acceptance.json'
        : 'm0-on-' + running.stage.toLowerCase() + '-acceptance.json'
    ),
    report + '\n'
  );
  console.log(report);
} catch (error) {
  if (page && !page.isClosed())
    await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  if (context) await context.close();
  if (server) server.kill();
  if (
    path.dirname(profile) === path.resolve(tmpdir()) &&
    path.basename(profile).startsWith('riverside-m0-play-')
  )
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
}
