import assert from 'node:assert/strict';
import path from 'node:path';
import {white,firstStops} from '../src/contracts/whitebriar.ts';
import {revealReply,writeFirstStop} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {writeFile} from 'node:fs/promises';

export async function verifyRecovery({page,btn,saved,whenState,until,origin,art,errors,mode,buildId,recovery}) {
  const initial=await saved(),target={worldId:initial.worldId,branchId:initial.branchId};
  const report={buildId,provider:mode,recovery,operator:'自动操作实际浏览器',testSave:'已开关存档',injectedState:true,
    faultAt:'作者写稿入口',startedAt:Date.now(),target,actions:[]};
  const status=async()=>await(await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json();
  const reader=readPlayWorld(origin),{object,dismiss}=walker(page,saved,whenState,reader.world);
  const leaveMenus=async()=>{
    while(await page.locator('dialog[open]').count()) {
      const view=await page.locator('dialog').getAttribute('data-view');await page.keyboard.press('Escape');
      await page.waitForFunction(old=>{const dialog=document.querySelector('dialog');return !dialog.open || dialog.dataset.view!==old;},view);
    }
  };
  const settings=async()=>{await page.keyboard.press('Escape');await btn('设置').click();await btn('世界生成进度').click();};
  try {
    await object(white.gate);await writeFirstStop(page,firstStops[0]);await dismiss();
    const stage={timeout:'timed_out',network:'failed',capability:'capability_gap',asset:'asset_gap'}[recovery];
    const failed=await until(async()=>{const job=(await status()).latest;return job?.stage===stage && job;},'实际收到指定的作者故障',30000);
    report.failedJob=failed.id;await settings();
    const before=await saved();
    if(recovery==='asset' || recovery==='capability') {
      await btn('先拟一份可行的路引').click();
      assert.equal((await saved()).whitebriar.destination.eventId,before.whitebriar.destination.eventId,'草稿尚未成为新意图');
      await btn('按这份路引生成').click();report.actions.push('查看可行路引并确认改向');await leaveMenus();
    } else if(recovery==='timeout') {
      await page.locator('[data-act="generation-extend"]').click();
      report.actions.push('明确追加有限制作时间，从原路引续写');await leaveMenus();
    } else {
      await btn('重试当前路引').click();report.actions.push('重试');await page.locator('dialog[open]').waitFor({state:'hidden'});
      if(recovery==='network') {
        await settings();
        await page.locator('#generation-intent').fill(firstStops[1]);
        await page.locator('[data-act="generation-change"]').click();await leaveMenus();report.actions.push('重试期间改走旧王道');
      }
    }
    if(recovery==='network') {
      await whenState(s=>s.whitebriar.destination?.words===firstStops[1],'确认切换的目标已保存');
    }
    const completed=await until(async()=>{const s=await saved();return s.activePackages[0] && s;},'恢复后实际接入游戏',48000);
    assert.equal(completed.worldId,initial.worldId);assert.equal(completed.branchId,initial.branchId);
    const ref=completed.activePackages[0];
    await object(white.gate);await (await revealReply(page,page.locator('[data-act="passage:'+ref.regionId+'"]'))).click();
    await whenState(s=>s.player.region===ref.regionId,'从关门进到恢复后的地图');
    report.hash=ref.contentHash;report.finalIntent=completed.whitebriar.destination.words;
    report.jobs=(await status()).recent.map(({id,stage,deliveryState})=>({id,stage,deliveryState}));
    assert.deepEqual(errors,[]);report.ok=true;
  } catch(error) {
    report.error=error.message;
    const jobs=await status().catch(()=>undefined),s=await saved().catch(()=>undefined);
    report.last={destination:s?.whitebriar?.destination,paused:s?.directorPaused,generation:s?.generationControl,
      jobs:jobs?.recent?.map(({id,stage,deliveryState,reason,error,triggerEventId})=>({id,stage,deliveryState,reason,error,triggerEventId})),
      latest:jobs?.latest,errors};
    throw error;
  }
  finally {report.endedAt=Date.now();await writeFile(path.join(art,'故障恢复.json'),JSON.stringify(report,null,2));}
}

export async function verifyGenerationSettings({page,btn,saved,whenState,until,origin,art,errors,mode}) {
  assert.equal(mode,'mock');
  const start=await saved();
  assert.equal(start.player.region,white.pass);
  const reader=readPlayWorld(origin),{object,dismiss}=walker(page,saved,whenState,reader.world);
  const query=new URLSearchParams({worldId:start.worldId,branchId:start.branchId});
  const director=new URL('/api/journey/director?'+query,origin);
  async function status() {
    const response=await fetch(director);
    assert.ok(response.ok);
    return response.json();
  }
  const waitForJob=(text,stage)=>until(async()=>(await status()).recent
    .find(job=>job.story?.detail===text && job.stage===stage),text+' '+stage,20000);
  const heading=page.locator('#generation-status');
  const intent=page.locator('#generation-intent');
  const openSettings=async()=>{
    await page.keyboard.press('Escape');
    await btn('设置').click();
    await btn('世界生成进度').click();
  };
  const custom='我想去大英帝国旅行';
  await object(white.gate);
  await writeFirstStop(page,custom);
  await waitForJob(custom,'capability_gap');
  const waybill=page.locator('#waybill-progress');
  if(!(await waybill.isVisible())) {await dismiss();await object(white.gate);}
  await waybill.filter({hasText:'当前作者无法生成这个去处'}).waitFor();
  assert.equal(await page.locator('[data-act^="passage:"]').count(),0);
  await dismiss();
  await openSettings();
  await heading.filter({hasText:'当前作者无法生成这个去处'}).waitFor();
  assert.equal(await page.locator('#generation-subject').innerText(),custom);

  await intent.fill(firstStops[0]);
  await btn('按这份路引生成').click();
  const stopped=await waitForJob(firstStops[0],'running');
  await heading.filter({hasText:'正在写作'}).waitFor();
  assert.match(await page.locator('#generation-time').innerText(),/已用.*秒.*预计/);
  assert.equal(await page.locator('#generation-meter').getAttribute('aria-valuetext'),'正在写作');
  await page.screenshot({path:path.join(art,'generation-settings-writing.png')});

  const typed='先看看要怎么走';
  await intent.fill(typed);
  await intent.focus();
  await intent.press('ArrowLeft');
  const focusState=()=>intent.evaluate(el=>[document.activeElement===el,el.value,el.selectionStart,el.selectionEnd]);
  const before=await focusState();
  assert.deepEqual(before,[true,typed,typed.length-1,typed.length-1]);
  const nextPoll=page.waitForResponse(r=>r.url().startsWith(director.origin+director.pathname+'?') && r.ok());
  await nextPoll;
  assert.deepEqual(await focusState(),before);
  await btn('停止当前生成').click();
  await heading.filter({hasText:'本次生成已停止'}).waitFor();
  await waitForJob(firstStops[0],'cancelled');
  assert.equal((await saved()).directorPaused,true);

  await intent.fill(firstStops[0]);
  await btn('按这份路引生成').click();
  const redirected=await waitForJob(firstStops[0],'running');
  assert.notEqual(redirected.id,stopped.id);
  await intent.fill(firstStops[1]);
  await btn('停止当前生成并改去这里').click();
  await waitForJob(firstStops[1],'running');
  await waitForJob(firstStops[1],'published');
  await btn('返回设置').click();
  await btn('返回菜单').click();
  await btn('继续游戏').click();
  const state=await whenState(s=>s.activePackages.find(p=>p.anchorId===white.gate),'新的首站接入');
  const first=state.activePackages.filter(p=>p.anchorId===white.gate);
  assert.equal(first.length,1);
  const pack=await reader.load(first[0].contentHash);
  assert.equal(pack.region.name,'旧王道');
  assert.match(pack.region.note,/车辙/);
  assert.ok(pack.descriptor.manifest.candidate.causeEventIds.includes(state.whitebriar.destination.eventId));
  const finalJobs=(await status()).recent;
  assert.equal(finalJobs.find(j=>j.id===stopped.id).stage,'cancelled');
  assert.ok(['cancelled','superseded'].includes(finalJobs.find(j=>j.id===redirected.id).stage));
  await object(white.gate);
  const entry=page.locator('[data-act="passage:'+first[0].regionId+'"]');
  await (await revealReply(page,entry)).click();
  await whenState(s=>s.player.region===first[0].regionId,'从断旗关踏入新地点');
  await page.waitForTimeout(240); // Let the gate-crossing flash finish before capturing the map.
  await page.locator('#float-note:not(.visible)').waitFor({state:'attached'});
  await page.screenshot({path:path.join(art,'generation-settings-arrival.png')});
  assert.deepEqual(errors,[]);
  console.log('设置验收通过：不支持的去处、写作进度、输入焦点、停止与改道、新地点接入。');
}
