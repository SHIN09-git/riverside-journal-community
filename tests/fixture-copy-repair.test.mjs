import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const run = promisify(execFile);
const script = fileURLToPath(new URL('./fixtures/historic-fixture-copy-run.mjs',import.meta.url));
for (const mode of ['publish','mechanical-edit','late-premise','legacy-checkpoint']) {
  test('归档正式稿的物件文案字段补丁 '+mode,{timeout:100_000},async ()=>{
    const root=await mkdtemp(path.join(tmpdir(),'riverside-fixture-copy-'));
    try { await run(process.execPath,['--import','tsx',script,mode,root],{timeout:90_000}); }
    catch (error) { assert.fail(error.stderr || error.stdout || error.message); }
    finally { await rm(root,{recursive:true,force:true,maxRetries:3}); }
  });
}
