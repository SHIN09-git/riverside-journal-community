import assert from 'node:assert/strict';
import path from 'node:path';
import {readdir,readFile,writeFile} from 'node:fs/promises';
import {ROAD_LOOKOUT} from '../content/seed/regions.ts';
import {river} from '../content/seed/water-day.ts';
import {readPlayReport} from '../scripts/play-report.mjs';
import {enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';

export async function verifyTrails({page,btn,saved,whenState,travel,until,origin,art,temp,errors}) {
  const root=path.join(temp,'runtime'), reader=readPlayWorld(origin);
  const {object,dismiss,walk}=walker(page,saved,whenState,reader.world);
  async function toggleAuthor(paused) {
    await page.keyboard.press('Escape');
    if(!await page.locator('#delivery[open]').count()) await page.locator('#delivery summary').click();
    await btn(paused?'暂停主动开发':'恢复主动开发').click();
    await whenState(s=>s.directorPaused===paused,'设置作者');await btn('继续游戏').click();
  }
  async function use(place,command) {
    await object(place);await (await revealReply(page,page.locator('[data-act="water:'+command+'"]'))).click();await dismiss();
  }
  async function cross(via,to) {
    const s=await saved(),world=await reader.world(s);
    const exit=world.catalog.get(s.player.region).exits.find(e=>e.to===to && e.connectionId===via);
    assert.ok(exit);await page.locator('[data-exit="'+to+'"][data-tile="'+exit.x+','+exit.y+'"]').click();
    return whenState(w=>w.player.region===to,'从选中的路口走过去');
  }
  await toggleAuthor(true);
  await use(river.ruler,'measure');await use(river.gate,'mill');
  await travel('北路','road');await travel('河岸镇','town');await travel('林地','woods');
  await use(river.silt,'inspect-silt');await use(river.silt,'compare-silt');await use(river.woodsHigh,'survey');
  const start=await saved();assert.ok(start.waterDay.shipments.mill.deliveredBy);assert.equal(start.elderLead,undefined);
  assert.deepEqual(start.activePackages,[]);
  await page.keyboard.press('Escape');await btn('保存游戏').click();
  await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();await dismiss();

  async function fork() {
    const old=await saved();await page.keyboard.press('Escape');await btn('读取游戏').click();
    await page.locator('[data-act="load-manual"]').click();await btn('确认载入').click();
    const s=await whenState(w=>w.branchId!==old.branchId,'回到尚未走过两条路的林地存档');
    await enterGame(page);await toggleAuthor(false);
    assert.deepEqual(s.player,start.player);return {worldId:s.worldId,branchId:s.branchId};
  }
  async function exercise(via) {
    const ridge=via===river.ridgePath,target=await fork(),pageId=await page.evaluate(()=>performance.timeOrigin);
    const status=async()=>(await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json());
    const offers='**/api/packages?**',hold=r=>r.fulfill({json:[]});
    await page.route(offers,hold);
    const openedBy=ridge?start.waterDay.clues['north-track'].eventId:start.waterDay.allocationEvent;
    const dir=path.join(root,'observations',target.worldId,target.branchId);
    async function passages() {
      const files=(await readdir(dir)).filter(f=>f.startsWith('batch-'));
      const batches=await Promise.all(files.map(async f=>JSON.parse(await readFile(path.join(dir,f),'utf8')).events));
      return batches.flat().filter(e=>e.kind==='region_entered' && e.payload.connectionId===via).sort((a,b)=>a.eventSeq-b.eventSeq);
    }
    await cross(via,'road');const outbound=await until(async()=>(await passages())[0],'过路的行动送达后台');
    assert.deepEqual(outbound.causeEventIds,[openedBy]);
    assert.equal(outbound.payload.firstPassage,true,'开路后亲自走过的行动可用于续写');
    const job=await until(async()=>{
      const s=await status();if(s.latest?.stage==='failed') throw Error(s.latest.error);
      return s.recent.find(j=>j.stage==='published' && j.basis?.eventId===outbound.eventId);
    },'此次过路引出了后续');
    const question=page.locator('[data-act="news-ask:'+outbound.eventId+'"]');
    async function askAndLeave(person) {
      await object(person);await (await revealReply(page,question)).click();
      await page.getByText('我这里还没听到新消息。',{exact:true}).waitFor();
      assert.equal(await btn('在行纪里记下去处').count(),0);
      await btn('我先去别处看看').click();
    }
    if(!ridge) await askAndLeave(river.miller);
    await cross(via,'woods');
    if(!ridge) {
      await page.unroute(offers,hold);
      await whenState(s=>s.player.region==='woods' && s.activePackages.some(p=>p.contentHash===job.hash),'旅人回到林地后，北驿货台有了新动静');
      await askAndLeave(river.grower);
    }
    await cross(via,'road');
    const all=await until(async()=>{const p=await passages();return p.length===3 && p;},'三次通过都收到回执');
    assert.deepEqual(all.map(e=>!!e.payload.firstPassage),[true,false,false]);
    assert.equal((await status()).total,1);
    await object(river.miller);
    assert.ok(await question.count(),'当面告诉谷生自己走过哪条路，再打听本地的事');
    await (await revealReply(page,question)).click();
    if(ridge) {
      await btn('我在这里听回信').click();
      assert.ok(!(await saved()).activePackages.some(p=>p.contentHash===job.hash));
      await page.unroute(offers,hold);
    }
    await whenState(s=>s.activePackages.some(p=>p.contentHash===job.hash),'新场景或旧地变化在同页接入');
    await btn('在行纪里记下去处').waitFor();
    const directions=await page.locator('#dialog').innerText();
    assert.ok(directions.includes(ridge?'河谷望台':'北驿货台'));
    assert.equal(await page.locator('#dialog [data-act^="passage:"], #dialog [data-act^="refuse:"]').count(),0,'谷生指路时不能替望台或货台接受答复');
    await page.screenshot({path:path.join(art,ridge?'trail-ask-lookout.png':'trail-ask-freight.png')});
    await btn('在行纪里记下去处').click();
    const pack=await reader.load(job.hash),candidate=pack.descriptor.manifest.candidate;
    assert.equal((await saved()).pinnedGoal,pack.region.id);
    const inquiry=await until(async()=>(await readPlayReport(root,target)).inquiries.find(i=>i.subjectEventId===outbound.eventId && i.heardAt),'实际听到的问路答复');
    assert.equal(inquiry.localRegion,'road');assert.equal(inquiry.person,river.miller);assert.equal(inquiry.answeredBy,job.hash);assert.equal(inquiry.alreadyAvailable,!ridge);
    assert.deepEqual(inquiry.waits.map(w=>w.reason),ridge?['answer']:[]);
    assert.equal(inquiry.localAvailabilityBy.at,ridge?inquiry.heardAt:inquiry.askedAt);
    assert.equal(inquiry.untilAvailableMs,ridge?null:0);
    assert.ok(candidate.causeEventIds.includes(openedBy));assert.equal(candidate.provenance.mode,'mock');
    let elsewhere,firstVisit;
    if(!ridge) {
      const visits=(await readPlayReport(root,target)).inquiries;
      firstVisit=visits.find(i=>i.person===river.miller && i.id!==inquiry.id);
      elsewhere=visits.find(i=>i.person===river.grower);
      assert.equal(elsewhere.localRegion,'woods');assert.equal(elsewhere.answeredBy,null);
      assert.equal(firstVisit.answeredBy,job.hash,'回访同一人时有答复，可以核对上一次问的同一件事');
      assert.equal(firstVisit.heardAt,null);assert.equal(firstVisit.confirmedWaitMs,0);
      assert.equal(firstVisit.untilAvailableMs,null,'离开时无法看到当地最早可以回答的确切时刻');
      assert.deepEqual(firstVisit.localAvailabilityBy,{eventId:inquiry.id,at:inquiry.askedAt,contentHash:job.hash});
      assert.equal(elsewhere.localAvailabilityBy,null,'另一端的亲历不能作为林地有答复的证据');
      const crossings=visit=>visit.otherActions.filter(e=>e.kind==='region_entered').map(e=>e.id);
      assert.deepEqual(crossings(firstVisit),[all[1].eventId]);
      assert.deepEqual(crossings(elsewhere),[all[2].eventId]);
    }
    const at=ridge?ROAD_LOOKOUT:river.freight;
    if(ridge) {
      const place=(await reader.world(await saved())).catalog.locate(at).place;
      await walk(p=>Math.abs(p.x-place.x)+Math.abs(p.y-place.y)===1);
      await object(pack.descriptor.manifest.packageId+'/watcher');
    } else {
      await use(at,'barter-grain');await object(at);
      await page.getByText('新粮袋口换上了双股草绳，绳头系在货台的木钉上。',{exact:true}).waitFor();
    }
    await page.screenshot({path:path.join(art,ridge?'trail-lookout.png':'trail-freight.png')});await dismiss();
    if(ridge) await travel('河岸镇','town');
    const result=await whenState(s=>s.decisions?.[pack.region.id]?.length===(ridge?2:1),'在现场走完后续');
    if(ridge) {assert.deepEqual(result.decisions[pack.region.id],[0,0]);assert.deepEqual(result.player.bag,start.player.bag);assert.ok(result.visitors[pack.descriptor.manifest.packageId+'/watcher']);}
    else {assert.equal(result.player.bag.herb,start.player.bag.herb-1);assert.equal(result.player.bag.grain,start.player.bag.grain+2);}
    assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
    const report=await until(async()=>{const j=(await readPlayReport(root,target)).jobs.find(j=>j.hash===job.hash);return j?.outcomes.length===(ridge?2:1) && j;},'实际结果进入试玩记录');
    assert.equal(report.trigger.id,outbound.eventId);
    if(!ridge) {
      assert.ok(firstVisit.askedAt<report.times.activated && report.times.activated<=elsewhere.askedAt);
      assert.ok(elsewhere.askedAt<inquiry.askedAt && inquiry.askedAt<=inquiry.heardAt);
    }
    const repeats=(await passages()).slice(1);
    for(const j of (await readPlayReport(root,target)).jobs) {
      assert.ok(!j.trigger?.kind?.startsWith('news_') && j.trigger?.kind!=='goal_tracked');
      assert.ok(!repeats.some(e=>e.eventId===j.trigger?.id));
    }
    await page.route('**/api/packages?*',r=>r.abort());await page.route('**/packages/**',r=>r.abort());
    await page.reload();await enterGame(page);
    const restored=await saved();assert.deepEqual(restored.firstPassages,result.firstPassages);
    assert.equal(restored.firstPassages[via],outbound.eventId);
    assert.deepEqual(restored.decisions[pack.region.id],result.decisions[pack.region.id]);assert.deepEqual(restored.player.bag,result.player.bag);
    assert.deepEqual(restored.visitors,result.visitors);assert.deepEqual(restored.edits,result.edits);
    await page.unroute('**/packages/**');await page.unroute('**/api/packages?*');
    return {target,via,openedBy,outbound,returnIds:repeats.map(e=>e.eventId),inquiry,firstVisit,elsewhere,directions,followup:report,bag:result.player.bag,
      arrival:restored.player.region,decisions:restored.decisions[pack.region.id],firstPassages:restored.firstPassages,samePage:true,reopened:true};
  }
  const ridge=await exercise(river.ridgePath),canal=await exercise(river.oldCanal);assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'trail-choice.json'),JSON.stringify({source:'mock',build:start.buildId,viewport:page.viewportSize(),
    seed:start.branchId,ridge,canal,errors},null,2));
  console.log('从同一份林地存档上北坡或走旧渠，北驿分别有望风和换粮的后续，原路往返、同页接入及重开通过。');
}
