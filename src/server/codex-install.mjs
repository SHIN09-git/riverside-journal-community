import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {readLocalCommand} from './author-process.mjs';

let windowsHome;
export function codexHome(env=process.env) {
  const selected=env.RIVERSIDE_CODEX_PROFILE_DIR || env.CODEX_HOME;
  if (selected || process.platform!=='win32' || env!==process.env || env.RIVERSIDE_CODEX_BIN) return selected;
  // Desktop child processes can inherit an older environment. Read only the
  // user's chosen profile directory. Never enumerate profiles or open tokens.
  if (windowsHome===undefined) {
    windowsHome=null;
    try {
      const ps=path.join(env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
      const home=execFileSync(ps,['-NoProfile','-NonInteractive','-Command',
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetEnvironmentVariable('CODEX_HOME','User')"],
        {encoding:'utf8',windowsHide:true,timeout:2500,stdio:['ignore','pipe','ignore']}).trim();
      if (home && path.isAbsolute(home) && existsSync(home)) windowsHome=home;
    } catch { /* the CLI uses its own default */ }
  }
  return windowsHome ?? undefined;
}

async function installedVersion(file,env) {
  const {stdout}=await readLocalCommand({exe:file,prefix:[],env},['--version'],{timeout:3500});
  return stdout.trim();
}

// Respect an explicit path and third-party wrappers. Only compare the two
// official Windows installations when both are already on the user's PATH.
export async function preferCurrentCodex(first,env,readVersion=installedVersion,exists=existsSync) {
  if (env.RIVERSIDE_CODEX_BIN || !env.LOCALAPPDATA || !path.win32.isAbsolute(first)) return first;
  const local=path.win32.normalize(env.LOCALAPPDATA);
  const installed=file=>/^(?:Programs\\OpenAI\\Codex\\bin|OpenAI\\Codex\\bin\\[a-f0-9]{16})\\codex\.exe$/i.test(path.win32.relative(local,file));
  if (!installed(first)) return first;
  const files=[first],seen=new Set([first.toLowerCase()]);
  for (const dir of (env.Path ?? env.PATH ?? '').split(';')) {
    const file=path.win32.join(dir.replace(/^"|"$/g,''),'codex.exe');
    if(!path.win32.isAbsolute(file) || seen.has(file.toLowerCase()) || !installed(file) || !exists(file)) continue;
    files.push(file);
    seen.add(file.toLowerCase());
  }
  if (files.length===1) return first;
  const versions=await Promise.all(files.map(async file=>{
    const value=await readVersion(file,env).catch(()=>null);
    const match=/^codex(?:-cli)?\s+(\d+)\.(\d+)\.(\d+)$/i.exec(value);
    return match?.slice(1).map(Number);
  }));
  if (!versions[0]) return first;
  let best=0;
  for (let i=1;i<files.length;i++) {
    const current=versions[i];
    if (!current) continue;
    const key=current.findIndex((n,index)=>n!==versions[best][index]);
    if(key>=0 && current[key]>versions[best][key]) best=i;
  }
  return files[best];
}
