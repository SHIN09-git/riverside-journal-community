import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {river} from '../content/seed/water-day.ts';
import {readPlayReport} from '../scripts/play-report.mjs';

export async function verifyNews({page,btn,saved,whenState,until,origin,art,temp,errors}) {
  const original=await saved(),target={worldId:original.worldId,branchId:original.branchId};
  const root=path.join(temp,'runtime'),report=()=>readPlayReport(root,target);
  const {object,dismiss}=walker(page,saved,whenState);
  let withholdOffers=true,withholdReady=true;
  const attempts=[];
  await page.route('**/api/packages?**',route=>withholdOffers?
    route.fulfill({json:[]}):route.continue());
  await page.route('**/api/journey/event',route=>{
    const body=route.request().postDataJSON();
    if(body.kind==='ready') {
      attempts.push(body);
      if(withholdReady) return route.abort('connectionrefused');
    }
    return route.continue();
  });
  // The world is already playing. Only delivery is delayed, never the player's input.
  await page.keyboard.press('e');
  await btn('我去芦湾找药船').click();
  const promise=(await whenState(s=>s.intentEvents?.[river.elder],'婆婆记住了约定')).intentEvents[river.elder];
  const status=async()=>(await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json();
  const first=await until(async()=>{const s=await status();return s.recent.find(j=>j.stage==='published' && j.deliveredCauseIds?.includes(promise));},'模拟作者写好回信');
  await page.keyboard.press('e');
  assert.equal((await report()).inquiries.length,0,'打开婆婆对话可以只是交粮');
  const ask=async()=>{await (await revealReply(page,'婆婆，上次托您打听的事有消息吗？')).click();};
  await ask();
  await btn('我先去别处看看').click();
  await until(async()=>(await report()).inquiries.length===1,'第一趟问路已写入');
  assert.equal((await status()).total,1,'问回音本身没有另起一项创作');
  await object(river.ruler);
  await (await revealReply(page,page.locator('[data-act="water:measure"]'))).click();
  await dismiss();await object(river.elder);await ask();
  await btn('我在这里听回信').click();
  await until(async()=>(await report()).inquiries[1]?.waits.length===1,'记录明确留下等回音');
  // A blur is injected in the desktop browser; the subsequent explicit wait is a separate interval.
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await until(async()=>(await report()).inquiries[1]?.waits[0]?.reason==='hidden','失焦停止计时');
  await btn('我在这里听回信').click();
  await until(async()=>(await report()).inquiries[1]?.waits.length===2,'回到对话重新选择等候');
  withholdOffers=false;
  await whenState(s=>s.activePackages.some(p=>p.contentHash===first.hash),'回音接入当前世界');
  await page.locator('#talk-lines').filter({hasText:first.name}).waitFor();
  await until(async()=>(await report()).inquiries[1]?.heardAt,'原对话自动显示回信');
  assert.equal((await saved()).pinnedGoal,original.pinnedGoal,'消息到来不会替换原来的目标');
  await page.screenshot({path:path.join(art,'news-answered.png')});
  await btn('在行纪里记下去处').click();
  await whenState(s=>s.pinnedGoal===s.activePackages.find(p=>p.contentHash===first.hash)?.regionId,'玩家选择记下去处');
  await object(river.elder);await ask();
  await page.locator('#talk-lines').filter({hasText:first.name}).waitFor();
  await until(async()=>(await report()).inquiries[2]?.heardAt,'回来问路，当面听见已经就绪的消息');
  const destination=(await saved()).activePackages.find(p=>p.contentHash===first.hash).regionId;
  await (await revealReply(page,page.locator('[data-act="passage:'+destination+'"]'))).click();
  await whenState(s=>s.player.region===destination,'从指路人的同一场谈话走进刚问到的地方');
  await page.keyboard.press('Escape');
  await btn('设置').click();
  await page.locator('#dialog[data-view="settings"]').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('#dialog').waitFor({state:'hidden'});
  const localReady=attempts.find(a=>a.detail===first.hash);
  assert.ok(localReady,'首次就绪回执未被浏览器路由捕获 '+JSON.stringify({
    routed:attempts.map(a=>a.detail),received:(await report()).jobs.map(j=>[j.hash,j.times.clientReady]),
    pending:await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('riverside.ready.')).map(k=>localStorage.getItem(k)))
  }));
  const before=await report();assert.equal(before.jobs.find(j=>j.jobId===first.id).times.clientReady,null);
  withholdReady=false;
  await page.reload();await enterGame(page);
  const final=await until(async()=>{
    const r=await report(),j=r.jobs.find(j=>j.jobId===first.id);
    return j?.times.clientReady && j.firsthand?.kind==='region_entered' && r.inquiries.length===3 && r.play.screenTime?.pages.some(p=>p.closed) && r;
  },'重开后补报最初的就绪时刻');
  const j=final.jobs.find(j=>j.jobId===first.id),[walked,waited,after]=final.inquiries;
  assert.equal(j.source,'mock');
  assert.equal(j.planEvent.id,promise);assert.equal(j.trigger.id,promise);assert.ok(j.times.actionCommitted<=j.times.observationAccepted);
  assert.ok(j.times.observationAccepted<=j.times.planStarted);
  assert.equal(j.times.clientReady,localReady.at);
  assert.equal(attempts.filter(a=>a.detail===first.hash).at(-1).eventId,localReady.eventId);
  assert.ok(j.times.clientReady<=j.times.activated);
  assert.equal(walked.confirmedWaitMs,0);
  assert.ok(walked.otherActions.some(e=>e.kind==='clue_found'),'离开问路去量水尺的活动可单独核对');
  assert.ok(walked.untilAvailableMs>0);assert.equal(walked.heardAt,null);
  assert.deepEqual(waited.waits.map(w=>w.reason),['hidden','answer']);
  assert.ok(waited.confirmedWaitMs>0 && waited.confirmedWaitMs<=waited.untilAvailableMs);
  assert.ok(waited.heardAt>=j.times.activated);
  assert.equal(after.alreadyAvailable,true);assert.equal(after.untilAvailableMs,0);
  assert.equal(after.confirmedWaitMs,0);
  const screens=final.play.screenTime;
  assert.ok(screens.fieldMs>0 && screens.dialogueMs>0 && screens.menuMs>0);
  assert.equal(new Set(screens.pages.map(p=>p.pageId)).size,screens.pages.length);
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'news-play-report.json'),JSON.stringify(final,null,2));
  console.log(JSON.stringify({source:j.source,firstAction:j.trigger.kind,readyMs:j.actionToReadyMs,
    leftAndPlayed:walked.otherActions.map(e=>e.kind),waits:waited.waits,heard:waited.heardAt,destination,entered:j.firsthand.id,readyReceiptRestored:true,
    fieldMs:screens.fieldMs,dialogueMs:screens.dialogueMs,menuMs:screens.menuMs}));
}
