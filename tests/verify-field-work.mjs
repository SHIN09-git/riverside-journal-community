import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {river} from '../content/seed/water-day.ts';
import {enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayReport} from '../scripts/play-report.mjs';

export async function verifyFieldWork({page,saved,whenState,travel,until,origin,art,temp,errors}) {
  const slow=process.argv.includes('--slow-author'),output=slow?'field-work-slow':'field-work';
  const reader=readPlayWorld(origin),{object,dismiss}=walker(page,saved,whenState,reader.world);
  const start=await saved(), target={worldId:start.worldId,branchId:start.branchId}, root=path.join(temp,'runtime');
  const pageId=await page.evaluate(()=>performance.timeOrigin);
  const doWork=async(id,action,side)=>{
    await object(id,side);
    await (await revealReply(page,page.locator('[data-act="water:'+action+'"]'))).click();
    await dismiss();
  };
  await doWork(river.ruler,'measure');
  const job=await until(async()=>{
    const s=await(await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json();
    const first=s.recent.find(j=>j.number===1);
    if(first && ['failed','capability_gap','superseded'].includes(first.stage)) throw Error(JSON.stringify(first));
    return first?.stage==='published' && first;
  },'量水尺引出的旧地内容');
  const pack=await reader.load(job.hash),id=pack.region.id,guest=pack.descriptor.manifest.packageId+'/porter';
  assert.equal(pack.descriptor.manifest.candidate.provenance.mode,'mock');
  assert.ok(pack.descriptor.manifest.candidate.requiredCapabilities.includes('field-work/v1'));
  assert.ok(pack.region.episode.site===null && pack.region.episode.moments.every(n=>n.on==='work'));
  await whenState(s=>s.activePackages.some(p=>p.contentHash===job.hash),'机会在旧地图接入');
  await object(river.gate);await dismiss();
  await doWork(river.gate,'mill');
  assert.equal((await saved()).decisions?.[id],undefined);
  await travel('林地','woods');
  await doWork(river.log,'push',{x:16,y:12});
  assert.equal((await saved()).pendingWork?.[id],undefined);
  await doWork(river.log,'push',{x:17,y:12});
  const early=await saved(), proof=early.pendingWork?.[id]?.[river.log+'#bridge']?.eventId;
  assert.ok(early.waterDay.bridge && proof && !early.decisions?.[id]);
  await travel('河岸镇','town');
  await doWork(river.gate,'nursery');
  const complete=await whenState(s=>s.decisions?.[id]?.length===2,'分水后沿用已经搭好的桥');
  assert.deepEqual(complete.decisions[id],[0,0]);
  const evidence=complete.edits.evidence[id+'/porter-pole'];assert.equal(evidence.at,river.freight);
  assert.equal(evidence.hash,job.hash);
  assert.ok(!complete.pendingWork?.[id] && complete.visitors[guest]);
  await travel('北路','road');await object(guest);
  await page.getByRole('heading',{name:'送药人阿青',exact:true}).waitFor();
  const askPorter=async()=>{
    const ask=await revealReply(page,'「过渠的药担」后来怎么样了？');
    assert.equal(await ask.getAttribute('data-act'),'news-ask:'+evidence.eventId);
    await ask.click();await page.getByRole('button',{name:'聊点别的',exact:true}).waitFor();
  };
  await askPorter();
  const pay=page.getByRole('button',{name:'托她带一株草药回苗床 · 1 草药',exact:true});
  let writingWhenAsked;
  if(!await pay.isVisible()) {
    await page.getByRole('button',{name:'我先去别处看看',exact:true}).click();
    await object(river.freight);await page.getByText(evidence.text,{exact:true}).waitFor();await dismiss();
    await object(guest);await askPorter();
    const wait=page.getByRole('button',{name:'我在这里听回信',exact:true});
    if(slow) {
      await wait.waitFor();
      const status=await (await fetch(origin+'/api/journey/director?'+new URLSearchParams({...target,subject:evidence.eventId}))).json();
      const writing=status.recent.find(j=>['queued','running','validating'].includes(j.stage) &&
        !j.deliveredCauseIds && j.topicEventIds?.includes(evidence.eventId));
      assert.ok(writing || status.pendingSubjectEventId===evidence.eventId,'阿青在草稿出来前已经知道这次问路有回音可等');
      writingWhenAsked=writing?{id:writing.id,stage:writing.stage,topics:writing.topicEventIds}:
        {stage:'pending',subject:status.pendingSubjectEventId};
      await wait.click();
      await page.getByText('有回音我就招呼你。',{exact:true}).waitFor();
    } else {
      await pay.or(wait).first().waitFor();
      if(!await pay.isVisible() && await wait.isVisible()) await wait.click();
    }
  }
  await pay.waitFor();
  await page.screenshot({path:path.join(art,output+'-porter.png')});
  assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
  const report=await until(async()=>{
    const r=await readPlayReport(root,target),j=r.jobs.find(j=>j.jobId===job.id);
    return j?.outcomes.length===2 && j;
  },'两条现场因果已抵达服务器');
  assert.equal(report.firsthand.id,proof);
  const dir=path.join(root,'observations',target.worldId,target.branchId),events=[];
  for(const name of await readdir(dir)) if(name.startsWith('batch-') && name.endsWith('.json'))
    events.push(...JSON.parse(await readFile(path.join(dir,name),'utf8')).events);
  const origins=report.outcomes.map(o=>events.find(e=>e.eventId===o.id).causeEventIds);
  assert.ok(origins[0].includes(complete.waterDay.allocationEvent) && origins[1].includes(proof));
  const nextJob=await until(async()=>{
    const director=await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json();
    return director.recent.find(j=>j.stage==='published' && j.name==='回程的空筐');
  },'送药人依照前一次卸担的结果准备回程');
  const nextPack=await reader.load(nextJob.hash),nextId=nextPack.region.id,nextCandidate=nextPack.descriptor.manifest.candidate;
  assert.equal(nextPack.region.episode.anchor,guest);
  assert.ok(nextCandidate.requiredPackageHashes.includes(job.hash));
  assert.ok(nextCandidate.causeEventIds.includes(report.outcomes[1].id));
  assert.ok(nextCandidate.causeEventIds.includes(complete.waterDay.allocationEvent));
  const beforeReturn=await whenState(s=>s.activePackages.some(p=>p.contentHash===nextJob.hash),'回程的机会在同一页接入');
  await page.getByText(nextPack.region.episode.moments[0].text,{exact:true}).waitFor();
  await page.getByRole('button',{name:'这件事我不参与',exact:true}).waitFor();
  await pay.click();
  await dismiss();
  const moved=await whenState(s=>s.edits?.people[guest]?.region==='woods','阿青带着托付的草药抵达苗床');
  assert.deepEqual(moved.decisions[nextId],[0]);
  assert.equal(moved.player.bag.herb,beforeReturn.player.bag.herb-1);
  assert.equal((await reader.world(moved)).catalog.locate(guest).region.id,'woods');
  await travel('林地','woods');await object(guest);
  const testimony='我把你装进筐里的草药一并背回来了。';
  await page.getByText(testimony,{exact:true}).waitFor();
  await page.screenshot({path:path.join(art,output+'-nursery.png')});await dismiss();
  const followup=await until(async()=>{
    const r=await readPlayReport(root,target),j=r.jobs.find(j=>j.jobId===nextJob.id);
    const questions=r.inquiries.filter(q=>q.person===guest && q.subjectEventId===report.outcomes[1].id);
    return j?.outcomes.some(e=>e.kind==='choice_committed') && questions.some(q=>q.heardAt && q.answeredBy===nextJob.hash) && {job:j,questions};
  },'托付草药的决定已抵达服务器');
  const returnReport=followup.job;
  if(slow) {
    assert.ok(writingWhenAsked);
    if(writingWhenAsked.stage==='pending') assert.ok(nextCandidate.causeEventIds.includes(writingWhenAsked.subject));
    else assert.equal(writingWhenAsked.id,nextJob.id);
    const [left,stayed]=followup.questions;
    assert.equal(left.heardAt,null);assert.equal(left.confirmedWaitMs,0);
    assert.equal(stayed.alreadyAvailable,false);
    assert.deepEqual(stayed.waits.map(w=>w.reason),['answer']);
    assert.ok(stayed.confirmedWaitMs>0 && stayed.confirmedWaitMs<=stayed.untilAvailableMs);
  }
  const water=complete.waterDay.allocationEvent;
  if(returnReport.trigger.id!==water) {
    const arrival=events.find(e=>e.eventId===returnReport.trigger.id);
    const shipment=events.find(e=>e.eventId===returnReport.planEvent.id);
    assert.equal(arrival?.kind,'region_entered');
    assert.equal(arrival.payload.to,'road');
    assert.equal(shipment?.eventId,beforeReturn.waterDay.shipments.nursery.deliveredBy);
    assert.equal(shipment.kind,'shipment_arrived');
    assert.deepEqual(shipment.causeEventIds,[arrival.eventId,water]);
  }
  const retained=(await saved()).activePackages;
  assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
  await page.route('**/packages/**',r=>r.abort('internetdisconnected'));
  await page.reload();await enterGame(page);
  const loaded=await saved();
  assert.deepEqual(loaded.activePackages,retained);
  assert.deepEqual(loaded.edits.evidence[id+'/porter-pole'],evidence);
  assert.deepEqual(loaded.decisions[id],[0,0]);assert.deepEqual(loaded.visitors[guest],complete.visitors[guest]);
  assert.deepEqual(loaded.decisions[nextId],[0]);assert.deepEqual(loaded.edits.people[guest],moved.edits.people[guest]);
  await object(guest);
  await (await revealReply(page,page.locator('[data-act^="topic:'+nextJob.hash+'|return-load|"]'))).click();
  await page.getByText(testimony,{exact:true}).waitFor();assert.deepEqual(errors,[]);
  await dismiss();await object(guest);
  const oldQuestion=page.getByRole('button',{name:'「过渠的药担」后来怎么样了？',exact:true,includeHidden:true});
  const newQuestion=page.getByRole('button',{name:'「回程的空筐」后来怎么样了？',exact:true,includeHidden:true});
  assert.equal(await newQuestion.count(),1);assert.equal(await oldQuestion.count(),0);
  await dismiss();
  const journal=page.locator('#journal > summary');
  await journal.click();await page.locator('[data-page="goals"]').click();
  await (await revealReply(page,page.locator('[data-track="'+id+'"]'))).click();
  await whenState(s=>s.pinnedGoal===id,'重新钉住过渠的药担');await journal.click();
  await object(guest);
  const older=await revealReply(page,oldQuestion),subject=report.outcomes[1].id;
  assert.equal(await older.getAttribute('data-act'),'news-ask:'+subject);
  assert.equal(await newQuestion.count(),1);
  await page.screenshot({path:path.join(art,output+'-two-questions.png')});
  await older.click();
  await page.getByLabel('人物台词',{exact:true}).getByText(testimony,{exact:true}).waitFor();
  const recall=await until(async()=>{
    const r=await readPlayReport(root,target);
    return r.inquiries.findLast(q=>q.person===guest && q.subjectEventId===subject && q.askedAt>followup.questions.at(-1).askedAt && q.heardAt);
  },'在林地听到原先过渠那件事的回音');
  assert.equal(recall.answeredBy,nextJob.hash);
  assert.equal(recall.witnessEventId,moved.edits.people[guest].eventId);
  await dismiss();await object(river.grower);
  assert.equal(await oldQuestion.count(),0);
  assert.deepEqual((await saved()).player.bag,loaded.player.bag);assert.deepEqual(errors,[]);
  await writeFile(path.join(art,output+'.json'),JSON.stringify({source:'mock',target,build:start.buildId,viewport:page.viewportSize(),
    scale:125,samePage:true,offlineReopened:true,job:report.jobId,hash:job.hash,cause:report.trigger,
    work:pack.region.episode.moments.map(n=>n.at),firstPhysicalAction:report.firsthand,outcomes:origins,
    bridge:proof,water:complete.waterDay.allocationEvent,evidence,guest:{id:guest,atFreight:complete.visitors[guest],atNursery:loaded.edits.people[guest]},recall,
    returnJourney:{job:nextJob.id,hash:nextJob.hash,requires:nextCandidate.requiredPackageHashes,causes:nextCandidate.causeEventIds,
      trigger:returnReport.trigger,planEvent:returnReport.planEvent,writingWhenAsked,inquiries:followup.questions,outcomes:returnReport.outcomes,herbs:[beforeReturn.player.bag.herb,moved.player.bag.herb],testimony},errors},null,2));
  console.log('先搭杉木桥，再开东渠。两段同页接入，在北驿托阿青带草药回苗床，离线重开可在林地找同一人重听约定。');
}
