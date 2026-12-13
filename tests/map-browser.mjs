import { clickTile, enterGame, revealReply } from './game-input.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, stat, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { build as bundle } from 'esbuild';
import { seedRiverside } from './riverside-profile.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)),
  temp = await mkdtemp(path.join(tmpdir(), 'riverside-m1-'));
const art = process.env.RIVERSIDE_TEST_ART ?? path.join(root, 'output', 'playwright'),
  source = path.join(root, 'content', 'packs', 'north-fair');
const port = await new Promise((resolve) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const n = s.address().port;
    s.close(() => resolve(n));
  });
});
const origin = 'http://127.0.0.1:' + port,
  env = {
    ...process.env,
    RIVERSIDE_AGENT: 'mock',
    RIVERSIDE_AUTONOMY: 'off',
    RIVERSIDE_PORT: String(port),
    RIVERSIDE_RUNTIME_DIR: path.join(temp, 'runtime')
  };
const host = spawn(process.execPath, ['src/server/start.mjs'], {
  cwd: root,
  env,
  stdio: 'inherit',
  windowsHide: true
});
const errors = [],
  external = [];
let ctx, page, baseSuite, buildId;
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, windowsHide: true });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve(output.trim()) : reject(Error(output))));
  });
}
async function openProfile(slot, setup, legacy=false) {
  if (ctx) await ctx.close();
  const options = { headless: true, viewport: { width: 1280, height: 800 } };
  try {
    ctx = await chromium.launchPersistentContext(path.join(temp, slot), options);
  } catch {
    ctx = await chromium.launchPersistentContext(path.join(temp, slot), {
      ...options,
      channel: process.platform === 'win32' ? 'msedge' : 'chrome'
    });
  }
  await ctx.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) {
      external.push(url.origin);
      return r.abort();
    }
    return r.continue();
  });
  page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(12000);
  if(!legacy) await seedRiverside(page,origin,buildId);
  if (setup) await setup();
  await page.goto(origin);
  await enterGame(page);
}
const button = (name) => page.getByRole('button', { name, exact: true });
async function saved() {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('riverside-journal');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result,
            tx = db.transaction('worlds'),
            q = tx.objectStore('worlds').get('current');
          q.onsuccess = () => resolve(q.result);
          q.onerror = () => reject(q.error);
          tx.oncomplete = () => db.close();
        };
      })
  );
}
async function until(test, label) {
  let latest;
  for (let i = 0; i < 175; i++) {
    latest = await saved();
    if (latest && test(latest)) return latest;
    await delay(80);
  }
  throw Error(
    label +
      ' 超时，当前位置 ' +
      JSON.stringify(latest?.player) +
      '。' +
      (await page
        .locator('#delivery-status')
        .textContent()
        .catch(() => ''))
  );
}
const tile = (x, y) => clickTile(page, x, y);
async function travel(name, id) {
  await button('走向' + name + '入口').click();
  await until((s) => s.player.region === id, '走向' + name);
  await delay(160);
}
async function publish(world, dir = source) {
  const built = await run([
    '--import',
    'tsx',
    'scripts/content-cli.mjs',
    'pack',
    dir,
    '--world',
    world.worldId,
    '--branch',
    world.branchId
  ]);
  const output = await run(['--import', 'tsx', 'scripts/content-cli.mjs', 'publish', built]);
  return { built, offer: JSON.parse(output) };
}
async function stage(value) {
  await page.waitForFunction(
    (v) => document.getElementById('delivery-status')?.dataset.stage?.split(' ').includes(v),
    value
  );
}
async function pause() {
  await page.keyboard.press('Escape');
  const details = page.locator('#delivery');
  if (!(await details.evaluate((e) => e.open))) await details.locator('summary').click();
}
const descriptorUrl = '**/packages/*/descriptor.json',
  imageUrl = '**/packages/*/assets/lantern-line.png';
const market = 'river/north-fair/court';
try {
  let health;
  for (let i = 0; i < 120; i++) {
    try {
      health = await (await fetch(origin + '/api/health')).json();
      break;
    } catch {
      await delay(150);
    }
  }
  assert.ok(['M1', 'M2', 'M3'].includes(health?.stage));
  buildId=health.buildId;
  await mkdir(art, { recursive: true });
  baseSuite = run(['tests/browser.mjs']).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, error })
  );
  // When the original M0 is archived locally, actually play its bytes before upgrading the same test origin.
  const archive = path.join(root, 'runtime', 'client', 'riverside-m0-c3b684e313224170');
  const realM0 = await stat(path.join(archive, 'index.html')).then(
    () => true,
    () => false
  );
  const legacyRoute = async (r) => {
    const name = new URL(r.request().url()).pathname.slice(1) || 'index.html';
    if (!/^(?:index\.html|build\.json|assets\/[\w.-]+)$/.test(name)) return r.fallback();
    const types = {
      '.js': 'text/javascript',
      '.html': 'text/html',
      '.css': 'text/css',
      '.json': 'application/json'
    };
    return r.fulfill({
      body: await readFile(path.join(archive, name)),
      contentType: types[path.extname(name)]
    });
  };
  await openProfile('journey', async () => {
    if (realM0) await page.route('**/*', legacyRoute);
  }, realM0);
  await page.keyboard.press('e');
  await (await revealReply(page,page.locator('[data-act="accept"]'))).click();
  await travel('林地', 'woods');
  await tile(6, 10);
  await until((s) => s.player.bag.grain === 1, '采第一份粮');
  await tile(10, 15);
  const legacy = await until((s) => s.player.bag.herb === 2, '采药');
  if (realM0) {
    await page.unroute('**/*', legacyRoute);
    await page.reload();
    await enterGame(page);
    const migrated = await saved();
    const {ancestry,encounters,gameTick,importedChoices,inheritedPackages,moduleIdentities,...oldFields}=migrated;
    assert.deepEqual(oldFields, {
      ...legacy,
      schemaVersion: 2,
      buildId: health.buildId,
      stateRevision: legacy.stateRevision + 2
    });
    assert.deepEqual([ancestry,gameTick,importedChoices,inheritedPackages,moduleIdentities],[[],0,{},{},{}]);
    assert.equal(encounters.members['seed/woods/moss'].hp,legacy.entities.enemy.hp);
  }
  const start = await saved(),
    documentId = await page.evaluate(() => performance.timeOrigin);
  let navigations = 0;
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  assert.equal(start.buildId, health.buildId);
  assert.equal(start.activePackages.length, 0);
  let received, unblock;
  const requested = new Promise((r) => (received = r)),
    hold = new Promise((r) => (unblock = r));
  await page.route(imageUrl, async (r) => {
    received();
    await hold;
    await r.continue();
  });
  const { built, offer } = await publish(start);
  await Promise.race([
    requested,
    delay(14000).then(() => {
      throw Error('客户端未开始准备投递的 PNG');
    })
  ]);
  await tile(10, 9);
  await until((s) => s.player.bag.grain === 2, '投递期间收粮');
  await tile(13, 7);
  await until((s) => s.player.bag.grain === 3, '投递期间备齐粮食');
  await tile(24, 6);
  await until((s) => s.player.bag.herb === 3, '投递期间采药');
  await travel('河岸镇', 'town');
  await tile(26, 15);
  await button('买入 · 4 金币').click();
  await page.keyboard.press('Escape');
  await tile(18, 10);
  await (await revealReply(page,'捐出 3 份粮食')).click();
  await until((s) => s.quest.outcome === 'donated', '投递期间完成委托');
  await pause();
  unblock();
  await stage('staged');
  const before = await saved();
  assert.equal(before.activePackages.length, 0);
  assert.equal(before.player.gold, 1);
  await page.keyboard.press('Escape');
  const active = await until((s) => s.activePackages.length === 1, '接入集市');
  const ref = active.activePackages[0];
  assert.equal(ref.contentHash, offer.contentHash);
  for (const field of ['player', 'entities', 'facts', 'quest', 'worldId', 'branchId', 'buildId'])
    assert.deepEqual(active[field], before[field]);
  assert.equal(active.eventSeq, before.eventSeq + 1);
  assert.equal(active.stateRevision, before.stateRevision + 1);
  // A live world writes its clock every five seconds. Observe one real tick, then
  // hold the menu open so the CLI's speed cannot decide either save comparison.
  await until(s => s.gameTick > active.gameTick, '集市接入后旧档继续计时');
  await pause();
  const paused = await saved();
  assert.deepEqual(paused, { ...active, gameTick: active.gameTick + 5, stateRevision: active.stateRevision + 1 });
  // Submit an intentionally delayed autosave through the project's real IndexedDB writer, only in this temporary profile.
  const { outputFiles } = await bundle({
    entryPoints: [path.join(root, 'src/world/save.ts')], bundle: true, write: false,
    platform: 'browser', format: 'esm', target: 'es2022'
  });
  await page.evaluate(
    async ({ writer, before }) => {
      const url = URL.createObjectURL(new Blob([writer], { type: 'text/javascript' }));
      try {
        const { SaveCoordinator } = await import(url);
        const saves = await SaveCoordinator.open(() => {});
        await saves.schedule(before);
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    { writer: outputFiles[0].text, before }
  );
  assert.deepEqual(await saved(), paused);
  await run(['--import', 'tsx', 'scripts/content-cli.mjs', 'publish', built]);
  await page.route('**/api/packages?*', (r) => r.fulfill({ json: [offer, offer] }));
  await button('检查新内容').click();
  await delay(200);
  assert.deepEqual(await saved(), paused);
  await page.keyboard.press('Escape');
  await delay(250);
  assert.deepEqual(await saved(), paused, '同一张地图重复投递也不应在恢复游玩时再接入一次');
  await travel('北路', 'road');
  await travel('北方集市', market);
  await tile(23, 10);
  await page.getByRole('heading', { name: '秤娘禾青的货摊' }).waitFor();
  await page.getByText(/你就是给渡口捐粮的旅人吧/).waitFor();
  await button('卖出').click();
  await button('卖出 · 3 金币').click();
  await until((s) => s.player.gold === 4 && s.player.bag.herb === 2, '在新摊位卖药');
  await page.keyboard.press('Escape');
  await travel('北路', 'road');
  await travel('北方集市', market);
  await delay(250);
  assert.equal(await page.evaluate(() => performance.timeOrigin), documentId);
  assert.equal(navigations, 0);
  const inSessionNavigationCount = navigations;
  await page.screenshot({ path: path.join(art, 'north-fair.png') });
  const last = await saved(),
    pinned = [];
  await openProfile('journey', async () => {
    await page.route('**/api/packages?*', (r) => r.fulfill({ json: [] }));
    page.on('request', (req) => {
      if (req.url().includes('/packages/')) pinned.push(req.url());
    });
  });
  assert.deepEqual(await saved(), last);
  const exactDescriptor='/packages/'+ref.contentHash+'/descriptor.json';
  assert.equal(await page.evaluate(async url=>(await (await caches.open('riverside-packages-v1')).match(url))?.ok,exactDescriptor),true);
  assert.deepEqual(pinned,[],'重开应直接用本机留存的精确版本');
  assert.equal(await page.locator('#region-name').innerText(), '北方集市');
  const other = await ctx.newPage();
  await other.goto(origin);
  await other.getByRole('heading', { name: '游戏已在另一个标签页打开' }).waitFor();
  assert.equal(await other.locator('canvas').count(), 0);
  await other.close();
  await page.bringToFront();
  assert.equal(await page.evaluate(async url=>(await caches.open('riverside-packages-v1')).delete(url),exactDescriptor),true);
  await page.route(descriptorUrl, (r) => r.fulfill({ status: 404, body: 'missing' }));
  await page.reload();
  await page.getByRole('heading', { name: '暂时无法打开无名旅人拒绝终章' }).waitFor();
  assert.deepEqual(await saved(), last);
  assert.ok((await page.locator('.boot').textContent()).includes(ref.contentHash));
  await page.unroute(descriptorUrl);
  await page.reload();
  await enterGame(page);
  assert.deepEqual(await saved(), last);
  console.log('T03、T04、T05、T08、T17 通过。已验证迟到自动保存和缺包恢复。');

  await openProfile('failures');
  let fault = 'api';
  await page.route(descriptorUrl, async (r) => {
    if (fault !== 'api') return r.continue();
    const response = await r.fetch(),
      data = await response.json();
    data.manifest.hostApiVersion = 99;
    await r.fulfill({ json: data });
  });
  await page.route(imageUrl, async (r) => {
    if (fault === 'missing') return r.fulfill({ status: 404, body: 'missing' });
    if (fault === 'hash') {
      const response = await r.fetch(),
        bytes = await response.body();
      bytes[bytes.length - 1] ^= 1;
      return r.fulfill({ body: bytes, contentType: 'image/png' });
    }
    return r.continue();
  });
  await pause();
  await button('投递北方集市').click();
  await stage('failed');
  for (const [mode, pattern] of [
    ['missing', '404'],
    ['hash', 'SHA-256']
  ]) {
    fault = mode;
    const [warning] = await Promise.all([
      page.waitForEvent('console',m=>m.type()==='warning' && m.text().startsWith('地图准备失败')),
      button('检查新内容').click()
    ]);
    assert.ok(warning.text().includes(pattern),warning.text());
    await stage('failed');
    const notice=await page.locator('#delivery-status').textContent();
    assert.match(notice,/地图还在，素材未载入。连接恢复后，在暂停菜单选「重新载入地图」/);
    assert.doesNotMatch(notice,/404|SHA-256|\.png/);
    assert.equal((await saved()).activePackages.length, 0);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await until((s) => s.player.y === 11, '拒绝坏包后继续走动');
  await pause();
  fault = 'valid';
  await page.screenshot({path:path.join(art,'failed-offer.png')});
  await button('重新载入地图').click();
  await stage('staged');
  await page.locator('#reload-map').waitFor({state:'hidden'});
  const intact = await saved();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...rest) {
      const req = put.call(this, value, ...rest);
      if (this.name === 'worlds' && value?.activePackages?.length) {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return req;
    };
  });
  await page.keyboard.press('Escape');
  await stage('failed');
  assert.deepEqual(await saved(), intact);
  await pause();
  await button('重新载入地图').click();
  await stage('staged');
  await page.keyboard.press('Escape');
  await until((s) => s.activePackages.length === 1, '事务中止后重试成功');

  await openProfile('stale');
  const conditional = path.join(temp, 'conditional');
  await cp(source, conditional, { recursive: true });
  const manifestPath = path.join(conditional, 'manifest.json'),
    m = JSON.parse(await readFile(manifestPath, 'utf8'));
  m.requires.push({ kind: 'fact-equals', factId: 'quest.stage', value: 'available' });
  await writeFile(manifestPath, JSON.stringify(m));
  await page.keyboard.press('e');
  const accept=await revealReply(page,page.locator('[data-act="accept"]'));
  await accept.waitFor();
  await publish(await saved(), conditional);
  await stage('staged');
  await accept.click();
  await stage('stale');
  if(await page.locator('dialog[open]').count()) await page.keyboard.press('Escape');
  await pause();
  assert.equal(await page.locator('#reload-map').isVisible(),false,'前提变化不允许强行载入');
  const stale = await saved();
  assert.equal(stale.quest.stage, 'active');
  assert.equal(stale.activePackages.length, 0);
  console.log('T06、T07、T14 通过。坏包、前提变化、实际中止的 IndexedDB 事务均保留了原世界。');
  await openProfile('returning');
  await pause();
  const oldSave = { ...last, buildId: 'riverside-m3-bb7a5dec3ae38ae1' };
  await button('读取游戏').click();
  await page.locator('#backup-file').setInputFiles({
    name: '旧版捐粮存档.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(oldSave))
  });
  await button('确认载入').click();
  await until((s) => s.branchId !== last.branchId && s.quest.outcome === 'donated', '载入已捐粮的旧进度');
  await enterGame(page);
  await travel('北路', 'road');
  await travel('河岸镇', 'town');
  await tile(18, 10);
  await (await revealReply(page,'我去梯田找粮仓')).click();
  const carrying = await until((s) => s.elderLead === 'terraces', '旧存档在井边接上新剧情');
  assert.deepEqual(carrying.quest, last.quest);
  assert.equal(carrying.facts.donated, last.facts.donated);
  assert.deepEqual(carrying.player.bag, last.player.bag);
  assert.equal(carrying.player.gold, last.player.gold);
  assert.deepEqual(carrying.activePackages, last.activePackages);
  const baseline = await baseSuite;
  if (!baseline.ok) throw baseline.error;
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  const receipt = {
    completedAt: new Date().toISOString(),
    passed: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T14', 'T17'],
    buildId: health.buildId,
    worldId: ref.target.worldId,
    branchId: ref.target.branchId,
    contentHash: ref.contentHash,
    activationId: ref.activationId,
    originalM0BrowserMigrated: realM0,
    returningDonorChoseStory: carrying.elderLead,
    inSessionNavigationCount,
    beforeActivation: { gold: before.player.gold, bag: before.player.bag, quest: before.quest },
    reopened: { region: last.player.region, gold: last.player.gold, bag: last.player.bag },
    externalRequests: external.length,
    pageErrors: errors.length
  };
  await writeFile(
    path.join(
      art,
      health.stage === 'M1'
        ? 'm1-acceptance.json'
        : 'm1-on-' + health.stage.toLowerCase() + '-acceptance.json'
    ),
    JSON.stringify(receipt, null, 2) + '\n'
  );
  console.log(JSON.stringify(receipt, null, 2));
} catch (error) {
  if (page && !page.isClosed())
    await page.screenshot({ path: path.join(art, 'm1-failure.png') }).catch(() => {});
  throw error;
} finally {
  if (ctx) await ctx.close();
  if (baseSuite) await baseSuite;
  host.kill();
  if (path.dirname(temp) === path.resolve(tmpdir()) && path.basename(temp).startsWith('riverside-m1-'))
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
