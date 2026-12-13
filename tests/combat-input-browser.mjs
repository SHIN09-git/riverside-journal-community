import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {newAdventure} from '../src/world/store.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {clickTile} from './game-input.mjs';
import {installSoundProbe,soundProbe} from './sound-probe.mjs';

const output=process.argv[2] ?? 'output/playwright/combat-input';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:5187,hmr:false,
  watch:{ignored:['**/output/**','**/docs/**','**/runtime/**','**/build/**','**/archive/**']}}});
const install=`
  const [{WorldScene},{freshWarden,white},{GameAudio}]=await Promise.all([
    import('/src/client/scene.ts'),import('/src/contracts/whitebriar.ts'),import('/src/client/audio.ts')]);
  const probe=window.combatProbe={trace:[],sounds:[]};
  const proto=WorldScene.prototype;
  const create=proto.create,down=proto.down,attack=proto.attack,sync=proto.sync,play=GameAudio.prototype.play;
  proto.create=function(){const result=create.call(this);probe.scene=this;this.enemyAt=Infinity;return result;};
  proto.down=function(...args){
    const result=down.apply(this,args);
    if(!window.combatBuffer && this.buffered?.kind==='step') this.buffered=undefined;
    return result;
  };
  proto.attack=function(id,tap){return attack.call(this,id,tap && window.combatBuffer);};
  window.addEventListener('keydown',e=>{
    if(e.repeat || !['KeyK','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape','KeyE','Enter','KeyF'].includes(e.code)) return;
    probe.trace.push({kind:'input',id:probe.trace.length,code:e.code,ms:performance.now()});
  },{capture:true});
  window.addEventListener('keyup',e=>{
    if(e.code==='ArrowUp' || e.code==='KeyK') probe.trace.push({kind:'release',code:e.code,ms:performance.now()});
  },{capture:true});
  GameAudio.prototype.play=function(cue,combat){
    const before=window.riversideSoundProbe.voices.length,ms=performance.now();
    const result=play.call(this,cue,combat);
    if(combat) probe.sounds.push({cue,ms,started:window.riversideSoundProbe.voices.length-before});
    return result;
  };
  proto.sync=function(moving,cues=[]){
    const ms=performance.now(),s=this.world.state,p=s.player;
    const result=sync.call(this,moving,cues);
    if(moving || cues.length) {
      const row={kind:'commit',ms,moving,at:{region:p.region,x:p.x,y:p.y},hp:p.hp,bossHp:s.whitebriar.boss.hp,
        pose:s.whitebriar.boss.pose,cues,sounds:probe.sounds.splice(0),marks:this.combatMarks.length};
      probe.trace.push(row);
      this.game.events.once('postrender',()=>{row.firstFrame=performance.now();});
    }
    return result;
  };
  probe.prepare=({x=18,y=11,hp=6,pose='idle',second=false}={})=>{
    const scene=probe.scene,state=scene.world.state;
    scene.clearInput();scene.tweens.killTweensOf(scene.hero);
    Object.assign(state.player,{region:white.pass,x,y,hp,facing:'right'});
    state.whitebriar.boss=Object.assign(freshWarden(2),{pose},second?{phase:'second',hp:6}:{});
    state.abilities={version:1,learned:'ability/brace'};
    scene.enemyAt=Infinity;scene.walkingUntil=0;scene.swingAt=-1000;
    scene.sync(false);
    probe.trace.length=0;probe.sounds.length=0;
  };
  probe.turn=()=>probe.scene.world.perform(draft=>draft.enemyTurn());
  probe.step=direction=>probe.scene.world.perform(draft=>draft.step(direction));
  probe.block=()=>{void probe.scene.world.exclusive(()=>new Promise(resolve=>{probe.release=resolve;}));};
  await import('/src/client/main.ts');`;

async function play(browser,origin,enabled,muted=false,timed=false) {
  const context=await browser.newContext({viewport:{width:960,height:640},reducedMotion:muted?'reduce':'no-preference'});
  const page=await context.newPage(),errors=[];
  // The 100 ms input window is narrower than a CDP round trip under load.
  // Pause only the timing cases. The independent audiovisual probes use wall time.
  const controlled=timed && !process.argv.includes('--realtime');
  const start=Date.now();
  if(controlled) await page.clock.install({time:new Date(start)});
  page.on('pageerror',error=>errors.push(String(error)));
  await page.addInitScript(installSoundProbe,true);
  await page.addInitScript(enabled=>{window.combatBuffer=enabled;},enabled);
  await page.route('**/api/**',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
  await page.route(origin+'/',async route=>{
    const response=await route.fetch(),html=await response.text();
    await route.fulfill({response,body:html.replace(/<script type="module" src="\/src\/client\/main\.ts"><\/script>/,
      '<script type="module">'+install+'</script>')});
  });
  await page.route(origin+'/combat-checkpoint',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'}));
  await page.goto(origin+'/combat-checkpoint');
  const state=newAdventure('riverside-m3-dev');
  state.whitebriar.alarm=true;state.whitebriar.sword=true;
  state.whitebriar.soldiers.forEach(soldier=>soldier.hp=0);
  Object.assign(state.player,{region:white.pass,x:18,y:11,facing:'right'});
  state.facts.visited.push(white.pass);
  await page.evaluate(({state,muted})=>new Promise((resolve,reject)=>{
    localStorage.setItem('riverside.control-keys.v1',JSON.stringify({up:'KeyW',down:'KeyS',left:'KeyA',right:'KeyD',
      interact:'KeyE',attack:'KeyK',ability:'KeyF',map:'KeyM',journal:'KeyJ',bag:'KeyI',pause:'Escape',target:'KeyQ'}));
    if(muted) {
      localStorage.setItem('riverside.sound.v1',JSON.stringify({muted:true}));
      localStorage.setItem('riverside.combat-fx','off');
    }
    const open=indexedDB.open('riverside-journal',2);
    open.onupgradeneeded=()=>{
      open.result.createObjectStore('worlds');
      open.result.createObjectStore('author_outbox',{keyPath:['worldId','branchId','eventId']})
        .createIndex('by_sequence',['worldId','branchId','eventSeq']);
    };
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('worlds','readwrite');
      tx.objectStore('worlds').put(state,'current');tx.onabort=()=>reject(tx.error);tx.oncomplete=()=>{db.close();resolve();};
    };
  }),{state,muted});
  await page.goto(origin,{waitUntil:'commit'});
  await page.locator('canvas[aria-label]').waitFor({timeout:15000}).catch(error=>{
    throw Error(errors.join('\n') || error.message);
  });
  const skip=page.locator('#skip-opening');
  if(await skip.isVisible()) await skip.click({timeout:5000}).catch(async error=>{
    if(await skip.isVisible()) throw error;
  });
  await page.locator('#opening').waitFor({state:'hidden'});
  await page.bringToFront();
  await page.locator('#warden-player-vitals').click();
  await page.waitForTimeout(350);
  if(controlled) await page.clock.pauseAt(new Date(start+90000));
  const prepare=data=>page.evaluate(data=>window.combatProbe.prepare(data),data);
  const trace=()=>page.evaluate(()=>window.combatProbe.trace);
  const advance=ms=>controlled?page.clock.runFor(ms):page.waitForTimeout(ms);
  const lock=async(kind,offset=0)=>{
    const {due,ms}=await page.evaluate(async({kind,offset,controlled})=>{
      const scene=window.combatProbe.scene;
      const due=kind==='step'?scene.walkingUntil:scene.swingAt+340;
      const ms=Math.max(0,Math.ceil(due+offset-performance.now()));
      if(!controlled) await new Promise(resolve=>setTimeout(resolve,ms));
      return {due,ms};
    },{kind,offset,controlled});
    if(controlled) {
      // Web Audio keeps a real clock. Give the preceding attack its audible
      // duration, or the mixer will correctly suppress the next sample.
      if(kind==='attack' && offset<0) await page.waitForTimeout(ms);
      await advance(ms);
    }
    return due;
  };
  const buffered=()=>page.evaluate(()=>window.combatProbe.scene.buffered?.kind ?? null);
  return {page,context,prepare,trace,lock,buffered,advance,async close(){await context.close();assert.deepEqual(errors,[]);}};
}

const moves=trace=>trace.filter(row=>row.moving);
const strikes=trace=>trace.filter(row=>row.cues?.some(cue=>cue.attackKind==='player_slash'));
const position=page=>page.evaluate(()=>{
  const p=window.combatProbe.scene.world.state.player;
  return [p.region,p.x,p.y,p.hp];
});
const turn=page=>page.evaluate(()=>window.combatProbe.turn());
const provisional=page=>page.evaluate(()=>{window.combatProbe.scene.world.state.whitebriar.boss.pose='impact';});
const move=page=>page.keyboard.press('ArrowRight');
const swing=page=>page.keyboard.press('k');
const struck=page=>page.waitForFunction(()=>window.combatProbe.trace.some(row=>
  row.cues?.some(cue=>cue.attackKind==='player_slash')));

async function compare(browser,origin,enabled) {
  const run=await play(browser,origin,enabled,false,true);
  const {page,context,prepare,trace,lock}=run;
  try {
    const cdp=await context.newCDPSession(page);
    const tap=async(code,key,keyCode)=>{
      const params={code,key,windowsVirtualKeyCode:keyCode,nativeVirtualKeyCode:keyCode};
      await Promise.all([cdp.send('Input.dispatchKeyEvent',{...params,type:'rawKeyDown'}),
        cdp.send('Input.dispatchKeyEvent',{...params,type:'keyUp'})]);
    };
    await page.evaluate(()=>window.riversideSoundProbe.record());
    await prepare({x:14,y:12});
    await move(page);
    const moveDue=await lock('step',-65);
    await tap('ArrowUp','ArrowUp',38);
    await lock('step',180);
    const movement=await trace();
    const moveTap=movement.find(r=>r.kind==='input' && r.code==='ArrowUp'),release=movement.find(r=>r.kind==='release');
    assert.ok(release.ms<moveDue && moveTap.ms>moveDue-100,JSON.stringify({moveDue,movement}));
    assert.deepEqual(moves(movement).map(r=>[r.at.x,r.at.y]),enabled?[[15,12],[15,11]]:[[15,12]],JSON.stringify({moveDue,movement}));
    await prepare();
    assert.equal(await page.locator('#context [data-combat] kbd').innerText(),'K');
    await page.keyboard.press('Space');
    assert.equal(strikes(await trace()).length,0);
    await swing(page);await struck(page);
    await provisional(page);await turn(page);
    const swingDue=await lock('attack',-65);
    await tap('KeyK','k',75);
    await lock('attack',420);
    const attacking=await trace(),k=attacking.filter(r=>r.kind==='input' && r.code==='KeyK').at(-1);
    assert.ok(k.ms<swingDue && k.ms>swingDue-100,JSON.stringify(attacking));
    assert.deepEqual(strikes(attacking).map(r=>r.bossHp),enabled?[12,10]:[12],JSON.stringify(attacking));
    if(enabled) assert.ok(strikes(attacking).at(-1).sounds.some(sound=>sound.cue==='slash' && sound.started===1),JSON.stringify(attacking));
    const capture=Buffer.from(await page.evaluate(()=>window.riversideSoundProbe.save()),'base64');
    await writeFile(path.join(output,enabled?'短按-开启.webm':'短按-关闭.webm'),capture);
    return {enabled,moveDue,swingDue,movement,attacking};
  } finally {await run.close();}
}

async function boundaries(browser,origin) {
  const run=await play(browser,origin,true,false,true);
  const {page,prepare,trace,lock,buffered,context,advance}=run;
  try {
    const evidence={};
    await prepare({x:14,y:12});
    await page.evaluate(()=>window.combatProbe.block());
    await move(page);await lock('step',-55);
    await page.keyboard.press('ArrowUp');
    assert.equal(await buffered(),'step');
    await advance(170);
    assert.equal(await buffered(),null);
    await page.evaluate(()=>window.combatProbe.release());
    await advance(120);
    const expired=evidence.expired=await trace();
    assert.equal(moves(expired).length,1);
    await page.keyboard.press('ArrowUp');
    await advance(150);
    assert.equal(moves(await trace()).length,2);

    await prepare({x:14,y:12});
    await move(page);await lock('step',-65);
    await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowDown');
    await lock('step',180);
    const overwritten=evidence.overwritten=await trace();
    assert.deepEqual(moves(overwritten).map(r=>[r.at.x,r.at.y]),[[15,12],[15,13]]);

    await prepare({x:14,y:12});
    await move(page);await lock('step',-65);await page.keyboard.press('ArrowUp');
    assert.equal(await buffered(),'step');
    await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor();
    assert.equal(await buffered(),null);
    await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'hidden'});
    await advance(180);
    assert.equal(moves(evidence.pause=await trace()).length,1);

    const background=await context.newPage();await page.bringToFront();
    const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
    await prepare({x:14,y:12});
    await move(page);await lock('step',-65);await page.keyboard.press('ArrowUp');
    assert.equal(await buffered(),'step');
    await background.bringToFront();await page.waitForFunction(()=>!document.hasFocus());
    assert.equal(await buffered(),null);
    await background.close();await cdp.detach();await page.bringToFront();await advance(180);
    assert.equal(moves(evidence.blur=await trace()).length,1);

    await prepare({x:10,y:10});
    await page.keyboard.press('ArrowLeft');await lock('step',-65);await page.keyboard.press('ArrowDown');
    assert.equal(await buffered(),'step');
    await page.keyboard.press('e');await page.locator('dialog[open]').waitFor();
    assert.equal(await buffered(),null);
    await page.keyboard.press('Enter');await page.keyboard.press('Escape');
    await advance(180);
    await page.locator('dialog[open]').waitFor({state:'hidden'});
    assert.equal(moves(evidence.dialogue=await trace()).length,1);
    assert.equal(strikes(evidence.dialogue).length,0);

    await prepare({x:14,y:12});await move(page);await lock('step',-65);await page.keyboard.press('ArrowUp');
    assert.equal(await buffered(),'step');
    await page.evaluate(()=>{
      const input=document.createElement('input');input.id='combat-probe-text';
      document.getElementById('field').append(input);input.focus();
    });
    await page.keyboard.type('k');
    assert.equal(await page.locator('#combat-probe-text').inputValue(),'k');
    assert.equal(await buffered(),null);
    await page.evaluate(()=>{document.getElementById('combat-probe-text').remove();document.getElementById('field').focus();});
    await advance(180);
    assert.equal(moves(evidence.typing=await trace()).length,1);
    assert.equal(strikes(evidence.typing).length,0);

    await prepare({x:2,y:12});
    await page.keyboard.press('ArrowLeft');await lock('step',-65);await page.keyboard.press('ArrowUp');
    assert.equal(await buffered(),'step');
    await page.evaluate(()=>window.combatProbe.step('left'));
    await page.waitForFunction(()=>window.combatProbe.scene.world.state.player.region==='whitebriar');
    assert.equal(await buffered(),null);
    await advance(170);
    assert.equal(moves(evidence.crossing=await trace()).length,1);
    assert.deepEqual(await position(page),[white.village,27,12,6]);

    await prepare({hp:2});await turn(page);await turn(page);
    await page.keyboard.press('ArrowLeft');await lock('step',-65);await page.keyboard.press('ArrowUp');
    assert.equal(await buffered(),'step');
    await turn(page);
    assert.equal(await buffered(),null);
    await advance(170);
    assert.deepEqual(await position(page),[white.pass,13,12,6]);
    evidence.defeat=await trace();

    await prepare();await swing(page);await struck(page);await lock('attack',-60);await swing(page);
    assert.equal(await buffered(),null,'护甲完整时的短按没有进入缓存');
    await provisional(page);await turn(page);await lock('attack',190);
    const closed=evidence.closedWindow=await trace();
    assert.deepEqual(strikes(closed).map(r=>r.bossHp),[12]);
    await swing(page);await advance(80);
    assert.deepEqual(strikes(await trace()).map(r=>r.bossHp),[12,10]);

    await prepare();await swing(page);await struck(page);await provisional(page);await turn(page);await lock('attack',-65);
    await clickTile(page,19,11);
    assert.equal(await buffered(),'attack');
    await page.evaluate(()=>window.combatProbe.step('left'));
    await lock('attack',190);
    const moved=evidence.movedTarget=await trace();
    assert.equal(strikes(moved).length,1);

    await prepare();await swing(page);await struck(page);await provisional(page);await turn(page);await lock('attack',-65);
    await clickTile(page,19,11);
    await lock('attack',420);
    assert.deepEqual(strikes(evidence.mouse=await trace()).map(row=>row.bossHp),[12,10]);

    await prepare();await swing(page);await struck(page);await provisional(page);await turn(page);
    const readyAt=await lock('attack',-185);
    await swing(page);await swing(page);
    const followInputs=(await trace()).filter(row=>row.code==='KeyK' && row.kind==='input');
    assert.ok(followInputs[1].ms<readyAt-100,'在挥击恢复前 100 毫秒以上二次按下');
    await lock('attack',455);
    const follow=evidence.quickFollow=await trace();
    assert.deepEqual(strikes(follow).map(row=>row.bossHp),[12,10],'再快的连按也只预留下一次出手');
    assert.ok(strikes(follow).at(-1).ms>=readyAt,'连按不能跳过动作恢复');

    await prepare();await swing(page);await struck(page);await provisional(page);await turn(page);await lock('attack',-185);
    await swing(page);await page.keyboard.press('f');await lock('attack',180);
    assert.equal(strikes(evidence.abilityCancels=await trace()).length,1,'改用能力时取消待发的攻击');

    await prepare();await page.keyboard.down('k');await page.keyboard.down('k');
    await advance(440);await page.keyboard.up('k');
    assert.equal(strikes(evidence.repeat=await trace()).length,1);
    return evidence;
  } finally {await run.close();}
}

// A geometric viewport check misses sprites painted in front of the player.
// Compare opaque player pixels with the final battle frame at the same scale.
async function sight(browser,origin,muted) {
  const run=await play(browser,origin,true,muted),{page,prepare}=run;
  const rows=[];
  try{
    if(!muted)await page.setViewportSize({width:1280,height:900});
    for(const [x,y,warning] of [[18,10],[19,10],[20,10],[19,9],[19,8],[19,7],[16,10],[19,12],[19,10,'line'],[19,10,'shock']]) {
      await prepare({x,y,second:warning==='shock'});
      if(warning)await turn(page);
      await page.waitForTimeout(250);
      const row=await page.evaluate(()=>{
        const scene=window.combatProbe.scene,h=scene.hero,screen=scene.game.canvas,out=screen.getContext('2d');
        const src=h.texture.getSourceImage(),w=src.width,b=src.height,z=scene.tileSize/16;
        const d=new Uint32Array(src.getContext('2d').getImageData(0,0,w,b).data.buffer);
        const left=Math.round((h.x-h.displayOriginX-scene.viewLeft)*z);
        const top=Math.round((h.y-h.displayOriginY-scene.viewTop)*z);
        const actual=new Uint32Array(out.getImageData(left,top,w*z,b*z).data.buffer);
        let painted=0,visible=0;
        for(let i=0;i<d.length;i++) {
          if((d[i]>>>24)!==255)continue;
          const col=i%w*z+(z>>1),line=Math.floor(i/w)*z+(z>>1);
          painted++;
          if(actual[line*w*z+col]===d[i])visible++;
        }
        return {painted,visible,ratio:visible/painted,depth:h.depth,zoom:z,pose:scene.world.state.whitebriar.boss.pose};
      });
      rows.push({x,y,warning,...row});
      if(!muted || x===19&&y===10) await page.screenshot({path:path.join(output,'身位-'+row.zoom+'x-'+x+'-'+y+(warning?'-'+warning:'')+'.png')});
    }
    await writeFile(path.join(output,'战斗可见性-'+(muted?'减弱动态':'正常')+'.json'),JSON.stringify(rows,null,2));
    assert.ok(rows.every(r=>r.painted>80 && r.ratio>(r.warning ? .85 : .92)),JSON.stringify(rows));
    assert.equal(rows.at(-1).pose,'shock');assert.notEqual(rows.at(-2).pose,'idle');
  }finally{await run.close();}
}

async function effects(browser,origin,muted,previousAudio=false) {
  const run=await play(browser,origin,true,muted);
  const {page,prepare,trace}=run,checks={};
  try {
    await page.evaluate(()=>window.riversideSoundProbe.record());
    async function collect(name,check) {
      await page.waitForTimeout(60);
      const action=(await trace()).find(row=>row.cues?.some(check));
      assert.ok(action && action.firstFrame>=action.ms && action.marks>0,name);
      checks[name]=action;
      if(!muted && !previousAudio) await page.screenshot({path:path.join(output,name+'.png')});
      await page.waitForTimeout(390);
    }
    await prepare({x:17,y:11});await swing(page);
    await collect('挥空',cue=>cue.attackKind==='player_slash' && !cue.outcomes.length);
    await prepare();await swing(page);
    await collect('护甲弹刀',cue=>cue.outcomes?.some(o=>o.targetId===white.warden && o.result==='blocked'));
    await prepare({pose:'impact'});await turn(page);await swing(page);
    await collect('锤后反击',cue=>cue.outcomes?.some(o=>o.targetId===white.warden && o.result==='hit' && o.damage===2));
    await prepare();await turn(page);await page.keyboard.press('f');
    await page.waitForFunction(()=>!!window.combatProbe.scene.world.state.abilities?.brace);
    await page.waitForTimeout(40);await turn(page);await turn(page);
    await collect('正面格挡',cue=>cue.outcomes?.some(o=>o.targetId==='player' && o.result==='blocked' && o.damage===1));
    const guardSequence=await trace();
    await prepare({second:true});await turn(page);await page.keyboard.press('f');
    await page.waitForFunction(()=>!!window.combatProbe.scene.world.state.abilities?.brace);
    await page.waitForTimeout(180);await turn(page);await turn(page);
    await collect('震击穿透格挡',cue=>cue.attackKind==='landing_shock' && cue.outcomes.some(o=>o.damage===2));
    assert.match(await page.locator('#warden-warning').innerText(),/还有一锤/);
    await turn(page);await page.waitForTimeout(64);
    assert.match(await page.locator('#warden-warning').innerText(),/第二锤/);
    const chain=await trace(),shock=checks['震击穿透格挡'].cues[0];
    const echo=chain.find(row=>row.pose==='echo');
    assert.notEqual(echo.cues[0].actionId,shock.actionId);
    assert.ok(echo.sounds.every(sound=>sound.cue!=='seal-break'));
    assert.deepEqual(Object.values(checks).map(r=>[r.hp,r.bossHp]),[[6,12],[6,12],[6,10],[5,12],[4,6]]);
    const voices=(await soundProbe(page)).voices;
    if(muted) assert.equal(voices.length,0);
    else {
      for(const [key,expected] of Object.entries({'挥空':['slash'],'护甲弹刀':['slash','armor'],
        '锤后反击':['slash','contact'],'正面格挡':['armor'],'震击穿透格挡':['echo','hit']})) {
        const row=checks[key];
        assert.deepEqual(row.sounds.map(sound=>sound.cue),expected,key);
        const started=previousAudio && key==='正面格挡'?0:1;
        assert.ok(row.sounds.every(sound=>sound.started===started && Math.abs(sound.ms-row.ms)<20),key+' '+JSON.stringify(row.sounds));
      }
      assert.ok(voices.some(voice=>voice.connected && voice.rms>0));
    }
    const video=Buffer.from(await page.evaluate(()=>window.riversideSoundProbe.save()),'base64');
    assert.equal(video.subarray(0,4).toString('hex'),'1a45dfa3');
    await writeFile(path.join(output,previousAudio?'反馈-格挡音效修复前.webm':muted?'反馈-减弱动态静音.webm':'反馈-有声.webm'),video);
    return {muted,checks,guardSequence,chain,voices};
  } finally {await run.close();}
}

let browser;
try {
  await server.listen();
  await mkdir(output,{recursive:true});
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({channel:'chromium'}).catch(()=>chromium.launch({channel:'msedge'}));
  if(!process.argv.includes('--effects-only') && !process.argv.includes('--only-sight')) {
    const comparison=[await compare(browser,origin,false),await compare(browser,origin,true)];
    const edges=await boundaries(browser,origin);
    const clock=process.argv.includes('--realtime')?'real':'playwright';
    await writeFile(path.join(output,'短按和动作边界.json'),JSON.stringify({browser:browser.version(),clock,comparison,edges},null,2));
  }
  if(!process.argv.includes('--inputs-only') && !process.argv.includes('--audio-baseline')){
    await sight(browser,origin,false);await sight(browser,origin,true);
  }
  if(process.argv.includes('--audio-baseline')) {
    const before=await effects(browser,origin,false,true);
    await writeFile(path.join(output,'格挡音效修复前.json'),JSON.stringify({browser:browser.version(),before},null,2));
  } else if(!process.argv.includes('--inputs-only') && !process.argv.includes('--only-sight')) {
    const samples=[await effects(browser,origin,false),await effects(browser,origin,true)];
    await writeFile(path.join(output,'视觉音效同源.json'),JSON.stringify({browser:browser.version(),samples},null,2));
  }
  console.log('浏览器战斗短按、动作提交、首帧和音效检查完成。');
} finally {await browser?.close();await server.close();}
