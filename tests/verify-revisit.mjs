import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';

// Open an actual earlier playthrough through the game's file picker; the author is disconnected.
export async function verifyRevisit({page,btn,saved,whenState,travel,origin,art,errors,replayDir}) {
  const file=path.join(replayDir,'world.json'),original=JSON.parse(await readFile(file,'utf8'));
  await page.keyboard.press('Escape');await btn('读取游戏').click();
  await page.locator('#backup-file').setInputFiles(file);
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),btn('确认载入').click()]);
  await enterGame(page);
  const fork=await saved(),reader=readPlayWorld(origin),{walk,dismiss}=walker(page,saved,whenState,reader.world);
  assert.equal(fork.worldId,original.worldId);assert.notEqual(fork.branchId,original.branchId);
  assert.deepEqual(fork.activePackages,original.activePackages);
  const packs=await Promise.all(fork.activePackages.map(r=>reader.load(r.contentHash)));
  assert.ok(packs.every(p=>p.descriptor.manifest.candidate.provenance.mode==='generated-data'));
  const pack=packs.find(p=>p.region.name==='药畦边的帮手'),region=pack.region,ref=pack.descriptor;
  await travel('林地','woods');
  const bed=(await reader.world(await saved())).catalog.locate(region.episode.anchor).place;
  await walk(p=>Math.abs(p.x-bed.x)+Math.abs(p.y-bed.y)===1);
  const guestId=ref.manifest.packageId+'/lan';
  const arrived=await whenState(s=>s.visitors?.[guestId],'小岚到苗圃');
  const g=arrived.visitors[guestId];await walk(p=>p.x===g.x && p.y===g.y);
  await page.locator('[data-context]').filter({hasText:'采药人小岚'}).waitFor();
  await page.keyboard.press('e');await page.getByRole('heading',{name:'采药人小岚',exact:true}).waitFor();
  await (await revealReply(page,'请小岚接手照料')).click();await dismiss();
  const settled=await whenState(s=>s.decisions?.[region.id]?.length===2,'当面托小岚照看药根');
  assert.deepEqual(settled.decisions[region.id],[0,0]);
  await page.keyboard.press('e');
  const testimony='药根移到畦边后，我会每天来看干湿。';
  await page.getByText(testimony,{exact:true}).waitFor();
  await page.screenshot({path:path.join(art,'stream-revisit-guest.png')});
  await dismiss();
  const before=await saved();
  await page.route('**/packages/**',r=>r.abort('internetdisconnected'));
  await page.reload();await enterGame(page);const after=await saved();
  assert.deepEqual(after.activePackages,before.activePackages);
  assert.deepEqual(after.visitors,before.visitors);assert.deepEqual(after.decisions,before.decisions);
  await page.keyboard.press('e');await page.getByRole('heading',{name:'采药人小岚',exact:true}).waitFor();
  const recalled=page.locator('[data-act^="topic:'+ref.contentHash+'|lan|"]');
  await (await revealReply(page,recalled)).click();await page.getByText(testimony,{exact:true}).waitFor();
  const decision=Object.values(after.experienceLedger).find(entry=>entry.contentHash===ref.contentHash && entry.state==='resolved');
  assert.ok(decision);
  const question=await revealReply(page,'「药畦边的帮手」后来怎么样了？');
  assert.equal(await question.getAttribute('data-act'),'news-ask:'+decision.eventId);
  await question.click();
  const offlineReply='暂时连不上行记服务，稍后会重试。';
  await page.getByText(offlineReply,{exact:true}).waitFor();
  assert.equal(await btn('我在这里听回信').count(),0);
  await whenState(s=>s.history.some(e=>e.text.includes('药畦边的帮手」后来怎么样了')),'采药人听到了玩家问的这件事');
  await page.screenshot({path:path.join(art,'stream-revisit-offline.png')});
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'stream-revisit.json'),JSON.stringify({source:'generated-data',author:'offline',
    originalBranch:original.branchId,branch:after.branchId,build:after.buildId,viewport:page.viewportSize(),scale:125,
    exact:after.activePackages.map(r=>[r.regionId,r.contentHash]),guest:{id:guestId,...g},choices:after.decisions[region.id],
    precedingAction:before.history.filter(e=>e.text.includes('小岚')).slice(-4),testimony,askedAbout:decision.eventId,
    offlineReply,offlineRestored:true,errors},null,2));
  console.log('真实作者写的药畦和采药人按原版本回到游戏。与来客同格交谈、托付药根、离线重开和回顾均成功。');
}
