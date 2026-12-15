import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import timers from 'node:timers/promises';
import {syncBuiltinESMExports} from 'node:module';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {replaceSnapshot} from '../src/server/local.mjs';

async function files(t) {
  const dir=await fs.mkdtemp(path.join(tmpdir(),'river-snapshot-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const tmp=path.join(dir,'state.tmp'), state=path.join(dir,'state.json');
  await fs.writeFile(state,'old');
  await fs.writeFile(tmp,'new');
  return {tmp,state};
}

// Model a polling reader that opens the file on the same timer tick as each
// delayed retry. Between ticks the reader closes the file normally.
function pollingReader(t,permanent=false) {
  const rename=fs.rename, stats={attempts:0,wait:0};
  let busy=true;
  const delay=t.mock.method(timers,'setTimeout',async ms=>{
    busy=true;
    stats.wait+=ms;
    assert.ok(stats.wait<=500,'临时占用不应延长原来的等待预算');
  });
  const move=t.mock.method(fs,'rename',async (...args)=>{
    assert.ok(++stats.attempts<=30,'持久写入错误必须返回');
    if(!busy)return rename(...args);
    busy=permanent;
    throw Object.assign(Error('file in use'),{code:'EPERM'});
  });
  syncBuiltinESMExports();
  t.after(()=>{move.mock.restore();delay.mock.restore();syncBuiltinESMExports();});
  return stats;
}

test('Windows 轮询与写入同时唤醒，读者关闭后仍能替换私稿',{skip:process.platform!=='win32'},async t=>{
  const {tmp,state}=await files(t);
  const stats=pollingReader(t);
  await replaceSnapshot(tmp,state);
  assert.ok(stats.attempts>1);
  assert.equal(await fs.readFile(state,'utf8'),'new');
  await assert.rejects(fs.stat(tmp),{code:'ENOENT'});
});

test('私稿持续不可写时返回原错误，旧存档和待写文件都保持完整',async t=>{
  const {tmp,state}=await files(t);
  const stats=pollingReader(t,true);
  await assert.rejects(replaceSnapshot(tmp,state),{code:'EPERM'});
  if(process.platform==='win32')assert.ok(stats.wait>0);
  else assert.equal(stats.attempts,1);
  assert.equal(await fs.readFile(state,'utf8'),'old');
  assert.equal(await fs.readFile(tmp,'utf8'),'new');
});
