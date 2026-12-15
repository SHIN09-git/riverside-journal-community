import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,readdir,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {enterGame,clickTile} from './game-input.mjs';
const [directory,mode,evidence,...extra]=process.argv.slice(2);
if (!directory || extra.length || mode && (mode!=='--full' || !evidence))
  throw Error('用法：node tests/player-release.mjs <玩家包安装目录> [--full <证据目录>]');
const root=path.resolve(directory);
if(mode==='--full') {
  (await import('tsx/esm/api')).register();
  const {verifyInstalledJourney}=await import('./verify-installed-journey.mjs');
  await verifyInstalledJourney(root,path.resolve(evidence));
} else await smoke(root);

async function smoke(root) {
const frozen=JSON.parse(await readFile(new URL('../build/build.json',import.meta.url),'utf8'));
const {authorRuntimeRevision}=await import('../scripts/build.mjs');
await mkdir('output',{recursive:true});
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port;await new Promise(r=>socket.close(r));
const runtime=await mkdtemp(path.join(tmpdir(),'riverside-player-share-'));
const host=spawn(process.execPath,['src/server/start.mjs'],{cwd:root,windowsHide:true,env:{...process.env,
  RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_PORT:String(port),RIVERSIDE_MOCK_MS:'500'}});
const stopped=once(host,'exit');
host.stdout.resume();
host.stderr.on('data',s=>process.stderr.write(s));
const base='http://127.0.0.1:'+port;
let browser;
async function until(f,why,ms=30000){const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await wait(175)}throw Error(why)}
try{
 const health=await until(()=>fetch(base+'/api/health').then(r=>r.ok && r.json()).catch(()=>false),'无法加载游戏');
 assert.equal(health.buildId,frozen.buildId);assert.equal(health.authorRuntimeRevision,await authorRuntimeRevision());
 try{browser=await chromium.launch({headless:true})}catch{browser=await chromium.launch({channel:'msedge',headless:true})}
 const page=await browser.newPage({viewport:{width:1280,height:720},permissions:['clipboard-write']});const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 page.on('response',r=>{if(r.url().startsWith(base) && r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.goto(pathToFileURL(path.join(root,'开始游玩.html')).href);
 const gameName='无名旅人拒绝终章';
 assert.equal(await page.locator('h1').innerText(),gameName);
 await page.locator('.opening-art canvas').waitFor();
 const {version,scripts}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
 assert.equal(scripts.sample,'node scripts/play-sample.mjs');
 assert.deepEqual(await readFile(path.join(root,'scripts/play-sample.mjs')),await readFile(new URL('../scripts/play-sample.mjs',import.meta.url)));
 assert.equal(await page.locator('#version').innerText(),'v'+version);
 await page.screenshot({path:'output/public-invitation.png'});
 const prompt=await page.locator('#prompt').inputValue();
 assert.ok(prompt.includes('《'+gameName+'》') && prompt.includes('PLAY.md') && prompt.includes(path.basename(root)));
 assert.ok(prompt.includes('当前选中的项目文件夹') && prompt.includes('当前模型和思考档位'));
 assert.ok(prompt.includes('--from-player') && prompt.includes('本地玩家包 v'+version));
 assert.deepEqual(await readFile(path.join(root,'PLAY.md')),await readFile(new URL('../PLAY.md',import.meta.url)));
 await page.locator('#copy').click();await until(()=>page.locator('#status').innerText(),'没有复制反馈',6500);
 await page.goto(base,{waitUntil:'domcontentloaded'});
 assert.equal(await page.title(),gameName);
 const title=page.locator('#opening h1');
 assert.equal(await title.innerText(),gameName);
 await title.waitFor({state:'visible'});
 await page.screenshot({path:'output/public-opening.png'});
 await enterGame(page);
 await page.keyboard.press('j');
 await page.getByRole('dialog',{name:'河岸行记',exact:true}).waitFor();
 await page.screenshot({path:'output/public-journal.png'});
 await page.keyboard.press('Escape');
 await page.getByRole('dialog').waitFor({state:'hidden'});
 await page.screenshot({path:'output/public-village.png'});
 await clickTile(page,14,10);await page.locator('[data-act="opening:interest:music"]').click();await page.locator('[data-act="opening:detail:0"]').click();
 await page.locator('[data-act="opening:confirm"]').click();await page.getByRole('button',{name:'收好路引',exact:true}).click();
 const job=await until(async()=>{
   const ids=await readdir(path.join(runtime,'journeys'),{withFileTypes:true});
   for(const d of ids.filter(i=>i.isDirectory())) {
    const j=await readFile(path.join(runtime,'journeys',d.name,'state.json'),'utf8').then(JSON.parse).catch(()=>null);
    if(j?.stage==='failed')throw Error(JSON.stringify(j.attempts.map(a=>a.error)));
    if(j?.stage==='published')return j;
   }
 },'模拟作者未发布首站');
 const info=await fetch(base+'/api/music/village',{method:'HEAD'});assert.equal(info.status,204);
 assert.equal(errors.length,0);
 const result={buildId:health.buildId,authorRuntimeRevision:health.authorRuntimeRevision,entryCopy:true,
   route:job.request.journey.goal,stage:job.stage,hash:job.hash,privateMusic:info.status,errors,externalModelCalls:0};
 await writeFile('output/public-player-smoke.json',JSON.stringify(result,null,2));console.log(result);
}finally{
 await browser?.close();
 host.kill();await stopped;
 await rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
}
