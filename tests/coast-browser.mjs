// Browser acceptance. The only writes to the save are made by the game
// in response to normal button presses, keyboard movement and pointer clicks.
import {inspectInterface} from './inspect-interface.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {appendFileSync,existsSync} from 'node:fs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {white} from '../src/contracts/whitebriar.ts';
import {currentChapter} from '../src/world/chapters.ts';
import {episodeState} from '../src/contracts/episode.ts';
import {trialTrips,previewTrial} from '../src/contracts/field-trial.ts';
import {handwork} from '../src/contracts/handwork.ts';
import {RoutinePlay} from '../src/client/routine-play.ts';
import {coastGoals} from '../src/contracts/coast.ts';
import {walker} from './verify-water-day.mjs';
import {readPlayWorld} from './play-world.mjs';
import {readSavedWorld,enterGame,clickTile,screenTile,revealReply} from './game-input.mjs';
import {respondToWarden} from './warden-input.mjs';

const args=process.argv.slice(2);
const real=args.includes('--author'),resume=args.includes('--resume'),redirect=args.includes('--redirect');
const out=path.resolve(process.env.RIVERSIDE_TEST_ART||'output/coast');
const width=Number(process.env.RIVERSIDE_WIDTH??1440),height=Number(process.env.RIVERSIDE_HEIGHT??900);
const f=s=>path.join(out,s);
const runtime=f('runtime'),history=f('游玩记录.jsonl');
const player=path.resolve(process.env.RIVERSIDE_PLAYER_ROOT||'.');
await mkdir(out,{recursive:true});
if(!resume && existsSync(history))throw Error('请选择新的验收目录。');
let profile,server,context,page,origin,reader,target,build,done;
const dropScene=args.includes('--drop-scene');
const singles=args.includes('--single');
if(singles && (real||resume||redirect||args.some(x=>['--cards','--tour','--story','--private'].includes(x))))
  throw Error('逐站约定只在全新本地样稿中验证。');
let blockedHash,downloaded;
const issues=[];
// Optional review fixtures are reads from this test's fresh, isolated browser.
// Never export an existing profile, an active paid run or a player's own slot.
const tour=args.includes('--tour');
if(tour&&(real||resume||existsSync(f('browser'))))throw Error('巡游只记录全新本地样稿的入场存档。');
if(dropScene&&(real||resume))throw Error('中断下载只在新开的本地演练中测试。');
const log=(label,data={})=>{
  const row={at:Date.now(),label,...data};
  if(target)Object.assign(row,target);
  appendFileSync(history,JSON.stringify(row)+'\n');
  console.log(label,JSON.stringify(data).slice(0,225));
};
const saved=()=>readSavedWorld(page);
const act=k=>page.locator('[data-act="'+k+'"]');
const prefix=k=>page.locator('[data-act^="'+k+'"]');
const errors=[];
const check=async(probe,label,ms=10000)=>{
  const start=Date.now();
  for(;;){
    const value=await probe();
    if(value)return value;
    if(Date.now()-start>=ms)throw Error(label+' 超过本次观察窗口');
    await wait(80);
  }
};
const until=(condition,label,ms)=>check(async()=>{const s=await saved();return s&&condition(s)&&s;},label,ms);
const director=async()=>await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json();
const shot=async(name)=>{
  await page.evaluate(()=>document.fonts.ready);
  await wait(235);
  await page.screenshot({path:f(name+'.png')});
  const screen=await page.evaluate(inspectInterface);
  const info={...screen,colors:screen.green,clips:screen.bad,speaker:screen.appearance,font:screen.body?.font};
  appendFileSync(f('界面检查.jsonl'),JSON.stringify({name,...info})+'\n');
  if(info.colors.length||info.clips.length){
    log('界面待查',{name,...info});issues.push([name,info.colors,info.clips]);
  }
};
const press=async(input)=>{
  const action=await revealReply(page,typeof input==='string'?act(input):input);
  await action.click({timeout:6200});
};
let walkerUI,detour=false;
const dismiss=async()=>{
  for(let i=0;i<5&&await page.locator('dialog').isVisible();i++){
    await page.locator('#dialog-body[inert]').waitFor({state:'hidden'});
    if(await page.locator('dialog[open] #x-close').isVisible())await page.locator('#x-close').click();
    await wait(140);
  }
  await page.locator('dialog').waitFor({state:'hidden'});
};
async function object(id){
  await dismiss();await walkerUI.object(id);await wait(130);
}
async function choose(id,action) {
  await object(id);await press(action);await dismiss();
}
async function start(){
  const socketPath=f('port.txt');
  let port=resume?Number(await readFile(socketPath,'utf8')):0;
  if(!port){
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');port=probe.address().port;
    await new Promise(done=>probe.close(done));await writeFile(socketPath,String(port));
  }
  origin='http://127.0.0.1:'+port;
  const env={...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_AUTONOMY:'on',RIVERSIDE_RUNTIME_DIR:runtime,
    RIVERSIDE_AGENT:real?'codex':'mock',RIVERSIDE_MOCK_MS:process.env.RIVERSIDE_MOCK_MS||'480',
    RIVERSIDE_AUTHOR_MAX_CALLS:process.env.RIVERSIDE_AUTHOR_MAX_CALLS||'16',
    RIVERSIDE_AUTHOR_MAX_INPUT_TOKENS:process.env.RIVERSIDE_AUTHOR_MAX_INPUT_TOKENS||'195000',RIVERSIDE_AUTHOR_MAX_OUTPUT_TOKENS:'18000'};
  for(const k of Object.keys(env))if(k.endsWith('API_KEY')||k.startsWith('RIVERSIDE_HOST_'))delete env[k];
  if(real)throw Error('公开版的自动验收只运行本地样稿。真实作者请从游戏入口游玩。');
  server=spawn(process.execPath,['src/server/start.mjs',...(real?['--author','codex','--model','gpt-6.3-astra','--effort','medium']:[])],
    {env:profile?.env??env,cwd:player,stdio:'inherit',windowsHide:true});
  done=once(server,'exit');
  const health=await check(async()=>{
    if(server.exitCode!==null)throw Error('服务已退出');
    const h=await fetch(origin+'/api/health').then(r=>r.json()).catch(()=>null);
    return h&&h.pid===server.pid&&h.status==='ok'&&h;
  },'本地服务',26000);
  build=health.buildId;
  const options={headless:true,...(process.env.RIVERSIDE_CHROMIUM&&{executablePath:process.env.RIVERSIDE_CHROMIUM}),viewport:{width,height},locale:'zh-CN',...(args.includes('--film')&&{recordVideo:{dir:f('video'),size:{width,height}}})};
  context=await chromium.launchPersistentContext(f('browser'),options).catch(()=>chromium.launchPersistentContext(f('browser'),{...options,channel:'msedge'}));
  page=context.pages()[0]??await context.newPage();
  page.on('pageerror',e=>{errors.push(e.message);log('页面错误',{error:e.message});});
  page.setDefaultTimeout(7800);
  if(args.includes('--large-type'))await page.addInitScript(()=>{
    localStorage.setItem('riverside.reading-scale.v1','130');
  });
  if(dropScene)await page.route('**/packages/*/regions/scene.json',async route=>{
    const hash=new URL(route.request().url()).pathname.split('/')[2];
    if(!blockedHash){
      blockedHash=hash;
      log('模拟首站地图下载中断',{hash});
      return route.abort('connectionreset');
    }
    if(hash===blockedHash)downloaded=true;
    return route.continue();
  });
  await page.goto(origin);
  await enterGame(page);
  const s=await until(s=>s.player,'初始存档');
  target={worldId:s.worldId,branchId:s.branchId};
  reader=readPlayWorld(origin);
  walkerUI=walker(page,saved,until,reader.world,true);
  log(resume?'继续同档':'全新开局',{build,author:env.RIVERSIDE_AGENT,width,height,input:'playwright',submission:'game-ui'});
}
async function opening(){
  const {walk}=walkerUI;
  const initial=await saved();
  if(!initial.whitebriar.destination){
    await object(white.ivy);await shot('00-伊芙');
    await press('opening:interest:coast');await shot('00-路引');
    await press('opening:confirm');
    const s=await until(s=>s.whitebriar?.destination?.words===coastGoals.oven,'确认第一站');
    log('第一站愿望',{words:s.whitebriar.destination.words,event:s.whitebriar.destination.eventId});
    await press('caravan:defend');
    await page.locator('dialog[open]').waitFor({state:'hidden'});
    await until(s=>s.caravan==='defend' && s.whitebriar.alarm,'确认留下守村');
  }
  if(!(await saved()).whitebriar.sword)await choose(white.mara,'white:sword');
  for(let i=0;i<2;i++)await check(async()=>{
    const e=(await saved()).whitebriar.soldiers[i];if(!e.hp)return true;
    if(!(await screenTile(page,e.x,e.y)).visible){
      await walk(p=>Math.abs(p.x-e.x)+Math.abs(p.y-e.y)<=6);
      await wait(310);return;
    }
    await clickTile(page,e.x,e.y);await wait(320);
  },'村口',36000);
  if((await saved()).whitebriar.medicine==='undecided')await choose(white.rowan,'white:give');
  if((await saved()).player.region!==white.pass)await page.getByRole('button',{name:'走向断旗关入口'}).click();
  await until(s=>s.player.region===white.pass,'断旗关',22000);await wait(240);
  if(!(await saved()).whitebriar.inscription)await choose(white.inscription,'white:read');
  if(!(await saved()).whitebriar.seal)await choose(white.seal,'white:seal');
  await walk(p=>p.x===18 && p.y===12);
  await check(async()=>{
    const s=await saved();if(s.whitebriar.victory)return true;
    await respondToWarden(page,s,reader);await wait(120);
  },'打开断旗关',120000);
  log('断旗关打开');await shot('00-关门');
}
async function requestDeparture(n,anchor){
  await object(anchor);
  if(n===1 && await prefix('news-ask:').count()){
    await press(prefix('news-ask:'));
    if(await act('news-wait').count())await press('news-wait');
  }else if(n>1&&await act('upcoming-open').count()){
    await press('upcoming-open');
    if(await act('upcoming-depart').count())await press('upcoming-depart');
    else if(await act('direct-depart').count())await press('direct-depart');
  }
  log('到入口问路',{n,anchor});
  await shot((detour?'改道-':'')+'0'+n+'-入口问路');
  await dismiss();
}
async function toNext(n){
  const s=await saved();
  const order=s.upcomingPlan;
  const anchor=n===1?white.gate:order?.bindingAnchorId??order?.anchorId??currentChapter(s).anchorId;
  const begin=Date.now();
  if(dropScene&&n===1){
    await check(()=>blockedHash,'下载中断');
    await dismiss();await page.keyboard.press('Escape');
    const reload=act('reload-map');
    await reload.waitFor({state:'visible'});
    await shot('00-地图下载中断');
    const before=await director();
    assert.equal(before.latest.hash,blockedHash);
    assert.equal((await saved()).activePackages.length,0);
    await reload.click();
    await reload.waitFor({state:'hidden'});
    assert.equal(downloaded,true);
    await shot('00-重新读取旧稿');
    assert.equal((await saved()).activePackages.length,0,'暂停菜单仍在，等待安全点');
    await dismiss();
    const resumed=await until(g=>g.activePackages.length===1,'安全激活');
    assert.equal(resumed.activePackages[0].contentHash,blockedHash);
    assert.equal((await director()).latest.id,before.latest.id);
    log('下载恢复且原稿接入一次',{jobId:before.latest.id,hash:blockedHash,area:resumed.player.region});
    await shot('00-关闭菜单后通路');
  }
  if((await saved()).activePackages.length<n)await requestDeparture(n,anchor);
  await check(async()=>{
    const s=await saved();
    if(s.activePackages.length>=n)return true;
    const info=await director(),job=n===1?info.latest:info.upcomingPlan?.generation;
    if(!job && (info.activeGeneration?.productionStatus==='stop_unknown'||info.upcomingPlan?.status==='stop_unknown'))
      throw Error('旧稿停止状态待确认，不能开始新一轮写作。');
    if(job&&['failed','interrupted','asset_gap','capability_gap','budget_exhausted','timed_out','stale'].includes(job.stage))
      throw Error('第 '+n+' 站未能接入 '+job.stage+' '+(job.error??''));
  },'第 '+n+' 站通路',real?260000:26000);
  const active=(await saved()).activePackages[n-1];
  await object(active.anchorId);
  const passage='passage:'+active.regionId;
  await shot((detour?'改道-':'')+'0'+n+'-出发');
  await press(passage);
  await until(s=>s.player.region===active.regionId,'进站');
  await wait(420);
  log('到站',{n,hash:active.contentHash,region:active.regionId,sinceLastMs:Date.now()-begin});
  if(tour) {
    const copy=await saved();
    assert.equal(copy.activePackages.at(-1)?.contentHash,active.contentHash);
    assert.equal(copy.player.region,active.regionId);
    const scene=(await reader.world(copy)).catalog.get(active.regionId);
    const atDoor=episodeState(scene.episode,copy.decisions?.[active.regionId]);
    assert.ok(atDoor.steps.every(e=>e.node.on==='enter'),'未替玩家在新站行动');
    assert.equal(atDoor.node?.on,'choice','第一项手动选择仍留给试玩者');
    await mkdir(f('tour'),{recursive:true});
    await writeFile(f('tour/'+(detour?'detour-':'')+n+'.json'),JSON.stringify(copy),{flag:'wx'});
  }
  await shot((detour?'改道-':'')+'0'+n+'-全景');
  await dismiss();
  return active;
}
const moves={apple:[2,0,1,1,0,2],scallion:[0,1,2,2,3],honey:[0,1,1,2],crust:[0,1,2,3],curtain:[0,1,1,2]};
async function work(g,seed,title){
  const auto=args.includes('--auto');
  const cut=await act('beats:auto').count();
  if(!cut)await act('beats:auto').waitFor({state:'attached'});
  await shot(title+'-动手');
  if(auto){await press('beats:auto');return;}
  const task=g.kind==='routine'||g.kind==='shore'?g.task:g.kind;
  let picks=moves[task];
  if(task==='rub')picks=[2,0,1];
  if(g.kind==='shore')picks={ship:[1,0,2,3],gauge:[0,2,1],net:[0,1,0,1,2,0,1,2],shoal:[0,0,2,1,0,2,1,2],inner:[1,2,1,1,2,1],outer:[0,2,0,0,2,0],surf:[0,1,0,2]}[task];
  if(['bell','circle','weave'].includes(task)){
    const r=new RoutinePlay(task,seed);
    if(task==='bell')picks=[...Array(r.depth).fill(0),2];
    if(task==='circle')picks=r.strides.map(s=>s-1);
    if(task==='weave')picks=r.rightFirst?[1,0,1,2,1,0]:[1,2,1,0,1,2];
  }
  assert.ok(picks,task);
  for(const key of picks){
    await press('beats:pick-'+key);await wait(['circle','weave'].includes(task)?420:174);
  }
  if(g.kind==='shore'&&await act('beats:listen').count())await wait(640+picks.length*350);
  else await wait(400);
  await shot(title+'-完成');
  await press('beats:finish');
}
async function performTrial(kind,seed,title){
  await act('trial:0').waitFor({state:'attached'});
  await shot(title+'-动手');
  const steps=[];
  for(let i=0;i<50;i++){
    const view=previewTrial(kind,seed,steps);
    if(view.done)break;
    steps.push(view.hint);
    await press('trial:'+view.hint);
    await wait(145);
  }
  await shot(title+'-完成');
  await press('trial:finish');
  log('用已核对的输入解题',{kind,steps});
}
async function saveAtWindow(){
  await dismiss();await page.keyboard.press('Escape');
  await press('save');
  await check(async()=>!!(await readSavedWorld(page,'manual')),'手动存档');
  await shot('01-手动存档');
  log('保存同一出发点',{eventSeq:(await saved()).eventSeq});
  await dismiss();
}
async function restore(){
  await dismiss();await page.keyboard.press('Escape');await press('menu-saves');
  await press('load-manual');await page.getByRole('button',{name:'确认载入',exact:true}).click();
  await page.waitForLoadState('load');await wait(820);await enterGame(page);
  const s=await until(s=>s.worldId===target.worldId&&s.branchId!==target.branchId,'同一地点读档');
  target={worldId:s.worldId,branchId:s.branchId};
  log('读档后改道',{eventSeq:s.eventSeq,ancestor:s.ancestry.at(-1)?.throughEventSeq});
  assert.equal(s.activePackages.length,1);
  assert.equal(s.shortTrip,undefined);
  await shot('改道-返回窗边');
}
async function change(){
  const s=await saved();
  const previous=s.upcomingPlan;
  assert.equal(previous.words,coastGoals.reef);
  await dismiss();await page.keyboard.press('Escape');await press('upcoming-open');
  await page.locator('details.next-stop-editor summary').click();
  const words=trialTrips.quarry;
  await page.locator('#upcoming-intent').fill(words);
  await shot('改道-新目的地');await press('upcoming-save');
  const next=await until(s=>s.upcomingPlan?.words===words,'另选矿道');
  assert.notEqual(next.shortTrip.state,'active');
  assert.ok(next.upcomingPlan.revision>previous.revision);
  log('明确改道',{words,from:previous.selectedAtEventId,to:next.upcomingPlan.selectedAtEventId});
  await shot('改道-确认');await dismiss();
}
async function invite(n,why){
  const follow=prefix('offer-follow:');
  const seen=await until(s=>s.invitations?.some(i=>i.triggerEventId===why),'路条实际呈现');
  const trigger=seen.invitations.find(i=>i.triggerEventId===why);
  assert.equal(trigger.state,'seen');
  assert.notEqual(trigger.issuerId,trigger.anchorId);
  assert.equal(await follow.count(),n===2?0:1);
  if(singles){
    await shot('0'+n+'-当面邀约');
    await press((n===1?'offer-later:':'offer-now:')+why);
    const expected=n===1?'later':'accepted';
    const s=await until(s=>s.invitations.some(i=>i.triggerEventId===why&&i.state===expected),'只约眼前的一站');
    assert.equal(s.shortTrip,undefined);
    assert.equal(s.player.region,seen.player.region);
    if(n===1)assert.equal(s.upcomingPlan,undefined);
    else {
      assert.equal(s.upcomingPlan.source,'accepted-early-lead');
      assert.equal(s.upcomingPlan.words,n===2?coastGoals.ice:coastGoals.sail);
    }
    log(n===1?'暂缓，继续看火':'只约下一站',{n,why,order:s.upcomingPlan?.selectedAtEventId});
    return;
  }
  await shot((detour?'改道-':'')+'0'+n+'-当面邀约');
  await press(follow);
  const accepted=await until(s=>s.upcomingPlan?.status==='queued'&&s.shortTrip?.state==='active','同行');
  assert.equal(accepted.player.region,seen.player.region);
  assert.equal(accepted.shortTrip.visits.length,0);
  log('当面答复',{n,actor:trigger.issuerId,anchor:trigger.anchorId,from:why,order:accepted.shortTrip.acceptedAt});
  await shot((detour?'改道-':'')+'0'+n+'-答复后');
}
const cards=args.includes('--cards');
const studios=['baker','ring','plate','mime','lights'];
async function imprint(n,updated,r){
  const title='0'+n+'-小笺-';
  const moves=[
    [0,2,0,1,2,0,0,2,0,2,1,2],
    [0,3,2,1,1,0,3,3,3,0,1,1,2,3,0],
    [1,0,3,0,1,0,1,0,1],
    [2,0,2,1],
    [0,2,3,5,4,2,3,1,2,1,3,0]
  ][n-1];
  await press('card:open');await shot(title+'开场');
  assert.ok(await act('card:keep').isDisabled());
  await press(n===1?'card:pick-2':'card:pick-0');await press(n===1?'card:reset':'card:undo');
  for(let i=0;i<moves.length;i++){
    const key=moves[i];
    if(n===3){
      await page.keyboard.press(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'][key]);
      await wait(45);
    }
    else await press('card:pick-'+key);
    if(i===Math.floor(moves.length/2))await shot(title+'一半');
  }
  if(n===5)await press('card:listen');
  await shot(title+'完成');
  await press('card:keep');
  const after=await until(s=>!!s.readingRecords?.['postcard:'+r.id],'小笺入册');
  const data=after.readingRecords['postcard:'+r.id];
  assert.deepEqual(after.decisions,updated.decisions);
  assert.deepEqual(after.upcomingPlan,updated.upcomingPlan);
  assert.deepEqual(after.shortTrip,updated.shortTrip);
  assert.deepEqual(after.player.bag,updated.player.bag);
  assert.equal(after.eventSeq,updated.eventSeq+1);
  if(n===5)assert.ok(data.postcard.voices.every(note=>note!==null));
  log('夹进手记',{n,name:data.title,stamp:data.postcard});
  await shot(title+'留念');
}
async function album(s){
  const list=Object.values(s.readingRecords).filter(r=>r.postcard);
  assert.equal(list.length,5);
  await page.keyboard.press('j');await press('book-group:cards');await shot('05-小笺-手记');
  for(const r of list){
    await press('book-entry:'+r.id);await press('reading-record:'+r.id);
    if(r.postcard.stop==='stage'){
      await revealReply(page,act('card:again'));
      await press('reading-prev');await press('reading-next');
      assert.equal(await act('card:again').count(),1);
      assert.equal(await page.locator('.keepsake canvas').count(),1);
      await press('card:again');
      assert.equal(await act('card:again').getAttribute('aria-label'),'停下纸灯');
      await shot('05-小笺-重奏');
      await act('card:again').filter({hasText:'听听纸灯'}).waitFor();
    }
    await press('reading-back');
  }
  log('重开后翻看小笺',{count:list.length});
  await dismiss();
}
async function play(n,turn=false){
  const prefs=turn?{baker:1,heat:1,wrap:1}:{guess:1,order:1,choice:0,permission:0,choose:0,start:1,audience:1,shore:1,who:0};
  if(singles)Object.assign(prefs,{mix:1,baker:1,heat:1,wrap:1,choice:1,choose:1,return:1,audience:1,water:1});
  if(!turn&&args.includes('--private'))Object.assign(prefs,{mix:1,heat:1,guess:0,order:0,choice:1,choose:0,return:1,audience:0,shore:0,who:0,lights:0});
  if(!turn&&(real||args.includes('--story')))Object.assign(prefs,{ship:1,guess:2,plate:1,mime:2,lights:2});
  const name=(turn?'改道-':'')+'0'+n+'-';
  for(let step=0;step<22;step++){
    const state=await saved(),w=await reader.world(state);
    const r=w.catalog.get(state.player.region);
    const decision=state.decisions?.[r.id]??[];
    const before=decision.length;
    const node=episodeState(r.episode,decision).node;
    if(!node){
      const chapter=state.chapters.find(c=>c.intentEventId===r.journey?.intentEventId)??state.chapters[n-1];
      assert.equal(chapter.result?.state,'completed');
      log('本章完成',{n,name:r.name,event:chapter.result.eventId,order:chapter.orderedBy??chapter.intentEventId});
      await shot(name+'收尾');return;
    }
    if(node.on==='reach'){
      await walkerUI.walk(p=>p.x===5&&p.y===10);
      await until(s=>s.decisions?.[r.id]?.length>before,'新桥');
      log('走上新桥');await shot(name+'过桥');continue;
    }
    assert.equal(node.on,'choice');
    const id=node.id,index=prefs[id]??0;
    const targetId=r.id.slice(0,r.id.lastIndexOf('/')+1)+node.at;
    if(id==='filling'&&redirect&&!turn)await saveAtWindow();
    const title=name+(step+1).toString().padStart(2,'0')+'-'+id;
    await object(targetId);
    const input=prefix('event:'+r.id+':'+id+':'+index+':');
    const link=await revealReply(page,input);
    const label=await link.innerText();
    await shot(title);
    log('现场选择',{n,id,button:label,place:targetId});
    const g=handwork(r.episode,node,index);
    await link.click();
    if(g)await work(g,r.seed,title);
    else if(node.trial)await performTrial(node.trial,r.seed,title);
    const updated=await until(s=>s.decisions?.[r.id]?.length===before+1,'确认 '+id,7800);
    assert.equal(updated.decisions[r.id][before],index);
    if(cards&&!turn&&studios[n-1]===id)await imprint(n,updated,r);
    if(id==='filling'||id==='scarf'||(singles&&id==='tablet')){
      const proof=Object.values(updated.experienceLedger).find(e=>e.regionId===r.id&&e.nodeId===id&&e.state==='engaged');
      await invite(n,proof.eventId);
    }
    else if(!node.choices[index].next||['mix','heat','choice','permission','resolve','teach-back'].includes(id))
      await shot(title+'-回音');
    await dismiss();
    if(id==='filling'&&turn)await change();
  }
  throw Error('未收尾');
}
async function singleTickets() {
  for(let n=1;n<=4;n++){
    await toNext(n);
    const state=await saved();
    const site=(await reader.world(state)).catalog.get(state.player.region);
    assert.equal(state.shortTrip,undefined);
    assert.ok(!['queued','binding'].includes(state.upcomingPlan?.status));
    if(n===4)assert.ok(!site.episode.moments.some(m=>m.id.startsWith('teach')));
    await play(n);
    if(n===1){
      const current=await saved();
      const note=current.invitations.find(i=>i.state==='later');
      assert.ok(note);
      assert.equal(current.upcomingPlan,undefined);
      assert.equal(current.chapters.length,1);
      assert.equal((await director()).total,1);
      await page.reload();await enterGame(page);
      await page.keyboard.press('Escape');await press('upcoming-open');
      const pending=act('offer-now:'+note.triggerEventId);
      await pending.waitFor({state:'visible'});
      assert.equal(await prefix('offer-now:').count(),1);
      await shot('01-结章后路条');
      await press(pending);
      const fresh=await until(s=>currentChapter(s)?.goal===coastGoals.reef,'结章后再答复');
      assert.equal(fresh.shortTrip,undefined);
      assert.equal(fresh.upcomingPlan,undefined);
      assert.equal(fresh.chapters.length,2);
      const chapter=currentChapter(fresh);
      assert.equal(chapter.rootEventId,fresh.invitations.find(i=>i.triggerEventId===note.triggerEventId).answerEventId);
      log('读档后重新约一站',{order:chapter.rootEventId,anchor:chapter.anchorId});
      await dismiss();
    }
  }
  await page.reload();await enterGame(page);
  await until(s=>s.chapters.length===4&&currentChapter(s)?.result?.state==='completed','听完一场');
  await wait(1500);
  const final=await saved();
  assert.equal(final.shortTrip,undefined);
  assert.equal(final.activePackages.length,4);
  assert.equal((await director()).total,4);
  assert.ok(!existsSync(path.join(runtime,'blueprints',final.worldId,final.branchId,'single.json')));
  await shot('04-只听一场');log('只听一场，到此停笔',{delivered:4});
}
async function voyage(){
  if(!(await saved()).whitebriar.victory)await opening();
  if(singles)return singleTickets();
  let s=await saved();
  if(resume&&args.includes('--read-draft')){
    const progress=await check(async()=>(await director()).upcomingPlan?.generation,'取回私稿');
    const job=JSON.parse(await readFile(path.join(runtime,'journeys',progress.id,'state.json'),'utf8'));
    const draft=job.production.checkpoint.artifact;
    if(args.includes('--final-review'))assert.equal(progress.finalReview,true,'只允许校读现有修改');
    assert.ok(progress.canResume&&draft?.complete&&draft.sha256,'本次只允许沿用已有的私稿');
    await dismiss();await page.keyboard.press('Escape');await press('upcoming-open');
    await act('upcoming-retry').waitFor({state:'visible'});
    await shot('改道-继续原稿');
    log('点击继续已有稿件',{jobId:progress.id,hash:draft.sha256});
    await press('upcoming-retry');await dismiss();
  }
  if(resume&&redirect&&args.includes('--replay-window')){detour=true;await restore();return alternate();}
  if(resume&&redirect&&(s.upcomingPlan?.words===trialTrips.quarry||currentChapter(s)?.goal===trialTrips.quarry))
    return alternate();
  let n=s.activePackages.findIndex(a=>a.regionId===s.player.region)+1;
  while(n<5){
    s=await saved();
    if(!n||currentChapter(s).result || (s.upcomingPlan?.status==='promoted' && s.activePackages.length>n)){
      n++;await toNext(n);
    }
    await play(n);
    if(n===5)break;
  }
  const end=await saved();
  assert.equal(end.shortTrip.state,'arrived');
  assert.equal(end.shortTrip.visits.length,2);
  assert.equal(end.activePackages.length,5);
  const w=await reader.world(end);
  const finale=w.catalog.get(end.player.region);
  const friend=args.includes('--private')?'晒网人槐婶':'后排的小满';
  assert.ok(finale.places.some(p=>p.name===friend));
  await object(finale.places.find(p=>p.name===friend).id);
  await shot('05-认出'+friend);await dismiss();
  log('同档五站完成',{count:end.activePackages.length,visited:end.shortTrip.visits.length});
  await page.reload();await enterGame(page);
  await until(s=>s.eventSeq>=end.eventSeq&&s.player.region===end.player.region,'同档刷新');
  await shot('05-重启');await wait(1600);
  if(real||args.includes('--story')){
    const light=finale.places.find(p=>p.name==='谢幕的纸灯');
    const memory=finale.episode.moments.find(n=>n.id==='lights').choices[2].witness.text;
    await object(light.id);
    await shot('05-回访纸灯');
    const visible=(await page.locator('dialog[open]').innerText()).includes(memory);
    log('回访作者写下的纸灯题记',{visible,memory});
    assert.ok(visible,'回访没有显示原稿留下的题记');
    await dismiss();
  }
  if(cards)await album(await saved());
  if(redirect){
    detour=true;await restore();
    if(cards)assert.ok(!Object.values((await saved()).readingRecords).some(r=>r.postcard));
    await alternate();
  }
}
async function alternate(){
    detour=true;
    const s=await saved();
    if(s.activePackages[0].regionId===s.player.region){
      if(!s.chapters[0].result)await play(1,true);
      await toNext(2);
    }
    const next=(await saved()).activePackages[1];
    const now=await saved();
    assert.equal(currentChapter(now).goal,trialTrips.quarry);
    assert.equal(now.activePackages.length,2);
    const region=(await reader.world(now)).catalog.get(next.regionId);
    assert.ok(region.episode.moments.some(n=>n.trial==='quarry'));
    await play(2,true);
    await wait(1300);
}
try{
  await start();await voyage();assert.deepEqual(errors,[]);assert.deepEqual(issues,[]);
  log('本轮完成',{errors});
}catch(error){
  if(page&&!page.isClosed()){
    await shot('失败现场').catch(()=>{});
    const state=await saved().catch(()=>undefined);
    const ui=await page.locator('dialog[open]').allInnerTexts().catch(()=>[]);
    log('未通过',{problem:String(error).slice(0,300),region:state?.player.region});
    console.warn(ui.join(' ').slice(0,1000));
    const st=await director().catch(()=>null);
    console.warn('进度',st?.latest?.stage,st?.upcomingPlan?.status,st?.latest?.error);
  }
  console.error(error);process.exitCode=1;
}finally{
  await context?.close();
  if(server?.exitCode===null)server.kill();
  if(done)await done;
  await profile?.close();
}
