import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { root } from '../scripts/build.mjs';
import { installImmutable } from '../src/server/local.mjs';

test('已建到一半的版本目录可由并行启动补齐，最后才出现构建标记',async t=>{
  const base=await mkdtemp(path.join(tmpdir(),'riverside-version-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const destination=path.join(base,'installed'),label='build.json';
  await mkdir(path.join(destination,'assets'),{recursive:true});
  await writeFile(path.join(destination,'assets','kept'),'kept');
  const stages=await Promise.all(['one','two'].map(async name=>{
    const stage=path.join(base,name);await mkdir(path.join(stage,'assets'),{recursive:true});
    await writeFile(path.join(stage,'assets','kept'),'kept');
    await writeFile(path.join(stage,'assets','new'),'complete');
    await writeFile(path.join(stage,label),'identity');return stage;
  }));
  await assert.rejects(readFile(path.join(destination,label)),{code:'ENOENT'});
  await Promise.all(stages.map(stage=>installImmutable(stage,destination,label)));
  assert.equal(await readFile(path.join(destination,'assets','new'),'utf8'),'complete');
  assert.equal(await readFile(path.join(destination,label),'utf8'),'identity');
});

test('重复启动复用同一份游戏，原端口被别的服务接管时保留存档地址', async () => {
  const runtime = await mkdtemp(path.join(tmpdir(), 'riverside-play-'));
  let foreignIdentity={app:'riverside-journal',instanceId:'other',status:'ok'};
  const other = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(foreignIdentity));
  });
  async function listen(port) {
    other.listen(port, '127.0.0.1');
    await once(other, 'listening');
    return other.address().port;
  }
  const port = await listen(0);
  await new Promise(resolve => other.close(resolve));
  const url = 'http://127.0.0.1:' + port + '/';
  const cli = path.join(runtime, 'author.mjs');
  const login = path.join(runtime, 'signed-in');
  await writeFile(login, 'yes');
  await writeFile(cli, [
    "import { existsSync } from 'node:fs';",
    "import { createInterface } from 'node:readline';",
    "for await (const line of createInterface({input:process.stdin})) {",
    "  const msg = JSON.parse(line);",
    "  if (msg.id === undefined) continue;",
    "  if (!['initialize', 'account/read'].includes(msg.method)) process.exit(2);",
    "  const result = msg.method === 'initialize' ? {} : {requiresOpenaiAuth:true, account:existsSync('signed-in') ? {type:'chatgpt', email:null, planType:'plus'} : null};",
    "  console.log(JSON.stringify({id:msg.id,result}));",
    "}"
  ].join('\n'));
  const env = { ...process.env, RIVERSIDE_RUNTIME_DIR: runtime, RIVERSIDE_PORT: String(port),
    RIVERSIDE_AGENT: 'codex', RIVERSIDE_AUTONOMY: 'on', RIVERSIDE_CODEX_BIN: cli, RIVERSIDE_CODEX_MODEL: 'fixture' };
  const service = spawn(process.execPath, ['src/server/start.mjs'], { cwd: root, env, windowsHide: true, stdio: 'ignore' });
  const ended = once(service, 'exit');
  const play = () => promisify(execFile)(process.execPath, ['scripts/play.mjs'], { cwd: root, env, timeout: 30000 });
  try {
    const deadline = Date.now() + 45000;
    while (!(await fetch(url + 'api/health').then(r => r.ok).catch(() => false))) {
      assert.ok(service.exitCode === null && Date.now() < deadline, '测试游戏应能启动');
      await wait(100);
    }
    const starts = await Promise.all([play(), play()]);
    for (const result of starts) assert.equal(result.stdout.trim(), url);
    const identity=await fetch(url+'api/health').then(r=>r.json());
    // An old pulse checks decoding and the world contract without requesting a model turn.
    const world = {region:'woods',seq:80,resources:{gold:4,grain:2,herb:1},memories:['药田边的引水刻度：' + '草'.repeat(100)],ongoing:[],
      places:Array.from({length:100}, (_,i) => ({id:'river/event-' + i + '/local',region:'woods',area:'林地',kind:'speaker',name:'居民' + i}))};
    const activity = JSON.stringify({target:{worldId:crypto.randomUUID(),branchId:crypto.randomUUID()},observedAt:1,
      region:'林地',quest:'donated',donated:3,evidence:[{kind:'gather',text:'采得草药 ×1。'}],known:[],world});
    assert.ok(activity.length > 4096);
    const accepted = await fetch(url + 'api/journey/activity',{method:'POST',headers:{'content-type':'application/json'},body:activity});
    assert.equal(accepted.status,200);
    assert.equal((await accepted.json()).total,0);
    await unlink(login);
    await assert.rejects(play(), e => !e.stdout.trim() && e.stderr.includes('需要登录'));
    service.kill();
    await ended;
    await listen(port);
    foreignIdentity={...identity,authorRuntimeRevision:'earlier-rules'};
    await assert.rejects(play(),e=>!e.stdout.trim() && e.stderr.includes('旧的作者与世界规则'));
    foreignIdentity={...identity,buildId:'riverside-m3-1234567890abcdef'};
    await assert.rejects(play(),e=>!e.stdout.trim() && e.stderr.includes('原地址仍在运行') && e.stderr.includes(identity.buildId));
    foreignIdentity={...foreignIdentity,instanceId:'other'};
    await assert.rejects(play(), e => !e.stdout.trim() && e.stderr.includes('已被其他程序占用'));
    assert.equal(await readFile(path.join(runtime, 'play-port'), 'utf8'), String(port));
  } finally {
    if (service.exitCode === null && service.signalCode === null) service.kill();
    await ended;
    if (other.listening) await new Promise(resolve => other.close(resolve));
    assert.equal(path.dirname(runtime), path.resolve(tmpdir()));
    assert.ok(path.basename(runtime).startsWith('riverside-play-'));
    await rm(runtime, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
  }
});
