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

test('在原端口继承启动作者，运行中的任务沿用原作者设置', async () => {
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
  const turnFile = path.join(runtime,'active-turn.json');
  const priorSettings = {route:'pi',models:{codex:'old-model',pi:'old-pi'},allowDefaultFallback:true,
    profiles:[{route:'codex',providerId:'openai',model:'fixture',phase:'author',effort:'low'}]};
  const settingsFile = path.join(runtime,'author-settings.json');
  await writeFile(settingsFile,JSON.stringify(priorSettings));
  await writeFile(login, 'yes');
  await writeFile(cli, [
    "import { existsSync, writeFileSync } from 'node:fs';",
    "import { createInterface } from 'node:readline';",
    "if (process.argv.includes('--version')) { console.log('fixture 1.0.0'); process.exit(0); }",
    "for await (const line of createInterface({input:process.stdin})) {",
    "  const msg = JSON.parse(line);",
    "  if (msg.id === undefined) continue;",
    "  const signedIn = existsSync(process.env.RIVERSIDE_TEST_LOGIN);",
    "  const results = {initialize:{}, 'account/read':{requiresOpenaiAuth:true, account:signedIn ? {type:'chatgpt'} : null},",
    "    'model/list':{data:[{id:'fixture',model:'fixture',supportedReasoningEfforts:[{reasoningEffort:'high'}]}]},",
    "    'thread/start':{thread:{id:'fixture-thread'},model:msg.params?.model,reasoningEffort:'high'}, 'turn/start':{turn:{id:'fixture-turn'}}};",
    "  const result = results[msg.method];",
    "  if (!result) process.exit(2);",
    "  console.log(JSON.stringify({id:msg.id,result}));",
    "  if (msg.method === 'turn/start') writeFileSync(process.env.RIVERSIDE_TEST_TURN,JSON.stringify(msg.params));",
    "}"
  ].join('\n'));
  const env = { ...process.env, RIVERSIDE_RUNTIME_DIR: runtime, RIVERSIDE_PORT: String(port),
    RIVERSIDE_AGENT: 'codex', RIVERSIDE_AUTONOMY: 'on', RIVERSIDE_CODEX_BIN: cli, RIVERSIDE_CODEX_MODEL: 'fixture',
    RIVERSIDE_CODEX_EFFORT:'high', RIVERSIDE_PI_BIN:cli, RIVERSIDE_TEST_LOGIN:login, RIVERSIDE_TEST_TURN:turnFile };
  const service = spawn(process.execPath, ['src/server/start.mjs','--author','codex'], { cwd: root, env, windowsHide: true, stdio: 'ignore' });
  const ended = once(service, 'exit');
  const run = (script,args,environment = env) => promisify(execFile)(process.execPath,[script,...args],
    { cwd:root, env:environment, timeout:30000 });
  const play = (...args) => run('scripts/play.mjs',args);
  const get = route => fetch(url+'api/'+route).then(response=>response.json());
  const makeJourney = async () => {
    const target = {worldId:crypto.randomUUID(),branchId:crypto.randomUUID()};
    const res = await fetch(url+'api/journey/start',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({target,intent:'去看看桥边的红灯。',donated:0,quest:'available'})});
    assert.equal(res.status,200);
    return res.json();
  };
  try {
    const withoutAuthor = {...env};
    delete withoutAuthor.RIVERSIDE_AGENT;
    for (const script of ['scripts/play.mjs','src/server/start.mjs'])
      await assert.rejects(run(script,[],withoutAuthor), e => !e.stdout.trim() && e.stderr.includes('--author'));
    await assert.rejects(play('--author','host'), e => e.stderr.includes('--host'));
    await assert.rejects(play('--author','host','--host','current-agent'), e => e.stderr.includes('--worker'));
    await assert.rejects(play('--author','codex','--host','other'), e => e.stderr.includes('--host'));
    const deadline = Date.now() + 45000;
    while (!(await fetch(url + 'api/health').then(r => r.ok).catch(() => false))) {
      assert.ok(service.exitCode === null && Date.now() < deadline, '测试游戏应能启动');
      await wait(100);
    }
    const starts = await Promise.all([play(), play()]);
    for (const result of starts) assert.equal(result.stdout.trim(), url);
    const identity = await get('health');
    assert.equal(identity.agent,'codex');
    // An old pulse checks decoding and the world contract without requesting a model turn.
    const world = {region:'woods',seq:80,resources:{gold:4,grain:2,herb:1},memories:['药田边的引水刻度：' + '草'.repeat(100)],ongoing:[],
      places:Array.from({length:100}, (_,i) => ({id:'river/event-' + i + '/local',region:'woods',area:'林地',kind:'speaker',name:'居民' + i}))};
    const activity = JSON.stringify({target:{worldId:crypto.randomUUID(),branchId:crypto.randomUUID()},observedAt:1,
      region:'林地',quest:'donated',donated:3,evidence:[{kind:'gather',text:'采得草药 ×1。'}],known:[],world});
    assert.ok(activity.length > 4096);
    const accepted = await fetch(url + 'api/journey/activity',{method:'POST',headers:{'content-type':'application/json'},body:activity});
    assert.equal(accepted.status,200);
    assert.equal((await accepted.json()).total,0);

    const oldJob = await makeJourney();
    assert.equal(oldJob.authorConfig.route,'codex');
    assert.equal(oldJob.authorConfig.model,'fixture');
    assert.equal(oldJob.authorConfig.explicitEffort,'high');
    let wire;
    for (let i=0; i<100 && !wire; i++) {
      wire = await readFile(turnFile,'utf8').then(JSON.parse).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (!wire) await wait(100);
    }
    assert.equal(wire?.effort,'high');
    await unlink(login);
    await assert.rejects(play('--author','codex','--model','unavailable'), e => !e.stdout.trim() && e.stderr.includes('需要登录'));
    assert.equal((await get('author/settings')).launchAuthor.model,'fixture');
    await assert.rejects(run('scripts/play.mjs',['--author','pi'],{...env,RIVERSIDE_PI_BIN:cli+'-other'}),
      e => !e.stdout.trim() && e.stderr.includes('本次作者的连接配置与当前游戏进程不同'));
    assert.equal((await get('health')).agent,'codex');

    const switched = await play('--author','pi','--model','fixture-pi','--effort','medium');
    assert.equal(switched.stdout.trim(),url);
    const after = await get('health');
    assert.equal(after.agent,'pi');
    assert.equal(after.pid,identity.pid);
    const newJob = await makeJourney();
    assert.equal(newJob.authorConfig.route,'pi');
    assert.equal(newJob.authorConfig.model,'fixture-pi');
    assert.equal(newJob.authorConfig.explicitEffort,'medium');
    const stillWriting = await get('journey?'+new URLSearchParams(oldJob.target));
    assert.equal(stillWriting.stage,'running');
    assert.deepEqual(stillWriting.authorConfig,oldJob.authorConfig);
    assert.notEqual(stillWriting.authorConfig.fingerprint,newJob.authorConfig.fingerprint);
    assert.deepEqual(JSON.parse(await readFile(settingsFile,'utf8')),priorSettings);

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
