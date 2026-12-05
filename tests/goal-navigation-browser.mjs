import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { enterGame, revealReply, clickTile } from './game-input.mjs';
import { walker } from './verify-water-day.mjs';
import { readPlayWorld } from './play-world.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.env.RIVERSIDE_TEST_ART || path.join(root,'docs/v0.3.2/实机'));
const temp=await mkdtemp(path.join(tmpdir(),'riverside-goal-'));
await mkdir(out,{recursive:true});
const listener=createServer();
listener.listen(0,'127.0.0.1');
await once(listener,'listening');
const port=listener.address().port;
listener.close();
await once(listener,'close');
const origin='http://127.0.0.1:'+port;
const build=JSON.parse(await readFile(path.join(root,'build/build.json'),'utf8')).buildId;
const host=spawn(process.execPath,['src/server/start.mjs'],{cwd:root,windowsHide:true,stdio:'inherit',env:{
  ...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_RUNTIME_DIR:path.join(temp,'runtime'),
  RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'off',
}});
let browser,context,page,video;
const cases=[],errors=[];let passed=false;
try {
  for(let attempt=0;;attempt++) {
    if(await fetch(origin).then(r=>r.ok,()=>false)) break;
    if(attempt===99 || host.exitCode!==null) throw Error('未能打开游戏页面');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  browser=await chromium.launch().catch(()=>chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'}));
  context=await browser.newContext({viewport:{width:1280,height:900},
    recordVideo:{dir:temp,size:{width:960,height:676}}});
  page=await context.newPage();video=page.video();
  page.on('pageerror',error=>errors.push(error.message));
  const saved=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('riverside-journal');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('worlds'),req=tx.objectStore('worlds').get('current');
      tx.oncomplete=()=>db.close();req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
    };
  }));
  async function whenState(match,label) {
    for(let attempt=0;attempt<220;attempt++){
      const state=await saved();
      if(state && match(state))return state;
      await page.waitForTimeout(65);
    }
    throw Error(label+'：存档没有进入目标状态');
  }
  await page.goto(origin);await enterGame(page);
  assert.equal(await page.locator('#opening-places').textContent(),'木桥村 · 断旗关');
  const {object,dismiss,walk}=walker(page,saved,whenState,readPlayWorld(origin).world);
  const action=id=>page.locator('[data-act="'+id+'"]');
  const atlas=id=>page.locator('[data-atlas="'+id+'"]');
  page.setDefaultTimeout(7000);
  const shot=name=>page.screenshot({path:path.join(out,name+'.png')});
  const bread='seed/white/bread',chapter='seed/white/chapter';
  const reply=async id=>(await revealReply(page,action(id))).click();
  const choose=async(person,id)=>{await object('seed/white/'+person);await reply('white:'+id);await dismiss();};
  const mark=async name=>{const s=await saved();cases.push({name,region:s.player.region,at:[s.player.x,s.player.y],event:s.eventSeq,hud:await page.locator('#quest').innerText()});};
  const log=async(group,id)=>{await page.keyboard.press('j');await action('book-group:'+group).click();await action('book-entry:'+id).click();};
  const travel=async(name,id)=>{await page.getByRole('button',{name:'走向'+name+'入口',exact:true}).click();await whenState(s=>s.player.region===id,name);};
  await page.keyboard.press('m');await page.locator('.atlas-local').waitFor();assert.equal(await atlas('local').getAttribute('aria-pressed'),'true');
  for(const text of ['商队马车','木桥','旅店','出口','你在这里'])assert.ok((await page.locator('.atlas-local').innerText()).includes(text),text);
  await shot('01-木桥村与任务卡');await atlas('world').click();await page.getByLabel('搜索已知地区').fill('白棘村');
  assert.equal(await page.locator('.atlas-results button').innerText(),'木桥村');
  await atlas('local').click();await dismiss();
  // Exercise high text size through the settings a player uses.
  await page.setViewportSize({width:960,height:640});await page.keyboard.press('Escape');await action('menu-settings').click();
  await page.locator('#ui-scale').selectOption('200');await page.keyboard.press('Escape');await dismiss();
  await page.keyboard.press('m');await atlas('detail').click();await action('atlas-near').scrollIntoViewIfNeeded();
  assert.ok(await action('atlas-near').isVisible());const box=await action('atlas-near').boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=961 && box.y>=0 && box.y+box.height<=641);
  await shot('02-960窗口双倍字号');await dismiss();
  await page.keyboard.press('Escape');await action('menu-settings').click();await page.locator('#ui-scale').selectOption('125');await page.keyboard.press('Escape');await dismiss();
  await page.setViewportSize({width:1280,height:900});
  await log('active',chapter);await action('book-track:').click();await whenState(s=>s.pinnedGoal===null,'停止追踪');
  await action('book-map:'+chapter).click();await page.locator('.atlas-local').waitFor();
  assert.equal((await saved()).pinnedGoal,chapter);await page.keyboard.press('Escape');await page.locator('.journal-book').waitFor();await dismiss();
  await object('seed/white/bread-sack',{x:16,y:12});await reply('white:bread-find');await dismiss();await mark('查看布袋上的纸条');
  await log('leads',bread);await action('book-map:'+bread).click();await page.locator('.atlas-local').waitFor();
  assert.equal((await saved()).pinnedGoal,bread);
  assert.match(await page.locator('.local-detail h3').innerText(),/玛菈/);
  assert.match(await page.locator('.atlas-pin.local-goal').getAttribute('aria-label'),/玛菈/);
  assert.match(await page.locator('#mini-target').getAttribute('title'),/玛菈/);
  const before=(await saved()).player;
  await atlas('route').click();await page.locator('.local-path polyline').waitFor({state:'attached'});assert.deepEqual((await saved()).player,before);
  await shot('03-日志定位到玛菈');await action('atlas-near').click();
  await whenState(s=>Math.abs(s.player.x-7)+Math.abs(s.player.y-11)<=1,'走到玛菈附近');
  assert.ok(!await page.locator('dialog').isVisible());assert.equal((await saved()).whitebriar.breadSack.decision,undefined);
  const nameplate=page.locator('#quest-labels .quest-name').filter({hasText:'旅店掌柜玛菈'});
  await nameplate.waitFor();
  assert.equal(await nameplate.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)?.tagName;
  }),'CANVAS','头顶的中文直接由浏览器绘制，鼠标仍能点到游戏画面');
  await choose('mara','bread-village');await mark('约定先把面包分给村里');
  await nameplate.waitFor({state:'detached'});
  await log('waiting',bread);assert.equal(await action('book-map:'+bread).count(),0);await dismiss();
  await walk(p=>p.x===18 && p.y===12);await whenState(s=>s.whitebriar.alarm,'商车惊马');await choose('mara','sword');
  for(let i=0;i<2;i++){
    const end=Date.now()+25000;
    while((await saved()).whitebriar.soldiers[i].hp){assert.ok(Date.now()<end,'击退村口残甲');const foe=(await saved()).whitebriar.soldiers[i];
      await clickTile(page,foe.x,foe.y);await page.waitForTimeout(320);}
  }
  await choose('rowan','give');
  await log('active',chapter);await action('book-map:'+chapter).click();await page.locator('.atlas-world').waitFor();
  assert.match(await page.locator('.atlas-detail').innerText(),/木桥村.*→.*断旗关/);assert.ok(await page.locator('.goal-edge').count()>0);
  await shot('04-前往断旗关');await action('atlas-near').click();
  await whenState(s=>s.player.region==='whitebriar' && s.player.x>=27,'走到村东出口附近');await page.waitForTimeout(500);
  assert.equal((await saved()).player.region,'whitebriar');
  await travel('断旗关','banner-pass');await choose('inscription','read');await choose('seal','seal');
  await walk(p=>p.x===18 && p.y===12);
  const deadline=Date.now()+125000;
  while(!(await saved()).whitebriar.victory){
    assert.ok(Date.now()<deadline,'打倒守门人');const s=await saved(),b=s.whitebriar.boss,p=s.player;
    if(b.pose==='stunned' && !b.struck){
      if(Math.abs(p.x-19)+Math.abs(p.y-11)===1)await page.keyboard.press('Space');else await clickTile(page,19,11);
    }else if(p.x!==18 || p.y!==12)await clickTile(page,18,12);
    await page.waitForTimeout(120);
  }
  await mark('击败守门人');await log('active',bread);await action('book-map:'+bread).click();await page.locator('.atlas-world').waitFor();
  assert.match(await page.locator('.atlas-detail').innerText(),/断旗关.*→.*木桥村/);await page.keyboard.press('Escape');await page.locator('.journal-book').waitFor();await dismiss();
  await travel('木桥村','whitebriar');await page.keyboard.press('m');await page.locator('.atlas-local').waitFor();
  assert.equal(await page.locator('.atlas-pin.local-goal b').innerText(),'？');
  await shot('05-可领取的面包');await dismiss();await object('seed/white/mara');
  const old=(await saved()).player.bag.grain;await reply('white:bread-receipt');await dismiss();
  const receipt=(await whenState(s=>s.whitebriar.breadSack.receiptEvent,'领取面包')).whitebriar.breadSack.receiptEvent;
  assert.equal((await saved()).player.bag.grain,old+1);await mark('领到玛菈留的面包');
  await page.reload();await enterGame(page);await object('seed/white/mara');assert.equal(await action('white:bread-receipt').count(),0);await dismiss();
  await log('done',bread);assert.equal(await action('book-map:'+bread).count(),0);assert.match(await page.locator('.book-detail').innerText(),/面包/);await shot('06-面包领取记录');
  assert.equal((await saved()).whitebriar.breadSack.receiptEvent,receipt);assert.deepEqual(errors,[]);
  await writeFile(path.join(out,'村内委托.json'),JSON.stringify({build,mode:'本地 mock，关闭主动生成；从新游戏实际行走、战斗、对话，未修改存档。',cases,receipt,errors},null,2));
  passed=true;console.log('木桥村面包从发现到领取、跨区导航和高缩放检查完成。');
} catch(error) {
  if(page) await page.screenshot({path:path.join(temp,'goal-failure.png')}).catch(()=>{});
  console.error('目标验收失败临时目录',temp);
  throw error;
} finally {
  await context?.close();
  if(passed) await video?.saveAs(path.join(out,'村内委托.webm'));
  await browser?.close();
  if(host.exitCode===null) {
    host.kill();
    await once(host,'exit');
  }
  if(passed) await rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}
