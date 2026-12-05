import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { root, buildDir } from './build.mjs';
import { sceneProfile, sceneRequest, verifyPlayableErrand } from './scene-profiles.mjs';
import { authorCli, generateStructuredDraft } from '../src/server/journey-agent.mjs';
import { writeDestination } from '../src/server/destination.mjs';
import { FERRY_DOCK } from '../content/seed/regions.ts';
import { openSceneStream } from '../src/server/author-session.mjs';

const models = (process.env.RIVERSIDE_BENCH_MODELS || 'gpt-6-luna,gpt-6.1-sol')
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);
if (!models.length) throw Error('请指定至少一个可用模型。');
const stream = process.argv.includes('--stream');
const outRoot = path.join(root, 'output', 'scene-bench');
await mkdir(outRoot, { recursive: true });
const out = await mkdtemp(path.join(outRoot, stream ? 'stream-' : 'run-'));
process.env.RIVERSIDE_RUNTIME_DIR = path.join(out, 'runtime');
process.env.RIVERSIDE_CODEX_MODEL ||= models[0];
const { packCandidate, publishBuilt } = await import('../src/server/packages.mjs');
const probe = createServer();
const port = await new Promise((resolve) =>
  probe.listen(0, '127.0.0.1', () => {
    const n = probe.address().port;
    probe.close(() => resolve(n));
  })
);
const origin = 'http://127.0.0.1:' + port;
const host = spawn(process.execPath, ['src/server/start.mjs'], {
  cwd: root,
  windowsHide: true,
  stdio: 'inherit',
  env: { ...process.env, RIVERSIDE_PORT: String(port), RIVERSIDE_AUTONOMY: 'off' }
});
const cases = stream
  ? models.flatMap((model) => [
      { model, tier: 'normal', route: 'opening' },
      { model, tier: 'reuse', route: 'followup' },
      { model, tier: 'rich', route: 'followup' }
    ])
  : [
      ['normal', 'opening'],
      ['reuse', 'followup'],
      ['rich', 'opening'],
      ['normal', 'followup'],
      ['reuse', 'opening'],
      ['rich', 'followup']
    ].flatMap(([tier, route], i) =>
      (i % 2 ? [...models].reverse() : models).map((model) => ({ model, tier, route }))
    );
const records = [];
const writers = new Map();
const run = new AbortController();
const stopRun = () => run.abort();
process.once('SIGINT', stopRun);
let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (host.exitCode !== null) throw Error('独立游戏服务启动失败');
    if (
      await fetch(origin + '/build.json')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await sleep(100);
  }
  const { buildId } = JSON.parse(await readFile(path.join(buildDir, 'build.json'), 'utf8'));
  browser = await chromium
    .launch({ headless: true })
    .catch(() =>
      chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : 'chrome' })
    );
  console.log('测量记录', out);
  for (const config of cases) {
    run.signal.throwIfAborted();
    const ctx = await browser.newContext();
    try {
      const page = await ctx.newPage();
      const targetRequest = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/packages');
      await page.goto(origin);
      await page.locator('canvas[aria-label]').waitFor();
      const target = Object.fromEntries(new URL((await targetRequest).url()).searchParams);
      const request = sceneRequest(config.route);
      const id = [records.length + 1, config.model, config.tier, config.route].join('-');
      const dir = path.join(out, id);
      await mkdir(dir);
      const record = {
        id,
        ...config,
        buildId,
        mode: stream ? 'stream' : 'exec',
        effort: process.env.RIVERSIDE_CODEX_EFFORT || 'low',
        attempts: [],
        started: Date.now()
      };
      records.push(record);
      console.log('开始', id);
      const signal = run.signal;
      let feedback;
      for (let n = 1; n <= 2; n++) {
        const attempt = {};
        record.attempts.push(attempt);
        const profile = sceneProfile(config.tier, request, feedback);
        let built;
        try {
          if (stream && !writers.has(config.model)) {
            const workspace = path.join(out, 'author-' + config.model);
            await mkdir(workspace);
            writers.set(config.model, await openSceneStream(workspace, { ...(await authorCli()), model: config.model }, signal));
          }
          const generate = stream ? writers.get(config.model).draft : generateStructuredDraft;
          const raw = await generate(
            dir,
            profile.shape,
            profile.prompt,
            signal,
            (event) => Object.assign(attempt, event),
            { model: config.model, repair: n > 1 }
          );
          attempt.generated = Date.now();
          const { basisIndex, possibility, ...draft } = profile.expand(raw);
          if (!request.activity.clues[basisIndex] || request.previous.includes(draft.name))
            throw Object.assign(Error('须选已有线索，新地名不可重复。'), { candidate: true });
          const candidate = path.join(dir, 'candidate');
          try {
            await writeDestination(
              candidate,
              draft,
              target,
              'river/bench-' + randomUUID(),
              FERRY_DOCK,
              request.story
            );
            built = await packCandidate(candidate, target, buildId);
          } catch (e) {
            e.candidate = true;
            throw e;
          }
          attempt.validated = Date.now();
          await publishBuilt(built);
          record.published = Date.now();
          record.name = draft.name;
          record.quest = draft.errand.title;
          await page.waitForFunction(
            () => /\b(staged|active)\b/.test(document.querySelector('#delivery-status')?.dataset.stage),
            null,
            { timeout: 20000, polling: 50 }
          );
          record.ready = Date.now();
          record.verifiedQuest = await verifyPlayableErrand(built);
          break;
        } catch (e) {
          attempt.error = String(e.message).slice(0, 500);
          if (n === 1 && e.candidate && !signal.aborted) {
            feedback = attempt.error;
            continue;
          }
          record.error = attempt.error;
          break;
        }
      }
      record.ended = Date.now();
      await writeFile(path.join(out, 'results.json'), JSON.stringify(records, null, 2));
      console.log(
        '结束',
        id,
        record.name || record.error,
        record.ended - record.started,
        record.attempts.map((a) => a.usage?.output_tokens)
      );
    } finally {
      await ctx.close();
    }
  }
} finally {
  process.off('SIGINT', stopRun);
  for (const writer of writers.values()) writer.close();
  await browser?.close();
  host.kill();
}
