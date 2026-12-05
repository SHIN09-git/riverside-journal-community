import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {installSoundProbe,soundProbe} from './sound-probe.mjs';

const output=process.argv[2] ?? 'output/v0.3.1/combat';
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  const resolved=await server.transformRequest('/src/client/asset-loading.ts');
  const phaserUrl=resolved.code.match(/from "([^"]+\/phaser\.js[^"]*)"/)?.[1];
  assert.ok(phaserUrl);
  browser=await chromium.launch({headless:true}).catch(()=>chromium.launch({headless:true,channel:'msedge'}));
  await mkdir(output,{recursive:true});
  const results=[];
  for(const reduced of [false,true]) {
    const page=await browser.newPage({viewport:{width:1152,height:720},reducedMotion:reduced?'reduce':'no-preference'});
    const problems=[];
    page.on('pageerror',error=>{problems.push(String(error));console.error(error);});
    page.on('console',entry=>{if(entry.text().startsWith('fixture')) console.log(entry.text());if(entry.type()==='warning' && /asset_gap/.test(entry.text())) problems.push(entry.text());});
    await page.addInitScript(installSoundProbe);
    if(!reduced) await page.route('**/src/client/assets/sfx/cancel.wav',async route=>{
      const response=await route.fetch(),bytes=await response.body();
      bytes[bytes.length-1]^=1;
      await route.fulfill({response,body:bytes});
    });
    await page.route(origin+'/combat-fixture',route=>route.fulfill({
      contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style><button>开始</button><div id="stage"><div><div id="phaser"></div><span id="field-label" hidden></span></div></div>'
    }));
    await page.goto(origin+'/combat-fixture');
    await page.evaluate(async ({phaserUrl,reduced})=>{
      const {default:Phaser}=await import(phaserUrl);
      const {AssetLoadingScene}=await import('/src/client/asset-loading.ts');
      const {WorldScene}=await import('/src/client/scene.ts');
      const {GameAudio}=await import('/src/client/audio.ts');
      const {WorldStore,newAdventure}=await import('/src/world/store.ts');
      const {freshWarden,white}=await import('/src/contracts/whitebriar.ts');
      const {setCombatEffects}=await import('/src/client/combat-effects.ts');
      const state=newAdventure('riverside-m3-dev');
      state.whitebriar.alarm=true;
      state.whitebriar.sword=true;
      state.whitebriar.medicine='kept';
      state.whitebriar.boss=freshWarden(1);
      state.whitebriar.soldiers.forEach(soldier=>soldier.hp=0);
      state.facts.visited.push(white.pass);
      Object.assign(state.player,{region:white.pass,x:18,y:11,facing:'right'});
      let reject=false;
      const world=new WorldStore(state,undefined,async ()=>{
        await new Promise(resolve=>setTimeout(resolve,8));
        if(reject) throw Error('fixture commit rejected');
      });
      setCombatEffects(!reduced);
      let paused=false;
      const audio=new GameAudio(world);
      const assets=new AssetLoadingScene();
      const game=new Phaser.Game({type:Phaser.CANVAS,parent:'phaser',width:1152,height:684,banner:false,
        pixelArt:true,roundPixels:true,antialias:false,audio:{noAudio:true},input:{keyboard:false},scene:[assets]});
      await assets.prepareCore();
      let ready;
      const entered=new Promise(resolve=>{ready=resolve;});
      const scene=new WorldScene(world,{paused:()=>paused,played:(_delta,active)=>audio.frame(active),failed:()=>{},interact:()=>{},toast:()=>{},entered:ready});
      game.scene.add('world',scene,true);
      await entered;
      scene.enemyAt=Infinity;
      const trace=[];
      let recorder,chunks=[],captureStart=0;
      const cues=world.subscribe((next,_change,_events,cues)=>{
        if(cues?.length) trace.push({ms:Math.round(performance.now()-captureStart),playerHp:next.player.hp,bossHp:next.whitebriar.boss.hp,cues});
      });
      const Native=window.AudioContext;
      let output;
      window.AudioContext=class extends Native {
        constructor() {
          super();
          output=this.createMediaStreamDestination();
          const connect=AudioNode.prototype.connect;
          AudioNode.prototype.connect=function(to,...ports) {
            if(to===this.context.destination && this.context===output.context) connect.call(this,output);
            return connect.call(this,to,...ports);
          };
        }
      };
      document.querySelector('button').onclick=()=>{
        audio.unlock();
        if(reduced) audio.set({...audio.settings,muted:true});
        const stream=game.canvas.captureStream(60);
        if(!reduced) for(const track of output.stream.getAudioTracks()) stream.addTrack(track);
        recorder=new MediaRecorder(stream,{mimeType:reduced?'video/webm;codecs=vp9':'video/webm;codecs=vp9,opus'});
        recorder.ondataavailable=event=>chunks.push(event.data);
        recorder.start();
        captureStart=performance.now();
      };
      function turn() {return world.perform(draft=>draft.enemyTurn());}
      function move(direction) {return world.perform(draft=>draft.step(direction));}
      async function draw() {await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}
      window.fixture={trace,turn,move,draw,scene,world,game,white,audio,
        assetsReady:()=>['dagger-slash','hit-spark','metal-clang','ground-slam','shockwave-ring','attack-glint','quest-complete','arcane-cast']
          .every(id=>game.textures.getTextureKeys().some(key=>key.startsWith('shared/fx-'+id+'/'))),
        async pauseQueuedTurn() {
          let release;
          const blocked=world.exclusive(()=>new Promise(resolve=>{release=resolve;}));
          scene.enemyAt=scene.combatTime;
          while(!scene.enemyPending) await draw();
          paused=true;
          await draw();
          const frozen=scene.combatTime;
          release();
          await blocked;
          await world.exclusive(()=>{});
          await draw();
          const unchanged=scene.combatTime===frozen && !scene.enemyPending;
          paused=false;scene.enemyAt=Infinity;
          return unchanged;
        },
        reject(){reject=true;},accept(){reject=false;},
        setPaused(value){paused=value;scene.enemyAt=Infinity;},
        snapshot:()=>({hp:world.state.player.hp,bossHp:world.state.whitebriar.boss.hp,pose:world.state.whitebriar.boss.pose,
          revision:world.state.stateRevision,marks:scene.combatMarks.length}),
        finish:async ()=>{
          if(!recorder) return null;
          await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop();});
          const blob=new Blob(chunks,{type:recorder.mimeType});
          return new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onerror=()=>reject(reader.error);
            reader.onload=()=>resolve(reader.result.slice(reader.result.lastIndexOf(',')+1));
            reader.readAsDataURL(blob);
          });
        },resetPresentation:async()=>{
          cues();
          game.scene.stop('world');
          game.scene.remove('world');
          const saved=new WorldStore(structuredClone(world.state));
          const freshAudio=new GameAudio(saved);
          freshAudio.unlock();
          const newScene=new WorldScene(saved,{paused:()=>true,failed:()=>{},interact:()=>{},toast:()=>{},played:()=>{},entered:()=>{}});
          game.scene.add('world',newScene,true);
          await new Promise(resolve=>setTimeout(resolve,250));
          return newScene.combatMarks.length;
        }
      };
    },{phaserUrl,reduced});
    await page.getByRole('button',{name:'开始'}).click();
    await page.waitForTimeout(500);
    const run=(source,...args)=>page.evaluate(async ({source,args})=>new Function('fixture','args','return ('+source+')(fixture,...args)')(window.fixture,args),{source:source.toString(),args});
    const cut=async name=>{
      await run(f=>f.draw());
      if(!reduced) await page.locator('canvas').screenshot({path:output+'/'+name+'.png'});
      await page.waitForTimeout(reduced?20:500);
    };
    const attack=async id=>{if(reduced) await page.waitForTimeout(360);await run((f,id)=>f.scene.attack(id),id);};
    const turn=()=>run(f=>f.turn());
    const move=direction=>run((f,direction)=>f.move(direction),direction);
    assert.equal(await run(f=>f.assetsReady()),true);
    const beforeRejected=await run(f=>f.snapshot());
    await run(f=>f.reject());
    await assert.rejects(run(f=>f.world.perform(draft=>draft.attack(f.white.warden))),/fixture commit rejected/);
    await run(f=>f.accept());
    assert.equal((await run(f=>f.trace)).length,0);
    assert.deepEqual(await run(f=>f.snapshot()),beforeRejected);
    await move('down');
    await attack();await cut('01-swing');
    await page.waitForTimeout(350);
    await move('up');
    await attack('seed/white/warden');await cut('02-block');
    await turn();await cut('03-six-tile-warning');
    const warning=await run(f=>f.snapshot());
    assert.equal(await run(f=>f.pauseQueuedTurn()),true);
    assert.equal((await run(f=>f.snapshot())).revision,warning.revision);
    await page.waitForTimeout(400);
    await move('down');await turn();await turn();await cut('04-slam-evaded');
    assert.equal((await run(f=>f.snapshot())).hp,6);
    await turn();await move('up');await attack('seed/white/warden');await cut('05-counter');
    await turn();await turn();await turn();await turn();
    assert.equal((await run(f=>f.snapshot())).pose,'shock');await cut('06-shock-warning');
    await turn();await page.waitForTimeout(700);await turn();
    await cut('07-shock-hit');
    assert.equal((await run(f=>f.snapshot())).hp,4);
    await turn();await attack('seed/white/warden');await cut('08-phase');
    await turn();await turn();await turn();await turn();
    assert.equal((await run(f=>f.snapshot())).pose,'windup');
    await move('down');await turn();await turn();await turn();await move('up');
    await attack('seed/white/warden');
    await turn();await turn();await turn();await turn();
    assert.equal((await run(f=>f.snapshot())).pose,'shock');
    await move('down');await turn();await move('down');await turn();await cut('09-shock-evaded');
    await turn();await move('up');await move('up');await attack('seed/white/warden');
    assert.equal((await run(f=>f.snapshot())).bossHp,0);await cut('10-victory');
    const trace=await run(f=>f.trace);
    const keys=trace.flatMap(row=>row.cues.map(cue=>cue.id));
    assert.equal(new Set(keys).size,keys.length);
    const attacks=trace.flatMap(row=>row.cues.filter(cue=>cue.kind==='attack'));
    for(const telegraph of attacks.filter(cue=>cue.phase==='telegraph')) {
      const resolution=attacks.find(cue=>cue.phase==='resolve' && cue.actionId===telegraph.actionId);
      assert.deepEqual(resolution.dangerTiles,telegraph.dangerTiles);
      assert.equal(telegraph.dangerTiles.length,telegraph.attackKind==='landing_shock'?5:6);
    }
    assert.equal(attacks.filter(cue=>cue.attackKind==='player_slash' && cue.outcomes.some(o=>o.result==='hit')).length,4);
    const video=await run(f=>f.finish());
    assert.ok(video,'录屏未返回数据');
    const recording=Buffer.from(video,'base64');
    assert.equal(recording.subarray(0,4).toString('hex'),'1a45dfa3','录屏缺少 WebM 文件头');
    await writeFile(output+(reduced?'/reduced-muted.webm':'/combat.webm'),recording);
    if(!reduced) {
      const prior=(await soundProbe(page)).voices.length;
      await run(f=>f.audio.play('cancel'));
      await page.waitForTimeout(120);
      assert.deepEqual((await soundProbe(page)).voices.slice(prior).map(voice=>voice.ms),[190],
        '相同长度的 WAV 字节遭改动时只播放合成回退');
    }
    const effectsCount=(await soundProbe(page)).voices.length;
    await run(f=>{f.audio.setGroup('effects',0);f.audio.play('confirm');});
    await page.waitForTimeout(120);
    assert.equal((await soundProbe(page)).voices.length,effectsCount);
    const sound=await soundProbe(page);
    if(reduced) assert.equal(sound.voices.length,0);
    else for(const ms of [389,348,360,508,929,1034])
      assert.ok(sound.voices.some(voice=>voice.connected && Math.abs(voice.ms-ms)<=1),'decoded sample '+ms+' ms');
    await writeFile(output+(reduced?'/reduced-muted.json':'/combat.json'),JSON.stringify({trace,sound,problems},null,2));
    assert.equal(await run(f=>f.resetPresentation()),0);
    assert.equal((await soundProbe(page)).voices.length,effectsCount);
    assert.deepEqual(problems,[]);
    results.push(trace.map(({playerHp,bossHp,cues})=>({playerHp,bossHp,cues:cues.map(({id,actionId,stateRevision,...cue})=>cue)})));
    await page.close();
  }
  assert.deepEqual(results[0],results[1]);
  console.log('战斗浏览器检查通过，完整动画与关闭动画、减弱动态、静音场次的事件和 HP 完全一致。');
} finally {
  await browser?.close();
  await server.close();
}

