import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { authorRuntimeRevision, root } from './build.mjs';
import { defaultPort, instanceId, runtimeDir } from '../src/server/local.mjs';
import { authorConnectionFingerprint, parseLaunchAuthor, selectLaunchAuthor } from '../src/server/author-settings.mjs';
import { checkConfiguredAuthor } from '../src/server/author-adapters.mjs';

const host = '127.0.0.1';
const portFile = path.join(runtimeDir, 'play-port');
const logFile = path.join(runtimeDir, 'play.log');

function parsePort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('游玩端口无效：' + value);
  return port;
}
async function health(port) {
  try {
    const res = await fetch('http://' + host + ':' + port + '/api/health', {
      redirect: 'error', signal: AbortSignal.timeout(1500)
    });
    if (!res.headers.get('content-type')?.startsWith('application/json')) return;
    const info = await res.json();
    if (info.app === 'riverside-journal' && info.instanceId === instanceId) return info;
  } catch { /* A free port or an unrelated program has no game status. */ }
}
function availablePort(port) {
  return new Promise((resolve, reject) => {
    const socket = createServer();
    socket.once('error', reject);
    socket.listen(port, host, () => {
      const chosen = socket.address().port;
      socket.close(() => resolve(chosen));
    });
  });
}
async function playPort() {
  const specified = process.env.RIVERSIDE_PORT && parsePort(process.env.RIVERSIDE_PORT);
  try {
    const saved = parsePort(await readFile(portFile, 'utf8'));
    if (specified && saved !== specified) throw Error('这份安装的原存档在端口 ' + saved + '。请沿用这个端口。');
    return saved;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }

  let port = specified || defaultPort;
  if (!(await health(port))) {
    try { await availablePort(port); }
    catch (error) {
      if (error.code !== 'EADDRINUSE' || specified) throw error;
      port = await availablePort(0);
    }
  }
  // All simultaneous first launches must use one browser origin, even if the default port was occupied.
  const temp = path.join(runtimeDir, 'play-port-' + randomUUID());
  await writeFile(temp, String(port));
  try { await link(temp, portFile); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  finally { await unlink(temp); }
  return parsePort(await readFile(portFile, 'utf8'));
}
async function gamePage(url) {
  const res = await fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!res.ok || !res.headers.get('content-type')?.startsWith('text/html') || !/<html\b/i.test(await res.text()))
    throw Error('游戏首页无法打开，请检查构建和启动日志 ' + logFile);
  return url;
}
async function reuseGame(url, info, author) {
  const manifest = await readFile(path.join(root,'build','build.json'),'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  const localBuild = manifest && JSON.parse(manifest).buildId;
  if (localBuild && localBuild !== info.buildId)
    throw Error('原地址仍在运行 '+info.buildId+'，这份安装已更新为 '+localBuild+'。请保存游戏，结束原游戏服务，再沿用原运行目录和端口启动，以继续这份存档。');
  if (info.authorRuntimeRevision !== await authorRuntimeRevision())
    throw Error('原地址仍在运行旧的作者与世界规则。请保存游戏，结束原游戏服务，再沿用原运行目录和端口启动，以继续这份存档。');
  if (!info.autonomy || info.agent === 'mock')
    throw Error('原游玩端口运行的是本地模拟或关闭了主动开发的游戏。请关闭该服务后沿用原地址启动。');
  const connectionFingerprint = authorConnectionFingerprint(author.route);
  const check = await fetch(url + 'api/play/author', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({author,connectionFingerprint}),
    redirect: 'error', signal: AbortSignal.timeout(60000)
  });
  if (!check.ok) throw Error('当前游戏的后台作者未就绪。' + await check.text());
  return gamePage(url);
}
async function start(author) {
  if (author.route === 'mock') throw Error('本地模拟作者请使用 npm start 启动。');
  await mkdir(runtimeDir, { recursive: true });
  const port = await playPort();
  const url = 'http://' + host + ':' + port + '/';
  let existing = await health(port);
  while (existing?.status === 'starting') {
    await wait(200);
    existing = await health(port);
  }
  if (existing?.status === 'ok') return reuseGame(url,existing,author);
  try { await availablePort(port); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    if (!(await health(port))) throw Error('原游玩端口 ' + port + ' 已被其他程序占用。请释放这个端口后重试，以便继续原存档。');
  }

  await selectLaunchAuthor(author,checkConfiguredAuthor);

  const args = ['src/server/start.mjs','--author',author.route];
  for (const option of ['host','worker','model','effort']) {
    if (author[option]) args.push('--'+option,author[option]);
  }
  const log = await open(logFile, 'a');
  let child, failure;
  try {
    child = spawn(process.execPath, args, {
      cwd: root, detached: true, windowsHide: true, stdio: ['ignore', log.fd, log.fd],
      env: { ...process.env, RIVERSIDE_RUNTIME_DIR: runtimeDir, RIVERSIDE_PORT: String(port),
        RIVERSIDE_AGENT: author.route, RIVERSIDE_AUTONOMY: 'on' }
    });
    child.once('error', (error) => { failure = error; });
    child.unref();
  } finally { await log.close(); }
  const until=Date.now()+90000;
  for (;;) {
    if(Date.now()>until)throw Error('启动等待已超过 90 秒，请先核对安装包和日志。');
    const info = await health(port);
    if (info?.status === 'ok') return info.pid === child.pid ? gamePage(url) : reuseGame(url,info,author);
    if (failure) throw failure;
    if (!info && (child.exitCode !== null || child.signalCode !== null))
      throw Error('未能在原游玩端口 ' + port + ' 启动。请检查端口占用和启动日志 ' + logFile);
    await wait(200);
  }
}
try {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) throw Error('请先安装 Node.js 22.12 或更高版本。');
  console.log(await start(parseLaunchAuthor()));
} catch (error) {
  const message = error.code === 'ENOENT' && error.syscall?.startsWith('spawn')
    ? '找不到所选后台作者。请按 PLAY.md 检查运行程序后重试。'
    : error.code === 'ERR_MODULE_NOT_FOUND' ? '缺少游戏依赖。请在项目目录运行 npm ci --include=dev。' : error.message;
  console.error(message);
  process.exitCode = 1;
}
