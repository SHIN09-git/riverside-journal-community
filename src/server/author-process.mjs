import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { terminateOwnedTree } from './owned-process.mjs';

const execute = promisify(execFile);

function windowsBinary(bin, env) {
  const names = path.extname(bin) ? [bin] : [bin+'.exe',bin+'.cmd'];
  const locations = path.isAbsolute(bin) ? [''] : (env.Path ?? env.PATH ?? '').split(path.delimiter);
  for (const name of names) for (const parent of locations) {
    if (!parent && !path.isAbsolute(name)) continue;
    const file = path.isAbsolute(name) ? name : path.join(parent.replace(/^"|"$/g,''),name);
    if (existsSync(file)) return file;
  }
  return names[0];
}

export async function localAuthorCommand(bin, env = {...process.env}, { desktopT3 = false } = {}) {
  if (/\.[cm]?js$/i.test(bin)) return { exe:process.execPath, prefix:[path.resolve(bin)], env };
  const file = process.platform === 'win32' ? windowsBinary(bin,env) : bin;
  if (!/\.(cmd|bat)$/i.test(file)) return { exe:file,prefix:[],env };
  if (desktopT3) {
    const wrapper = await readFile(file,'utf8');
    // T3's installer uses a batch shim. Invoke its Electron CLI with argv and stdin directly.
    const installed = /^"([^"\r\n]+\.exe)" "([^"\r\n]+[\\/]resources[\\/]server\.asar[\\/]apps[\\/]server[\\/]dist[\\/]bin\.mjs)" %\*\s*$/im.exec(wrapper);
    if (installed && path.isAbsolute(installed[1]) && path.isAbsolute(installed[2]) && existsSync(installed[1])) {
      const base = /^if not defined T3CODE_HOME set "T3CODE_HOME=([^"\r\n]+)"\s*$/im.exec(wrapper)?.[1];
      return { exe:installed[1],prefix:[installed[2]],env:{...env,
        ...(base && !env.T3CODE_HOME && {T3CODE_HOME:base}),ELECTRON_RUN_AS_NODE:'1',
        T3CODE_CLI_PATH:file,T3CODE_DESKTOP_CLI_LAUNCHER:'1'} };
    }
  }
  throw Error('请将作者的 BIN 设为实际可执行文件或 CLI 的 JavaScript 入口。');
}

export function readLocalCommand(cli, args, {cwd, signal, timeout = 8000} = {}) {
  return execute(cli.exe,[...cli.prefix,...args],{cwd,signal,timeout,env:cli.env,windowsHide:true,encoding:'utf8',maxBuffer:2*1024*1024});
}

export function safeAuthorError(message) {
  return String(message ?? '').replace(/\b(?:Bearer\s+|sk-(?:proj-)?|api[_-]?key[=:]\s*)[\w.\-/+]+/gi,'[凭证]')
    .replace(/\b(?:AIza[\w-]{30,}|ya29\.[\w.-]+|1\/\/[\w.-]+)/g,'[凭证]')
    .replace(/https?:\/\/[^\s"']+/gi,'[服务地址]').slice(0,300);
}

export function openAuthorProcess(cli, args, cwd) {
  const child = spawn(cli.exe,[...cli.prefix,...args],{cwd,env:cli.env,windowsHide:true,shell:false,
    detached:process.platform !== 'win32',stdio:['pipe','pipe','pipe']});
  const readers = new Set();
  const ended = Promise.withResolvers();
  let stderr = '', error, stopping = false;
  const stdout = createInterface({input:child.stdout,crlfDelay:Infinity});
  stdout.on('line',line => {
    for (const reader of readers) reader(line);
  });
  child.stderr.setEncoding('utf8').on('data',data => { stderr = (stderr + data).slice(-1800); });
  child.stdin.on('error',() => {});
  child.once('error',failure => { error = failure; });
  child.once('close',(code,signal) => ended.resolve({code,signal,error,detail:safeAuthorError(stderr.trim())}));
  return {
    child, ended:ended.promise,
    subscribe(reader) { readers.add(reader); return () => readers.delete(reader); },
    send(packet) { child.stdin.write(JSON.stringify(packet)+'\n'); },
    input(text, {end = true} = {}) {
      if (end) child.stdin.end(text);
      else if (text) child.stdin.write(text);
    },
    stop() {
      if (stopping) return;
      stopping = true;
      terminateOwnedTree(child);
    }
  };
}

export function openAuthorPeer(cli, args, cwd, protocol, handle) {
  const proc = openAuthorProcess(cli,args,cwd);
  const pending = new Map();
  let sequence = 0, closed;
  proc.subscribe(line => {
    let packet;
    try { packet = JSON.parse(line); } catch { return; }
    if (!packet || typeof packet !== 'object') return;
    const response = protocol === 'acp' ? packet.id !== undefined && !packet.method : packet.type === 'response';
    const waiting = response && pending.get(packet.id);
    if (waiting) {
      pending.delete(packet.id);
      if (packet.error || packet.success === false) {
        const {error} = packet;
        const message = error?.message ?? (typeof error === 'string' ? error : '作者拒绝了请求。');
        const data = protocol === 'acp' ? error?.data : undefined;
        const detail = [data,data?.message,data?.details,data?.error?.message,data?.error]
          .find(value => typeof value === 'string' && value.trim() && value !== message);
        const failure = Error(safeAuthorError(detail ? message+' '+detail : message));
        if (Number.isInteger(error?.code)) failure.code = error.code;
        waiting.reject(failure);
      } else waiting.resolve(protocol === 'acp' ? packet.result : packet.data);
    } else handle(packet,proc.send);
  });
  void proc.ended.then(result => {
    closed = result.error ?? Error('作者进程已退出。' + result.detail);
    for (const waiting of pending.values()) waiting.reject(closed);
    pending.clear();
  });
  return { ...proc,
    request(type,params = {},signal) {
      if (closed) return Promise.reject(closed);
      signal?.throwIfAborted();
      const id = String(++sequence);
      const waiting = Promise.withResolvers();
      const abort = () => waiting.reject(signal.reason);
      pending.set(id,waiting);
      signal?.addEventListener('abort',abort,{once:true});
      proc.send(protocol === 'acp' ? {jsonrpc:'2.0',id,method:type,params} : {id,type,...params});
      return waiting.promise.finally(() => {
        pending.delete(id);
        signal?.removeEventListener('abort',abort);
      });
    }
  };
}
