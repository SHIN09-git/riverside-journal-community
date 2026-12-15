import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {white} from '../src/contracts/whitebriar.ts';
import {openingRoutes} from '../src/world/opening-interview.ts';
import {enterGame,screenTile} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';

export async function verifyRevisionOpening({page,saved,whenState,until,origin,art,temp,mode,buildId,errors,profile}) {
  assert.equal(mode,'mock');
  const health=await (await fetch(origin+'/api/health')).json();
  const report={buildId,mode,authorRuntimeRevision:health.authorRuntimeRevision,
    delayMs:Number(process.env.RIVERSIDE_TEST_DELAY_MS ?? 1100),operator:'自动操作实际浏览器',
    offline:process.argv.includes('--opening-offline'),pages:{}};
  const start=await saved();
  const director=async(s=start)=>await(await fetch(origin+'/api/journey/director?'+new URLSearchParams({worldId:s.worldId,branchId:s.branchId}))).json();
  const actions=new Map();
  page.on('response',async response=>{
    if(!response.url().endsWith('/api/journey/actions') || !response.ok()) return;
    try {
      const ack=await response.json(),batch=response.request().postDataJSON();
      const accepted=new Set([...(ack.acceptedEventIds ?? []),...(ack.duplicateEventIds ?? [])]);
      for(const event of batch.events) if(accepted.has(event.eventId)) actions.set(event.eventId,event);
    } catch { /* A reload can close an activity response that the next visit will resend. */ }
  });
  const button=(command,screen=page)=>screen.locator('[data-act="'+command+'"]');
  const say=()=>page.locator('#talk-lines').innerText();
  const hud=screen=>screen.locator('#quest').innerText();
  const shot=(name,screen=page)=>screen.screenshot({path:path.join(art,name+'.png')});
  const {object,dismiss,walk}=walker(page,saved,whenState,undefined,true);
  const openingJobs=async()=> (await director()).recent.filter(j=>j.triggerEventId===report.intent.eventId);
  const jobFile=(job,file)=>path.join(temp,'runtime','journeys',job.id,file);
  const persistedRequest=job=>until(()=>readFile(jobFile(job,'request.json'),'utf8').then(JSON.parse)
    .catch(error=>{if(error.code==='ENOENT') return false;throw error;}),'后台持久路引');
  const block='**/api/journey/**',disconnect=route=>route.abort('connectionrefused');
  const waybill=page.locator('#waybill-progress');
  report.target={worldId:start.worldId,branchId:start.branchId};
  try {
    await whenState(s=>s.whitebriar.interview?.greeted,'开场招呼已保存');
    await page.locator('#float-note').filter({hasText:'先来我这儿认认路'}).waitFor();
    report.initial={hud:await hud(page),pin:await page.locator('#mini-target').getAttribute('title'),
      greeting:await page.locator('#float-note').textContent(),ivyInView:(await screenTile(page,14,10)).visible};
    assert.match(report.initial.hud,/先定一个去处[\s\S]*引路人伊芙/);
    assert.equal(report.initial.pin,'引路人伊芙');
    assert.match(report.initial.greeting,/先来我这儿认认路/);
    assert.equal(report.initial.ivyInView,true);
    await shot('01-出生与伊芙标记');

    await object(white.ivy);
    report.pages.hello=await say();
    assert.match(report.pages.hello,/我叫伊芙/);
    await button('opening:interest:adventure').click();
    await button('opening:detail:0').waitFor();
    report.pages.adventure=await say();
    assert.match(report.pages.adventure,/车夫说/);
    await whenState(s=>s.whitebriar.interview?.draft?.interest==='adventure','保存兴趣');
    await page.reload();await enterGame(page);await object(white.ivy);
    assert.equal(await say(),report.pages.adventure);
    assert.doesNotMatch(await page.locator('#float-note').textContent(),/先来我这儿认认路/);
    await button('opening:detail:0').click();
    await button('opening:confirm').waitFor();
    assert.match(await say(),/旧哨所找没回来的送粮人/);
    await button('opening:revise').click();
    await button('opening:detail:1').click();
    await button('opening:confirm').waitFor();
    assert.match(await say(),/冒险者公会/);
    await dismiss();await page.reload();await enterGame(page);await object(white.ivy);
    assert.match(await say(),/冒险者公会/);
    await button('opening:revise').click();await button('opening:restart').click();
    await button('opening:interest:music').click();
    await button('opening:detail:0').waitFor();
    report.pages.music=await say();
    assert.equal(report.pages.music,openingRoutes.music.question);
    await shot('02-伊芙追问演出');
    await button('opening:restart').click();await button('opening:interest:own').click();
    const input=page.locator('#opening-intent'),words='去关外找个乐队，坐下来听一场演出。';
    assert.equal(await input.getAttribute('maxlength'),'100');
    await input.fill(words);
    await whenState(s=>s.whitebriar.interview?.draft?.text===words,'输入草稿自动保存');
    await dismiss();await page.reload();await enterGame(page);await object(white.ivy);
    assert.equal(await input.inputValue(),words);
    await input.press('Enter');
    await button('opening:confirm').waitFor();
    report.pages.review=await say();
    assert.match(report.pages.review,new RegExp(words));
    assert.equal((await saved()).whitebriar.destination,undefined);
    assert.equal((await director()).recent.length,0);
    await shot('03-自由打算核对');

    if(report.offline) await page.route(block,disconnect);
    const intentClickAt=Date.now();
    await button('opening:confirm').evaluate(confirm=>{confirm.click();confirm.click();});
    const fixed=await whenState(s=>s.whitebriar.destination && s.whitebriar.interview?.farewell,'一次持久确认');
    await page.getByRole('button',{name:'收好路引',exact:true}).waitFor();
    report.intent={words,eventId:fixed.whitebriar.destination.eventId,intentClickAt,intentSavedAtObserved:Date.now()};
    report.pages.farewell=await say();
    assert.match(report.pages.farewell,/路引交给我/);
    assert.equal(fixed.whitebriar.alarm,false);
    assert.equal(fixed.readingRecords['lesson:wish'].finished,true);
    let matched,packet;
    if(report.offline) {
      await waybill.filter({hasText:'暂时连不上作者'}).waitFor();
      assert.equal((await director()).recent.length,0);
      await shot('04-断网已本地保存');
    } else {
      matched=await until(async()=>(await openingJobs())[0],'收尾期间后台收到路引');
      packet=await persistedRequest(matched);
      await waybill.filter({hasNotText:/等作者接手|暂时连不上作者/}).waitFor();
      if(report.delayMs<=5000) {
        const focus=await page.evaluateHandle(()=>document.activeElement);
        const staged=await until(async()=>(await openingJobs()).find(job=>job.productionStatus==='staged'),'在对话仍打开时交稿',25000);
        assert.equal(staged.verifiedCompletionPercent,100);
        assert.equal((await saved()).activePackages.length,0);
        assert.equal(await focus.evaluate(el=>el.isConnected && el===document.activeElement),true);
        await focus.dispose();
      }
      assert.equal(await say(),report.pages.farewell);
      assert.equal((await saved()).whitebriar.sword,false);
      await shot('04-收尾期间后台已有回执');
    }
    await page.reload();await enterGame(page);await object(white.ivy);
    assert.equal(await say(),report.pages.farewell);
    assert.deepEqual((await saved()).whitebriar.destination,fixed.whitebriar.destination);
    await button('caravan:defend').click();await page.locator('dialog').waitFor({state:'hidden'});
    const alarm=await whenState(s=>s.caravan==='defend' && s.whitebriar.alarm && !s.whitebriar.sword,'选择守村后响钟');
    report.followup={alarmHud:await hud(page),soldiers:alarm.whitebriar.soldiers.map(s=>s.hp)};
    assert.match(report.followup.alarmHud,/玛菈，拿短剑和伤药/);
    assert.equal(await page.locator('#mini-target').getAttribute('title'),'旅店掌柜玛菈');
    await shot('05-警报与领剑目标');
    await object(white.mara);
    report.pages.mara=await say();
    assert.match(report.pages.mara,/短剑.*马车旁/);
    const swordClickAt=Date.now();
    await button('white:sword').click();
    const armed=await whenState(s=>s.whitebriar.sword,'玛菈交出短剑和伤药');
    report.followup.swordClickAt=swordClickAt;
    report.followup.swordGrantedAtObserved=Date.now();
    assert.equal(armed.readingRecords['lesson:alarm'].finished,true);
    await shot('06-实际领到短剑和伤药');
    await dismiss();

    if(report.offline) {
      assert.equal((await director()).recent.length,0);
      await page.unroute(block,disconnect);
      matched=await until(async()=>(await openingJobs())[0],'重连后送出已保存的路引');
      packet=await persistedRequest(matched);
    }
    const productionEvents=await readFile(jobFile(matched,'events.jsonl'),'utf8');
    const accepted=productionEvents.split('\n').filter(Boolean).map(line=>JSON.parse(line).event).find(event=>event.kind==='accepted');
    assert.equal(accepted.requestId,matched.requestId);
    assert.ok(report.offline?accepted.at>=swordClickAt:accepted.at<swordClickAt);
    const req=packet.request;
    assert.equal(req.journey.intentEventId,report.intent.eventId);
    assert.equal(req.journey.goal,words);
    assert.deepEqual(req.activity.causalEvents.filter(e=>e.kind==='intent_expressed').map(e=>e.payload.words),[words]);
    assert.equal(req.activity.world.frontier.medicine,'undecided');
    assert.equal(req.activity.world.frontier.passport,false);
    if(!report.offline) assert.equal(req.activity.world.frontier.sword,false);
    assert.equal(req.activity.causalEvents.some(e=>['give','keep'].includes(e.payload.action)),false);
    report.author={id:matched.id,requestId:matched.requestId,unitId:matched.unitId,
      requestQueuedAt:matched.times.submitted,requestAcceptedAt:accepted.at};
    await writeFile(path.join(art,'后台路引.json'),JSON.stringify(packet,null,2));
    await writeFile(path.join(art,'后台制作回执.jsonl'),productionEvents);
    await walk(p=>p.x===18 && p.y===12);
    await until(()=>[...actions.values()].some(e=>e.payload.action==='sword'),'领剑事件送到后台');
    report.actions=[...actions.values()];
    assert.equal(report.actions.filter(e=>e.kind==='intent_expressed').length,1);
    assert.equal(report.actions.filter(e=>e.payload.action==='alarm').length,1);
    assert.equal(report.actions.filter(e=>e.payload.action==='sword').length,1);
    assert.equal((await openingJobs()).length,1);

    await page.keyboard.press('Escape');await button('menu-generation').click();
    await page.locator('#generation-subject').filter({hasText:'乐队'}).waitFor();
    if(report.delayMs>=300000 && !report.offline) {
      const before=await until(async()=>{const current=(await director()).latest;return current?.canPause && current;},'地图可以保稿停工');
      await button('generation-pause').click();
      await until(async()=>{const current=(await director()).latest;return current?.canResume && current.productionStatus==='suspended';},'后台确认停工');
      await shot('07-本地模拟保稿停工');
      await button('generation-resume').click();
      const after=await until(async()=>{const current=(await director()).latest;return current?.canPause && current;},'同一张地图继续写');
      assert.equal(after.requestId,before.requestId);assert.equal(after.unitId,before.unitId);
      report.resumed={requestId:after.requestId,unitId:after.unitId};
    }
    await shot('08-暂停菜单地图进度');
    await button('close').click();await page.locator('dialog').waitFor({state:'hidden'});
    report.layouts=[];
    for(const [width,height] of [[960,640],[1280,900]]) {
      await page.setViewportSize({width,height});await page.keyboard.press('Escape');
      await button('menu-settings').click();await page.locator('#ui-scale').selectOption('200');
      const mute=page.locator('#sound-muted');if(!await mute.isChecked()) await mute.check();
      await button('back').click();await button('resume').click();
      const boxes=await page.evaluate(()=>{
        const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
        return {note:box('float-note'),context:box('context')};
      });
      assert.ok(boxes.note.bottom<=boxes.context.top && boxes.context.bottom<=height,'底部两块提示互不覆盖');
      report.layouts.push({width,height,scale:200,...boxes});
      await shot('字号200-'+width);
    }
    const deferPage=await profile('defer-opening'),deferStart=await saved();
    const defer=walker(deferPage,saved,whenState,undefined,true);
    await defer.object(white.ivy);
    await button('opening:defer',deferPage).click();
    await whenState(s=>s.whitebriar.deferred && s.whitebriar.interview?.farewell,'暂缓后有收尾');
    await defer.dismiss();await whenState(s=>s.whitebriar.alarm,'暂缓后警报照响');
    await defer.object(white.mara);
    assert.equal(await deferPage.locator('#talk-lines').innerText(),report.pages.mara);
    await button('white:sword',deferPage).click();
    await whenState(s=>s.whitebriar.sword,'暂缓后能领剑');
    assert.equal((await director(deferStart)).recent.length,0);
    report.defer={sword:true,jobs:0};
    await shot('09-暂缓照常领剑',deferPage);

    const bypassPage=await profile('east-opening'),bypassStart=await saved();
    const bypass=walker(bypassPage,saved,whenState,undefined,true);
    await bypass.walk(p=>p.x===18 && p.y===12);
    await whenState(s=>s.whitebriar.alarm,'走到村东也触发警报');
    await bypass.object(white.mara);await button('white:sword',bypassPage).click();
    await whenState(s=>s.whitebriar.sword,'绕过伊芙也能领剑');
    assert.equal((await director(bypassStart)).recent.length,0);
    report.bypass={sword:true,jobs:0};

    const oldPage=await profile('old-opening',{oldOpeningAlarm:true});
    const legacy=await saved(),old=walker(oldPage,saved,whenState);
    assert.equal(legacy.whitebriar.alarm,true);
    assert.equal(legacy.whitebriar.interview,undefined);
    assert.match(await hud(oldPage),/玛菈，拿短剑和伤药/);
    await old.object(white.mara);await button('white:sword',oldPage).click();
    await whenState(s=>s.whitebriar.sword,'旧警报存档仍能领剑');
    report.legacyAlarmSave={injectedState:true,sword:true};
    await shot('10-旧警报存档领剑',oldPage);
    assert.deepEqual(errors,[]);
    report.ok=true;
    console.log('伊芙开局通过，模拟写稿 '+report.delayMs+' 毫秒，'+(report.offline?'断网后重连':'领剑前接单')+'。');
  } catch(error) {
    report.failure=error.message;
    throw error;
  } finally {
    await writeFile(path.join(art,'本地开局实走.json'),JSON.stringify(report,null,2));
  }
}
