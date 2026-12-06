import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,open,readFile,readdir,unlink,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {white} from '../src/contracts/whitebriar.ts';
import {readPlayReport} from '../scripts/play-report.mjs';
import {enterGame,readSavedWorld,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {installSoundProbe,soundProbe} from './sound-probe.mjs';
import {verifyAuthorPlay} from './verify-author-play.mjs';
import {verifyStream} from './verify-stream.mjs';

const followup='带台边的曲谱去找乐手阿铃，问问蓝点是什么意思。';
const json=async file=>JSON.parse(await readFile(file,'utf8'));
const missing=error=>{if(error.code!=='ENOENT') throw error;};
async function readJobEvents(runtime,id) {
  const lines=(await readFile(path.join(runtime,'journeys',id,'events.jsonl'),'utf8').catch(missing) ?? '').split('\n');
  lines.pop(); // A live producer can be writing the final line.
  return lines.filter(Boolean).map(line=>JSON.parse(line).event);
}
const timeout=30000;
async function until(check,label,ms=timeout) {
  const deadline=Date.now()+ms;
  do {
    const result=await check();
    if(result) return result;
    await wait(150);
  } while(Date.now()<deadline);
  throw Error(label+'超时');
}

async function evidenceDirectory(directory) {
  await mkdir(directory,{recursive:true});
  try {
    await mkdir(path.join(directory,'runtime'));
    return directory;
  } catch(error) {
    if(error.code!=='EEXIST') throw error;
  }
  const run=await mkdtemp(path.join(directory,'installed-journey-'));
  await mkdir(path.join(run,'runtime'));
  return run;
}

export async function verifyInstalledJourney(root,directory) {
  const art=await evidenceDirectory(directory),runtime=path.join(art,'runtime');
  const report={sessionId:crypto.randomUUID(),authorKind:'mock',provider:'mock',operator:'automated_browser',externalModelCalls:0,
    injectedState:false,root,startedAt:Date.now(),buildId:null,authorRuntimeRevision:null,
    environment:{node:process.version,os:{platform:os.platform(),release:os.release(),arch:os.arch()},
      inputMethod:'keyboard_mouse',authorConfigSource:'test_cli'},
    browser:null,viewport:{width:1280,height:900},target:null,stages:{},screenshots:{},browserErrors:[],
    artifacts:{runtime:'runtime',serverStdout:null,serverStderr:null,
      startSave:null,endSave:null,playReport:null},evidenceErrors:[]};
  const actions=['installedStarted','worldStarted','intentConfirmed','requestAccepted','swordGranted','passCleared',
    'published','resourcesReady','activated','actuallyPlayable','entered','wishFulfilled','chapterOutcome',
    'nextIntentConfirmed','nextIntentAccepted','nextPublished','nextResourcesReady','nextActivated',
    'nextActuallyPlayable','nextEntered','nextStep'];
  for(const stage of actions) report.stages[stage]=null;
  let host,closed,browser,page,origin,start,phase='installedStarted';
  const expect=stage=>{phase=stage;};
  const mark=(stage,data={})=>{
    report.stages[stage]={...data,at:Object.hasOwn(data,'at')?(data.at ?? null):Date.now()};
    report.lastSuccessfulStage=stage;
    console.log('公开安装路线 · '+stage);
  };
  const write=(file,value)=>writeFile(path.join(art,file),JSON.stringify(value,null,2)+'\n');
  const saved=()=>readSavedWorld(page);
  const whenState=(predicate,label)=>until(async()=>{const state=await saved();return state && predicate(state) && state;},label);
  const reply=action=>revealReply(page,page.locator('[data-act="'+action+'"]'));
  const btn=name=>page.getByRole('button',{name,exact:true});
  async function screenshot(stage) {
    if(!page || page.isClosed()) {
      report.screenshots[stage]={path:null,reason:'浏览器页面无法采集'};
      return;
    }
    const file=stage+'.png';
    try {
      await page.screenshot({path:path.join(art,file),timeout:5000});
      report.screenshots[stage]={path:file,reason:null};
    } catch(error) {
      report.screenshots[stage]={path:null,reason:error.message};
    }
  }
  async function retain(label,collect) {
    try {await collect();}
    catch(error) {report.evidenceErrors.push({label,error:error.message});}
  }

  async function launch(port) {
    const out=await open(path.join(art,'server-stdout.log'),'w');
    report.artifacts.serverStdout='server-stdout.log';
    try {
      const err=await open(path.join(art,'server-stderr.log'),'w');
      report.artifacts.serverStderr='server-stderr.log';
      try {
        const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.toUpperCase().startsWith('RIVERSIDE_')));
        host=spawn(process.execPath,['src/server/start.mjs','--author','mock'],{
          cwd:root,windowsHide:true,stdio:['ignore',out.fd,err.fd],
          env:{...env,RIVERSIDE_AGENT:'mock',RIVERSIDE_RUNTIME_DIR:runtime,
            RIVERSIDE_PORT:String(port),RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'500'}
        });
        host.once('error',error=>{report.launchError=error.message;});
        closed=new Promise(resolve=>host.once('close',resolve));
      } finally {await err.close();}
    } finally {await out.close();}
  }

  try {
    await readFile(path.join(root,'先读我.txt'));
    const installedBuild=await json(path.join(root,'build','build.json'));
    const socket=createServer().listen(0,'127.0.0.1');
    await once(socket,'listening');
    const port=socket.address().port;
    await new Promise(resolve=>socket.close(resolve));
    origin='http://127.0.0.1:'+port;
    await launch(port);
    const health=await until(async()=>{
      if(report.launchError || host.exitCode!==null) throw Error(report.launchError ?? '安装包服务提前退出');
      return fetch(origin+'/api/health',{signal:AbortSignal.timeout(2500)})
        .then(response=>response.ok && response.json()).catch(()=>false);
    },'安装包服务启动');
    report.buildId=health.buildId;
    report.authorRuntimeRevision=health.authorRuntimeRevision;
    assert.equal(health.buildId,installedBuild.buildId);
    assert.match(health.authorRuntimeRevision,/^[a-f0-9]{64}$/);
    assert.equal(health.agent,'mock');
    assert.equal(health.autonomy,true);
    assert.equal(health.pid,host.pid);
    mark('installedStarted',{pid:health.pid});

    expect('worldStarted');
    try {browser=await chromium.launch({headless:true});}
    catch {browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true});}
    const context=await browser.newContext({viewport:report.viewport});
    await context.addInitScript(installSoundProbe);
    page=await context.newPage();
    page.setDefaultTimeout(17000);
    page.on('pageerror',error=>report.browserErrors.push(error.message));
    page.on('response',response=>{
      if(response.url().startsWith(origin) && response.status()>=400)
        report.browserErrors.push(response.status()+' '+new URL(response.url()).pathname);
    });
    await page.goto(origin);
    report.browser={version:browser.version(),userAgent:await page.evaluate(()=>navigator.userAgent)};
    await enterGame(page);
    start=await whenState(state=>state.whitebriar,'全新玩家存档');
    report.target={worldId:start.worldId,branchId:start.branchId};
    await write('quality-start-save.json',start);
    report.artifacts.startSave='quality-start-save.json';
    assert.equal(start.buildId,health.buildId);
    assert.equal(start.player.region,white.village);
    assert.equal(start.whitebriar.sword,false);
    assert.ok(start.whitebriar.boss.hp>0 && !start.whitebriar.victory && !start.whitebriar.destination);
    assert.deepEqual(start.activePackages,[]);
    mark('worldStarted',{regionId:start.player.region,eventSeq:start.eventSeq});

    const routeContext={page,saved,whenState,until,origin,art,temp:art,mode:'mock',buildId:health.buildId};
    const stageContext={...routeContext,runtime,report,mark,expect,reply,screenshot};
    expect('intentConfirmed');
    await verifyAuthorPlay({...routeContext,installed:installedRoute(stageContext),
      travel:async(name,region)=>{
        await btn('走向'+name+'入口').click();
        await whenState(state=>state.player.region===region,'前往'+name);
        await wait(180);
      }});
    for(const stage of actions) {
      expect(stage);
      assert.ok(report.stages[stage],'缺少阶段证据 '+stage);
    }
    expect('browserErrors');
    assert.deepEqual(report.browserErrors,[]);
    report.status='passed';
  } catch(error) {
    report.status='failed';
    report.failedStage=phase;
    report.error=error.message;
    await screenshot('failure');
    throw error;
  } finally {
    if(start && page && !page.isClosed()) await retain('最终存档',async()=>{
      await write('quality-end-save.json',await saved());
      report.artifacts.endSave='quality-end-save.json';
    });
    if(browser) await retain('关闭浏览器',()=>browser.close());
    if(host) {
      host.kill();
      await closed;
      await retain('清理测试服务临时凭据',()=>unlink(path.join(runtime,'host-author.key')).catch(missing));
    }
    if(report.target) await retain('游玩报告和稿件谱系',async()=>{
      const play=await readPlayReport(runtime,report.target);
      await write('play-report.json',play);
      report.artifacts.playReport='play-report.json';
      const revisionKinds=new Set(['draft_saved','patch_saved','validation_result','revision_accepted']);
      report.lineage=await Promise.all(play.jobs.map(async job=>({
        jobId:job.jobId,requestId:job.requestId,intentEventId:job.intentEventId,intentRevision:job.intentRevision,
        contentHash:job.hash,stage:job.stage,candidateId:job.candidateId,attempts:job.attempts,
        revisions:(await readJobEvents(runtime,job.jobId)).filter(event=>revisionKinds.has(event.kind))
      })));
    });
    report.endedAt=Date.now();
    const file=path.join(art,'installed-journey.json');
    await write('installed-journey.json',report);
    console.log(file);
  }
}

function installedRoute({page,saved,until,origin,runtime,report,mark,expect,reply,screenshot,...stream}) {
  const reader=readPlayWorld(origin),events=new Map(),readBatches=new Set();
  const branch=path.join(runtime,'observations',report.target.worldId,report.target.branchId);
  const target=new URLSearchParams(report.target);
  let first,next,gateEvent;
  async function received(predicate,label) {
    return until(async()=>{
      const files=await readdir(branch).catch(missing) ?? [];
      for(const name of files.filter(name=>name.startsWith('batch-') && name.endsWith('.json') && !readBatches.has(name))) {
        for(const event of (await json(path.join(branch,name))).events) events.set(event.eventId,event);
        readBatches.add(name);
      }
      return [...events.values()].find(predicate);
    },label);
  }
  const byId=(id,label)=>received(event=>event.eventId===id,label);
  const jobState=id=>json(path.join(runtime,'journeys',id,'state.json'));
  const identity=(chapter,job)=>({jobId:job?.id ?? null,requestId:job?.production.requestId ?? null,
    intentEventId:chapter.intentEventId,intentRevision:job?.production.intentRevision ?? null,contentHash:job?.hash ?? null});
  const failureStages=new Set(['failed','timed_out','interrupted','capability_gap','asset_gap','budget_exhausted','cancelled','superseded']);
  async function request(chapter,playerEvent,stage) {
    expect(stage);
    const director=await until(async()=>{
      const response=await fetch(origin+'/api/journey/director?'+target,{signal:AbortSignal.timeout(5000)});
      assert.ok(response.ok,'读取后台请求状态');
      const status=await response.json();
      return status.recent.find(job=>job.chapterId===chapter.rootEventId && job.triggerEventId===chapter.intentEventId &&
        job.journeyKind===chapter.kind);
    },'后台接收当前的意图');
    const {job,receipt}=await until(async()=>{
      const job=await jobState(director.id).catch(missing);
      if(!job) return;
      const receipt=(await readJobEvents(runtime,job.id))
        .find(event=>event.kind==='accepted' && event.requestId===job.production.requestId);
      return receipt && {job,receipt};
    },'请求已写入制作记录');
    assert.equal(job.source,'mock');
    assert.deepEqual(job.request.target,report.target);
    assert.equal(job.request.journey.intentEventId,chapter.intentEventId);
    assert.equal(job.request.journey.goal,chapter.goal);
    assert.equal(job.production.intentRevision,playerEvent.eventSeq);
    assert.equal(receipt.intentRevision,playerEvent.eventSeq);
    assert.ok(job.production.requestId);
    mark(stage,{...identity(chapter,job),at:receipt.at,eventId:playerEvent.eventId,
      causeEventIds:playerEvent.causeEventIds,words:chapter.goal,anchorId:chapter.anchorId});
    return {chapter,id:job.id};
  }
  async function waitForJob(run,predicate,label) {
    return until(async()=>{
      const job=await jobState(run.id);
      if(failureStages.has(job.stage)) throw Error(job.stage+' '+(job.failureDetail ?? job.error ?? ''));
      if(job.deliveryState==='declined') throw Error('当前稿件在接入前撤回');
      return predicate(job) && job;
    },label);
  }
  async function delivery(run,prefix='') {
    const stage=name=>prefix?prefix+name[0].toUpperCase()+name.slice(1):name;
    expect(stage('published'));
    const published=await waitForJob(run,job=>job.stage==='published','当前稿件发布');
    assert.match(published.hash,/^[a-f0-9]{64}$/);
    const binding=run.binding=identity(run.chapter,published);
    const pack=await reader.load(published.hash);
    assert.ok(pack.descriptor.manifest.candidate.causeEventIds.includes(run.chapter.intentEventId));
    const files=pack.descriptor.payloadFiles.length;
    mark(stage('published'),{...binding,at:published.times.published,regionId:pack.region.id,payloadFiles:files});

    expect(stage('resourcesReady'));
    const ready=await waitForJob(run,job=>job.times.ready,'客户端资源就绪回执');
    assert.equal(ready.hash,published.hash);
    mark(stage('resourcesReady'),{...binding,at:ready.times.ready});

    expect(stage('activated'));
    const activation=await received(event=>event.kind==='package_activated' && event.payload.contentHash===published.hash,
      '同一内容的接入事件');
    assert.ok(activation.causeEventIds.includes(run.chapter.intentEventId));
    assert.ok(activation.targetIds.includes(pack.region.id));
    const ref=(await saved()).activePackages.find(ref=>ref.contentHash===published.hash);
    assert.equal(ref?.regionId,pack.region.id);
    assert.equal(ref.anchorId,run.chapter.anchorId);
    mark(stage('activated'),{...binding,at:activation.recordedAt,eventId:activation.eventId,
      causeEventIds:activation.causeEventIds,entryCondition:activation.payload.entryCondition});
    run.regionId=ref.regionId;
    return ref;
  }
  async function beforeEntry(run,passage,playableStage,enterStage) {
    const job=await waitForJob(run,job=>job.times.actuallyPlayable,'现场可进入回执');
    assert.equal(job.hash,run.binding.contentHash);
    await passage.waitFor({state:'visible'});
    assert.ok(await passage.isEnabled(),'现场入口可以选用');
    if(run===first) assert.ok(job.times.actuallyPlayable>=gateEvent.recordedAt);
    mark(playableStage,{...run.binding,at:job.times.actuallyPlayable,regionId:run.regionId,
      passage:await passage.innerText()});
    expect(enterStage);
  }
  async function entered(run,from,stage) {
    const event=await received(event=>event.kind==='region_entered' && event.origin==='player' &&
      event.payload.from===from && event.payload.to===run.regionId,'查到实际跨图事件');
    const job=await waitForJob(run,job=>job.entryEventId===event.eventId && job.times.entered,'跨图事件关联到同一份稿');
    assert.equal(job.hash,run.binding.contentHash);
    assert.equal((await saved()).player.region,run.regionId);
    mark(stage,{...run.binding,at:event.recordedAt,eventId:event.eventId,from,regionId:run.regionId});
  }
  return {
    openingRoute:['music','0'],expect,
    async intent(state) {
      const chapter=state.chapters[0];
      const event=await byId(chapter.intentEventId,'伊芙愿望确认事件');
      assert.equal(chapter.goal,state.whitebriar.destination.words);
      assert.equal(chapter.intentEventId,state.whitebriar.destination.eventId);
      assert.equal(event.kind,'intent_expressed');
      assert.deepEqual(event.targetIds,[white.ivy]);
      assert.match(chapter.goal,/坐下来听一场演出/);
      assert.equal(state.whitebriar.sword,false);
      mark('intentConfirmed',{...identity(chapter),intentRevision:event.eventSeq,at:event.recordedAt,
        eventId:event.eventId,words:chapter.goal,anchorId:white.ivy});
      first=await request(chapter,event,'requestAccepted');
    },
    async sword(state) {
      const event=await received(e=>e.kind==='frontier_action' && e.payload.action==='sword' &&
        e.origin==='player' && e.targetIds.includes(white.mara),'玛菈交给玩家短剑');
      assert.equal(state.whitebriar.sword,true);
      mark('swordGranted',{at:event.recordedAt,eventId:event.eventId});
    },
    async gate(state) {
      assert.equal(state.player.region,white.pass);
      assert.equal(state.whitebriar.boss.hp,0);
      gateEvent=await byId(state.whitebriar.victory,'守门人战斗获胜事件');
      assert.equal(gateEvent.kind,'combat_resolved');
      assert.equal(gateEvent.origin,'player');
      assert.equal(gateEvent.payload.hpAfter,0);
      assert.ok(gateEvent.targetIds.includes(white.warden));
      mark('passCleared',{at:gateEvent.recordedAt,eventId:gateEvent.eventId});
    },
    delivery:()=>delivery(first),
    beforeEntry:passage=>beforeEntry(first,passage,'actuallyPlayable','entered'),
    entered:()=>entered(first,white.pass,'entered'),
    async play(ref) {
      await screenshot('entered');
      await verifyStream({...stream,page,saved,until,origin,btn:name=>page.getByRole('button',{name,exact:true}),
        errors:report.browserErrors,route:'chapters',selectedChoices:new Map([['performance',1]]),
        beforePassage:async(regionId,hash,passage)=>{
          assert.equal(regionId,next.regionId);
          assert.equal(hash,next.binding.contentHash);
          await beforeEntry(next,passage,'nextActuallyPlayable','nextEntered');
        },
        playRoute:async({go,visit,dismiss,playOne,showChoice,played})=>{
          expect('wishFulfilled');
          const map=(await reader.world(await saved())).catalog.get(ref.regionId);
          const stage=map.places.find(place=>place.fixture?.kind==='music-stage');
          assert.equal(stage?.fixture.state,'playing');
          const sound=await until(async()=>(await soundProbe(page))?.voices.findLast(voice=>voice.loop &&
            !voice.stopped && voice.ms>7000 && voice.connected && voice.rms>0 && voice.state==='running'),'演出实际播放');
          const before=(await saved()).player;
          const job=await jobState(first.id);
          await playOne({ref,map,job},1);
          assert.equal(played.at(-1)?.node,'performance');
          assert.match(played.at(-1)?.chosen,/站在台前旁听/);
          const heard=await received(event=>event.kind==='choice_committed' && event.origin==='player' &&
            event.payload.opportunityId===ref.regionId && event.payload.nodeId==='performance' &&
            event.payload.option===1 && event.payload.terminal,'现场听完演出的玩家操作');
          const receipt=heard.payload.fixtureReceipt;
          assert.equal(receipt?.operation,'rest-stage');
          assert.equal(receipt.targetId,stage.id);
          assert.deepEqual(receipt.transitions,[{fixtureId:stage.id,before:'playing',after:'resting'}]);
          assert.deepEqual(receipt.resources,[]);
          const settled=await saved(),updatedMap=(await reader.world(settled)).catalog.get(ref.regionId);
          assert.deepEqual(settled.player.bag,before.bag);
          assert.equal(settled.player.gold,before.gold);
          assert.equal(updatedMap.places.find(place=>place.id===stage.id).fixture.state,'resting');
          const proof=Object.values(settled.experienceLedger).find(event=>event.eventId===heard.eventId);
          assert.equal(proof?.contentHash,ref.contentHash);
          assert.equal(proof.state,'resolved');
          mark('wishFulfilled',{...first.binding,at:heard.recordedAt,eventId:heard.eventId,regionId:ref.regionId,
            nodeId:heard.payload.nodeId,choice:played.at(-1).chosen,receipt,sound});
          await screenshot('wishFulfilled');

          expect('chapterOutcome');
          const lastResult=settled.chapters[0].result;
          assert.equal(lastResult?.state,'completed');
          assert.equal(lastResult.text,proof.summary);
          const outcome=await byId(lastResult.eventId,'听完演出后的明确章节结算');
          assert.equal(outcome.kind,'chapter_transition');
          assert.equal(outcome.origin,'world');
          assert.deepEqual(outcome.targetIds,[ref.regionId]);
          assert.deepEqual(outcome.payload,{rootEventId:first.chapter.rootEventId,state:'completed'});
          assert.deepEqual(outcome.causeEventIds,[first.chapter.rootEventId,heard.eventId]);
          mark('chapterOutcome',{...first.binding,at:outcome.recordedAt,eventId:outcome.eventId,state:lastResult.state,
            causeEventIds:outcome.causeEventIds,text:lastResult.text});

          expect('nextIntentConfirmed');
          const anchor=ref.regionId.replace(/\/scene$/,'/sheet');
          const offer=lastResult.nextGoals?.findIndex(goal=>goal.words===followup && goal.anchorId===anchor) ?? -1;
          assert.ok(offer>=0,'听完的现场应当给出查看曲谱的下一意图');
          await visit(anchor);
          await (await reply('chapter-open')).click();
          await screenshot('chapterOutcome');
          await (await reply('chapter-accept:'+offer)).click();
          const follow=await stream.whenState(state=>state.chapters[1]?.goal===followup,'从台边曲谱接受下一意图');
          const chapter=follow.chapters[1],accepted=await byId(chapter.intentEventId,'下一场内容的现场意图事件');
          assert.equal(chapter.anchorId,anchor);
          assert.equal(chapter.sourceRegion,ref.regionId);
          assert.notEqual(chapter.intentEventId,first.chapter.intentEventId);
          assert.equal(accepted.kind,'intent_expressed');
          assert.equal(accepted.origin,'player');
          assert.deepEqual(accepted.causeEventIds,[outcome.eventId]);
          mark('nextIntentConfirmed',{...identity(chapter),intentRevision:accepted.eventSeq,at:accepted.recordedAt,eventId:accepted.eventId,
            causeEventIds:accepted.causeEventIds,anchorId:anchor,words:chapter.goal});
          await screenshot('nextIntentConfirmed');
          await dismiss();
          next=await request(chapter,accepted,'nextIntentAccepted');
          assert.notEqual(report.stages.nextIntentAccepted.requestId,first.binding.requestId);
          const nextRef=await delivery(next,'next');
          assert.notEqual(nextRef.contentHash,ref.contentHash);

          expect('nextActuallyPlayable');
          const nextMap=(await reader.load(nextRef.contentHash)).region;
          assert.ok(nextMap.episode.site,'下一份固定稿须提供可跨入的地点');
          await go(nextRef.regionId);
          await entered(next,ref.regionId,'nextEntered');

          expect('nextStep');
          const node=nextMap.episode.moments[0];
          assert.equal(node.id,'look-tune');
          const choice=await showChoice({ref:nextRef,map:nextMap},node);
          await choice.waitFor({state:'visible'});
          assert.ok(await choice.isEnabled());
          const label=await choice.innerText();
          assert.match(label,/数清曲谱边上的蓝点/);
          assert.equal((await saved()).chapters[1].result,undefined);
          mark('nextStep',{...next.binding,regionId:nextRef.regionId,nodeId:node.id,visibleChoice:label});
          await screenshot('nextStep');
        }});
    }
  };
}
