// Only ordinary input mutates the playable scene. Test reads are limited to
// rendered UI, player pixels and *this isolated test installation's* receipts.
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import {serve} from '../../scripts/bell-sample.mjs';
import {unpack} from '../../src/bell/core/storage.ts';
import {assert,artifact,manifest,sha,now} from './lab.mjs';
export async function launch(){
  const candidates=[process.env.RIVERSIDE_CHROMIUM,chromium.executablePath(),
    '/usr/bin/chromium','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ...['ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA'].flatMap(k=>
      ['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].map(f=>path.join(process.env[k]||'',f)))];
  const executablePath=candidates.find(x=>x&&fs.existsSync(x));
  assert.ok(executablePath,'Set RIVERSIDE_CHROMIUM to a working browser binary');
  const browser=await chromium.launch({executablePath:path.resolve(executablePath),headless:true,args:['--disable-dev-shm-usage']});
  const server=await serve(0);
  assert.equal(server.sha,manifest.packageSha256);
  return {browser,...server,version:'Chromium '+browser.version(),close:async()=>{await browser.close();server.http.close()}};
}
export async function isolated(engine,mode='mouse'){
  const small=mode==='touch';
  const viewport=small?{width:390,height:844}:{width:1280,height:800};
  const ctx=await engine.browser.newContext({viewport,serviceWorkers:'block',hasTouch:small,isMobile:small,locale:'zh-CN'});
  const errors=[],outside=[];
  ctx.on('page',p=>{
    p.setDefaultTimeout(8000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  });
  await ctx.route('**/*',r=>{
    const u=r.request().url();if(u===engine.url||u===engine.url+'bell.html')return r.continue();
    outside.push(u);return r.abort();
  });
  return {ctx,mode,viewport,errors,outside,engine};
}
export async function ledger(page){
  const value=await page.evaluate(()=>{
    const ns='rj-bell/v1/',installation=localStorage.getItem(ns+'installation');
    const root=ns+installation+'/',key=root+localStorage.getItem(root+'active');
    return {installation,key,raw:localStorage.getItem(key)};
  });
  return {...value,...unpack(value.raw,manifest.buildHash)};
}
export async function readScreen(pg){
  return pg.evaluate(()=>{
    const box=el=>{const {x,y,width,height}=el.getBoundingClientRect();return {x,y,width,height}};
    const modal=document.querySelector('dialog[open]');
    const buttons=Array.from((modal||document).querySelectorAll('button')).filter(b=>b.offsetWidth&&!b.hidden)
      .map(b=>({text:b.innerText,disabled:b.disabled,active:b===document.activeElement,...box(b)}));
    const shown=Array.from(document.querySelectorAll('#hud,#panel,#caption,#tide,dialog[open],dialog[open] .body,dialog[open] .foot'))
      .filter(el=>el.offsetWidth).map(e=>({name:e.id||e.className,...box(e),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth}));
    return {t:performance.now(),width:innerWidth,height:innerHeight,font:getComputedStyle(document.documentElement).fontSize,
      dialog:modal?.querySelector('h2')?.innerText,condition:document.querySelector('#condition')?.innerText,
      cue:document.querySelector('#caption')?.innerText,hint:document.querySelector('#hint')?.innerText,
      buttons,shown};
  });
}
export async function rawCanvas(pg){
  const output=await pg.locator('#sea').evaluate(e=>{
    const c=e.getContext('2d'),a=c.getImageData(0,0,e.width,e.height).data;
    let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));
    return {width:e.width,height:e.height,raw:btoa(s)};
  });
  const raw=Buffer.from(output.raw,'base64');return {...output,raw,sha256:sha(raw)};
}
export function compare(a,b,minimum=20){
  assert.equal(a.width,b.width);assert.equal(a.height,b.height);
  let changed=0,left=a.width,right=0,top=a.height,bottom=0;
  for(let i=0;i<a.raw.length;i+=4){
    let delta=0;for(let j=0;j<3;j++)delta+=Math.abs(a.raw[i+j]-b.raw[i+j]);
    if(delta<40)continue;
    const x=(i/4)%a.width,y=Math.floor(i/4/a.width);changed++;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  assert.ok(changed>=minimum,'actual world canvas did not change: '+changed);
  return {before:a.sha256,after:b.sha256,width:a.width,height:a.height,changed,left,top,right,bottom};
}
export class Pilot{
  constructor(name,profile){
    Object.assign(this,profile);this.name=name;this.rows=[];this.images=[];this.layout=[];
    this.inputs=[];this.stableFooters=[];this.mode=profile.mode;this.start=now();
  }
  async load(page){
    this.pg=page||await this.ctx.newPage();
    await this.pg.goto(this.engine.url);
    await this.pg.locator('#hint').waitFor();
    this.t0=performance.now();
    await this.record('loaded');
  }
  async record(label){
    const view=await readScreen(this.pg);this.rows.push({label,view});return view;
  }
  async uiIdle(){
    await this.pg.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  }
  async snap(tag,checkConfirm=false){
    await this.uiIdle();const v=await this.record(tag);
    for(const b of v.buttons){
      assert.ok(b.width>=44&&b.height>=44,'touch target < 44: '+JSON.stringify(b));
      assert.ok(b.x>=-1&&b.x+b.width<=v.width+1,'offscreen: '+JSON.stringify(b));
    }
    for(const r of v.shown)assert.ok(r.scrollWidth<=r.clientWidth+1,'horizontal clipping: '+JSON.stringify(r));
    if(checkConfirm)for(const key of ['取消',checkConfirm]){
      const b=v.buttons.find(b=>b.text===key);assert.ok(b&&!b.disabled&&b.y>=0&&b.y+b.height<=v.height,'hidden '+key);
      const onTop=await this.pg.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.innerText,
        {x:b.x+b.width/2,y:b.y+b.height/2});
      assert.equal(onTop,key);
    }
    this.layout.push({tag,width:v.width,font:v.font,confirm:checkConfirm});
    const file='screens/'+this.name+'-'+tag+'.png';
    this.images.push(artifact(file,await this.pg.screenshot()));return file;
  }
  async gray(){
    const session=await this.ctx.newCDPSession(this.pg);
    await session.send('Emulation.setEmulatedVisionDeficiency',{type:'achromatopsia'});
    this.grayscale=true;
  }
  async wait(text,scope='body'){
    await this.pg.locator(scope).filter({hasText:text}).first().waitFor();
  }
  async cue(text){return this.wait(text,'#caption')}
  async key(key){
    this.inputs.push({at:now(),key});await this.pg.keyboard.press(key);
  }
  async press(name,scope='dialog[open]'){
    const target=this.pg.locator(scope).getByRole('button',{name,exact:true}).first();
    await target.waitFor({state:'visible'});
    const at=now();
    this.inputs.push({at,mode:this.mode,scope,name});
    if(this.mode==='keyboard'){
      for(let i=0;i<45;i++){
        if(await target.evaluate(b=>b===document.activeElement&&b.disabled===false)){
          await this.key('Enter');return;
        }
        await this.key('Tab');
      }
      throw Error('unreachable by keyboard: '+name);
    }
    if(this.mode==='touch')await target.tap();else await target.click();
  }
  async panel(text){await this.press(text,'#panel');}
  async tool(text){await this.press(text,'#tools')}
  async closeDialog(){if(this.mode==='keyboard')await this.key('Escape');else await this.press('返回');await this.pg.locator('dialog').waitFor({state:'hidden'})}
  async settings(big=true,grayscale=false){
    await this.tool('歇脚');
    await this.press('声音与显示');
    for(const k of ['静音','减少动态','高对比',...(big?['大字号']:[])])
      if(await this.pg.getByRole('button',{name:k+' 关',exact:true}).count())await this.press(k+' 关');
    if(grayscale)await this.gray();
    await this.snap('settings');
    const active=await this.pg.locator('dialog button[aria-pressed=true]').allTextContents();
    assert.ok(active.length>=3);assert.ok(active.some(x=>x.includes('静音')));
    await this.press('完成');await this.press('继续走');
  }
  async code(q){
    for(const v of q)await this.press(v==='s'?'● 短':'━ 长');
    const footer=async()=>{
      const controls=await this.pg.locator('dialog[open] .foot button').evaluateAll(nodes=>nodes.map(n=>{
        const {left,top,width,height}=n.getBoundingClientRect();
        return {label:n.innerText,left,top,width,height,disabled:n.disabled};
      }));
      assert.equal(controls.length,3);return controls;
    };
    const before=await footer();
    assert.deepEqual(before.map(n=>n.disabled),[false,true,false],'no commitment until tried');
    await this.press('试拍');await this.cue('试拍');
    await this.wait('试拍结束','dialog[open]');
    const after=await footer(),positions=rows=>rows.map(({disabled:_,...row})=>row);
    assert.deepEqual(positions(before),positions(after),'the confirmation hit area moved');
    assert.deepEqual(after.map(n=>n.disabled),[true,false,false],'recorded preview enables only commitment');
    this.stableFooters.push({code:q,before,after});

  }
  async agreement(code='sls',retype=false){
    if(this.mode==='keyboard')await this.key('e');else await this.panel('敲回声铃');
    if(retype){
      await this.code('lll');await this.press('改拍');await this.press('━ 长');await this.press('退一拍');
      await this.press('取消');await this.panel('敲回声铃');
    }
    await this.code(code);await this.snap('call','呼叫船工');await this.press('呼叫船工');await this.cue('船工回敲');
    this.firstResponse=performance.now()-this.t0;await this.snap('answer');
    assert.ok(this.firstResponse>0&&this.firstResponse<=60000,'first echo too slow');
  }
  async mapTo(name){
    await this.tool('行路');await this.press(name);
    await this.pg.locator('dialog[open]').waitFor({state:'visible'});
  }
  async startCode(lamp,code,tag='transmit'){
    await this.press(lamp?'试亮三拍':'调三枚销');
    await this.code(code);
    const scope=await this.pg.locator('dialog[open] .mark').innerText();
    if(tag)await this.snap(tag+'-ready','确认发送');
    return scope;
  }
  async send(tag='transmit'){
    await this.press('确认发送');await this.cue('已传给');
    if(tag)await this.snap(tag+'-sent');
    return this.pg.locator('#caption').innerText();
  }
  async cove(place='近水',code='sls',tag='lamp'){
    await this.panel('去河湾');await this.wait('转动镜面','dialog[open]');
    const text={近水:'近水 贴着水面，止于船边',反光:'反光 斜坡折回一道光',对岸:'对岸 照向远处的灯'}[place];
    if(tag)await this.snap(tag+'-mirror');
    await this.press(text);await this.cue('已对准');
    await this.panel('去'+place+'灯台');
    const preview=await this.startCode(true,code,tag);
    const actual=await this.send(tag);return {place,preview,actual};
  }
  async wheel(aimed=false,code='sls',tag='bell'){
    await this.panel('去钟楼');await this.wait('钟声','dialog[open]');
    if(aimed){
      await this.press('去挡声板');await this.press('扣上挡声板');await this.press('推定向销');
      await this.press('去大钟绳轮');await this.wait('船工、桥工','dialog[open]');
    }
    const preview=await this.startCode(false,code,tag);
    const before=tag?await rawCanvas(this.pg):null;
    const actual=await this.send(tag);
    const delta=tag?compare(before,await rawCanvas(this.pg)):null;
    return {place:'钟楼',aimed,preview,actual,delta};
  }
  async enter(crew=false,hold=false){
    await this.panel('去雾闸');await this.wait('雾里两道船影','dialog[open]');
    if(crew){
      await this.press('请桥工开栈桥');await this.press('确认请他帮忙');await this.cue('栈桥通了');
      await this.panel('察看闸口');
    }
    if(!hold)await this.cross();
  }
  async cross(){await this.press('确认入闸');await this.cue('两条船同时喊起来')}
  async reveal(){
    await this.panel('揭回拍帘');await this.press('同时揭帘');await this.cue('左船');
    return this.pg.locator('#caption').innerText();
  }
  async pick(choice){
    await this.panel('去泊位');await this.press('选'+choice+'船');await this.press('开给'+choice+'船');
    await this.pg.locator('dialog').waitFor({state:'hidden'});
  }
  async winch(){
    await this.panel('扳绞盘');await this.press('转动绞盘');await this.cue('空船退开了');
  }
  async cargo(){
    await this.cue('船舱里有货');
    await this.panel('找船工');await this.press('亲手交还货袋');await this.cue('接住了红布包');
  }
  async home(decision){
    if(decision==='pending')await this.panel('暂缓，回村');
    else{
      await this.panel('商量暗号');
      if(decision==='shared'){
        await this.press('定为调度暗号');
        await this.wait('已经听过','dialog[open]');
        await this.snap('schedule','确认公开');
        await this.press('确认公开');await this.cue('以后用这三拍叫船');
      }
      if(decision==='private'){await this.press('另约私拍');await this.code('lsl');await this.press('确认重订');await this.cue('旧拍不再算数')}
      await this.panel('回村找伊芙');
    }
    await this.wait('你把货带回来了','dialog[open]');await this.snap('home');
    const text=await this.pg.locator('dialog .body').innerText();
    await this.press('先留在这里');return text;
  }
  async archive(){
    const d=await ledger(this.pg);
    assert.deepEqual(this.errors,[],'console errors');assert.deepEqual(this.outside,[],'outside attempts');
    const file=artifact('traces/'+this.name+'.json',{beganAt:this.start,finishedAt:now(),mode:this.mode,
      viewport:this.viewport,grayscale:this.grayscale??false,firstResponseMs:this.firstResponse,
      input:this.inputs,visible:this.rows,stableFooters:this.stableFooters,layout:this.layout,errors:this.errors,outside:this.outside,
      seed:d.start.seed,actions:d.actions,events:d.state.events});
    return {file,images:this.images,state:d.state,start:d.start,actions:d.actions,mode:this.mode,stableFooters:this.stableFooters};
  }
}
