import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {register} from 'tsx/esm/api';
import {enterGame,revealReply,screenTile} from './game-input.mjs';
import {soundProbe} from './sound-probe.mjs';
register();
const {WorldStore,face}=await import('../src/world/store.ts');
const {river}=await import('../content/seed/water-day.ts');
const {distance,same}=await import('../content/seed/regions.ts');
const {localEncounters}=await import('../src/world/encounters.ts');
const {whiteBattle}=await import('../src/world/whitebriar.ts');
const keys={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'};

// Use the saved map only to find a walking route. All changes enter via ordinary keyboard and dialogue controls.
export function walker(page,saved,whenState,worldFor=s=>new WorldStore(s),avoidOpeningEnemies=false) {
  const dismiss=async()=>{
    if(!await page.locator('dialog').isVisible()) return;
    await page.locator('#dialog-body[inert]').waitFor({state:'hidden'});
    // A field action can already be closing this panel when the saved move arrives.
    await page.evaluate(()=>document.querySelector('dialog[open] #x-close')?.click());
    await page.locator('dialog').waitFor({state:'hidden'});
  };
  async function walk(goal,onStep) {
    await dismiss();
    for(let i=0;i<140;i++) {
      const s=await saved(), {player:p}=s, world=await worldFor(s);
      if(goal(p)) return;
      const exits=world.catalog.get(p.region).exits;
      const threats=[...localEncounters(s),...(avoidOpeningEnemies?whiteBattle(s)?.foes ?? []:[])].filter(e=>e.hp && e.observation!=='friendly');
      const route=world.catalog.route(p.region,p,goal,[...exits,...threats]);
      assert.ok(route?.length,'应能从 '+p.region+'（'+p.x+'，'+p.y+'）步行走到目标');
      const tile=route[0], key=keys[face(p,tile)];
      let moved;
      for(let attempt=0;attempt<3 && !moved;attempt++) {
        await page.waitForTimeout(140);
        await page.keyboard.press(key);
        for(let frame=0;frame<14;frame++) {
          const next=(await saved()).player;
          if(!same(next,p) || next.region!==p.region) {moved=next;break;}
          await page.waitForTimeout(55);
        }
      }
      assert.ok(moved,'按 '+key+' 未能从 '+p.region+'（'+p.x+'，'+p.y+'）走向（'+tile.x+'，'+tile.y+'）');
      assert.equal(moved.region,p.region,'走向人物或物件时不应意外换地图');
      onStep?.(moved);
    }
    throw Error('在同一地区未能走到目的地。');
  }
  async function object(id,side,beforeInteract) {
    const world=await worldFor(await saved()), at=world.catalog.locate(id);
    assert.ok(at && at.region.id===world.state.player.region,id);
    await walk(p=>side?same(p,side):distance(p,at.place)===1);
    await interact(at.place,beforeInteract);
    await page.locator('dialog[open]').waitFor();
    const heading=page.locator('#talk-speaker, #dialog-title h2');
    assert.ok((await heading.allTextContents()).some(t=>t===at.place.name || at.place.kind==='merchant'),at.place.name+' 应可交互');
  }
  async function interact(place,beforeInteract) {
    const p=(await saved()).player,dir=face(p,place);
    if(!place.visitor && p.facing!==dir) {
      await page.keyboard.down(keys[dir]);
      try {await whenState(s=>s.player.facing===dir,'面向'+place.name);} finally {await page.keyboard.up(keys[dir]);}
    }
    const context=page.locator('#context'),cycle=context.locator('[data-cycle]'),seen=new Set();
    while(!(await context.locator('[data-context]').allTextContents()).some(label=>label.includes(place.name))) {
      const current=await context.innerText();
      assert.ok(!seen.has(current) && await cycle.isVisible(),place.name+' 应当出现在附近目标里');
      seen.add(current);
      await page.keyboard.press('q');
    }
    if(beforeInteract) await beforeInteract(place);
    await page.keyboard.press('e');
  }
  return {walk,object,dismiss,interact};
}
export async function verifyWaterDay({page,saved,whenState,travel,art,errors}) {
  const pageId=await page.evaluate(()=>performance.timeOrigin),start=Date.now();
  const {object,dismiss,walk}=walker(page,saved,whenState), act=name=>page.locator('[data-act="water:'+name+'"]');
  const play=async(id,name,side)=>{await object(id,side);await (await revealReply(page,act(name))).click();await dismiss();};
  const named=async to=>{const w=new WorldStore(await saved());await dismiss();await travel(w.catalog.get(to).name,to);};
  const journal=page.locator('#journal > summary');
  await journal.click();await page.locator('[data-page="goals"]').click();
  await page.locator('[data-track="seed/goals/channel"]').click();await journal.click();
  await whenState(s=>s.pinnedGoal==='seed/goals/channel','钉住调查');
  const startWorld=new WorldStore(await saved()),town=startWorld.catalog.get('town');
  const crowded=tile=>town.places.filter(p=>distance(tile,p)===1).length>=2;
  await walk(crowded);
  const prompt=page.locator('[data-context]'),ring=page.getByRole('button',{name:'切换附近目标',exact:true});
  await ring.waitFor();
  const first=await prompt.innerText();
  await page.keyboard.press('q');
  assert.notEqual(await prompt.innerText(),first);
  const selected=await page.locator('#field-label').innerText(),place=town.places.find(p=>p.name===selected);
  assert.ok(place);await page.screenshot({path:path.join(art,'field-focus.png')});
  await page.keyboard.press('e');
  assert.ok((await page.locator('#talk-speaker,#dialog-title').allTextContents()).some(t=>t.includes(selected)));
  await dismiss();
  const onScreen=await screenTile(page,place.x,place.y);
  assert.ok(onScreen.visible);await page.mouse.move(onScreen.x,onScreen.y);
  assert.equal(await page.locator('#field-label').innerText(),selected);
  const portrait=()=>page.locator('.talk-portrait img').getAttribute('src');
  await play(river.ruler,'measure');await object(river.miller);
  const miller=await portrait();assert.ok(miller?.startsWith('data:image/png'));
  await page.screenshot({path:path.join(art,'people-miller-town.png')});
  await act('ask-mill').click();await dismiss();
  await object(river.gate);await page.keyboard.press('Escape');assert.equal((await saved()).waterDay.allocationEvent,undefined);
  await play(river.gate,'nursery');await named('woods');
  await object(river.grower);assert.notEqual(await portrait(),miller);
  await page.screenshot({path:path.join(art,'people-grower.png')});
  await act('ask-nursery').click();await dismiss();await play(river.grower,'compare-accounts');await play(river.grower,'make-balm');
  assert.equal((await saved()).waterDay.provisions.balm,1);
  await play(river.silt,'inspect-silt');await play(river.silt,'compare-silt');
  assert.equal(new WorldStore(await saved()).catalog.connections[river.oldCanal].open,false);
  await play(river.log,'push',{x:16,y:12});await play(river.log,'push',{x:17,y:12});
  assert.ok((await saved()).waterDay.bridge);
  const woods=new WorldStore(await saved());assert.ok(woods.catalog.walkable('woods',{x:19,y:12}));
  await page.screenshot({path:path.join(art,'water-day-bridge.png')});
  await object(river.survey);assert.equal(await act('survey').count(),0);await dismiss();
  await play(river.woodsHigh,'survey');
  await page.keyboard.press('m');await page.locator('[data-atlas="world"]').click();
  await page.locator('[data-act="map-node:road"]').click();
  const neighbors=page.locator('.atlas-detail details');
  await neighbors.locator('summary').click();
  assert.match(await neighbors.innerText(),/旧渠 · 可通行/);
  assert.match(await neighbors.innerText(),/北坡 · 可通行/);
  await page.screenshot({path:path.join(art,'water-day-map.png')});await dismiss();
  const cross=async(id,to)=>{
    const state=await saved(),edge=new WorldStore(state).catalog.connections[id];
    const from=edge.ends.find(p=>p.region===state.player.region), landing=edge.ends.find(p=>p.region===to).arrival;
    await page.locator('[data-exit="'+to+'"][data-tile="'+from.tile.x+','+from.tile.y+'"]').click();
    await whenState(s=>s.player.region===to && same(s.player,landing),'沿'+edge.name+'到达另一边的入口');
  };
  await cross(river.oldCanal,'road');await cross(river.ridgePath,'woods');await cross(river.ridgePath,'road');
  await play(river.freight,'inspect-cargo');await play(river.freight,'compare-cargo');
  const delivered=structuredClone((await saved()).waterDay.shipments.nursery);
  assert.ok(delivered.deliveredBy);
  await named('town');await play(river.miller,'decline-mill');await play(river.gate,'mill');
  await named('road');const w=new WorldStore(await saved());assert.equal(w.catalog.locate(river.miller).region.id,'road');
  await object(river.miller);assert.equal(await portrait(),miller);
  const testimony=await page.locator('#talk-lines').innerText();
  assert.match(testimony,/白印/);assert.equal(await page.locator('#talk-lines p').count(),1);
  await page.screenshot({path:path.join(art,'people-miller-road.png')});await dismiss();
  assert.deepEqual(w.state.waterDay.shipments.nursery,delivered);
  assert.equal(w.state.pinnedGoal,'seed/goals/channel');assert.equal(w.state.activePackages.length,0);
  await journal.click();await page.locator('[data-page="evidence"]').click();
  const evidence=await page.locator('#history').innerText();assert.match(evidence,/听人说/);assert.match(evidence,/对照所得/);
  await page.screenshot({path:path.join(art,'water-day-journal.png')});
  assert.equal(pageId,await page.evaluate(()=>performance.timeOrigin));
  const sound=await soundProbe(page);
  assert.equal(sound.contexts,1);assert.ok(sound.voices.every(v=>v.rms>0 && v.connected && v.state==='running'));
  assert.ok(sound.voices.some(v=>v.loop && v.ms===2800));assert.ok(sound.voices.some(v=>v.ms===330));assert.ok(sound.voices.some(v=>v.ms===90));
  await page.reload();await enterGame(page);const after=await saved();
  await object(river.miller);assert.equal(await portrait(),miller);
  assert.doesNotMatch(await page.locator('#talk-lines').innerText(),/白印/);
  await (await revealReply(page,'木斗上的白印')).click();
  assert.equal(await page.locator('#talk-lines').innerText(),testimony);
  await page.screenshot({path:path.join(art,'people-recall.png')});await dismiss();
  assert.deepEqual(after.waterDay,w.state.waterDay);assert.equal(after.pinnedGoal,w.state.pinnedGoal);assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'water-day.json'),JSON.stringify({source:'seed',author:'offline',buildId:after.buildId,
    viewport:page.viewportSize(),playedMilliseconds:Date.now()-start,pageId,world:after.worldId,branch:after.branchId,
    visited:after.facts.visited,pinned:after.pinnedGoal,day:after.waterDay,activePackages:after.activePackages.length,reopened:true,
    sounds:[...new Set(sound.voices.map(v=>v.ms))],errors},null,2));
  console.log('无作者的分水日实机回环通过。');
}
