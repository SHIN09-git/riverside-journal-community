import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {z} from 'zod';
import {openSceneStream} from '../src/server/author-session.mjs';

for (const mode of ['cooperative','stubborn']) test('作者中断协议与迟到输出 '+mode, async () => {
  const dir = await mkdtemp(path.join(tmpdir(),'riverside-interrupt-'));
  const cli = {exe:process.execPath,prefix:[fileURLToPath(new URL('./fixtures/author-peer.mjs',import.meta.url))],
    tools:[],model:'protocol-fixture',env:{...process.env,PEER_MODE:mode}};
  const writer = await openSceneStream(dir,cli,new AbortController().signal);
  const draft = signal => writer.draft(dir,z.strictObject({ready:z.literal(true)}),'本地协议测试',signal,()=>{},{repair:false});
  try {
    const ctl = new AbortController(), work = draft(ctl.signal);
    let pids;
    for(let i=0;i<200 && !pids;i++) {
      const data = await readFile(path.join(dir,'peer-ready.json'),'utf8').catch(()=>undefined);
      if(data) pids = JSON.parse(data); else await delay(10);
    }
    assert.ok(pids);
    ctl.abort();
    await assert.rejects(work);
    assert.deepEqual(JSON.parse(await readFile(path.join(dir,'interrupt.json'),'utf8')),{threadId:'local-peer',turnId:'1'});
    if (mode === 'cooperative') assert.deepEqual(await draft(new AbortController().signal),{ready:true});
    else {
      const alive = pid => {try {process.kill(pid,0);return true;} catch {return false;}};
      for(let i=0;i<150 && pids.some(alive);i++) await delay(20);
      assert.ok(pids.every(pid=>!alive(pid)), '超出宽限后只回收本次作者及其子进程');
      assert.equal(writer.closed,true);
    }
  } finally {
    writer.close();
    if(path.dirname(dir)===path.resolve(tmpdir()) && path.basename(dir).startsWith('riverside-interrupt-'))
      await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:80});
  }
});
test('准备会话、失败草稿与修复共享实际调用与用量预算，重开仍然计数',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'river-budget-'));
  const {AuthorUsage}=await import('../src/server/author-usage.mjs');
  const target={worldId:crypto.randomUUID(),branchId:crypto.randomUUID()};
  process.env.RIVERSIDE_AUTHOR_MAX_CALLS='3'; process.env.RIVERSIDE_AUTHOR_MAX_OUTPUT_TOKENS='10';
  const ledger=new AuthorUsage(target,dir);
  try {
    const warm=await ledger.start({purpose:'prepare'}); await ledger.finish(warm,{input_tokens:10,output_tokens:2},'completed');
    const failed=await ledger.start({purpose:'author'}); await ledger.finish(failed,{input_tokens:30,output_tokens:8},'failed');
    await assert.rejects(ledger.start({purpose:'repair'}),/额度/);
    process.env.RIVERSIDE_AUTHOR_MAX_OUTPUT_TOKENS='100';
    const competing=await Promise.allSettled([ledger.start({purpose:'repair'}),ledger.start({purpose:'repair'})]);
    assert.equal(competing.filter(s=>s.status==='fulfilled').length,1);
    await ledger.finish(competing.find(s=>s.status==='fulfilled').value,{input_tokens:12,output_tokens:6},'completed');
    const restored=new AuthorUsage(target,dir);
    await restored.ready;
    assert.deepEqual(restored.snapshot(),{calls:3,input_tokens:52,output_tokens:16,unreported:0,exhausted:true});
  } finally {
    await rm(dir,{recursive:true,force:true});
    delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS; delete process.env.RIVERSIDE_AUTHOR_MAX_OUTPUT_TOKENS;
  }
});
