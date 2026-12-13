import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {white} from '../src/contracts/whitebriar.ts';
import {dispensaryGoal} from '../content/authoring/sample-guild.mjs';
import {enterGame,revealReply} from './game-input.mjs';

export async function verifyMockChapters({page,saved,whenState,until,jobs,reader,walk,object,dismiss,chooseLocal,art,region,caseRegion}) {
  const start=await saved(),marks=[];
  assert.equal(start.chapters?.length,1);
  assert.equal(start.chapters[0].result?.state,'completed');
  const baseline={buildId:start.buildId,worldId:start.worldId,branchId:start.branchId,mode:'mock',
    operator:'自动操作实际浏览器',testSave:false,injectedState:false,startedAt:Date.now()};
  const log=(name,details={})=>marks.push({at:Date.now(),name,...details});
  const act=command=>page.locator('[data-act="'+command+'"]');
  const click=async command=>(await revealReply(page,act(command))).click();
  const journal=async()=>{
    await dismiss();
    await page.keyboard.press('j');
    await click('book-group:chapters');
  };
  const opening=async words=>{
    const field=page.locator('#chapter-intent');
    await field.fill(words);
    await click('chapter-custom');
    return whenState(s=>s.chapters.at(-1).goal===words,'亲手定下新的目标');
  };
  const arrive=async (anchor,id)=>{
    await object(anchor);
    if(!await act('passage:'+id).count()) {
      const hash=(await saved()).activePackages.find(p=>p.regionId===id)?.contentHash;
      await (await revealReply(page,page.locator('[data-act^="topic:entrance|'+hash+'|"]').first())).click();
    }
    await click('passage:'+id);
    await whenState(s=>s.player.region===id,'从已知对象那里走进新地点');
  };
  async function backTo(id,to) {
    const exit=(await reader.world(await saved())).catalog.get(id).exits.find(e=>e.to===to);
    assert.ok(exit,'旧路仍可以原路返回');
    const [dx,dy,key]={up:[0,-1,'ArrowUp'],down:[0,1,'ArrowDown'],left:[-1,0,'ArrowLeft'],right:[1,0,'ArrowRight']}[exit.direction];
    await walk(p=>p.x===exit.x-dx && p.y===exit.y-dy);
    await page.keyboard.down(key);
    try {await whenState(s=>s.player.region===to,'步行回到已经到过的地点');}
    finally {await page.keyboard.up(key);}
  }
  async function ready(chapter) {
    return until(async()=>{
      const state=await saved();
      const job=(await jobs()).findLast(j=>j.chapterId===chapter.rootEventId && j.journeyKind==='chapter');
      if(!job) return;
      if(['failed','capability_gap','asset_gap','budget_exhausted'].includes(job.stage)) throw Error(JSON.stringify(job));
      const ref=state.activePackages.find(p=>p.contentHash===job.hash);
      if(!ref) return;
      const pack=await reader.load(ref.contentHash);
      assert.equal(pack.region.episode.anchor,chapter.anchorId);
      assert.notEqual(chapter.anchorId,white.gate);
      assert.ok(pack.descriptor.manifest.candidate.causeEventIds.includes(chapter.intentEventId));
      log('新章在指定入口接入',{chapter:chapter.rootEventId,hash:job.hash,anchor:chapter.anchorId});
      return pack;
    },'新章地图实际接入',35000);
  }
  async function retryNewChapter(chapter) {
    await dismiss();
    const failed=await until(async()=>(await jobs()).find(j=>j.chapterId===chapter.rootEventId &&
      j.journeyKind==='chapter' && j.stage==='failed'),'第二章首站模拟写稿失败');
    const before=await saved();
    const release=Promise.withResolvers();
    let older,resent;
    const pattern='**/api/journey/activity';
    const hold=async route=>{
      const message=route.request().postDataJSON();
      if(!older && !message.retryId) {older=message;await release.promise;}
      if(message.retryId===failed.id) resent=message;
      await route.continue();
    };
    await page.route(pattern,hold);
    try {
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'设置',exact:true}).click();
      await page.getByRole('button',{name:'世界生成进度',exact:true}).click();
      await until(()=>older,'把早于重试的观察请求留在途中',4500);
      const retry=page.getByRole('button',{name:'重试当前路引',exact:true});
      await retry.waitFor();
      await page.screenshot({path:path.join(art,'第二章重试前.png')});
      await retry.click();
      await page.locator('dialog[open]').waitFor({state:'hidden'});
      assert.equal(resent,undefined);
      release.resolve();
      await until(()=>resent,'重试请求实际发往服务器',6500);
      assert.ok(resent.snapshotStateRevision>older.snapshotStateRevision);
      const next=await until(async()=>(await jobs()).find(j=>j.id!==failed.id &&
        j.chapterId===chapter.rootEventId && j.journeyKind==='chapter'),'新建同章重试任务');
      assert.equal(next.triggerEventId,chapter.intentEventId);
      const after=await saved();
      assert.deepEqual(after.chapters,before.chapters);
      assert.deepEqual(after.player.bag,before.player.bag);
      for(const installed of before.activePackages)
        assert.ok(after.activePackages.some(p=>p.contentHash===installed.contentHash));
      log('旧观察回执在重试点击后返回，第二章继续写同一路引',{failedJob:failed.id,retryJob:next.id,
        chapterRoot:chapter.rootEventId,intent:chapter.intentEventId,heldRevision:older.snapshotStateRevision,retryRevision:resent.snapshotStateRevision});
    } finally {
      release.resolve();
      await page.unroute(pattern,hold);
    }
  }
  try {
    log('与泰丝结清药账',{result:start.chapters[0].result});
    await journal();
    const offer=act('chapter-decline:0');
    await offer.waitFor();
    await page.screenshot({path:path.join(art,'mock-chapters-药账结果和下一目标.png')});
    await offer.click();
    const refusal=await whenState(s=>s.chapters[0].refusedGoals?.includes(0),'拒绝药房机会');
    assert.equal(refusal.chapters.length,1);
    assert.equal((await jobs()).some(j=>j.journeyKind==='chapter'),false);
    await click('close');
    log('谢绝建议并继续自由探索');
    const clerk=region.replace(/\/scene$/,'/clerk');
    await arrive(clerk,caseRegion);
    const caregiver=caseRegion.replace(/\/scene$/,'/caregiver');
    await object(caregiver);
    await click('upcoming-open');
    const request=page.locator('#chapter-intent');
    await request.fill('想带一朵会唱歌的花去河边');
    for(const tab of ['chapters','done','upcoming','chapters']){
      await click('book-group:'+tab);
      if(tab==='done')continue;
      assert.equal(await request.getAttribute('data-origin'),caregiver,'翻页不应更换正在问路的人');
      assert.equal(await request.inputValue(),'想带一朵会唱歌的花去河边');
      assert.match(await page.locator('#chapter-start').innerText(),/ · 照料者许冬/);
    }
    await journal();
    await click('book-group:upcoming');
    assert.equal(await request.getAttribute('data-origin'),null,'合上手记后不沿用先前的问路对象');
    assert.equal(await request.inputValue(),'','上次未提交的字不应带进新对话');
    await page.locator('#chapter-intent').waitFor();
    assert.equal(await act('chapter-decline:0').count(),0,'已拒绝的建议不能在下一站重新出现');
    await page.screenshot({path:path.join(art,'办完后手记直接问路.png')});
    const medicineState=await opening(dispensaryGoal),medicine=medicineState.chapters[1];
    await act('chapter-pause').waitFor();
    assert.equal(await page.locator('#upcoming-intent').count(),0,'定下新目标后先显示刚选的旅程');
    assert.equal(medicine.sourceRegion,caseRegion);
    if(process.argv.includes('--chapter-retry')) await retryNewChapter(medicine);
    else {
      await click('chapter-pause');
      await whenState(s=>s.directorPaused && !s.chapters[1].result,'旅程已暂缓，目标仍保留');
      await dismiss();
      await page.reload();await enterGame(page);
      const reloaded=await saved();
      assert.equal(reloaded.directorPaused,true);
      assert.deepEqual(reloaded.chapters,medicineState.chapters);
      assert.deepEqual(reloaded.promiseLedger,medicineState.promiseLedger);
      assert.deepEqual(reloaded.player.bag,medicineState.player.bag);
      log('重开后仍暂缓原目标，资源与承诺都在');
      await journal();
      await page.screenshot({path:path.join(art,'mock-chapters-重开后暂缓.png')});
      await click('chapter-resume');
      await dismiss();
    }
    const dispensary=await ready(medicine);
    await arrive(medicine.anchorId,dispensary.region.id);
    const examined=[];
    let step=dispensary.region.episode.moments[0];
    while(step) {
      assert.equal(step.on,'choice');
      assert.ok(!examined.includes(step.id),'查药路线不应陷入循环');
      examined.push(step.id);
      await chooseLocal(dispensary,false,step,0);
      step=dispensary.region.episode.moments.find(node=>node.id===step.choices[0].next);
    }
    assert.deepEqual(examined,['compare','check-tags','ask-knots','match-stub','file-sample']);
    const checked=await whenState(s=>s.chapters[1].result?.state==='completed','核实旧收据的真实进货来源');
    assert.match(checked.chapters[1].result.text,/南坡(?:的)?石田/);
    log('核对药房收据，查明蓝绳药箱的来源',{result:checked.chapters[1].result});
    await page.screenshot({path:path.join(art,'mock-chapters-石埠药房.png')});
    await journal();
    const lead=checked.chapters[1].result.nextGoals?.[0];
    assert.ok(lead?.anchorId.endsWith('/orders'),'应以已核过的收据簿作下一站入口');
    const newGoal=lead.words;
    await click('book-group:upcoming');
    await act('chapter-accept:0').waitFor();
    await click('chapter-accept:0');
    const slopeState=await whenState(s=>s.chapters[2]?.goal===newGoal,'亲手选下药房账簿给出的机会');
    const slope=slopeState.chapters[2];
    assert.equal(slope.sourceRegion,dispensary.region.id);
    await dismiss();
    const farm=await ready(slope);
    const routeHint=page.locator('#opening-generation');
    await routeHint.filter({hasText:'下一站可以出发'}).waitFor();
    await arrive(slope.anchorId,farm.region.id);
    await routeHint.waitFor({state:'hidden'});
    let n=farm.region.episode.moments[0];
    while(n) {
      assert.equal(n.on,'choice');
      const option=n.id==='field-path'?1:0;
      await chooseLocal(farm,false,n,option);
      n=farm.region.episode.moments.find(candidate=>candidate.id===n.choices[option].next);
    }
    const end=await whenState(s=>s.chapters[2].result?.state==='completed','按实际比较的采收记录结清第三章');
    assert.equal(new Set(end.chapters.map(c=>c.rootEventId)).size,3);
    assert.equal(end.whitebriar.victory,start.whitebriar.victory);
    assert.deepEqual(end.promiseLedger,start.promiseLedger);
    assert.deepEqual(end.player.bag,start.player.bag);
    for(const p of start.activePackages) assert.ok(end.activePackages.some(n=>n.contentHash===p.contentHash));
    await page.screenshot({path:path.join(art,'mock-chapters-南坡石田.png')});
    log('完成南坡石田的调查',{result:end.chapters[2].result});
    await backTo(farm.region.id,dispensary.region.id);
    await backTo(dispensary.region.id,caseRegion);
    await backTo(caseRegion,region);
    await object(clerk);
    assert.ok((await reader.world(await saved())).catalog.locate(clerk));
    assert.match(await page.locator('#talk-speaker').innerText(),/泰丝/);
    await page.screenshot({path:path.join(art,'mock-chapters-回访泰丝.png')});
    await dismiss();
    log('从石田走原路回访接药人和公会管事',{oldRegions:[dispensary.region.id,caseRegion,region]});
    await journal();
    await page.screenshot({path:path.join(art,'mock-chapters-三章与旧结果.png')});
    await dismiss();
    await writeFile(path.join(art,'mock-chapters.json'),JSON.stringify({...baseline,endedAt:Date.now(),marks,jobs:await jobs(),
      entries:end.activePackages.map(({regionId,contentHash,anchorId})=>({regionId,contentHash,anchorId})),chapters:end.chapters},null,2));
  } catch(error) {
    await page.screenshot({path:path.join(art,'mock-chapters-失败.png')}).catch(()=>{});
    await writeFile(path.join(art,'mock-chapters.json'),JSON.stringify({...baseline,endedAt:Date.now(),marks,error:error.message},null,2));
    throw error;
  }
}
