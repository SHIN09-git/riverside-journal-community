import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run = promisify(execFile);
const replay = fileURLToPath(new URL('./fixtures/historic-replan-run.mjs',import.meta.url));

for (const name of ['revision-1','revision-2','prior-passage','accepted-promise','intent','resources','same-reason','cancel','restart']) {
  test('归档面包铺重拟 '+name,{timeout:18_000},async () => {
    try { await run(process.execPath,['--import','tsx',replay,name],{timeout:15_000}); }
    catch (error) { assert.fail(error.stderr || error.stdout || error.message); }
  });
}
