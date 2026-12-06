import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// Measure the shipping drawings in Canvas. Keep scene textures out of the browser's QA interface.
const root=fileURLToPath(new URL('../',import.meta.url));
const sampler=await build({stdin:{resolveDir:root,contents:`
import {creatureArt,placeArt} from './src/client/characters.ts';
import {terrainArt} from './src/client/terrain-art.ts';
import {riverArt} from './src/client/river-art.ts';
import {propArt} from './src/client/scenery.ts';
import {iconUrl} from './src/client/icons.ts';
import {appearanceId} from './src/contracts/people.ts';
import {ADVENTURE_PRESENTATION,characterBundles,featuredBundles} from './src/contracts/assets.ts';
import {propKinds} from './src/contracts/scenery.ts';
import {fixtureFrame,fixturePassable,fixtureSheet,fixtureStates} from './src/contracts/site-fixtures.ts';
import {blocks,seedCatalog} from './content/seed/regions.ts';
import {waterCatalog} from './content/seed/water-day.ts';
import {newWaterDay} from './src/contracts/water-day.ts';
import {villageGround,villageGroundUrl} from './src/client/village-ground.ts';
import {peopleSheetUrl,propsSheetUrl,villageSheetUrl,villagePerson,villageProp,villagePlace} from './src/client/village-sprites.ts';
import {whiteMaps} from './content/seed/white-maps.ts';
import { guardian, gateArt, whitePlace, whiteScenery, loadedBreadCrate, whiteTerrain, whitePortrait } from './src/client/white-art.ts';
import { adventureChest, adventureCreature, adventureGather, adventureGatherable, adventurePerson,
  adventurePlayer, adventurePortrait, adventureProp, adventureSoldier, adventureVariants, adventureYard,
  cut, passCliffs, soldierActions } from './src/client/adventure-art.ts';
const samples=[];

const families=[];
function family(purpose,source,collision,states,anchor='脚底中点') {
  const entry={purpose,source,collision,states,anchor,assets:[]};families.push(entry);return entry;
}
function add(group,id,canvas,footprint) {
  const w=canvas.width,h=canvas.height,pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
  let x0=w,y0=h,x1=-1,y1=-1;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(pixels[4*(w*y+x)+3]) {
    x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);
  }
  if(x1<0) throw Error(id+' 完全透明');
  const asset={id,px:[w,h],ink:[x0,y0,x1+1,y1+1],...(footprint && {blocks:footprint})};
  group.assets.push(asset);
  if(group.source.startsWith('Cute Fantasy') || group.source.startsWith('Tiny RPG') ||
      group.purpose==='断旗关专用场景与角色' || group.purpose==='木桥村三位人物的动作与肖像')
    samples.push({id,canvas});
  return asset;
}
async function decode(url) {
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
  canvas.getContext('2d').drawImage(img,0,0);return canvas;
}
export async function catalog(bitmaps) {
  const fixtureBitmap=bitmaps.find(x=>x.registration?.id===fixtureSheet);
  if(!fixtureBitmap) throw Error('共享图片清单缺少 '+fixtureSheet);
  const {registration,bytes,sha256}=fixtureBitmap;
  if(bytes!==registration.sizeBytes || sha256!==registration.contentHash)
    throw Error(fixtureBitmap.source+' 与共享图片登记的文件内容不符');
  const [people,props,village,ground]=await Promise.all([peopleSheetUrl,propsSheetUrl,villageSheetUrl,villageGroundUrl].map(decode));
  const shared=new Map(await Promise.all(bitmaps.filter(x=>x.id.startsWith('source/')).map(async x=>[x.id.slice(7),await decode(x.url)])));
  const image=id=>shared.get(id);
  const sheet=image(fixtureSheet);
  if(sheet.width!==registration.width || sheet.height!==registration.height)
    throw Error(fixtureBitmap.source+' 与共享图片登记的尺寸不符');
  const fixtures=family('作者可以摆进新地图的门、粮车、粮架和乐器台',
    registration.file+'，项目原创像素组件。粮架麦穗裁自已登记的 Cute Fantasy Free / Outdoor_Decor_Free.png。源图在 src/client/assets/adventure，合成源在 scripts/site-fixture-art.py。',
    '每件占一格，从相邻格互动。门打开后可以穿过。',
    '门关闭或打开，车空载或装粮，粮架空或有粮，乐器台演奏或休息。演奏曲目 market-reel。触发条件是本段节点和选项，保存实际选择后可重放。',
    '下沿中央 (16,32)，按所在格脚底的纵坐标排序');
  fixtures.registry='src/contracts/site-fixtures.ts';
  fixtures.version=fixtureSheet+'/v'+registration.version+'，'+ADVENTURE_PRESENTATION+'。包清单固定 PNG 版本与 SHA-256。';
  fixtures.licenseRef=registration.licenseRef;
  for(const [kind,states] of Object.entries(fixtureStates)) for(const state of states) {
    const view={kind,state};
    const rect=fixtureFrame(view);
    const [x,y,w,h]=rect;
    if(x<0 || y<0 || w<=0 || h<=0 || x+w>sheet.width || y+h>sheet.height)
      throw Error(kind+'/'+state+' 的裁切超出 '+registration.file);
    const asset=add(fixtures,fixtureSheet+'/'+kind+'/'+state,cut(sheet,rect),fixturePassable(view)?[]:[[0,0]]);
    asset.sourceRect=rect;
  }
  const frameSizes=[...new Set(fixtures.assets.map(({px})=>px.join(' × ')))];
  fixtures.px='图集 '+sheet.width+' × '+sheet.height+'，每帧 '+frameSizes.join('、');
  const scenes=family('Cute Fantasy 地图场景','Cute Fantasy Free · 地形、房屋、树、围栏、桥与场景装饰；项目调色地面','与地图网格一致','村庄、关卡和生成地图共用比例','左上角');
  add(scenes,'adventure/whitebriar',villageGround(whiteMaps.whitebriar,shared.get('ground')));
  add(scenes,'adventure/banner-pass',passCliffs(villageGround(whiteMaps['banner-pass'],shared.get('ground')),image,whiteMaps['banner-pass']));
  const actors=family('冒险角色与半身像','Cute Fantasy Free · Player、Player_Actions 与 Riverside 原创居民','脚下 1 格','玩家 3 个原生方向，左向镜像。居民固定站位。','玩家 (16,25)，采集 (24,33)，白棘三人 (12,24)，旧版居民 (8,24)');
  for(const dir of ['down','right','up','left']) {
    add(actors,'hero/idle/'+dir,adventurePlayer(image('player'),dir,'idle',0));
    for(const action of ['walk','attack']) {
      for(let f=0;f<(action==='walk'?6:4);f++) add(actors,'hero/'+action+'/'+dir+'/'+f,adventurePlayer(image('player'),dir,action,f));
    }
  }
  for(let f=0;f<2;f++) add(actors,'hero/gather/'+f,adventureGather(image('player-actions'),f));
  for(const [skin,bundle] of characterBundles) {
    add(actors,'person/'+skin,adventurePerson(image(bundle.worldSpriteId),skin));
    add(actors,'portrait/'+skin,adventurePortrait(image(bundle.portraitSetId),skin));
  }
  const featured=family('木桥村三位人物的动作与肖像','Riverside 原创 · scripts/opening-pixel-art.py',
    '原地站立，占脚下 1 格','待机两帧、身份动作三帧、左右顾盼各一帧，三种对话表情。','世界帧 (12,24)');
  for(const [skin,bundle] of featuredBundles) {
    for(let index=0;index<bundle.frames.length;index++)
      add(featured,bundle.id+'/world/'+index,adventurePerson(image(bundle.worldSpriteId),skin,bundle,index));
    for(const mood of Object.keys(bundle.expressions))
      add(featured,bundle.id+'/portrait/'+mood,adventurePortrait(image(bundle.portraitSetId),skin,bundle,mood));
  }
  const propsGroup=family('村庄及生成地区景物','Cute Fantasy Free · 室外物件；其余由游戏程序绘制','沿用物件阻挡格','按实际不同像素登记');
  for(const kind of propKinds) {
    const cells=[];
    for(let y=-3;y<=3;y++) for(let x=-3;x<=3;x++) if(blocks({x:0,y:0,kind,variant:0},{x,y})) cells.push([x,y]);
    const seen=new Set();
    for(let v=0;v<adventureVariants(kind);v++) {
      const art=adventureProp(image,kind,v), key=art.toDataURL();
      if(seen.has(key))continue;
      seen.add(key);
      add(propsGroup,'adventure/prop/'+kind+'/'+v,art,cells);
    }
  }
  for(const kind of ['inn','watch','granary','chicken','coop','fence','beds','basket','empty-sack'])
    add(propsGroup,'adventure/yard/'+kind,adventureYard(image,kind,0));
  for(const spent of [false,true]) {
    add(propsGroup,'adventure/chest/'+spent,adventureChest(image,spent));
    for(const kind of ['grain','herb']) add(propsGroup,'adventure/'+kind+'/'+spent,adventureGatherable(image,kind,spent));
  }
  const monsters=family('林地遭遇','Cute Fantasy Free · Slime_Green 与 Skeleton','活体 1 格','史莱姆待机、腾跃。骷髅待机与受击；预警由宿主绘制。','史莱姆 (16,32)，骷髅 (16,25)');
  for(const active of [false,true]) for(let f=0;f<(active?8:4);f++) add(monsters,'slime/'+(active?'jump':'idle')+'/'+f,adventureCreature(image,false,active,f));
  for(const dir of ['down','right','left','up']) {
    for(const f of [0,2,4]) add(monsters,'skeleton/idle/'+dir+'/'+f,adventureCreature(image,true,false,f,dir));
  }
  const soldiers=family('白棘村残甲兵','Tiny RPG Character Asset Pack 01 v2.0 Free Soldier&Orc · 无阴影 Soldier','活体 1 格','横向面向，镜像左向。运行时用命中事件驱动后半段挥刀。','源 (49,60)，裁切后 (24,28)');
  for(const [action,[,count]] of Object.entries(soldierActions)) {
    const seen=new Set();
    for(let f=0;f<count;f++) {
      const art=adventureSoldier(image,action,f,false), key=art.toDataURL();
      if(seen.has(key))continue;
      seen.add(key);
      add(soldiers,'soldier/'+action+'/'+f,art);
    }
  }
  const pass=family('断旗关专用场景与角色','src/client/white-art.ts · 游戏程序绘制','沿用关卡碰撞','关门和开门；重锤、回响与破绽动作');
  for(const open of [false,true])add(pass,'gate/'+open,gateArt(open));
  for(const phase of [false,true]) for(const pose of ['idle','windup','impact','echo','stunned','kneel'])
    add(pass,'warden/'+phase+'/'+pose,guardian(true,pose,phase,0));
  for(const id of ['wagon','inscription','seal','gate','bread-shelf','bell-rope'])add(pass,'opening/'+id,whitePlace(id,false,false));
  add(pass,'opening/bread-crate',loadedBreadCrate());
  add(pass,'opening/flag',whiteScenery.flag());
  const person=family('玩家及居民','src/client/assets/white-village/people.png','脚下 1 格。来访者允许同格。','玩家四向各三帧，居民外观由身份档案指定。');
  for(const dir of ['up','down','left','right']) for(let f=0;f<3;f++) add(person,'hero-'+dir+f,villagePerson(people,'hero',dir,f));
  for(const skin of appearanceId.options) add(person,'person-'+skin,villagePerson(people,skin));
  const foe=family('林地生物和泥蟹','src/client/characters.ts','活体 1 格。掉落可站立。','追击或瞄准。危险格另由场景绘制。');
  for(const behavior of ['pursue','mark']) add(foe,'foe-'+behavior,creatureArt(behavior==='mark'));
  for(const loot of ['herb','grain']) add(foe,'loot-'+loot,placeArt(loot==='herb'?'drop':'grain'));
  const objects=family('采集点和地标','src/client/village-sprites.ts、src/client/characters.ts','固定交互对象占 1 格，开放出口按连接记录通行。','粮、药、木箱各有结算前后两种状态。');
  for(const kind of ['rest','grain','herb','chest','anchor','overlook','sign']) {
    add(objects,'place-'+kind,villagePlace(props,kind,false) ?? placeArt(kind));
    if(['grain','herb','chest'].includes(kind)) add(objects,'place-'+kind+'-spent',villagePlace(props,kind,true));
  }
  const river=family('分水日可操作的实物','src/client/river-art.ts','实物占脚下 1 格。碎石浅辙和泥地拖痕可踩上察看。杉木就位后开放桥格。','分水槽决定闸杆朝向、轮中水色和药苗状态，磨轮通水后另有转动帧。');
  for(const kind of ['sluice','watermark','timber','crate','millwheel','seedbed','high-ruts','tow-marks']) {
    const seen=new Set();
    for(const flow of ['mill','nursery','undecided']) {
      const art=riverArt(kind,flow),key=art.toDataURL();
      if(seen.has(key))continue;
      seen.add(key);
      add(river,'river-'+kind+'-'+flow,art);
    }
  }
  add(river,'river-millwheel-running',riverArt('millwheel','mill',true));
  const scenery=family('树木、建筑和器具','src/client/village-sprites.ts、src/client/scenery.ts','每个种类的所有变体共用该条目的 blocks。','较高的前景挡住人时淡出。');
  for(const kind of ['pine','oak','cottage','lodge','stall','well','fence','rock','barrel','crate','dock','garden','log','ruin','boat','lantern']) {
    const cells=[];
    for(let y=-3;y<=3;y++) for(let x=-3;x<=3;x++) if(blocks({x:0,y:0,kind,variant:0},{x,y})) cells.push([x,y]);
    const seen=new Set();
    for(let v=0;v<4;v++) {
      const art=villageProp(village,props,kind,v) ?? propArt(kind,v), key=art.toDataURL();
      if(seen.has(key)) continue;
      seen.add(key);
      add(scenery,'prop-'+kind+v,art,cells);
    }
  }
  const land=family('白棘村、镇、林地和北路的地面','src/client/village-ground.ts、src/client/terrain-art.ts','水面与有阻挡标记的格子不可走。木桥、浅滩等按当前地图计算。','初始地形和每种分水、架桥组合。','左上角');
  add(land,'white-village-meadow',villageGround(whiteMaps.whitebriar,ground,true));
  for(const r of Object.values(seedCatalog.all)) add(land,'land-'+r.id,terrainArt(r));
  const day=newWaterDay();
  for(const allocation of ['mill','nursery','undecided']) for(const bridge of [false,true]) {
    const catalog=waterCatalog(seedCatalog,{...day,allocation,bridge});
    for(const r of Object.values(catalog.all)) add(land,'land-'+r.surfaceKey,terrainArt(r));
  }
  const icons=family('菜单、背包与状态图标','src/client/icons.ts','无','浅色、深色。已有专色的图标两种模式同色。','图标中央');
  for(const id of ['map','bag','pause','pin','save','book','flag','coin','heart','grain','herb','sword','log','pointer','compass','close','check','fire','leaf','sound','brand','portrait'])
    for(const light of [false,true]) add(icons,'icon/'+id+'/'+(light?'light':'dark'),await decode(iconUrl(id,light)));
  for(const {id,url,purpose,source,anchor} of bitmaps.filter(x=>!x.id.startsWith('source/')))
    add(family(purpose,source,'无','单幅',anchor),id,await decode(url));
  return families;
}
export function preview() {
  document.body.style.cssText='margin:0;background:#f5efdf;color:#2c3836;font:14px system-ui';
  const heading=document.createElement('h1');heading.textContent='无名旅人拒绝终章 · 冒险美术资源';heading.style.padding='14px 25px 0';document.body.append(heading);
  const wrap=document.createElement('main');
  wrap.style.cssText='display:grid;grid-template-columns:repeat(6,1fr);gap:10px;padding:18px';
  for(const {id,canvas} of samples) {
    const card=document.createElement('article'), caption=document.createElement('div'), art=canvas.cloneNode();
    const map=id==='adventure/whitebriar' || id==='adventure/banner-pass';
    if(map) card.style.gridColumn='span 3';
    const size=map?1:Math.min(3,120/Math.max(canvas.width,canvas.height));
    art.getContext('2d').drawImage(canvas,0,0);
    art.style.cssText='image-rendering:pixelated;display:block;margin:auto;width:'+Math.floor(canvas.width*size)+'px;height:'+Math.floor(canvas.height*size)+'px;';
    caption.textContent=id;caption.style.cssText='font:11px monospace;margin-top:6px;overflow-wrap:anywhere';
    card.style.cssText+=';padding:8px;background:#e3d8bc;border:1px solid #bba980;display:flex;flex-direction:column;align-items:center;justify-content:end;min-height:87px';
    card.append(art,caption);wrap.append(card);
  }
  document.body.append(wrap);
}`},bundle:true,format:'iife',globalName:'RiversideArt',platform:'browser',write:false,logLevel:'silent',loader:{'.png':'dataurl'}});
// Generate and verify with the Chromium revision locked by playwright-core.
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:1080,height:750}});
  await page.addScriptTag({content:sampler.outputFiles[0].text});
  const inputs=[['opening/river-dawn','src/client/assets/river-dawn.webp','开屏原画','画面中央','image/webp'],
    ['assets/lantern-line.png','content/packs/north-fair/assets/lantern-line.png','北集灯串','脚底中点','image/png']];
  const approved=JSON.parse(await readFile(new URL('../content/presentation/adventure-v1.json',import.meta.url),'utf8'));
  for(const asset of approved) inputs.push(['source/'+asset.id,'src/client/assets/adventure/'+asset.file,asset.id,'','image/png',asset]);
  inputs.push(['opening/whitebriar-cover','src/client/assets/whitebriar-cover.webp','白棘村开场封面','画面中央','image/webp']);
  const images=await Promise.all(inputs.map(async([id,source,purpose,anchor,type,registration])=>{
    const bytes=await readFile(new URL('../'+source,import.meta.url));
    return {id,source,purpose,anchor,url:'data:'+type+';base64,'+bytes.toString('base64'),
      ...(registration && {registration,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})};
  }));
  const families=await page.evaluate(images=>RiversideArt.catalog(images),images);
  if(process.argv.includes('--preview')) {
    await page.evaluate(()=>RiversideArt.preview());
    await mkdir(new URL('../output/',import.meta.url),{recursive:true});
    await page.screenshot({path:fileURLToPath(new URL('../output/adventure-asset-preview.png',import.meta.url)),fullPage:true});
  }
  const sourceAssets={
    covers:['src/client/assets/whitebriar-cover.webp','src/client/assets/river-dawn.webp'],
    interface:['src/client/assets/ui-frames/SOURCE.txt','src/client/assets/type/OFL.txt'],
    voices:['src/client/assets/ivy-first-stop.mp3'],
    synthesizedAudio:'src/client/audio.ts',
    sampledAudio:{
      source:'https://ci.itch.io/400-sounds-pack',files:'src/client/assets/sfx/',cueRegistry:'content/presentation/sound-v1.json',
      license:'CC0 1.0'
    },
    combatFx:{
      source:'https://nerijs.itch.io/pvfx-foundry',license:'CC0 1.0（素材包 LICENSE.txt 所列导出图集和清单）',
      clipMetadata:'content/presentation/adventure-v1.json'
    },
    approvedBitmapSources:'content/presentation/adventure-v1.json'
  };
  const info={tilePx:16,sourceAssets,units:{px:'宽、高',ink:'非透明像素边界 [左, 上, 右, 下]，不含右、下边线',blocks:'相对脚下的阻挡格 [x,y]'},families,
    dynamic:[{id:'woodland-edge',source:'src/client/scene.ts',px:[96,80],ink:[0,0,96,80],collision:'无',states:'仅在地图外可见'},
      {id:'quest-marker',source:'src/client/scene.ts',px:[11,16],ink:[0,0,11,13],collision:'无',states:'有委托且对象在当前地区时显示'},
      {id:'changed-{regionId}',source:'src/client/village-ground.ts、src/client/terrain-art.ts',px:'地图格数 × 16',ink:'整张地图',collision:'结算后重建的地形',states:'地面发生改变时重绘'},
      {id:'pack/{contentHash}/terrain',source:'内容包内的地区数据及 src/client/village-ground.ts',px:'地图格数 × 16',ink:'整张地图',collision:'已验证地形与阻挡表',states:'只绑定对应内容哈希'},
      {id:'pack/{contentHash}/assets/{file}.png',source:'逐文件核验的内容包 PNG',px:'按 PNG 的宽高',ink:'由文件透明通道决定',collision:'装饰无碰撞',states:'只绑定对应内容哈希'}]};
  const target=new URL('../docs/assets.json',import.meta.url);
  const body=JSON.stringify(info,null,1).replace(/\[\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*(-?\d+)\s*,\s*(-?\d+))?\s*\]/g,(_,a,b,c,d)=>'['+[a,b,c,d].filter(v=>v!==undefined).join(', ')+']')+'\n';
  if(process.argv.includes('--check')) {
    if((await readFile(target,'utf8')).replaceAll('\r\n','\n')!==body) throw Error('素材清单与当前画面不一致');
  } else await writeFile(target,body);
  console.log('Chromium '+browser.version()+' 逐像素核对了 '+families.reduce((n,x)=>n+x.assets.length,0)+' 项素材和状态。');
} finally {await browser.close();}
