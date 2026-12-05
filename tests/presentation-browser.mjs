import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try {
  await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  const resolved=await server.transformRequest('/src/client/asset-loading.ts');
  const phaserUrl=resolved.code.match(/from "([^"]+\/phaser\.js[^"]*)"/)?.[1];
  assert.ok(phaserUrl,'客户端准备入口应导入 Phaser');
  browser=await chromium.launch({headless:true}).catch(()=>chromium.launch({
    headless:true,channel:process.platform==='win32'?'msedge':'chrome'
  }));
  const page=await browser.newPage();
  await page.route(origin+'/presentation-fixture',route=>route.fulfill({
    contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body></body>'
  }));
  let broken=true;
  await page.route('**/src/client/assets/adventure/npcs.png',route=>{
    if(broken) {
      broken=false;
      return route.fulfill({status:503});
    }
    return route.continue();
  });
  await page.goto(origin+'/presentation-fixture');
  const result=await page.evaluate(async phaserPath=>{
    const {default:Phaser}=await import(phaserPath);
    const {AssetLoadingScene}=await import('/src/client/asset-loading.ts');
    const {assetCatalog,presentationKey}=await import('/src/contracts/assets.ts');
    const {textureKey}=await import('/src/contracts/content.ts');
    const {sharedKey}=await import('/src/client/presentation.ts');
    const assets=new AssetLoadingScene();
    const game=new Phaser.Game({
      type:Phaser.CANVAS,width:100,height:100,banner:false,audio:{noAudio:true},scene:[assets]
    });
    try {
      const ground=assetCatalog.get('ground'), npcs=assetCatalog.get('npcs');
      const npcKey=presentationKey(npcs);
      const region={id:'test/site',seed:12,grid:{width:3,height:3,terrain:['ggg','gpg','ggg'],blocked:['000','000','000']},
        presentationTextures:{ground:presentationKey(ground),npcs:npcKey}};
      assetCatalog.set('npcs',{...npcs,version:npcs.version+1,contentHash:'b'.repeat(64)});
      const pinned=sharedKey('npcs',region)===npcKey && sharedKey('npcs')!==npcKey;
      const pack=id=>({descriptor:{contentHash:id},region:{...region,id},
        assets:new Map(),presentationAssets:[ground,npcs]});
      let failure;
      try {await assets.prepare(pack('first'));}
      catch(error) {failure=error.message;}
      const cleaned=![ground,npcs].some(asset=>game.textures.exists(presentationKey(asset)));
      await assets.prepare(pack('first'));
      const first=game.textures.get(npcKey);
      await assets.prepare(pack('second'));
      const same=first===game.textures.get(npcKey);
      game.textures.addCanvas(npcKey+'/test-slice',document.createElement('canvas'));
      assets.release('first');
      const held=game.textures.exists(npcKey+'/test-slice') && game.textures.exists(npcKey) && first===game.textures.get(npcKey) &&
        !game.textures.exists(textureKey('first','terrain')) && game.textures.exists(textureKey('second','terrain'));
      assets.release('second');
      return {failure,cleaned,pinned,same,held,released:!game.textures.exists(npcKey) && !game.textures.exists(npcKey+'/test-slice')};
    } finally {game.destroy(true);}
  },phaserUrl);
  assert.match(result.failure,/asset_gap npcs/);
  assert.equal(result.cleaned,true);
  assert.equal(result.pinned,true);
  assert.equal(result.same,true);
  assert.equal(result.held,true);
  assert.equal(result.released,true);
  console.log('Phaser 实测：必需图集失败后可重试。两个地区共用纹理，先卸载的地区不影响另一区。');
} finally {
  await browser?.close();
  await server.close();
}
