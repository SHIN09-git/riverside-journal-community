import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
const out=path.resolve(process.env.RIVERSIDE_TEST_ART || 'output/atlas-growth');await mkdir(out,{recursive:true});
const [bundle]= (await build({entryPoints:['tests/atlas-field.fixture.ts'],bundle:true,format:'iife',write:false})).outputFiles;
const css=(await readdir('build/assets')).find(f=>/^index-.*\.css$/.test(f));
const server=createServer(async(req,res)=>{
  if(req.url==='/app.js')return res.writeHead(200,{'content-type':'text/javascript'}).end(bundle.contents);
  if(req.url?.startsWith('/assets/')){
    try{const file=path.basename(req.url);return res.writeHead(200,{'content-type':file.endsWith('.css')?'text/css':'application/octet-stream'}).end(await readFile(path.join('build/assets',file)));}catch{return res.writeHead(404).end();}
  }
  res.end('<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/assets/'+css+'"><dialog open id="dialog" data-view="map"><div class="dialog-head"><div class="dialog-title"><h2>河谷地图</h2></div></div><div id="dialog-body"></div></dialog><script src="/app.js"></script></html>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true}).catch(()=>chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':'chrome'}));
const ctx=await browser.newContext({viewport:{width:1280,height:900},recordVideo:{dir:out,size:{width:960,height:676}}});
const page=await ctx.newPage();const video=page.video();
try{
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('[data-atlas=world]').click();await page.locator('.valley-node').first().waitFor();
  const pos=()=>page.locator('.valley-node').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.act,[n.style.left,n.style.top]])));
  const maps=await page.evaluate(()=>{
    const measure=q=>{
      const c=document.querySelector(q),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      return [c.width,c.height,new Set(new Uint32Array(pixels.buffer)).size];
    };
    return [measure('.atlas-terrain canvas'),measure('.atlas-viewport .chart-paper-map'),measure('.valley-node canvas')];
  });
  assert.ok(maps.every(([, ,colors])=>colors>5),'实地、地区和图标应分别绘制');
  assert.deepEqual(maps[1].slice(0,2),[400,184]);
  assert.deepEqual(maps[2].slice(0,2),[54,36]);
  const select=async id=>{const search=page.getByLabel('搜索已知地区');await search.fill('第'+id+'站');await page.locator('.atlas-results button').click();};
  const delay=()=>page.waitForTimeout(600);
  await page.locator('[data-atlas="fit"]').click();await select(4);await delay();
  await page.locator('[data-atlas="in"]').click();
  const viewport=await page.locator('.atlas-viewport').boundingBox();
  await page.mouse.move(viewport.x+12,viewport.y+12);await page.mouse.down();await page.mouse.move(viewport.x+70,viewport.y+52,{steps:10});await page.mouse.up();
  const before=await pos(),transform=()=>page.locator('.atlas-plane').evaluate(n=>n.style.transform),camera=await transform();
  await page.evaluate(()=>{window.beforeNode=document.querySelector('[data-act="map-node:test/4"]');window.append(30);});
  const after=await pos();for(const [id,value] of Object.entries(before))assert.deepEqual(after[id],value);
  assert.equal(Object.keys(after).length-Object.keys(before).length,20);
  assert.equal(await transform(),camera);
  assert.equal(await page.evaluate(()=>window.beforeNode===document.querySelector('[data-act="map-node:test/4"]')),true);
  assert.ok((await page.locator('.atlas-detail').textContent()).match(/单向|不能从这侧/));
  await page.locator('[data-atlas="fit"]').click();await delay();
  await page.screenshot({path:path.join(out,'30地区总览.png')});
  await select(5);assert.match(await page.locator('.atlas-detail').textContent(),/石桥尚未修好/);await delay();
  await select(30);assert.match(await page.locator('.atlas-detail h3').innerText(),/第30站/);
  await page.screenshot({path:path.join(out,'搜索长地名.png')});
  await page.getByLabel('搜索已知地区').fill('幕后');assert.equal(await page.locator('.atlas-results button').count(),0);
  await page.locator('[data-atlas="player"]').click();await page.locator('[data-atlas="local"]').click();await delay();
  const marker=await page.locator('.local-goal').getAttribute('aria-label');assert.ok(marker);
  await page.screenshot({path:path.join(out,'当前区域.png')});
  await page.locator('[data-atlas="world"]').click();await select(4);await page.locator('[data-atlas="in"]').click();
  const savedCamera=await transform();await page.reload();await page.locator('[data-atlas=world]').click();await page.locator('.valley-node').first().waitFor();
  await page.evaluate(()=>window.append(30));assert.equal(await transform(),savedCamera);
  assert.equal(await page.locator('.valley-node[aria-pressed="true"]').getAttribute('data-act'),'map-node:test/4');
  assert.deepEqual(await pos(),after);
  await writeFile(path.join(out,'核对.json'),JSON.stringify({fixture:'本地构造的 30 个已知地区及 1 个未投递地区',initial:Object.keys(before).length,final:Object.keys(after).length,retainedNode:true,retainedAfterReload:true,camera,selectedBeforeAndAfter:'test/4',conditions:['单向逆行受限','石桥尚未修好'],unknownSearchResults:0,localMarker:marker},null,2));
}finally{
  await ctx.close();await video.saveAs(path.join(out,'地图操作.webm'));
  const raw=await video.path();if(raw!==path.join(out,'地图操作.webm'))await video.delete();
  await browser.close();server.close();
}
