import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {promisify} from 'node:util';
import {chromium} from 'playwright-core';
import {sampleRuinedPost} from '../content/authoring/sample-ruined-post.mjs';
import {white} from '../src/contracts/whitebriar.ts';
import {openingRoutes} from '../src/world/opening-interview.ts';
import {enterGame,readSavedWorld,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {verifyAuthorPlay} from './verify-author-play.mjs';
import {trialTrips,trialDrafts} from '../content/authoring/sample-playbooks.mjs';

const json=async file=>JSON.parse(await readFile(file,'utf8'));
const runNode=promisify(execFile);
const unsafeArrival='土路通往旧哨所。路牌上写着送信人已经脱困，在北岸歇脚。';
const unclearIntro='听见一声响动。附近只有一块路牌。';
const reviewIssues=[
  {kind:'consequence',path:'arrival',quote:'送信人已经脱困',fix:'抵达时送信人还被困在北岸仓房。现场开门后再写脱困。'},
  {kind:'meaning',path:'episode.moments[0].text',quote:'听见一声响动',fix:'写清呼救声来自北岸仓房，让玩家知道先去哪里查看。'}
];
const copyPaths=['/proposal/content/arrival','/proposal/content/episode/moments/0/text'];
const firstTargetPath='/proposal/content/episode/moments/0/at';
const failed=new Set(['failed','timed_out','interrupted','asset_gap','capability_gap','budget_exhausted','cancelled','superseded']);
const promptObjects=prompt=>prompt.split('\n').filter(line=>line.startsWith('{')).map(line=>JSON.parse(line));

export async function verifyHostOpening(root,art,book) {
  const wish=book?trialTrips[book]:'去桦林旧哨所，救出被困的送信人。';
  const routes=Object.entries(openingRoutes).flatMap(([interest,{answers}])=>
    answers.flatMap(({words},index)=>words===wish?[[interest,String(index)]]:[]));
  if(book) assert.equal(routes.length,1,'玩法应当能从伊芙的一条回答找到：'+book);
  const place=book?trialDrafts[book].name:'桦林旧哨所';
  await mkdir(art,{recursive:true});
  await readFile(path.join(root,'先读我.txt'));
  const installedBuild=await json(path.join(root,'build','build.json'));
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=socket.address().port, expectedOrigin='http://127.0.0.1:'+port;
  await new Promise(resolve=>socket.close(resolve));
  const temp=await mkdtemp(path.join(tmpdir(),'riverside-host-opening-'));
  const runtime=path.join(temp,'runtime');
  const location=process.platform==='win32'?runtime.toLowerCase():runtime;
  const instanceId=createHash('sha256').update(location).digest('hex').slice(0,24);
  const worker=crypto.randomUUID(), provider='codex', model='opening-release-fixture';
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.toUpperCase().startsWith('RIVERSIDE_')));
  Object.assign(env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_PORT:String(port),RIVERSIDE_AUTONOMY:'on'});
  const workerArgs=['--worker',worker,'--host',provider,'--model',model,'--effort','high'];
  const launchArgs=['--author','host',...workerArgs];
  const cli=async (file,...args)=>(await runNode(process.execPath,[file,...args],{cwd:root,env,windowsHide:true,timeout:40000})).stdout.trim();
  const health=()=>fetch(expectedOrigin+'/api/health',{signal:AbortSignal.timeout(2000)})
    .then(response=>response.ok && response.json()).catch(()=>false);
  const report={status:'failed',launcher:'scripts/play.mjs',source:'host',provider,model,
    operator:'browser',externalModelCalls:0,injectedState:false,
    turns:[],hud:{},browserErrors:[]};
  let browser,page,phase='启动安装包';
  const saved=()=>readSavedWorld(page);
  const until=async (check,label,ms=30000)=>{
    const deadline=Date.now()+ms;
    do {
      const result=await check();
      if (result) return result;
      await wait(150);
    } while(Date.now()<deadline);
    throw Error(label+'超时');
  };
  const whenState=(test,label)=>until(async()=>{const state=await saved();return state && test(state) && state;},label);
  const waybill=(text)=>page.locator('#waybill-progress').filter({hasText:text}).waitFor({state:'visible'});

  try {
    const url=await cli('scripts/play.mjs',...launchArgs);
    assert.equal(url,expectedOrigin+'/');
    const origin=new URL(url).origin;
    const started=await health();
    assert.equal(started.instanceId,instanceId);
    assert.equal(started.agent,'host');assert.equal(started.autonomy,true);
    assert.equal(started.buildId,installedBuild.buildId);
    report.buildId=started.buildId;
    report.authorRuntimeRevision=started.authorRuntimeRevision;

    try {browser=await chromium.launch({headless:true});}
    catch {browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true});}
    page=await browser.newPage({viewport:{width:1280,height:900}});
    page.setDefaultTimeout(17000);
    page.on('pageerror',error=>report.browserErrors.push(error.message));
    page.on('response',response=>{
      if(response.url().startsWith(origin+'/') && response.status()>=400)
        report.browserErrors.push(response.status()+' '+new URL(response.url()).pathname);
    });
    await page.goto(origin);
    await enterGame(page);
    const start=await whenState(state=>state.whitebriar,'全新玩家存档');
    assert.equal(start.player.region,white.village);
    assert.equal(start.whitebriar.sword,false);
    assert.ok(!start.whitebriar.victory && !start.whitebriar.destination);
    assert.deepEqual(start.activePackages,[]);
    const target=new URLSearchParams({worldId:start.worldId,branchId:start.branchId});
    let dir,expected,packageRef,published;
    const state=()=>json(path.join(dir,'state.json'));
    const artifact=entry=>json(path.join(dir,entry.path));
    const ready=async (predicate,label)=>until(async()=>{
      const job=await state();
      if(failed.has(job.stage)) throw Error(job.stage+' '+(job.failureDetail ?? job.error ?? ''));
      return predicate(job) && job;
    },label);
    async function claim(expectedPhase) {
      phase='领取 '+expectedPhase;
      const task=JSON.parse(await cli('scripts/host-author.mjs','next',...workerArgs,'--wait','25'));
      const job=await state();
      assert.ok(task.id && task.phase===expectedPhase,JSON.stringify({expectedPhase,received:task.phase,stage:job.stage,error:job.error}));
      report.turns.push({phase:task.phase,id:task.id});
      return task;
    }
    async function reply(task,body) {
      phase='提交 '+task.phase;
      const file=path.join(temp,task.id+'.json');
      await writeFile(file,JSON.stringify(body));
      const receipt=await cli('scripts/host-author.mjs','reply','--worker',worker,'--id',task.id,'--file',file);
      assert.deepEqual(JSON.parse(receipt),{accepted:true});
    }

    await verifyAuthorPlay({page,saved,whenState,until,origin,art,temp,mode:'host',buildId:started.buildId,
      qualityCase:{intent:wish},travel:async(name,region)=>{
        await page.getByRole('button',{name:'走向'+name+'入口',exact:true}).click();
        await whenState(state=>state.player.region===region,'前往'+name);
        await wait(180);
      },installed:{
        openingRoute:book?routes[0]:undefined,
        expect:stage=>{phase=stage;},
        async intent(player) {
          const chapter=player.chapters[0];
          assert.equal(chapter.goal,wish);
          assert.equal(chapter.intentEventId,player.whitebriar.destination.eventId);
          assert.equal(player.whitebriar.sword,false);
          const job=await until(async()=>{
            const r=await fetch(origin+'/api/journey/director?'+target);
            assert.ok(r.ok);
            return (await r.json()).recent.find(item=>item.triggerEventId===chapter.intentEventId && item.journeyKind==='opening');
          },'收到伊芙确认的首站愿望');
          dir=path.join(runtime,'journeys',job.id);
          report.request={id:job.id,intentEventId:chapter.intentEventId,words:chapter.goal};
          await waybill('等待当前聊天领取路引');
          report.hud.awaiting=await page.locator('#waybill-progress').innerText();
          const author=await claim('author');
          assert.ok(author.prompt.includes(wish));
          const {request}=await json(path.join(dir,'request.json'));
          assert.equal(request.journey.intentEventId,chapter.intentEventId);
          assert.equal(request.deliveryScope,'complete_scene');
          if(book) {
            assert.ok(author.prompt.includes(book+'='));
            const content=trialDrafts[book];
            const raw={proposal:{kind:'episode',causes:[chapter.intentEventId],reads:[],content}};
            await reply(author,raw);
            const review=await claim('review');
            const full=promptObjects(review.prompt).find(v=>v.candidate).candidate;
            assert.equal(full.episode.moments.find(n=>n.trial)?.trial,book);
            expected={proposal:{content:full}};
            report.bytes={compact:Buffer.byteLength(JSON.stringify(content)),expanded:Buffer.byteLength(JSON.stringify(full))};
            await reply(review,{issues:[]});
            published=await ready(job=>job.stage==='published','简写稿发布');
            assert.equal(published.attempts.length,1);
            assert.deepEqual(await artifact(published.attempts[0].artifact),raw);
            report.published={id:published.id,contentHash:published.hash};
            return;
          }
          expected={proposal:{kind:'episode',causes:[chapter.intentEventId],reads:[],content:sampleRuinedPost(request)}};
          const normalized=structuredClone(expected);
          normalized.proposal.content.arrival=unsafeArrival;
          normalized.proposal.content.episode.moments[0].text=unclearIntro;
          const original=structuredClone(normalized);
          const firstNode=original.proposal.content.episode.moments[0], qualified=firstNode.at;
          firstNode.at=qualified.replace(/^local\//u,'');
          await reply(author,original);

          const review=await claim('review');
          assert.ok(review.prompt.includes(unsafeArrival) && review.prompt.includes(unclearIntro));
          const reviewed=promptObjects(review.prompt).find(value=>value.candidate).candidate;
          assert.equal(reviewed.episode.moments[0].at,qualified);
          await waybill('正在审读任务和对白');
          report.hud.review=await page.locator('#waybill-progress').innerText();
          await reply(review,{issues:reviewIssues});

          const repair=await claim('repair');
          const contract=promptObjects(repair.prompt).find(value=>value.outputMode==='patch');
          assert.ok(contract,'当前聊天应收到局部文案修订合同');
          assert.deepEqual(contract.requiredPatchPaths,copyPaths);
          assert.ok(copyPaths.every(field=>contract.allowedPatchPaths.includes(field)));
          assert.ok(!contract.allowedPatchPaths.includes(firstTargetPath));
          assert.deepEqual(contract.errors.map(({code,pointer})=>[code,pointer]),reviewIssues.map((issue,index)=>[issue.kind,copyPaths[index]]));
          const before=await state();
          assert.equal(before.stage,'running');
          assert.equal(before.hash,undefined);
          assert.deepEqual((await saved()).activePackages,[]);
          await waybill('正在修订内容');
          report.hud.repair=await page.locator('#waybill-progress').innerText();
          report.patch={baseDraftHash:contract.baseDraftHash,operations:[
            {op:'replace',path:copyPaths[0],oldValue:unsafeArrival,value:expected.proposal.content.arrival},
            {op:'replace',path:copyPaths[1],oldValue:unclearIntro,value:expected.proposal.content.episode.moments[0].text}
          ]};
          await reply(repair,report.patch);

          const rereview=await claim('review');
          assert.notEqual(rereview.id,review.id);
          assert.ok(rereview.prompt.includes(expected.proposal.content.arrival));
          assert.ok(!rereview.prompt.includes(unsafeArrival) && !rereview.prompt.includes(unclearIntro));
          await waybill('正在审读任务和对白');
          report.hud.rereview=await page.locator('#waybill-progress').innerText();
          await reply(rereview,{issues:[]});
          published=await ready(job=>job.stage==='published','修订版审读和发布');
          assert.equal(published.source,'host');
          assert.deepEqual(published.attempts.map(attempt=>attempt.kind),['author','repair']);
          const [first,second]=published.attempts;
          assert.deepEqual(first.storyReview.issues,reviewIssues);
          assert.deepEqual(second.storyReview.issues,[]);
          assert.equal(second.artifact.parentArtifactHash,first.artifact.sha256);
          assert.deepEqual(await json(path.join(dir,path.dirname(first.artifact.path),'draft-1.json')),original);
          assert.deepEqual(await artifact(first.artifact),normalized);
          report.normalization=await artifact(first.patch);
          assert.deepEqual(report.normalization.operations,[{op:'replace',path:firstTargetPath,oldValue:firstNode.at,value:qualified}]);
          assert.deepEqual(await artifact(second.patch),report.patch);
          assert.deepEqual(await artifact(second.artifact),expected);
          report.published={id:published.id,contentHash:published.hash,baseDraftHash:first.artifact.sha256,
            mergedDraftHash:second.artifact.sha256};
        },
        async sword(player) {
          assert.equal(player.whitebriar.sword,true);
          const active=await whenState(state=>state.activePackages.some(ref=>ref.contentHash===published.hash),'浏览器接入审读通过的地图');
          packageRef=active.activePackages.find(ref=>ref.contentHash===published.hash);
          assert.equal(packageRef.anchorId,white.gate);
          const pack=await readPlayWorld(origin).load(packageRef.contentHash);
          assert.equal(pack.region.id,packageRef.regionId);
          assert.ok(pack.descriptor.manifest.candidate.causeEventIds.includes(report.request.intentEventId));
          const hud=page.locator('#opening-generation').filter({hasText:'第一站已备好'});
          await hud.waitFor({state:'visible'});
          assert.match(await hud.getAttribute('title'),new RegExp('先打开断旗关.*'+place,'u'));
          assert.ok(!active.whitebriar.victory);
          report.hud.locked=await hud.getAttribute('title');
          await ready(job=>job.times.ready,'客户端资源就绪回执');
        },
        async gate(player) {
          assert.equal(player.player.region,white.pass);
          assert.equal(player.whitebriar.boss.hp,0);
          assert.ok(player.whitebriar.victory);
          report.gateVictoryEventId=player.whitebriar.victory;
          const hud=page.locator('#opening-generation').filter({hasText:'第一站可以出发'});
          await hud.waitFor({state:'visible'});
          assert.match(await hud.getAttribute('title'),new RegExp('从关门出发.*'+place,'u'));
          report.hud.atGate=await hud.getAttribute('title');
        },
        delivery:()=>packageRef,
        async beforeEntry(passage) {
          await passage.waitFor({state:'visible'});
          assert.ok(await passage.isEnabled());
          assert.equal(await passage.innerText(),expected.proposal.content.episode.site.passage);
          assert.equal((await saved()).player.region,white.pass);
          report.hud.passage=await passage.innerText();
          await ready(job=>job.times.actuallyPlayable,'断旗关首站实际可进入');
        },
        async entered(ref) {
          const after=await saved();
          const job=await ready(job=>job.entryEventId && job.times.entered,'首站跨图事件与地图绑定');
          assert.equal(after.player.region,ref.regionId);
          assert.equal(job.hash,ref.contentHash);
          report.arrival={eventId:job.entryEventId,regionId:ref.regionId,player:after.player.region};
        },
        async play(ref) {
          if(!book) return;
          const {walker}=await import('./verify-water-day.mjs');
          const {runTrial}=await import('./verify-scene-kits.mjs');
          const reader=readPlayWorld(origin),region=(await reader.load(ref.contentHash)).region;
          const {object,walk,dismiss}=walker(page,saved,whenState,reader.world);
          const readOffer=async(site,step)=>{
            const next=page.locator('[data-act="reading-next"]');
            while(await next.isVisible())await next.click();
            const line=page.locator('[data-offer] .invitation-line');
            await line.waitFor({state:'visible'});
            assert.equal(await line.count(),1);
            await line.scrollIntoViewIfNeeded();
            assert.ok((await line.innerText()).includes(site.earlyLead.words));
            const trigger=await line.locator('..').getAttribute('data-offer');
            const seen=await whenState(s=>s.invitations?.some(i=>i.triggerEventId===trigger && i.state==='seen'),'看到现场邀约');
            assert.equal(seen.chapters.at(-1).result,undefined);
            assert.ok(!['queued','binding'].includes(seen.upcomingPlan?.status),'看过路条不会替玩家下单');
            step.trigger=trigger;
            await page.screenshot({path:path.join(art,step.label+'-invitation.png')});
          };
          report.play={label:book};
          await runTrial({page,art,object,walk,dismiss,whenState,readOffer},region,region.id.slice(0,-6),report.play);
          const prior=await saved();
          await page.reload();
          await enterGame(page);
          const loaded=await whenState(s=>s.player.region===ref.regionId,'读回关卡进度');
          assert.deepEqual(loaded.decisions[ref.regionId],prior.decisions[ref.regionId]);
          report.restored=true;
          const act=cmd=>page.locator('[data-act="'+cmd+'"]');
          const click=async cmd=>(await revealReply(page,act(cmd))).click();
          report.chain=[report.play];
          for(const next of ['echo','beacon']) {
            phase='向上一站的当事人问路 '+next;
            const current=(await saved()).chapters.at(-1);
            assert.equal(current.result?.state,'completed');
            const trigger=report.chain.at(-1).trigger;
            const note=(await saved()).invitations.find(i=>i.triggerEventId===trigger);
            assert.equal(note.state,'seen');
            assert.equal(note.parentIntentEventId,current.intentEventId);
            const offer=(await reader.load(note.contentHash)).region.earlyLead;
            assert.equal(offer.words,trialTrips[next]);
            assert.equal(offer.anchorId,note.anchorId);
            assert.ok(!current.result.nextGoals?.some(g=>g.words===offer.words),'结章建议与已见路条去重');
            await object(offer.anchorId);
            await click('upcoming-open');
            const control='offer-now:'+trigger;
            await act(control).waitFor({state:'visible'});
            assert.equal(await act(control).count(),1);
            assert.equal(await page.locator('[data-act^="offer-follow:"]').count(),0);
            await page.screenshot({path:path.join(art,next+'-after-chapter.png')});
            await click(control);
            await dismiss();
            const s=await whenState(s=>s.chapters.at(-1)?.goal===offer.words,'接下下一章');
            const id=s.chapters.at(-1).intentEventId;
            assert.equal(s.invitations.find(i=>i.triggerEventId===trigger).answerEventId,id);
            assert.equal(s.chapters.at(-1).rootEventId,id,'结章后由此刻的答复开章');
            assert.equal(s.shortTrip,undefined);
            const job=await until(async()=>{
              const records=await (await fetch(origin+'/api/journey/director?'+target)).json();
              return records.recent.find(j=>j.triggerEventId===id);
            },'收到后继意愿');
            dir=path.join(runtime,'journeys',job.id);
            const task=await claim('author');
            assert.ok(task.prompt.includes(next+'='));
            const raw={proposal:{kind:'episode',causes:[id],reads:[],content:trialDrafts[next]}};
            await reply(task,raw);
            const review=await claim('review');
            assert.ok(review.prompt.includes(trialDrafts[next].discovery));
            await reply(review,{issues:[]});
            const done=await ready(j=>j.stage==='published','后继地图发布');
            const connected=await whenState(s=>s.activePackages.some(p=>p.contentHash===done.hash),'后继地图接入');
            const dest=connected.activePackages.find(p=>p.contentHash===done.hash);
            assert.equal(dest.anchorId,offer.anchorId);
            await object(offer.anchorId);
            if(!await act('passage:'+dest.regionId).count()) {
              const topic=page.locator('[data-act^="topic:entrance|'+dest.contentHash+'|"]').first();
              if(await topic.count()) await (await revealReply(page,topic)).click();
            }
            await click('passage:'+dest.regionId);
            await whenState(s=>s.player.region===dest.regionId,'抵达下一站');
            await dismiss();
            const site=(await reader.load(dest.contentHash)).region;
            const entry={label:next,source:offer.anchorId,regionId:site.id,hash:done.hash};
            report.chain.push(entry);
            await runTrial({page,art,object,walk,dismiss,whenState,readOffer:next==='echo'?readOffer:undefined},site,site.id.slice(0,-6),entry);
          }
          assert.equal((await saved()).chapters.at(-1).result?.state,'completed');
        }
      }});
    assert.deepEqual(report.browserErrors,[]);
    report.status='passed';
  } catch(error) {
    report.failedPhase=phase;
    report.error=error.message;
    if (page) await page.screenshot({path:path.join(art,'failure.png'),timeout:5000}).catch(()=>{});
    throw error;
  } finally {
    await browser?.close();
    const running=await health();
    if (running?.app==='riverside-journal' && running.instanceId===instanceId && Number.isSafeInteger(running.pid) &&
        running.pid>0 && running.pid!==process.pid) {
      try {process.kill(running.pid);} catch(error) {if(error.code!=='ESRCH') throw error;}
    }
    await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:150});
    const evidence=path.join(art,'host-opening.json');
    await writeFile(evidence,JSON.stringify(report,null,2)+'\n');
    console.log(evidence);
  }
}
