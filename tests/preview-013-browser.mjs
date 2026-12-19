// Black-box interaction: fresh profile, loopback mock only, no game internals
// injected. Read the same scoped IndexedDB slot a fresh page would reopen.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {signalTour} from './signal-tour.mjs';
import { chromium } from 'playwright-core';
import { clickTile, enterGame, readSavedWorld, revealReply } from './game-input.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const client = JSON.parse(await readFile(path.join(root,'build','build.json'),'utf8'));

async function until(probe,label,timeout=45000) {
  const end=Date.now()+timeout;
  while(Date.now()<end){
    const value=await probe();
    if(value)return value;
    await delay(120);
  }
  throw Error('等待超时：'+label);
}

async function healthy(origin,server) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const health=await until(async()=>{
    assert.equal(server.exitCode,null,'样例进程提前退出');
    assert.equal(server.signalCode,null,'样例进程异常停止');
    const h=await fetch(origin+'/api/health').then(r=>r.json()).catch(()=>null);
    return h?.status==='ok'&&h;
  },'本地样例启动');
  assert.equal(health.pid,server.pid);
  assert.equal(health.agent,'mock');
  assert.equal(health.buildId,client.buildId);
  const descriptor=await fetch(origin+'/build.json').then(r=>r.json());
  assert.equal(descriptor.installation,health.installation);
  assert.equal(descriptor.buildId,health.buildId);
  return health;
}

async function exercise(origin,health,route) {
  const executablePath=process.env.RIVERSIDE_CHROMIUM??(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
  const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:
    process.platform==='win32' && !process.env.CI?{channel:'msedge'}:{})});
  try {
    const context=await browser.newContext({locale:'zh-CN',viewport:{width:1440,height:920}});
    const errors=[],external=[];
    context.on('weberror',event=>errors.push(event.error().message));
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin||['blob:','data:'].includes(url.protocol))return route.continue();
      external.push(url.origin);
      return route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(25000);
    const button=command=>page.locator('[data-act="'+command+'"]');
    const press=async control=>(await revealReply(page,typeof control==='string'?button(control):control)).click();
    const saved=async(predicate,label)=>until(async()=>{
      const state=await readSavedWorld(page);
      return state&&predicate(state)&&state;
    },label);
    const closed=()=>page.locator('#dialog').waitFor({state:'hidden'});
    const visit=async(x,y)=>{
      await closed();
      await clickTile(page,x,y);
      await page.locator('#dialog').waitFor({state:'visible'});
    };
    try {
      await page.goto(origin);
      await enterGame(page);
      assert.equal(await page.locator('html').getAttribute('data-installation'),health.installation);
      const initial=await saved(s=>!!s.player,'初始存档');
      await visit(14,10);
      for(const action of ['interest:investigation','detail:3','confirm'])await press('opening:'+action);
      await press('caravan:join');
      // Joining the caravan closes the dialog after saving. A second click can race the close.
      await closed();
      const ready=await saved(s=>s.caravan==='join'&&s.activePackages.length,'商队首站');
      assert.ok(!ready.whitebriar.alarm&&!ready.whitebriar.victory);
      console.log('商队已接入首站，未替玩家打仗。');
      await visit(14,10);
      await press(page.locator('[data-act^="passage:"]'));
      const city=await saved(s=>s.player.region!==initial.player.region,'到达记忆城');
      await delay(700);
      await visit(13,9);
      await press(page.locator('[data-act^="event:"][data-act*=":inspect:"]'));
      // The notice leaves a reading open. Wait for its invitation, then dismiss it once.
      await page.locator('#dialog .invitation').first().waitFor({state:'visible'});
      await page.locator('#dialog-body[inert]').waitFor({state:'hidden'});
      if(route){
        await press(page.locator('#dialog [data-act^="offer-now:"]').first());
        await saved(s=>s.upcomingPlan||s.activePackages.length>=2,'预订行李房');
      }
      if(await page.locator('#dialog').isVisible())await page.locator('#x-close').click();
      const hash=city.activePackages.find(p=>p.regionId===city.player.region).contentHash;
      const choose=async(x,y,name)=>{
        await visit(x,y);
        await press(page.locator('[data-act^="field:"][data-act$=":'+name+'"]'));
      };
      await choose(route==='rail'?19:7,7,route==='rail'?'right':'left');
      await saved(s=>s.fields?.[hash]?.count===1,'现场试接');
      await choose(13,9,'lock');
      await press('field-back');
      const unconfirmed=await readSavedWorld(page);
      assert.equal(unconfirmed.fields[hash].result,undefined);
      await press(page.locator('[data-act^="field:"][data-act$=":lock"]'));
      await press(page.locator('[data-act^="settle:field:"]'));
      const committed=await saved(s=>s.fields?.[hash]?.result===(route??'care'),'二次确认后落闸');
      await page.reload();
      await enterGame(page);
      const restored=await saved(s=>!!s.fields?.[hash]?.eventId,'刷新后保留现场结果');
      assert.equal(restored.worldId,initial.worldId);
      assert.equal(restored.branchId,committed.branchId);
      assert.deepEqual(restored.fields[hash],committed.fields[hash]);
      if(route)await signalTour({route,page,origin,press,button,closed,visit,choose,saved,city});
      assert.deepEqual(errors,[]);
      assert.deepEqual(external,[]);
      console.log('成功：记忆城 → 告示 → 现场试接 → 返回不落闸 → 确认 → 刷新读回同一条记录。');
      console.log('构建 '+health.buildId+'；无页面错误或外站请求。');
    } catch(error) {
      console.error('测试页末尾：',(await page.locator('body').innerText()).slice(-520),errors,external);
      throw error;
    }
  } finally { await browser.close(); }
}

// Exercise the unmodified launchers in an isolated installation. At the startup
// boundary we check the default arguments and change only the port, so a real
// player's 45103 service and runtime are never used. The real server then parses
// argv, serves the normal client and generates sample content.
async function checkLauncher(work, source) {
  const listener=createServer();
  listener.listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port=listener.address().port, origin='http://127.0.0.1:'+port;
  await new Promise(done=>listener.close(done));
  const runtime=source?'runtime-source-013':'runtime-sample-013';
  const entry=source?['scripts/preview-013.mjs','sample']:['scripts/play-sample.mjs'];
  const startup=[
    'import assert from "node:assert/strict";',
    'assert.deepEqual(process.argv.slice(2),[]);',
    'assert.equal(process.env.RIVERSIDE_AGENT,"mock");',
    'assert.equal(process.env.RIVERSIDE_PORT,"45103");',
    'assert.equal(process.env.RIVERSIDE_RUNTIME_DIR,'+JSON.stringify(path.join(work,runtime))+');',
    'assert.equal(process.env.RIVERSIDE_REBUILT_PREVIEW,undefined);',
    'process.env.RIVERSIDE_PORT="'+port+'";',
    'await import('+JSON.stringify(new URL('../src/server/start.mjs',import.meta.url).href)+');'
  ].join('\n');
  await writeFile(path.join(work,'src/server/start.mjs'),startup);
  const env={...process.env};
  for(const key of Object.keys(env))if(/^RIVERSIDE_/i.test(key)||/_API_KEY$/i.test(key))delete env[key];
  env.RIVERSIDE_REBUILT_PREVIEW='1'; // A stale preview shell must not redirect either launcher.
  const server=spawn(process.execPath,entry,{cwd:work,env,stdio:'inherit',windowsHide:true});
  try {
    const health=await healthy(origin,server);
    if(source){
      if(process.argv.includes('--long-walk'))await exercise(origin,health,'care');
      else if(process.argv.includes('--signals')){
        for(const route of ['care','rail'])await exercise(origin,health,route);
      }else await exercise(origin,health);
    }
    return health.installation;
  } finally {
    if(server.exitCode===null&&server.signalCode===null){
      const stopped=once(server,'exit');
      server.kill('SIGTERM');
      await stopped;
    }
  }
}

async function freshRun(){
  const work=await mkdtemp(path.join(tmpdir(),'riverside-013-browser-'));
  try {
    await mkdir(path.join(work,'scripts'));
    await mkdir(path.join(work,'src/server'),{recursive:true});
    for(const name of ['scripts/preview-013.mjs','scripts/play-sample.mjs','scripts/build.mjs'])
      await copyFile(path.join(root,name),path.join(work,name));
    const player=await checkLauncher(work,false);
    const source=await checkLauncher(work,true);
    assert.notEqual(player,source,'样例入口不应共用安装标识');
    console.log('玩家包和源码样例启动参数及安装目录隔离通过。');
  } finally { await rm(work,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
}

await freshRun();
