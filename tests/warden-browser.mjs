import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {clickTile,enterGame,revealReply,screenTile} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {respondToWarden} from './warden-input.mjs';
import {walker} from './verify-water-day.mjs';
import {distance,same} from '../content/seed/regions.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2] ?? 'output/playwright/warden');
const {buildId}=JSON.parse(await readFile(path.join(root,'build/build.json'),'utf8'));
const warden={x:19,y:11};
const wide={width:1280,height:900},compact={width:960,height:640};
const act=(page,id)=>page.locator('[data-act="'+id+'"]');
const warning=page=>page.locator('#warden-warning');
const battle=s=>s.whitebriar.boss;
const aimedAtPlayer=s=>battle(s).targets.some(tile=>same(tile,s.player));

async function until(check,label,timeout=13000) {
  const end=Date.now()+timeout;
  while(Date.now()<end) {
    const result=await check();
    if(result) return result;
    await delay(45);
  }
  throw Error(label+'：超时');
}
async function saved(page) {
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('riverside-journal');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('worlds'),req=tx.objectStore('worlds').get('current');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
      tx.oncomplete=()=>db.close();
    };
  }));
}
const when=(page,check,label,timeout)=>until(async()=>{
  const s=await saved(page);
  return check(s) && s;
},label,timeout);
const shot=(page,name)=>page.screenshot({path:path.join(output,name+'.png')});

async function startHost(runtime,ms) {
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=socket.address().port,closed=once(socket,'close');
  socket.close();await closed;
  const origin='http://127.0.0.1:'+port;
  const child=spawn(process.execPath,['src/server/start.mjs'],{cwd:root,windowsHide:true,stdio:'inherit',env:{
    ...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_RUNTIME_DIR:runtime,
    RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:String(ms)
  }});
  const health=await until(async()=>{
    if(child.exitCode!==null) throw Error('本机游戏后台提前退出');
    const response=await fetch(origin+'/api/health').catch(()=>undefined);
    return response?.ok && await response.json();
  },'等待本机游戏后台');
  assert.equal(health.agent,'mock');assert.equal(health.buildId,buildId);
  if(process.env.RIVERSIDE_TEST_RUNTIME_REVISION)
    assert.equal(health.authorRuntimeRevision,process.env.RIVERSIDE_TEST_RUNTIME_REVISION);
  return {origin,health,async stop(){
    if(child.exitCode!==null || child.signalCode!==null) return;
    const exit=once(child,'exit');child.kill();await exit;
  }};
}

async function openBattle(browser,origin,{
  viewport=wide,large=false,muted=false,brace=false,phase='opening',firstStop=false,spentMedicine=false,at={x:18,y:11},video,
  inscription=false,pin,warningReady=false
}={}) {
  const context=await browser.newContext({viewport,reducedMotion:muted?'reduce':'no-preference',
    ...(video && {recordVideo:{dir:output,size:viewport}})});
  const openedAt=Date.now();
  const page=await context.newPage(),errors=[],outside=[];
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(['http:','https:'].includes(url.protocol) && url.origin!==origin) {
      outside.push(url.origin);return route.abort();
    }
    return route.continue();
  });
  const events=[];
  const game=new WorldStore(newAdventure(buildId),undefined,async(_before,_after,batch)=>events.push(...batch));
  const w=game.state.whitebriar;
  w.alarm=true;w.sword=true;
  for(const soldier of w.soldiers) soldier.hp=0;
  if(firstStop) {
    Object.assign(game.state.player,{x:14,y:11});
    assert.ok((await game.perform(d=>d.chooseFirstStop(firstStops[3]))).ok);
    assert.ok((await game.perform(d=>d.finishOpeningConversation(white.ivy))).ok);
  }
  if(spentMedicine) {
    Object.assign(game.state.player,{x:21,y:12,hp:4});
    assert.ok((await game.perform(d=>d.whiteAction('keep',white.rowan))).ok);
    assert.ok((await game.perform(d=>d.whiteAction('use'))).ok);
    game.state.player.hp=2;
  }
  if(inscription) {
    Object.assign(game.state.player,{x:9,y:10,region:white.pass});
    assert.ok((await game.perform(d=>d.whiteAction('read',white.inscription))).ok);
  }
  Object.assign(game.state.player,at,{region:white.pass});
  game.state.facts.visited.push(white.pass);
  if(pin) assert.ok((await game.perform(d=>d.trackGoal(pin))).ok);
  if(brace) game.state.abilities={version:1,learned:'ability/brace'};
  if(phase==='second') Object.assign(battle(game.state),{phase,hp:6});
  if(warningReady) {
    await game.perform(d=>d.enemyTurn());
    assert.equal(battle(game.state).pose,'shock');
  }
  const fixture=origin+'/__warden-checkpoint';
  await page.route(fixture,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><title>断旗关验收起点</title>'}));
  await page.goto(fixture);
  await page.evaluate(({state,events,large,muted})=>new Promise((resolve,reject)=>{
    if(large) localStorage.setItem('riverside.ui-scale.v1','200');
    if(muted) {
      localStorage.setItem('riverside.sound.v1',JSON.stringify({muted:true}));
      localStorage.setItem('riverside.combat-fx','off');
    }
    const req=indexedDB.open('riverside-journal',2);
    req.onupgradeneeded=()=>{
      const db=req.result;
      db.createObjectStore('worlds');
      db.createObjectStore('author_outbox',{keyPath:['worldId','branchId','eventId']})
        .createIndex('by_sequence',['worldId','branchId','eventSeq']);
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction(['worlds','author_outbox'],'readwrite');
      tx.objectStore('worlds').put(state,'current');
      for(const event of events) tx.objectStore('author_outbox').put(event);
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>reject(tx.error);
    };
  }),{state:game.state,events,large,muted});
  await page.unroute(fixture);
  await page.goto(origin);
  await enterGame(page);
  await page.bringToFront();
  const replay=page.video();
  return {page,context,reader:readPlayWorld(origin),initial:game.state,openedAt,async close(){
    await context.close();
    if(replay && video) {
      await replay.saveAs(path.join(output,video+'.webm'));
      await replay.delete();
    }
    assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  }};
}

async function floorGeometry(page,state,reader) {
  const map=await reader.world(state),b=battle(state);
  const safe=map.catalog.route(white.pass,state.player,tile=>!b.targets.some(q=>same(tile,q)),[warden]);
  assert.ok(safe && safe.length<=2);
  const geometry=await page.evaluate(({danger,safe,player,warden})=>{
    const field=document.getElementById('field'),style=getComputedStyle(field);
    const canvas=field.querySelector('canvas').getBoundingClientRect(),clip=field.getBoundingClientRect();
    const size=parseFloat(style.getPropertyValue('--tile-size')),zoom=size/16;
    const left=canvas.x+parseFloat(style.getPropertyValue('--map-left'));
    const top=canvas.y+parseFloat(style.getPropertyValue('--map-top'));
    const blocks=Array.from(document.querySelectorAll('#warden-status,.player-hud,#objective,.chart,.journal summary,#context button,#float-note.visible,#exits button,#save-status,#field-label,#quest-labels > span'))
      .map(node=>({name:node.id || node.className || node.tagName,rect:node.getBoundingClientRect().toJSON()}))
      .filter(({rect})=>rect.width && rect.height);
    const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height});
    const shape=(tile,kind,rect)=>{
      const covers=blocks.filter(({rect:r})=>r.left<rect.right && r.top<rect.bottom && r.right>rect.left && r.bottom>rect.top).map(b=>b.name);
      const inField=rect.left>=Math.max(canvas.left,clip.left) && rect.right<=Math.min(canvas.right,clip.right) &&
        rect.top>=Math.max(canvas.top,clip.top) && rect.bottom<=Math.min(canvas.bottom,clip.bottom);
      return {kind,tile,rect,inField,covers,visible:inField && covers.length===0};
    };
    const tile=(p,kind)=>shape(p,kind,box(left+p.x*size,top+p.y*size,size,size));
    const hero=shape(player,'hero',box(left+(player.x+.5)*size-16*zoom,top+(player.y+1)*size-25*zoom,32*zoom,32*zoom));
    const boss=shape(warden,'warden',box(left+(warden.x+.5)*size-31*zoom,top+(warden.y+1)*size-63*zoom,62*zoom,63*zoom));
    return {canvas:canvas.toJSON(),field:clip.toJSON(),zoom,scroll:{x:(canvas.x-left)/zoom,y:(canvas.y-top)/zoom},blocks,
      screen:[...danger.map(p=>tile(p,'danger')),...safe.map(p=>tile(p,'safe')),tile(player,'feet'),hero,boss]};
  },{danger:b.targets,safe,player:{x:state.player.x,y:state.player.y},warden});
  return {danger:b.targets,safe,...geometry};
}

async function checkFloor(page,state,reader) {
  const geometry=await floorGeometry(page,state,reader);
  assert.ok(geometry.screen.every(tile=>tile.visible),'预警格、旅人和可走安全路线需要完整露在画面上：'+JSON.stringify(geometry));
  return geometry;
}

async function cameraEdge(browser,host,{viewport,large,edge,at,other,key,reverse,baseline=false}) {
  const video=`${baseline?'修复前':'修复后'}-${viewport.width}-${large?'200':'默认'}-${edge}`;
  const run=await openBattle(browser,host.origin,{viewport,large,muted:true,phase:'second',at,video,warningReady:true});
  const {page,reader,initial}=run;
  try {
    await page.evaluate(()=>{
      const field=document.getElementById('field'),canvas=field.querySelector('canvas'),trace=[];
      let frame;
      const sample=now=>{
        const style=getComputedStyle(field),zoom=parseFloat(style.getPropertyValue('--tile-size'))/16;
        trace.push({now,playerLabel:canvas.getAttribute('aria-label'),zoom,
          scrollX:-parseFloat(style.getPropertyValue('--map-left'))/zoom,
          scrollY:-parseFloat(style.getPropertyValue('--map-top'))/zoom,width:canvas.width,height:canvas.height});
        frame=requestAnimationFrame(sample);
      };
      frame=requestAnimationFrame(sample);
      window.cameraProbe={finish(){cancelAnimationFrame(frame);return trace;}};
    });
    const samples=[];
    const take=async (point,input)=>{
      const state=await when(page,s=>same(point,s.player),`移动到 ${point.x},${point.y} (${JSON.stringify(input)})`,1800);
      assert.equal(battle(state).actionId,battle(initial).actionId,'往返时保留同一轮预警');
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const floor=baseline?await floorGeometry(page,state,reader):await checkFloor(page,state,reader);
      samples.push({point,input,pose:battle(state).pose,...floor});
    };
    await take(at,'载入');
    for(const [point,press] of [[other,key],[at,reverse],[other,key],[at,reverse]]) {
      await page.keyboard.down(press);
      try {
        await page.waitForFunction(({x,y})=>document.querySelector('#phaser canvas')?.getAttribute('aria-label')?.endsWith(` ${x}，${y}`),point,{timeout:950});
      } finally {await page.keyboard.up(press);}
      await take(point,press);
    }
    const click=await screenTile(page,other.x,other.y);
    assert.ok(click.visible);
    await page.mouse.click(click.x,click.y);
    await take(other,{click});
    const frames=await page.evaluate(()=>window.cameraProbe.finish());
    await shot(page,video+'-终点');
    const zooms=samples.map(row=>row.zoom);
    if(baseline) assert.deepEqual(zooms,[2,1,2,1,2,1]);
    else {
      assert.equal(new Set(zooms).size,1,'相邻位置不可切换倍率');
      assert.equal(new Set(frames.map(row=>row.zoom)).size,1,'连续帧不可切换倍率');
      assert.ok(zooms[0]>=2,'小窗和大字号同时使用也要保留至少两倍的战场像素');
    }
    return {viewport,large,edge,video:video+'.webm',warningId:battle(initial).actionId,samples,frames};
  } finally {await run.close();}
}

async function northShock(browser,host,{baseline=false}={}) {
  const tag=baseline?'北侧震击-修复前':'北侧震击-修复后';
  const run=await openBattle(browser,host.origin,{viewport:compact,large:true,muted:true,phase:'second',at:{x:17,y:5},video:tag});
  try {
    const {page,reader}=run;
    await clickTile(page,19,5);
    const shock=await when(page,s=>s.player.x===19 && s.player.y===5 && battle(s).pose==='shock','走到北侧，等待圆点震击');
    await shot(page,tag);
    const geometry=await floorGeometry(page,shock,reader);
    if(baseline) {
      assert.ok(geometry.screen.filter(row=>row.kind==='danger').some(row=>row.covers.includes('warden-status')));
      assert.match(await page.locator('#quest').innerText(),/石碑/);
    } else assert.ok(geometry.screen.every(row=>row.visible),JSON.stringify(geometry));
    return {player:shock.player,pose:battle(shock).pose,goal:await page.locator(baseline?'#quest':'#warden-status').innerText(),geometry};
  } finally {await run.close();}
}

async function combatGoals(browser,host,{inscription=false,pin}={}) {
  const label=pin?'钉住支线':inscription?'已读碑':'未读碑';
  const run=await openBattle(browser,host.origin,{viewport:compact,large:true,muted:true,at:{x:13,y:12},inscription,pin});
  try {
    const {page}=run;
    const objective=page.locator('#quest h2'),tag=page.locator('#warden-objective');
    await objective.waitFor();
    const before=await objective.innerText();
    const step=await screenTile(page,14,12);
    assert.ok(step.visible,'可用鼠标点到交战区域');
    await page.mouse.click(step.x,step.y);
    await when(page,s=>s.player.x===14 && s.player.y===12 && battle(s).pose==='windup','开始断旗关交战');
    assert.equal(await tag.innerText(),'打开断旗关');
    assert.match(await warning(page).innerText(),/横移离开锤印/);
    assert.equal(await page.locator('#objective').isVisible(),false);
    assert.equal(await page.locator('#mini-target').isVisible(),false);
    assert.equal(await page.locator('#quest-labels > span:visible').count(),0);
    assert.equal(await page.locator('#exits').isVisible(),false);
    if(pin) {
      await shot(page,'交战-暂收任务标记');
      await page.locator('[data-combat-panel="journal"]').click();
      await page.locator('dialog[open]').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('dialog[open]').waitFor({state:'hidden'});
    }
    const walk=await screenTile(page,12,12);
    assert.ok(walk.visible,'战斗相机要能点到可通行的绞盘地格：'+JSON.stringify(walk));
    await page.mouse.click(walk.x,walk.y);
    const peaceful=await when(page,s=>s.player.x===12 && s.player.y===12 && battle(s).pose==='idle','远离守门人并脱离战斗');
    assert.equal(await page.locator('dialog[open]').count(),0,'撤退落在绞盘地格不应弹出对话');
    await objective.waitFor();
    const after=await objective.innerText();
    assert.equal(after,before);
    assert.equal(peaceful.whitebriar.inscription,run.initial.whitebriar.inscription);
    assert.equal(peaceful.pinnedGoal,pin);
    if(pin) {
      assert.equal(after,'路引上的第一站');
      assert.ok(await page.locator('#mini-target').isVisible());
      await shot(page,'脱战-恢复原固定目标');
    }
    return {label,before,during:await tag.textContent(),after,pin:peaceful.pinnedGoal,read:!!peaceful.whitebriar.inscription};
  } finally {await run.close();}
}

async function fieldLayouts(browser,host) {
  const results=[];
  for(const [label,at,viewport,large,muted] of [
    ['南侧边缘',{x:19,y:17},compact,true,true],
    ['西侧唤醒边界',{x:13,y:11},compact,false,false],
    ['东侧关门',{x:22,y:11},wide,true,true],
    ['守门人脚边',{x:18,y:11},wide,false,false],
    ['北西角',{x:16,y:8},compact,true,true],
  ]) {
    const run=await openBattle(browser,host.origin,{viewport,large,muted,phase:'second',at});
    try {
      const {page,reader}=run;
      const shock=await when(page,s=>battle(s).pose==='shock','等待 '+label+' 的震击预警');
      const floor=await checkFloor(page,shock,reader);
      assert.match(await warning(page).innerText(),/圆点/);
      await shot(page,label+'-完整预警和安全路');
      const step=floor.safe[0];
      assert.ok((await screenTile(page,step.x,step.y)).visible);
      await clickTile(page,step.x,step.y);
      await when(page,s=>same(s.player,step),'鼠标点格与投影一致');
      results.push({label,viewport,large,muted,at,...floor});
    } finally {await run.close();}
  }
  return results;
}

async function playThrough(browser,host,{slow=false}={}) {
  const name=slow?'慢稿-小窗大字静音':'快稿-大窗默认';
  const run=await openBattle(browser,host.origin,{viewport:slow?compact:wide,large:slow,muted:slow,
    firstStop:true,at:{x:13,y:12},video:name});
  const {page,reader,initial,openedAt}=run,request=initial.whitebriar.destination,proof=[];
  const params=new URLSearchParams({worldId:initial.worldId,branchId:initial.branchId});
  const job=async()=>(await (await fetch(host.origin+'/api/journey/director?'+params)).json()).latest;
  let lastJob;
  const staged=await until(async()=>{
    lastJob=await job();
    return (slow?lastJob?.stage==='running':lastJob?.stage==='published' && lastJob.entryState==='blocked_by_gameplay') && lastJob;
  },'首站'+(slow?'正在制作':'备好等待开关'),30000).catch(error=>{throw Error(error.message+'。最近记录 '+JSON.stringify(lastJob));});
  const before=await saved(page);
  assert.equal(battle(before).hp,12);assert.equal((await reader.world(before)).catalog.walkable(white.pass,{x:23,y:12}),false);
  assert.equal(await page.locator('dialog[open]').count(),0);
  await clickTile(page,18,11);
  let previous='';
  const started=Date.now();
  const win=await until(async()=>{
    const s=await saved(page),b=battle(s),key=[b.hp,b.pose,b.actionId].join('/');
    if(key!==previous) {
      previous=key;
      const marked=Date.now();
      proof.push({ms:marked-started,videoMs:marked-openedAt,player:s.player,boss:b});
      if(['windup','shock','echo'].includes(b.pose) && !proof.some(row=>row.captured===b.pose)) {
        proof.at(-1).captured=b.pose;
        proof.at(-1).visible=await checkFloor(page,s,reader);
        await shot(page,name+'-'+b.pose);
      }
    }
    if(s.whitebriar.victory) return s;
    assert.equal(s.player.hp,6,'只用短剑和步行完成，无受击');
    assert.equal(await page.locator('dialog[open]').count(),0,'地图制作不挪动玩家或打开对话');
    await respondToWarden(page,s,reader);
  },'普通移动配合短剑打完守门人',115000);
  assert.equal(win.player.region,white.pass);assert.equal(win.player.hp,6);
  assert.equal(win.whitebriar.bellEvent,undefined);assert.equal(win.abilities,undefined);
  assert.deepEqual(win.whitebriar.destination,request);
  assert.deepEqual([...new Set(proof.map(row=>row.boss.hp))],[12,10,8,6,4,2,0]);
  assert.equal((await reader.world(win)).catalog.walkable(white.pass,{x:23,y:12}),true);
  await shot(page,name+'-关门开');
  const after=await job();
  assert.equal(after.id,staged.id);assert.equal(after.requestId,staged.requestId);
  const {object,dismiss}=walker(page,()=>saved(page),(check,label)=>when(page,check,label),reader.world);
  if(slow) {
    assert.equal(after.stage,'running');
    await page.keyboard.press('Escape');await act(page,'menu-generation').click();
    await page.locator('#generation-status').filter({hasText:'正在写作'}).waitFor();
    await shot(page,name+'-开门后仍在写作');
  } else {
    assert.equal(after.budget.productionBudgetUsedMs,staged.budget.productionBudgetUsedMs);
    const arrived=await when(page,s=>s.activePackages.find(p=>p.anchorId===white.gate),'首站接入');
    const first=arrived.activePackages.find(p=>p.anchorId===white.gate);
    const gateMap=(await reader.world(arrived)).catalog.get(white.pass);
    if(gateMap.exits.some(exit=>exit.to===first.regionId)) await page.locator('[data-exit="'+first.regionId+'"]').click();
    else {
      await object(white.gate);
      const passage=act(page,'passage:'+first.regionId),waybill=act(page,'news-ask:'+request.eventId);
      if(!await passage.count() && await waybill.count()) await (await revealReply(page,waybill)).click();
      await (await revealReply(page,passage)).click();await dismiss();
    }
    await when(page,s=>s.player.region===first.regionId,'从打开的关门走进首站');
    await shot(page,name+'-进入首站');
  }
  await run.close();
  return {initial:{destination:request,boss:before.whitebriar.boss},proof,staged,after,victory:win.whitebriar.victory};
}

async function paceCheck(browser,host) {
  const samples=[];
  for(const [pace,expectedMs] of [['normal',1960],['gentle',2960],['swift',1400]]) {
    const run=await openBattle(browser,host.origin,{viewport:compact,muted:true});
    const {page}=run;
    try {
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'设置',exact:true}).click();
      const menu=page.getByLabel('敌人行动节奏');
      const paused=await saved(page);
      await menu.selectOption(pace);
      assert.equal(await menu.inputValue(),pace);
      if(pace==='gentle') {
        await delay(1650);
        assert.deepEqual(battle(await saved(page)),battle(paused));
        await shot(page,'断旗关-从容节奏');
      }
      await page.keyboard.press('Escape');await page.keyboard.press('Escape');
      await page.locator('dialog[open]').waitFor({state:'hidden'});
      const start=await when(page,s=>battle(s).pose==='windup' && battle(s).ticks===2,'读取预警');
      const now=Date.now();
      const next=await when(page,s=>battle(s).pose==='windup' && battle(s).ticks===1,'读取落锤前一拍');
      assert.equal(battle(start).actionId,battle(next).actionId);
      const firstBeatMs=Date.now()-now;
      const hit=await when(page,s=>s.player.hp<start.player.hp,'读取受击');
      const elapsedMs=Date.now()-now;
      assert.equal(hit.player.hp,start.player.hp-2);
      assert.ok(elapsedMs>=expectedMs-290 && elapsedMs<=expectedMs+720,pace+' 预警 '+elapsedMs+'ms');
      samples.push({pace,firstBeatMs,elapsedMs,expectedMs});
    } finally { await run.close(); }
  }
  assert.ok(samples[1].elapsedMs>samples[0].elapsedMs && samples[0].elapsedMs>samples[2].elapsedMs);
  return samples;
}

async function sceneTiming(browser,host) {
  const run=await openBattle(browser,host.origin,{viewport:compact,large:true,muted:true,brace:true});
  const {page}=run,proof=[];
  for(const offset of [30,425,790]) {
    const early=await when(page,s=>battle(s).pose==='windup' && battle(s).ticks===1,'观察最后一个重锤节拍');
    const beat=Date.now();
    await delay(offset);
    const pressAtMs=Date.now()-beat;
    await page.keyboard.press('f');
    const held=await when(page,s=>s.abilities?.brace==='right','按下格挡键');
    assert.equal(battle(held).actionId,battle(early).actionId);assert.equal(battle(held).ticks,1);
    const hit=await when(page,s=>s.player.hp<early.player.hp,'场景实际结算格挡');
    await page.locator('#float-note').filter({hasText:'仍失去 1 点体力'}).waitFor();
    assert.equal(hit.player.hp,early.player.hp-1);
    proof.push({offsetMs:offset,pressAtMs,resolvedAtMs:Date.now()-beat,actionId:battle(early).actionId,hpBefore:early.player.hp,hpAfter:hit.player.hp});
    if(offset===30) await shot(page,'真实节拍-正面格挡');
  }
  const counter=await when(page,s=>battle(s).pose==='stunned','等待反击窗口');
  await page.keyboard.press('j');await page.locator('dialog[open]').waitFor();
  await delay(1250);
  assert.deepEqual(battle(await saved(page)),battle(counter));
  await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'hidden'});
  const prior=await when(page,s=>battle(s).pose==='windup' && battle(s).ticks===2,'准备在预警中暂停');
  await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor();
  await delay(1250);
  assert.deepEqual(battle(await saved(page)),battle(prior));
  await page.reload();await enterGame(page);await page.bringToFront();
  const loaded=await saved(page);
  assert.deepEqual(battle(loaded),battle(prior));assert.equal(loaded.player.hp,prior.player.hp);
  await shot(page,'真实节拍-刷新保留预警');
  const input=await run.context.newCDPSession(page);
  await input.send('Emulation.setFocusEmulationEnabled',{enabled:false});
  const background=await run.context.newPage();await background.bringToFront();
  await page.waitForFunction(()=>document.hidden || !document.hasFocus(),undefined,{timeout:5000});
  const away=await saved(page);
  await delay(1250);
  assert.deepEqual(battle(await saved(page)),battle(away));
  await background.close();await page.bringToFront();
  await page.waitForFunction(()=>document.hasFocus());
  await input.detach();
  const hit=await when(page,s=>s.player.hp<away.player.hp,'回到游戏后重锤结算一次');
  assert.equal(hit.player.hp,away.player.hp-2);
  await run.close();
  return {beats:proof,counterPaused:battle(counter),paused:battle(prior),reloaded:battle(loaded),blurred:battle(away),resumedHp:hit.player.hp};
}

async function shockReadability(browser,host,viewport,large) {
  const vertical=viewport.width===compact.width && large;
  const run=await openBattle(browser,host.origin,{viewport,large,muted:true,brace:true,phase:'second',
    at:vertical?{x:19,y:10}:{x:18,y:11}});
  const {page,reader}=run,tag=viewport.width+'-'+(large?'200':'默认');
  const shock=await when(page,s=>battle(s).pose==='shock','第二阶段圆点预警');
  assert.match(await warning(page).innerText(),/圆点.*格挡挡不住/);
  const floor=await checkFloor(page,shock,reader);
  await shot(page,tag+'-圆点震击');
  await when(page,s=>battle(s).pose==='shock' && battle(s).ticks===1,'震击最后一拍');
  await page.keyboard.press('f');
  await when(page,s=>s.abilities?.brace==='right','震击前已按下格挡');
  const hit=await when(page,s=>battle(s).pose==='combo','震击结算，尚未有反击窗口');
  assert.equal(hit.player.hp,4);
  assert.match(await warning(page).innerText(),/还有一锤/);
  await page.locator('#float-note').filter({hasText:'失去 2 点体力'}).waitFor();
  await shot(page,tag+'-伤害和第二锤提示');
  const echo=await when(page,s=>battle(s).pose==='echo','重新画第二锤');
  assert.notEqual(battle(echo).actionId,battle(shock).actionId);
  assert.match(await warning(page).innerText(),/第二锤/);
  const echoFloor=await checkFloor(page,echo,reader);
  assert.equal(aimedAtPlayer(echo),true);
  await shot(page,tag+'-重锤新预警');
  await page.keyboard.press(vertical?'ArrowLeft':'ArrowDown');
  await when(page,s=>battle(s).pose==='stunned','两下结束后才出现反击窗口');
  assert.match(await warning(page).innerText(),/锤头卡住了.*反击/);
  assert.equal((await saved(page)).player.hp,4);
  await run.close();
  return {viewport,large,muted:true,reducedMotion:true,shock:{id:battle(shock).actionId,...floor},echo:{id:battle(echo).actionId,...echoFloor},hpAfterShock:hit.player.hp};
}

async function sceneRetry(browser,host) {
  const video='首次败退-回到关内再挑战';
  const run=await openBattle(browser,host.origin,{viewport:compact,large:true,muted:true,phase:'second',spentMedicine:true,video});
  const {page,initial,openedAt}=run;
  const lost=await when(page,s=>s.player.hp===6 && s.player.x===13 && battle(s).pose==='idle','战败回到安全处');
  const defeatVideoMs=Date.now()-openedAt;
  assert.equal(battle(lost).hp,12);assert.equal(battle(lost).phase,'opening');
  assert.equal(lost.whitebriar.used,false);assert.equal(lost.whitebriar.medicine,'kept');
  assert.equal(lost.whitebriar.guardEvent,initial.whitebriar.guardEvent);
  await page.locator('#float-note').filter({hasText:'走近守门人就能重试'}).waitFor();
  await shot(page,'首次战败-安全处和恢复的伤药');
  await page.keyboard.press('ArrowRight');
  const again=await when(page,s=>battle(s).pose==='windup','从安全处迈一步重新挑战');
  const retryVideoMs=Date.now()-openedAt;
  assert.equal(again.player.hp,6);
  assert.match(await warning(page).innerText(),/重锤/);
  await shot(page,'首次战败-重新挑战');
  await run.close();
  return {video:video+'.webm',defeatVideoMs,retryVideoMs,initial:{hp:initial.player.hp,used:initial.whitebriar.used},
    rescued:{player:lost.player,used:lost.whitebriar.used,boss:battle(lost)},restarted:battle(again)};
}

await mkdir(output,{recursive:true});
const temp=await mkdtemp(path.join(tmpdir(),'river-warden-'));
let browser,fast,slowHost;
try {
  fast=await startHost(path.join(temp,'fast'),800);
  browser=await chromium.launch({channel:'chromium'}).catch(()=>chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'}));
  if(process.argv.includes('--pace')) {
    const samples=await paceCheck(browser,fast);
    await writeFile(path.join(output,'预警时长.json'),JSON.stringify(samples,null,2));
    console.log(samples);
  } else if(process.argv.includes('--north-baseline')) {
    const north=await northShock(browser,fast,{baseline:true});
    await writeFile(path.join(output,'北侧震击-修复前.json'),JSON.stringify({health:fast.health,north},null,2));
  } else if(process.argv.includes('--camera-baseline') || process.argv.includes('--camera-edge')) {
    const baseline=process.argv.includes('--camera-baseline'),cases=[];
    const sites=[
      {edge:'南缘',at:{x:19,y:16},other:{x:19,y:17},key:'ArrowDown',reverse:'ArrowUp'},
      {edge:'北缘',at:{x:19,y:5},other:{x:19,y:4},key:'ArrowUp',reverse:'ArrowDown'},
      {edge:'关门',at:{x:22,y:12},other:{x:22,y:11},key:'ArrowUp',reverse:'ArrowDown'}
    ];
    if(baseline || process.argv.includes('--camera-reproduction'))
      cases.push(await cameraEdge(browser,fast,{...sites[0],viewport:compact,large:true,baseline}));
    else for(const viewport of [compact,wide]) for(const large of [false,true]) for(const site of sites)
      cases.push(await cameraEdge(browser,fast,{...site,viewport,large}));
    const target=baseline?'边缘镜头修复前.json':'边缘镜头复验.json';
    await writeFile(path.join(output,target),JSON.stringify({health:fast.health,browser:browser.version(),cases},null,2));
    console.log(cases.map(({edge,viewport,large,samples})=>[edge,viewport.width,large,samples.map(row=>row.zoom)]));
  } else if(process.argv.includes('--combat-acceptance')) {
    const north=await northShock(browser,fast),goals=[];
    for(const options of [{},{inscription:true},{pin:'seed/white/wish'}]) goals.push(await combatGoals(browser,fast,options));
    const layouts=await fieldLayouts(browser,fast),paired=[];
    for(const viewport of [compact,wide]) for(const large of [false,true]) paired.push(await shockReadability(browser,fast,viewport,large));
    const retry=await sceneRetry(browser,fast),scene=await sceneTiming(browser,fast);
    await writeFile(path.join(output,'战斗界面复验.json'),JSON.stringify({health:fast.health,browser:browser.version(),
      north,goals,layouts,paired,retry,scene},null,2));
    console.log('断旗关情境目标、完整战场矩形、两阶段可见性和暂停重试通过。');
  } else if(process.argv.includes('--field-preview')) {
    const scene=await sceneTiming(browser,fast),layout=await shockReadability(browser,fast,compact,true);
    await writeFile(path.join(output,'窄屏预演.json'),JSON.stringify({health:fast.health,layout,scene},null,2));
    console.log('960×640、200% 字号、静音和减弱动态中，朝北的第二锤全排标记和安全路线可见。');
  } else {
    const fastFight=await playThrough(browser,fast);
    console.log('首站提前备好，开关后从关门实际进入。');
    const scene=await sceneTiming(browser,fast),layouts=[];
    for(const viewport of [compact,wide]) for(const large of [false,true]) {
      layouts.push(await shockReadability(browser,fast,viewport,large));
      console.log('震击、第二锤和反击在 '+viewport.width+'、'+(large?'200%':'默认')+' 字号通过。');
    }
    const retry=await sceneRetry(browser,fast);
    console.log('实机受击败退，药回背包，靠近后重新挑战。');
    slowHost=await startHost(path.join(temp,'slow'),180000);
    assert.equal(slowHost.health.authorRuntimeRevision,fast.health.authorRuntimeRevision);
    const slowFight=await playThrough(browser,slowHost,{slow:true});
    console.log('地图还在写作时，断旗关仍可照常打开。');
    await writeFile(path.join(output,'复验.json'),JSON.stringify({
      fixture:'从断旗关接续，实际浏览器移动、攻击、格挡、暂停、失焦和刷新。败退录像从已消耗伤药、剩 2 点体力的第二阶段检查点开始。',
      browserVersion:browser.version(),mockWriteMs:[800,180000],realAuthorCalls:0,
      fastHealth:fast.health,slowHealth:slowHost.health,fastFight,slowFight,scene,layouts,retry
    },null,2));
  }
} finally {
  await browser?.close();
  await slowHost?.stop();
  await fast?.stop();
  await rm(temp,{recursive:true,force:true});
}
