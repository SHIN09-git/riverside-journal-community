// npm run build, then: node --import tsx tests/waybook-browser.mjs
// Fresh local browser, disposable runtime, disabled author. The receipts
// below are test data, not a claim that a real map was generated.
import {chromium} from 'playwright-core';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {enterGame,readSavedWorld} from './game-input.mjs';
import {inspectInterface} from './inspect-interface.mjs';
import {walker} from './verify-water-day.mjs';
import {setTimeout as wait} from 'node:timers/promises';

const output=path.resolve(process.env.RIVERSIDE_TEST_ART || 'output/waybook');
await mkdir(output,{recursive:true});
const runtime=await mkdtemp(path.join(tmpdir(),'river-way-'));
const probe=createServer();
probe.listen(0,'127.0.0.1');await once(probe,'listening');
const port=probe.address().port;await new Promise(done=>probe.close(done));
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['src/server/start.mjs'],{env:{...process.env,
  RIVERSIDE_PORT:String(port),RIVERSIDE_AGENT:'mock',RIVERSIDE_RUNTIME_DIR:runtime,
  RIVERSIDE_AUTONOMY:'off'},windowsHide:true,stdio:'inherit'});
const report={build:null,screens:[],errors:[]};
let browser,page;
try {
  for(let i=0;i<600 && server.exitCode===null;i++){
    const status=await fetch(origin+'/api/health').then(r=>r.json()).catch(()=>null);
    if(status?.pid===server.pid && status.status==='ok'){report.build=status.buildId;break;}
    await wait(100);
  }
  assert(report.build,'未启动隔离测试服');
  browser=await chromium.launch({headless:true,executablePath:process.env.RIVERSIDE_TEST_CHROMIUM||undefined})
    .catch(()=>chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':'chrome'}));
  page=await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN',reducedMotion:'reduce'});
  page.setDefaultTimeout(45000);
  page.on('pageerror',e=>report.errors.push(e.message));
  const $=q=>page.locator(q), press=k=>page.keyboard.press(k);
  const at=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    await wait(190);
    const facts=await page.evaluate(inspectInterface);
    const scene=await page.evaluate(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect().toJSON();
      const valid=e=>!e.closest('#phaser') && e.clientWidth && e.getClientRects().length;
      const elements=[...document.querySelectorAll('dialog[open] button,#way-tools button,.player-hud,.chart,#objective,#journal > summary')];
      const bad=elements.filter(e=>valid(e)&&!e.matches('.atlas-pin')&&
        (e.getBoundingClientRect().x< -1 || e.getBoundingClientRect().right>innerWidth+1));
      return {width:innerWidth,height:innerHeight,player:box('.player-hud'),chart:box('.chart'),
        quest:box('#objective'),canvas:box('#phaser canvas'),off:bad.map(e=>e.id||e.className)};
    });
    report.screens.push({name,...scene,ink:facts.green,overflow:facts.bad});
    console.log(name,JSON.stringify(facts.bad),JSON.stringify(facts.green),JSON.stringify(scene.off));
    await page.screenshot({path:path.join(output,name+'.png')});
    assert.deepEqual(scene.off,[],name+' 界外');assert.deepEqual(facts.bad,[],name+' 文字溢出');
    assert.deepEqual(facts.green,[],name+' 色板');
    assert.ok(scene.player.right<scene.chart.left && scene.quest.right<scene.chart.left,name+' HUD 重叠');
    assert.deepEqual([scene.canvas.width,scene.canvas.height],[scene.width,scene.height]);
  };
  const panel=async view=>{await $('dialog[open][data-view="'+view+'"]').waitFor();};
  const close=async()=>{await press('Escape');await $('dialog').waitFor({state:'hidden'});};
  const same=async(before,label)=>{
    const now=await readSavedWorld(page);
    assert.deepEqual(now.player,before.player,label+' 不应移动角色或更改物品');
    assert.equal(now.branchId,before.branchId);
  };
  await page.goto(origin);
  await enterGame(page);
  await $('#way-bearing').waitFor();
  const initial=await readSavedWorld(page);
  await at('01-木桥村');
  await press('F2');
  await $('#game[data-way-light]').waitFor();
  assert.equal(await $('#quest').isVisible(),false);
  assert.equal(await $('.chart-paper').isVisible(),false);
  assert.equal(await $('#way-light').getAttribute('aria-pressed'),'true');
  await at('02-轻装');
  await $('#way-light').click();await $('#quest').waitFor();
  await $('#way-bag').click();await panel('bag');await close();
  await $('#way-journal').click();await panel('journal');
  const first=await $('.book-tabs button').first().getAttribute('data-act');
  await $('.book-tabs button').first().focus();await press('ArrowRight');
  assert.notEqual(await page.evaluate(()=>document.activeElement.dataset.act),first);
  assert.equal(await $('.book-tabs button[aria-pressed="true"]').getAttribute('data-act'),first);
  await close();await $('#quest-locate').click();await panel('map');
  await $('[data-atlas="route"]:visible').first().click();
  await at('03-显示路线');await close();
  await press('Escape');await panel('pause');await press('ArrowDown');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.act),'menu-generation');
  await $('[data-act=menu-settings]').click();await panel('settings');
  await page.getByRole('button',{name:'更改地图按键'}).click();await press('k');
  assert.equal(await $('#way-map-key').textContent(),'K');
  assert.match(await $('.chart').getAttribute('title'),/K$/);
  await $('#way-ink').check();await $('html[data-way-ink]').waitFor();
  await $('#quest-edge').uncheck();await press('Escape');await panel('pause');await close();
  assert.equal(await $('#way-bearing').isVisible(),false);
  await at('04-高对比');
  await page.reload();await enterGame(page);
  assert.equal(await $('html[data-way-ink]').count(),1);
  await press('Escape');await $('[data-act=menu-settings]').click();await $('#way-ink').uncheck();
  await $('#quest-edge').check();
  await press('Escape');await panel('pause');await close();
  await press('k');await panel('map');
  await $('[data-atlas=world]').click();
  const search=$('.atlas-index input');
  await search.fill('木桥');await search.press('ArrowLeft');await search.press('k');
  assert.equal(await search.inputValue(),'木k桥');await close();
  await same(initial,'F2、面板、方向键与显示偏好');
  await page.setViewportSize({width:390,height:844});await at('05-窄屏');
  await $('#way-journal').click();await panel('journal');await at('06-窄屏行记');await close();
  await $('#way-bag').click();await panel('bag');await at('07-窄屏背包');await close();
  await $('.chart').click();await panel('map');await at('08-窄屏地图');await close();
  await page.setViewportSize({width:1440,height:900});
  const saved=()=>readSavedWorld(page);
  const until=async(f,label)=>{for(let i=0;i<250;i++){const s=await saved();if(s&&f(s))return s;await wait(60);}throw Error(label);};
  await walker(page,saved,until).object('seed/white/mara');
  const where=await saved();
  await press('ArrowDown');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.shortcut),'1');
  await press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.shortcut),'2');
  await at('09-回答焦点');
  await page.setViewportSize({width:390,height:844});await at('10-窄屏回答');
  await page.setViewportSize({width:1440,height:900});
  await press('Enter');await $('dialog').waitFor({state:'hidden'});await same(where,'选中离开');
  const id=crypto.randomUUID();
  let status={id,source:'mock',stage:'running',productionStatus:'authoring',intent:'去找一场河岸演出',verifiedCompletionPercent:10};
  await page.route('**/api/journey/director?*',route=>route.fulfill({json:{enabled:true,mode:'mock',total:1,
    activeGeneration:status.stage==='running'?status:null,latest:status,recent:[status]}}));
  await press('Escape');await $('[data-act=menu-generation]').click();await panel('generation');
  await $('.way-steps [aria-current=step]').waitFor();
  assert.equal(await $('.way-steps [aria-current=step]').innerText(),'写稿');
  assert.equal(await $('#generation-meter').getAttribute('value'),'10');
  await at('11-模拟写稿');
  status={id,source:'mock',stage:'failed',productionStatus:'failed',intent:'去找一场河岸演出'};
  await $('[data-act=generation-retry]').waitFor();
  assert.equal(await $('.way-steps').count(),0);
  assert.equal(await $('#generation-meter').getAttribute('value'),null);
  await at('12-模拟失败');
  status={...status,canResume:true,checkpoint:{draftHash:'a'.repeat(64)}};
  await $('[data-act=generation-resume]').waitFor();
  assert.equal(await $('[data-act=generation-retry]').isVisible(),false);
  await at('13-模拟续稿');
  assert.deepEqual(report.errors,[]);
  report.pass=true;
} finally {
  if(page && !report.pass) await page.screenshot({path:path.join(output,'last.png')}).catch(()=>{});
  await writeFile(path.join(output,'waybook.json'),JSON.stringify(report,null,2));
  await browser?.close();
  if(server.exitCode===null){const ended=once(server,'exit');server.kill();await ended;}
  await rm(runtime,{recursive:true,force:true});
}

