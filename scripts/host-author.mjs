import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';
import { instanceId, runtimeDir } from '../src/server/local.mjs';
import { hostKeyFile } from '../src/server/host-author.mjs';

try {
  const {values,positionals:[action,...extra]} = parseArgs({allowPositionals:true,options:{
    host:{type:'string'},worker:{type:'string'},model:{type:'string'},effort:{type:'string'},
    id:{type:'string'},file:{type:'string'},wait:{type:'string',default:'50'}}});
  if (extra.length || !values.worker || !['next','reply'].includes(action) ||
      (action === 'next' ? !values.host : !(values.id && values.file)))
    throw Error('用法见 PLAY.md 中的「由当前聊天写稿」。');
  const seconds = Number(values.wait);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 3600) throw Error('等待秒数应在 0 到 3600 之间。');
  const port = Number(await readFile(path.join(runtimeDir,'play-port'),'utf8'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('原安装未记录有效端口。');
  const url = 'http://127.0.0.1:'+port;
  const health = await fetch(url+'/api/health',{redirect:'error',signal:AbortSignal.timeout(5000)}).then(r=>r.json());
  if (health.app !== 'riverside-journal' || health.instanceId !== instanceId) throw Error('此端口不是这份安装的游戏。');
  const token = await readFile(path.join(runtimeDir,hostKeyFile),'utf8');
  const {worker,host,model,effort} = values;
  const body = JSON.stringify(action === 'next' ? {action,worker,host,model,effort,protocol:2} :
    {action,worker,id:values.id,text:(await readFile(values.file,'utf8')).replace(/^\uFEFF/,'')});
  const until = Date.now()+seconds*1000;
  for (;;) {
    const r = await fetch(url+'/api/play/host-author',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{'Content-Type':'application/json','X-Riverside-Host':token},body});
    if (!r.ok) throw Error((await r.text()) || '这份游戏已重启，请重新领取工作。');
    if (r.status !== 204) { console.log(await r.text()); break; }
    if (Date.now() >= until) { console.log('{"idle":true}'); break; }
    await wait(Math.min(1000,until-Date.now()));
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
