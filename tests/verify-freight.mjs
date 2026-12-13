import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {river} from '../content/seed/water-day.ts';
import {consignments} from '../src/contracts/water-day.ts';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayWorld} from './play-world.mjs';

export async function verifyFreight({page,btn,saved,whenState,travel,until,origin,art,temp,errors}) {
  const load=process.argv.includes('--carriers')?'carriers':'nursery', other=load==='carriers'?'nursery':'carriers';
  const keep=process.argv.includes('--keep'),fork=process.argv.includes('--fork');
  const prefix='freight-'+load+(keep?'-keep':'')+(fork?'-fork':'');
  const title=load==='nursery'?'苗圃药签上的空格':'脚夫留在渠边的绳套';
  const start=await saved();
  const reader=readPlayWorld(origin),{object,dismiss}=walker(page,saved,whenState,reader.world);
  const use=async(id,verb,side)=>{
    await object(id,side);await (await revealReply(page,page.locator('[data-act="water:'+verb+'"]'))).click();await dismiss();
  };
  await use(river.gate,'undecided');
  await travel('北路','road');
  await travel('河岸镇','town');
  await use(river.gate,'nursery');
  await travel('北路','road');
  await use(river.freight,'barter-grain');
  const earlierTrade=(await saved()).history.findLast(e=>e.text.includes('交 1 株草药，换 2 份粮食'));
  assert.ok(earlierTrade);
  let discardedReceipt;
  if(fork) {
    await page.keyboard.press('Escape');await btn('保存游戏').click();
    await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();await dismiss();
    await object(river.freight);await (await revealReply(page,'翻开到货簿')).click();
    await btn(consignments[other].name).click();await page.locator('[data-act="water:barter-herb:'+other+'"]').click();
    const played=await whenState(s=>s.player.bag.grain===1,'先走另一担药的路线');
    discardedReceipt=played.history.findLast(e=>e.text.includes('你从'+consignments[other].name+'兑了货')).eventId;
    await dismiss();
    await page.keyboard.press('Escape');await btn('读取游戏').click();await page.locator('[data-act="load-manual"]').click();
    await btn('确认载入').click();
    await whenState(s=>s.branchId!==start.branchId,'从北驿手动存档继续');await enterGame(page);
  }
  const before=await saved(),day=before.waterDay,lot=day.shipments[load];
  const pageId=await page.evaluate(()=>performance.timeOrigin);
  const target={worldId:before.worldId,branchId:before.branchId};
  const jobs=async()=>(await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json()).recent;
  assert.deepEqual(before.player.bag,{grain:2,herb:0});
  await object(river.freight);await (await revealReply(page,'翻开到货簿')).click();
  await btn(consignments[load].name).click();await page.getByRole('heading',{name:consignments[load].name,exact:true}).waitFor();
  assert.ok((await page.locator('#dialog-body').innerText()).includes(consignments[load].origin));
  assert.deepEqual((await saved()).player.bag,before.player.bag);
  await page.screenshot({path:path.join(art,prefix+'-slip.png')});
  await page.locator('[data-act="water:barter-herb:'+load+'"]').click();
  const after=await whenState(s=>s.waterDay.shipments[load].remaining===lot.remaining-1,'按货单实际扣账');
  assert.deepEqual(after.player.bag,{grain:1,herb:1});
  assert.equal(after.waterDay.shipments[other].remaining,day.shipments[other].remaining);
  const receipt=after.history.findLast(e=>e.text.includes('你从'+consignments[load].name+'兑了货'));
  assert.ok(receipt);
  await dismiss();
  const job=await until(async()=>{
    const recent=await jobs();
    const failed=recent.find(j=>j.stage==='failed' && j.triggerEventId===receipt.eventId);
    if(failed) throw Error(failed.error);
    return recent.find(j=>j.name===title && j.stage==='published' && j.hash);
  },'按这张单的出处接续 '+title,25000).catch(async error=>{
    const recent=await jobs();
    const diagnostics=await Promise.all(recent.map(async info=>{
      const savedJob=JSON.parse(await readFile(path.join(temp,'runtime','journeys',info.id,'state.json'),'utf8'));
      return {stage:savedJob.stage,name:savedJob.name,trigger:savedJob.request.activity.trigger,error:savedJob.error,
        attempts:savedJob.attempts?.map(a=>a.error)};
    }));
    throw Error(error.message+' '+JSON.stringify(diagnostics));
  });
  const pack=await reader.load(job.hash), candidate=pack.descriptor.manifest.candidate;
  assert.equal(candidate.provenance.mode,'mock');
  for(const id of [receipt.eventId,lot.deliveredBy,lot.orderedBy]) assert.ok(candidate.causeEventIds.includes(id),id);
  assert.ok(!candidate.causeEventIds.includes(day.shipments[other].orderedBy));
  const raw=JSON.parse(await readFile(path.join(temp,'runtime','journeys',job.id,'state.json'),'utf8')).request;
  assert.equal(raw.triggerEventId,receipt.eventId);
  assert.deepEqual(raw.responseEventIds,[receipt.eventId]);
  assert.ok(raw.publicOpportunities.length<3,'不能用超过默认可见机会数来接单');
  for(const id of [lot.deliveredBy,lot.orderedBy]) {
    const record=raw.relatedHistory.find(e=>e.id===id);
    if(record) assert.equal(record.relation,'cause');
    else assert.ok(raw.activity.causalEvents.some(e=>e.eventId===id),'本批事实或关联往事必须包含货源 '+id);
  }
  if(fork) {
    const earlier=raw.relatedHistory.find(e=>e.id===earlierTrade.eventId);
    assert.equal(earlier?.relation,'shared-target','作者应认出存档前在同一货台做过的另一笔交易');
    assert.equal(earlier.text,earlierTrade.text);
    assert.ok(!candidate.causeEventIds.includes(earlierTrade.eventId),'旧交易不能充当这担药的货源');
    assert.ok(!candidate.causeEventIds.includes(discardedReceipt));
    assert.ok(![...raw.relatedHistory.map(e=>e.id),...raw.activity.causalEvents.map(e=>e.eventId)].includes(discardedReceipt));
  }
  const event=raw.activity.causalEvents.find(e=>e.eventId===receipt.eventId);
  assert.deepEqual(event.causeEventIds,[lot.deliveredBy]);
  assert.equal(event.payload.selectedLoad,load);
  assert.equal(raw.activity.world.valley.deliveries.find(d=>d.load===load).remaining,after.waterDay.shipments[load].remaining);
  await whenState(s=>s.activePackages.some(r=>r.contentHash===job.hash),'后续已随原地图接入');
  await object(river.freight);
  const hint=pack.region.episode.moments[0].text;
  const atCounter=page.locator('#dialog-body').getByText(hint,{exact:false}).first();
  if(!await atCounter.isVisible())
    await (await revealReply(page,title)).click();
  await atCounter.waitFor();
  await dismiss();
  await travel('河岸镇','town');await travel('林地','woods');
  const option=load==='nursery' && keep?1:0;
  let place=river.log;
  if(load==='nursery') {
    await object(river.bed);
    await (await revealReply(page,page.locator('[data-act="event:'+pack.region.id+':sample:'+option+'"]'))).click();
    await dismiss();
    place=keep?river.bed:pack.descriptor.manifest.packageId+'/herb-clerk';
  } else {await use(river.log,'push',{x:16,y:12});await use(river.log,'push',{x:17,y:12});}
  const settled=await whenState(s=>s.decisions?.[pack.region.id]?.length===1,'在林地亲手完成后续');
  assert.deepEqual(settled.decisions[pack.region.id],[option]);
  if(load==='nursery') {
    assert.equal(settled.player.bag.herb,keep?1:0);
    assert.equal(!!settled.visitors?.[pack.descriptor.manifest.packageId+'/herb-clerk'],!keep);
  } else assert.ok(settled.waterDay.bridge);
  await object(place);
  const result=pack.region.episode.moments[0].choices[option].witness.text;
  await page.getByText(result,{exact:false}).first().waitFor();
  await page.screenshot({path:path.join(art,prefix+'-return.png')});await dismiss();
  assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
  await page.route('**/packages/**',r=>r.abort('internetdisconnected'));await page.reload();await enterGame(page);
  const reopened=await saved();assert.deepEqual(reopened.waterDay.shipments,settled.waterDay.shipments);
  assert.deepEqual(reopened.decisions,settled.decisions);assert.deepEqual(reopened.player.bag,settled.player.bag);assert.deepEqual(errors,[]);
  await writeFile(path.join(art,prefix+'.json'),JSON.stringify({source:'mock',buildId:start.buildId,viewport:page.viewportSize(),
    uiScalePercent:125,target,...(fork?{fromBranch:start.branchId,earlierTrade,discardedReceipt,
      authorHistory:raw.relatedHistory.map(e=>({id:e.id,kind:e.kind,relation:e.relation,text:e.text,causes:e.causes}))}:{}),
    pageId,load,shipment:lot,other:day.shipments[other],event,bagBefore:before.player.bag,bagAfter:after.player.bag,
    remaining:after.waterDay.shipments,follow:{title,hint,hash:job.hash,causes:candidate.causeEventIds,at:pack.region.episode.moments[0].at,
      option,place,result,bag:settled.player.bag},samePage:true,offlineReopened:true,errors},null,2));
  console.log(consignments[load].name+'实际兑付，原路回林地完成「'+title+'」，离线重开后账和后果一致。');
}
