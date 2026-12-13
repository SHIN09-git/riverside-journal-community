import { clickTile, enterGame,readSavedWorld,revealReply } from './game-input.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, cp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { verifyAutonomousRoutes, verifyContinuousPlay } from './verify-director.mjs';
import { verifyHud, verifyLiveDialogue } from './verify-hud.mjs';
import { verifyStory } from './verify-story.mjs';
import { verifyEpisodes, verifyEcology } from './verify-episodes.mjs';
import { verifyObservations } from './verify-observations.mjs';
import { verifyCascade, verifyWithdrawals } from './verify-cascade.mjs';
import {verifyWaterDay} from './verify-water-day.mjs';
import {verifyMechanicPlay} from './verify-mechanic.mjs';
import {verifyVersions} from './verify-versions.mjs';
import {verifyEncounters} from './verify-encounters.mjs';
import {installSoundProbe} from './sound-probe.mjs';
import {installRouteRecorder} from './route-presentation.mjs';
import {verifyStream} from './verify-stream.mjs';
import {verifyRevisit} from './verify-revisit.mjs';
import { legacyClient, serveLegacyClient } from './legacy-client.mjs';
import { seedRiverside } from './riverside-profile.mjs';
import {authorRuntimeRevision} from '../scripts/build.mjs';
import {selectQualityCase} from '../scripts/quality-cases.mjs';
import {safeDeliveryRequested} from './author-play-handoff.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const safeDelivery=safeDeliveryRequested(process.argv.slice(2));
const qualityCase=await selectQualityCase(process.argv.slice(2));
const installedPath=process.argv.find(arg=>arg.startsWith('--installed-game='))?.slice('--installed-game='.length);
const playerZip=process.argv.find(arg=>arg.startsWith('--player-zip='))?.slice('--player-zip='.length);
if(installedPath && !(qualityCase && playerZip))
  throw Error('实装验收需要指定游玩案例和安装用的 ZIP。');
const gameRoot=installedPath?path.resolve(installedPath):root;
const qualitySession=qualityCase && {sessionId:randomUUID(),startedAt:Date.now()};
const qualityTools=qualityCase && await import('../scripts/quality-run.mjs');
const resuming=process.argv.includes('--resume-author-save') || process.argv.includes('--resume-opening-draft');
const resumeDir=resuming?process.env.RIVERSIDE_TEST_SAVED_SESSION:undefined;
const resumePort=Number(process.env.RIVERSIDE_TEST_SAVED_PORT);
if(resuming && (!resumeDir || !process.argv.includes('--author-play') ||
    !Number.isInteger(resumePort) || resumePort<1 || resumePort>65535))
  throw Error('续走实机需指定上一局的浏览器目录、运行目录及原端口。');
const providerArg=process.argv.find(arg=>arg.startsWith('--provider='))?.slice('--provider='.length);
const mode = providerArg ?? (process.argv.includes('--real') ? process.env.RIVERSIDE_AGENT || 'codex' : 'mock');
if(!['mock','codex','deepseek'].includes(mode) || process.argv.includes('--real') && mode==='mock')
  throw Error('请指定实际作者 --provider=codex 或 --provider=deepseek；本地演练可用 --provider=mock。');
const siteAudio=process.argv.includes('--site-audio-check');
const sceneKitCheck=process.argv.includes('--scene-kit-check');
const stationInquiryCheck=process.argv.includes('--station-inquiry-check');
const speechCheck=process.argv.includes('--speech');
const sketchCheck=process.argv.includes('--sketch');
const panoramaCheck=process.argv.includes('--panorama');
if(panoramaCheck && mode!=='mock')throw Error('开场检查只用本地作者。');
if(sketchCheck && mode!=='mock')throw Error('写生检查只用本地作者。');
if(speechCheck && mode!=='mock') throw Error('配音检查只用本地作者。');
const openingAudio=speechCheck || process.argv.includes('--opening-audio-check');
const legacyVersion=process.argv.includes('--versions');
const offlineJourney=process.argv.includes('--water-day') || process.argv.includes('--revisit');
if((siteAudio || sceneKitCheck || stationInquiryCheck) && mode!=='mock') throw Error('场景与声景检查只用本地固定稿。');
const recovery=process.argv.find(arg=>arg.startsWith('--recovery='))?.slice(11);
if(recovery && (mode!=='mock' || !['timeout','network','capability','asset'].includes(recovery))) throw Error('未知的本地故障场景');
const chapterRetry=process.argv.includes('--chapter-retry');
if(chapterRetry && (mode!=='mock' || !process.argv.includes('--whitebriar') || !process.argv.includes('--chapters-mock') || recovery))
  throw Error('章节重试需在本地模拟作者的三章路线中运行。');
const authorPlay=process.argv.includes('--author-play'),
  whitebriar = authorPlay || openingAudio || sketchCheck || panoramaCheck || process.argv.includes('--whitebriar'),
  generationSettings = !!recovery || process.argv.includes('--generation-settings'),
  dialogue = process.argv.includes('--dialogue'),
  episodes = whitebriar || generationSettings || process.argv.includes('--world-events'),
  observations = process.argv.includes('--observations'),
  autonomous = process.argv.includes('--auto') || dialogue || episodes || observations,
  story = process.argv.includes('--story'),
  continuous = process.argv.includes('--continuous'),
  fast = process.argv.includes('--fast'),
  roam = process.argv.includes('--roam'),
  earlyErrand = process.argv.includes('--early-errand'),
  errand = earlyErrand || process.argv.includes('--errand');
if(safeDelivery && (siteAudio || sceneKitCheck || stationInquiryCheck || openingAudio || generationSettings || legacyVersion || offlineJourney))
  throw Error('--check-safe-delivery 需要当前版本的完整作者路线，请单独运行替代开场、故障和离线检查。');
const openingFilm=authorPlay && process.argv.includes('--opening-film');
const replayConcert=authorPlay && process.argv.includes('--replay-concert-archive');
if(replayConcert && (mode!=='deepseek' || !process.argv.includes('--check-concert-arrival')))
  throw Error('归档回放需使用离线传输和演出入场检查');
const temp=resumeDir?path.resolve(resumeDir):await mkdtemp(path.join(tmpdir(),'riverside-letter-'));
const port = await new Promise((resolve,reject) => {
  const s = createServer();
  s.once('error',reject);
  s.listen(resumeDir?resumePort:0, '127.0.0.1', () => {
    const n = s.address().port;
    s.close(() => resolve(n));
  });
});
const origin = 'http://127.0.0.1:' + port,
  artRoot = process.env.RIVERSIDE_TEST_ART || path.join(root, 'output', 'playwright'),
  art = qualityCase ? path.join(artRoot,qualityCase.id+'-'+qualitySession.sessionId) : artRoot;
const retainSession=authorPlay && process.env.RIVERSIDE_TEST_RETAIN_SESSION==='1';
const replayDir=path.join(root,'tests','fixtures','herb-garden');
if(process.argv.includes('--revisit')) await cp(path.join(replayDir,'packages'),path.join(temp,'runtime','packages'),{recursive:true});
const host = spawn(process.execPath, [replayConcert?'tests/fixtures/archived-concert-host.mjs':
  recovery || chapterRetry?'tests/fixtures/recovery-host.mjs':'src/server/start.mjs'], {
  cwd: gameRoot,
  windowsHide: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    RIVERSIDE_PORT: String(port),
    RIVERSIDE_RUNTIME_DIR: path.join(temp, 'runtime'),
    RIVERSIDE_AGENT: mode,
    ...(recovery && {RIVERSIDE_TEST_FAULT:recovery,...(recovery==='timeout' && {RIVERSIDE_CONTENT_DEADLINE_MS:'3500'})}),
    ...(chapterRetry && {RIVERSIDE_TEST_FAULT:'chapter-network'}),
    RIVERSIDE_AUTONOMY: autonomous ? 'on' : 'off',
    ...(process.argv.includes('--independent-action') && {RIVERSIDE_MAX_CHAIN_DEPTH:'1'}),
    ...(process.argv.includes('--restore') && process.argv.includes('--writing') && {RIVERSIDE_OBSERVATION_MAX_AGE_MS:'4000'}),
    RIVERSIDE_MOCK_MS: process.env.RIVERSIDE_TEST_DELAY_MS ?? (recovery==='timeout' ? '1100' : observations ? '30000' : generationSettings || process.argv.includes('--slow-author') || process.argv.includes('--writing') ? '7200' : process.argv.includes('--cascade') ? '3500' : episodes ? '1100' : dialogue ? '3500' : continuous ? '1600' : autonomous ? '22000' : fast ? '14000' : '2500')
  }
});
let ctx, page, target, latest, archive, buildId, connectedHealth, qualityBuild, qualityStartSave, qualityFailure, safeDeliveryChecked;
const errors = [],
  workers = [],
  requested = [];
const btn = (n) => page.getByRole('button', { name: n, exact: true });
async function until(f, label, ms = 17000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await f();
    if (value) return value;
    await delay(100);
  }
  throw Error(label + ' 超时');
}
async function profile(slot = 'profile', {oldOpeningAlarm = false} = {}) {
  if (ctx) await ctx.close();
  const opts = { headless: true, viewport: { width: 1280, height: openingFilm?720:900 },
    ...((siteAudio || sceneKitCheck || stationInquiryCheck) && {channel:'chromium'}),
    ...((openingFilm || whitebriar && process.argv.includes('--reading-video')) && {
      recordVideo:{dir:path.join(art,'video'),size:{width:openingFilm?1280:1024,height:720}}
    })
  };
  try {
    ctx = await chromium.launchPersistentContext(path.join(temp, slot), opts);
  } catch {
    ctx = await chromium.launchPersistentContext(path.join(temp, slot), {
      ...opts,
      channel: process.platform === 'win32' ? 'msedge' : 'chrome'
    });
  }
  page = ctx.pages()[0];
  if(qualityCase?.id==='M-03') await page.addInitScript(()=>{
    const observations=window.__riversideArrivalFrames=[];
    let previous;
    const read=()=>({region:document.querySelector('#region-name')?.textContent,title:document.querySelector('#quest h2')?.textContent,
      action:document.querySelector('#quest p')?.textContent,location:document.querySelector('#quest small')?.textContent});
    const sample=()=>{
      const current=read();
      if(current.region && current.region!==previous?.region) {
        const entry={previous,first:current};
        observations.push(entry);
        requestAnimationFrame(()=>requestAnimationFrame(()=>{entry.third=read();}));
      }
      previous=current;
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  if(whitebriar && process.argv.includes('--presentation')) await page.addInitScript(installRouteRecorder);
  if(oldOpeningAlarm) await seedRiverside(page,origin,buildId,{oldOpeningAlarm:true});
  else if(stationInquiryCheck) {
    const {stationWish}=await import('../content/authoring/sample-station-courtyard.mjs');
    await seedRiverside(page,origin,buildId,{openedPass:true,openingGoal:stationWish});
  } else if(generationSettings || siteAudio || sceneKitCheck) await seedRiverside(page,origin,buildId,{openedPass:true});
  else if(!whitebriar && !legacyVersion && (!autonomous || episodes || observations))
    await seedRiverside(page,origin,buildId);
  if(openingFilm) {
    // The shareable recording uses the shipped score even on a machine with a private playlist.
    await page.route('**/api/music/village',route=>route.fulfill({status:204}));
    await page.addInitScript(installSoundProbe,'audio');
  } else if(siteAudio || sceneKitCheck || stationInquiryCheck) await page.addInitScript(installSoundProbe,'samples');
  else if(openingAudio) await page.addInitScript(installSoundProbe,'meters');
  else if(qualityCase?.id==='S-01') await page.addInitScript(installSoundProbe,'performance');
  else if(['--water-day','--hud','--encounters','--observations','--check-market-music','--check-concert-arrival'].some(flag=>process.argv.includes(flag)))
    await page.addInitScript(installSoundProbe);
  if(legacyVersion) await serveLegacyClient(page,await legacyClient(root,temp));
  if (offlineJourney) await page.route('**/api/journey/**',r=>r.abort('connectionrefused'));
  // Exercise the shipping pre-event client protocol in the original ferry and late-news regression suites.
  if (autonomous && !episodes && !observations) {
    archive ??= await legacyClient(root,temp);
    await serveLegacyClient(page,archive);
    await page.route('**/api/journey/activity', route => {
      const payload = route.request().postDataJSON();
      delete payload.world;
      return route.continue({ postData: JSON.stringify(payload) });
    });
  }
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('worker', (w) => workers.push(w.url()));
  page.on('request', (r) => {
    if (r.url().includes('/rules/') && r.url().endsWith('.js')) requested.push(r.url());
  });
  await page.goto(origin);
  if (process.argv.includes('--hud') || panoramaCheck) await page.locator('canvas[aria-label]').waitFor();
  else await enterGame(page);
  page.setDefaultTimeout(17000);
  return page;
}
const saved = () => readSavedWorld(page);
async function whenState(f, label) {
  return until(async () => {
    const s = await saved();
    return f(s) && s;
  }, label);
}
const tile = (x, y) => clickTile(page, x, y);
async function travel(name, region) {
  await btn('走向' + name + '入口').click();
  await whenState((s) => s.player.region === region, '前往' + name);
  await delay(180);
}
async function job() {
  latest = await (await fetch(origin + '/api/journey?' + new URLSearchParams(target))).json();
  return latest;
}
async function ready() {
  const j = await job();
  if (['failed', 'interrupted', 'cancelled'].includes(j.stage)) throw Error(j.error || j.stage);
  return j.times.ready;
}
async function forageUntilNews() {
  const deadline = Date.now() + 315000;
  let trips = 0;
  while (!(await ready())) {
    assert.ok(Date.now() < deadline, '林地活动期间应当收到回信');
    const start = await saved();
    await tile(11, 14);
    await btn('休息一夜').click();
    await whenState((s) => s.facts.rests === start.facts.rests + 1, '在营火整备');
    await travel('林地', 'woods');
    for (const [x, y, item] of [
      [6, 10, 'grain'],
      [10, 15, 'herb'],
      [24, 6, 'herb']
    ]) {
      const before = await saved();
      await tile(x, y);
      await whenState((s) => s.player.bag[item] === before.player.bag[item] + 1, '采集过河补给');
    }
    await travel('河岸镇', 'town');
    trips++;
  }
  assert.ok(!(await page.locator('dialog').isVisible()), '回信不会打断游玩');
  return trips;
}
try {
  await mkdir(art, { recursive: true });
  if(retainSession) await writeFile(path.join(art,'本机续走位置.json'),JSON.stringify({directory:temp,port}));
  await until(async () => {
    try {
      const response=await fetch(origin+'/api/health');
      if(response.ok) {
        const info=await response.json();
        assert.equal(info.agent,mode,'服务实际使用的作者与验收参数不一致');
        connectedHealth=info;
        return buildId=info.buildId;
      }
    } catch {
      return false;
    }
  }, '服务启动');
  if(authorPlay) {
    assert.equal(connectedHealth.authorRuntimeRevision,await authorRuntimeRevision(),'浏览器对应的后台与验收源码指纹一致');
    if(installedPath) {
      const installedBuild=JSON.parse(await readFile(path.join(gameRoot,'build/build.json'),'utf8'));
      assert.equal(buildId,installedBuild.buildId,'实际页面对应已安装的构建');
    }
    if(qualityCase) qualityBuild=await qualityTools.qualityBuild({root:gameRoot,health:connectedHealth,baselineCommit:qualityCase.baselineCommit,
      playerZip,installed:Boolean(installedPath)});
    await writeFile(path.join(art,'验证环境.json'),JSON.stringify({
      startedAt:Date.now(),buildId,authorRuntimeRevision:connectedHealth.authorRuntimeRevision,
      author:replayConcert?'archive-replay':mode,...(replayConcert && {transport:'local archived bytes',externalCalls:0}),
      isMock:mode==='mock',isReplay:replayConcert,restoreOriginalProfile:Boolean(resumeDir),
      localSession:path.basename(temp),port},null,2));
  }
  await profile();
  if(panoramaCheck) {
    const {verifyPanorama}=await import('./verify-panorama.mjs');
    await verifyPanorama({page,art,errors,buildId});
  } else if(stationInquiryCheck) {
    const {verifyStationInquiry}=await import('./verify-station-inquiry.mjs');
    await verifyStationInquiry({page,profile,saved,whenState,origin,art,temp,buildId,health:connectedHealth,errors});
  } else if(sceneKitCheck && process.argv.includes('--vale')) {
    const {verifyVale}=await import('./verify-vale.mjs');
    await verifyVale({page,saved,whenState,art,errors,buildId,fight:process.argv.includes('--counter')});
  } else if(sceneKitCheck) {
    const {verifySceneKits}=await import('./verify-scene-kits.mjs');
    await verifySceneKits({page,saved,whenState,origin,art,temp,buildId,health:connectedHealth,errors});
  } else if(siteAudio) {
    const {verifySiteAudio}=await import('./verify-site-audio.mjs');
    await verifySiteAudio({page,btn,saved,whenState,origin,art,temp,buildId,health:connectedHealth,errors});
  } else if(sketchCheck) {
    const {verifySketch}=await import('./verify-sketch.mjs');
    await verifySketch({page,btn,saved,whenState,until,art,buildId,errors});
  } else if(speechCheck) {
    const {verifySpeech}=await import('./verify-speech.mjs');
    await verifySpeech({page,btn,saved,whenState,until,art,buildId,errors});
  } else if(openingAudio) {
    const {verifyOpeningAudio}=await import('./verify-opening-audio.mjs');
    await verifyOpeningAudio({page,btn,until,origin,art,buildId});
  } else if(recovery) {
    const {verifyRecovery}=await import('./verify-generation-settings.mjs');
    await verifyRecovery({page,btn,saved,whenState,until,origin,art,errors,mode,buildId,recovery});
  } else if(authorPlay) {
    const {verifyAuthorPlay}=await import('./verify-author-play.mjs');
    if(process.argv.includes('--fork-author-save')) {
      assert.ok(resumeDir,'要从同一手动档分叉，先指定原试玩目录和端口。');
      const before=await saved();
      await page.keyboard.press('Escape');
      await btn('读取游戏').click();
      await page.locator('[data-act="load-manual"]').click();
      await btn('确认载入').click();
      await whenState(s=>s.worldId===before.worldId && s.branchId!==before.branchId,'从手动档创建新分支');
      await enterGame(page);
    }
    if(qualityCase) qualityStartSave=await saved();
    await verifyAuthorPlay({page,saved,whenState,until,travel,origin,art,temp,mode,buildId,qualityCase,safeDelivery});
    safeDeliveryChecked=safeDelivery;
  } else if(process.argv.includes('--revision-opening')) {
    const {verifyRevisionOpening}=await import('./verify-revision-opening.mjs');
    await verifyRevisionOpening({page,saved,whenState,until,origin,art,temp,mode,buildId,errors,profile});
  } else if(generationSettings) {
    const {verifyGenerationSettings}=await import('./verify-generation-settings.mjs');
    await verifyGenerationSettings({page,btn,saved,whenState,until,origin,art,errors,mode});
  } else if(whitebriar) {
    const {verifyWhitebriar}=await import('./verify-whitebriar.mjs');
    await verifyWhitebriar({page,ctx,btn,saved,tile,whenState,travel,until,origin,art,temp,errors,mode,profile});
  } else if(process.argv.includes('--water-day')) {
    await verifyWaterDay({page,saved,whenState,travel,art,errors});
  } else if(process.argv.includes('--revisit')) {
    await verifyRevisit({page,btn,saved,whenState,travel,origin,art,errors,replayDir});
  } else if(process.argv.includes('--encounters')) {
    await verifyEncounters({page,saved,whenState,until,travel,art,errors});
  } else if(legacyVersion) {
    await verifyVersions({page,btn,saved,until,whenState,art,errors});
  } else if (process.argv.includes('--mechanic')) {
    await verifyMechanicPlay({page,btn,saved,tile,until,whenState,origin,art,mode,temp,errors});
  } else if(process.argv.includes('--news')) {
    const {verifyNews}=await import('./verify-news.mjs');
    await verifyNews({page,btn,saved,whenState,until,origin,art,temp,errors});
  } else if(process.argv.includes('--trails')) {
    const {verifyTrails}=await import('./verify-trails.mjs');
    await verifyTrails({page,btn,saved,whenState,travel,until,origin,art,temp,errors});
  } else if(process.argv.includes('--tracks')) {
    const {verifyTracks}=await import('./verify-tracks.mjs');
    await verifyTracks({page,btn,saved,whenState,travel,until,origin,art,temp,errors});
  } else if(process.argv.includes('--mill-repair')) {
    const {verifyMill}=await import('./verify-mill.mjs');
    await verifyMill({page,btn,saved,whenState,travel,until,origin,art,errors});
  } else if(process.argv.includes('--independent-action')) {
    const {verifyIndependentAction}=await import('./verify-independent-action.mjs');
    await verifyIndependentAction({page,btn,saved,whenState,travel,until,origin,art,temp,errors});
  } else if(process.argv.includes('--field-work')) {
    const {verifyFieldWork}=await import('./verify-field-work.mjs');
    await verifyFieldWork({page,saved,whenState,travel,until,origin,art,temp,errors});
  } else if(process.argv.includes('--route-choice')) {
    const {verifyRouteChoice}=await import('./verify-route-choice.mjs');
    await verifyRouteChoice({page,btn,saved,whenState,travel,until,origin,art,temp,errors});
  } else if(process.argv.includes('--opening-choice') && process.argv.includes('--restore')) {
    const {verifyRestoredPromise}=await import('./verify-restored-promise.mjs');
    await verifyRestoredPromise({page,btn,saved,whenState,until,travel,origin,art,temp,errors});
  } else if(process.argv.includes('--opening-choice')) {
    const {verifyOpeningChoice}=await import('./verify-opening-choice.mjs');
    await verifyOpeningChoice({page,btn,saved,whenState,travel,until,origin,art,temp,errors});
  } else if(process.argv.includes('--freight')) {
    const {verifyFreight}=await import('./verify-freight.mjs');
    await verifyFreight({page,btn,saved,whenState,travel,until,origin,art,temp,errors});
  } else if(process.argv.includes('--experience')) {
    const {verifyExperience}=await import('./verify-experience.mjs');
    await verifyExperience({page,btn,saved,tile,whenState,travel,until,origin,art,temp,errors});
  } else if (observations) {
    await verifyObservations({page, ctx, btn, saved, tile, travel, until, whenState, origin, art, temp, errors});
  } else if (process.argv.includes('--withdrawals')) {
    await verifyWithdrawals({surface:()=>({page,ctx}),profile,btn,saved,until,origin,art,errors});
  } else if(process.argv.includes('--stream')) {
    const route=process.argv.includes('--mixed')?'mixed':process.argv.includes('--nursery')?'nursery':'mill';
    await verifyStream({page,btn,saved,whenState,until,origin,art,mode,temp,errors,route});
  } else if (episodes) {
    const play = process.argv.includes('--cascade') ? verifyCascade : process.argv.includes('--ecology') ? verifyEcology : verifyEpisodes;
    await play({page,btn,saved,tile,travel,until,whenState,origin,mode,art,temp,errors,roam});
  } else if (process.argv.includes('--hud')) {
    await verifyHud({ page, btn, saved, whenState, art, errors });
  } else if (dialogue) {
    await verifyLiveDialogue({ page, btn, art, errors });
  } else if (story) {
    await verifyStory({
      page,
      saved,
      btn,
      tile,
      travel,
      until,
      whenState,
      profile,
      origin,
      art,
      mode,
      errors,
      water: process.argv.includes('--water'),
      explore: process.argv.includes('--explore'),
      choice: process.argv.includes('--custom') ? 'custom' : process.argv.includes('--terraces') ? 'terraces' : 'reeds'
    });
  } else if (autonomous && continuous) {
    await verifyContinuousPlay({ page, saved, until, origin, art, btn, tile, whenState });
  } else if (autonomous) {
    await verifyAutonomousRoutes({
      page,
      saved,
      btn,
      travel,
      tile,
      whenState,
      until,
      origin,
      art,
      mode,
      temp,
      errors,
      profile
    });
  } else await letterFlow();
  if(safeDelivery) assert.ok(safeDeliveryChecked,'安全交稿专项未运行作者路线');
} catch (error) {
  qualityFailure=error;
  const name = (generationSettings?'generation-settings-':whitebriar?'whitebriar-':process.argv.includes('--mechanic')?'mechanic-':episodes ? process.argv.includes('--ecology') ? 'ecology-' : 'world-events-' : process.argv.includes('--hud') ? 'hud-' : story ? 'story-' : autonomous ? 'director-' : 'journey-') + mode;
  if (page && !page.isClosed())
    await page.screenshot({ path: path.join(art, name + '-failure.png') }).catch(() => {});
  if (target) {
    await job().catch(() => {});
    await writeFile(
      path.join(art, name + '-failure.json'),
      JSON.stringify({ job: latest, error: String(error), pageErrors: errors }, null, 2)
    );
  }
  throw error;
} finally {
  let qualityArchiveError;
  if(openingFilm && page && !page.isClosed()) {
    const sound=await page.evaluate(async()=>{
      const probe=window.riversideSoundProbe;
      if(!probe?.save) return null;
      const audio=await probe.save();
      return {audio,endedAt:Date.now(),startedAt:probe.audioStartedAt,themes:probe.themes,voices:probe.voices};
    }).catch(()=>null);
    if(sound?.audio) {
      const {audio,...timing}=sound;
      await writeFile(path.join(art,'实机混音.webm'),Buffer.from(audio,'base64'));
      await writeFile(path.join(art,'实机声音记录.json'),JSON.stringify(timing,null,2));
    }
  }
  if(qualityCase) try {
    const current=page && !page.isClosed();
    const authorPrefix=mode==='mock' || replayConcert?null:'RIVERSIDE_'+mode.toUpperCase()+'_';
    const file=await qualityTools.writeQualityRun({art,root,runtime:path.join(temp,'runtime'),qualityCase,health:connectedHealth,build:qualityBuild,
      ...qualitySession,mode,kind:replayConcert?'archive_replay':mode==='mock'?'mock':'real_provider',
      startSave:qualityStartSave,endSave:current?await saved().catch(()=>null):null,
      browser:current?await page.evaluate(()=>({userAgent:navigator.userAgent,headless:true})).catch(()=>null):null,
      viewport:current?page.viewportSize():null,
      audioSettings:current?await page.evaluate(()=>JSON.parse(localStorage.getItem('riverside.sound.v1') ?? 'null')).catch(()=>null):null,
      error:qualityFailure,
      routeSource:providerArg?'--provider':process.argv.includes('--real') && process.env.RIVERSIDE_AGENT?'RIVERSIDE_AGENT':'runner_default',
      requestedModel:authorPrefix?process.env[authorPrefix+'MODEL']:null,requestedEffort:authorPrefix?process.env[authorPrefix+'EFFORT']:null,
      sampleMode:safeDelivery || process.argv.some(arg=>arg.startsWith('--episode-choice='))?'controlled':'natural',
      pace:process.argv.find(arg=>arg.startsWith('--pace='))?.slice(7),continueAfterGap:process.argv.includes('--continue-after-gap')});
    console.log('质量基线记录 '+file);
  } catch(error) {qualityArchiveError=error;console.error('质量基线归档失败。',error.message);}
  if (ctx) await ctx.close();
  if (mode !== 'mock' && episodes) {
    try { await recordAuthorRun(); } catch (error) { console.error('作者计量记录读取失败。',error.message); }
  }
  if (process.platform === 'win32' && host.exitCode === null)
    await promisify(execFile)('taskkill.exe', ['/PID', String(host.pid), '/T', '/F'], {
      windowsHide: true
    }).catch(() => host.kill());
  else host.kill();
  if (!retainSession && !resumeDir && path.dirname(temp) === path.resolve(tmpdir()) && path.basename(temp).startsWith('riverside-letter-'))
    await rm(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
  if(qualityArchiveError && !qualityFailure) throw qualityArchiveError;
}
async function recordAuthorRun() {
  const root=path.join(temp,'runtime'), jobsPath=path.join(root,'journeys');
  const names=await readdir(jobsPath).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  const jobs=async()=>Promise.all(names.map(name=>readFile(path.join(jobsPath,name,'state.json'),'utf8').then(JSON.parse)));
  for (const j of await jobs()) {
    if (['running','queued','validating'].includes(j.stage)) await fetch(origin+'/api/journey/cancel',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...j.request.target,jobId:j.id})});
  }
  const records=async()=>{
    const dir=path.join(root,'author-usage');
    const files=await readdir(dir,{recursive:true}).catch(()=>[]);
    return Promise.all(files.filter(f=>f.endsWith('.json')).map(f=>readFile(path.join(dir,f),'utf8').then(JSON.parse)));
  };
  let calls=await records();
  for(let i=0;i<100 && calls.some(c=>c.stage==='running');i++) { await delay(100); calls=await records(); }
  const notes=await Promise.all((await jobs()).map(async j=>{
    const proposals=[];
    for(const filename of ['draft.json','repair.json']) {
      const raw=await readFile(path.join(jobsPath,j.id,filename),'utf8').then(JSON.parse).catch(()=>undefined);
      const content=raw?.proposal?.content ?? raw;
      if (content?.episode) proposals.push({filename,name:content.name,anchor:content.episode.anchor,contract:content.episode.playContract,
        actors:content.episode.site?.people.map(({id,name,role})=>({id,name,role})),nodes:content.episode.moments});
      if (content?.sourceText) proposals.push({filename,name:content.name,anchor:content.anchor,cases:content.cases,controls:content.controls});
    }
    return {id:j.id,stage:j.stage,hash:j.hash,times:j.times,measurement:j.attempts,proposals,
      error:j.error,causes:j.candidate?.causeEventIds,source:j.candidate?.provenance,signature:j.play?.novelty};
  }));
  const prefix=process.argv.includes('--stream')?'stream-'+(process.argv.includes('--nursery')?'nursery':'mill'):
    process.argv.includes('--mechanic')?'mechanic':'world-events';
  await writeFile(path.join(art,prefix+'-'+mode+'-metrics.json'),JSON.stringify({recorded:Date.now(),buildId,provider:mode,effort:mode==='codex'?process.env.RIVERSIDE_CODEX_EFFORT || 'low':undefined,jobs:notes,calls},null,2));
}
async function letterFlow() {
  const first = await saved(),
    doc = await page.evaluate(() => performance.timeOrigin);
  target = { worldId: first.worldId, branchId: first.branchId };
  const intent = '我想去白鹭渡口，找一条挂蓝灯的粮船';
  await tile(9, 15);
  await (await revealReply(page,'托阿芦给北岸捎句话')).click();
  if (fast) await btn('去芦苇荡赶集').click();
  else await page.locator('#letter-intent').fill(intent);
  await btn('托阿芦带话').click();
  await until(() => job(), '开场触发');
  await page.locator('dialog').waitFor({ state: 'hidden' });
  console.log('已从开场寄信，生成器 ' + mode + '，任务 ' + latest.id);
  if (earlyErrand) {
    await tile(9, 15);
    await (await revealReply(page,'去望台看水痕')).click();
  }
  if (fast || roam) {
    await tile(9, 15);
    await page
      .getByText(/先去|井边在收粮/)
      .first()
      .waitFor();
    if (fast) await delay(420);
    await btn('继续赶路').click();
  }
  await tile(18, 10);
  await (await revealReply(page,'先替你收麦')).click();
  await travel('林地', 'woods');
  for (const [x, y, n] of [
    [6, 10, 1],
    [10, 9, 2],
    [13, 7, 3]
  ]) {
    await tile(x, y);
    await whenState((s) => s.player.bag.grain === n, '采粮');
  }
  await tile(10, 15);
  await whenState((s) => s.player.bag.herb === 2, '采药');
  await tile(21, 12); // The channel is at (19,12) until the timber bridge is built.
  await whenState(
    (s) =>
      s.player.hp < 6 &&
      Math.abs(s.player.x - s.entities.enemy.x) + Math.abs(s.player.y - s.entities.enemy.y) === 1,
    '在营地遇见苔团'
  );
  await page.keyboard.press('Space');
  await whenState((s) => s.entities.enemy.hp === 1, '击中苔团');
  await delay(400);
  await page.keyboard.press('Space');
  await whenState((s) => s.entities.enemy.hp === 0, '清出营地小路');
  await tile(26, 14);
  await whenState((s) => s.entities.chestOpened, '取木箱里的金币');
  await travel('河岸镇', 'town');
  await tile(26, 15);
  await btn('卖出').click();
  await btn('卖出 · 3 金币').click();
  await btn('卖出 · 3 金币').click();
  await page.keyboard.press('Escape');
  await tile(18, 10);
  await (await revealReply(page,'捐出 3 份粮食')).click();
  await whenState((s) => s.quest.outcome === 'donated', '捐粮');
  if (!earlyErrand && !roam) {
    await tile(9, 15);
    await page.getByRole('heading', { name: '渡船人阿芦' }).waitFor();
  }
  if (errand) {
    if (!earlyErrand) await (await revealReply(page,'去望台看水痕')).click();
    await travel('北路', 'road');
    await tile(28, 6);
    await btn('记下水痕').click();
    await whenState((s) => s.ferryErrand === 'seen', '读取水位');
    await travel('河岸镇', 'town');
    await tile(9, 15);
    await btn('报水痕，领 3 金币').click();
    await whenState((s) => s.ferryErrand === 'paid', '领取水讯船脚');
    await tile(9, 15);
  }
  let dialogue, trips;
  if (roam) {
    trips = await forageUntilNews();
    dialogue = (await job()).arrival;
    await travel('北路', 'road');
  } else {
    await page.getByRole('heading', { name: '渡船人阿芦' }).waitFor();
    console.log('已采粮、采药、交易并捐粮。渡船人处的任务状态：' + (await job()).stage);
    await until(ready, '内容与 Worker 就绪', 315000);
    const body=page.locator('#dialog-body');
    await body.getByText(latest.name,{exact:false}).first().waitFor();
    dialogue = await body.innerText();
    assert.ok(dialogue.includes(latest.name));
    await revealReply(page,'循着回信赶路');
    await btn('循着回信赶路').click();
    await whenState((s) => s.player.region === 'road', '随阿芦的指引到北路');
  }
  const active = await whenState(
    (s) => s.activePackages.some((r) => r.contentHash === latest.hash),
    '旧驿门接入'
  );
  const ref = active.activePackages.find((r) => r.contentHash === latest.hash);
  await travel(latest.name, ref.regionId);
  const descriptor = await (await fetch(origin + '/packages/' + ref.contentHash + '/descriptor.json')).json();
  const region = await (
    await fetch(
      origin +
        '/packages/' +
        ref.contentHash +
        '/' +
        descriptor.manifest.files.find((p) => p.startsWith('regions/'))
    )
  ).json();
  const merchant = region.places.find((p) => p.kind === 'merchant'),
    module = descriptor.manifest.rule.moduleId;
  const landmark = region.places.find((p) => p.id.endsWith('/landmark'));
  assert.ok(landmark);
  if (mode !== 'mock') {
    assert.match(JSON.stringify(region), /白鹭|蓝灯|粮船/);
    assert.ok(region.props.some((p) => p.kind === 'boat'));
    assert.ok(region.props.some((p) => p.kind === 'lantern' && p.variant === 0));
  }
  await tile(landmark.x, landmark.y);
  await page.getByRole('heading', { name: landmark.name }).waitFor();
  assert.ok((await page.locator('#dialog-body').innerText()).includes(landmark.text));
  await page.keyboard.press('Escape');
  const shotPrefix = 'journey-' + mode + (roam ? '-roam' : '');
  await page.screenshot({ path: path.join(art, shotPrefix + '-landing.png') });
  await tile(merchant.x, merchant.y);
  await page.getByRole('heading', { name: merchant.name + '的货摊' }).waitFor();
  const prices = [];
  for (let i = 0; i < 2; i++) {
    const buy = page.getByRole('button', { name: /^买 1 份 · \d+ 金币$/ });
    await buy.waitFor();
    const before = await saved(),
      price = Number((await buy.innerText()).match(/· (\d+)/)[1]);
    prices.push(price);
    await buy.click();
    const after = await whenState(
      (s) => s.moduleStates[module].state.totalBought === i + 1,
      '真实 Worker 成交'
    );
    assert.equal(after.player.gold, before.player.gold - price);
    assert.equal(after.player.bag.grain, before.player.bag.grain + 1);
    assert.equal(
      after.entities.merchants[merchant.id].gold,
      before.entities.merchants[merchant.id].gold + price
    );
    assert.equal(after.entities.merchants[merchant.id].grain, 11 - i);
    assert.equal(after.quest.outcome, 'donated');
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-act="buy-quote"]')?.disabled &&
        !!document.querySelector('[data-act="buy-quote"]')
    );
  }
  assert.ok(prices[1] >= prices[0]);
  assert.equal(await page.evaluate(() => performance.timeOrigin), doc);
  await page.screenshot({ path: path.join(art, shotPrefix + '-quote.png') });
  await btn('离开货摊').click();
  await travel('北路', 'road');
  await travel(latest.name, ref.regionId);
  const beforeReload = await saved();
  await profile();
  assert.deepEqual(await saved(), beforeReload);
  const finalJob = await job();
  assert.ok(finalJob.times.demand && finalJob.times.ready && finalJob.times.entered && finalJob.times.met);
  assert.ok(workers.length && requested.some((u) => u.includes(ref.contentHash)));
  assert.deepEqual(errors, []);
  const evidence = {
    mode,
    model: finalJob.model,
    route: roam
      ? '先问回信就离开，继续采集，来信后从旧驿门进入'
      : fast
        ? '直接问船'
        : earlyErrand
          ? '寄信后接下水讯，先完成补给和望台差事再问船'
          : errand
            ? '完成补给、问船并去望台报水痕'
            : '完成补给后问船',
    buildId: active.buildId,
    sessionNavigationCount: 0,
    worldId: target.worldId,
    contentHash: ref.contentHash,
    intent: finalJob.intent,
    destination: region.name,
    landmark: landmark.name,
    dialogue,
    foragingTrips: trips,
    prices,
    beforeReload: beforeReload.player,
    inventory: beforeReload.entities.merchants[merchant.id],
    totalBought: beforeReload.moduleStates[module].state.totalBought,
    fullSaveMatchedOnReopen: true,
    workerRequests: requested.map((u) => new URL(u).pathname),
    ...Object.fromEntries(
      ['times', 'readyMs', 'bufferMs', 'gapMs', 'waitMs', 'attempt', 'events'].map((k) => [k, finalJob[k]])
    )
  };
  const prefix =
    shotPrefix + (fast ? '-fast' : '') + (earlyErrand ? '-early-errand' : errand ? '-errand' : '');
  await writeFile(path.join(art, prefix + '.json'), JSON.stringify(evidence, null, 2));
  if (mode !== 'mock')
    await cp(
      path.join(temp, 'runtime', 'packages', ref.contentHash),
      path.join(art, 'generated', ref.contentHash),
      { recursive: true }
    );
  console.log(
    JSON.stringify({
      name: region.name,
      prices,
      readyMs: finalJob.readyMs,
      bufferMs: finalJob.bufferMs,
      gapMs: finalJob.gapMs,
      waitMs: finalJob.waitMs
    })
  );
  if (mode === 'mock' && !process.argv.includes('--skip-fault')) {
    await workerFault();
    await gateFlow();
  }
}

async function workerFault() {
  await profile('fault');
  const seed = await saved(),
    dir = path.join(temp, 'fault-candidate');
  await cp(path.join(root, 'content', 'packs', 'tide-granary'), dir, { recursive: true });
  const source = path.join(dir, 'rules', 'grain.ts');
  const ts = (await readFile(source, 'utf8')).replace(
    /export function evaluate\([^)]*\)\s*:\s*MarketOutput\s*\{/,
    (match) => match + "\n  if(input.kind==='buy' && input.state.totalBought===1){ for(;;){} }"
  );
  assert.ok(ts.includes('for(;;)'));
  await writeFile(source, ts);
  const cli = async (args) =>
    (
      await promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/content-cli.mjs', ...args], {
        cwd: root,
        windowsHide: true,
        env: {
          ...process.env,
          RIVERSIDE_PORT: String(port),
          RIVERSIDE_RUNTIME_DIR: path.join(temp, 'runtime')
        }
      })
    ).stdout.trim();
  const built = await cli(['pack', dir, '--world', seed.worldId, '--branch', seed.branchId]);
  await cli(['publish', built]);
  await travel('北路', 'road');
  await page.waitForFunction(() =>
    /staged|active/.test(document.getElementById('delivery-status').dataset.stage)
  );
  await page.keyboard.press('ArrowRight');
  await whenState((s) => s.activePackages.length === 1, '故障测试集市接入');
  await travel('潮生粮栈', 'river/tide-granary/landing');
  await tile(17, 11);
  await btn('买 1 份 · 5 金币').click();
  await btn('买 1 份 · 6 金币').waitFor();
  const previous = await saved();
  await btn('买 1 份 · 6 金币').click();
  const module = 'river/tide-granary/grain-price';
  const suspended = await whenState((s) => s.moduleStates[module].suspended, '终止超时 Worker');
  assert.match(suspended.moduleStates[module].suspended, /超时/);
  assert.deepEqual(suspended.player, previous.player);
  assert.deepEqual(suspended.entities, previous.entities);
  assert.deepEqual(suspended.tradeReceipts, previous.tradeReceipts);
  assert.deepEqual(suspended.moduleStates[module].state, previous.moduleStates[module].state);
  await until(() => !page.workers().length, '浏览器释放规则 Worker');
  await btn('离开货摊').click();
  await travel('北路', 'road');
  await travel('河岸镇', 'town');
  await profile('fault');
  const reloaded = await saved();
  assert.equal(reloaded.player.region, 'town');
  assert.deepEqual(reloaded.moduleStates, suspended.moduleStates);
  await tile(26, 15);
  await btn('卖出').click();
  await btn('卖出 · 3 金币').click();
  await whenState((s) => s.player.gold === 3, '规则暂停后继续基础交易');
  await writeFile(
    path.join(art, 'worker-fault.json'),
    JSON.stringify(
      {
        buildId: seed.buildId,
        timedOut: true,
        workerTerminated: true,
        committedPurchases: reloaded.moduleStates[module].state.totalBought,
        priorTransactionPreserved: true,
        continuedTownTrade: true
      },
      null,
      2
    )
  );
  console.log('T13 真实浏览器 Worker 超时后已终止，之前的成交保留，回镇仍可交易。');
}

async function gateFlow() {
  await profile('gate');
  const seed = await saved(),
    documentAt = await page.evaluate(() => performance.timeOrigin);
  target = { worldId: seed.worldId, branchId: seed.branchId };
  await tile(9, 15);
  await (await revealReply(page,'托阿芦给北岸捎句话')).click();
  await btn('去梯田找粮栈').click();
  await btn('托阿芦带话').click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await travel('北路', 'road');
  await tile(15, 2);
  const gate = page.getByRole('heading', { name: '旧驿门' });
  const crossed = (s) => s.activePackages.some((r) => r.regionId === s.player.region);
  const gateMode = await until(async () =>
    (await gate.isVisible()) ? 'heard-at-gate' : crossed(await saved()) && 'already-open',
    '在旧驿门听回信，或直接穿过已经开通的门');
  if (gateMode === 'heard-at-gate') {
    await btn('循着回信赶路').waitFor({ timeout: 30000 });
    await btn('循着回信赶路').click();
  }
  const ready = await job();
  const arrived = await whenState(crossed, '从旧驿门直接进入新地图');
  assert.equal(arrived.activePackages[0].contentHash, ready.hash);
  assert.equal(await page.evaluate(() => performance.timeOrigin), documentAt);
  await writeFile(
    path.join(art, 'journey-gate.json'),
    JSON.stringify(
      {
        source: 'mock',
        buildId: seed.buildId,
        arrived: arrived.player.region,
        gateMode,
        firstDemand: ready.events.find((e) => e.kind === 'demand'),
        usedFerryman: false,
        sessionNavigationCount: 0
      },
      null,
      2
    )
  );
  console.log('直接从旧驿门接到回信并过图，同一页面无需回镇找人。');
}
