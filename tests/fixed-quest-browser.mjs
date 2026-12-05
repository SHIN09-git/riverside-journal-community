import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {enterGame,revealReply} from './game-input.mjs';
import {seedRiverside} from './riverside-profile.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayWorld} from './play-world.mjs';

const {river}=await import('../content/seed/water-day.ts');

const root=fileURLToPath(new URL('../',import.meta.url));
const buildId=JSON.parse(await readFile(path.join(root,'build/build.json'),'utf8')).buildId;
const trackingOnly=process.argv.includes('--tracking-only');
const trackingEvidence=process.env.RIVERSIDE_TEST_ART || path.join(root,'docs/v0.4.0/规则/停止追踪');
const temp=await mkdtemp(path.join(tmpdir(),'riverside-fixed-errand-'));
const listener=createServer().listen(0,'127.0.0.1');
await once(listener,'listening');
const port=listener.address().port;
listener.close();
await once(listener,'close');
const origin='http://127.0.0.1:'+port;
const host=spawn(process.execPath,['src/server/start.mjs'],{cwd:root,windowsHide:true,stdio:'inherit',env:{
  ...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_RUNTIME_DIR:path.join(temp,'runtime'),
  RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'off',
}});
let browser;
try {
  for(let attempt=0;!await fetch(origin).then(r=>r.ok,()=>false);attempt++) {
    if(attempt===99 || host.exitCode!==null) throw Error('未能打开游戏页面');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  browser=await chromium.launch().catch(()=>chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'}));
  const checks=[];
  const began=Date.now();
  if(trackingOnly) await mkdir(trackingEvidence,{recursive:true});
  for(const free of [false,true]) {
    const ctx=await browser.newContext({viewport:{width:1280,height:900}});
    const page=await ctx.newPage(),errors=[];
    page.setDefaultTimeout(7000);
    page.on('pageerror',error=>errors.push(error.message));
    await seedRiverside(page,origin,buildId);
    await page.goto(origin);
    if(trackingOnly) {
      await page.locator('canvas[aria-label]').waitFor();
      const skip=page.locator('#skip-opening');
      if(await skip.isVisible()) await skip.click();
    }
    await enterGame(page);
    const saved=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('riverside-journal');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('worlds'),req=tx.objectStore('worlds').get('current');
        tx.oncomplete=()=>db.close();
        req.onerror=()=>reject(req.error);
        req.onsuccess=()=>resolve(req.result);
      };
    }));
    const whenState=async(match,label)=>{
      for(let attempt=0;attempt<220;attempt++){
        const state=await saved();
        if(match(state)) return state;
        await page.waitForTimeout(65);
      }
      throw Error(label+'：存档没有进入目标状态');
    };
    const {world}=readPlayWorld(origin),{object,dismiss,walk,interact}=walker(page,saved,whenState,world);
    const act=id=>page.locator('[data-act="'+id+'"]');
    const reply=async id=>(await revealReply(page,act(id))).click();
    const elder='seed/town/elder',supplies='seed/supplies',channel='seed/goals/channel';
    if(trackingOnly) {
      const stage=free?'declined':'active',target=free?channel:supplies;
      const words='去芦湾看看药船停在哪里。';
      await object(elder);
      await revealReply(page,act('lead-custom'));
      await page.getByLabel('我有自己的打算').fill(words);
      await reply('lead-custom');await dismiss();
      await object(elder);
      await reply(free?'decline-supplies':'accept');await dismiss();
      await whenState(s=>s.quest.stage===stage && s.elderLead?.words===words,'路引和收麦选择已写入');
      let grain;
      if(free) {
        await object(river.ruler);
        assert.ok(await (await revealReply(page,act('water:measure'))).isEnabled());
        await dismiss();
      } else {
        await page.getByRole('button',{name:'走向林地入口',exact:true}).click();
        const arrival=await whenState(s=>s.player.region==='woods','到林地找野麦');
        grain=(await world(arrival)).catalog.get('woods').places.find(p=>p.kind==='grain');
        assert.ok(grain);
        await walk(p=>Math.abs(p.x-grain.x)+Math.abs(p.y-grain.y)===1);
        await page.locator('#context [data-context]').filter({hasText:grain.name}).waitFor();
      }
      await page.keyboard.press('j');
      await act('book-group:'+(free?'leads':'active')).click();
      await act('book-entry:'+target).click();
      const pin=act('book-track:'+target),stop=page.getByRole('button',{name:'停止追踪',exact:true});
      if(!await pin.count()) await stop.click();
      await pin.click();
      const before=await whenState(s=>s.pinnedGoal===target,'通过日志追踪事项');
      await stop.waitFor();
      await page.screenshot({path:path.join(trackingEvidence,stage+'-追踪中.png')});
      await stop.click();
      const after=await whenState(s=>s.pinnedGoal===null,'实际点击停止追踪');
      const decisionFields=s=>({quest:s.quest,lead:s.elderLead,intents:s.intentEvents,player:s.player,packages:s.activePackages,water:s.waterDay});
      assert.deepEqual(decisionFields(after),decisionFields(before));
      assert.equal(after.eventSeq,before.eventSeq+1);
      await pin.waitFor();
      assert.match(await page.locator('.book-detail').innerText(),free?/水尺/:/野麦/);
      await page.screenshot({path:path.join(trackingEvidence,stage+'-停止后.png')});
      await dismiss();
      if(free) {
        await object(river.ruler);await reply('water:measure');await dismiss();
      } else await interact(grain);
      const played=await whenState(s=>free?!!s.waterDay.clues['town-mark']:s.player.bag.grain===after.player.bag.grain+1,'停止追踪后的事项仍可做');
      assert.deepEqual(played.quest,after.quest);
      assert.deepEqual(played.elderLead,after.elderLead);
      assert.deepEqual(played.intentEvents,after.intentEvents);
      assert.equal(played.pinnedGoal,null);
      assert.deepEqual(errors,[]);
      checks.push({target,before:{pinnedGoal:before.pinnedGoal,quest:before.quest,lead:before.elderLead,intents:before.intentEvents},
        after:{pinnedGoal:after.pinnedGoal,quest:after.quest,lead:after.elderLead,intents:after.intentEvents},
        interaction:free?{action:'查看井渠水尺',clue:played.waterDay.clues['town-mark']}:
          {action:'采一份野麦',grainBefore:after.player.bag.grain,grainAfter:played.player.bag.grain},errors});
      await ctx.close();
      continue;
    }
    const mapMark=async(symbol)=>{
      await page.keyboard.press('m');
      await page.locator('.atlas-local').waitFor();
      const pins=await page.locator('.atlas-pin').evaluateAll(nodes=>nodes.map(node=>({
        label:node.getAttribute('aria-label'),text:node.innerText,
      })));
      assert.ok(pins.some(pin=>pin.label?.includes('桑婆婆') && pin.text.includes(symbol)),JSON.stringify(pins));
      await dismiss();
    };
    await mapMark('！');
    console.log(free?'已检查停止追踪档中的感叹号。':'已检查手动追踪档中的感叹号。');
    await page.keyboard.press('j');
    await act('book-group:leads').click();
    await act('book-entry:'+channel).click();
    if(await act('book-track:'+channel).count()) await act('book-track:'+channel).click();
    else {
      await act('book-track:').click();
      await act('book-track:'+channel).click();
    }
    await whenState(s=>s.pinnedGoal===channel,'手动追踪水痕');
    if(free) {
      await act('book-track:').click();
      await whenState(s=>s.pinnedGoal===null,'停止追踪');
    }
    await dismiss();
    await object(elder);
    assert.equal((await saved()).quest.stage,'available');
    await dismiss();
    assert.equal((await saved()).quest.stage,'available');
    await object(elder);
    await reply('accept');
    await whenState(s=>s.quest.stage==='active','主动接受收麦委托');
    assert.equal((await saved()).pinnedGoal,free?null:channel);
    await reply('pin-accepted');
    await whenState(s=>s.pinnedGoal===supplies,'改为追踪收麦委托');
    await dismiss();
    console.log('已通过实际对话接受委托并改为追踪。');
    const check={模式:free?'已停止追踪':'手动追踪另一任务',
      核对:['桑婆婆显示！','只打开对话仍未接取','明确接受后保留原追踪设置','可以点“改为追踪这件事”']};
    if(!free) {
      const travel=async to=>{
        const current=await world(await saved()),dest=current.catalog.get(to).name;
        await page.getByRole('button',{name:'走向'+dest+'入口',exact:true}).click();
        await whenState(s=>s.player.region===to,'走进'+dest);
      };
      await travel('woods');
      for(let i=0;i<3;i++) {
        const current=await world(await saved());
        const grain=current.catalog.get('woods').places.find(p=>p.kind==='grain' && !current.state.entities.harvested.includes(p.id));
        await walk(p=>Math.abs(p.x-grain.x)+Math.abs(p.y-grain.y)===1);
        await interact(grain);
        await whenState(s=>s.player.bag.grain===i+1,'收下野麦');
        await dismiss();
      }
      await travel('town');
      await mapMark('？');
      await object(elder);
      await reply('donated');
      const finished=await whenState(s=>s.quest.stage==='complete','交付三份粮食');
      assert.equal(finished.player.bag.grain,0);
      assert.equal(finished.facts.donated,3);
      await dismiss();
      await object(elder);
      assert.equal(await act('donated').count(),0);
      assert.equal((await saved()).facts.donated,3);
      check.核对.push('实地采齐三份野麦后桑婆婆显示？','交出三份野麦，重新打开对话没有重复交付入口');
    }
    assert.deepEqual(errors,[]);
    checks.push(check);
    await ctx.close();
  }
  if(trackingOnly) {
    await writeFile(path.join(trackingEvidence,'a07.json'),JSON.stringify({buildId,mode:'mock',operator:'浏览器自动化脚本',
      testSave:true,injectedState:true,fixture:'载入河岸镇的新世界存档。任务选择、路引和后续进度均通过游戏界面产生。',began,ended:Date.now(),checks},null,2)+'\n');
    console.log('停止追踪后仍可采麦、查水尺；收麦选择和路引保持原样。');
  } else {
    await writeFile(path.join(root,'docs/v0.3.2/固定委托核对.json'),JSON.stringify({
    构建号:buildId,作者模式:'本地 mock，关闭主动生成',起点:'测试框架载入未接单的河岸镇新世界；操作均经游戏界面',检查:checks
  },null,2)+'\n');
    console.log('桑婆婆委托核对完成。');
  }
} finally {
  await browser?.close();
  if(host.exitCode===null) {
    host.kill();
    await once(host,'exit');
  }
  await rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}
