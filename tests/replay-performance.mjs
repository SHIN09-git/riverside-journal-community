// Replay only the published package and end save. The replay branch never submits an author request.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {distance} from '../content/seed/regions.ts';
import {face} from '../src/world/store.ts';
import {enterGame,readSavedWorld} from './game-input.mjs';
import {snapshotPerformance} from './observe-performance.mjs';
import {readPlayWorld} from './play-world.mjs';
import {installSoundProbe} from './sound-probe.mjs';
import {setSoundOptions} from './verify-opening-audio.mjs';
import {walker} from './verify-water-day.mjs';

const [recordPath,gamePath,outPath]=process.argv.slice(2);
if(!recordPath || !gamePath || !outPath)
  throw Error('用法：node --import tsx tests/replay-performance.mjs <quality-run.json> <同版游戏目录> <补测目录>');
const archive=path.dirname(path.resolve(recordPath)), root=path.resolve(gamePath), art=path.resolve(outPath);
assert.notEqual(art,archive);
const record=JSON.parse(await readFile(recordPath,'utf8'));
assert.equal(record.caseId,'S-01');
const request=record.requests.find(request=>request.role==='primary' && request.chapterResult?.state==='completed');
assert.ok(request?.contentHash,'需要已经明确结章的 S-01 存档。');
const savePath=path.join(archive,record.evidence.endSavePath), saveBytes=await readFile(savePath), save=JSON.parse(saveBytes);
const ref=save.activePackages.find(ref=>ref.contentHash===request.contentHash && ref.regionId===save.player.region);
assert.ok(ref,'原档需要保留同一内容 hash 的演出所在地图。');
assert.equal(save.chapters?.at(-1)?.result?.eventId,request.chapterResult.id);
const installed=JSON.parse(await readFile(path.join(root,'build','build.json'),'utf8'));
assert.equal(installed.buildId,record.build.buildId);
await mkdir(art,{recursive:true});
const resultPath=path.join(art,'performance-replay.json');
const result={kind:'archive_replay',operator:'automated_browser',externalModelCalls:0,startedAt:Date.now(),status:'in_progress',
  source:{record:path.resolve(recordPath),sessionId:record.sessionId,authorKind:record.author.kind,build:record.build,
    target:record.target,requestId:request.requestId,contentHash:ref.contentHash,endSaveSha256:createHash('sha256').update(saveBytes).digest('hex'),
    originalChapterResult:request.chapterResult},observationScope:'archived_end_save',chapterOutcomeObservation:'inherited',humanListening:false};
await writeFile(resultPath,JSON.stringify(result,null,2)+'\n',{flag:'wx'});

const temp=await mkdtemp(path.join(tmpdir(),'riverside-performance-replay-'));
let host,hostClosed,browser,phase='prepare_local_package';
async function until(read,label,ms=15000) {
  const stop=Date.now()+ms;
  while(Date.now()<stop) {
    const value=await read();
    if(value) return value;
    await delay(90);
  }
  throw Error(label+' 超时。');
}
try {
  const packages=path.join(temp,'packages');
  await mkdir(packages);
  for(const {contentHash} of save.activePackages) {
    assert.match(contentHash,/^[0-9a-f]{64}$/);
    await cp(path.join(archive,'实际接入内容',contentHash),path.join(packages,contentHash),{recursive:true,errorOnExist:true,force:false});
  }
  const socket=createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  const {port}=socket.address();
  await new Promise(resolve=>socket.close(resolve));
  const env=Object.fromEntries(['SystemRoot','WINDIR','TEMP','TMP','PATH'].filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
  host=spawn(process.execPath,['src/server/start.mjs','--author','mock'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','inherit'],env:{...env,
    RIVERSIDE_RUNTIME_DIR:temp,RIVERSIDE_AUTONOMY:'off',RIVERSIDE_PORT:String(port)}});
  hostClosed=once(host,'close');
  const origin='http://127.0.0.1:'+port;
  result.replayBuild=await until(()=>fetch(origin+'/api/health').then(response=>response.ok && response.json()).catch(()=>null),'同版游戏启动');
  assert.equal(result.replayBuild.buildId,record.build.buildId);
  assert.equal(result.replayBuild.authorRuntimeRevision,record.build.authorRuntimeRevision);
  assert.equal(result.replayBuild.agent,'mock');
  assert.equal(result.replayBuild.autonomy,false);
  const reader=readPlayWorld(origin);
  assert.equal((await reader.load(ref.contentHash)).descriptor.contentHash,ref.contentHash);

  phase='import_end_save';
  try {browser=await chromium.launch();}
  catch {browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'});}
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/api/music/village',route=>route.fulfill({status:204}));
  await page.addInitScript(installSoundProbe,'performance');
  const btn=name=>page.getByRole('button',{name,exact:true});
  const saved=()=>readSavedWorld(page);
  const whenState=(predicate,label)=>until(async()=>{const state=await saved();return state && predicate(state) && state;},label);
  await page.goto(origin);
  await enterGame(page);
  await page.keyboard.press('Escape');
  await btn('读取游戏').click();
  await page.locator('#backup-file').setInputFiles(savePath);
  await btn('确认载入').click();
  const restored=await whenState(state=>state.worldId===save.worldId && state.branchId!==save.branchId && state.player.region===ref.regionId,'载入原章的独立分支');
  await enterGame(page);
  assert.equal(restored.chapters.at(-1).result.eventId,request.chapterResult.id);
  result.replayTarget={worldId:restored.worldId,branchId:restored.branchId};

  phase='performance_output';
  const {catalog}=await reader.world(restored), region=catalog.get(ref.regionId);
  const stage=region.places.find(place=>place.fixture?.kind==='music-stage');
  assert.ok(stage);
  const {walk,object,dismiss}=walker(page,saved,whenState,reader.world);
  await object(stage.id);
  const snapshot=async()=>snapshotPerformance(page,reader,await saved(),ref);
  result.playing=await until(async()=>{
    const state=await snapshot();
    return state.playingEvidence==='matched_audio_output' && state;
  },'原地图曲目进入实时音频输出');
  await page.screenshot({path:path.join(art,'舞台与读数.png')});

  phase='readable_while_muted';
  await dismiss();
  await setSoundOptions(page,btn,{'sound-muted':true});
  await object(stage.id);
  result.muted=await snapshot();
  assert.equal(result.muted.playingEvidence,'fixture_readout');
  assert.equal(result.muted.audio.observed,false);
  await page.screenshot({path:path.join(art,'静音舞台读数.png')});

  phase='leave_through_return_exit';
  await dismiss();
  const exit=region.exits.find(exit=>exit.to===restored.chapters.at(-1).sourceRegion);
  assert.ok(exit,'场地需要有返回来处的出口。');
  await walk(player=>distance(player,exit)===1);
  const key={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'}[face((await saved()).player,exit)];
  await page.keyboard.down(key);
  let returned;
  try {returned=await whenState(state=>state.player.region===exit.to,'从档案地图返回来处');}
  finally {await page.keyboard.up(key);}
  result.returned={region:returned.player.region,eventSeq:returned.eventSeq};
  result.status='passed';
} catch(error) {
  result.status='failed';result.failedStep=phase;result.error=error.message;throw error;
} finally {
  await browser?.close();
  if(host) {host.kill();await hostClosed;}
  result.endedAt=Date.now();
  await writeFile(resultPath,JSON.stringify(result,null,2)+'\n');
  await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:150});
  console.log(resultPath);
}
