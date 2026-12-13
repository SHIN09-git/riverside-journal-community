import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { register } from 'tsx/esm/api';
import { enterGame, screenTile, revealReply } from './game-input.mjs';
import {readPlayWorld,routeBetween} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
register();
const {distance}=await import('../content/seed/regions.ts');
const { episodeState, inArea, reachArea } = await import('../src/contracts/episode.ts');

export async function verifyEpisodes({ page, btn, saved, tile:click, travel, until, whenState, origin, mode, art, temp, errors, roam }) {
  const initial = await saved(), firstPage = await page.evaluate(() => performance.timeOrigin);
  const record = mode + (roam ? '-roam' : '');
  const target = new URLSearchParams({ worldId:initial.worldId, branchId:initial.branchId });
  const observation=path.join(temp,'runtime','observations',initial.worldId,initial.branchId,'latest.json');
  const reader=readPlayWorld(origin), walking=walker(page,saved,whenState,reader.world);
  const status = async () => (await fetch(origin + '/api/journey/director?' + target)).json();
  async function publication(filter) {
    return until(async () => {
      const j = (await status()).recent.find(filter);
      if (j?.stage === 'failed') throw Error(j.error);
      return j?.stage === 'published' ? j : undefined;
    },'等待事件写成', 540000);
  }
  async function load(j) {
    const p=await reader.load(j.hash);
    assert.ok(p.region.episode);
    return p.region;
  }
  const dismiss=walking.dismiss;
  const place = async id => {
    const {catalog}=await reader.world(await saved()),at=catalog.locate(id);
    assert.ok(at,'现场应有 '+id);
    return {map:at.region,p:at.place};
  };
  async function tile(x,y) {
    if ((await screenTile(page,x,y)).visible) return click(x,y);
    const state=await saved(), {catalog}=await reader.world(state),dest={x,y};
    const at=catalog.get(state.player.region).places.find(p=>distance(p,dest)===0);
    await walking.walk(p=>distance(p,dest)===(at?1:0));
    if(at) await walking.interact(at);
  }
  async function go(id) {
    await dismiss();
    const s=await saved(), {catalog}=await reader.world(s),route=routeBetween(catalog,s.player.region,id);
    assert.ok(route,'已开放的道路应通到 '+id);
    for(const link of route) {
      if(link.place) {await tile(link.place.x,link.place.y);await (await revealReply(page,link.label)).click();}
      else await page.locator('[data-exit][data-tile="'+link.tile.x+','+link.tile.y+'"]').click();
      await whenState(now=>now.player.region===link.to,'由现场走到'+link.to);
      await page.waitForFunction(name=>document.querySelector('#phaser canvas')?.getAttribute('aria-label')?.startsWith(name+'游戏地图'),catalog.get(link.to).name);
    }
  }
  // The player describes a use for the site and makes the first decision using the actual game interface.
  const words = '我想从林地木牌步行去废水磨。到了让我亲手选修桥让行人过河，或把水留给药田，让镇里的人记得。';
  if (!roam) {
    await page.keyboard.press('e');
    await page.locator('#elder-intent').fill(words);
    await btn('告诉婆婆').click();
    await page.locator('dialog').waitFor({state:'hidden'});
  }
  await travel('林地','woods');
  await tile(10,15);
  await whenState(s => s.player.bag.herb === 2,'采药时作者在写');
  const first = await publication(j => roam ? !j.story && j.trigger?.kind === 'gather' : j.story?.origin === 'town');
  const m = await load(first);
  const installed=await whenState(s=>s.activePackages.some(p=>p.regionId===m.id),'事件接入');
  const since=installed.history.find(e=>e.text===m.note && e.origin==='world')?.seq;
  assert.ok(since,'第一段的接入记录');
  const local = at => at.includes('/') ? at : m.id.slice(0,m.id.lastIndexOf('/') + 1) + at;
  const decisions = [];
  let node = m.episode.moments[0];
  while (node && decisions.length < 12) {
    const before = (await saved()).decisions?.[m.id]?.length ?? 0;
    if (before > decisions.length) {
      const state = await saved(), choice = node.choices[state.decisions[m.id][decisions.length]];
      decisions.push({ at:node.at, action:node.on, result:choice.outcome });
      node = m.episode.moments.find(n => n.id === choice.next);
      continue;
    }
    if (node.on === 'choice') {
      const obj = await place(local(node.at));
      await go(obj.map.id); await tile(obj.p.x,obj.p.y);
      const buttons = page.locator('[data-act^="event:' + m.id + ':' + node.id + ':"]:enabled');
      await revealReply(page,buttons.first());
      await page.screenshot({ path:path.join(art,'world-event-' + record + '.png') });
      await buttons.first().click(); await dismiss();
    } else {
      const landmark = node.on === 'reach' && node.at !== 'site' ? await place(node.at) : undefined;
      const area = landmark?.map.id ?? (node.at === 'site' ? m.id : node.at);
      if (node.on === 'enter' && (await saved()).player.region === area) await go(area === 'town' ? 'woods' : 'town');
      await go(area);
      if (landmark) {
        await tile(landmark.p.x,landmark.p.y);
      } else if (node.on === 'reach') {
        const state = await saved(), played = episodeState(m.episode,state.decisions?.[m.id]);
        const changes = played.past.flatMap(c => c.land ? [c.land] : []);
        const target = reachArea(node.tile,changes);
        const {catalog}=await reader.world(state);
        const path = catalog.route(m.id,state.player,p => inArea(p,target));
        assert.ok(path, '能步行到新地形');
        if (!path.length) {
          const out = catalog.route(m.id,state.player,p => !inArea(p,target)).at(-1);
          await tile(out.x,out.y); await whenState(s => s.player.x === out.x && s.player.y === out.y,'离开路标');
        }
        const end = path.at(-1) ?? state.player;
        await tile(end.x,end.y);
      }
      else if (node.on === 'harvest') {
        const s = await saved();
        const p = (await reader.world(s)).catalog.get(area).places.find(p => (node.item ? p.kind === node.item : ['grain','herb'].includes(p.kind)) && !s.entities.harvested.includes(p.id));
        assert.ok(p); await tile(p.x,p.y);
      } else if (node.on === 'rest') { await tile(11,14); await btn('休息一夜').click(); }
      else if (node.on === 'buy' || node.on === 'sell') {
        const p = (await reader.world(await saved())).catalog.get(area).places.find(p => p.kind === 'merchant');
        await tile(p.x,p.y); await btn(node.on === 'buy' ? '买入' : '卖出').click();
        await page.locator(node.item ? '[data-act="trade-' + node.item + '"]:enabled' : '[data-act^="trade-"]:enabled').first().click(); await dismiss();
      } else if (node.on === 'victory') {
        const enemy = (await saved()).entities.enemy;
        await tile(enemy.x,enemy.y);
        await until(async () => { await page.keyboard.press('Space'); return (await saved()).entities.enemy.hp === 0; },'林地战斗');
      }
    }
    await whenState(s => (s.decisions?.[m.id]?.length ?? 0) > decisions.length,'现场行动产生后果');
  }
  assert.ok(decisions.length);
  const linked=await until(async()=>{
    for(const j of (await status()).recent.filter(j=>j.id!==first.id)) {
      const record=JSON.parse(await readFile(path.join(temp,'runtime','journeys',j.id,'state.json'),'utf8'));
      const actions=record.request.activity?.causalEvents?.filter(e=>e.eventSeq>since && e.origin==='player' && e.kind!=='goal_tracked' && e.kind!=='opportunity_seen') ?? [];
      if(!actions.length) continue;
      if(j.stage==='failed') throw Error(j.error);
      if(j.stage!=='published') continue;
      const pack=await reader.load(j.hash), c=pack.descriptor.manifest.candidate;
      const cause=actions.find(e=>c?.causeEventIds.includes(e.eventId));
      if(cause) return {change:j,cause,sequel:pack.region};
    }
  },'第二段采用接入后实际发生的新行动',540000);
  const {change,cause,sequel}=linked;
  await whenState(s=>s.activePackages.some(p=>p.contentHash===change.hash),'下一段已在同页接入');
  await until(async()=>{
    const {worldSummary}=JSON.parse(await readFile(observation,'utf8'));
    return worldSummary.world.memories.some(line=>decisions.some(d=>line.includes(d.result)));
  },'服务已确认玩家选择的世界记忆');
  assert.equal(await page.evaluate(() => performance.timeOrigin),firstPage);
  const played = (await saved()).decisions[m.id];
  await page.reload(); await enterGame(page);
  assert.deepEqual((await saved()).decisions[m.id], played);
  assert.deepEqual(errors,[]);
  const report = { author:mode, first:m.name, firstBasedOn:first.basis, entrance:m.episode.anchor, newSite:!!m.episode.site,
    nodes:decisions, next:sequel.name, nextBasedOn:change.basis, firstActivatedAt:since, freshCause:cause, reload:true };
  await writeFile(path.join(art,'world-events-' + record + '.json'), JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
}

export async function verifyEcology({page,btn,saved,tile,travel,whenState,origin,art,errors}) {
  await travel('林地','woods');
  await tile(10,15);
  await whenState(s => s.player.bag.herb === 2,'采到草药');
  // New offers wait behind open dialogue. Wait for the invitation to
  // reach the world before we read the sign.
  await whenState(s=>s.activePackages.length>0,'新的林地故事已经接入');
  await tile(3,10);
  await (await revealReply(page,page.getByRole('button',{name:/留一株草药做种/,includeHidden:true}))).click();
  await whenState(s => s.player.bag.herb === 1,'把真实物资留在林地');
  await page.keyboard.press('Escape');
  await travel('河岸镇','town');
  await tile(11,14);
  await (await revealReply(page,'休息一夜')).click();
  const next = await whenState(s => Object.keys(s.visitors ?? {}).some(id => id.endsWith('/gardener')),'过夜后苗师来到原来的林地');
  const [id, guest] = Object.entries(next.visitors).find(([id]) => id.endsWith('/gardener'));
  assert.equal(next.player.bag.herb,3);
  await travel('林地','woods');
  await tile(guest.x,guest.y);
  await page.getByRole('heading',{name:'苗师阿葵',exact:true}).waitFor();
  assert.match(await page.locator('#talk-lines').innerText(),/新苗/);
  const walking=walker(page,saved,whenState,readPlayWorld(origin).world);
  await walking.dismiss();await walking.walk(p=>p.x===guest.x && p.y===guest.y);
  await page.locator('[data-context]').filter({hasText:'苗师阿葵'}).waitFor();
  const checkPair=async()=>{
    const point=await screenTile(page,guest.x+7/16,guest.y);
    assert.ok(point.visible);
    await page.mouse.move(point.x,point.y);
    const label=page.locator('#field-label');
    await label.waitFor({state:'visible'});
    assert.match(await label.innerText(),/苗师阿葵/);
    assert.equal(await label.evaluate(e=>Number(e.style.getPropertyValue('--object-x'))),guest.x+.5+7/16);
    return point;
  };
  await checkPair();
  await page.screenshot({path:path.join(art,'world-event-passing.png')});
  await page.keyboard.press('e');
  await page.getByRole('heading',{name:'苗师阿葵',exact:true}).waitFor();
  await page.screenshot({path:path.join(art,'world-event-visitor.png')});
  await page.reload(); await enterGame(page);
  assert.deepEqual((await saved()).visitors[id],guest);
  const point=await checkPair();
  await page.mouse.click(point.x,point.y);
  await page.getByRole('heading',{name:'苗师阿葵',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('林地采药触发旧地事件，留种消耗草药，过夜后苗师抵达；重开后在原处再次交谈。');
}
