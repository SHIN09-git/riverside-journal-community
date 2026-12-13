// Run the game's native canvas painters in Chromium, including every shipped kit variant.
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
for(const [file,digest] of Object.entries({
  'dust-motes':'1298495e22494d57060b926db7474d5c2a8e2ab321b4e67ae72529291bd76b44',
  'falling-leaves':'52164ea72ca1fc078ce605b6a5e5df1591107cbacb515ba379e2f508872b19dc',
  fireflies:'0f825282d19b50a1a54554e38fb5de4c3ba08271e3b4ec86009da47c29bbf3ae'
})) {
  const bytes=await readFile(new URL('../src/client/assets/ambient/'+file+'.png',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,file);
}
const bundle=await build({stdin:{resolveDir:root,contents:`
import {whiteMaps} from './content/seed/white-maps';
import {valley} from './content/seed/moon-vale';
import {pearTree,lamb,bellPost,shrine,tent} from './src/client/vale-art';
import {sceneKits} from './content/authoring/scene-kits.mjs';
import {siteRecipes} from './src/contracts/scenery';
import {trialKinds,previewTrial} from './src/contracts/field-trial';
import {trailGuestArt} from './src/client/trail-guest';
import {movementDrawing,walkingShop} from './src/client/clockwork-art';
import {patrol,patrolLayouts} from './src/contracts/patrol';
import {patrolBoard} from './src/client/patrol-art';
import {trialArt} from './src/client/trial-art';
import {fieldFrames,workedTool} from './src/client/field-keepsakes';
import {stampArt} from './src/client/atlas-art';
import {wildArt,wildShape} from './src/client/bestiary-art';
import {innCrest} from './src/contracts/whitebriar';
import {pennant,hearthPicture} from './src/client/hearth-art';
import {clueArt} from './src/client/clue-art';
import {tradeFacade,tradeClues,tender} from './src/client/trade-art.ts';
import {paperFlight} from './src/client/trade-winds.ts';
import {matchingArt,craftArt,flyingArt,listeningArt} from './src/client/handwork-art.ts';
import {hornSong} from './src/contracts/handwork.ts';
import {everyRoutineFrame,tideSprites} from './tests/fixtures/routine-frames.mjs';
import {fronts} from './src/contracts/landscape.ts';
import {proscenium,sailMast,openWater} from './src/client/theatre-art';
import {starCard,projectSky,miniSky} from './src/client/star-art';
import {stars,starHint} from './src/contracts/stars';
import {oasisProp,restingCamel} from './src/client/oasis-art';
import {beltLight,lightNight} from './src/client/river-light-art';
import {stringBridge} from './src/client/string-walk-art';
import {windowDrawing} from './src/client/window-art';
import {adventureYard,adventurePerson} from './src/client/adventure-art';
import {localStyle,localPortrait,dressedResident} from './src/client/locals-art';
import house from './src/client/assets/adventure/House_1_Wood_Base_Blue.png';
import people from './src/client/assets/adventure/npcs.png';
import {canalBoat,riverLight,wheel,crystals,traderStall} from './src/client/landmarks';
import {leafTint,seasonHere} from './src/client/seasons';
import {nightGate,battlement} from './src/client/fort-art';
import {headframe,oreBank,pines,mineProp,mossGate} from './src/client/border-art';
import {wallFire} from './src/client/pass-art';
import {guardian,whitePlace,gateArt} from './src/client/white-art';
import {goodsArt} from './src/client/goods-art';
import {landscapeEdge,margin} from './src/client/world-edge';
import {settingFor} from './src/client/landscape-art';
import {villageGround,villageGroundUrl} from './src/client/village-ground';
import {inkCanvas,inks,earth,cutaway} from './src/client/world-ink';
import {weatherAtlas,sheets} from './src/client/weather';
import {paintLand} from './src/contracts/episode';
import {TILE} from './content/seed/regions';
const load=async url=>{const img=new Image();img.src=url;await img.decode();return img;};
function check(ok,label){if(!ok)throw Error(label)}
const colors=new Set(inks);
const read=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
function measure(c,opaque=false) {
  const data=read(c),unique=new Set();
  let pixels=0,hash=2166136261;
  for(let i=0;i<data.length;i+=4) {
    const a=data[i+3];
    if(opaque) check(a===255,'地形出现透明缝隙');
    if(!a) continue;
    const rgb=data[i]*65536+data[i+1]*256+data[i+2];
    check(colors.has(rgb),'越界的画笔 '+rgb.toString(16));
    hash=Math.imul(hash^rgb,16777619);
    unique.add(rgb);pixels++;
  }
  return {colors:unique.size,pixels,hash:hash>>>0};
}
export async function run(){
  check(TILE===16&&earth.length===48&&colors.size===112,'像素规格变化');
  const ground=await load(villageGroundUrl),stats={};
  const guests=new Set();
  for(const kind of ['woodbird','hedgehog']){
    for(let i=0;i<8;i++){
      const sprite=trailGuestArt(kind,i),frame=measure(inkCanvas(sprite));
      check(sprite.width===20 && sprite.height===17 && frame.pixels>75 && frame.colors>=4,'旅伴细节不足 '+kind);
      check(frame.hash===measure(inkCanvas(trailGuestArt(kind,i+8))).hash,'旅伴动作没有循环 '+kind);
      guests.add(frame.hash);
    }
  }
  check(guests.size===4,'旅伴动作缺帧或重复');
  stats.guests=guests.size;
  const maps=[whiteMaps.whitebriar,whiteMaps['banner-pass'],valley];
  for(const kit of Object.values(sceneKits)) for(const [id,scene] of Object.entries(kit.variants)){
    const {width,height,patches,props}=scene,terrain=Array(height).fill(scene.ground.repeat(width));
    for(const patch of patches)paintLand(terrain,patch);
    maps.push({id,name:id==='tide-lanterns'?'灯船夜市':id,seed:2384,grid:{width,height,terrain},props:props.map(([kind,x,y,variant])=>({kind,x,y,variant})),
      episode:{site:{soundscape:scene.soundscape ?? siteRecipes[kit.recipe].soundscape}}});
  }
  for(const region of maps){
    const c=villageGround(region,ground);
    check(c.width===region.grid.width*TILE && c.height===region.grid.height*TILE,region.id);
    const a=measure(c,true),b=measure(villageGround(region,ground),true);
    check(a.hash===b.hash && a.colors>=12,'地表不稳定或层次丢失 '+region.id+' '+JSON.stringify({a,b}));
    const frame=()=>inkCanvas(landscapeEdge(c,region,settingFor(region).light));
    const scene=frame(),edge=measure(scene,true);
    check(edge.hash===measure(frame(),true).hash && scene.width===c.width+margin.x*2 && scene.height===c.height+margin.y*2,
      '外围景色不稳定 '+region.id);
    const inner=read(c),actual=scene.getContext('2d').getImageData(margin.x,margin.y,c.width,c.height).data;
    for(let y=8;y<c.height-8;y++) for(let x=8;x<c.width-8;x++){
      const k=(y*c.width+x)*4;
      check(inner[k]===actual[k] && inner[k+1]===actual[k+1] && inner[k+2]===actual[k+2],'边景覆盖可行走区域 '+region.id);
    }
    stats[region.id]={...a,edge};
  }
  const base=maps.find(r=>r.id==='lantern-ridge');
  const groundHues=new Set([stats[base.id].hash]),canopies=new Set();
  const spruces=pines('entry-grove',1);
  for(const [season,name] of [['autumn','秋灯岭'],['snow','雪松林'],['blossom','桃花谷']]){
    const r={...base,name};
    check(seasonHere(r)===season,'季节错配 '+name);
    const art=measure(villageGround(r,ground),true);
    groundHues.add(art.hash);canopies.add(measure(leafTint(spruces,season,0)).hash);
    check(art.hash===measure(villageGround(r,ground),true).hash,'季节绘制不稳定');
  }
  check(groundHues.size===4 && canopies.size===3,'不同时节的树林不应相同');
  stats.seasons={ground:groundHues.size,canopies:canopies.size};
  for(const [id,s] of Object.entries(sheets)) {
    const src=await load(s.src),atlas=weatherAtlas(src,id),{canvas,width,height}=atlas;
    check(canvas.width%width===0&&canvas.height%height===0&&canvas.width*canvas.height===s.count*width*height,id+' 裁切异常');
    const a=measure(canvas);
    check(a.pixels>s.count,'环境图集不可见 '+id);stats[id]={frames:s.count,...a};
  }
  const yards=new Set();
  for(let id=0;id<patrolLayouts;id++) {
    const moves=[],draw=()=>measure(patrolBoard(patrol(()=>id,moves)));
    const a=draw();
    check(a.colors>=16,'潜行棋盘层次不足');
    yards.add(a.hash);
    while(moves.length<20){
      const v=patrol(()=>id,moves);
      if(v.done)break;
      const before=draw();
      moves.push(v.hint);
      check(draw().hash!==before.hash,'巡灯节拍未刷新');
    }
    check(patrol(()=>id,moves).done,'巡灯阵出口无法打开');
  }
  check(yards.size===patrolLayouts,'巡灯阵重复');
  for(const kind of trialKinds){
    const c=trialArt(kind,0),a=measure(c),b=measure(trialArt(kind,0,[],undefined,true));
    check(a.hash!==b.hash&&a.colors>=5,'器具状态不分明 '+kind);
    const window=cutaway(c,c.width,c.height,[{x:c.width/2,y:c.height/2+10}]);
    const pixels=measure(window).pixels;
    check(pixels>0&&pixels<a.pixels,'透视遮挡异常');
    cutaway(c,c.width,c.height,[],window);
    check(measure(window).hash===a.hash,'移动后未恢复原图');
    const raw=read(c);
    check(read(inkCanvas(c)).every((v,i)=>v===raw[i]),'二次调色漂移');
    const states=new Set();
    for(let i=0;i<fieldFrames;i++) {
      const done=workedTool(kind,i),d=measure(done);
      check(done.width===c.width&&done.height===c.height&&d.pixels>75&&d.colors>=7&&d.hash!==a.hash,'解开后场景失真 '+kind);
      states.add(d.hash);
    }
    check(states.size>=3&&measure(workedTool(kind,0)).hash===measure(workedTool(kind,fieldFrames)).hash,'场景动画错帧 '+kind);
    stats[kind]={...a,finishedFrames:states.size};
  }
  const crests=new Set(innCrest.options.map(key=>measure(pennant(key)).hash));
  check(innCrest.options.length===6&&crests.size===6,'旅店小旗图案重复');
  const nights=new Set(Array.from({length:12},(_,i)=>measure(hearthPicture('wheat',i,true),true).hash));
  check(nights.size===12 && measure(hearthPicture('wheat',12,true)).hash===[...nights][0],'炉边循环错帧');
  check(measure(hearthPicture(undefined,0,true)).hash!==measure(hearthPicture(undefined,0,false)).hash,'栗米没有回来');
  stats.hearth={crests:crests.size,frames:nights.size};
  const charts=new Set();
  for(const f of stars){
    const steps=[],sky={f,steps,spots:f.points.map(p=>({x:p.x*2+4,y:p.y*2+3}))},states=new Set();
    for(let i=0;i<=f.edges.length+1;i++){
      states.add(measure(starCard(f,steps),true).hash);
      if(i<=f.edges.length)steps.push(starHint(f,steps).next);
    }
    check(states.size===f.edges.length+2,'星图上的连线没有随玩家更新 '+f.name);
    check(measure(inkCanvas(projectSky(448,432,sky))).colors>=5 && measure(miniSky(28,27,sky)).colors>=3,'星图丢失 '+f.name);
    charts.add(measure(starCard(f,steps)).hash);
  }
  check(charts.size===stars.length,'不同星图使用同一幅画');
  const slips=[0,1,2],lamps=new Set(slips.map(i=>measure(beltLight(i)).hash));
  const stream=new Set(Array.from({length:24},(_,t)=>measure(lightNight(12,slips,t)).hash));
  const views=new Set(Array.from({length:4},(_,n)=>measure(lightNight(12,slips.slice(0,n))).hash));
  check(views.size===4 && lamps.size===3 && stream.size===24 && measure(lightNight(12,slips,24)).hash===[...stream][0],'三盏归灯状态、河面动画或随身灯图案重复');
  stats.lights={frames:stream.size,colors:lamps.size};
  check(wildShape('guard','旧甲卫')==='sentinel' && wildShape('mark','散落的旧盾灵')==='buckler','怪物与故事错配');
  for(const kind of ['ram','crab','glasswing','fox','sentinel','buckler']) {
    const frames=new Set();
    for(const pose of ['idle','windup','dazed',...(kind==='crab'?[]:['rest'])]) for(let i=0;i<4;i++) for(const dir of ['left','right','down','up']){
      const c=wildArt(kind,i,pose,dir),m=measure(c);
      check(m.colors>=7 && m.pixels>=80 && c.width===32 && c.height===32,'敌人缺帧 '+kind);
      frames.add(m.hash);
    }
    check(frames.size>=4,'敌人状态没有变化 '+kind);
    if(kind==='sentinel'||kind==='buckler'){
      const poses=['idle','windup',...(kind==='sentinel'?['dazed']:[])];
      for(const dir of ['left','right','down','up']){
        const shapes=poses.map(pose=>measure(wildArt(kind,0,pose,dir)).hash);
        check(new Set(shapes).size===shapes.length,'静止模式也必须分清敌人的动作 '+kind+' '+dir);
      }
    }
    stats[kind]={frames:frames.size};
  }
  const icons=new Set();
  for(const clue of ['chest','ledger','rack','sacks','trail','planks','stone','cloth','lantern','rope','sprig','handle','bell','reeds','note','fire','scale',
    'notice','waymark','coffer','well','cauldron','price','gauge','badges','chock','pulley','winch','root','horn','feather','cart','window','frame','playbill','mail','bench','basket','track',...tradeClues]) {
    const a=measure(inkCanvas(clueArt(clue)));
    check(!icons.has(a.hash) && a.pixels>22 && a.colors>=4,'线索重复或不可见 '+clue);
    icons.add(a.hash);
  }
  stats.clues=icons.size;
  const shops=new Set();
  for(const f of fronts) {
    const a=measure(tradeFacade(f));
    check(!shops.has(a.hash) && a.pixels>800 && a.colors>10,'行当建筑重复或缺失 '+f);
    shops.add(a.hash);
  }
  stats.facades=shops.size;
  check(measure(tender()).pixels>=165,'引港小艇缺失');
  const flights=new Set();
  for(let i=0;i<12;i++)for(const blue of [true,false])flights.add(measure(paperFlight(i,blue)).hash);
  check(flights.size>=18,'放飞帧重复');
  const prints=new Set(),study=c=>{
    const a=measure(c,true);
    check(c.width===192 && c.height===80 && a.colors>=17 && !prints.has(a.hash),'互动近景重复或颜色不足 '+prints.size+' '+a.colors);
    prints.add(a.hash);
  };
  for(let i=-1;i<7;i++)study(matchingArt({kind:'join',slot:6,boot:true},i));
  for(let i=0;i<4;i++)study(craftArt(i,true));
  study(craftArt(3,false));
  for(let i=0;i<=6;i++)study(flyingArt(73,true,{step:i,offset:0,drift:0,clock:0}));
  const hornsAtSea={kind:'listen',action:'turn',beats:0,tracks:[{side:'west',voices:['short','short','long'],soft:1},{side:'west',voices:['short','long']}]};
  for(const index of [0,1])for(const elapsed of [155,650,1350])study(listeningArt(hornsAtSea,{index,seen:0,clock:0,marks:hornSong(hornsAtSea,index),elapsed}));
  everyRoutineFrame((id,c)=>{
    try{study(c);}catch(e){throw Error(id+' '+e.message);}
  });
  const poses=new Map();
  tideSprites((id,c)=>{
    const a=measure(c),k=id.slice(0,id.lastIndexOf('/'));
    check(a.pixels>=95 && a.colors>=6,'水岸角色缺帧 '+id);
    if(k==='cutter'){check(a.pixels>=470,'泊船缺失');return;}
    if(!poses.has(k))poses.set(k,new Set());
    poses.get(k).add(a.hash);
  });
  for(const [key,unique]of poses)check(unique.size>=2,'水岸动作没有变化 '+key);
  stats.handwork=prints.size;
  stats.tide=Object.fromEntries([...poses].map(([k,v])=>[k,v.size]));
  const curtain=measure(proscenium(9*16));
  check(curtain.colors>15 && curtain.pixels>4700 && measure(sailMast()).pixels>1000 && measure(openWater(),true).colors>=4,'幕布或白帆损坏');
  const knocks=new Set();
  for(const [theatre,rail] of [[true,false],[false,false],[false,true]])for(const bird of [true,false])for(const beat of [0,1,2,3]){
    const c=windowDrawing({theatre,rail,bird,pauseFirst:true},{beat,tap:false,frame:0,done:beat===3});
    const art=measure(c,true);
    check(art.colors>=16 && !knocks.has(art.hash),'敲窗灯号或演出布景缺失 '+JSON.stringify({theatre,rail,bird,beat,art}));
    knocks.add(art.hash);
  }
  for(const beat of [0,1,2,3]){
    const art=measure(windowDrawing({well:true,theatre:false,bird:false,pauseFirst:true},{beat,tap:false,frame:0,done:beat===3}),true);
    check(art.colors>=16 && !knocks.has(art.hash),'井沿灯号没有变化 '+beat);
    knocks.add(art.hash);
  }
  const camel=new Set();
  for(const f of [0,1,2]){
    const c=restingCamel(f),art=measure(c);
    check(c.width===44 && c.height===32 && art.pixels>300 && art.colors>=10 && !camel.has(art.hash),'骆驼呼吸和眨眼帧错误 '+f);
    camel.add(art.hash);
  }
  stats.camelFrames=camel.size;
  const bridgeKeys=new Set();
  for(let i=0;i<5;i++){
    const c=stringBridge([i],i,0,1,0),art=measure(c,true);
    check(c.width===160 && c.height===64 && art.colors>=16,'走弦画板损坏 '+JSON.stringify(art));
    bridgeKeys.add(art.hash);
  }
  check(bridgeKeys.size===5,'五弦的落脚点必须各不相同');
  stats.stage={curtain,signals:knocks.size,strings:bridgeKeys.size};
  let desertFrames=0;
  for(const id of ['ruin','rock','well','log','barrel','oak','pine','roadside-grove','verge','entry-grove','shelter-grove'])for(let i=0;i<4;i++){
    const art=oasisProp(id,i);
    check(art.width%2===0 && measure(art).colors>=6,'绿洲布景没有对齐整像素或少了层次 '+id);
    desertFrames++;
  }
  stats.desertFrames=desertFrames;
  const symbols=new Set();
  for(const kind of ['village','fort','wood','quarry','oasis','vale','court','road','mill','quay','post','kite','pilot','glass','chapel','belfry','bakery','reef','rink']) {
    const stamp=stampArt(kind),a=measure(stamp),data=read(stamp);
    for(let i=0;i<data.length;i+=4) if(data[i+3]) {
      const [r,g,b]=data.subarray(i,i+3);
      check(g<=r||g-r<=(b-r)*.60,'地图图章不应带回草木色 '+kind);
    }
    check(a.pixels>280 && a.colors>=7 && !symbols.has(a.hash),'地图图案重复或缺失 '+kind);
    symbols.add(a.hash);
  }
  stats.chartSymbols=symbols.size;
  const wall=await load(house),npcs=await load(people),portraits=new Set(),residents=new Set();
  const shop=measure(walkingShop(adventureYard(()=>wall,'inn',0)));
  check(shop.pixels>2250 && shop.colors>=13,'发条工坊缺少墙面或齿轮');
  const cranks=new Set();
  for(let i=0;i<36;i++)cranks.add(measure(movementDrawing(previewTrial('clockwork',31,[]),i),true).hash);
  check(cranks.size>=12,'发条演示停止转动');
  for(const kind of ['inn','watch','granary','mill']){
    const image=adventureYard(()=>wall,kind,0),a=measure(inkCanvas(image));
    check(a.pixels>2500 && a.colors>=13 && !icons.has(a.hash),'村庄建筑损坏 '+kind);
    icons.add(a.hash);
  }
  for(const [name,id] of [['护林人榆伯','elder'],['退休邮差芦婆婆','elder'],['灯摊老板琳妲','merchant'],
      ['风筝匠竹青','braid'],['引港员小满','reed-cape'],['小丑豆帽','headcloth'],['琴师芦青','braid'],['老船长柏叔','ferryman'],['绘窗人阿绫','braid'],['玩具木匠陶叔','elder'],
      ['送盐人丰叔','merchant'],['看轨人小岚','braid'],['代班邮差阿梅','red-satchel'],['矿坑领班陶婶','headcloth'],
      ['船工路安','ferryman'],['草药姑娘','braid'],['说书人谢霖','headcloth'],['守卫队长','ferryman']]) {
    const style=localStyle({name},id),face=localPortrait(style),a=measure(face);
    check(face.width===48 && face.height===48 && a.pixels>600 && a.colors>9 && !portraits.has(a.hash),'肖像缺失或重复 '+name);
    portraits.add(a.hash);
    const basic=adventurePerson(npcs,id);
    for(const pose of [0,1,2]){
      const c=dressedResident(basic,style,pose),frame=measure(c);
      check(c.width===20 && c.height===26 && frame.pixels>97 && frame.colors>=7 && !residents.has(frame.hash),
        '街上角色缺帧或重复 '+name+' '+pose);
      residents.add(frame.hash);
    }
  }
  stats.residents={faces:portraits.size,frames:residents.size};
  for(let id=0;id<4;id++) {
    const hall=nightGate(id),a=measure(hall),b=measure(battlement(id,id));
    check(a.colors>=15 && b.colors>=6 && hall.getContext('2d').getImageData(32,62,1,1).data[3]===0,'关隘门洞应可通行');
  }
  const keep=new Set();
  for(const art of [gateArt(false),gateArt(true),guardian(true,'windup',false,0),guardian(true,'kneel',true,0),
    guardian(true,'impact',true,0),whitePlace('watch-signals',false,true),whitePlace('watch-signals',false,false),
    whitePlace('pass-signal',false,false),whitePlace('pass-crank',false,false)]){
    const m=measure(inkCanvas(art));
    check(m.pixels>80 && !keep.has(m.hash),'关口机关或大守卫缺帧');
    keep.add(m.hash);
  }
  stats.keep=keep.size;
  const fires=new Set();
  for(const open of [false,true])for(let f=0;f<6;f++){
    const m=measure(wallFire(f,open));
    check(m.pixels>80 && !fires.has(m.hash),'烽火缺帧或开关状态不明显');
    fires.add(m.hash);
  }
  stats.watchFires=fires.size;
  for(const render of [()=>pearTree(true),()=>lamb('seek'),()=>lamb('shield'),()=>bellPost(true,true),()=>bellPost(false,true),tent,()=>shrine(true,4)]){
    const a=measure(render());
    check(a.pixels>75 && a.colors>=6 && !icons.has(a.hash),'旅伴或山谷图形缺失');
    icons.add(a.hash);
  }
  for(const c of [canalBoat(0),wheel(0),wheel(2),crystals(0),traderStall(1),goodsArt('barrel'),goodsArt('crate'),
    canalBoat(2),riverLight(false),riverLight(true),
    headframe(),oreBank(0),oreBank(1,true),mineProp('shelter-grove',1),pines('entry-grove',0),
    ...[0,1,2,3].flatMap(v=>[pines('oak',v),mossGate(v)])]){
    const a=measure(inkCanvas(c));
    check(a.pixels>60 && a.colors>=5 && !icons.has(a.hash),'场景锚点不可见或重复 '+a.hash);
    icons.add(a.hash);
  }
  return stats;
}`},format:'iife',globalName:'TestArt',platform:'browser',write:false,bundle:true,loader:{'.png':'dataurl'}});
const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const results=await page.evaluate(()=>TestArt.run());
  assert.ok(Object.keys(results).length>=14);
  console.log(JSON.stringify(results,null,2));
} finally {await browser.close()}
