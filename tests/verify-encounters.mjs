import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {enterGame} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {soundProbe} from './sound-probe.mjs';

export async function verifyEncounters({page,saved,whenState,until,travel,art,errors}) {
  const id='seed/road/reed-crab',enemy=s=>s.encounters.members[id];
  const origin=await page.evaluate(()=>performance.timeOrigin);
  const sent=new Map(),accepted=new Set();
  page.on('response',async r=>{
    if(!r.url().endsWith('/api/journey/actions') || !r.ok()) return;
    try {
      const data=r.request().postDataJSON(),ack=await r.json();
      for(const e of data.events ?? []) sent.set(e.eventId,e);
      for(const v of [...ack.acceptedEventIds,...ack.duplicateEventIds]) accepted.add(v);
    } catch { /* A navigation can close an unrelated pending response. */ }
  });
  const {walk}=walker(page,saved,whenState),at=(x,y)=>p=>p.x===x && p.y===y;
  const before=await saved();
  await travel('北路','road');
  await walk(at(22,5));await walk(at(28,5));
  const safe=await saved();assert.equal(safe.player.hp,before.player.hp);
  assert.ok(!enemy(safe).aim && !enemy(safe).dodges);
  await walk(at(25,9));
  const aimed=await whenState(s=>enemy(s).aim?.x===25 && enemy(s).aim.y===9,'泥印锁定脚下的位置');
  await page.locator('.combat-warning').filter({hasText:'交叉泥印'}).waitFor();
  await page.screenshot({path:path.join(art,'encounter-mark.png')});
  await walk(at(25,10));
  const evaded=await whenState(s=>enemy(s).dodges>enemy(aimed).dodges,'离开预告格，等泥团落空');
  assert.equal(evaded.player.hp,aimed.player.hp);
  const struck=await whenState(s=>s.player.hp===evaded.player.hp-1 && s.encounters.grace===2,'留在下一处泥印，确实受击');
  await page.locator('.combat-warning').filter({hasText:'暂时免伤'}).waitFor();
  await page.screenshot({path:path.join(art,'encounter-recovery.png')});
  await page.keyboard.press('Space');await whenState(s=>enemy(s).hp===1,'击中芦壳蟹');
  await until(async()=>{await page.keyboard.press('Space');return enemy(await saved()).hp===0;},'击退同一只芦壳蟹');
  const defeated=await saved();assert.deepEqual(enemy(defeated).drop,{x:26,y:10});
  const sound=await soundProbe(page);
  for(const ms of [230,170]) assert.ok(sound.voices.some(v=>v.ms===ms && v.rms>0 && v.connected),'危险或受击反馈 '+ms);
  assert.equal(defeated.encounters.members['seed/woods/moss'].hp,3);
  const kinds=['combat_evaded','combat_resolved'];
  await until(()=>kinds.every(k=>[...sent.values()].some(e=>e.kind===k && accepted.has(e.eventId))),'本地作者收到实际行动');
  assert.equal(origin,await page.evaluate(()=>performance.timeOrigin));
  await page.reload();await enterGame(page);
  const reopened=await saved();assert.deepEqual(enemy(reopened),enemy(defeated));
  await page.keyboard.press('e');await whenState(s=>!enemy(s).drop,'拾取上次留下的粮食');
  await page.keyboard.press('e');assert.equal((await saved()).player.bag.grain,defeated.player.bag.grain+1);
  await until(()=>[...sent.values()].some(e=>e.kind==='resources_gathered' && e.targetIds.includes(id) && accepted.has(e.eventId)),'拾取回执');
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'encounters.json'),JSON.stringify({source:'seed',authorMode:'mock',viewport:page.viewportSize(),
    buildId:reopened.buildId,branchId:reopened.branchId,bypass:{where:safe.player,hp:safe.player.hp},
    aim:enemy(aimed).aim,dodge:{hp:evaded.player.hp,position:{x:evaded.player.x,y:evaded.player.y}},hit:{hp:struck.player.hp,grace:struck.encounters.grace},
    reopened:enemy(reopened),accepted:[...sent.values()].filter(e=>accepted.has(e.eventId) && (e.targetIds.includes(id) || e.actorId===id)),
    sounds:[...new Set(sound.voices.map(v=>v.ms))],originalPageUntilReload:true,errors},null,2));
  console.log('在北坡从危险区绕行，进低地躲开预告格，受击后还击，重开后拾起原地掉落。');
}
