import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const source=new URL('../开始游玩.html',import.meta.url);
const art=new URL('../scripts/invitation-art.js',import.meta.url);
const dest=path.join(process.env.RIVERSIDE_TEST_ART??'output','invitation');
await mkdir(dest,{recursive:true});
const pageErrors=[];
const browser=await chromium.launch().catch(()=>chromium.launch({channel:'msedge'}));
try {
  const page=await browser.newPage({reducedMotion:'reduce',permissions:['clipboard-write','clipboard-read']});
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(source.href);
  await page.locator('canvas').waitFor();
  for(const [width,height] of [[960,600],[1440,900],[1920,1080],[2560,1080],[800,640],[390,780]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>{
      const canvas=document.querySelector('canvas'), b=canvas.getBoundingClientRect();
      return b.left<=0 && b.top<=0 && b.right>=innerWidth && b.bottom>=innerHeight &&
        b.width/canvas.width===b.height/canvas.height && Number.isInteger(b.width/canvas.width);
    });
    const dimensions=await page.evaluate(()=>{
      const box=name=>document.querySelector(name).getBoundingClientRect();
      const footer=box('footer'), heading=box('h1'), button=box('#copy'), directions=box('.steps');
      return {width:document.documentElement.scrollWidth, title:heading.right, top:footer.top,
        left:button.left, right:button.right, bottom:footer.bottom,
        collision:directions.right>button.left && directions.bottom>button.top};
    });
    assert.ok(dimensions.width===width && dimensions.title<=width && dimensions.right<=width && dimensions.left>=0 &&
      dimensions.bottom<=height+1 && !dimensions.collision,JSON.stringify({width,height,...dimensions}));
    await page.screenshot({path:path.join(dest,'出发-'+width+'.png')});
  }
  await page.setViewportSize({width:1280,height:720});
  await page.locator('#copy').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent);
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),await page.locator('#prompt').inputValue());
  await page.locator('#show').click();
  await page.getByRole('dialog').waitFor();
  await page.screenshot({path:path.join(dest,'查看指令.png')});
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{value:undefined});
    document.execCommand=()=>false;
  });
  await page.locator('#copy').click();
  await page.getByRole('dialog').waitFor();
  assert.match(await page.locator('#feedback').innerText(),/快捷键/);
  assert.ok(await page.locator('#prompt').evaluate(n=>n.selectionStart===0 && n.selectionEnd===n.value.length));
  await page.locator('#close').click();
  for(const [url,hint] of [['https://example.github.io/riverside/index.html','https://github.com/example/riverside'],
      ['https://game.example.org/releases/','https://game.example.org/releases/riverside-source.zip']]) {
    await page.route(new URL(url).origin+'/**',async route=>route.request().url()===url?
      route.fulfill({contentType:'text/html;charset=utf-8',body:await readFile(source,'utf8')}):
      route.fulfill({contentType:'text/javascript',body:await readFile(art,'utf8')}));
    await page.goto(url);
    await page.locator('canvas').waitFor();
    assert.ok((await page.locator('#prompt').inputValue()).includes(hint));
  }
  assert.deepEqual(pageErrors,[]);
  console.log('出发页通过 6 种视口、复制与手选、查看与返回、本地与两种托管地址。');
} finally { await browser.close(); }
