// Smoke-test the installed player's real launcher, worker CLI and publishing pipeline
// with a local JSON fixture. No external model is called.
import assert from 'node:assert/strict';
import { execFile,spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';

const [directory,mode,evidence,...extra]=process.argv.slice(2);
if (!directory || extra.length || mode && (!['--opening','--playbook'].includes(mode) || !evidence))
  throw Error('用法：node tests/host-release.mjs <玩家包安装目录> [--opening 或 --playbook <证据目录>]');
const root=path.resolve(directory),runtime=await mkdtemp(path.join(tmpdir(),'riverside-current-chat-'));
const socket=createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port+'/';
await new Promise(resolve=>socket.close(resolve));
const env={...process.env,RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_PORT:String(port)};
delete env.RIVERSIDE_AGENT;
const worker=crypto.randomUUID();
const args=['--author','host','--host','antigravity','--worker',worker,'--model','session-fixture','--effort','high'];
const host=spawn(process.execPath,['src/server/start.mjs',...args],{cwd:root,env,windowsHide:true,stdio:'ignore'});
const stopped=once(host,'exit');
const run=(script,...args)=>promisify(execFile)(process.execPath,[script,...args],{cwd:root,env,windowsHide:true,timeout:30000});
try {
  const deadline=Date.now()+30000;
  while (!await fetch(base+'api/health').then(r=>r.ok).catch(()=>false)) {
    assert.ok(host.exitCode === null && Date.now()<deadline,'本机游戏未启动'); await wait(150);
  }
  assert.equal((await run('scripts/play.mjs',...args)).stdout.trim(),base);
  assert.equal(Number(await readFile(path.join(runtime,'play-port'),'utf8')),port);
  const target={worldId:crypto.randomUUID(),branchId:crypto.randomUUID()};
  const post=(route,body)=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const next=()=>run('scripts/host-author.mjs','next','--worker',worker,'--host','antigravity',
    '--model','session-fixture','--effort','high','--wait','15').then(result=>JSON.parse(result.stdout));
  const obsolete=await post('api/journey/start',{target,intent:'去一座旧旅店。',quest:'available',donated:0});
  assert.ok(obsolete.ok);
  const old=await next();
  const oldJob=await fetch(base+'api/journey?'+new URLSearchParams(target)).then(r=>r.json());
  assert.equal(oldJob.hostActivity,'claimed');
  assert.ok(oldJob.hostLastReportAt>0);
  const stoppedJob=await (await post('api/journey/cancel',{...target,jobId:oldJob.id})).json();
  assert.equal(stoppedJob.cancelState,'local_delivery_revoked');
  assert.equal(stoppedJob.providerStopped,null);
  assert.deepEqual(await next(),{
    id:old.id,cancelled:true,reason:'cancel',resume:null,
    message:'玩家已撤回这份路引，旧稿不再接入。'
  });
  await assert.rejects(run('scripts/host-author.mjs','reply','--worker',worker,'--id',old.id,
    '--file',path.join(root,'content','authoring','ferry-sample.json')),/已撤回/);
  const r=await fetch(base+'api/journey/start',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({target,intent:'去潮生粮栈找船上的木斗。',quest:'available',donated:0,retry:true})});
  assert.ok(r.ok,await r.text());
  const {id,prompt}=await next();
  assert.notEqual(id,old.id);
  assert.ok(prompt.includes('潮生粮栈') && prompt.includes('JSON Schema'));
  await run('scripts/host-author.mjs','reply','--worker',worker,'--id',id,'--file',path.join(root,'content','authoring','ferry-sample.json'));
  let job;
  for(let i=0;i<100;i++) {
    job=await fetch(base+'api/journey?'+new URLSearchParams(target)).then(r=>r.json());
    if (job.stage==='published' || job.stage==='failed') break;
    await wait(150);
  }
  assert.equal(job.stage,'published',JSON.stringify(job.checkpoint?.errors));
  assert.notEqual(job.id,oldJob.id);
  assert.equal(job.hostActivity,'delivered');
  assert.equal(job.authorConfig.providerId,'antigravity');
  assert.equal(job.runIdentity.modelReported,'session-fixture');
  assert.equal(job.runIdentity.effortConfirmed,'high');
  await run('scripts/play.mjs','--author','host','--host','antigravity','--worker',crypto.randomUUID());
  const ended=await run('scripts/host-author.mjs','next','--worker',worker,'--host','antigravity','--wait','0');
  assert.deepEqual(JSON.parse(ended.stdout),{released:true});
  console.log('当前聊天领取路引、提交本地样稿并发布地图：'+job.name);
} finally {
  host.kill(); await stopped;
  await rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}

const openingEvidence=mode ? path.resolve(evidence) :
  process.env.CI==='true' ? path.resolve('output','installed-journey','host-opening') : undefined;
if (openingEvidence) {
  (await import('tsx/esm/api')).register();
  const {verifyHostOpening}=await import('./verify-host-opening.mjs');
  await verifyHostOpening(root,openingEvidence,mode==='--playbook'?'balance':undefined);
}
