import {inspectInterface} from './inspect-interface.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {walker} from './verify-water-day.mjs';
import {readSavedWorld,enterGame,revealReply} from './game-input.mjs';

const out=process.env.RIVERSIDE_TEST_ART||'output/reading',before=process.argv.includes('--before');
await mkdir(out,{recursive:true});
const runtime=await mkdtemp(path.join(tmpdir(),'river-read-'));
const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
const port=probe.address().port;
await new Promise(done=>probe.close(done));
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['src/server/start.mjs'],{env:{...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_AGENT:'mock',RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AUTONOMY:'off'},windowsHide:true,stdio:'inherit'});
const log={screens:[],errors:[]};
let browser,page;
try {
 for(let i=0;i<240;i++){
    const s=await fetch(origin+'/api/health').then(r=>r.json()).catch(()=>null);
    if(s?.pid===server.pid && s.status==='ok'){log.build=s.buildId;break}
    if(server.exitCode!==null)break;
    await wait(100);
 }
 assert(log.build);
 browser=await chromium.launch({headless:true}).catch(()=>chromium.launch({channel:'msedge'}));
 const sizes=process.argv.includes('--quick')?[[1440,900,125]]:[[1440,900,125],[960,640,100],[1024,680,200],[1920,1080,150]];
 for(const [width,height,scale] of sizes){
   page=await browser.newPage({viewport:{width,height},locale:'zh-CN'});
   page.setDefaultTimeout(7300);
   page.on('pageerror',e=>log.errors.push(e.message));
   await page.addInitScript(value=>localStorage.setItem('riverside.ui-scale.v1',String(value)),scale);
   await page.goto(origin);await enterGame(page);
   const saved=()=>readSavedWorld(page);
   const until=async(f,label)=>{for(let i=0;i<140;i++){const s=await saved();if(s&&f(s))return s;await wait(60)} throw Error(label)};
   const {object,dismiss}=walker(page,saved,until);
   const shot=async name=>{
     await page.evaluate(()=>document.fonts.ready);
     await wait(240);
     const screen=await page.evaluate(inspectInterface);
     console.log(width,name,screen.body?.font,screen.note?.font,screen.action?.font,JSON.stringify(screen.bad));
     log.screens.push({width,height,scale,name,...screen});
     await page.screenshot({path:path.join(out,width+'-'+name+'.png')});
     if(!before){
        assert.deepEqual(screen.bad,[],name);
        assert.deepEqual(screen.green,[],name);
        if(screen.body)assert.ok(screen.body.font>=20);
        if(screen.action)assert.ok(screen.action.font>=16);
     }
   };
   await until(s=>s.player,'出发');
   await shot('木桥村');
   if(!before) {
     await page.locator('#journal summary').click();
     await shot('旅途见闻');
     await page.locator('#journal summary').click();
   }
   for(const [k,label]of [['bread-shelf','面包架'],['mara','玛菈'],['ivy','伊芙']]){
     await object('seed/white/'+k);
     await page.locator('dialog[open]').waitFor();await shot(label);
     if(k==='ivy'){
       const music=await revealReply(page,page.locator('[data-act="opening:interest:music"]'));await music.click();
       await shot('听演出');
     }
     await dismiss();
   }
   for(const [key,label]of [['m','地图'],['i','背包'],['j','手记'],['Escape','暂停']]){
     await page.keyboard.press(key);
     await page.locator('dialog[open]').waitFor();
     await shot(label);
     if(key==='Escape'){
       if(!before){
         for(const [action,sub]of [['menu-saves','读档'],['menu-new-game','新游戏确认'],['menu-generation','新地图进度']]){
           await page.locator('[data-act="'+action+'"]').click();await shot(sub);
           if(action==='menu-generation'){
             const author=page.locator('details#author-settings:visible:not([open]) summary');
             if(await author.count()){
               await author.first().click();
               await page.locator('#author-settings select').first().waitFor();
               await shot('作者设置');
               assert.equal(await page.locator('#author-settings select').count(),5);
               assert.equal(await page.locator('#author-settings button').count(),2);
             }
           }
           await page.keyboard.press('Escape');await wait(180);
           if(!await page.locator('dialog[open]').count())await page.keyboard.press('Escape');
           await page.locator('[data-act="menu-settings"]').waitFor();
         }
       }
       await page.locator('[data-act="menu-settings"]').click();await shot('设置');
       if(!before){
         await page.locator('details.mix summary').click();
         await page.locator('#sound-muted').scrollIntoViewIfNeeded();
         await shot('分项音量');
         await page.getByRole('button',{name:'更改地图按键'}).click();
         await shot('更改按键');
         await page.keyboard.press('Escape');
         const read=page.locator('#reading-size');
         await read.scrollIntoViewIfNeeded();
         const sample=()=>page.locator('.reading-sample').evaluate(p=>parseFloat(getComputedStyle(p).fontSize));
         const was=await sample();
         await read.selectOption('115'); const mid=await sample();
         await read.selectOption('130');assert.ok(await sample()>mid&&mid>was);
         await shot('大字预览');
         await page.reload();await enterGame(page);await page.keyboard.press('Escape');await page.locator('[data-act="menu-settings"]').click();
         assert.equal(await read.inputValue(),'130');assert.equal(await page.locator('#ui-scale').inputValue(),String(scale));
       }
       await page.keyboard.press('Escape');await wait(130);
     }
     await dismiss();
   }
   if(!before) {
     for(const [key,label]of [['bread-shelf','特大字说明'],['ivy','特大字对话']]){
       await object('seed/white/'+key);
       await shot(label);
       assert.ok(log.screens.at(-1).body.font>=26);
       if(width===1024&&key==='ivy'){
         const cue=page.locator('#read-scroll'),body=page.locator('#dialog-body');
         assert.ok(await cue.isVisible());
         const start=await body.evaluate(e=>e.scrollTop);
         for(let i=0;i<8 && (await cue.innerText()).includes('向下');i++){
           await cue.click();await wait(100);
         }
         assert.ok((await body.evaluate(e=>e.scrollTop))>start);
         assert.match(await cue.innerText(),/回到上面/);
         await shot('大字末页');
         const close=await page.locator('#x-close').boundingBox();
         const visible=await body.boundingBox();
         assert.ok(close.y>=visible.y+visible.height-1,'翻到末端时关闭键不得盖住选项');
         await cue.click();await wait(100);
         assert.equal(await body.evaluate(e=>e.scrollTop),0);
       }
       await dismiss();
     }
   }
   await page.close();
 }
 assert.deepEqual(log.errors,[]);
} finally {
 if(page&&!page.isClosed())await page.screenshot({path:path.join(out,'last.png')}).catch(()=>{});
 await browser?.close();if(server.exitCode===null)server.kill();
 await writeFile(path.join(out,'检查.json'),JSON.stringify(log,null,2));
}
