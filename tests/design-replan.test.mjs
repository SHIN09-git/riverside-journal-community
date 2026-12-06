import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run = promisify(execFile);
const replay = fileURLToPath(new URL('./fixtures/historic-replan-run.mjs',import.meta.url));

for (const name of ['revision-1','revision-2','prior-passage','accepted-promise','intent','resources','same-reason','cancel','restart']) {
  test('归档面包铺重拟 '+name,{timeout:100_000},async () => {
    const root=await mkdtemp(path.join(tmpdir(),'riverside-historic-replan-'));
    try { await run(process.execPath,['--import','tsx',replay,name,root],{timeout:90_000}); }
    catch (error) { assert.fail(error.stderr || error.stdout || error.message); }
    finally { await rm(root,{recursive:true,force:true}); }
  });
}
