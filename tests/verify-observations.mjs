import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {enterGame,revealReply} from './game-input.mjs';
import {soundProbe} from './sound-probe.mjs';

export async function verifyObservations({page,ctx,btn,saved,tile,travel,until,whenState,origin,art,temp,errors}) {
  const s = await saved(), target = {worldId:s.worldId, branchId:s.branchId};
  const dir = path.join(temp,'runtime');
  const ledgers = path.join(dir,'observations',target.worldId,target.branchId);
  const status = async () => (await fetch(origin + '/api/journey/director?' + new URLSearchParams(target))).json();
  const receipts = [];
  page.on('response', async r => {
    if (r.url().endsWith('/api/journey/actions') && r.ok()) {
      const ack = await r.json().catch(() => undefined);
      if (ack) receipts.push(ack);
    }
  });
  const outbox = () => page.evaluate(async () => {
    const db = await new Promise(resolve => { const q = indexedDB.open('riverside-journal'); q.onsuccess = () => resolve(q.result); });
    const tx = db.transaction('author_outbox');
    const records = await new Promise(resolve => { const q = tx.objectStore('author_outbox').getAll(); q.onsuccess = () => resolve(q.result); });
    db.close(); return records;
  });
  await page.keyboard.press('e');
  await (await revealReply(page,'先替你收麦')).click();
  const first = await until(async () => { const j=(await status()).latest; return j?.stage === 'running' && j; },'首段开始');
  await travel('林地','woods');
  await tile(6,10);
  await whenState(s => s.player.bag.grain === 1,'第一次割麦');
  await tile(10,9);
  await whenState(s => s.player.bag.grain === 2,'第二次割麦');
  await travel('河岸镇','town');
  await tile(26,15);
  await btn('买入 · 4 金币').click();
  await whenState(s => s.player.bag.grain === 3,'陶叔交易');
  await page.keyboard.press('Escape');
  await tile(18,10);
  await btn('捐出 3 份粮食').click();
  const final = await whenState(s => s.quest.outcome === 'donated','将三份粮食捐给镇里');
  assert.equal((await status()).latest.id,first.id);
  assert.equal((await status()).latest.stage,'running');
  const second = await until(async () => {
    const {latest:j} = await status(); return j.number === 2 && j.stage === 'running' && j;
  },'作者依据忙时的行动接续',45000);
  const job = JSON.parse(await readFile(path.join(dir,'journeys',second.id,'state.json'),'utf8'));
  const events = job.request.activity.causalEvents.filter(e => e.origin === 'player');
  assert.deepEqual(events.map(e=>e.kind), ['region_entered','resources_gathered','resources_gathered','region_entered','goods_traded','quest_transition']);
  assert.deepEqual(events.map(e=>e.eventSeq),events.map(e=>e.eventSeq).sort((a,b)=>a-b));
  for (const e of events) assert.ok(receipts.some(ack => ack.acceptedEventIds.includes(e.eventId)));
  assert.deepEqual(job.request.activity.world.resources,{grain:0,herb:1,gold:1});
  assert.equal(job.request.quest,'donated');
  assert.equal(job.request.donated,3);
  const cancelled = await page.evaluate(async target => (await fetch('/api/journey/cancel',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(target)
  })).json(), {...target,jobId:second.id});
  assert.equal(cancelled.stage,'cancelled');

  await tile(26,15);
  await btn('卖出').click();
  await ctx.setOffline(true);
  const before = await saved();
  const voicesBefore=(await soundProbe(page)).voices.length;
  // Abort the actual IndexedDB transaction immediately after its semantic event is inserted.
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function(...args) {
      const request = add.apply(this,args);
      if(this.name === 'author_outbox') { IDBObjectStore.prototype.add = add; this.transaction.abort(); }
      return request;
    };
  });
  await btn('卖出 · 3 金币').click();
  await page.locator('#dialog-feedback').filter({hasText:'这次行动未能保存，请重试。'}).waitFor();
  assert.deepEqual(await saved(),before);
  const rejected=(await soundProbe(page)).voices.slice(voicesBefore);
  assert.deepEqual(rejected.map(v=>v.ms),[190],'写入中止只发出失败的下行音');
  assert.equal((await outbox()).length,0);
  await page.screenshot({path:path.join(art,'v02-a-transaction-error.png')});
  await btn('卖出 · 3 金币').click();
  const offline = await whenState(s => s.player.gold === 4 && s.player.bag.herb === 0,'断网时售出草药');
  assert.ok((await soundProbe(page)).voices.slice(voicesBefore+1).some(v=>v.ms===260 && v.rms>0 && v.connected),'成功提交后响起收货音');
  const waiting = await outbox();
  assert.equal(waiting.length,1);
  assert.equal(waiting[0].kind,'goods_traded');
  const id = waiting[0].eventId;
  let dropAck = false, hold = true;
  // Let the server persist this event, lose that ACK, then reopen the same save.
  await page.route('**/api/journey/actions',async route => {
    if (route.request().postDataJSON().events?.some(e=>e.eventId===id)) {
      if (!dropAck) {
        const ack = await (await route.fetch()).json();
        assert.ok(ack.acceptedEventIds.includes(id));
        dropAck = true;
      }
      if(hold) return route.abort();
    }
    await route.continue();
  });
  await ctx.setOffline(false);
  await until(()=>dropAck,'服务器已保存而游戏未收到回执');
  await page.reload();
  await enterGame(page);
  assert.equal((await outbox())[0].eventId,id);
  assert.equal((await saved()).player.gold,offline.player.gold);
  hold = false;
  await ctx.setOffline(true); await ctx.setOffline(false);
  await until(async () => (await outbox()).length===0 && receipts.some(a=>a.duplicateEventIds.includes(id)),'重开后静止补发');
  const all = [];
  for (const f of (await readdir(ledgers)).filter(f=>f.startsWith('batch-') && f.endsWith('.json')))
    all.push(...JSON.parse(await readFile(path.join(ledgers,f),'utf8')).events);
  assert.equal(all.filter(e=>e.eventId===id).length,1);
  assert.equal((await status()).recent.find(j=>j.id===second.id).stage,'cancelled');
  const ancestor = await saved(), sentToFork = [];
  await page.route(/\/api\/journey\/(activity|actions)$/, route => {
    const data = route.request().postDataJSON();
    if (data.target.branchId === target.branchId) return route.abort();
    sentToFork.push(data); return route.continue();
  });
  await tile(11,14);
  await btn('休息一夜').click();
  await whenState(s=>s.facts.rests>ancestor.facts.rests,'旧分支营火休息');
  const ancestorEvent = (await outbox()).find(e=>e.kind==='rested');
  assert.ok(ancestorEvent);
  await page.keyboard.press('Escape');
  await btn('读取游戏').click();
  await page.locator('#backup-file').setInputFiles({name:'旅程.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(ancestor))});
  await btn('确认载入').click();
  await whenState(s=>s.branchId!==ancestor.branchId,'载入备份产生新分支');
  await enterGame(page);
  await until(()=>sentToFork.length,'新分支首次观察');
  assert.ok(sentToFork.every(b=>!b.events.some(e=>e.branchId===target.branchId)));
  assert.ok((await outbox()).some(e=>e.eventId===ancestorEvent.eventId));
  assert.equal((await saved()).facts.rests,ancestor.facts.rests);
  assert.deepEqual(errors,[]);
  const report = {source:'mock',buildId:s.buildId,viewport:page.viewportSize(),
    browser:await page.evaluate(()=>navigator.userAgent),uiScalePercent:await page.evaluate(()=>Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale'))*100),
    firstJob:first.id,secondJob:second.id,
    busyActions:events.map(({kind,eventId,eventSeq})=>({kind,eventId,eventSeq})), finalGold:final.player.gold, finalDonated:final.facts.donated,
    finalResources:job.request.activity.world.resources,cancelled:cancelled.stage,rolledBack:true,
    lostAckId:id, recoveredAsDuplicate:true, durableCopies:all.filter(e=>e.eventId===id).length,
    forkRetainedOldOutbox:true,ancestorEvent:ancestorEvent.eventId, consoleErrors:errors};
  await writeFile(path.join(art,'v02-a-observations.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
}
