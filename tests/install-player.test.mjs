import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,readdir,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { installPlayer } from '../scripts/install-player.mjs';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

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

test('从已解压的玩家包到所选项目，只复制通过校验的发行文件，不带存档或覆盖续玩目录',async t=>{
  const temp=await mkdtemp(path.join(tmpdir(),'河岸 本地 '));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const base=path.join(temp,'新的 项目'), src=path.join(temp,'现有安装'), run=promisify(execFile);
  await mkdir(base);
  await writeFile(path.join(base,'笔记.txt'),'留在这里');
  const input={
    'scripts/install-player.mjs':await readFile(new URL('../scripts/install-player.mjs',import.meta.url)),
    'scripts/play.mjs':'// local',
    'build/build.json':'{}',
    'package.json':JSON.stringify({name:'riverside-journal',version:'0.11.0'}),
    '开始游玩.html':'游戏入口'
  };
  const files={};
  for (const [name,body] of Object.entries(input)) {
    await mkdir(path.dirname(path.join(src,name)),{recursive:true});
    await writeFile(path.join(src,name),body);
    files[name]=createHash('sha256').update(body).digest('hex');
  }
  const writeManifest=extra=>writeFile(path.join(src,'player-files.json'),JSON.stringify({version:'0.11.0',files:{...files,...extra}}));
  const install=()=>run(process.execPath,[path.join(src,'scripts/install-player.mjs'),'--from-player','--workspace',base],{windowsHide:true});
  await mkdir(path.join(src,'runtime'));
  await writeFile(path.join(src,'runtime','存档'),'私人数据');
  await writeFile(path.join(src,'build','旧地图'),'没有列入清单');
  for (const key of ['runtime/存档','build/../../覆盖','src/../用户文件','src/旧稿:备用']) {
    await writeManifest({[key]:'0'.repeat(64)});
    await assert.rejects(install(),/异常路径/);
  }
  await writeManifest({'build/build.json':'0'.repeat(64)});
  await assert.rejects(install(),/文件已变更/);
  assert.deepEqual(await readdir(base),['笔记.txt']);
  await writeManifest();
  const dest=path.join(base,'riverside-journal');
  assert.equal((await install()).stdout.trim(),dest);
  assert.deepEqual(await readdir(path.join(dest,'build')),['build.json']);
  await assert.rejects(readdir(path.join(dest,'runtime')),{code:'ENOENT'});
  assert.equal(await readFile(path.join(dest,'开始游玩.html'),'utf8'),'游戏入口');
  await writeFile(path.join(dest,'开始游玩.html'),'保留原进度');
  assert.equal((await install()).stdout.trim(),dest);
  assert.equal(await readFile(path.join(dest,'开始游玩.html'),'utf8'),'保留原进度');
  assert.equal(await readFile(path.join(base,'笔记.txt'),'utf8'),'留在这里');
});
