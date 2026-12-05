import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {river} from '../content/seed/water-day.ts';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayWorld} from './play-world.mjs';
import {readPlayReport} from '../scripts/play-report.mjs';

export async function verifyRestoredPromise({page,btn,saved,whenState,until,travel,origin,art,temp,errors}) {
  const unheard=process.argv.includes('--unheard'),writing=process.argv.includes('--writing');
  const label=unheard?'unheard':writing?'writing':'acknowledged';
  const root=path.join(temp,'runtime'), before=await saved(),reader=readPlayWorld(origin);
  const {object,dismiss}=walker(page,saved,whenState,reader.world);
  const words='我想从林地登上分岔岭，沿北坡去找驿站的脚夫。';
  const target=s=>({worldId:s.worldId,branchId:s.branchId});
  const status=async (s,subject)=>(await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(
    subject?{...target(s),subject}:target(s)))).json());
  const stateFile=id=>readFile(path.join(root,'journeys',id,'state.json'),'utf8').then(JSON.parse);
  async function published(s,detail) {
    return until(async()=>{
      const jobs=(await status(s)).recent,job=jobs.find(j=>j.story?.detail===detail);
      if(job && ['failed','superseded','cancelled','timed_out'].includes(job.stage)) throw Error(JSON.stringify(job));
      return job?.stage==='published' && job;
    },'读到这次托付的回信 '+detail);
  }
  async function checkpoint() {
    await page.keyboard.press('Escape');await btn('保存游戏').click();
    await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();await dismiss();
    return saved();
  }
  async function restore(s) {
    await page.keyboard.press('Escape');await btn('读取游戏').click();await page.locator('[data-act="load-manual"]').click();await btn('确认载入').click();
    const fork=await whenState(w=>w.branchId!==s.branchId,'载入手动存档');await enterGame(page);
    return fork;
  }
  async function latest(s) {
    const file=path.join(root,'observations',s.worldId,s.branchId,'latest.json');
    return until(async()=>{try{return JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT') throw e;}},'作者接到当前存档的观察');
  }
  const dir=s=>path.join(root,'observations',s.worldId,s.branchId);
  async function events(s) {
    return (await Promise.all((await readdir(dir(s))).filter(f=>f.startsWith('batch-')).map(async f=>
      JSON.parse(await readFile(path.join(dir(s),f),'utf8')).events))).flat();
  }
  async function askElder(intent) {
    await object(river.elder);
    const ask=await revealReply(page,'婆婆，上次托您打听的事有消息吗？');
    assert.equal(await ask.getAttribute('data-act'),'news-ask:'+intent);
    await ask.click();await btn('聊点别的').waitFor();
  }
  const archiveReceipts=[];
  if(unheard) {
    await page.route(/\/api\/journey\/(activity|actions)$/,r=>r.request().postDataJSON().target.branchId===before.branchId?r.abort('internetdisconnected'):r.continue());
    await page.route('**/api/journey/checkpoint-events',async r=>{
      const request=r.request().postDataJSON(),response=await r.fetch(),ack=await response.json();
      archiveReceipts.push({target:request.target,restoredBranchId:request.restoredBranchId,accepted:ack.acceptedEventIds,duplicates:ack.duplicateEventIds});
      if(archiveReceipts.length===1) return r.abort('connectionreset');
      await r.fulfill({response});
    });
  }
  const block='**/api/packages?*',hold=r=>r.fulfill({json:[]});
  if(!unheard && !writing) await page.route(block,hold);
  let oldJob,afterBackup;
  try {
    await object(river.elder);await page.getByLabel('我有自己的打算').fill(words);await btn('告诉婆婆').click();
    await page.locator('dialog').waitFor({state:'hidden'});
    const seed=await checkpoint(),intent=seed.intentEvents[river.elder];
    assert.equal(seed.activePackages.length,0);assert.equal(seed.elderLead.words,words);
    if(unheard) {
      await object(river.elder);await (await revealReply(page,'婆婆，我改主意了')).click();await btn('我去梯田找粮仓').click();await page.locator('dialog').waitFor({state:'hidden'});
      afterBackup=(await saved()).intentEvents[river.elder];assert.notEqual(afterBackup,intent);
    } else if(writing) {
      oldJob=await until(async()=>(await status(seed)).recent.find(j=>j.story?.detail===words && j.stage==='running'),'读档时原作者正在写');
    } else {
      oldJob=await published(seed,words);await page.unroute(block,hold);
      await whenState(s=>s.activePackages.some(p=>p.contentHash===oldJob.hash),'原来的一次游玩收到回信');
    }
    const fork=await restore(seed),documentId=await page.evaluate(()=>performance.timeOrigin);
    assert.equal(fork.intentEvents[river.elder],intent);assert.deepEqual(fork.activePackages,[]);
    const snapshot=await latest(fork);assert.equal(snapshot.worldSummary.candidateFacts.intents[river.elder],intent);
    assert.ok(snapshot.worldSummary.leads.some(l=>l.detail===words));
    if(writing) {
      await until(async()=>(await status(fork,intent)).recent.some(j=>j.topicEventIds?.includes(intent) && j.stage==='running'),
        '重新问婆婆前，作者已在续写存档里的原话');
      await askElder(intent);await btn('我在这里听回信').click();
      await page.getByText('有回音我就招呼你。',{exact:true}).waitFor();
    }
    const answer=await published(fork,words).catch(async error=>{
      const {recent}=await status(fork);
      const evidence={source:'mock',build:fork.buildId,mode:label,savedIntent:intent,savedWords:words,
        restored:target(fork),observedIntent:snapshot.worldSummary.candidateFacts.intents[river.elder],
        visible:await page.locator('#quest').innerText(),jobs:recent.map(j=>({id:j.id,stage:j.stage,name:j.name})),
        originalJobs:(await status(seed)).recent.map(j=>({id:j.id,stage:j.stage,name:j.name}))};
      await writeFile(path.join(art,'promise-missing-'+label+'.json'),JSON.stringify(evidence,null,2));
      throw Error(error.message+' '+JSON.stringify(evidence));
    });
    const active=await whenState(s=>s.activePackages.some(p=>p.contentHash===answer.hash),'留在原地收到分岔岭的回音');
    const pack=await reader.load(answer.hash),job=await stateFile(answer.id),entry=pack.region.id;
    assert.equal(pack.region.name,'分岔岭');assert.equal(pack.descriptor.manifest.candidate.provenance.mode,'mock');
    assert.deepEqual(pack.descriptor.manifest.candidate.target,target(fork));assert.ok(pack.region.causeEventIds.includes(intent));
    assert.equal(job.basis.eventId,intent);assert.ok(job.request.activity.causalEvents.some(e=>e.eventId===intent && e.payload.words===words));
    assert.ok(!oldJob || oldJob.hash!==answer.hash && !active.activePackages.some(p=>p.contentHash===oldJob.hash));
    assert.deepEqual(active.player.bag,seed.player.bag);assert.deepEqual(active.quest,seed.quest);
    const original=(await events(seed)).filter(e=>e.kind==='intent_expressed');
    assert.deepEqual(original.map(e=>e.eventId),[intent]);
    assert.ok(!(await events(fork)).some(e=>e.branchId!==fork.branchId || e.kind==='intent_expressed'));
    if(writing) {
      const old=(await status(seed)).recent.find(j=>j.id===oldJob.id);
      assert.equal(old?.stage,'cancelled');assert.ok(!old.hash);oldJob=old;
    }
    if(unheard) {
      assert.equal((await status(seed)).total,0);
      await until(()=>archiveReceipts.some(a=>a.duplicates?.includes(intent)),'回执丢失后按原分支补发同一句话');
      assert.ok(archiveReceipts.every(a=>a.target.branchId===seed.branchId && a.restoredBranchId===fork.branchId));
      assert.ok(archiveReceipts[0].accepted.includes(intent));
      const pending=await until(async()=>{
        const ids=await page.evaluate(()=>new Promise((resolve,reject)=>{
          const q=indexedDB.open('riverside-journal');
          q.onerror=()=>reject(q.error);q.onsuccess=()=>{
            const db=q.result,tx=db.transaction('author_outbox'),all=tx.objectStore('author_outbox').getAll();
            all.onsuccess=()=>resolve(all.result.map(e=>e.eventId));tx.oncomplete=()=>db.close();
          };
        }));
        return !ids.includes(intent) && ids;
      },'原口信获回执，存档后的改口仍留在原分支');
      assert.ok(pending.includes(afterBackup));
    }
    if(!writing) await askElder(intent);
    await page.locator('#talk-lines').filter({hasText:'分岔岭'}).waitFor();
    const reply=await page.locator('#talk-lines').innerText();
    await page.screenshot({path:path.join(art,'restored-promise-'+label+'.png')});await dismiss();
    await travel('林地','woods');await travel('分岔岭',entry);await travel('北路','road');
    const arrived=await whenState(s=>s.decisions?.[entry]?.[0]===1,'沿回信里的分岔岭走到北驿');
    assert.equal(await page.evaluate(()=>performance.timeOrigin),documentId);
    const {report,question}=await until(async()=>{
      const r=await readPlayReport(root,target(fork)),report=r.jobs.find(j=>j.hash===answer.hash && j.outcomes.length);
      const question=r.inquiries.find(q=>q.subjectEventId===intent && q.person===river.elder && q.answeredBy===answer.hash && q.heardAt);
      return report && question && {report,question};
    },'井边听到答复，北坡留下过路记录');
    assert.equal(question.alreadyAvailable,!writing);
    if(writing) {
      assert.deepEqual(question.waits.map(w=>w.reason),['answer']);
      assert.ok(question.confirmedWaitMs>0);
    }
    assert.equal(report.trigger?.id,intent);assert.equal(report.trigger.checkpointBranch,seed.branchId);
    assert.ok(report.trigger.at>0 && report.times.observationAccepted===report.trigger.acceptedAt);
    const answered=await checkpoint(),again=await restore(answered);
    assert.deepEqual(again.decisions[entry],arrived.decisions[entry]);
    await latest(again);await travel('河岸镇','town');
    await object(river.ruler);await (await revealReply(page,page.locator('[data-act="water:measure"]'))).click();await dismiss();
    const independent=await until(async()=>(await status(again)).recent.find(j=>j.stage==='published'),'量水尺接出一件新事');
    assert.equal(independent.name,'过渠的药担');assert.ok(!(await status(again)).recent.some(j=>j.story?.detail===words));
    await object(river.elder);await (await revealReply(page,'婆婆，我改主意了')).click();await btn('我去梯田找粮仓').click();await page.locator('dialog').waitFor({state:'hidden'});
    const revised=await whenState(s=>s.elderLead==='terraces','当面改问梯田');const secondIntent=revised.intentEvents[river.elder];
    const second=await published(again,'桑婆婆想知道梯田边的粮仓能不能收下新麦。');
    const secondPack=await reader.load(second.hash);assert.ok(secondPack.region.causeEventIds.includes(secondIntent));
    assert.ok(!secondPack.region.causeEventIds.includes(intent));
    await whenState(s=>s.activePackages.some(p=>p.contentHash===second.hash) && s.activePackages.some(p=>p.contentHash===answer.hash),'旧路和新问到的梯田都能走');
    assert.deepEqual(errors,[]);
    await writeFile(path.join(art,'restored-promise-'+label+'.json'),JSON.stringify({source:'mock',build:seed.buildId,
      viewport:page.viewportSize(),scale:125,mode:label,original:{...target(seed),words,intent,through:seed.eventSeq,
        job:oldJob && {id:oldJob.id,stage:oldJob.stage,hash:oldJob.hash,reason:oldJob.error},afterBackup,archiveReceipts},
      restored:{...target(fork),reply,job:answer.id,hash:answer.hash,basis:job.basis,trigger:report.trigger,causes:report.causes,
        observedWords:job.request.activity.causalEvents.find(e=>e.eventId===intent)?.payload.words,question,
        choice:arrived.decisions[entry],outcomes:report.outcomes},
      afterAnsweredBackup:{...target(again),remembered:answer.hash,independent:independent.name,revised:secondIntent,newAnswer:second.name,
        causes:secondPack.region.causeEventIds},samePageFromRestoredSaveToNorth:true,errors},null,2));
    console.log('从回信抵达前的存档继续，在井边听到原话的回音并沿北坡到达北驿。回信已入档时，量水尺和改问梯田分别引出新事。');
  } finally {if(!unheard && !writing) await page.unroute(block,hold);}
}
