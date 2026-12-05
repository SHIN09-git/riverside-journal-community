import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,readdir,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { installPlayer } from '../scripts/install-player.mjs';

test('安装器要求选择项目，只续玩这个项目里的游戏，并保留旁边的文件',async t=>{
  const base=await mkdtemp(path.join(tmpdir(),'riverside-project-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  await assert.rejects(installPlayer(),/当前所选项目/);
  await assert.rejects(installPlayer('.'),/绝对路径/);
  const note=path.join(base,'玩家笔记');
  await writeFile(note,'保留');
  await assert.rejects(installPlayer(base,{archive:note,checksum:note}),/校验文件/);
  assert.deepEqual(await readdir(base),['玩家笔记']);
  const game=path.join(base,'riverside-journal');
  await mkdir(game);
  await assert.rejects(installPlayer(base),/同名目录/);
  await mkdir(path.join(game,'scripts'));
  await writeFile(path.join(game,'package.json'),JSON.stringify({name:'riverside-journal'}));
  await writeFile(path.join(game,'scripts','play.mjs'),'');
  assert.equal(await installPlayer(base),game);
  assert.equal(await installPlayer(game),game);
  assert.equal(await readFile(note,'utf8'),'保留');
});
