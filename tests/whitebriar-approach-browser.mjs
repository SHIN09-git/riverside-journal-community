import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {dirs,same} from '../content/seed/regions.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {WorldStore,newAdventure} from '../src/world/store.ts';
import {enterGame,readSavedWorld,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {respondToWarden} from './warden-input.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2] ?? 'output/playwright/opening-approach');
const {buildId}=JSON.parse(await readFile(path.join(root,'build/build.json'),'utf8'));
const temp=await mkdtemp(path.join(tmpdir(),'riverside-approach-'));
const portProbe=createServer().listen(0,'127.0.0.1');
await once(portProbe,'listening');
const port=portProbe.address().port;
const closed=once(portProbe,'close');portProbe.close();await closed;
const origin='http://127.0.0.1:'+port;
const host=spawn(process.execPath,['src/server/start.mjs'],{cwd:root,windowsHide:true,stdio:'inherit',env:{
  ...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_RUNTIME_DIR:temp,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'off'
}});
const wishes='去找个有乐队的地方，坐下来听一场演出。';
const opening=s=>s.whitebriar;
const plan=s=>opening(s).passApproach?.plan;
const boss=s=>opening(s).boss;
const keys={up:'ArrowUp',right:'ArrowRight',down:'ArrowDown',left:'ArrowLeft'};
const reader=readPlayWorld(origin);

async function waitFor(check,label,timeout=10000) {
  const end=Date.now()+timeout;
  while(Date.now()<end) {
    const result=await check();
    if(result) return result;
    await delay(45);
  }
  throw Error(label+'：超时');
}

async function start(browser) {
  const context=await browser.newContext({viewport:{width:1280,height:880}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const state=newAdventure(buildId),w=opening(state);
  w.alarm=true;w.sword=true;w.soldiers.forEach(s=>s.hp=0);
  Object.assign(state.player,{x:14,y:11,hp:4});
  const store=new WorldStore(state);
  assert.ok(store.chooseFirstStop(wishes).ok);
  assert.ok(store.finishOpeningConversation(white.ivy).ok);
  const fixture=origin+'/__approach-checkpoint';
  await page.route(fixture,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>清敌后检查点</title>'}));
  await page.goto(fixture);
  await page.evaluate(state=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('riverside-journal',2);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('worlds');
      request.result.createObjectStore('author_outbox',{keyPath:['worldId','branchId','eventId']})
        .createIndex('by_sequence',['worldId','branchId','eventSeq']);
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('worlds','readwrite');
      tx.objectStore('worlds').put(state,'current');
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>reject(tx.error);
    };
  }),store.state);
  await page.unroute(fixture);
  await page.goto(origin);await enterGame(page);await page.bringToFront();
  const saved=()=>readSavedWorld(page);
  const when=(check,label)=>waitFor(async()=>{const s=await saved();return s && check(s) && s;},label);
  const {walk,object,dismiss}=walker(page,saved,when,reader.world,true);
  const reply=async action=>(await revealReply(page,page.locator('[data-act="'+action+'"]'))).click();
  const shot=async name=>page.screenshot({path:path.join(output,name+'.png')});
  const act=async (id,action)=>{await object(id);await reply('white:'+action);await dismiss();};
  async function cross(region) {
    await dismiss();
    const s=await saved(), world=await reader.world(s);
    const exit=world.catalog.get(s.player.region).exits.find(exit=>exit.to===region);
    const d=dirs[exit.direction];
    await walk(p=>same(p,{x:exit.x-d.x,y:exit.y-d.y}));
    await waitFor(async()=>{
      if((await saved()).player.region===region) return true;
      await delay(160);
      await page.keyboard.press(keys[exit.direction]);
    },'走到'+region);
  }
  async function finishFight() {
    return waitFor(async()=>{
      const s=await saved();
      if(opening(s).victory) return s;
      await respondToWarden(page,s,reader);
    },'用键盘击败守门人',50000);
  }
  return {page,saved,when,walk,object,reply,act,dismiss,shot,cross,finishFight,async close(){
    await context.close();assert.deepEqual(errors,[]);
  }};
}

let browser;
try {
  await mkdir(output,{recursive:true});
  assert.equal((await waitFor(async()=>{
    const result=await fetch(origin+'/api/health').catch(()=>undefined);
    return result?.ok && await result.json();
  },'打开本机游戏')).buildId,buildId);
  browser=await chromium.launch().catch(()=>chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'}));
  const direct=await start(browser);
  let screen;
  try {
    await direct.act(white.mara,'bread-ask');await direct.act(white.mara,'bread-village');
    await direct.object(white.breadRest);await direct.shot('01-玛菈门边的热面包');
    await direct.reply('white:bread-rest');await direct.dismiss();
    const fed=await direct.when(s=>opening(s).breadSack.restEvent,'坐下吃面包');
    assert.equal(fed.player.hp,6);
    await direct.cross(white.pass);
    await direct.act(white.passCrank,'pass-prepare-screen');
    await direct.when(s=>plan(s)?.kind==='screen','立起挡板');await direct.shot('02-绞盘立起挡板');
    await direct.walk(tile=>same(tile,{x:14,y:11}));
    const warning=await direct.when(s=>boss(s).pose==='windup','重锤瞄准挡板');
    assert.deepEqual(boss(warning).targets,[{x:18,y:11},{x:17,y:11}]);
    await direct.shot('03-锤印止于挡板');
    const openingScreen=await direct.when(s=>plan(s)?.usedEvent,'挡板吸收重锤');
    assert.equal(openingScreen.player.hp,6);assert.equal(boss(openingScreen).pose,'stunned');
    await direct.shot('04-挡板倒下可反击');
    const victory=await direct.finishFight();
    await direct.cross(white.village);await direct.object(white.ivy);
    assert.match(await direct.page.locator('#talk-lines').textContent(),/听一场演出/);
    assert.match(await direct.page.locator('[data-act="white:ivy-return"]').textContent(),/挡板/);
    await direct.shot('05-伊芙问起出村打算与交手经过');
    await direct.reply('white:ivy-return');await direct.dismiss();
    const returned=await direct.when(s=>opening(s).ivyReturnEvent,'伊芙立指路牌');
    assert.ok((await reader.world(returned)).catalog.locate(white.ivyWaymark));
    await direct.shot('06-伊芙挪到新的指路牌旁');
    screen={danger:boss(warning).targets,hpAfterHammer:openingScreen.player.hp,rest:fed.player.hp,
      victory:opening(victory).victory,ivyReturnEvent:opening(returned).ivyReturnEvent};
  } finally {await direct.close();}

  const inquiry=await start(browser);
  let signal;
  try {
    await inquiry.act(white.mara,'bread-ask');await inquiry.act(white.mara,'bread-old-post');
    await inquiry.act(white.wagon,'pass-stamp');await inquiry.cross(white.pass);
    await inquiry.act(white.inscription,'read');
    await inquiry.object(white.passSignal);
    await inquiry.reply('white:pass-signal-crown');
    assert.match(await inquiry.page.locator('#dialog-feedback').textContent(),/铃锤没动/);
    await inquiry.shot('07-验印选错仍可核对铜签');
    await inquiry.reply('white:pass-prepare-signal');await inquiry.dismiss();
    await inquiry.walk(tile=>same(tile,{x:14,y:11}));
    const openingSignal=await inquiry.when(s=>plan(s)?.usedEvent,'验印铃响起');
    assert.equal(boss(openingSignal).pose,'stunned');assert.equal(boss(openingSignal).bellUsed,false);
    await inquiry.shot('08-验印铃让守门人暂停');
    const victory=await inquiry.finishFight();
    await inquiry.cross(white.village);
    await inquiry.act(white.wagon,'bread-receipt');await inquiry.act(white.postReceiver,'bread-followup');
    await inquiry.cross(white.pass);await inquiry.act(white.postTag,'bread-post-gift');
    const reward=await inquiry.when(s=>s.player.bag.herb===1,'旧货签下领取草药');
    await inquiry.page.keyboard.press('i');
    await inquiry.page.locator('[data-act="use-herb"]').waitFor();
    await inquiry.shot('09-外送所得草药进背包');
    signal={spent:plan(openingSignal).usedEvent,armyBellUsed:boss(openingSignal).bellUsed,
      victory:opening(victory).victory,herb:reward.player.bag.herb};
  } finally {await inquiry.close();}
  await writeFile(path.join(output,'browser-evidence.json'),JSON.stringify({buildId,
    start:'清除村口残甲后，保存的受控检查点。两条线的后续操作来自游戏界面。',screen,signal},null,2)+'\n');
  console.log('两条进入断旗关的路线已通过浏览器验收。',output);
} finally {
  await browser?.close();
  if(host.exitCode===null && host.signalCode===null) {
    const exited=once(host,'exit');host.kill();await exited;
  }
  assert.equal(path.dirname(path.resolve(temp)),path.resolve(tmpdir()));
  await rm(temp,{recursive:true,force:true});
}
