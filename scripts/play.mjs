import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { authorRuntimeRevision, root } from './build.mjs';
import { defaultPort, instanceId, runtimeDir } from '../src/server/local.mjs';
import { authorRoute } from '../src/server/author-settings.mjs';
import { checkConfiguredAuthor } from '../src/server/author-adapters.mjs';

const host = '127.0.0.1';
const provider=authorRoute().id;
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
function ready(info) {
  if (info && (info.agent !== provider || !info.autonomy))
    throw Error('这个端口上的游戏使用了其他作者或关闭了主动开发。请先由启动它的 Agent 结束该服务。');
  return info?.status === 'ok';
}
async function gamePage(url) {
  const res = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!res.ok || !res.headers.get('content-type')?.startsWith('text/html'))
    throw Error('游戏首页无法打开，请检查构建和启动日志 ' + logFile);
  return url;
}
async function start() {
  if(provider==='mock') throw Error('本地模拟作者请使用 npm start 启动。');
  await mkdir(runtimeDir, { recursive: true });
  const port = await playPort();
  const url = 'http://' + host + ':' + port + '/';
  let existing = await health(port);
  while (existing?.status === 'starting') {
    await wait(200);
    existing = await health(port);
  }
  if (ready(existing)) {
    const manifest=await readFile(path.join(root,'build','build.json'),'utf8').catch(error=>{
      if(error.code!=='ENOENT') throw error;
    });
    const localBuild=manifest && JSON.parse(manifest).buildId;
    if(localBuild && localBuild!==existing.buildId)
      throw Error('原地址仍在运行 '+existing.buildId+'，这份安装已更新为 '+localBuild+'。请保存游戏，结束原游戏服务，再沿用原运行目录和端口启动，以继续这份存档。');
    const localRevision=await authorRuntimeRevision();
    if(existing.authorRuntimeRevision!==localRevision)
      throw Error('原地址仍在运行旧的作者与世界规则。请保存游戏，结束原游戏服务，再沿用原运行目录和端口启动，以继续这份存档。');
    // A running service may have been started from a different shell or before a login change.
    const check = await fetch(url + 'api/play/author', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      redirect: 'error', signal: AbortSignal.timeout(60000)
    });
    if (!check.ok) throw Error('当前游戏的后台作者未就绪。' + await check.text());
    return gamePage(url);
  }
  try { await availablePort(port); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    if (!(await health(port))) throw Error('原游玩端口 ' + port + ' 已被其他程序占用。请释放这个端口后重试，以便继续原存档。');
  }

  await checkConfiguredAuthor();

  const log = await open(logFile, 'a');
  let child, failure;
  try {
    child = spawn(process.execPath, ['src/server/start.mjs'], {
      cwd: root, detached: true, windowsHide: true, stdio: ['ignore', log.fd, log.fd],
      env: { ...process.env, RIVERSIDE_RUNTIME_DIR: runtimeDir, RIVERSIDE_PORT: String(port),
        RIVERSIDE_AGENT: provider, RIVERSIDE_AUTONOMY: 'on' }
    });
    child.once('error', (error) => { failure = error; });
    child.unref();
  } finally { await log.close(); }
  for (;;) {
    const info = await health(port);
    if (ready(info)) return gamePage(url);
    if (failure) throw failure;
    if (!info && (child.exitCode !== null || child.signalCode !== null))
      throw Error('未能在原游玩端口 ' + port + ' 启动。请检查端口占用和启动日志 ' + logFile);
    await wait(200);
  }
}
try {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) throw Error('请先安装 Node.js 22.12 或更高版本。');
  console.log(await start());
} catch (error) {
  const message = error.code === 'ENOENT' && error.syscall?.startsWith('spawn')
    ? '找不到所选后台作者。请按 PLAY.md 检查运行程序后重试。'
    : error.code === 'ERR_MODULE_NOT_FOUND' ? '缺少游戏依赖。请在项目目录运行 npm ci --include=dev。' : error.message;
  console.error(message);
  process.exitCode = 1;
}
