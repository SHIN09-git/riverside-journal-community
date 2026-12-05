import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false,hmr:false,watch:{ignored:['**/output/**','**/build/**']}}});
const output=new URL('../output/v0.3.1/art/',import.meta.url);
let browser;
try {
  await mkdir(output,{recursive:true});
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  const transformed=await server.transformRequest('/src/client/scene.ts');
  const phaserPath=transformed.code.match(/from "([^"]+\/phaser\.js[^"]*)"/)?.[1];
  assert.ok(phaserPath);
  browser=await chromium.launch().catch(()=>chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'}));
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  const errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  await page.route(url+'/grove-probe',route=>route.fulfill({
    contentType:'text/html',body:'<!doctype html><meta charset=utf-8><style>body{margin:0}</style><main><output id="field-label" hidden></output><div id="phaser"></div></main>'
  }));
  await page.goto(url+'/grove-probe');
  const result=await page.evaluate(async path=>{
    const {default:Phaser}=await import(path);
    const {AssetLoadingScene}=await import('/src/client/asset-loading.ts');
    const {WorldScene}=await import('/src/client/scene.ts');
    const {newAdventure,WorldStore,face}=await import('/src/world/store.ts');
    const {distance}=await import('/content/seed/regions.ts');
    const world=new WorldStore(newAdventure('riverside-m3-art-probe'));
    const assets=new AssetLoadingScene();
    const game=new Phaser.Game({
      type:Phaser.CANVAS,parent:'phaser',width:1440,height:960,scene:[assets],
      antialias:false,pixelArt:true,roundPixels:true,audio:{noAudio:true},banner:false,
    });
    const talked=[];
    let paused=true;
    let entered;
    const ready=new Promise(resolve=>entered=resolve);
    const scene=new WorldScene(world,{
      paused:()=>paused,played:()=>{},failed:()=>{},toast:()=>{},
      interact:place=>talked.push(place.id),entered,
    });
    await assets.prepareCore();
    game.scene.add('world',scene,true);
    await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(Error("WorldScene did not start")),10000))]);
    window.groveProbe={world,scene,talked,setPaused:value=>paused=value,walk:goal=>{
      const route=world.catalog.route(world.state.player.region,world.state.player,goal);
      if(!route) throw Error('路线不可达');
      for(const tile of route) if(!world.step(face(world.state.player,tile))) throw Error('无法走到 '+JSON.stringify(tile));
    }};
    const result={camera:[scene.cameras.main.scrollX,scene.cameras.main.scrollY,scene.cameras.main.zoom],residents:{}};
    for(const skin of ['ivy','rowan','mara']) {
      const id='seed/white/'+skin;
      const place=world.catalog.locate(id).place;
      const body=scene.plants.get(id);
      const portrait=scene.portrait(skin,place);
      const image=new Image();
      image.src=portrait;
      await image.decode();
      const route=world.catalog.route('whitebriar',world.state.player,at=>distance(at,place)===1);
      result.residents[skin]={size:[body.width,body.height],origin:[body.originX,body.originY],
        texture:body.texture.key,hitbox:body.input.enabled,portrait:[image.width,image.height],reachable:!!route,dataUrl:portrait};
    }
    return result;
  },phaserPath);

  for(const [skin,resident] of Object.entries(result.residents)) {
    assert.deepEqual(resident.size,[24,24]);
    assert.deepEqual(resident.origin,[.5,1]);
    assert.deepEqual(resident.portrait,[48,48]);
    assert.match(resident.texture,/^shared\/white-villagers-motion\//);
    assert.equal(resident.hitbox,true);
    assert.equal(resident.reachable,true);
    await writeFile(new URL('portrait-'+skin+'.png',output),Buffer.from(resident.dataUrl.split(',')[1],'base64'));
    delete resident.dataUrl;
  }
  assert.deepEqual(result.camera,[0,0,3]);
  await page.locator('canvas').screenshot({path:fileURLToPath(new URL('whitebriar-1440.png',output))});
  result.canopy=await page.evaluate(()=>{
    const {world,scene,walk}=window.groveProbe;
    const tree=scene.foreground.find(body=>body.texture.key.endsWith('prop-entry-grove0'));
    walk(tile=>tile.x===8 && tile.y===2);
    const behind=tree.alpha;
    walk(tile=>tile.x===9 && tile.y===4);
    const away=tree.alpha;
    const roots=[6,8].map(x=>world.catalog.walkable('whitebriar',{x,y:3}));
    return {behind,away,roots};
  });
  assert.ok(Math.abs(result.canopy.behind-.32)<.001);
  assert.equal(result.canopy.away,1);
  assert.deepEqual(result.canopy.roots,[false,false]);
  for(const skin of ['mara','ivy','rowan']) {
    const id='seed/white/'+skin;
    const screen=await page.evaluate(target=>{
      const {world,scene,walk,setPaused}=window.groveProbe;
      const {place}=world.catalog.locate(target);
      walk(tile=>Math.abs(tile.x-place.x)+Math.abs(tile.y-place.y)===1);
      const sprite=scene.plants.get(target),camera=scene.cameras.main;
      setPaused(false);
      return {x:(sprite.x-camera.scrollX)*camera.zoom,y:(sprite.y-12-camera.scrollY)*camera.zoom};
    },id);
    await page.mouse.click(screen.x,screen.y);
    result.residents[skin].interaction=await page.evaluate(()=>{
      const {talked,setPaused}=window.groveProbe;
      setPaused(true);
      return talked.at(-1);
    });
    assert.equal(result.residents[skin].interaction,id);
  }
  result.sampleScene=await page.evaluate(async()=>{
    const {sampleFrontier}=await import('/content/authoring/sample-frontier.mjs');
    const {composeSite}=await import('/src/server/site-scenery.mjs');
    const {RegionCatalog}=await import('/content/seed/regions.ts');
    const {paintLand}=await import('/src/contracts/episode.ts');
    const {authorWorld}=await import('/src/world/episodes.ts');
    const {bindPresentation,grovePieces,presentationKey}=await import('/src/contracts/assets.ts');
    const {world,scene}=window.groveProbe;
    const {episode,name}=sampleFrontier({
      story:{origin:'whitebriar',detail:'追查失踪商队'},
      activity:{world:authorWorld(world.state,world.catalog),clues:[{kind:'quest',text:'追查失踪商队'}]},
    });
    const site=composeSite(episode.site,episode.moments);
    const terrain=Array(site.height).fill(site.ground.repeat(site.width));
    site.patches.forEach(patch=>paintLand(terrain,patch));
    const region={id:'probe/wagon-site',name,seed:82,paths:[],exits:[],props:site.props,
      places:site.people.map(p=>({...p,kind:p.persona?'speaker':p.role})),
      grid:{width:site.width,height:site.height,terrain,blocked:Array(site.height).fill('0'.repeat(site.width))}};
    const pinned=bindPresentation(region);
    region.presentationProfile=pinned.profileId;
    region.presentationTextures=Object.fromEntries(pinned.assets.map(asset=>[asset.id,presentationKey(asset)]));
    world.catalog=new RegionCatalog({...world.catalog.all,[region.id]:region},world.catalog.connections);
    Object.assign(world.state.player,{region:region.id,x:Math.floor(site.width/2),y:site.height-3});
    scene.showRegion();
    return {groves:site.props.filter(p=>grovePieces(p.kind)).map(p=>p.kind),
      texture:scene.plants.get('clerk').texture.key,region:region.name};
  });
  assert.ok(result.sampleScene.groves.length);
  assert.match(result.sampleScene.texture,/^shared\/npcs\/1\//);
  await page.locator('canvas').screenshot({path:fileURLToPath(new URL('generated-wagon-art-probe.png',output))});
  assert.deepEqual(errors,[]);
  await writeFile(new URL('whitebriar-presentation-probe.json',output),JSON.stringify(result,null,2)+'\n');
  console.log('白棘村实机场景：精灵、肖像、角色位置、树根与树冠遮挡通过浏览器检查。');
} finally {
  await browser?.close();
  await server.close();
}
