// Separate proof of the archived player and the local build. Do not overwrite
// player-files.json to "fix" a mismatch; it belongs to the pinned player commit.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const reference = 'eff201d77a5988a0504084540f9693455d3175cc';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await readFile(path.join(root,'player-files.json'));
assert.equal(sha(original), 'd19286308c8026ac9da53762b398919e202f8ba0b71b28874ffaaf5597477a2e', '历史清单已改变');
const { files } = JSON.parse(original);
const paths = Object.keys(files);
assert.equal(paths.length, 315);

// Batch reads avoid spawning git once per asset. A shallow checkout must fetch
// the reference first; absence of history is not evidence of equivalence.
const git = spawnSync('git', ['cat-file', '--batch'], {
  cwd: root,
  input: paths.map(name => reference + ':' + name + '\n').join(''),
  maxBuffer: 128 * 1024 * 1024
});
if (git.status !== 0) throw Error('请用含 ' + reference + ' 的完整 Git 克隆执行验证。');
let start = 0;
for (const name of paths) {
  const end = git.stdout.indexOf(10, start);
  const header = git.stdout.toString('utf8', start, end);
  const match = header.match(/^[0-9a-f]+ blob (\d+)$/);
  assert.ok(match, '找不到原文件，请检查克隆历史：' + name);
  const length = Number(match[1]);
  assert.equal(sha(git.stdout.subarray(end + 1, end + 1 + length)), files[name], '历史文件不符：' + name);
  start = end + 2 + length;
}
console.log('历史玩家包：' + paths.length + '/' + paths.length + ' SHA-256 一致。');

// Only the source runner and npm scripts are allowed to differ in this tree.
// The separately tracked build/ must never become the writable Vite outDir.
const expectedSourceChanges = new Set(['package.json','scripts/build.mjs']);
for (const name of paths) {
  if (expectedSourceChanges.has(name)) continue;
  assert.equal(sha(await readFile(path.join(root,name))), files[name], '原包文件意外改变：' + name);
}
console.log('当前源码树：原包中的 ' + (paths.length - expectedSourceChanges.size) +
  ' 项一致，另有两处开发入口变更：' + [...expectedSourceChanges].join('、') + '。');

const folder = path.join(root, 'build-source');
const entries = await readdir(folder, {recursive:true,withFileTypes:true});
assert.ok(!entries.some(entry=>entry.isSymbolicLink()), '重建目录不应含软链接');
const actual = entries.filter(entry=>entry.isFile())
  .map(entry=>path.relative(folder,path.join(entry.parentPath,entry.name)).split(path.sep).join('/')).sort();
const expected = paths.filter(name=>name.startsWith('build/')).map(name=>name.slice(6)).sort();
assert.deepEqual(actual, expected, '重建文件清单不符，请查看源码与依赖版本');
for (const name of actual)
  assert.equal(sha(await readFile(path.join(folder, name))),files['build/'+name], '重建文件不符：'+name);
console.log('本地重建客户端：' + actual.length + '/' + expected.length +
  ' SHA-256 一致（构建产物一致不代表原始源码文本相同）。');
