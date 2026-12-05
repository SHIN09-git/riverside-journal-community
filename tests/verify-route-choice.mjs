import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayWorld} from './play-world.mjs';
import {readPlayReport} from '../scripts/play-report.mjs';
import {river} from '../content/seed/water-day.ts';

export async function verifyRouteChoice({page,btn,saved,whenState,travel,until,origin,art,temp,errors}) {
  const reader=readPlayWorld(origin),{object,dismiss}=walker(page,saved,whenState,reader.world);
  const root=path.join(temp,'runtime');
  const firstPage=await page.evaluate(()=>performance.timeOrigin);
  await page.keyboard.press('e');
  await page.getByLabel('我有自己的打算').fill('我想从林地登上分岔岭，看南坡去苗床、北坡下驿站，两边的人各在做什么。');
  await btn('告诉婆婆').click();await dismiss();
  const first=await whenState(s=>s.activePackages.length>0,'从婆婆的约定接入分岔岭');
  const ref=first.activePackages[0],ridge=await reader.load(ref.contentHash),id=ref.regionId;
  assert.equal(ridge.region.name,'分岔岭');
  assert.equal(ridge.descriptor.manifest.candidate.provenance.mode,'mock');
  assert.ok(ridge.descriptor.manifest.candidate.requiredCapabilities.includes('route-choice/v1'));
  await travel('林地','woods');
  assert.equal((await saved()).decisions?.[id],undefined);
  await travel('分岔岭',id);
  const start=await saved();
  assert.equal(start.decisions?.[id],undefined);
  const ridgeHud=await page.locator('#quest').innerText();
  for(const choice of ridge.region.episode.moments[0].choices) assert.ok(ridgeHud.includes(choice.label));
  await page.keyboard.press('m');await page.locator('[data-act="map-node:'+id+'"]').click();
  await page.screenshot({path:path.join(art,'route-choice-map.png')});await dismiss();
  await page.keyboard.press('Escape');await btn('保存游戏').click();
  await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();await dismiss();
  async function exercise(option) {
    const forest=option===0,dest=forest?'woods':'road',at=forest?river.bed:river.freight;
    const from=await saved(),pageId=await page.evaluate(()=>performance.timeOrigin);
    assert.equal(from.player.region,id);assert.equal(from.decisions?.[id],undefined);
    await travel(forest?'林地':'北路',dest);
    const arrival=await whenState(s=>s.decisions?.[id]?.length===1,'按实际离开的路口结算');
    assert.deepEqual(arrival.decisions[id],[option]);assert.deepEqual(arrival.player.bag,start.player.bag);
    assert.equal(!!arrival.visitors?.[ridge.descriptor.manifest.packageId+'/cord-maker'],!forest);
    assert.equal(!!arrival.edits?.services[river.bed]?.open,forest);
    const marker=forest?arrival.edits.services[river.bed]:arrival.edits.evidence[id+'/rope'];
    const target={worldId:arrival.worldId,branchId:arrival.branchId};
    const report=await until(async()=>{
      const r=await readPlayReport(root,target);
      return r.jobs.find(j=>j.hash!==ref.contentHash && j.times.activated && j.causes.some(e=>e.id===marker.eventId));
    },'下一段引用了这条路引起的变化');
    const follow=await reader.load(report.hash);
    const name=forest?'炉边的第一盒药':'货台上的新绳结';
    assert.equal(follow.region.name,name);
    assert.equal(await page.locator('#quest h2').innerText(),name);
    assert.ok(follow.descriptor.manifest.candidate.requiredPackageHashes.includes(ref.contentHash));
    assert.equal(follow.region.episode.moments[0].at,at+(forest?'#make-balm':'#barter-grain'));
    let reply;
    if(!forest) {
      await travel('河岸镇','town');await object(river.elder);
      await (await revealReply(page,'婆婆，上次托您打听的事有消息吗？')).click();
      const answer=page.locator('#talk-lines').filter({hasText:name});
      await answer.waitFor();assert.match(await answer.innerText(),/北驿货台/);
      await page.screenshot({path:path.join(art,'route-choice-elder.png')});
      reply=await until(async()=>{
        const r=await readPlayReport(root,target);
        return r.inquiries.find(ask=>ask.subjectEventId===start.intentEvents[river.elder] && ask.heardAt);
      },'沿当初的口信问到尚未完成的北坡后续');
      assert.equal(reply.answeredBy,report.hash);
      await dismiss();await travel('北路','road');
    }
    await object(at);
    const action=page.locator('[data-act="water:'+(forest?'make-balm':'barter-grain')+'"]');
    await (await revealReply(page,action)).click();
    await whenState(s=>s.decisions?.[follow.region.id]?.length===1,'实际制膏或兑货才完成后续');
    await page.screenshot({path:path.join(art,'route-choice-'+dest+'.png')});await dismiss();
    const done=await saved();
    assert.equal(done.player.bag.herb,from.player.bag.herb-1);
    if(forest) assert.equal(done.waterDay.provisions.balm,1);
    else assert.equal(done.player.bag.grain,from.player.bag.grain+2);
    assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
    const dir=path.join(root,'observations',target.worldId,target.branchId);
    const events=(await Promise.all((await readdir(dir)).filter(n=>n.startsWith('batch-')).map(async f=>
      JSON.parse(await readFile(path.join(dir,f),'utf8')).events))).flat();
    const outcome=events.find(e=>e.eventId===marker.eventId);
    const crossing=events.find(e=>e.eventId===outcome.causeEventIds[0]);
    assert.equal(outcome.payload.option,option);assert.equal(crossing.payload.connectionId,id+(forest?'/road-a':'/road-b'));
    assert.equal(crossing.payload.from,id);assert.equal(crossing.payload.to,dest);
    assert.ok(report.causes.some(e=>e.id===crossing.eventId));
    const settled=await until(async()=>{
      const r=await readPlayReport(root,target);
      return r.jobs.find(j=>j.hash===report.hash && j.outcomes.length);
    },'后续的真实操作回执已收下');
    return {target,pageId,option,crossing,outcome,follow:settled,reply,bag:done.player.bag,provisions:done.waterDay.provisions};
  }
  const forest=await exercise(0);
  assert.equal(forest.pageId,firstPage);
  await page.keyboard.press('Escape');await btn('读取游戏').click();await page.locator('[data-act="load-manual"]').click();
  await btn('确认载入').click();
  await whenState(s=>s.branchId!==start.branchId,'载入岭上存档，另走北坡');await enterGame(page);
  const fork=await saved();
  assert.equal(fork.activePackages[0].contentHash,ref.contentHash);assert.deepEqual(fork.player,start.player);
  const road=await exercise(1);
  await page.reload();await enterGame(page);
  const reopened=await saved();
  assert.deepEqual(reopened.decisions[id],[1]);assert.deepEqual(reopened.player.bag,road.bag);
  assert.equal(reopened.edits.evidence[id+'/rope'].eventId,road.outcome.eventId);
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'route-choice.json'),JSON.stringify({source:'mock',buildId:start.buildId,viewport:page.viewportSize(),
    uiScalePercent:125,firstPage,firstPackage:ref.contentHash,departures:ridge.region.episode.moments[0],forest,road,reopened:true,errors},null,2));
  console.log('同一座岭的南坡和北坡各自接入后续，实际制膏、兑货和重开通过。');
}
