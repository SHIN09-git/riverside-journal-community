import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {river} from '../content/seed/water-day.ts';
import {readPlayReport} from '../scripts/play-report.mjs';
import {enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';

export async function verifyIndependentAction({page,btn,saved,whenState,travel,until,origin,art,temp,errors}) {
  const start=await saved(),target={worldId:start.worldId,branchId:start.branchId};
  const root=path.join(temp,'runtime'),reader=readPlayWorld(origin);
  const {object,dismiss}=walker(page,saved,whenState,reader.world);
  const pageId=await page.evaluate(()=>performance.timeOrigin);
  const status=async subject=>(await fetch(origin+'/api/journey/director?'+new URLSearchParams({...target,...(subject && {subject})}))).json();
  const report=()=>readPlayReport(root,target);
  async function use(place,verb) {
    await object(place);await (await revealReply(page,page.locator('[data-act="water:'+verb+'"]'))).click();await dismiss();
  }
  await page.keyboard.press('e');await btn('我去芦湾找药船').click();
  await page.locator('#dialog').waitFor({state:'hidden'});
  const settled=await whenState(s=>s.activePackages.length===1,'井边的约定已接入');
  const first=settled.activePackages[0],promise=settled.intentEvents[river.elder];
  await page.context().setOffline(true);
  let offline,refusal;
  try {
    await use(river.ruler,'measure');await use(river.gate,'nursery');
    await object(river.elder);
    await (await revealReply(page,page.locator('[data-act="news-ask:'+promise+'"]'))).click();
    await btn('在手记里记下去处').waitFor();
    await (await revealReply(page,page.locator('[data-act="refuse:'+first.regionId+':water"]'))).click();
    offline=await whenState(s=>Object.values(s.experienceLedger ?? {}).some(e=>e.state==='declined'),'当面谢绝芦湾的事');
    refusal=Object.values(offline.experienceLedger).find(e=>e.contentHash===first.contentHash && e.state==='declined').eventId;
    assert.equal(offline.waterDay.allocation,'nursery');assert.equal((await status()).total,1);
  } finally {await page.context().setOffline(false);}
  // The refusal remains readable. The next delivery can enter the world after it closes.
  await dismiss();
  const water=offline.waterDay.allocationEvent;
  const installed=await whenState(s=>s.activePackages.length===2,'重连后按另一件已做的事继续');
  const next=installed.activePackages[1],pack=await reader.load(next.contentHash),job=(await status()).recent.find(j=>j.hash===next.contentHash);
  assert.equal(job.triggerEventId,water);assert.equal(job.basis.eventId,water);
  const request=JSON.parse(await readFile(path.join(root,'journeys',job.id,'state.json'),'utf8')).request;
  assert.equal(request.chainDepth,1);assert.equal(request.chainRoot,water);
  assert.ok(request.activity.causalEvents.some(e=>e.eventId===refusal));
  assert.deepEqual(request.activity.clues.map(c=>c.eventId),[water]);
  assert.ok(pack.region.causeEventIds.includes(water));assert.ok(!pack.region.causeEventIds.includes(refusal));
  assert.equal(pack.region.episode.moments[0].at,river.bed+'#make-balm');

  await travel('林地','woods');await object(river.grower);
  await (await revealReply(page,page.locator('[data-act="news-ask:'+water+'"]'))).click();
  await btn('在手记里记下去处').waitFor();
  const directions=await page.locator('#dialog').innerText();
  assert.ok(directions.includes('苗床'));
  const suggested=await page.locator('#quest h2').innerText();
  assert.equal(installed.pinnedGoal,start.pinnedGoal);
  assert.equal(suggested,pack.region.name,'放下芦湾后，未钉住的手记目标应显示仍能做的事');
  await page.screenshot({path:path.join(art,'independent-salve.png')});
  await btn('在手记里记下去处').click();
  await use(river.bed,'make-balm');
  const done=await whenState(s=>s.decisions?.[next.regionId]?.length===1,'研药后畦牌留下了新的记号');
  assert.equal(done.waterDay.provisions.balm,1);
  assert.equal(done.player.bag.herb,offline.player.bag.herb-1);
  const final=await until(async()=>{
    const r=await report();return r.jobs.find(j=>j.hash===next.contentHash)?.outcomes.length && r;
  },'分水、问路、研药的回执齐全');
  const delivery=final.jobs.find(j=>j.hash===next.contentHash),outcome=delivery.outcomes[0].id;
  assert.equal(delivery.firsthand.kind,'provisions_made');
  assert.equal(final.inquiries.find(i=>i.subjectEventId===water)?.answeredBy,next.contentHash);
  assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
  await page.reload();await enterGame(page);
  const restored=await saved(),after=await status(outcome);
  assert.deepEqual(restored.decisions,done.decisions);assert.deepEqual(restored.activePackages,done.activePackages);
  assert.deepEqual(restored.waterDay.provisions,done.waterDay.provisions);
  assert.ok(Object.values(restored.experienceLedger).some(e=>e.eventId===refusal && e.state==='declined'));
  // Measuring the gauge was another player action before going back online. It can
  // open an independent lead. Reloading, refusal and the depth-limited outcome cannot.
  const roots=(await report()).jobs.map(j=>j.causes[0]?.id);
  const measured=offline.waterDay.clues['town-mark'].eventId;
  assert.deepEqual(new Set(roots),new Set(after.total===2?[promise,water]:[promise,water,measured]));
  assert.equal(roots.length,new Set(roots).size);
  assert.equal(after.total,roots.length);assert.equal(after.pendingSubjectEventId,undefined);
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'independent-action.json'),JSON.stringify({build:final.build,target,source:delivery.source,authorCalls:final.cost.calls,
    pageId,viewport:page.viewportSize(),chainDepthLimit:1,water,refusal,clues:request.activity.clues,
    observations:request.activity.causalEvents.map(e=>({id:e.eventId,kind:e.kind,seq:e.eventSeq})),
    directions,suggested,delivery,inquiries:final.inquiries,herbsBefore:offline.player.bag.herb,herbsAfter:done.player.bag.herb,
    provisions:restored.waterDay.provisions,published:after.total,samePage:true,reopened:true,errors},null,2));
  console.log('同页断线时先给苗圃放水，再谢绝芦湾。重连后何青指出苗床，研药和原来的谢绝均已存档。');
}
