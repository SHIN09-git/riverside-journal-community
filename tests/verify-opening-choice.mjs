import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayWorld} from './play-world.mjs';
import {river} from '../content/seed/water-day.ts';

export async function verifyOpeningChoice({page,btn,saved,whenState,travel,until,origin,temp,art,errors}) {
  const initial=await saved(),firstPage=await page.evaluate(()=>performance.timeOrigin);
  const reader=readPlayWorld(origin),{object,dismiss}=walker(page,saved,whenState,reader.world);
  const query=new URLSearchParams({worldId:initial.worldId,branchId:initial.branchId});
  const jobs=async()=>(await (await fetch(origin+'/api/journey/director?'+query)).json()).recent;
  const words='我想从林地登上分岔岭，看看北坡的脚夫往哪走。';
  const hud=()=>page.locator('#quest').innerText();
  let delivery=Promise.withResolvers();
  const received=new Map();
  page.on('response',async res=>{
    if(!res.url().endsWith('/api/journey/actions') || !res.ok()) return;
    try {
      const ack=await res.json(),batch=res.request().postDataJSON();
      const ids=new Set([...(ack.acceptedEventIds ?? []),...(ack.duplicateEventIds ?? [])]);
      for(const event of batch.events ?? []) if(ids.has(event.eventId)) received.set(event.eventId,event);
    } catch { /* A reload can interrupt the last heartbeat. */ }
  });
  const hold=async route=>{await delivery.promise;await route.continue();};
  const pattern='**/packages/**/descriptor.json';
  await page.route(pattern,hold);
  try {
    await page.keyboard.press('e');await dismiss();
    assert.deepEqual((await saved()).quest,{stage:'available'});
    await page.keyboard.press('e');await page.getByLabel('我有自己的打算').fill(words);await btn('告诉婆婆').click();
    const asked=await whenState(s=>s.elderLead?.words===words,'当面托婆婆问路');
    assert.deepEqual(asked.quest,{stage:'available'});assert.deepEqual(asked.player.bag,initial.player.bag);
    const pendingHud=await hud();
    assert.ok(pendingHud.includes(words));
    await page.screenshot({path:path.join(art,'opening-intent-pending.png')});
    const first=await until(async()=>(await jobs()).find(j=>j.story?.detail===words),'作者收到去处');
    const plan=JSON.parse(await readFile(path.join(temp,'runtime','journeys',first.id,'state.json'),'utf8')).request;
    assert.equal(plan.quest,'available');
    assert.ok(plan.activity.causalEvents.some(e=>e.kind==='intent_expressed' && e.payload.words===words));
    assert.ok(plan.activity.causalEvents.every(e=>e.kind!=='quest_transition'));

    await page.keyboard.press('e');await (await revealReply(page,'这趟不帮忙收麦')).click();
    const refused=await whenState(s=>s.quest.stage==='declined','当面谢绝收麦');
    assert.equal(refused.intentEvents[river.elder],asked.intentEvents[river.elder]);
    await travel('林地','woods');
    delivery.resolve();
    const firstJob=await until(async()=>(await jobs()).find(j=>j.id===first.id && j.hash),'原来的问路内容发布');
    const delivered=await whenState(s=>s.activePackages.some(r=>r.contentHash===firstJob.hash),'谢绝收麦后照常收到最初问路的回音');
    const ref=delivered.activePackages.find(r=>r.contentHash===firstJob.hash);
    assert.ok(ref);const pack=await reader.load(ref.contentHash);
    assert.equal(pack.region.name,'分岔岭');
    assert.ok(pack.descriptor.manifest.candidate.causeEventIds.includes(asked.intentEvents[river.elder]));
    const readyHud=await hud();assert.match(readyHud,/从林地北边的路口去分岔岭/);assert.doesNotMatch(readyHud,/南坡有人/);
    assert.equal(delivered.quest.stage,'declined');assert.equal(delivered.player.bag.grain,0);
    await page.screenshot({path:path.join(art,'opening-intent-ready.png')});
    await travel('分岔岭',ref.regionId);await travel('北路','road');await object(river.freight);
    await (await revealReply(page,'交 1 株草药，换 2 份粮食')).click();await dismiss();
    const bought=await whenState(s=>s.player.bag.grain===2,'不接收麦也能去北驿兑粮');
    assert.equal(bought.quest.stage,'declined');
    await travel('河岸镇','town');await object(river.elder);
    assert.equal(await page.locator('[data-act="accept"]').textContent(),'我现在可以帮你收麦');
    await (await revealReply(page,'我现在可以帮你收麦')).click();
    const accepted=await whenState(s=>s.quest.stage==='active','改变打算，亲自接下收麦');
    const acceptedHud=await hud();assert.match(acceptedHud,/取回补给/);
    assert.deepEqual(accepted.player.bag,bought.player.bag);
    delivery=Promise.withResolvers();
    await object(river.elder);await (await revealReply(page,'婆婆，我改主意了')).click();
    await btn('我去梯田找粮仓').click();
    const revised=await whenState(s=>s.elderLead==='terraces','接受收麦后再改问去处');
    assert.deepEqual(revised.quest,accepted.quest);
    const revisedHud=await hud();assert.match(revisedHud,/梯田/);assert.ok(!revisedHud.includes('分岔岭'));
    assert.ok(revised.activePackages.some(r=>r.contentHash===ref.contentHash));
    await object(river.elder);await (await revealReply(page,'婆婆，上次托您打听的事有消息吗？')).click();
    await btn('我先去别处看看').waitFor();
    const response=await page.locator('#talk-lines').innerText();
    assert.match(response,/梯田的粮仓还没有回信/);
    const inquiry=await until(()=>[...received.values()].find(e=>e.kind==='news_inquired' && e.payload.subjectEventId===revised.intentEvents[river.elder]),'此次问路引用新打算');
    assert.equal(inquiry.payload.availableHash,undefined);await dismiss();
    delivery.resolve();
    assert.equal(await page.evaluate(()=>performance.timeOrigin),firstPage);
    await until(()=>received.has(revised.intentEvents[river.elder]),'最后一句改口也已送达');
    const decisions=[...received.values()].filter(e=>e.kind==='quest_transition' && e.payload.questId==='seed/supplies');
    assert.deepEqual(decisions.map(e=>e.payload.stage),['declined','accepted']);
    assert.deepEqual(decisions[1].causeEventIds,[decisions[0].eventId]);
    await page.reload();await enterGame(page);const reopened=await saved();
    assert.deepEqual(reopened.quest,accepted.quest);assert.equal(reopened.elderLead,'terraces');
    assert.deepEqual(reopened.player.bag,revised.player.bag);assert.deepEqual(errors,[]);
    await writeFile(path.join(art,'opening-choice.json'),JSON.stringify({source:'mock',buildId:initial.buildId,
      viewport:page.viewportSize(),uiScalePercent:125,firstPage,words,intentId:asked.intentEvents[river.elder],
      beforeDelivery:pendingHud,delivered:{id:ref.regionId,hash:ref.contentHash,name:pack.region.name,hud:readyHud,
        causeEventIds:pack.descriptor.manifest.candidate.causeEventIds,quest:delivered.quest,grain:delivered.player.bag.grain},
      atFreight:{quest:bought.quest,bag:bought.player.bag},decisions,afterAccept:acceptedHud,
      revised:{id:revised.intentEvents[river.elder],hud:revisedHud,inquiry:inquiry.eventId,response},reopened:true,errors},null,2));
    console.log('问路和收麦各有答复。未接收麦也走到了北驿，返镇改口、保存与重新打开通过。');
  } finally {delivery.resolve();await page.unroute(pattern,hold);}
}
