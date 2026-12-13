import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';

async function pageListeners(page) {
  const devtools=await page.context().newCDPSession(page),counts={};
  const kinds=['keydown','keyup','online','offline','focus','blur','visibilitychange','pagehide'];
  try {
    for(const scope of ['window','document']) {
      const {result}=await devtools.send('Runtime.evaluate',{expression:scope,objectGroup:'valley-listeners'});
      const {listeners}=await devtools.send('DOMDebugger.getEventListeners',{objectId:result.objectId});
      counts[scope]=Object.fromEntries(kinds.map(k=>[k,listeners.filter(l=>l.type===k).length]));
    }
    return counts;
  } finally {await devtools.send('Runtime.releaseObjectGroup',{objectGroup:'valley-listeners'});await devtools.detach();}
}

export async function verifyWithdrawals({surface,profile,btn,saved,until,origin,art,errors}) {
  const cases=[];
  for(const wins of ['declined','activated']) {
    if(cases.length) await profile('offline-activation');
    const {page,ctx}=surface();
    const s=await saved(), target={worldId:s.worldId,branchId:s.branchId};
    const status=async()=>(await(await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json()).latest;
    await page.keyboard.press('e'); await btn('我去芦湾找药船').click();
    await until(async()=>(await status())?.stage==='running','作者已开始');
    await page.keyboard.press('Escape');
    const job=await until(async()=>{const j=await status();if(j?.error)throw Error(j.error);return j?.stage==='published' && j;},'投递');
    await until(async()=>(await page.locator('#delivery-status').getAttribute('data-stage')).split(' ').includes('staged'),'浏览器已下载并预载');
    const desc=origin+'/packages/'+job.hash+'/descriptor.json';
    const bytes=await(await fetch(desc)).text();
    assert.equal((await saved()).activePackages.length,0);
    await ctx.setOffline(true);
    const cancel=async()=>(await(await fetch(origin+'/api/journey/cancel',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...target,jobId:job.id})})).json()).deliveryState;
    assert.equal(await cancel(),'cancel_pending_client_ack');
    if(wins==='activated') {
      await page.keyboard.press('Escape');
      await until(async()=>(await saved()).activePackages.some(r=>r.contentHash===job.hash),'离线接入已下载的包');
      assert.equal(await cancel(),'cancel_pending_client_ack');
    }
    await ctx.setOffline(false);
    const final=wins==='activated' ? 'already_activated' : 'declined';
    await until(async()=>(await status())?.deliveryState===final,'世界回执');
    assert.equal(await cancel(),final);
    if(wins==='declined') await page.keyboard.press('Escape');
    const before=await saved();
    assert.equal(before.offerDecisions[job.hash].decision,wins);
    assert.equal(before.activePackages.length,wins==='activated' ? 1 : 0);
    assert.equal(await(await fetch(desc)).text(),bytes);
    await page.reload(); await enterGame(page);
    assert.deepEqual((await saved()).offerDecisions,before.offerDecisions);
    cases.push({offerId:job.hash,queued:'staged',offline:'cancel_pending_client_ack',reconnected:final,
      decision:before.offerDecisions[job.hash],activePackages:before.activePackages.length,reopened:true});
  }
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'v02-b-offline-offers.json'),JSON.stringify({source:'mock',cases,errors},null,2));
  console.log(JSON.stringify(cases.map(x=>[x.offline,x.reconnected])));
}

export async function verifyCascade({page,btn,saved,tile,travel,until,whenState,origin,art,temp,errors}) {
  const initial = await saved(), target = {worldId:initial.worldId,branchId:initial.branchId};
  const timeOrigin = await page.evaluate(()=>performance.timeOrigin);
  const initialListeners=await pageListeners(page);
  const tileSize=()=>page.locator('#field').evaluate(el=>parseFloat(el.style.getPropertyValue('--tile-size')));
  const initialTile=await tileSize();assert.ok(Number.isInteger(initialTile/16));
  const jobs = async () => (await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json()).recent;
  const waitJob = async (matches,stage) => until(async()=>{
    const j=(await jobs()).find(matches);
    if (j && ['timed_out','failed'].includes(j.stage)) throw Error(j.error);
    return j?.stage===stage && j;
  },'等待作者 '+stage,30000);
  const gate = async (ref,stage) => until(async()=>(await jobs()).find(j=>j.hash===ref.contentHash)?.deliveryState===stage,'投递回执');
  const records = [];
  async function installed(job,after,kind) {
    const state=await whenState(s=>s.activePackages.some(r=>r.contentHash===job.hash),'这一段写入存档');
    const ref=state.activePackages.find(r=>r.contentHash===job.hash);
    const descriptor=await (await fetch(origin+'/packages/'+job.hash+'/descriptor.json')).json();
    const c=descriptor.manifest.candidate;
    const persisted=JSON.parse(await readFile(path.join(temp,'runtime','journeys',job.id,'state.json'),'utf8'));
    const fresh=persisted.request.activity.causalEvents.filter(e=>e.eventSeq>after && e.origin==='player' &&
      e.kind===kind && c.causeEventIds.includes(e.eventId));
    assert.ok(fresh.length,'这一段实际引用上一段接入后玩家做过的事：'+JSON.stringify(c.causeEventIds));
    assert.equal(c.jobId,job.id); assert.equal(c.provenance.mode,'mock');
    const seq = state.history.find(e=>e.text===job.arrival && e.origin==='world')?.seq;
    assert.ok(seq);
    records.push({name:job.name,hash:job.hash,activationSeq:seq,cause:fresh[0],predicates:c.readPredicates,signature:c.novelty,
      source:c.provenance.mode,residentAreas:c.affectedRegionIds,at:Date.now()});
    return {ref,seq};
  }
  const {dismiss}=walker(page,saved,whenState);
  let withhold = true;
  await page.route('**/api/offers/decision',route=>withhold ? route.abort() : route.continue());
  await page.keyboard.press('e');
  await btn('我去梯田找粮仓').click();
  const old=await waitJob(j=>j.story?.choice==='terraces','running');
  await page.keyboard.press('e');
  await (await revealReply(page,'婆婆，我改主意了')).click(); await btn('我去芦湾找药船').click();
  await waitJob(j=>j.id===old.id,'superseded');
  const surviving=await waitJob(j=>j.story?.choice==='reeds','published');
  const one=await installed(surviving,initial.eventSeq,'intent_expressed');
  assert.equal((await saved()).activePackages.length,1);
  const pending=await (await fetch(origin+'/api/journey/cancel',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...target,jobId:surviving.id})})).json();
  assert.equal(pending.deliveryState,'cancel_pending_client_ack');
  withhold=false;
  await gate(one.ref,'already_activated');
  await page.keyboard.press('e');
  await (await revealReply(page,'沿旧渠走进芦湾分水塘')).click();
  await whenState(s=>s.player.region===one.ref.regionId,'走入分水塘');
  await page.waitForFunction(()=>document.querySelector('#phaser canvas')?.getAttribute('aria-label')?.startsWith('芦湾分水塘游戏地图'));
  assert.equal(await tileSize(),initialTile,'进入不同尺寸的地图也保持同一角色倍率');
  await tile(12,7);
  await (await revealReply(page,'把水引入苗圃')).click(); await dismiss();
  const second=await waitJob(j=>j.basis?.text.includes('水进了苗圃'),'published');
  const two=await installed(second,one.seq,'choice_committed');
  await tile(8,7);
  await whenState(s=>s.decisions?.[one.ref.regionId]?.length===2,'实际踏上新桥');
  const third=await waitJob(j=>j.basis?.text.includes('从新桥走到了苗圃'),'published');
  const three=await installed(third,two.seq,'landmark_reached');
  assert.equal(new Set(records.map(r=>r.hash)).size,3);
  assert.equal(new Set(records.map(r=>r.signature.structure)).size,3);
  await travel('河岸镇','town');
  await tile(26,15);
  await (await revealReply(page,'替行人指路')).click(); await dismiss();
  await whenState(s=>s.decisions?.[three.ref.regionId]?.length===1,'陶叔收到了新桥的走法');
  await travel('林地','woods'); await tile(3,10);
  const sign=page.getByRole('dialog',{name:'林地木牌'}).getByText('去苗圃的人，请沿新桥直走。',{exact:true});
  const readSign=async()=>{
    const more=page.locator('[data-act="reading-next"]');
    await sign.or(more).first().waitFor();
    while(!await sign.isVisible() && await more.isVisible()) await more.click();
    await sign.waitFor();
  };
  await readSign();
  await whenState(s=>Object.keys(s.readTopics ?? {}).some(k=>k.startsWith(three.ref.contentHash+'|')),'看见写在原地的新路签');
  await dismiss();await tile(3,10);
  assert.equal(await sign.isVisible(),false,'已读路签不能遮住尚未回答的事情');
  await (await revealReply(page,'这件事我不参与')).click();
  const refused = await whenState(s=>Object.values(s.experienceLedger??{}).some(e=>e.contentHash===two.ref.contentHash && e.state==='declined'),'当面谢绝留种');
  const herb = refused.player.bag.herb;
  await tile(3,10);
  await (await revealReply(page,page.locator('[data-act^="topic:'+three.ref.contentHash+'|"]'))).click();
  await readSign();
  await page.screenshot({path:path.join(art,'v02-b-old-sign.png')});
  const final=await saved(), log=Object.values(final.experienceLedger);
  assert.equal(final.player.bag.herb,herb);
  assert.ok(!final.decisions?.[two.ref.regionId]);
  assert.ok(log.some(e=>e.contentHash===one.ref.contentHash && e.state==='engaged'));
  assert.ok(log.some(e=>e.contentHash===three.ref.contentHash && e.state==='resolved'));
  assert.equal(await page.evaluate(()=>performance.timeOrigin),timeOrigin);
  const report={source:'mock',buildId:initial.buildId,timeOrigin,viewport:page.viewportSize(),
    superseded:{id:old.id,choice:'terraces'},offlineReceipt:[pending.deliveryState,'already_activated'],
    packages:records,experience:log.map(({contentHash,nodeId,eventId,state})=>({contentHash,nodeId,eventId,state})),
    oldSign:await sign.innerText(),refusedWithoutCharge:herb,errors};
  await dismiss();
  for(let i=0;i<3;i++) {
    await travel('河岸镇','town');await page.keyboard.press('m');await dismiss();
    await travel('北路','road');await page.keyboard.press('i');await dismiss();
    await travel('河岸镇','town');await travel('林地','woods');
  }
  const listeners=await pageListeners(page);
  assert.deepEqual(listeners,initialListeners,'三段内容及十二次换图后，全局按键、联网及页面监听没有增加');
  assert.equal(timeOrigin,await page.evaluate(()=>performance.timeOrigin));
  const revisited=await saved();assert.ok(revisited.gameTick>0,'机关出现前也记录实际游玩时间');
  assert.deepEqual(revisited.decisions,final.decisions);
  report.revisits={crossings:12,gameTick:revisited.gameTick,listeners};
  await page.reload(); await enterGame(page);
  const restored=await saved();
  assert.deepEqual(restored.decisions,final.decisions);
  assert.deepEqual(restored.activePackages,revisited.activePackages);
  assert.deepEqual(restored.readTopics,revisited.readTopics);
  assert.ok(!Object.values(restored.experienceLedger).some(e=>e.contentHash===two.ref.contentHash && e.state==='resolved'));
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'v02-b-cascade.json'),JSON.stringify({...report,reopened:true},null,2));
  console.log(JSON.stringify({source:'mock',stages:records.map(r=>[r.name,r.cause.kind]),oldSign:report.oldSign,samePage:true,reopened:true}));
}
