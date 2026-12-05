import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { access, lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';

const run = promisify(execFile);
const releaseApi = 'https://api.github.com/repos/SHIN09-git/riverside-journal-community/releases/latest';
const folder = 'riverside-journal';
async function installed(dir) {
  try {
    const pkg = JSON.parse(await readFile(path.join(dir,'package.json'),'utf8'));
    if (pkg.name !== folder) return false;
    await access(path.join(dir,'scripts','play.mjs')); return true;
  } catch { return false; }
}
async function remote(url) {
  const response = await fetch(url,{headers:{'User-Agent':'Riverside-Player-Installer'},signal:AbortSignal.timeout(120000)});
  if (!response.ok) throw Error('下载失败，HTTP '+response.status);
  return response;
}
async function extract(file,dir) {
  if (process.platform === 'win32') {
    // Use Windows' Unicode filesystem API for the chosen directory and ZIP entry names.
    const powershell = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    await run(powershell,['-NoProfile','-NonInteractive','-Command',
      "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
      "[IO.Compression.ZipFile]::ExtractToDirectory($env:RIVERSIDE_INSTALL_ZIP, (Get-Location).Path)"],
      {cwd:dir,windowsHide:true,env:{...process.env,RIVERSIDE_INSTALL_ZIP:file}});
    return;
  }
  try { await run('unzip',['-q',file,'-d',dir]); }
  catch (err) { if (err.code !== 'ENOENT') throw err; await run('python3',['-m','zipfile','-e',file,dir]); }
}
export async function installPlayer(workspace,{archive,checksum}={}) {
  if (!workspace || !path.isAbsolute(workspace)) throw Error('请传入玩家当前所选项目文件夹的绝对路径（--workspace）。');
  if (Boolean(archive) !== Boolean(checksum)) throw Error('使用本地玩家包时请同时指定 --archive 和 --checksum。');
  const base = path.resolve(workspace);
  if (!(await lstat(base)).isDirectory()) throw Error('请指定已选中的项目目录。');
  const nested = path.join(base,folder);
  const stageName = '.riverside-installing';
  const stage = path.join(base,stageName);
  await mkdir(stage);
  try {
    if (await installed(base)) return base;
    const entry = await lstat(nested).catch(error=>{ if (error.code !== 'ENOENT') throw error; });
    if (entry) {
      if (entry.isDirectory() && await installed(nested)) return nested;
      throw Error('项目中已有同名目录或文件，请先核对它的用途。');
    }
    const contents = (await readdir(base)).filter(name=>name !== stageName);
    const target = contents.length ? nested : base;
    let bytes, hash;
    if (archive) {
      [bytes,hash] = await Promise.all([readFile(archive),readFile(checksum,'utf8')]);
    } else {
      const release = await (await remote(releaseApi)).json();
      const zip = release.assets.find(asset=>asset.name.endsWith('-player.zip'));
      const digest = zip && release.assets.find(asset=>asset.name === zip.name+'.sha256');
      if (!digest) throw Error('正式版缺少玩家包或校验文件。');
      bytes = Buffer.from(await (await remote(zip.browser_download_url)).arrayBuffer());
      hash = await (await remote(digest.browser_download_url)).text();
    }
    const expected = hash.trim().split(/\s+/)[0].toLowerCase();
    if (createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('玩家包与校验文件不一致。');
    const zip = path.join(stage,'download.zip');
    await writeFile(zip,bytes);
    await extract(zip,stage);
    const game = path.join(stage,folder);
    if (!(await installed(game))) throw Error('下载的包中缺少启动器。');
    if (target === nested) {
      await rename(game,target);
    } else {
      const moved=[];
      try {
        for (const name of await readdir(game)) {
          if ((await readdir(base)).includes(name)) throw Error('安装期间目录发生变化：'+name);
          await rename(path.join(game,name),path.join(base,name)); moved.push(name);
        }
      } catch (error) {
        for (const name of moved.reverse()) await rename(path.join(base,name),path.join(game,name));
        throw error;
      }
    }
    return target;
  } finally { await rm(stage,{recursive:true,force:true}); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const {values} = parseArgs({options:{workspace:{type:'string'},archive:{type:'string'},checksum:{type:'string'}}});
    console.log(await installPlayer(values.workspace,values));
  } catch (error) { console.error(error.message); process.exitCode=1; }
}
