// One read-only document; no root static directory and no egress.
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
export async function serve(port=45114, file=new URL('../output/bell-player/bell.html',import.meta.url)) {
  const data=await readFile(file).catch(()=>{throw Error('找不到离线文件。请先运行 npm run build:bell。')});
  const http=createServer((req,res)=>{
    if (req.headers.host!==('127.0.0.1:'+http.address().port)||!['/','/bell.html'].includes(req.url)||!['GET','HEAD'].includes(req.method)) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-length':data.length,
      'x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin'});
    res.end(req.method==='GET'?data:undefined);
  });
  await new Promise((ok,bad)=>http.once('error',bad).listen(port,'127.0.0.1',ok));
  const url='http://127.0.0.1:'+http.address().port+'/';
  return {http,url,sha:createHash('sha256').update(data).digest('hex')};
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const {url,sha}=await serve();
  console.log('谁学会了你的钟声 · 离线试玩：'+url+'\nSHA-256 '+sha+'\n按 Ctrl+C 结束。');
}
