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
    const {assetCatalog,bindPresentation,presentationKey,resolvePresentation}=await import('/src/contracts/assets.ts');
    const {textureKey}=await import('/src/contracts/content.ts');
    const {sharedKey}=await import('/src/client/presentation.ts');
    const assets=new AssetLoadingScene();
    const game=new Phaser.Game({
      type:Phaser.CANVAS,width:100,height:100,banner:false,audio:{noAudio:true},scene:[assets]
    });
    try {
      const ground=assetCatalog.get('ground'), npcs=assetCatalog.get('npcs');
      const groundKey=presentationKey(ground), npcKey=presentationKey(npcs);
      const map={props:[],places:[{id:'test/resident',kind:'speaker'}]};
      const current=bindPresentation(map);
      const pack=(id,version,contentHash)=>{
        const dependencies={...current,assets:current.assets.map(ref=>
          ref.id==='ground' ? {id:ref.id,version,contentHash} : ref)};
        const presentationAssets=resolvePresentation(map,dependencies);
        const region={id,seed:12,grid:{width:3,height:3,terrain:['ggg','gpg','ggg'],blocked:['000','000','000']},
          presentationProfile:dependencies.profileId,
          presentationTextures:Object.fromEntries(presentationAssets.map(asset=>[asset.id,presentationKey(asset)]))};
        return {descriptor:{contentHash:id},region,assets:new Map(),presentationAssets};
      };
      const original=pack('first',1,'53d59e72da2de8dbe325f4bb7b77ae279b8e80eb0fd72ee35030233dfeb30fd3');
      const published=pack('second',2,'005b5f1e086e357cb7e9cc74ed5e0f9eeab4ab7a516dcf4caa9a4e5e6d24478e');
      assetCatalog.set('npcs',{...npcs,version:npcs.version+1,contentHash:'b'.repeat(64)});
      const pinned=sharedKey('npcs',original.region)===npcKey && sharedKey('npcs')!==npcKey &&
        sharedKey('ground',original.region)===groundKey && sharedKey('ground',published.region)===groundKey;
      let failure;
      try {await assets.prepare(original);}
      catch(error) {failure=error.message;}
      const cleaned=original.presentationAssets.every(asset=>!game.textures.exists(presentationKey(asset)));
      await assets.prepare(original);
      const first=game.textures.get(npcKey), restoredGround=game.textures.get(groundKey);
      await assets.prepare(published);
      const same=first===game.textures.get(npcKey) && restoredGround===game.textures.get(groundKey);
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
  console.log('Phaser 实测通过。v1 和 v2 地图引用共用恢复后的 v3 图集，加载失败可重试，纹理随最后一个地区释放。');
} finally {
  await browser?.close();
  await server.close();
}
