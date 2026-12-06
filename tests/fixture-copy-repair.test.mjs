import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const run = promisify(execFile);
const script = fileURLToPath(new URL('./fixtures/historic-fixture-copy-run.mjs',import.meta.url));
for (const mode of ['publish','mechanical-edit','late-premise','legacy-checkpoint']) {
  test('归档正式稿的物件文案字段补丁 '+mode,{timeout:100_000},async ()=>{
    try { await run(process.execPath,['--import','tsx',script,mode],{timeout:90_000}); }
    catch (error) { assert.fail(error.stderr || error.stdout || error.message); }
  });
}
