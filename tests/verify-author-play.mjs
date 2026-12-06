import assert from 'node:assert/strict';
import path from 'node:path';
import {appendFileSync} from 'node:fs';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {white,firstStops} from '../src/contracts/whitebriar.ts';
import {openingRoutes} from '../src/world/opening-interview.ts';
import {clickTile,revealReply,screenTile,writeFirstStop} from './game-input.mjs';
import {readPlayWorld,routeBetween} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayReport} from '../scripts/play-report.mjs';
import {archiveAuthorArtifacts} from '../scripts/review-artifacts.mjs';
import {episodeState} from '../src/contracts/episode.ts';
import {eventPlace} from '../src/world/episodes.ts';
import {fixtureActionLabel} from '../src/contracts/site-fixtures.ts';
import {chapterPlace,chapterRegions,currentChapter,normalizeChapterGoal} from '../src/world/chapters.ts';
import {verifyStream} from './verify-stream.mjs';
import {verifyRetainedPassage} from './verify-retained-passage.mjs';
import {enterGame} from './game-input.mjs';
import {observeAuthorHandoff} from './author-play-handoff.mjs';
import {respondToWarden} from './warden-input.mjs';
import {soundProbe} from './sound-probe.mjs';
import {openingProgress,verifyJourneyContinuity} from './verify-journey-continuity.mjs';
import {observePerformance} from './observe-performance.mjs';
import {lookaheadRoute} from './verify-lookahead.mjs';

export async function verifyAuthorPlay({page,saved,whenState,until,travel,origin,art,temp,mode,buildId,installed,qualityCase}) {
  const initial=await saved(), target={worldId:initial.worldId,branchId:initial.branchId};
  const suggested=installed?.openingRoute ?? process.argv.find(arg=>arg.startsWith('--opening-route='))?.split('=')[1]?.split(':');
  const preset=suggested && openingRoutes[suggested[0]]?.answers[Number(suggested[1])];
  if(suggested && !preset) throw Error('未登记的伊芙对话选项');
  const intent=qualityCase?.intent || preset?.words || process.env.RIVERSIDE_TEST_INTENT || firstStops[0];
  const pace=process.argv.find(x=>x.startsWith('--pace='))?.slice(7);
  const continueAfterGap=process.argv.includes('--continue-after-gap');
  const playerGroundedFollowup=qualityCase?.id==='M-01' && process.argv.includes('--player-grounded-followup');
  const naturalOnly=qualityCase?.naturalOpportunities || process.argv.includes('--natural-opportunities');
  const intentAfterGate=process.argv.includes('--intent-after-gate');
  const selectedChoices=new Map(process.argv.filter(arg=>arg.startsWith('--episode-choice='))
    .map(arg=>arg.slice('--episode-choice='.length).split(':')).map(([node,index])=>[node,Number(index)]));
  assert.ok([...selectedChoices].every(([node,index])=>node && Number.isInteger(index) && index>=0 && index<=3));
  const run={buildId,provider:process.argv.includes('--replay-concert-archive')?'archive-replay':mode,requestedModel:mode==='codex'?process.env.RIVERSIDE_CODEX_MODEL:null,
    reasoning:mode==='codex'?process.env.RIVERSIDE_CODEX_EFFORT:null,operator:'自动操作实际浏览器',testSave:false,
    injectedState:false,startedAt:Date.now(),target,intent,pace,continueAfterGap,naturalOnly,intentAfterGate,
    mockDelayMs:mode==='mock'?Number(process.env.RIVERSIDE_TEST_DELAY_MS ?? 1100):undefined,steps:[]};
  if(qualityCase?.id==='M-01') run.continuity={
    revisitState:{status:'not_observed',reason:'第二段尚未完成。'},
    saveReloadState:{status:'not_observed',reason:'第二段尚未完成。'}
  };
  if(playerGroundedFollowup) run.playerGroundedFollowups=[];
  const reader=readPlayWorld(origin), {walk,object,dismiss,interact}=walker(page,saved,whenState,reader.world,true);
  const performanceCheck=qualityCase?.id==='S-01' ? observePerformance({page,reader,art}) : null;
  const recordStep=step=>{
    if(mode==='codex' || process.argv.includes('--opening-film')) appendFileSync(path.join(art,'现场时序.jsonl'),JSON.stringify(step)+'\n');
  };
  const log=(name,data={})=>{
    const step={name,at:Date.now(),...data};run.steps.push(step);recordStep(step);
  };
  const controlled=process.argv.includes('--check-safe-delivery');
  const checkFixtureActions=process.argv.includes('--check-fixture-actions');
  const checkOldPost=process.argv.includes('--check-old-post');
  const observations=path.join(temp,'runtime','observations',target.worldId,target.branchId);
  run.sampleMode=controlled?'controlled':'natural';
  if(mode==='codex') await page.exposeFunction('recordReviewInput',recordStep);
  await page.evaluate(()=>{
    const probe=window.playTiming={inputs:{},times:[],deltas:[],pageStates:[],explicitWaitInputs:[]};
    const dialog=document.querySelector('#dialog');
    function recordPageState() {
      const state={visible:!document.hidden,focused:document.hasFocus(),panel:dialog?.open?(dialog.dataset.view || 'dialog'):null};
      const previous=probe.pageStates.at(-1);
      if(!previous || Object.keys(state).some(key=>state[key]!==previous[key])) probe.pageStates.push({at:Date.now(),...state});
    }
    document.addEventListener('visibilitychange',recordPageState);
    window.addEventListener('focus',recordPageState);window.addEventListener('blur',recordPageState);
    if(dialog) new MutationObserver(recordPageState).observe(dialog,{attributes:true,attributeFilter:['open','data-view']});
    recordPageState();
    document.addEventListener('click',event=>{
      const button=event.target.closest?.('button');
      if(!button) return;
      const action=button.dataset.act;
      if(action==='news-wait') probe.explicitWaitInputs.push(Date.now());
      let key;
      if(action==='opening:confirm') key='intentConfirmedAt';
      if((action==='close' || button.id==='x-close') && document.querySelector('[data-act="close"]')?.textContent==='收好路引') key='closingDialogueAt';
      if(action==='white:sword') key='swordInputAt';
      if(key){const at=Date.now();probe.inputs[key]=at;void window.recordReviewInput?.({name:key,at});}
    },true);
    let previous;
    function frame(now) {
      if(previous!==undefined) {probe.times.push(Math.round(performance.timeOrigin+now));probe.deltas.push(now-previous);}
      previous=now;requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  const capturedStates=new Set();
  async function captureFixtureObservation(file,state) {
    const latest=await until(async()=>{
      const text=await readFile(path.join(observations,'latest.json'),'utf8').catch(error=>{
        if(error.code!=='ENOENT') throw error;
      });
      if(!text) return;
      const observation=JSON.parse(text);
      if(observation.snapshotEventSeq>=state.eventSeq &&
          observation.worldSummary.world.region===state.player.region) return observation;
    },'后台收齐同一地点的物件观察',15000);
    assert.equal(latest.buildId,buildId);
    const {world,candidateFacts}=latest.worldSummary;
    assert.ok(world.fixtures?.length);
    for(const fixture of world.fixtures) assert.equal(candidateFacts.fixtures[fixture.id],fixture.state);
    const report={buildId,sequence:latest.snapshotEventSeq,observedAt:latest.observedAt,region:world.region,
      fixtures:world.fixtures,candidateFixtureStates:candidateFacts.fixtures};
    await writeFile(path.join(art,file),JSON.stringify(report,null,2));
    return report;
  }
  async function inspectFixture(place,operation) {
    const details=page.locator('#objective[open] > summary');
    if(await details.isVisible()) await details.click();
    const expected=fixtureActionLabel[operation.kind];
    const keyboard=await page.locator('#context [data-context] b').innerText();
    assert.equal(keyboard,expected);
    let hover;
    if(place.fixture) {
      const point=await screenTile(page,place.x,place.y);
      assert.ok(point.visible,'物件在当前画面中可指向 '+place.name);
      await page.mouse.move(point.x,point.y);
      const label=page.locator('#field-label');
      await label.waitFor({state:'visible'});
      hover=await label.innerText();
      assert.equal(hover,expected+' · '+place.name);
    }
    const file='操作提示-'+operation.node+'.png';
    await page.screenshot({path:path.join(art,file)});
    log(hover?'键盘与悬停提示一致':'收货人的交互提示',{place:place.id,node:operation.node,state:place.fixture?.state,keyboard,hover,file});
  }
  async function captureFixtures() {
    if(!process.argv.includes('--capture-site-fixtures')) return;
    const save=await saved(),{catalog}=await reader.world(save),region=catalog.get(save.player.region);
    const places=region.places.filter(p=>p.fixture);
    if(!places.length) return;
    const state=Object.fromEntries(places.map(p=>[p.id.split('/').at(-1),p.fixture.state]));
    const signature=JSON.stringify([region.id,state]);
    if(capturedStates.has(signature)) return;
    capturedStates.add(signature);
    const at=places.find(p=>p.fixture.kind==='grain-cart' || p.fixture.kind==='music-stage') ?? places[0];
    await walk(p=>Math.abs(p.x-at.x)+Math.abs(p.y-at.y)<=2);
    const details=page.locator('#objective[open] > summary'),wasOpen=await details.isVisible();
    if(wasOpen) await details.click();
    await page.waitForTimeout(200);
    const file='物件-'+capturedStates.size+'.png';
    await page.screenshot({path:path.join(art,file)});
    if(wasOpen) await page.locator('#objective > summary').click();
    log('在地图上查看实物',{region:region.id,hash:region.contentHash,state,file});
  }
  const reply=async id=>(await revealReply(page,page.locator('[data-act="'+id+'"]'))).click();
  const choose=async(person,id)=>{await object(person);await reply(id);await dismiss();};
  const status=async()=> (await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json());
  const retried=new Map(), attemptsByGoal=new Map();
  async function retryJob(job) {
    if(process.argv.includes('--single-pass')) return false;
    const goal=job?.chapterId ?? job?.triggerEventId;
    if(!goal || !['timed_out','failed','interrupted'].includes(job.stage) || retried.has(job.id) ||
        (attemptsByGoal.get(goal) ?? 0)>=2) return false;
    await dismiss();await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'设置',exact:true}).click();
    await page.getByRole('button',{name:'世界生成进度',exact:true}).click();
    const action=page.locator('[data-act="generation-retry"]');
    await action.waitFor({state:'visible',timeout:5000}).catch(()=>{});
    if(!await action.isVisible() || !await action.isEnabled()) return false;
    await action.click();await page.locator('dialog[open]').waitFor({state:'hidden'});
    retried.set(job.id,Date.now());attemptsByGoal.set(goal,(attemptsByGoal.get(goal) ?? 0)+1);
    log('保留旧存档，在游戏中重试路引',{job:job.id,stage:job.stage});
    return true;
  }
  async function opening() {
    if(process.argv.includes('--large-scope')) {
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'设置',exact:true}).click();
      await page.getByRole('button',{name:'世界生成进度',exact:true}).click();
      await page.locator('#journey-scope').selectOption('large');
      await whenState(s=>s.productionProfile==='large','确认使用复杂地点预算');
      for(const view of ['generation','settings','pause']) {
        const panel=page.locator('dialog[open][data-view="'+view+'"]');
        if(await panel.count()) {
          await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
        }
      }
    }
    if(pace==='explore') {
      await choose(white.breadSack,'white:bread-find');await choose(white.mara,'white:bread-village');
      log('在废军令响起前，决定把面包分给村里');
    }
    const crossing=!intentAfterGate && process.argv.includes('--check-safe-delivery') ?
      await observeAuthorHandoff({page,saved,status,until,whenState,art,log}) : undefined;
    async function writeWish(place) {
      await object(place);
      if(suggested) {
        await reply('opening:interest:'+suggested[0]);await reply('opening:detail:'+suggested[1]);
        await reply('opening:confirm');
      } else await writeFirstStop(page,intent);
      const updated=await whenState(s=>s.whitebriar.destination?.words===intent,'路引保存');
      log(place===white.gate?'在断旗关战后写下自由愿望':'在伊芙面前写下目的地',
        {event:updated.whitebriar.destination.eventId,victory:updated.whitebriar.victory});
      await installed?.intent(updated);
      if(place===white.ivy && controlled) {
        const matched=await until(async()=>(await status()).recent.find(j=>j.triggerEventId===updated.whitebriar.destination.eventId),
          '伊芙收尾时后台已接收第一站',10000);
        assert.equal((await saved()).whitebriar.sword,false);
        log('伊芙收尾时后台已接收第一站',{job:matched.id,requestId:matched.requestId,acceptedAt:matched.times.submitted});
      }
      await crossing?.duringReading(updated.whitebriar.destination.eventId);
      await (await revealReply(page,'收好路引')).click();
      await page.locator('dialog[open]').waitFor({state:'hidden'});
      return updated;
    }
    let w;
    if(!intentAfterGate) w=await writeWish(white.ivy);
    else await walk(p=>p.x===18 && p.y===12);
    installed?.expect('swordGranted');
    await choose(white.mara,'white:sword');
    if(installed) await installed.sword(await saved());
    log('从玛菈手中领到短剑和伤药');
    installed?.expect('passCleared');
    for(let i=0;i<2;i++) await until(async()=>{
      const foe=(await saved()).whitebriar.soldiers[i];
      if(!foe.hp) return true;
      await clickTile(page,foe.x,foe.y);await delay(320);
    },'护住村口',30000);
    await choose(white.rowan,crossing?'white:keep':'white:give');
    if(pace==='redirect' && !intentAfterGate) {
      const old=await until(async()=>{const j=(await status()).latest;return j?.stage==='running' && j;},'原路引正在写作');
      const newWish='我改主意了。听说旧王道上少了一辆蓝篷车，我想沿路找找那支商队。';
      await page.keyboard.press('Escape');await page.getByRole('button',{name:'设置',exact:true}).click();
      await page.getByRole('button',{name:'世界生成进度',exact:true}).click();
      await page.locator('#generation-intent').fill(newWish);await page.locator('[data-act="generation-change"]').click();
      w=await whenState(s=>s.whitebriar.destination.words===newWish,'玩家明确选择新路引');
      for(const view of ['generation','settings','pause']) if(await page.locator('dialog[open][data-view="'+view+'"]').count()) {
        await page.keyboard.press('Escape');await page.locator('dialog[open][data-view="'+view+'"]').waitFor({state:'hidden'});
      }
      log('停止旧方向，改去王道找商队',{oldJob:old.id,newIntent:w.whitebriar.destination.eventId});
    }
    await travel('断旗关',white.pass);
    const readingAt=Date.now();
    await choose(white.inscription,'white:read');
    log('在军令碑前读完本次碑文',{beganAt:readingAt});
    await choose(white.seal,'white:seal');
    await walk(p=>p.x===18 && p.y===12);
    await crossing?.duringCombat();
    const fightingAt=Date.now();
    await until(async()=>{
      const s=await saved();
      if(s.whitebriar.victory) return true;
      await respondToWarden(page,s,reader);
      await delay(120);
    },'打开断旗关',140000);
    if(installed) await installed.gate(await saved());
    log('打通断旗关',{beganAt:fightingAt});
    if(pace==='explore') {
      await travel('木桥村',white.village);await choose(white.mara,'white:bread-receipt');
      log('回到玛菈身边，领取商定的口粮');await travel('断旗关',white.pass);
    }
    if(intentAfterGate) {
      const before=await saved();
      assert.ok(before.whitebriar.victory && !before.whitebriar.destination && !before.activePackages.length,
        '从已经打完断旗关、尚未选新地图的游戏提交愿望');
      w=await writeWish(white.gate);
    }
    return enterFirst(w,crossing);
  }
  async function enterFirst(w,crossing) {
    await object(white.gate);log('在关门处要出发');
    const request='news-ask:'+w.whitebriar.destination.eventId;
    if(await page.locator('[data-act="'+request+'"]').count()) {
      await reply(request);
      await page.locator('[data-act="news-back"]').waitFor({state:'attached'});
      if(await page.locator('[data-act="news-wait"]').count()) {await page.bringToFront();await reply('news-wait');log('选择在关门旁等路引');}
      else await dismiss();
    } else await dismiss();
    let firstRedirected=false;
    const first=installed?await installed.delivery():await until(async()=>{
      const s=await saved(), active=s.activePackages.find(p=>p.anchorId===white.gate);
      if(active) return active;
      const latest=(await status()).latest,subject=w.whitebriar.destination.eventId;
      if(latest && (latest.topicEventIds?.includes(subject) || latest.triggerEventId===subject) &&
          ['failed','timed_out','asset_gap','budget_exhausted','capability_gap','interrupted'].includes(latest.stage)) {
        if(await retryJob(latest)) return;
        if(retried.has(latest.id) && Date.now()-retried.get(latest.id)<20000) {await delay(850);return;}
        if(!continueAfterGap || firstRedirected || latest.stage==='budget_exhausted')
          throw Error(latest.stage+' '+(latest.error ?? ''));
        await dismiss();await page.keyboard.press('Escape');
        await page.getByRole('button',{name:'设置',exact:true}).click();
        await page.getByRole('button',{name:'世界生成进度',exact:true}).click();
        const words=firstStops.find(goal=>goal!==w.whitebriar.destination.words);
        await page.locator('#generation-intent').fill(words);await page.locator('[data-act="generation-change"]').click();
        w=await whenState(s=>s.whitebriar.destination.words===words,'从未能落实的首站改走另一条路');
        firstRedirected=true;
        log('首站写作仍失败，玩家主动另选路引',{previous:subject,newIntent:w.whitebriar.destination.eventId,words,stage:latest.stage});
        await dismiss();
      }
      if(latest?.triggerEventId===subject && latest.deliveryState==='declined')
        throw Error('首站的投递在接入前撤回。请核对最新事实和候选依赖。');
      await delay(850);
    },'等到可以进入玩家选择的首站',mode==='mock'?900000:3600000);
    installed?.expect('actuallyPlayable');
    await dismiss();await object(white.gate);
    const passage=await revealReply(page,page.locator('[data-act="passage:'+first.regionId+'"]'));
    await installed?.beforeEntry(passage,first);
    await passage.click();await dismiss();
    await whenState(s=>s.player.region===first.regionId,'进入首站');
    await installed?.entered(first);
    await crossing?.afterArrival();
    log('实际进入首站',{hash:first.contentHash,region:first.regionId});
    await captureFixtures();
    await page.waitForTimeout(240); // The ordinary crossing flash lasts 180 ms.
    await page.screenshot({path:path.join(art,'首站.png')});
    await performanceCheck?.entry(first,await saved());
    if(process.argv.includes('--check-concert-arrival')) {
      const region=(await reader.world(await saved())).catalog.get(first.regionId);
      const stage=region.places.find(place=>place.fixture?.kind==='music-stage' && place.fixture.state==='playing');
      assert.ok(stage,'演出首站应有正在演奏的场地');
      const track=await until(async()=>(await soundProbe(page))?.voices.findLast(voice=>voice.loop &&
        !voice.stopped && voice.ms>7000 && voice.connected && voice.rms>0 && voice.state==='running'),'生成的演出实际可听');
      log('到场时正在演奏',{stage:stage.name,region:region.id,hash:first.contentHash,track});
    }
    if(process.argv.includes('--check-market-music')) {
      const tracks=async()=> (await soundProbe(page))?.voices.filter(voice=>
        voice.loop && voice.ms>7000 && voice.connected && voice.rms>0 && voice.state==='running') ?? [];
      const music=await until(async()=>(await tracks()).at(-1),
      '演出场地播放实际曲子');
      log('舞台的乐曲已连接到实际音频输出',{music,region:first.regionId});
      await page.keyboard.press('Escape');
      const off=await until(async()=>(await tracks()).findLast(track=>track.stopped),'打开菜单后乐曲停止');
      await page.getByRole('button',{name:'设置',exact:true}).click();
      await page.getByText('分项音量',{exact:true}).click();
      await page.locator('#volume-music').fill('0');
      const muted=await reader.world(await saved());
      const stage=muted.catalog.get(first.regionId).places.find(p=>p.fixture?.kind==='music-stage');
      assert.equal(stage?.fixture.state,'playing');
      await page.locator('#volume-music').fill('65');
      await page.locator('[data-act="back"]').click();
      await page.getByRole('button',{name:'继续游戏',exact:true}).click();
      await page.locator('dialog[open]').waitFor({state:'hidden'});
      const on=await until(async()=>(await tracks()).findLast(track=>!track.stopped),'返回现场后重新播放');
      assert.equal(on.ms,off.ms);
      log('演出播放随菜单暂停与恢复',{off,on,mutedStage:stage.fixture.state});
    }
    if(process.argv.includes('--collect-post-herb')) {
      const region=(await reader.world(await saved())).catalog.get(first.regionId);
      const sprig=region.places.find(p=>p.kind==='herb');
      assert.ok(sprig,'旧哨所应有实际草药采集点');
      const before=await saved();
      await walk(p=>Math.abs(p.x-sprig.x)+Math.abs(p.y-sprig.y)===1);
      await interact(sprig);
      const after=await whenState(s=>s.player.bag.herb===before.player.bag.herb+1 &&
        s.entities.harvested.includes(sprig.id),'从哨所路旁亲手采草药');
      log('亲手采集旧哨所草药',{place:sprig.id,herbs:after.player.bag.herb,before:before.player.bag.herb});
      await dismiss();
    }
    if(process.argv.includes('--checkpoint-first-stop')) {
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'保存游戏',exact:true}).click();
      await page.getByText(/游戏已保存/).waitFor();
      const s=await saved();
      log('在第一站选择前写入手动存档',{world:s.worldId,branch:s.branchId,sequence:s.eventSeq,
        bag:s.player.bag,gold:s.player.gold,hash:first.contentHash});
      await dismiss();
    }
    return first;
  }
  if(installed) return installed.play(await opening());
  try {
    if(process.argv.includes('--resume-opening-draft')) {
      assert.equal(qualityCase?.id,'M-03');
      assert.ok(initial.whitebriar?.victory && initial.whitebriar?.destination?.words===intent && !initial.activePackages.length);
      const job=(await status()).latest;
      assert.equal(job?.triggerEventId,initial.whitebriar.destination.eventId);
      assert.ok(['timed_out','failed'].includes(job.stage),'原存档须有可复核的中止稿');
      if(job.stage==='timed_out' && !job.canResume) {
        log('原请求的写稿和返工次数已耗尽，追加时间无法继续',{requestId:job.requestId,budget:job.budget});
        throw Error('原请求没有剩余写作尝试。');
      }
      await dismiss();await page.keyboard.press('Escape');await reply('menu-generation');
      const extension=job.stage==='timed_out';
      const recover=page.locator('[data-act="'+(extension?'generation-extend':'generation-retry')+'"]');
      await recover.waitFor({state:'visible'});assert.ok(await recover.isEnabled());
      await recover.click();
      const active=await until(async()=>{
        const next=(await status()).latest;
        if(next?.requestId!==job.requestId) return;
        if(extension ? next.budget?.approvedProductionLimitMs>job.budget.approvedProductionLimitMs : next.id!==job.id || next.stage!==job.stage) return next;
      },'从同一请求继续处理原稿');
      log(extension?'在原存档为旧稿追加两分钟':'从原存档重验旧稿',{requestId:active.requestId,prior:job.budget,after:active.budget});
      await dismiss();
      await enterFirst(await saved());
    } else if(process.argv.includes('--resume-author-save')) {
      assert.ok(initial.activePackages.length && initial.chapters?.length,'原浏览器档须已在生成章节游玩');
      run.resumed=true;run.priorPackages=initial.activePackages.map(p=>p.contentHash);
      run.priorChapterResults=initial.chapters.filter(c=>c.result).map(c=>c.rootEventId);
      run.intent=initial.chapters[0].goal;
      log('同一原存档重开',{region:initial.player.region,chapters:initial.chapters.length,ancestry:initial.ancestry,
        bag:initial.player.bag,gold:initial.player.gold});
    } else await opening();
    assert.equal((await status()).mode,mode);
    const wantedChapters=qualityCase?.chapters ?? Number(process.argv.find(x=>x.startsWith('--chapters='))?.slice(11) ?? 0);
    const minPlayMinutes=Number(process.argv.find(x=>x.startsWith('--min-play-minutes='))?.split('=')[1] ?? 0);
    assert.ok(Number.isFinite(minPlayMinutes) && minPlayMinutes>=0 && minPlayMinutes<=75);
    run.requestedPlayMinutes=minPlayMinutes;
    if(wantedChapters>0) {
      const roads=[];
      await verifyStream({page,saved,whenState,until,origin,art,temp,mode,errors:[],route:'chapters',selectedChoices,
        preferAudience:qualityCase?.id==='S-01' || process.argv.includes('--check-concert-arrival'),observeChoice:performanceCheck,
        ...(checkFixtureActions && {inspectFixture}),
        ...(checkFixtureActions && checkOldPost && {recordRoad:road=>roads.push(road)}),
        btn:label=>page.getByRole('button',{name:label,exact:true}),
        playRoute:async({go,visit,playOne,director,played})=>{
          const lookahead=qualityCase?.id==='M-03' && lookaheadRoute({target,page,art,saved,whenState,visit,dismiss,reply,director,log,
            fixedItinerary:mode==='mock' && qualityCase.variant==='fixture'});
          const stop=Date.now()+Math.max(75,wantedChapters*60)*60000, photographed=new Set();
          let reopened=false,lastProgress=Date.now();
          if(process.argv.includes('--revisit-retained-passage'))
            await verifyRetainedPassage({page,saved,reader,go,visit,dismiss,art,log});
          const readCounts=s=>Object.fromEntries(['completed','failed','abandoned'].map(key=>
            [key,(s.chapters ?? []).filter(chapter=>chapter.result?.state===key).length]));
          const openGoals=async()=>{
            await dismiss();await page.keyboard.press('j');await reply('book-group:chapters');
          };
          async function firstConcertFollowup(s,world,chapter) {
            const first=openingProgress(s,world.catalog);
            assert.ok(first,'已完成的演出首站需要在同一存档中可回访');
            const region=world.catalog.get(first.region);
            const last=episodeState(region.episode,first.choices).steps.at(-1);
            assert.ok(last && /演出|合奏|曲|琴|笛/.test(last.choice.outcome),'首站已亲自完成听曲');
            const playedAt=last.node.on==='choice' && world.catalog.locate(eventPlace(region,last.node.at))?.place;
            const seat=playedAt && /长凳|座位/.test(playedAt.name) ? [playedAt] : [];
            const musicians=region.places.filter(place=>place.kind==='speaker' && /乐手|乐师|琴手|笛手/.test(place.name));
            const words='刚才在小院听完了一曲，我想跟乐手走一段，去看他们下一处在哪儿演出。';
            for(const place of [...seat,...musicians]) {
              const spot=chapterPlace(s,world.catalog,place.id);
              if(!spot || !routeBetween(world.catalog,s.player.region,spot.region.id)) continue;
              await visit(place.id);await dismiss();
              const here=await saved(),local=await reader.world(here),anchor=chapterPlace(here,local.catalog);
              if(anchor?.place.id!==place.id) continue;
              return {words,placeId:place.id,placeName:place.name,region:spot.region.id,
                source:'previous_performance',basis:chapter.result.text,basisEvent:chapter.result.eventId};
            }
            throw Error('在已听过的演出首站找不到可当面提出下一打算的长凳或乐手。');
          }
          async function groundedGoal(s,world,chapter,used,fromSettledChapter=false) {
            const related=new Set(chapterRegions(s,world.catalog,chapter).map(r=>r.id));
            const records=Object.values(s.edits?.evidence ?? {}).filter(record=>
              related.has(s.activePackages.find(ref=>ref.contentHash===record.hash)?.regionId))
              .reverse();
            const proof=Object.values(s.experienceLedger ?? {}).filter(e=>related.has(e.regionId) && e.state!=='encountered').at(-1);
            const source=proof && world.catalog.get(proof.regionId);
            const step=source?.episode && episodeState(source.episode,s.decisions?.[source.id]).steps.find(e=>e.node.id===proof.nodeId);
            const witness=step?.choice.witness;
            const locations=[witness && eventPlace(source,witness.at),...records.map(r=>r.at),
              chapterPlace(s,world.catalog)?.place.id,chapter.anchorId].filter(Boolean);
            if(chapter.result?.state==='abandoned') {
              const familiar=(s.chapters ?? []).slice(0,-1).reverse().map(c=>c.anchorId)
                .filter(id=>id!==chapter.anchorId && chapterPlace(s,world.catalog,id));
              locations.unshift(...new Set(familiar));
            }
            for(const id of new Set(locations)) {
              const spot=chapterPlace(s,world.catalog,id);
              if(!spot) continue;
              if(!routeBetween(world.catalog,s.player.region,spot.region.id)) {
                log('从当前地点无法回到这处已知地点',{from:s.player.region,to:spot.region.id,place:id});
                continue;
              }
              await visit(spot.place.id);
              const publicLine=(await page.locator('#talk-lines').allTextContents()).join(' ');
              await dismiss();
              const here=await saved(),local=await reader.world(here),origin=chapterPlace(here,local.catalog);
              if(origin?.place.id!==spot.place.id) continue;
              if(!fromSettledChapter && process.argv.includes('--field-itinerary')) {
                const place=spot.region.name+'的'+spot.place.name;
                const candidates=[];
                if(here.player.bag.herb>0) candidates.push('从'+place+'出发，我想亲手把带着的药送给当地需要的人；由我来选把药交给谁。');
                if(here.player.bag.grain>0) candidates.push('从'+place+'出发，我想把背包里的粮食送到一个有用的地方，亲眼看看是哪户人家收到。');
                if(here.whitebriar?.victory) candidates.push('在'+place+'附近找一条适合步行的山路，亲自走到对岸，再决定要不要让行商走这条路。');
                if(here.player.gold>0) candidates.push('从'+place+'去附近的集市。我想先看价钱，再决定买食物，还是把钱留下。');
                if(here.abilities?.learned) candidates.push('从'+place+'去看看附近哪条小路有危险，亲自试试在断旗关学过的招式。');
                if(proof && witness) candidates.push('从'+place+'回访亲眼见过上件事的人，看看他这阵子的日子有了什么变化。');
                const offset=candidates.length?s.chapters.length%candidates.length:0;
                const rotated=[...candidates.slice(offset),...candidates.slice(0,offset)];
                const chosen=rotated.find(words=>words.length<=100 && !used.has(normalizeChapterGoal(words)));
                if(chosen) {
                  log('结合背包和到过的地点选择实地行动',{place:id,inventory:here.player.bag,words:chosen});
                  return {words:chosen};
                }
              }
              const known=[...records.filter(r=>r.at===id).map(r=>({text:r.text,eventId:r.eventId,source:'local_record'})),
                chapter.result?.state!=='abandoned' && {text:chapter.result?.text,eventId:chapter.result?.eventId,source:'chapter_result'},
                {text:proof?.summary,eventId:proof?.eventId,source:'resolved_action'},
                {text:witness?.text,eventId:proof?.eventId,source:'testimony'}, {text:publicLine,source:'local_dialogue'}];
              for(const detail of known.filter(Boolean)) {
                const line=detail.text?.trim().replace(/[。！？\n，；]+/gu,' ').trim();
                if(!line || line.length<4) continue;
                const words='去'+spot.region.name+'找'+spot.place.name+'，核对这条记录有没有后续：「'+
                  line.slice(0,45)+'」';
                if(words.length<=100 && !used.has(normalizeChapterGoal(words))) {
                  log('从已经查到的事提出新目标',{place:id,known:line,previousRoot:chapter.rootEventId,words});
                  return {words,placeId:id,placeName:spot.place.name,region:spot.region.id,
                    source:detail.source,basis:detail.text,basisEvent:detail.eventId ?? null};
                }
              }
            }
            throw Error('现有已知人物和地点没有找到不同的后续目标。请按现场记录另选。');
          }
          async function abandon(s,chapter,reason) {
            await openGoals();
            await reply('chapter-abandon');
            const after=await whenState(x=>currentChapter(x)?.rootEventId===chapter.rootEventId &&
              currentChapter(x)?.result?.state==='abandoned','玩家亲手放下当前目标');
            assert.deepEqual(after.promiseLedger,s.promiseLedger);
            assert.ok(s.activePackages.every(ref=>after.activePackages.some(p=>p.contentHash===ref.contentHash)));
            assert.deepEqual(after.player.bag,s.player.bag);
            log('在日志里放下未决目标',{root:chapter.rootEventId,reason});
            await dismiss();
          }
          try {
            while(Date.now()<stop) {
              const s=await saved(), chapter=currentChapter(s), world=await reader.world(s);
              assert.ok(chapter,'日志里有玩家亲自定下的目标');
              if(chapter.result) {
                if(lookahead && s.chapters.length<wantedChapters) {
                  await lookahead.awaitPromotion(s,chapter);lastProgress=Date.now();continue;
                }
                log('本章的实际结果',{root:chapter.rootEventId,result:chapter.result});
                if(run.continuity && chapter.result.state==='completed') {
                  if(s.chapters.length===1) run.continuity.openingCheckpoint=openingProgress(s,world.catalog);
                  if(s.chapters.length===2 && run.continuity.revisitState.status==='not_observed') {
                    await verifyJourneyContinuity({page,saved,reader,go,dismiss,art,log,records:run.continuity,state:s,catalog:world.catalog});
                    reopened=run.continuity.saveReloadState.status==='passed';
                  }
                }
                if(process.argv.includes('--check-shed')) {
                  const shed=world.catalog.get(s.activePackages[0].regionId);
                  const nodes=episodeState(shed.episode,s.decisions[shed.id]).steps.map(step=>step.node.id);
                  const checkedCount=selectedChoices.get('infer')===0;
                  assert.deepEqual(nodes,['read-tracks','hear-watch','infer',...(checkedCount?['count-sacks']:[]),
                    'check-cart','read-beam','explain','cross-dry']);
                  assert.equal(shed.grid.terrain[7][6],'b');
                  assert.deepEqual({x:s.player.x,y:s.player.y},{x:6,y:7});
                  assert.equal(s.player.region,shed.id);
                  const notes=Object.entries(s.edits?.evidence ?? {}).filter(([key])=>key.startsWith(shed.id+'/'));
                  assert.equal(notes.some(([key])=>key.endsWith('/shed-count')),checkedCount);
                  await page.screenshot({path:path.join(art,'踩上矮架近路.png')});
                  log('取得两条线索，核对猜测后踩上新搭的木板',{checkedCount,nodes,notes,position:s.player,hash:shed.contentHash});
                }
                if(process.argv.includes('--check-ano')) {
                  const chapterCount=s.chapters.length,post=world.catalog.get(s.activePackages[0].regionId),id=eventPlace(post,'ano');
                  const ano=world.catalog.locate(id);
                  assert.equal(ano?.region.id,chapterCount===1?post.id:white.village);
                  if(chapterCount<=2) {
                    await visit(id);
                    await page.screenshot({path:path.join(art,chapterCount===1?'阿诺在歇脚台.png':'阿诺在木桥村旅店.png')});
                    log('在实际地点和阿诺交谈',{chapter:chapterCount,actor:id,region:ano.region.id,
                      position:{x:ano.place.x,y:ano.place.y},move:s.edits?.people[id],proof:chapter.result.eventId});
                    await dismiss();
                  } else {
                    const bakery=world.catalog.get(s.activePackages.find(p=>p.anchorId===id).regionId);
                    assert.equal(bakery.episode.choiceContract,'choice-actions/v1');
                    const preference=played.findLast(step=>step.node==='kneading');
                    assert.ok(preference);
                    assert.deepEqual(preference.resources.before,preference.resources.after);
                    log('阿诺回应面包偏好',{choice:preference.chosen,response:preference.result,resources:preference.resources});
                  }
                }
                if(checkOldPost) {
                  const post=world.catalog.get(s.activePackages[0].regionId);
                  const steps=episodeState(post.episode,s.decisions[post.id]).steps;
                  const route=steps.find(step=>step.node.id==='pick-route');
                  const branch=route.node.choices.indexOf(route.choice);
                  const guard=s.encounters.members[eventPlace(post,'sentry')];
                  const aid=s.edits.evidence[post.id+'/post-aid'];
                  const visitor=world.catalog.locate(eventPlace(post,'ano'));
                  assert.equal(post.grid.terrain[9][19],branch===0?'w':'b');
                  assert.equal(guard.hp,branch===0?0:5);
                  assert.equal(Boolean(aid),branch===2);
                  assert.equal(visitor?.region.id,post.id);
                  if(checkFixtureActions && s.chapters.length===1 && steps.some(step=>step.node.id==='give-grain')) {
                    assert.equal(s.player.region,white.village);
                    const usedCart=steps.some(step=>step.node.id==='take-cart');
                    const road=roads.find(road=>road.from===post.id && road.to===white.pass);
                    const bridge=road?.tiles.find(tile=>tile.y===9);
                    assert.deepEqual(bridge,{x:usedCart?15:19,y:9},JSON.stringify(road));
                    log('记录取粮后实际踏过的回村桥格',{bridge,road});
                    const file='村中交粮后的物件观察.json',observation=await captureFixtureObservation(file,s);
                    const postFixtures=observation.fixtures.filter(fixture=>fixture.region===post.id);
                    const door=postFixtures.find(fixture=>fixture.kind==='barred-door');
                    const cart=postFixtures.find(fixture=>fixture.kind==='grain-cart');
                    assert.equal(door?.state,'open');
                    assert.equal(cart?.state,'empty');
                    assert.equal(cart.contentHash,post.contentHash);
                    assert.equal(Boolean(cart.lastChangedBy),usedCart);
                    log('回访前核对村中最后一次作者观察',{region:observation.region,sequence:observation.sequence,
                      recordedSite:post.id,fixtureCount:postFixtures.length,file});
                  }
                  await go(post.id);
                  await walk(p=>p.x===18 && p.y===4);
                  await captureFixtures();
                  await page.screenshot({path:path.join(art,'哨所回访-'+s.chapters.length+'.png')});
                  log('回访确认旧哨所的路、甲卫和获救人',{chapter:s.chapters.length,branch,bridge:post.grid.terrain[9][19],
                    guardHp:guard.hp,aid:aid?.eventId,survivor:{name:visitor.place.name,x:visitor.place.x,y:visitor.place.y},
                    bag:s.player.bag,gold:s.player.gold});
                }
                if(process.argv.includes('--check-market-music')) {
                  const show=world.catalog.get(s.activePackages[0].regionId);
                  const firstChoice=s.decisions[show.id][0],madeSpace=firstChoice===0;
                  const guest=world.catalog.locate(eventPlace(show,'lamp-worker'));
                  const spot=show.grid.terrain[9][17];
                  assert.equal(spot,madeSpace?'c':'s');
                  assert.equal(guest?.region.id,madeSpace?show.id:undefined);
                  const mark=['band-space','band-heard','band-lit'][firstChoice];
                  const stage=show.places.find(p=>p.fixture?.kind==='music-stage');
                  assert.equal(stage?.fixture.state,'resting');
                  const silence=await until(async()=>{
                    const tracks=(await soundProbe(page))?.voices.filter(voice=>voice.loop && voice.ms>7000 && voice.connected) ?? [];
                    return tracks.length && tracks.every(track=>track.stopped) && tracks.at(-1);
                  },'演出结束后实际曲子停止');
                  assert.ok(s.edits.evidence[show.id+'/'+mark],'选择留下可回看的演出证据');
                  await go(show.id);
                  await walk(p=>p.x===16 && p.y===9);
                  await page.screenshot({path:path.join(art,'演出结果-'+s.chapters.length+'.png')});
                  log('演出结果可回访',{chapter:s.chapters.length,mark,stage:stage.fixture.state,silence,ground:spot,guest:guest?.place.name,
                    guestPosition:guest && {x:guest.place.x,y:guest.place.y}});
                }
                const counts=run.chapterCounts=readCounts(s);
                if((counts.completed>=wantedChapters || !continueAfterGap && s.chapters.length>=wantedChapters) &&
                    Date.now()-run.startedAt>=minPlayMinutes*60000) return;
                if(!reopened && (!naturalOnly || process.argv.includes('--connection-check'))) {
                  await dismiss();
                  if(process.argv.includes('--connection-check')) {
                    const offlineSince=Date.now();
                    await page.context().setOffline(true);
                    try {
                      const reachable=await page.evaluate(()=>fetch('/api/health',{cache:'no-store'}).then(r=>r.ok,()=>false));
                      assert.equal(reachable,false,'离线时浏览器无法访问游戏服务');
                      await openGoals();
                      assert.ok((await page.locator('#dialog-body').innerText()).includes(chapter.goal));
                      assert.deepEqual((await saved()).chapters,s.chapters);
                      await dismiss();
                    } finally {await page.context().setOffline(false);}
                    const restored=await page.evaluate(()=>fetch('/api/health',{cache:'no-store'}).then(r=>r.status));
                    assert.equal(restored,200);
                    log('短暂断网仍可从行纪核对本章结果，随后恢复连接',{offlineSince,offlineReachable:false,restored,root:chapter.rootEventId});
                  }
                  await page.reload();await enterGame(page);
                  assert.deepEqual((await saved()).chapters,s.chapters);
                  reopened=true;
                  log('重开后保留已完成结果，随后才接受新目标',{root:chapter.rootEventId});
                }
                const used=new Set(s.chapters.flatMap(c=>[c.goal,...(c.goalHistory ?? [])]).map(normalizeChapterGoal));
                const offers=(chapter.result.nextGoals ?? []).flatMap((goal,index)=>
                  chapter.refusedGoals?.includes(index) || used.has(normalizeChapterGoal(goal.words))?[]:[{...goal,index}]);
                if(naturalOnly && offers.length) {
                  const host=world.catalog.locate(offers[0].anchorId);
                  assert.ok(host,'下一步在已经知道的人物或地标');
                  await visit(offers[0].anchorId);
                  await reply('chapter-open');
                  log('在现场询问接下来能做什么',{place:host.place.name,anchor:offers[0].anchorId,words:offers[0].words});
                } else await openGoals();
                const available=[];
                for(const offer of offers)
                  if(await page.locator('[data-act="chapter-accept:'+offer.index+'"]').count()) available.push(offer);
                if(!naturalOnly && available.length>1) {
                  await reply('chapter-decline:'+available[1].index);
                  log('收起一条建议',{words:available[1].words});
                }
                const canChoose=playerGroundedFollowup && chapter.result.state==='completed' && !offers.length;
                if(naturalOnly && !available.length && !canChoose)
                  throw Error('世界没有给下一步。当前章节：'+chapter.goal);
                const returnToGuard=!naturalOnly && process.argv.includes('--return-to-rowan') && s.chapters.length===1;
                let words,playerChoice;
                if(returnToGuard) {
                  await visit(white.rowan);await dismiss();
                  words='洛安，我想从断旗关附近找一户需要口粮的人家，去看一看他们缺什么，再决定怎么帮。';
                  log('回到已见过的洛安身边，从断旗关提出新目标',{anchor:white.rowan,words});
                } else if(available.length) words=available[0].words;
                else if(canChoose) {
                  playerChoice=s.chapters.length===1 ? await firstConcertFollowup(s,world,chapter) :
                    await groundedGoal(s,world,chapter,used,true);
                  words=playerChoice.words;
                  assert.ok(!used.has(normalizeChapterGoal(words)),'现场提出不同的后续目标');
                } else words=(await groundedGoal(s,world,chapter,used)).words;
                if(returnToGuard || !available.length) await openGoals();
                if(!returnToGuard && available.length && (naturalOnly || s.chapters.length===1))
                  await reply('chapter-accept:'+available[0].index);
                else {await page.locator('#chapter-intent').fill(words);await reply('chapter-custom');}
                const next=await until(async()=>{
                  const next=await saved(),current=currentChapter(next);
                  if(next.chapters?.length===s.chapters.length+1 && current?.rootEventId!==chapter.rootEventId &&
                    current?.goal===words) return current;
                  const feedback=await page.locator('#dialog-feedback').textContent();
                  if(/已经记在|换一个目标|已经收起|先到一个|先完成/.test(feedback ?? ''))
                    throw Error('新目标未保存。'+feedback);
                },'新目标已生成不同的章节编号');
                if(returnToGuard) assert.equal(next.anchorId,white.rowan,'断旗关的新章实际从洛安处发出');
                if(playerChoice) {
                  assert.equal(next.anchorId,playerChoice.placeId,'新章实际从记录的现场发出');
                  const evidence={...playerChoice,chosenBy:'automated_browser',sourceChapter:chapter.rootEventId,
                    sourceEvent:chapter.result.eventId,acceptanceEvent:next.intentEventId,newChapter:next.rootEventId};
                  run.playerGroundedFollowups.push(evidence);
                  log('玩家从已见过的现场提出下一打算',evidence);
                }
                await dismiss();
                log('玩家定下新的旅程目标',{words,root:next.rootEventId,previousRoot:chapter.rootEventId,anchor:next.anchorId,
                  ...(!returnToGuard && available.length && (naturalOnly || s.chapters.length===1) && {
                    worldOpportunity:available[0].index,sourceEvent:chapter.result.eventId,acceptanceEvent:next.intentEventId})});
                if(process.argv.includes('--ask-at-anchor')) {
                  await visit(next.anchorId);
                  const action='news-ask:'+next.intentEventId;
                  if(await page.locator('[data-act="'+action+'"]').count()) {
                    await reply(action);await page.locator('[data-act="news-back"]').waitFor({state:'attached'});
                    log('回到约定的地点追问本章路引',{anchor:next.anchorId,subject:next.intentEventId});
                    const answers='[data-act="news-wait"],[data-act="news-track"],[data-act^="passage:"],'+
                      '[data-act^="event:"],[data-act="generation-retry"],[data-act="menu-generation"]';
                    await page.locator('#dialog').locator(answers).first()
                      .waitFor({state:'attached',timeout:3500}).catch(()=>{});
                    if(await page.locator('[data-act="news-wait"]').count()) {
                      await page.bringToFront();await reply('news-wait');
                      log('在章内现场选择等回信',{subject:next.intentEventId});
                    } else await dismiss();
                  } else await dismiss();
                }
                lastProgress=Date.now();
                continue;
              }
              const regions=chapterRegions(s,world.catalog,chapter);
              const maps=regions.map(r=>world.catalog.get(r.id)).filter(r=>
                !Object.values(s.experienceLedger ?? {}).some(e=>e.regionId===r.id && e.state==='declined') &&
                (r.mechanic ? !Object.keys(s.mechanisms?.[r.mechanic.moduleId]?.crossed ?? {}).length:
                  r.episode && episodeState(r.episode,s.decisions?.[r.id]).node));
              const st=await director(),blocked=[];
              let moved=false;
              for(const map of maps) {
                if(await page.locator('[data-act="news-back"]').count()) await dismiss();
                const ref=s.activePackages.find(p=>p.regionId===map.id),job=st.recent.find(j=>j.hash===ref.contentHash);
                if(lookahead && s.player.region!==map.id && map.episode?.site && routeBetween(world.catalog,s.player.region,map.id)) await go(map.id);
                const here=lookahead ? await saved() : s;
                if(lookahead) await lookahead.prepare(here,chapter,map,world.catalog);
                const action=()=>playOne({ref,map,job},played.length+1);
                const result=lookahead?await lookahead.play(here,chapter,map,action):await action();
                if(result?.blocked) {blocked.push({name:map.name,reason:result.blocked});continue;}
                const after=await saved();
                await captureFixtures();
                if(after.player.region===map.id && map.episode.site && !photographed.has(map.id)) {
                  await page.screenshot({path:path.join(art,'地区-'+(photographed.size+1)+'.png')});
                  photographed.add(map.id);
                }
                lastProgress=Date.now();
                moved=true;
                break;
              }
              if(moved) continue;
              const current=st.recent.filter(job=>job.chapterId===chapter.rootEventId),last=current.at(-1);
              const pending=current.some(job=>['queued','running','validating','publishing','published'].includes(job.stage) &&
                !job.deliveryState && !s.activePackages.some(pkg=>pkg.contentHash===job.hash));
              const limit=['depth','attempts'].includes(st.continuationNotice?.reason)?st.continuationNotice.text:undefined;
              const gap=['capability_gap','asset_gap'].includes(last?.stage)?last.error ?? last.stage:undefined;
              if(continueAfterGap && !pending && !st.budget?.exhausted && (limit || gap)) {
                await abandon(await saved(),chapter,limit ?? gap);
                lastProgress=Date.now();
                continue;
              }
              if(!pending && blocked.length) {
                (run.blocked ??= []).push(...blocked);
                if(continueAfterGap && !st.budget?.exhausted) {
                  await abandon(await saved(),chapter,blocked.map(b=>b.name+' '+b.reason).join(' '));
                  lastProgress=Date.now();
                  continue;
                }
                throw Error('试玩遇到现场条件，尚未完成当前行动。'+blocked.map(b=>b.name+' '+b.reason).join(' '));
              }
              if(!pending && last &&
                ['failed','interrupted','timed_out','capability_gap','asset_gap','budget_exhausted'].includes(last.stage)) {
                if(await retryJob(last)) {lastProgress=Date.now();continue;}
                if(retried.has(last.id) && Date.now()-retried.get(last.id)<20000) {await delay(800);continue;}
                if(continueAfterGap && !st.budget?.exhausted && last.stage!=='budget_exhausted') {
                  await abandon(await saved(),chapter,last.stage+' '+(last.error ?? ''));
                  lastProgress=Date.now();
                  continue;
                }
                throw Error('续篇 '+last.stage+' '+last.error);
              }
              if(!pending && (st.continuationNotice || st.budget?.exhausted))
                throw Error(st.continuationNotice?.text ?? '作者额度已用完');
              if(Date.now()-lastProgress>(mode==='mock'?420000:3600000)) throw Error('在测试观察期内没有可操作的后续片段。'+(last?.stage ?? '这一章尚未排入创作'));
              await delay(800);
            }
            throw Error('测试会话到时');
          } finally {
            run.chapterCounts=readCounts(await saved());
            run.episodeActions=played;
            run.visitedGeneratedRegions=[...photographed];
          }
        }});
    }
    if(checkFixtureActions) await captureFixtureObservation('最后物件观察.json',await saved());
    run.completed=(wantedChapters===0 || (run.chapterCounts?.completed ?? 0)>=wantedChapters) &&
      (!run.continuity || run.continuity.revisitState.status==='passed' && run.continuity.saveReloadState.status==='passed');
  } catch(error) {run.error=String(error.message);throw error;}
  finally {
    run.endedAt=Date.now();
    if(mode==='codex') {
      const settings=await fetch(origin+'/api/author/settings').then(r=>r.json()).catch(()=>null);
      const caps=settings?.capabilities?.codex;
      const wanted=caps?.models?.find(m=>m.id===run.requestedModel || m.aliases?.includes(run.requestedModel));
      run.discovery={runtime:caps?.runtimeVersion ?? null,source:caps?.capabilitySource ?? null,
        reportedModels:caps?.models?.map(m=>m.id) ?? [],requestedModelEfforts:wanted?.supportedEfforts ?? null};
    }
    await writeFile(path.join(art,'实机路线.json'),JSON.stringify(run,null,2));
    const finalSequence=(await saved()).eventSeq;
    if(!run.error) await until(async()=>{
      const latest=JSON.parse(await readFile(path.join(observations,'latest.json'),'utf8'));
      return latest.snapshotEventSeq>=finalSequence;
    },'后台收齐本轮最后一个结果事件',15000);
    const report=await readPlayReport(path.join(temp,'runtime'),target).catch(e=>({error:e.message}));
    const probe=await page.evaluate(()=>window.playTiming?.inputs ?? {});
    const openingEvent=run.steps.find(s=>s.event)?.event;
    const firstJob=(report.jobs ?? []).filter(j=>openingEvent && j.planEvent?.id===openingEvent)
      .sort((a,b)=>a.times.planStarted-b.times.planStarted)[0];
    const fight=run.steps.find(s=>s.name==='打通断旗关'),arrival=run.steps.find(s=>s.name==='实际进入首站');
    const windows=[...(fight?[{name:'关口战斗',start:fight.beganAt,end:fight.at}]:[]),
      ...(arrival?[{name:'首次进图',start:arrival.at-1800,end:arrival.at+500}]:[]),
      ...(report.jobs ?? []).flatMap(j=>[['作者完稿',j.times.draftComplete],['发布',j.times.offered],['激活',j.times.activated]]
        .filter(([,at])=>at!=null).map(([stage,at])=>({name:stage+' '+j.jobId,start:at-1000,end:at+1500})))];
    const frames=await page.evaluate(windows=>{
      const probe=window.playTiming;
      return {viewport:[innerWidth,innerHeight],userAgent:navigator.userAgent,headless:true,
        pageStates:probe?.pageStates,explicitWaitInputs:probe?.explicitWaitInputs,windows:windows.map(w=>{
        const samples=probe?.times.flatMap((t,i)=>t>=w.start && t<=w.end?[[t,Math.round(probe.deltas[i]*10)/10]]:[]) ?? [];
        const sorted=samples.map(pair=>pair[1]).sort((a,b)=>a-b);
        const quantile=p=>sorted[Math.ceil(p*sorted.length)-1] ?? null;
        return {...w,samples,p95:quantile(0.95),p99:quantile(0.99),longFrames:samples.filter(pair=>pair[1]>50)};
      })};
    },windows);
    await writeFile(path.join(art,'帧时间.json'),JSON.stringify(frames));
    await writeFile(path.join(art,'交接与用量.json'),JSON.stringify(report,null,2));
    const batches=[],clocks=[];
    for(const name of (await readdir(observations)).sort()) {
      if(!/^(batch|clock)-.*\.json$/.test(name)) continue;
      const data=JSON.parse(await readFile(path.join(observations,name),'utf8'));
      (name.startsWith('batch-')?batches:clocks).push(data);
    }
    const sword=batches.flatMap(b=>b.events).find(e=>e.kind==='frontier_action' && e.payload.action==='sword');
    const jobStates=[],jobEvents={};
    for(const job of report.jobs ?? []) {
      const jobDir=path.join(temp,'runtime','journeys',job.jobId);
      const state=JSON.parse(await readFile(path.join(jobDir,'state.json'),'utf8'));
      jobStates.push(state);
      await archiveAuthorArtifacts(jobDir,path.join(art,'稿件',job.jobId));
      const lines=await readFile(path.join(jobDir,'events.jsonl'),'utf8');
      jobEvents[job.jobId]=lines.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
    }
    const receipt=jobEvents[firstJob?.jobId]?.map(row=>row.event).find(e=>e.kind==='accepted' && e.requestId===firstJob.requestId);
    const acceptedAt=receipt?.at ?? null;
    run.openingTiming={...probe,requestId:receipt?.requestId ?? null,acceptedAt,swordGrantedAt:sword?.recordedAt ?? null,
      beforeDialogueClose:acceptedAt && probe.closingDialogueAt?acceptedAt<probe.closingDialogueAt:null,
      beforeSword:acceptedAt && sword?acceptedAt<sword.recordedAt:null};
    await writeFile(path.join(art,'实机路线.json'),JSON.stringify(run,null,2));
    await writeFile(path.join(art,'原始交接.json'),JSON.stringify({
      target,buildId,provider:mode,isMock:mode==='mock',isReplay:false,finalSequence,batches,clocks,jobStates,jobEvents
    },null,2));
    for(const ref of (await saved()).activePackages) {
      const pack=await reader.load(ref.contentHash), dir=path.join(art,'实际接入内容',ref.contentHash);
      for(const file of ['descriptor.json',...pack.descriptor.payloadFiles.map(f=>f.path)]) {
        const response=await fetch(origin+'/packages/'+ref.contentHash+'/'+file);
        assert.ok(response.ok,'归档实际发布的内容 '+file);
        const dest=path.join(dir,file);await mkdir(path.dirname(dest),{recursive:true});
        await writeFile(dest,new Uint8Array(await response.arrayBuffer()));
      }
    }
  }
}
