import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {river} from '../content/seed/water-day.ts';
import {clickTile,enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';

export async function verifyMill({page,btn,saved,whenState,travel,until,origin,art,errors}) {
  const start=await saved(),reader=readPlayWorld(origin);
  const {object,dismiss}=walker(page,saved,whenState,reader.world);
  const query=new URLSearchParams({worldId:start.worldId,branchId:start.branchId});
  const received=new Map();
  page.on('response',async response=>{
    if(!response.ok() || !response.url().endsWith('/api/journey/actions')) return;
    try {
      const ack=await response.json(),ids=new Set([...ack.acceptedEventIds,...ack.duplicateEventIds]);
      for(const event of response.request().postDataJSON().events ?? []) if(ids.has(event.eventId)) received.set(event.eventId,event);
    } catch { /* Reloading can interrupt a heartbeat. */ }
  });
  async function delivered(name) {
    const jobs=async()=>(await (await fetch(origin+'/api/journey/director?'+query)).json()).recent;
    const job=await until(async()=>(await jobs()).find(j=>j.name===name && j.hash),name,25000)
      .catch(async err=>{throw Error(err.message+' '+JSON.stringify((await jobs()).map(j=>[j.name,j.stage,j.error])));});
    assert.equal(job.stage,'published','收到下载标识时地图应已发布');
    const pack=await reader.load(job.hash);
    assert.equal(pack.descriptor.manifest.candidate.provenance.mode,'mock');
    await whenState(s=>s.activePackages.some(p=>p.contentHash===job.hash),'玩家收到'+name);
    return pack;
  }
  const pick=async label=>{await (await revealReply(page,label)).click();await dismiss();};
  const atMill=async label=>{await object(river.mill);await pick(label);};
  const bakeButton=async()=>revealReply(page,page.locator('[data-act="water:bake"]'));
  const pageId=await page.evaluate(()=>performance.timeOrigin);
  await page.keyboard.press('e');
  await page.getByLabel('我有自己的打算').fill('我想看看磨轮的木销，请谷生带我去听听轮轴。');
  await btn('告诉婆婆').click();await dismiss();
  const first=await delivered('磨轮的松销');
  await object(river.gate);await pick('把闸杆扳向磨坊');
  await atMill('打入木楔，让磨轮停下');
  const stopped=await whenState(s=>s.edits?.services[river.mill]?.open===false,'磨轮停工');
  assert.deepEqual(stopped.decisions[first.region.id],[0,0]);
  const stopId=stopped.edits.services[river.mill].eventId;
  const second=await delivered('磨坊的第一炉'),id=second.region.id,candidate=second.descriptor.manifest.candidate;
  assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
  assert.ok(candidate.causeEventIds.includes(stopId));
  assert.ok(candidate.requiredCapabilities.includes('field-work/v2'));
  assert.ok(candidate.readPredicates.some(p=>p.kind==='service' && p.serviceId===river.mill && !p.open));
  assert.ok(candidate.readPredicates.some(p=>p.kind==='work-available' && p.workId===river.mill+'#bake' && p.afterOpening));
  assert.ok(!candidate.readPredicates.some(p=>p.kind==='service' && p.serviceId===river.mill && p.open));
  await page.keyboard.press('Escape');await btn('保存游戏').click();
  await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();await dismiss();

  await atMill('让轮子继续歇着');
  const declined=await whenState(s=>s.decisions?.[id]?.[0]===1,'保留停工');
  assert.equal(declined.edits.services[river.mill].eventId,stopId);
  await object(river.mill);assert.ok(await (await bakeButton()).isDisabled());await dismiss();
  await page.keyboard.press('Escape');await btn('读取游戏').click();
  await page.locator('[data-act="load-manual"]').click();await btn('确认载入').click();
  const fork=await whenState(s=>s.branchId!==start.branchId,'重回作决定前的存档');await enterGame(page);
  assert.equal(fork.decisions?.[id],undefined);
  await atMill('换销拔楔，试磨一炉');
  const repaired=await whenState(s=>s.edits.services[river.mill].open,'换销后磨轮复工');
  assert.deepEqual(repaired.decisions[id],[0]);assert.equal(repaired.player.bag.grain,0);
  await object(river.mill);assert.equal(await page.locator('[data-act^="refuse:"]:focus').count(),0);
  assert.ok(await (await bakeButton()).isDisabled());await dismiss();
  await travel('林地','woods');await clickTile(page,6,10);
  await whenState(s=>s.player.bag.grain===1,'亲手采一份野麦');await travel('河岸镇','town');
  await object(river.mill);const bake=await bakeButton();assert.ok(await bake.isEnabled());
  assert.equal(await page.locator('#quest h2').innerText(),second.region.name);
  // Reading the result must not put a refusal ahead of the available work.
  for(let i=0;i<10 && !await bake.evaluate(el=>el===document.activeElement);i++) {
    assert.equal(await page.locator('[data-act^="refuse:"]:focus').count(),0);
    await page.keyboard.press('Tab');
  }
  assert.equal(await page.locator(':focus').getAttribute('data-act'),'water:bake');
  await page.screenshot({path:path.join(art,'mill-first-batch.png')});
  await page.keyboard.press('Enter');await dismiss();
  const done=await whenState(s=>s.decisions?.[id]?.length===2,'试磨出炉');
  assert.equal(done.player.bag.grain,0);assert.equal(done.waterDay.provisions.cake,2);
  assert.equal(done.edits.services[river.mill].open,false);
  const finishId=done.edits.services[river.mill].eventId;
  const finish=await until(()=>received.get(finishId),'出炉结果已送达作者');
  const proof=finish.causeEventIds.map(ref=>received.get(ref)).find(e=>e?.kind==='provisions_made');
  assert.deepEqual(proof?.causeEventIds,[repaired.edits.services[river.mill].eventId]);
  await page.reload();await enterGame(page);
  const restored=await saved();assert.deepEqual(restored.decisions[id],[0,0]);
  assert.equal(restored.waterDay.provisions.cake,2);assert.deepEqual(restored.edits.services,done.edits.services);
  await object(river.miller);
  const testimony=second.region.episode.moments[1].choices[0].witness.text;
  await page.getByText(testimony,{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'mill-first-batch.json'),JSON.stringify({
    source:'mock',build:restored.buildId,viewport:page.viewportSize(),scale:125,firstPageDeliveries:[first.region.name,second.region.name],
    stopId,repairCandidate:{causeEventIds:candidate.causeEventIds,reads:candidate.readPredicates.filter(p=>['service','work-available'].includes(p.kind))},
    keptClosed:{branch:declined.branchId,choices:declined.decisions[id],wheel:declined.edits.services[river.mill]},
    resumed:{branch:restored.branchId,repair:repaired.edits.services[river.mill].eventId,grainAfterHarvest:1,baked:proof.eventId,
      bakeCauses:proof.causeEventIds,finish:finishId,finishCauses:finish.causeEventIds,choices:restored.decisions[id],
      grain:restored.player.bag.grain,cakes:restored.waterDay.provisions.cake,open:restored.edits.services[river.mill].open,testimony},errors
  },null,2));
  console.log('在桌面同页收到停轮与试磨两段内容。留楔仍停工，读档拔楔后，林地采的一份野麦做成两张饼。');
}
