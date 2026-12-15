// A clean profile, real keyboard and pointer input only. Never automates a player's tab.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const out=resolve(process.env.RIVERSIDE_TEST_ART??'output/worlds');
await mkdir(out,{recursive:true});
const manifest=[],errors=[];
const local=process.argv.includes('--file');
let server,base=pathToFileURL(resolve(process.env.RIVERSIDE_DEMO??'output/worlds/跨海路书.html')).href;
if(!local){
  const root=resolve('build-source');
  server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://127.0.0.1').pathname;
    if(!/^\/(?:index.html|build.json|assets\/[\w.~-]+)?$/.test(path)){res.writeHead(404).end();return;}
    try{
      const type=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.json')?'application/json':
        path.endsWith('.otf')?'font/otf':path==='/'||path.endsWith('.html')?'text/html':'application/octet-stream';
      const bytes=await readFile(resolve(root,path.slice(1)||'index.html'));
      // The normal app server attaches its installation identity to this response.
      res.writeHead(200,{'Content-Type':type});
      res.end(path==='/build.json'?JSON.stringify({...JSON.parse(bytes),installation:'development'}):bytes);
    }catch{res.end();}
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  base='http://127.0.0.1:'+server.address().port+'/?worlds=demo';
}
const executablePath=process.env.RIVERSIDE_CHROMIUM??(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const browser=await chromium.launch({headless:true,executablePath});
try {
  const page=await browser.newPage({viewport:{width:1366,height:884},locale:'zh-CN'});
  page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>{if(!req.url().startsWith('file:') && !req.url().startsWith('http://127.0.0.1:') && !req.url().startsWith('data:'))errors.push(req.url());});
  const log=(action,data={})=>manifest.push({at:Date.now(),action,...data});
  const el=id=>page.locator('#expedition [data-w="'+id+'"]').first();
  async function settle(){
    await page.waitForSelector('#expedition:not([aria-busy])',{state:'visible'});
    const err=page.locator('.wj-error:not([hidden])');
    if(await err.count())throw Error(await err.textContent());
  }
  async function click(id){await el(id).click();await settle();log('click',{id});}
  async function key(k){await page.keyboard.press(k);await settle();log('key',{k});}
  const expect=async(place,state)=>{await page.waitForSelector('#expedition[data-place="'+place+'"][data-state="'+state+'"]');log('at',{place,state});};
  async function shot(id,anonymous=false){
    await page.evaluate(()=>document.fonts.ready);
    if(anonymous)await key('h');
    await page.waitForTimeout(180);
    const target=page.locator(anonymous?'#expedition canvas':'#expedition');
    const dims=await target.evaluate(el=>[el.clientWidth,el.clientHeight,el.scrollWidth]);
    assert.ok(dims[2]<=dims[0]+1,id+' horizontal clipping');
    await target.screenshot({path:resolve(out,id+'.png')});
    if(anonymous)await key('h');
    log('screenshot',{id,anonymous,dims});
  }
  async function choose(id){await click('try:'+id);await click('choose');}
  async function approach(){await click('approach');}
  async function pick(id){await click('journal');await click('take:'+id);}
  async function atTile(x,y){
    const c=page.locator('#expedition canvas'),r=await c.boundingBox();
    await c.click({position:{x:(10+20*x)*r.width/480,y:(119+15*y-5)*r.height/270}});
    await settle();log('tile',{x,y});
  }
  await page.goto(base);await settle();await expect('kiln','start');await shot('01-shore');
  await approach();await click('try:bread');await key('Escape');await expect('kiln','start');
  await key('Space');await click('later');await expect('kiln','start');
  await atTile(10,4);await key('ArrowDown');await expect('kiln','start');
  await approach();await choose('bread');await expect('kiln','given');await shot('02-bread');
  await click('journal');await page.locator('#wj-wish').fill('先在海堤看看潮水');await click('wish');
  await click('take:junction');await expect('junction','start');await shot('03-crossing');await shot('04-anonymous',true);
  await click('journal');await click('copy');
  await atTile(11,5);await click('try:wire-b');await shot('05-before-switch');await click('back');await expect('junction','start');
  await choose('wire-b');await expect('junction','b');await shot('06-train');
  await choose('wire-a');await expect('junction','a');await shot('07-clinic');
  await choose('hold');await expect('junction','care');await shot('08-care');
  await page.reload();await settle();await expect('junction','care');await pick('lost');await expect('lost','start');
  await shot('09-evidence');await approach();await choose('wrong');await expect('lost','wrong');await choose('again');
  await choose('correct');await expect('lost','found');await shot('10-result');
  await click('journal');await click('visit:kiln');await expect('kiln','given');await shot('11-return');
  await atTile(10,4);await page.locator('[data-w^="tell:"]').click();await settle();
  assert.match(await page.locator('.wj-line').textContent(),/消息/);await shot('12-message');
  await click('journal');await click('restore');await expect('junction','start');
  await approach();await choose('wire-b');await choose('go');await expect('junction','ride');
  await pick('lost');await expect('lost','start');await shot('13-other-branch');
  await approach();assert.match(await page.locator('.wj-line').textContent(),/司机/);
  await choose('correct');await expect('lost','found');
  await pick('canal');await expect('canal','start');await shot('14-delta');await approach();await choose('sound');
  await atTile(17,5);await choose('net');await choose('reset');await click('other');await choose('fields');
  await expect('canal','green');await shot('15-fields');
  await page.setViewportSize({width:390,height:844});
  await pick('concert');await expect('concert','start');await shot('16-phone');await approach();await choose('listen');
  await expect('concert','song');await pick('tower');await approach();await choose('duck');await choose('ring');await expect('tower','end');
  await pick('salt');await approach();await choose('give-0');await expect('salt','outcome-0');await shot('17-simple');
  await page.setViewportSize({width:1120,height:760});
  await page.goto(base+(local?'?':'&')+'author=off&parts=off&extensions=off');await settle();await expect('salt','outcome-0');
  await click('journal');assert.equal(await page.locator('[data-w^="take:"]').count(),0);
  await click('visit:junction');await expect('junction','ride');
  assert.deepEqual(errors,[]);
  console.log('OK',manifest.length,'interactions and checks, original player input only');
} finally {
  await writeFile(resolve(out,'replay.json'),JSON.stringify({instrument:'Playwright / Chromium, local authors only',manifest,errors},null,2));
  await browser.close();server?.close();
}
