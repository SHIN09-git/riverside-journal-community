import {inspectInterface} from './inspect-interface.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {cp,mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {clickTile,enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {respondToWarden} from './warden-input.mjs';
import {inspectGrid} from './pixel-grid.mjs';
import {white} from '../src/contracts/whitebriar.ts';
import {caches} from '../src/contracts/bridge-run.ts';
import {dirs,same} from '../content/seed/regions.ts';

const bridge=process.argv.includes('--bridge');
const innBell=bridge && process.argv.includes('--inn-bell');
const pastimesOnly=bridge || process.argv.includes('--pastimes');
const budgetOnly=process.argv.includes('--budget-only');
const out=path.resolve(process.env.RIVERSIDE_TEST_ART ?? 'output/playwright/'+(bridge?'bridge-run':pastimesOnly?'opening-pastimes':budgetOnly?'opening-budget':'opening-navigation'));
const tmp=await mkdtemp(path.join(tmpdir(),'riverside-opening-navigation-'));
const menu=page=>page.locator('dialog[open]');
const act=(page,name)=>page.locator('[data-act="'+name+'"]');
const atlas=(page,name)=>page.locator('[data-atlas="'+name+'"]');
const layouts=[[1280,720,100],[960,720,200],[1920,1080,100]];
const routeSmoke=process.argv.includes('--route-smoke');
const rowanTrainingOnly=process.argv.includes('--rowan-training');
const chapter='seed/white/chapter';
const music='找个有乐队演出的地方，坐下来听一场演出。';
const modes=[];
const errors=[],screens=[],evidence={};
let browser;
await mkdir(out,{recursive:true});

async function until(check,label,timeout=14000) {
  const deadline=Date.now()+timeout;
  while(Date.now()<deadline) {
    const value=await check();if(value) return value;
    await delay(65);
  }
  throw Error(label+' 超时');
}
async function startHost(root,dir,delayMs,enabled=true) {
  const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');
  const port=socket.address().port,closed=once(socket,'close');socket.close();await closed;
  const runtime=path.join(tmp,dir),origin='http://127.0.0.1:'+port;
  const args=budgetOnly?['--import','tsx','tests/fixtures/author-budget-host.mjs']:['src/server/start.mjs'];
  const child=spawn(process.execPath,args,{cwd:root,windowsHide:true,stdio:budgetOnly?['inherit','inherit','inherit','ipc']:'inherit',env:{
    ...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_AGENT:'mock',RIVERSIDE_RUNTIME_DIR:runtime,
    RIVERSIDE_AUTONOMY:enabled?'on':'off',RIVERSIDE_MOCK_MS:String(delayMs),
    ...(budgetOnly && {RIVERSIDE_AUTHOR_MAX_CALLS:'1',RIVERSIDE_AUTHOR_MAX_INPUT_TOKENS:'',RIVERSIDE_AUTHOR_MAX_OUTPUT_TOKENS:''})
  }});
  modes.push(child);
  const health=await until(async()=>{
    if(child.exitCode!==null) throw Error('本机游戏后台提前退出');
    const response=await fetch(origin+'/api/health').catch(()=>undefined);
    return response?.ok && response.json();
  },'本地后台');
  assert.equal(health.agent,'mock');
  assert.equal(health.autonomy,enabled);
  return {origin,health,runtime,child};
}
async function saved(page) {
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('riverside-journal');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('worlds'),req=tx.objectStore('worlds').get('current');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close();
    };
  }));
}
const when=(page,check,label,timeout)=>until(async()=>{const s=await saved(page);return s && check(s) && s;},label,timeout);
const jobs=(host,s)=>fetch(host.origin+'/api/journey/director?'+new URLSearchParams({worldId:s.worldId,branchId:s.branchId})).then(r=>r.json());

async function play(host) {
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  const accepted=new Map();
  await context.addInitScript(()=>{if(!localStorage.getItem('riverside.ui-scale.v1')) localStorage.setItem('riverside.ui-scale.v1','100');});
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort());
  const page=await context.newPage();page.setDefaultTimeout(12000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',async response=>{
    if(!response.ok() || !response.url().endsWith('/api/journey/actions')) return;
    try {
      const receipt=await response.json(),ids=new Set([...receipt.acceptedEventIds,...receipt.duplicateEventIds]);
      for(const event of response.request().postDataJSON().events) if(ids.has(event.eventId)) accepted.set(event.eventId,event);
    } catch { /* Refresh can interrupt the browser while the event is being acknowledged. */ }
  });
  await page.goto(host.origin);await enterGame(page);
  const reader=readPlayWorld(host.origin);
  const walk=walker(page,()=>saved(page),(check,label)=>when(page,check,label),reader.world,true);
  const choose=async(id,reply)=>{
    await walk.object(id);
    await (await revealReply(page,act(page,reply))).click();
    await walk.dismiss();
  };
  const pass=async()=>{
    await page.locator('[data-exit="'+white.pass+'"]').click();
    await when(page,s=>s.player.region===white.pass,'真实步行进入断旗关');
  };
  async function soldiers() {
    for(let i=0;i<2;i++) await until(async()=>{
      const foe=(await saved(page)).whitebriar.soldiers[i];if(!foe.hp)return true;
      await clickTile(page,foe.x,foe.y);await delay(280);
    },'打退村口残甲 '+(i+1),38000);
  }
  async function warden() {
    return until(async()=>{
      const s=await saved(page);
      if(s.whitebriar.victory) return s;
      assert.equal(await menu(page).count(),0,'准备首站期间没有自动打断交战');
      await respondToWarden(page,s,reader);
    },'打倒守门人',145000);
  }
  return {page,context,reader,accepted,...walk,choose,pass,soldiers,warden};
}

const shot=async(page,name)=>{
  const file=name+'.png';
  await page.screenshot({path:path.join(out,file)});
  if(pastimesOnly) screens.push({file});
};
async function layoutShots(page,name,focusTarget,beforeShot) {
  const focused=page.locator(focusTarget).first();
  for(const [width,height,scale] of routeSmoke?layouts.slice(0,1):layouts) {
    await page.setViewportSize({width,height});
    await page.evaluate(value=>document.documentElement.style.setProperty('--ui-scale',String(value/100)),scale);
    await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
    if(await focused.isVisible()) await focused.scrollIntoViewIfNeeded();
    await beforeShot?.();
    const metrics=await page.evaluate(selector=>{
      const modal=document.querySelector('dialog[open]'),body=modal?.querySelector('#dialog-body');
      const target=Array.from(document.querySelectorAll(selector)).find(node=>node.getClientRects().length);
      return {dialog:modal?.getBoundingClientRect().toJSON(),bodyWidth:body?.clientWidth,scrollWidth:body?.scrollWidth,
        control:target?.getBoundingClientRect().toJSON(),text:target?.textContent,fontSize:getComputedStyle(document.documentElement).fontSize,
        focus:document.activeElement?.outerHTML.slice(0,160)};
    },focusTarget);
    assert.ok(!metrics.dialog || metrics.dialog.x>=-1 && metrics.dialog.right<=width+1 && metrics.dialog.bottom<=height+1,name);
    assert.ok(metrics.scrollWidth===undefined || metrics.scrollWidth<=(metrics.bodyWidth ?? 0)+1,`${name} 横向被裁切 ${JSON.stringify(metrics)}`);
    const file=name+'-'+width+'x'+height+'-'+scale;
    const colors=await page.evaluate(inspectInterface);
    await shot(page,file);screens.push({file:file+'.png',width,height,scale,...metrics,colors});
    assert.deepEqual(colors.green,[],name);
  }
  await page.setViewportSize({width:1280,height:720});
}

async function startMusic(run,{cancel=false,confirmTwice=true}={}) {
  const {page,object,dismiss}=run;
  await object(white.ivy);
  if(cancel)await layoutShots(page,'00-伊芙的邀请','[data-act="opening:interest:own"]');
  await act(page,'opening:interest:music').click();
  await act(page,'opening:detail:0').click();
  await act(page,'opening:confirm').waitFor();
  if(cancel) {
    await layoutShots(page,'01-伊芙核对','[data-act="opening:confirm"]');
    await page.keyboard.press('Escape');await menu(page).waitFor({state:'hidden'});
    const draft=await saved(page);assert.equal(draft.whitebriar.destination,undefined);
    assert.equal(draft.whitebriar.interview.draft.words,music);
    await object(white.ivy);
    evidence[1]={draft:draft.whitebriar.interview.draft.words,exitedBeforeConfirm:true};
  }
  const confirm=act(page,'opening:confirm');
  if(confirmTwice) await confirm.evaluate(button=>{button.click();button.click();});
  else await confirm.click();
  const confirmed=await when(page,s=>s.whitebriar.destination,'路引确认后保存');
  assert.equal(confirmed.whitebriar.destination.words,music);
  await act(page,'opening-progress').waitFor();
  return {confirmed,dismiss};
}

async function riverRescue(run) {
  const {page,object,dismiss}=run;
  const oar=cmd=>act(page,'white:boat-'+cmd);
  const play=async cmd=>(await revealReply(page,oar(cmd))).click();
  const panel=page.locator('.river-run');
  const route=evidence.river={started:Date.now(),checkpoints:[]};
  const save=async name=>{
    await delay(480);
    await shot(page,'河道-'+name);
    route.checkpoints.push({name,at:Date.now(),run:(await saved(page)).whitebriar.bridgeRun});
  };
  await object(white.wagon);
  await (await revealReply(page,act(page,'news-activity:'+white.boat))).click();
  await page.locator('#quest h2').filter({hasText:'桥下的船长'}).waitFor();
  await save('01-听见呼救');
  await object(white.boat);
  await panel.waitFor();
  await oar('right').hover();
  await save('02-桥墩浅滩');
  await layoutShots(page,'桨板布局','[data-act="white:boat-up"]',async()=>{
    const fits=await page.locator('#dialog-body').evaluate(body=>{
      const view=body.getBoundingClientRect();
      return ['.river-lake','.oars','.boat-tools'].every(selector=>{
        const rect=body.querySelector(selector).getBoundingClientRect();
        return rect.top>=view.top-1 && rect.bottom<=view.bottom+1;
      });
    });
    assert.ok(fits,'水路、方向键和退桨工具必须能在同一屏看全');
  });
  await page.evaluate(()=>document.documentElement.style.setProperty('--ui-scale','1'));
  await play('up');
  await play('undo');
  await act(page,'boat-hint').click();
  await page.locator('#dialog-feedback').filter({hasText:'试试往 ↑'}).waitFor();
  await play('right');
  await until(async()=>(await saved(page)).whitebriar.bridgeRun?.log==='1','捞瓶');
  const first=await saved(page);
  await dismiss();
  await page.reload();
  await enterGame(page);
  await object(white.boat);
  assert.deepEqual((await saved(page)).whitebriar.bridgeRun,first.whitebriar.bridgeRun);
  const strokes=['3010','01032310','01200121301','101203232230100'];
  for(const [index,sequence] of strokes.entries()) {
    if(index) await play('next');
    await page.locator('.river-run[data-channel="'+index+'"]').waitFor();
    if(index) await save('0'+(2*index+2)+'-出发');
    for(const d of sequence) {
      const length=(await saved(page)).whitebriar.bridgeRun.log.length;
      await page.keyboard.press('Arrow'+['Up','Right','Down','Left'][d]);
      await until(async()=>(await saved(page)).whitebriar.bridgeRun.log.length===length+1,'第 '+index+' 段第 '+length+' 桨',3500);
      await delay(180);
    }
    await page.locator('.river-landed').waitFor();
    assert.ok((await saved(page)).whitebriar.bridgeRun.landings[index].bottle);
    await save('0'+(2*index+3)+'-靠岸');
  }
  const ashore=await saved(page);
  assert.equal(ashore.openingActivity,undefined);
  assert.equal(ashore.player.gold,first.player.gold+4);
  await dismiss();
  await save('10-桥头重逢');
  await object(white.toby);
  await save('11-决定铜铃归属');
  const bell=innBell?'inn':'captain';
  await play(bell);
  const chosen=await when(page,s=>s.whitebriar.bridgeRun?.bell?.to===bell,'系铃');
  assert.equal(chosen.player.gold,ashore.player.gold+(innBell?3:0));
  await dismiss();
  if(innBell) {
    await save('12-旅店开饭铃');
    await object(white.mara);
    await page.locator('#talk-lines').filter({hasText:'三只鸡'}).waitFor();
    await save('12a-玛菈留座');
    await dismiss();
  } else await save('12-船长同行');
  for(const [i,cache] of caches.entries()) {
    await run.walk(p=>Math.abs(p.x-cache.x)+Math.abs(p.y-cache.y)===3);
    await page.locator('#context').filter({hasText:'咯咯咯'}).waitFor();
    await save((13+i)+'-船长找到'+cache.name);
    await clickTile(page,cache.x,cache.y);
    await play('dig');
    await when(page,s=>s.whitebriar.bridgeRun?.finds?.length===i+1,'挖出'+cache.name);
    await dismiss();
  }
  await save('16-巡队复职');
  if(!innBell) {
    await page.locator('#float-note.visible').waitFor({state:'hidden'});
    await shot(page,'河道-16a-雏鸡回家');
    evidence.villageGrid=await inspectGrid(page,out,'whitebriar');
  }
}

async function openingPastimes(host) {
  const run=await play(host),{page,context,reader,walk,object,choose,dismiss}=run;
  const dialog=menu(page),game=name=>act(page,'white:'+name);
  const press=async name=>(await revealReply(page,game(name))).click();
  const notice=message=>page.locator('#dialog-feedback').filter({hasText:message}).waitFor();
  const delivery=evidence.pastimesDelivery={method:'暂缓投递列表中的首站条目，放行后由浏览器正常下载。'};
  try {
    await page.route('**/api/packages?*',async route=>{
      if(delivery.releasedAt) {await route.continue();return;}
      const response=await route.fetch();
      if(!response.ok()) {await route.fulfill({response});return;}
      const offers=await response.json(),visible=[];
      for(const offer of offers) {
        const {descriptor}=await reader.load(offer.contentHash);
        if(descriptor.manifest.attachment.anchorId===white.gate) {
          delivery.hash=offer.contentHash;
          delivery.heldAt ??= Date.now();
        } else visible.push(offer);
      }
      await route.fulfill({response,json:visible});
    });
    const initial=await when(page,s=>s.player.region===white.village,'从木桥村开新档');
    delivery.startedAt=Date.now();
    assert.equal(initial.whitebriar.destination,undefined);
    assert.equal(initial.whitebriar.sword,false);
    assert.equal((await reader.world(initial)).catalog.locate(white.saddle),undefined);

    const {confirmed}=await startMusic(run,{confirmTwice:false});
    delivery.confirmedAt=Date.now();
    const intent=confirmed.whitebriar.destination;
    await dismiss();
    await when(page,s=>s.whitebriar.alarm,'许愿后响起村口警钟');
    await choose(white.mara,'white:sword');
    await object(white.wagon);await dismiss();
    await run.soldiers();
    const cleared=await when(page,s=>s.whitebriar.sword && s.whitebriar.soldiers.every(foe=>foe.hp===0),'村口残甲已击退');
    if(bridge) await riverRescue(run);

    await object(white.wagon);
    await (await revealReply(page,act(page,'news-activity:'+white.saddle))).click();
    await dialog.waitFor({state:'hidden'});
    const directed=await when(page,s=>s.openingActivity===white.saddle,'马车提示临时指向驮架');
    assert.equal(directed.pinnedGoal,undefined);
    await page.locator('#quest h2').filter({hasText:'替粮仓配平驮架'}).waitFor();

    await object(white.saddle);
    await page.getByRole('button',{name:'把麦袋挂左',exact:true}).click();
    await when(page,s=>s.whitebriar.packSaddle?.positions.wheat==='left','麦袋已挂到左侧');
    await page.locator('.saddle-balance').filter({hasText:'左头低'}).waitFor();
    await shot(page,'01-已挂上麦袋');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal((await saved(page)).player.region,white.village);
    await object(white.saddle);
    assert.ok(await (await revealReply(page,game('saddle-ground-wheat'))).isEnabled(),'离开再打开仍可卸下已经挂好的麦袋');
    await press('saddle-ground-wheat');
    await when(page,s=>s.whitebriar.packSaddle?.positions.wheat==='ground','麦袋从驮架卸下');
    await press('saddle-left-wheat');
    for(const [side,sack] of [['left','oats'],['right','oil'],['right','beans'],['right','barley'],['right','salt']])
      await press('saddle-'+side+'-'+sack);
    await press('saddle-test');
    const loaded=await when(page,s=>s.whitebriar.packSaddle?.completedEvent,'驮架试走完成');
    assert.equal(loaded.player.bag.grain,cleared.player.bag.grain+1);
    assert.equal(loaded.openingActivity,undefined);
    await page.locator('.saddle-board[data-complete]').waitFor();
    await shot(page,'02-驮架试走完成');
    await dismiss();
    await object(white.saddle);
    assert.equal(await game('saddle-test').count(),0,'完成后再看驮架只显示装好的结果');
    assert.equal((await saved(page)).player.bag.grain,loaded.player.bag.grain);
    evidence.saddle={grainBefore:cleared.player.bag.grain,grainAfter:loaded.player.bag.grain,keptLoadAfterLeaving:true};
    await dismiss();
    await page.locator('#quest h2').filter({hasText:'残甲在追什么？'}).waitFor();

    await choose(white.rowan,'white:give');
    await run.pass();
    const beforeFight=await when(page,s=>s.player.region===white.pass,'首次步行抵达断旗关');
    assert.equal(beforeFight.whitebriar.victory,undefined);
    assert.equal((await reader.world(beforeFight)).catalog.locate(white.watchSignals),undefined);
    await choose(white.inscription,'white:read');
    await walk(p=>p.x===14 && p.y===12);
    await page.locator('#warden-warning').waitFor();
    const won=await run.warden();
    delivery.victoryAt=Date.now();
    if(bridge) {
      const helps=won.history.filter(e=>e.kind==='battle' && e.text.includes('甲钉') && e.text.includes('船长'));
      assert.equal(helps.length,innBell?1:2);
      evidence.river.assists=helps;
      await shot(page,'河道-17-携船长过关');
    }
    assert.equal(won.whitebriar.boss.hp,0);
    assert.deepEqual(won.whitebriar.destination,intent);

    await page.locator('#quest').filter({hasText:'关墙上的回号'}).waitFor();
    await object(white.gate);
    await (await revealReply(page,act(page,'news-activity:'+white.watchSignals))).click();
    await dialog.waitFor({state:'hidden'});
    const guided=await when(page,s=>s.openingActivity===white.watchSignals,'关门提示临时指向旧号台');
    assert.equal(guided.pinnedGoal,undefined);
    delivery.hudBefore=await page.locator('#quest h2').innerText();
    await page.locator('#quest-locate').click();
    const watchPin=page.locator('.atlas-pin.local-goal[data-pin="'+white.watchSignals+'"]');
    await watchPin.waitFor();
    assert.equal((await saved(page)).pinnedGoal,undefined,'地图定位不应把临时指引改成手动钉选');
    delivery.mapBefore=await watchPin.getAttribute('aria-label');
    await shot(page,'04a-首站接入前地图指向旧号台');
    await dismiss();
    await object(white.watchSignals);
    await press('watch-lamp');
    await press('watch-lamp');
    await press('watch-send');
    await notice('请重发');
    const rejected=(await saved(page)).whitebriar.watchSignals;
    assert.equal(rejected.entryEvent,undefined);
    assert.deepEqual(rejected.draft,['lamp','lamp']);
    await shot(page,'03-旧号台错号反馈');
    await press('watch-undo');
    await press('watch-flag');
    await press('watch-send');
    await notice('背篓人进关');
    const opened=await when(page,s=>s.whitebriar.watchSignals?.entryEvent,'背篓人进关');
    await shot(page,'04-旧号台第一封通过');
    await press('watch-flag');
    const pending=await when(page,s=>s.whitebriar.watchSignals?.draft[0]==='flag','第二封只扬了一次旗');
    assert.equal(pending.whitebriar.watchSignals.deliveryEvent,undefined);
    await until(()=>delivery.heldAt,'本机作者已投递首站，暂缓在浏览器中接收首站条目',35000);
    assert.equal(pending.activePackages.some(pack=>pack.contentHash===delivery.hash),false);
    delivery.releasedAt=Date.now();
    const waiting=page.locator('#talk-update').filter({hasText:'合上面板后可接入'});
    await waiting.waitFor();
    await page.locator('#waybill-progress').filter({hasText:/第一站已备好/}).waitFor({state:'hidden'});
    delivery.stagedAt=Date.now();
    delivery.notice=await waiting.innerText();
    const staged=await saved(page);
    assert.equal(staged.activePackages.some(pack=>pack.contentHash===delivery.hash),false);
    assert.deepEqual(staged.whitebriar.watchSignals,pending.whitebriar.watchSignals);
    assert.deepEqual(staged.player,pending.player);
    await shot(page,'05-排回号时首站已备好');
    await dismiss();

    const ready=await when(page,s=>s.activePackages.some(pack=>pack.contentHash===delivery.hash),'合上旧号台面板后接入首站');
    delivery.activatedAt=Date.now();
    const entry=ready.activePackages.find(pack=>pack.contentHash===delivery.hash);
    const {catalog:readyCatalog}=await reader.world(ready),firstStop=readyCatalog.get(entry.regionId);
    assert.equal(ready.openingActivity,undefined,'首站可以出发后结束旧号台的临时指引');
    assert.equal(ready.pinnedGoal,undefined);
    assert.deepEqual(ready.whitebriar.watchSignals,pending.whitebriar.watchSignals);
    assert.equal(ready.player.bag.herb,won.player.bag.herb,'第二封回号尚未完成');
    if(bridge) assert.deepEqual(ready.whitebriar.bridgeRun,won.whitebriar.bridgeRun);
    await page.locator('#opening-generation').filter({hasText:'第一站可以出发'}).waitFor();
    await page.locator('#quest').filter({hasText:firstStop.name}).waitFor();
    assert.doesNotMatch(await page.locator('#quest').innerText(),/关墙上的回号/);
    delivery.hudAfter=await page.locator('#quest').innerText();
    await page.keyboard.press('m');
    await atlas(page,'world').click();
    const stopPin=page.locator('.valley-node.goal-node[data-act="map-node:'+entry.regionId+'"]');
    await stopPin.waitFor();
    delivery.mapAfter=await stopPin.getAttribute('title');
    await shot(page,'05a-首站接入后地图指向首站');
    await dismiss();
    await object(white.gate);
    const passage=act(page,'passage:'+entry.regionId);
    if(!await passage.count()) await (await revealReply(page,act(page,'news-ask:'+intent.eventId))).click();
    await (await revealReply(page,passage)).click();
    await dismiss();
    const arrived=await when(page,s=>s.player.region===entry.regionId,'旧号台仍有回号时真实进入首站');
    delivery.arrivedAt=Date.now();
    assert.deepEqual(arrived.whitebriar.watchSignals,pending.whitebriar.watchSignals);
    assert.equal(arrived.player.bag.herb,won.player.bag.herb);
    await shot(page,'06-旧号台未完成时进入首站');

    const {catalog}=await reader.world(arrived),exit=catalog.get(entry.regionId).exits.find(e=>e.to===white.pass);
    assert.ok(exit,'首站应有返回断旗关的出口');
    const step=dirs[exit.direction];
    await walk(p=>p.x===exit.x-step.x && p.y===exit.y-step.y);
    const keys={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'};
    await page.keyboard.down(keys[exit.direction]);
    try {await when(page,s=>s.player.region===white.pass,'从首站走回断旗关');}
    finally {await page.keyboard.up(keys[exit.direction]);}
    await object(white.watchSignals);
    for(let i=0;i<3;i++) await press('watch-lamp');
    await press('watch-send');
    await notice('收下 1 株草药');
    const signalled=await when(page,s=>s.whitebriar.watchSignals?.deliveryEvent,'从首站返回后接着完成第二封');
    assert.equal(signalled.player.bag.herb,won.player.bag.herb+1);
    await dialog.getByText('重读回号簿',{exact:true}).click();
    await dialog.getByText('已发回号',{exact:true}).first().waitFor();
    await shot(page,'07-返回后完成旧号台');
    evidence.watchSignals={rejected:rejected.draft,entryEvent:opened.whitebriar.watchSignals.entryEvent,
      draftAtFirstStop:arrived.whitebriar.watchSignals.draft,deliveryEvent:signalled.whitebriar.watchSignals.deliveryEvent,
      herbBefore:won.player.bag.herb,herbAfter:signalled.player.bag.herb};
    evidence.firstStop={intent:intent.eventId,region:entry.regionId,hash:entry.contentHash,eventSeq:arrived.eventSeq};
    console.log('新档许愿、两场战斗、'+(bridge?'四段划船救援、寻宝与船长助攻、':'')+'驮架试走、旧号台重发和未完工时走进首站已验证。');
  } catch(error) {await shot(page,'失败现场').catch(()=>{});throw error;}
  finally {await context.close();}
}

async function fresh(host) {
  const run=await play(host),{page,context,object,walk,dismiss,accepted,reader}=run;
  try {
    const {confirmed}=await startMusic(run,{cancel:true}),intent=confirmed.whitebriar.destination;
    const history=await until(async()=>{
      const list=(await jobs(host,confirmed)).recent.filter(job=>job.triggerEventId===intent.eventId);
      return list.length===1 && list[0];
    },'确认后立即取得同一意图的任务回执');
    assert.equal((await saved(page)).whitebriar.alarm,false);
    assert.equal((await saved(page)).whitebriar.sword,false);
    evidence[1]={...evidence[1],intent,job:history.id,requestId:history.requestId,times:history.times,receivedBeforeSword:true};
    const progress=page.locator('#waybill-progress');
    await progress.filter({hasText:/正在准备第一站|已排队|路引已受理|正在写作|第一站已备好|正在检查地图/}).waitFor();
    await shot(page,'02-愿望受理');
    evidence[2]={working:await progress.innerText(),actualStage:history.stage,productionStatus:history.productionStatus};
    await dismiss();await when(page,s=>s.whitebriar.alarm,'确认后警钟');
    assert.match(await page.locator('#quest-tag').innerText(),/！.*可接取/);
    await page.keyboard.press('j');await act(page,'book-entry:'+chapter).waitFor();
    assert.match(await act(page,'book-entry:'+chapter).innerText(),/可接取/);
    assert.match(await page.locator('.book-detail').innerText(),/短剑和伤药/);
    await shot(page,'04-接取前日志');await dismiss();
    await object(white.mara);
    await layoutShots(page,'04-玛菈委托','[data-act="white:sword"]');
    await act(page,'white:sword').evaluate(button=>{button.click();button.click();});
    const armed=await when(page,s=>s.whitebriar.sword,'真实发剑');await dismiss();
    assert.match(await page.locator('#quest-tag').innerText(),/进行中/);
    assert.match(await page.locator('#quest').innerText(),/商队马车/);
    await object(white.mara);assert.equal(await act(page,'white:sword').count(),0);await dismiss();
    await until(()=>[...accepted.values()].some(event=>event.payload.action==='sword'),'短剑动作回执');
    assert.equal([...accepted.values()].filter(event=>event.payload.action==='sword').length,1);
    assert.equal([...accepted.values()].filter(event=>event.kind==='intent_expressed').length,1);
    evidence[4]={armedAt:armed.eventSeq,oneSword:[...accepted.values()].find(event=>event.payload.action==='sword').eventId,
      medicine:armed.whitebriar.medicine,hud:await page.locator('#quest').innerText()};

    const early=await when(page,s=>s.activePackages.some(pack=>pack.anchorId===white.gate),'战前首站已接入',25000);
    const earlySite=early.activePackages.find(pack=>pack.anchorId===white.gate);
    assert.equal(early.whitebriar.victory,undefined);
    assert.equal((await reader.world(early)).catalog.walkable(white.pass,{x:23,y:12}),false);
    await page.locator('#opening-generation').filter({hasText:'第一站已备好'}).click();
    await page.locator('#generation-time').filter({hasText:'先打开断旗关'}).waitFor();
    await shot(page,'10-提前备好但关未开');
    evidence[10]={early:{site:earlySite.regionId,hash:earlySite.contentHash,closedGate:true,progress:await page.locator('#generation-time').innerText()}};
    await act(page,'close').click();await menu(page).waitFor({state:'hidden'});

    const receipt=()=>page.evaluate(({worldId,branchId})=>JSON.parse(localStorage.getItem('riverside.opening-navigation.v1.'+worldId+'.'+branchId) ?? '{}'),armed);
    await page.keyboard.press('m');await atlas(page,'local').waitFor();await dismiss();
    assert.equal((await receipt()).receipt,undefined);
    await page.keyboard.press('j');await act(page,'book-group:active').click();
    await act(page,'book-entry:'+chapter).click();await act(page,'book-map:'+chapter).waitFor();
    await layoutShots(page,'05-马车任务详情','[data-act="book-map:'+chapter+'"]');
    await act(page,'book-map:'+chapter).click();
    await page.locator('.local-detail').filter({hasText:'商队马车'}).waitFor();
    await layoutShots(page,'05-马车定位','[data-atlas="route"]');
    await atlas(page,'route').click();await page.locator('.local-path polyline').waitFor({state:'attached'});
    const route=await receipt();assert.equal(route.receipt.targetId,white.wagon);assert.equal(route.receipt.arrival,undefined);
    await shot(page,'05-实际路线');await page.keyboard.press('Escape');
    await menu(page).filter({has:page.locator('.journal-book')}).waitFor();await dismiss();
    await walk(p=>Math.abs(p.x-23)+Math.abs(p.y-10)===1);
    const arrived=await receipt();assert.equal(arrived.receipt.arrival.action,'move');
    evidence[5]={openCloseRecordedArrival:false,afterRoute:route.receipt,afterArrival:arrived.receipt,player:(await saved(page)).player};
    if(routeSmoke) {console.log('普通新档已接取委托，从日志定位并实际抵达马车。');return;}
    await run.soldiers();
    await object(white.rowan);await dismiss();
    await page.keyboard.press('m');await atlas(page,'filter').click();
    await page.locator('.atlas-pin[data-pin="'+white.rowan+'"]').click();
    await atlas(page,'mark-person').click();await atlas(page,'route').click();
    assert.match(await page.locator('.local-detail h3').textContent(),/洛安/);
    await shot(page,'06-洛安在村里');await dismiss();
    const at=async()=>{const s=await saved(page),loc=(await reader.world(s)).catalog.locate(white.rowan);return {region:loc.region.id,x:loc.place.x,y:loc.place.y};};
    const village=await at();await run.choose(white.rowan,'white:give');
    assert.deepEqual(await at(),village,'洛安在动身前留在村口');
    await run.pass();
    await page.keyboard.press('m');await page.locator('.local-detail h3').filter({hasText:'洛安'}).waitFor();
    assert.match(await page.locator('.local-detail').innerText(),/断旗关/);
    assert.equal(await page.locator('.local-path polyline').count(),0);
    await shot(page,'06-洛安已去城墙');await dismiss();
    const wall=await at();
    assert.deepEqual(village,{region:white.village,x:21,y:11});
    assert.deepEqual(wall,{region:white.pass,x:16,y:8});
    await run.choose(white.inscription,'white:read');
    await walk(p=>p.x===14 && p.y===12);
    await page.locator('#warden-warning').waitFor();
    await layoutShots(page,'09-守门人预警','#warden-warning');
    const win=await run.warden();
    assert.ok(win.whitebriar.bellEvent);
    await page.keyboard.press('m');await page.locator('.local-detail h3').filter({hasText:'洛安'}).waitFor();
    const training=await at();assert.deepEqual(training,{region:white.pass,x:22,y:10});
    assert.equal(await page.locator('.local-path polyline').count(),0);
    await shot(page,'06-洛安在关门内');await dismiss();
    evidence[6]={village,wall,training,noStaleRoute:true};
    evidence[8]={giver:{medicine:win.whitebriar.medicine,bellEvent:win.whitebriar.bellEvent,victory:win.whitebriar.victory}};

    const packageReady=await when(page,s=>s.activePackages.some(pack=>pack.anchorId===white.gate),'乐队首站已接入',35000);
    const entry=packageReady.activePackages.find(pack=>pack.anchorId===white.gate);
    await object(white.gate);
    let passage=act(page,'passage:'+entry.regionId);
    if(!await passage.count()) await (await revealReply(page,act(page,'news-ask:'+intent.eventId))).click();
    await revealReply(page,passage);
    await layoutShots(page,'10-关门已开与首站入口','[data-act="passage:'+entry.regionId+'"]');
    await (await revealReply(page,passage)).click();await dismiss();
    const firstStop=await when(page,s=>s.player.region===entry.regionId,'从关门实际进入首站');
    evidence.mockArrival={intent:intent.eventId,region:entry.regionId,hash:entry.contentHash,eventSeq:firstStop.eventSeq};
    console.log('委托、地图实际到达、洛安三次定位、断旗关与乐队首站已验证。');
  } catch(error) {await shot(page,'失败现场').catch(()=>{});throw error;}
  finally {await context.close();}
}

async function rowanTraining(host,medicine,skill) {
  const run=await play(host),{page,context,reader,walk,object,choose,dismiss}=run;
  const brace=skill==='brace',id='ability/'+skill;
  const keys={up:'ArrowUp',right:'ArrowRight',down:'ArrowDown',left:'ArrowLeft'};
  const sameAs=tile=>p=>same(p,tile);
  const aimingAtPlayer=s=>s.whitebriar.boss.targets.some(t=>same(t,s.player));
  try {
    await walk(sameAs({x:18,y:12}));
    await choose(white.mara,'white:sword');
    await run.soldiers();
    await choose(white.rowan,'white:'+medicine);
    await object(white.rowan,{x:21,y:12});
    for(const move of ['quick-step','brace']) for(const action of ['try','learn'])
      assert.equal(await act(page,'white:'+action+'-'+move).count(),1);
    const trial=await revealReply(page,act(page,'white:try-'+skill));
    await shot(page,skill+'-村口教学');
    await trial.click();await dismiss();
    if(!brace) await walk(sameAs({x:20,y:12}));
    const practiceStart=await saved(page);
    await page.keyboard.press('f');
    const practiceEnd=await when(page,s=>s.abilities?.trial===id && s.abilities.cooldown>0,'在场景中用招式试练');
    if(brace) await page.locator('#float-note').filter({hasText:'挡住了'}).waitFor();
    else assert.equal(practiceStart.player.x-practiceEnd.player.x,2);
    await shot(page,skill+'-实际试招');
    await choose(white.rowan,'white:learn-'+skill);
    const trained=await when(page,s=>s.abilities?.learned===id,'进关前学会一项招式');
    assert.equal(trained.player.region,white.village);
    assert.equal(trained.whitebriar.victory,undefined);

    await run.pass();
    const afterEnter=await saved(page);
    const ward=await reader.world(afterEnter);
    assert.equal(ward.catalog.locate(white.rowan).region.id,brace?white.pass:white.village);
    await walk(sameAs({x:18,y:11}));
    let warning;
    if(brace) {
      await page.keyboard.press('ArrowRight');
      warning=await when(page,s=>s.whitebriar.boss.pose==='windup' && aimingAtPlayer(s) && s.player.facing==='right','面对守门人的重锤');
    } else {
      warning=await until(async()=>{
        const s=await saved(page),b=s.whitebriar.boss;
        if(b.pose==='shock' && same(b.aim,s.player)) return s;
        await respondToWarden(page,s,reader);
      },'越过震击前先看见圆点预警',35000);
      const p=warning.player,b=warning.whitebriar.boss,world=await reader.world(warning);
      const escape=Object.entries(dirs).find(([,d])=>[1,2,3].every(n=>{
        const tile={x:p.x+d.x*n,y:p.y+d.y*n};
        return world.catalog.walkable(white.pass,tile) && !same(tile,{x:19,y:11}) && (n===1)===b.targets.some(t=>same(t,tile));
      }));
      assert.ok(escape,'震击旁有三格连续空地');
      const [direction,d]=escape;
      await page.keyboard.press(keys[direction]);
      await when(page,s=>same(s.player,{x:p.x+d.x,y:p.y+d.y}) && aimingAtPlayer(s),'走一格仍在震击内',1500);
    }
    await page.keyboard.press('f');
    const applied=await when(page,s=>s.whitebriar.boss.lessonApplied===id,'招式在重锤或震击中生效');
    assert.equal(warning.player.hp-applied.player.hp,brace?1:0);
    await shot(page,skill+'-关内实战');
    const win=await run.warden();
    assert.equal(win.whitebriar.boss.lessonApplied,id);
    assert.equal(win.whitebriar.boss.bell?.by,brace?'rowan':undefined);
    await object(white.rowan);
    const response=page.locator('#talk-lines').filter({hasText:brace?'格挡卸掉了重锤':'用侧步跨出了守门人'});
    await act(page,'reading-next').click();
    await response.waitFor();
    await shot(page,skill+'-战后回应');
    const receipt={medicine:trained.whitebriar.medicine,skill:trained.abilities.learned,learnedAt:trained.player,
      practice:{from:practiceStart.player,to:practiceEnd.player},before:{pose:warning.whitebriar.boss.pose,hp:warning.player.hp,tile:warning.player},
      applied:{hp:applied.player.hp,tile:applied.player,lessonApplied:applied.whitebriar.boss.lessonApplied},
      victory:win.whitebriar.victory,bell:win.whitebriar.boss.bell ?? null,dialogue:await response.innerText()};
    evidence[skill]=receipt;
    console.log('新档已在关前学会 '+skill+'，验证实战效果和战后回应。');
  } catch(error) {await shot(page,skill+'-失败现场').catch(()=>{});throw error;}
  finally {await context.close();}
}

async function keyboard(host) {
  const run=await play(host),{page,context,walk,dismiss}=run;
  try {
    await page.keyboard.press('Escape');await act(page,'menu-settings').click();
    for(const [name,key] of [['interact','r'],['journal','l'],['map','u']]){
      await act(page,'bind-'+name).click();await page.keyboard.press(key);
      assert.equal(await act(page,'bind-'+name).innerText(),key.toUpperCase());
    }
    await page.locator('#ui-scale').selectOption('200');
    await page.setViewportSize({width:960,height:720});
    await page.keyboard.press('Escape');await dismiss();
    await walk(p=>p.x===14 && p.y===11);
    await page.keyboard.press('ArrowUp');
    assert.match(await page.locator('#context').innerText(),/R.*伊芙/s);
    await page.keyboard.press('r');await act(page,'opening:interest:own').waitFor();
    const focus=async(selector,press='Tab')=>{
      for(let turn=0;turn<50;turn++) {
        if(await page.evaluate(q=>document.activeElement?.matches(q),selector)) return;
        await page.keyboard.press(press);
      }
      throw Error('键盘无法聚焦 '+selector);
    };
    await focus('[data-act="opening:interest:own"]');
    assert.equal(await page.evaluate(()=>document.activeElement?.matches(':focus-visible')),true);
    await shot(page,'07-改键和键盘焦点');
    await page.keyboard.press('Space');
    const input=page.locator('#opening-intent');await input.waitFor();
    const before=(await saved(page)).player;
    await page.keyboard.type('WASD E R L U ');
    assert.equal(await input.inputValue(),'WASD E R L U ');
    assert.deepEqual((await saved(page)).player,before);
    await page.keyboard.press('Escape');await menu(page).waitFor({state:'hidden'});
    await page.keyboard.press('l');await act(page,'book-map:'+chapter).waitFor();
    await focus('[data-act="book-map:'+chapter+'"]');await page.keyboard.press('Enter');
    await page.locator('.local-detail').filter({hasText:'伊芙'}).waitFor();
    await shot(page,'07-键盘从日志定位伊芙');
    await page.keyboard.press('Escape');await act(page,'book-group:help').waitFor();
    await focus('[data-act="book-group:help"]');await page.keyboard.press('Space');
    const keys=await page.locator('.book-help kbd').allTextContents();assert.deepEqual(keys,['L','U','R']);
    await shot(page,'07-已改键的操作帮助');await page.keyboard.press('Escape');await menu(page).waitFor({state:'hidden'});
    await page.keyboard.press('u');await atlas(page,'local').waitFor();await page.keyboard.press('Escape');
    await menu(page).waitFor({state:'hidden'});
    evidence[7]={keys,keyboardOnlyConversationAndLocation:true,typed:'WASD E R L U ',playerUnchanged:true};
  } finally {await context.close();}
}

async function legacy(host,oldRoot) {
  const baseline=await startHost(oldRoot,'baseline-080',1000),old=await play(baseline);
  assert.equal(baseline.health.buildId,'riverside-m3-4790d7f83f6fd170');
  const cases=[];
  try {
    const {confirmed,dismiss}=await startMusic(old);await dismiss();
    const record=async(name,state)=>{
      assert.equal(state.buildId,baseline.health.buildId);
      cases.push({name,state});
      await writeFile(path.join(out,'0.8.0-'+name+'.json'),JSON.stringify(state,null,2));
    };
    await record('拿剑前',await when(old.page,s=>s.whitebriar.alarm,'旧版拿剑前'));
    await old.choose(white.mara,'white:sword');await old.soldiers();
    await old.choose(white.rowan,'white:give');await old.pass();
    await old.choose(white.inscription,'white:read');
    const mid=await until(async()=>{
      const s=await saved(old.page);
      if(s.whitebriar.boss.hp<12 && s.whitebriar.boss.hp>0) return s;
      await respondToWarden(old.page,s,old.reader);
    },'旧版守门人战至半途',65000);
    assert.equal(mid.whitebriar.medicine,'given');await record('给药后交战',mid);
    await record('已胜利',await old.warden());
    const prepared=await when(old.page,s=>s.activePackages.some(ref=>ref.anchorId===white.gate),'旧版首站接入',30000);
    const first=prepared.activePackages.find(ref=>ref.anchorId===white.gate);
    await old.object(white.gate);
    const passage=act(old.page,'passage:'+first.regionId);
    if(!await passage.count()) await (await revealReply(old.page,act(old.page,'news-ask:'+confirmed.whitebriar.destination.eventId))).click();
    await (await revealReply(old.page,passage)).click();await old.dismiss();
    await record('已接入并到达首图',await when(old.page,s=>s.player.region===first.regionId,'旧版首站实际抵达'));
    await cp(path.join(baseline.runtime,'packages',first.contentHash),path.join(host.runtime,'packages',first.contentHash),{recursive:true});
    await cp(path.join(baseline.runtime,'packages',first.contentHash),path.join(out,'已接入首图内容',first.contentHash),{recursive:true});
  } finally {await old.context.close();}
  const migrated=[];
  for(const {name,state} of cases) {
    const check=await play(host),{page,context,reader}=check;
    try {
      await page.keyboard.press('Escape');await act(page,'menu-saves').click();
      await page.locator('#backup-file').setInputFiles({name:name+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(state))});
      await Promise.all([page.waitForEvent('framenavigated',frame=>frame===page.mainFrame()),act(page,'confirm-import').click()]);
      await page.locator('#phaser canvas').waitFor();
      const after=await when(page,s=>s.worldId===state.worldId && s.branchId!==state.branchId,'旧档导入并创建分支');
      assert.equal(after.buildId,host.health.buildId);
      assert.deepEqual(after.player,state.player);
      assert.deepEqual(after.whitebriar,state.whitebriar);
      assert.deepEqual(after.activePackages,state.activePackages);
      assert.equal(await page.locator('#navigation-hint').isVisible(),false);
      const world=await reader.world(after),rowan=world.catalog.locate(white.rowan),gate=world.catalog.walkable(white.pass,{x:23,y:12});
      assert.equal(gate,!!state.whitebriar.victory);
      if(name==='拿剑前') {
        await enterGame(page);
        assert.match(await page.locator('#quest-tag').innerText(),/可接取/);
        await check.choose(white.mara,'white:sword');
        assert.equal((await saved(page)).whitebriar.sword,true);
      }
      await enterGame(page);
      await shot(page,'0.9.0-载入'+name);
      migrated.push({name,from:state.buildId,to:after.buildId,worldId:after.worldId,fromBranch:state.branchId,toBranch:after.branchId,
        player:after.player,medicine:after.whitebriar.medicine,boss:after.whitebriar.boss,gate,
        rowan:{region:rowan.region.id,x:rowan.place.x,y:rowan.place.y},victory:after.whitebriar.victory,
        destination:after.whitebriar.destination,packages:after.activePackages.map(ref=>({region:ref.regionId,hash:ref.contentHash}))});
    } finally {await context.close();}
  }
  evidence[11]={baseline:baseline.health,cases:migrated};
  console.log('四类真实 0.8.0 存档已在新版载入并对应原进度。');
}

async function openingBudget() {
  const host=await startHost(process.cwd(),'author-budget',30),run=await play(host);
  const {page,context,accepted}=run;
  try {
    const initial=await until(()=>saved(page),'新档已保存');
    host.child.send({worldId:initial.worldId,branchId:initial.branchId});
    await until(async()=>(await jobs(host,initial)).budget?.exhausted,'后台已核对额度');
    const {confirmed}=await startMusic(run,{confirmTwice:false});
    await until(()=>accepted.get(confirmed.whitebriar.destination.eventId),'后台收到已经保存的路引');
    const exhausted='创作额度已用完';
    const waybill=page.locator('#waybill-progress'),heading=page.locator('#generation-status');
    await waybill.filter({hasText:exhausted}).waitFor();
    const waybillText=await waybill.innerText();
    await (await revealReply(page,act(page,'opening-progress'))).click();
    await heading.filter({hasText:exhausted}).waitFor();
    const headingText=await heading.innerText();
    assert.match(await page.locator('#generation-time').innerText(),/路引已保存/);
    await context.setOffline(true);
    await page.locator('#generation-time').filter({hasText:'暂时连不上作者'}).waitFor();
    await context.setOffline(false);
    await heading.filter({hasText:exhausted}).waitFor();
    const {budget,latest,total}=await jobs(host,confirmed);
    assert.equal(budget.calls,1);
    assert.equal(budget.exhausted,true);
    assert.equal(latest,null);
    assert.equal(total,0);
    evidence.budget={waybill:waybillText,progress:headingText,budget,total};
  } finally {await context.close();}
}

async function exceptions() {
  const off=await startHost(process.cwd(),'author-off',1500,false),bypass=await play(off);
  evidence.build=off.health;
  try {
    const {page,walk,dismiss}=bypass;
    await walk(p=>p.x===18 && p.y===12);
    const alarm=await when(page,s=>s.whitebriar.alarm,'绕开伊芙后警钟');
    assert.equal(alarm.whitebriar.destination,undefined);
    await bypass.choose(white.mara,'white:sword');
    await page.locator('#navigation-dismiss').click();assert.equal(await page.locator('#navigation-hint').isVisible(),false);
    await bypass.soldiers();
    assert.equal((await saved(page)).pinnedGoal,undefined);
    const {confirmed}=await startMusic(bypass);
    const status=page.locator('#waybill-progress');await status.filter({hasText:'地图制作未开启'}).waitFor();
    assert.equal((await jobs(off,confirmed)).recent.length,0);
    await shot(page,'02-作者关闭且保留愿望');await dismiss();
    evidence[3]={bypassedIvy:true,openedMap:false,openedLog:false,revealedAfterFight:confirmed.whitebriar.destination};
    evidence[2]={disabled:{label:await status.textContent(),intent:confirmed.whitebriar.destination.eventId}};
  } finally {await bypass.context.close();}

  const slow=await startHost(process.cwd(),'slow-mock',180000),first=await play(slow);
  try {
    const {page,dismiss,walk}=first,{confirmed}=await startMusic(first),intent=confirmed.whitebriar.destination;
    const active=await until(async()=>{
      const job=(await jobs(slow,confirmed)).recent.find(job=>job.triggerEventId===intent.eventId);
      return job?.productionStatus==='authoring' && job;
    },'实际模拟作者开始写作');
    await page.locator('#waybill-progress').filter({hasText:'正在准备第一站'}).waitFor();
    evidence[2].working={label:await page.locator('#waybill-progress').innerText(),job:active.id,requestId:active.requestId};
    await shot(page,'02-本地作者确实在写');
    const queued=await play(slow);
    try {
      const {confirmed:queuedState}=await startMusic(queued);
      const queuedIntent=queuedState.whitebriar.destination.eventId;
      const pending=await jobs(slow,queuedState);
      assert.equal(pending.recent.length,0,'自动续写在作者忙碌时还没有受理这份路引');
      const status=queued.page.locator('#waybill-progress');await status.filter({hasText:'已保存'}).waitFor();
      evidence[2].busyBeforeAcceptance=await status.innerText();
      const id=crypto.randomUUID(),receipt={id,requestId:id,triggerEventId:queuedIntent,source:'mock',stage:'queued',productionStatus:'queued'};
      await queued.page.route('**/api/journey/director?*',route=>route.fulfill({json:{...pending,activeGeneration:receipt,latest:receipt,recent:[receipt]}}));
      await status.filter({hasText:'已排队'}).waitFor();
      evidence[2].queued={fixture:true,label:await status.innerText(),job:id,requestId:id,intent:queuedIntent};
      await shot(queued.page,'02-受控排队回执');
    } finally {await queued.context.close();}
    await page.bringToFront();await dismiss();
    await page.keyboard.press('Escape');await act(page,'menu-settings').click();
    await page.locator('#sound-muted').check();await page.locator('#combat-fx').uncheck();
    await page.keyboard.press('Escape');await dismiss();
    await first.choose(white.mara,'white:sword');
    await page.locator('#navigation-dismiss').click();
    await walk(p=>p.x===24 && p.y===11);
    await page.locator('#context .combat-warning').filter({hasText:'离开画了叉的地砖'}).waitFor();
    await shot(page,'09-静音关特效仍显示残甲预警');
    const villager=await until(()=>[...first.accepted.values()].find(e=>e.kind==='combat_resolved' &&
      white.soldiers.includes(e.actorId) && e.payload.rescued),'旅店门边获救',28000);
    assert.deepEqual((await saved(page)).whitebriar.destination,intent);
    assert.equal(await page.locator('#navigation-hint').isVisible(),false);
    await shot(page,'09-残甲败退后保留路引');
    await first.soldiers();await first.choose(white.rowan,'white:keep');await first.pass();
    await first.choose(white.inscription,'white:read');
    await walk(p=>p.x===18 && p.y===11);
    await page.locator('#warden-warning').waitFor();await shot(page,'09-静音关特效仍显示守门人预警');
    await layoutShots(page,'09-守门人重锤预警','#warden-warning',async()=>{
      await when(page,s=>s.whitebriar.boss.pose==='windup' && s.whitebriar.boss.targets.length>0,'重锤预警格');
      await page.locator('#warden-warning').filter({hasText:'重锤'}).waitFor();
    });
    const guard=await until(()=>[...first.accepted.values()].find(e=>e.kind==='combat_resolved' &&
      e.actorId===white.warden && e.payload.rescued),'断旗关败退',30000);
    const rescued=await saved(page);
    assert.deepEqual(rescued.whitebriar.destination,intent);assert.equal(rescued.whitebriar.inscription,true);
    assert.equal(rescued.whitebriar.medicine,'kept');
    await shot(page,'09-守门人战败能重试');
    const win=await first.warden();
    evidence[9]={muted:true,combatEffects:false,soldierRescue:villager.eventId,wardenRescue:guard.eventId,
      destinationKept:rescued.whitebriar.destination,inscriptionKept:rescued.whitebriar.inscription,winOnRetry:win.whitebriar.victory};
    evidence[8]={keeper:{medicine:win.whitebriar.medicine,medicationUsed:win.whitebriar.used,bell:win.whitebriar.bellEvent ?? null,victory:win.whitebriar.victory}};
    const still=(await jobs(slow,win)).recent.find(job=>job.triggerEventId===intent.eventId);
    assert.equal(still.id,active.id);assert.equal(still.stage,'running');
    assert.equal(win.activePackages.filter(ref=>ref.anchorId===white.gate).length,0);
    await first.object(white.gate);await revealReply(page,act(page,'opening-progress'));
    await layoutShots(page,'10-关已开仍在等待首站','[data-act="opening-progress"]');
    await dismiss();await page.locator('#opening-generation').click();
    await page.locator('#generation-status').filter({hasText:'正在写作'}).waitFor();
    await shot(page,'10-关已开进度仍在写作');
    evidence[10]={late:{job:still.id,requestId:still.requestId,victory:win.whitebriar.victory,availablePassages:0,
      progress:await page.locator('#generation-status').innerText()}};
  } catch(error) {await shot(first.page,'异常路径现场').catch(()=>{});throw error;}
  finally {await first.context.close();}
}

try {
  browser=await chromium.launch().catch(()=>chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'}));
  if(pastimesOnly) {
    const host=await startHost(process.cwd(),'pastimes',800);
    evidence.build=host.health;
    await openingPastimes(host);
  } else if(budgetOnly) {
    await openingBudget();
  } else if(rowanTrainingOnly) {
    const host=await startHost(process.cwd(),'rowan-training',0,false);
    evidence.build=host.health;
    await rowanTraining(host,'give','brace');
    await rowanTraining(host,'keep','quick-step');
  } else if(process.argv.includes('--exception-only')) {
    await exceptions();
  } else {
    const host=await startHost(process.cwd(),'current',6500);
    evidence.build=host.health;
    if(process.argv.includes('--legacy-only')) {
      assert.ok(process.env.RIVERSIDE_OLD_ROOT,'请设置 RIVERSIDE_OLD_ROOT 指向已冻结的 0.8.0 游戏。');
      await legacy(host,process.env.RIVERSIDE_OLD_ROOT);
    } else {
      if(!process.argv.includes('--keyboard-only')) await fresh(host);
      if(!process.argv.includes('--fresh-only')) await keyboard(host);
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  const mode=pastimesOnly?'普通新档，实际浏览器操作，本机模拟作者。':rowanTrainingOnly?'实际浏览器正常操作，关闭作者生成。':'本机模拟作者；实际浏览器操作；布局按同界面的字号变量与窗口大小采集。';
  await writeFile(path.join(out,'操作记录.json'),JSON.stringify({mode,browser:browser?.version(),screens,evidence,errors},null,2));
  await browser?.close();
  for(const child of modes) if(child.exitCode===null && child.signalCode===null) {const exited=once(child,'exit');child.kill();await exited;}
}
