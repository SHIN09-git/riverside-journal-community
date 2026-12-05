import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayWorld} from './play-world.mjs';
import {river} from '../content/seed/water-day.ts';
import {readPlayReport} from '../scripts/play-report.mjs';

export async function verifyExperience({page,btn,saved,tile,whenState,travel,until,origin,art,temp,errors}) {
  const mode=process.argv.includes('--open')?'open':process.argv.includes('--decline')?'declined':'resolved';
  const reader=readPlayWorld(origin),{object,dismiss}=walker(page,saved,whenState,reader.world);
  const start=await saved(),sign='seed/woods/sign';
  const jobs=async s=>(await (await fetch(origin+'/api/journey/director?'+new URLSearchParams({worldId:s.worldId,branchId:s.branchId}))).json()).recent;
  const readJob=id=>readFile(path.join(temp,'runtime','journeys',id,'state.json'),'utf8').then(JSON.parse);
  async function water(at,action) {
    await object(at);
    await (await revealReply(page,page.locator('[data-act="water:'+action+'"]'))).click();
    await dismiss();
  }
  async function published(s,name) {
    const job=await until(async()=>(await jobs(s)).find(j=>j.name===name && j.hash),name+' 已写好');
    await whenState(now=>now.activePackages.some(p=>p.contentHash===job.hash),name+' 已可玩');
    return job;
  }
  await travel('林地','woods');await tile(10,15);
  await whenState(s=>s.player.bag.herb===2,'亲手采药');
  const first=await published(start,'林缘的留种地'),original=await reader.load(first.hash);
  const id=original.region.id,pattern=original.descriptor.manifest.candidate.novelty.structure;
  await object(sign);
  if(mode!=='open') {
    const answer=mode==='declined'?'refuse:'+id+':seed':'event:'+id+':seed:1';
    await (await revealReply(page,page.locator('[data-act="'+answer+'"]'))).click();
    await whenState(s=>Object.values(s.experienceLedger ?? {}).some(e=>e.contentHash===first.hash && e.state===mode),'保留林地的答复');
  }
  await dismiss();
  await page.keyboard.press('Escape');await btn('保存游戏').click();
  await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();await dismiss();
  const backup=await saved();
  await travel('河岸镇','town');await water(river.gate,'nursery');
  const salve='湿畦的第一钵药',later=await published(start,salve);
  await page.keyboard.press('Escape');await btn('读取游戏').click();
  await page.locator('[data-act="load-manual"]').click();await btn('确认载入').click();
  const fork=await whenState(s=>s.branchId!==start.branchId,'从林地备份另走一趟');await enterGame(page);
  assert.deepEqual(fork.player.bag,backup.player.bag);assert.deepEqual(fork.decisions,backup.decisions);
  assert.ok(!fork.activePackages.some(p=>p.contentHash===later.hash));
  const pageId=await page.evaluate(()=>performance.timeOrigin);
  await tile(6,10);
  const wheat=await whenState(s=>s.player.bag.grain===backup.player.bag.grain+1,'在林地另采一份麦');
  const cause=wheat.history.findLast(e=>e.kind==='gather').eventId;
  const next=await until(async()=>(await jobs(fork)).find(j=>j.triggerEventId===cause && ['published','failed'].includes(j.stage)),'这次采集已验证新稿');
  const job=await readJob(next.id);
  const remembered=job.request.recentPlay.map(p=>({name:p.name,pattern:p.pattern,lastAction:p.lastAction}));
  const open=job.request.publicOpportunities;
  const evidence={source:'mock',buildId:start.buildId,viewport:page.viewportSize(),uiScalePercent:125,mode,original:{name:first.name,hash:first.hash,pattern},
    backup:{branchId:start.branchId,throughEventSeq:fork.ancestry.at(-1).throughEventSeq},later:{name:later.name,hash:later.hash},
    branchId:fork.branchId,cause,remembered,open,draft:{stage:next.stage,name:next.name,hash:next.hash,pattern:job.play?.pattern,attempts:job.attempts.map(a=>a.error)}};
  if(next.hash && job.play?.pattern===pattern) {
    await whenState(s=>s.activePackages.some(p=>p.contentHash===next.hash),'重复的留种邀约进入存档');
    await writeFile(path.join(art,'experience-duplicate-'+mode+'.json'),JSON.stringify(evidence,null,2));
    assert.fail('读档后出现同一玩法 '+JSON.stringify(evidence));
  }
  assert.equal(job.attempts.length,2);assert.match(job.attempts[0].error,/林缘的留种地.*操作顺序/);
  assert.equal(remembered.some(p=>p.pattern===pattern),mode!=='open');
  assert.equal(open.some(p=>p.installed && p.pattern===pattern),mode==='open');
  assert.ok(!open.some(p=>p.name===salve));
  const after=await saved();assert.deepEqual(after.player.bag,wheat.player.bag);
  let follow,done;
  if(mode==='resolved') {
    assert.equal(next.stage,'published');assert.equal(next.name,'两笔药账');
    const pack=await reader.load(next.hash),candidate=pack.descriptor.manifest.candidate;
    const oldReceipt=Object.values(backup.experienceLedger).find(e=>e.contentHash===first.hash && e.state==='resolved');
    assert.equal(remembered.find(p=>p.pattern===pattern).lastAction.eventId,oldReceipt.eventId);
    assert.ok(candidate.causeEventIds.includes(oldReceipt.eventId) && candidate.causeEventIds.includes(cause));
    assert.notEqual(candidate.novelty.structure,pattern);
    await whenState(s=>s.activePackages.some(p=>p.contentHash===next.hash),'换粮的回音接入林地');
    await object(sign);
    const hint=page.locator('#dialog-body').getByText(pack.region.episode.moments[0].text,{exact:false}).first();
    if(!await hint.isVisible()) await (await revealReply(page,next.name)).click();
    await hint.waitFor();await dismiss();
    await travel('河岸镇','town');await travel('北路','road');await water(river.freight,'barter-herb');
    done=await whenState(s=>s.decisions?.[pack.region.id]?.length===1,'新收的麦在北驿换回草药');
    assert.equal(done.player.bag.herb,after.player.bag.herb+1);assert.equal(done.player.bag.grain,after.player.bag.grain-1);
    const note=done.edits.evidence[pack.region.id+'/second-entry'];
    assert.equal(note.at,sign);assert.equal(note.hash,next.hash);
    await travel('河岸镇','town');await travel('林地','woods');await object(sign);
    const witness=pack.region.episode.moments[0].choices[0].witness.text;
    const words=page.getByText(witness,{exact:false}).first();
    if(!await words.isVisible()) await (await revealReply(page,'「'+next.name+'」后来怎么样了？')).click();
    await words.waitFor();await page.screenshot({path:path.join(art,'experience-ledger.png')});await dismiss();
    const report=await readPlayReport(path.join(temp,'runtime'),{worldId:fork.worldId,branchId:fork.branchId});
    const reportJob=report.jobs.find(j=>j.jobId===next.id),sale=reportJob.causes.find(c=>c.id===oldReceipt.eventId);
    const harvest=reportJob.causes.find(c=>c.id===cause);
    assert.equal(sale.checkpointBranch,start.branchId);assert.equal(sale.kind,'choice_committed');
    assert.ok(sale.at>0 && sale.acceptedAt>0);assert.equal(harvest.kind,'resources_gathered');
    assert.equal(harvest.checkpointBranch,undefined);assert.equal(reportJob.trigger.id,cause);
    assert.equal(report.play.actionsByKind.choice_committed ?? 0,0);
    assert.ok(!report.jobs.some(j=>j.hash===later.hash));
    follow={name:next.name,hash:next.hash,causes:candidate.causeEventIds,receipts:reportJob.causes,bagBefore:after.player.bag,bagAfter:done.player.bag,witness,note};
  } else {
    assert.equal(next.stage,'failed');assert.match(job.attempts[1].error,/林缘的留种地.*操作顺序/);
    await travel('河岸镇','town');await water(river.gate,'nursery');
    const distinct=await published(fork,salve),pack=await reader.load(distinct.hash);
    assert.notEqual(pack.descriptor.manifest.candidate.novelty.structure,pattern);
    await travel('林地','woods');await water(river.bed,'make-balm');
    done=await whenState(s=>s.decisions?.[pack.region.id]?.length===1,'用亲手采的药制膏');
    assert.equal(done.player.bag.herb,after.player.bag.herb-1);assert.equal(done.waterDay.provisions.balm,1);
    follow={name:distinct.name,hash:distinct.hash,bagBefore:after.player.bag,bagAfter:done.player.bag,balm:done.waterDay.provisions.balm};
  }
  assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
  const beforeReload=await saved();
  await page.route('**/packages/**',r=>r.abort('internetdisconnected'));await page.reload();await enterGame(page);
  const restored=await saved();assert.deepEqual(restored.decisions,beforeReload.decisions);assert.deepEqual(restored.player.bag,beforeReload.player.bag);
  assert.deepEqual(restored.edits,beforeReload.edits);assert.deepEqual(restored.waterDay.provisions,beforeReload.waterDay.provisions);assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'experience-'+mode+'.json'),JSON.stringify({...evidence,follow,samePage:true,reopened:true},null,2));
  console.log('读档保留林地邀约的实际状态 '+mode+'，拦下重稿后走完「'+follow.name+'」，重开后果一致。');
}
