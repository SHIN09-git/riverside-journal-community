// Keep the preview audit and the released client independently reproducible.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const reference = 'eff201d77a5988a0504084540f9693455d3175cc';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const reconstructed = 'ad52fba6187bc2092a976a89220ab8f03ff9423d';
const original = spawnSync('git', ['show', reference + ':player-files.json'], {cwd:root}).stdout;
assert.ok(original?.length, '需要包含预览分支历史的完整 Git 克隆。');
assert.equal(sha(original), 'd19286308c8026ac9da53762b398919e202f8ba0b71b28874ffaaf5597477a2e', '历史清单已改变');
const { files } = JSON.parse(original);
const paths = Object.keys(files);
assert.equal(paths.length, 315);

// Batch reads avoid spawning git once per asset. A shallow checkout must fetch
// the reference first; absence of history is not evidence of equivalence.
function checkSnapshot(commit, names) {
  const git = spawnSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: names.map(name => commit + ':' + name + '\n').join(''),
    maxBuffer: 128 * 1024 * 1024
  });
  if (git.status !== 0) throw Error('请用含 ' + commit + ' 的完整 Git 克隆执行验证。');
  let start = 0;
  for (const name of names) {
    const end = git.stdout.indexOf(10, start);
    const header = git.stdout.toString('utf8', start, end);
    const match = header.match(/^[0-9a-f]+ blob (\d+)$/);
    assert.ok(match, '找不到原文件，请检查克隆历史：' + name);
    const length = Number(match[1]);
    assert.equal(sha(git.stdout.subarray(end + 1, end + 1 + length)), files[name], '历史文件不符：' + name);
    start = end + 2 + length;
  }
}
checkSnapshot(reference,paths);
console.log('历史玩家包：' + paths.length + '/' + paths.length + ' SHA-256 一致。');

// The preview changed two development entry points. Keep that archive verifiable even as main evolves.
const kept = paths.filter(name => !['package.json','scripts/build.mjs'].includes(name));
checkSnapshot(reconstructed,kept);
console.log('历史重建提交保留了 ' + kept.length + ' 个相同文件。');

const folder = path.join(root, 'build');
const entries = await readdir(folder, {recursive:true,withFileTypes:true});
assert.ok(!entries.some(entry=>entry.isSymbolicLink()), '重建目录不应含软链接');
const actual = entries.filter(entry=>entry.isFile())
  .map(entry=>path.relative(folder,path.join(entry.parentPath,entry.name)).split(path.sep).join('/')).sort();
const args=process.argv.slice(2);
assert.ok(!args.length || args.length===1&&args[0]==='--preview','只支持 --preview 核对历史客户端。');
const target=args.length ? Object.fromEntries(paths.filter(name=>name.startsWith('build/')).map(name=>[name.slice(6),files[name]]))
  : JSON.parse(await readFile(path.join(root,'docs','release-013-build.json'),'utf8'));
const expected = Object.keys(target).sort();
assert.deepEqual(actual, expected, '重建文件清单不符，请查看源码与依赖版本');
for (const name of actual)
  assert.equal(sha(await readFile(path.join(folder, name))),target[name], '重建文件不符：'+name);
console.log((args.length?'历史预览客户端：':'0.13.0 正式客户端：')+actual.length + '/' + expected.length +
  ' SHA-256 一致（构建产物一致不代表原始源码文本相同）。');
