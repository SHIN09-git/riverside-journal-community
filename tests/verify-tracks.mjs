import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {river} from '../content/seed/water-day.ts';
import {enterGame,revealReply,screenTile} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';

export async function verifyTracks({page,btn,saved,whenState,travel,until,origin,art,temp,errors}) {
  const root=path.join(temp,'runtime'), reader=readPlayWorld(origin);
  const {object,dismiss,walk}=walker(page,saved,whenState,reader.world);
  const action=verb=>page.locator('[data-act="water:'+verb+'"]');
  async function use(site,verb,side) {
    await object(site,side);await (await revealReply(page,action(verb))).click();await dismiss();
  }
  async function routes(s) {
    const c=(await reader.world(s)).catalog.connections;
    return {ridge:c[river.ridgePath].open,canal:c[river.oldCanal].open};
  }
  async function cross(s,connection) {
    const edge=(await reader.world(s)).catalog.get('woods').exits.find(e=>e.connectionId===connection);
    assert.ok(edge);
    await page.locator('[data-exit="road"][data-tile="'+edge.x+','+edge.y+'"]').click();
    await whenState(w=>w.player.region==='road' && w.player.x===edge.arrival.x && w.player.y===edge.arrival.y,'从所选入口抵达北驿');
    const dir=path.join(root,'observations',s.worldId,s.branchId);
    return until(async()=>{
      for(const file of (await readdir(dir)).filter(f=>f.startsWith('batch-'))) {
        const {events}=JSON.parse(await readFile(path.join(dir,file),'utf8'));
        const arrival=events.find(e=>e.kind==='region_entered' && e.payload.to==='road' && e.payload.connectionId===connection);
        if(arrival) return arrival;
      }
    },'实际抵达北驿的事件已收下');
  }
  async function published(s,name) {
    const query=new URLSearchParams({worldId:s.worldId,branchId:s.branchId});
    const job=await until(async()=>{
      const {recent}=await (await fetch(origin+'/api/journey/director?'+query)).json();
      return recent.find(j=>j.stage==='published' && j.name===name);
    },'后台写完「'+name+'」');
    await whenState(w=>w.activePackages.some(p=>p.contentHash===job.hash),'同页接入「'+name+'」');
    return {job,pack:await reader.load(job.hash)};
  }
  const start=await saved(),firstPage=await page.evaluate(()=>performance.timeOrigin);
  const journal=page.locator('#journal > summary');
  await journal.click();await page.locator('[data-page="goals"]').click();
  await page.locator('[data-track="seed/goals/channel"]').click();await journal.click();
  await use(river.ruler,'measure');
  const {job,pack}=await published(start,'过渠的药担'), episode=pack.region.id,guest=pack.descriptor.manifest.packageId+'/porter';
  assert.equal(pack.descriptor.manifest.candidate.provenance.mode,'mock');
  await use(river.gate,'nursery');await travel('林地','woods');
  await use(river.silt,'inspect-silt');await use(river.silt,'compare-silt');
  await object(river.survey);assert.equal(await action('survey').count(),0);
  assert.match(await page.locator('dialog').innerText(),/东北.*西南/);await dismiss();
  await page.keyboard.press('Escape');await btn('保存游戏').click();
  await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();await dismiss();
  const backup=await saved(),common=backup.waterDay.clues.compared;
  assert.deepEqual(await routes(backup),{ridge:false,canal:false});assert.deepEqual(backup.decisions[episode],[0]);
  await use(river.woodsHigh,'survey');
  const high=await saved(),highMark=high.waterDay.clues['north-track'];
  assert.equal(highMark.placeId,river.woodsHigh);assert.deepEqual(highMark.causes,[common.eventId]);
  assert.deepEqual(await routes(high),{ridge:true,canal:false});assert.deepEqual(high.decisions[episode],[0]);
  assert.ok(!high.waterDay.bridge && !high.visitors?.[guest]);assert.deepEqual(high.player.bag,backup.player.bag);
  const ruts=(await reader.world(high)).catalog.locate(river.woodsHigh).place;
  await walk(p=>p.x===ruts.x+1 && p.y===ruts.y);
  const tile=await screenTile(page,ruts.x,ruts.y);assert.ok(tile.visible);
  await page.mouse.move(tile.x,tile.y);await page.locator('#field-label').filter({hasText:ruts.name}).waitFor();
  await page.screenshot({path:path.join(art,'tracks-ridge.png')});
  const highArrival=await cross(high,river.ridgePath);assert.deepEqual(highArrival.causeEventIds,[highMark.eventId]);
  assert.equal(await page.evaluate(()=>performance.timeOrigin),firstPage);

  await page.keyboard.press('Escape');await btn('读取游戏').click();await page.locator('[data-act="load-manual"]').click();await btn('确认载入').click();
  const fork=await whenState(w=>w.branchId!==backup.branchId,'从界桩旁的手动存档出发');await enterGame(page);
  const secondPage=await page.evaluate(()=>performance.timeOrigin);
  assert.deepEqual(fork.player,backup.player);assert.deepEqual(await routes(fork),{ridge:false,canal:false});
  assert.equal(fork.waterDay.clues['north-track'],undefined);assert.deepEqual(fork.decisions[episode],[0]);
  await use(river.woodsLow,'trace-rope');
  const low=await saved(),rope=low.waterDay.clues['tow-knot'];
  assert.equal(rope.placeId,river.woodsLow);assert.deepEqual(rope.causes,[common.eventId]);
  assert.deepEqual(await routes(low),{ridge:false,canal:false});assert.deepEqual(low.decisions[episode],[0]);
  await object(river.log,{x:17,y:11});
  const haul=await revealReply(page,action('tow'));
  await page.screenshot({path:path.join(art,'tracks-haul.png')});await haul.click();await dismiss();
  const bridge=await whenState(w=>w.decisions?.[episode]?.length===2,'杉木搭上对岸，送药人过渠');
  assert.deepEqual(bridge.decisions[episode],[0,0]);assert.deepEqual(bridge.player.bag,fork.player.bag);
  assert.deepEqual(await routes(bridge),{ridge:false,canal:true});assert.ok(bridge.visitors[guest]);
  const timber=bridge.waterDay.bridgeEvent,delivery=bridge.edits.evidence[episode+'/porter-pole'];
  const lowArrival=await cross(bridge,river.oldCanal);assert.deepEqual(lowArrival.causeEventIds,[timber]);
  const next=await published(fork,'回程的空筐'), manifest=next.pack.descriptor.manifest;
  const draft=JSON.parse(await readFile(path.join(root,'journeys',next.job.id,'state.json'),'utf8'));
  const sources=manifest.candidate.causeEventIds;
  for(const source of [timber,rope.eventId,common.eventId,delivery.eventId]) assert.ok(sources.includes(source),source);
  assert.ok(!sources.includes(highMark.eventId));assert.ok(manifest.candidate.requiredPackageHashes.includes(job.hash));
  const history=[...(draft.request.activity?.causalEvents ?? []).map(e=>({...e,id:e.eventId})),...(draft.request.relatedHistory ?? [])];
  const work=history.find(e=>e.id===timber),lesson=history.find(e=>e.id===rope.eventId);
  assert.equal(work?.payload.method,'tow');assert.equal(lesson?.payload.clueId,'tow-knot');
  await object(guest);await (await revealReply(page,'「过渠的药担」后来怎么样了？')).click();
  await (await revealReply(page,'托她带一株草药回苗床 · 1 草药')).click();await dismiss();
  const moved=await whenState(s=>s.edits?.people[guest]?.region==='woods','阿青背上草药回林地');
  assert.equal(moved.player.bag.herb,bridge.player.bag.herb-1);assert.equal(await page.evaluate(()=>performance.timeOrigin),secondPage);
  await page.route('**/packages/**',r=>r.abort('internetdisconnected'));await page.reload();await enterGame(page);
  const loaded=await saved();assert.deepEqual(await routes(loaded),{ridge:false,canal:true});
  assert.equal(loaded.waterDay.bridgeEvent,timber);assert.deepEqual(loaded.waterDay.clues['tow-knot'],rope);
  assert.deepEqual(loaded.edits.people[guest],moved.edits.people[guest]);assert.deepEqual(loaded.decisions[next.pack.region.id],[0]);assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'tracks-routes.json'),JSON.stringify({build:start.buildId,viewport:page.viewportSize(),scale:125,
    source:{terrainAndClues:'seed',author:'mock'},world:start.worldId,shared:{work:job.hash,comparison:common},
    ridge:{branch:high.branchId,mark:highMark,routes:await routes(high),crossed:highArrival,decisions:high.decisions[episode]},
    canal:{branch:fork.branchId,mark:rope,routesBeforeWork:await routes(low),routesAfterWork:await routes(bridge),timber:work,crossed:lowArrival,
      delivery,decisions:bridge.decisions[episode],authorRead:[lesson,work],follow:{name:next.pack.region.name,hash:next.job.hash,causes:sources},
      herbs:[bridge.player.bag.herb,moved.player.bag.herb],porterAfterReload:loaded.edits.people[guest]},
    offlineReopened:true,samePageWithinEachRoute:true,errors},null,2));
  console.log('同一存档走了北坡和旧渠。侧面牵木的经过进入下一稿，北驿的阿青接过草药，重开后仍在林地。');
}
