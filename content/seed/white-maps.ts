import { blocks, passagePort, RegionCatalog, type Place, type Region } from './regions';
import { whitePlaceNames } from '../../src/world/white-place-names';
import {caches} from '../../src/contracts/bridge-run';
import {revealVale,trailMarker} from './moon-vale';
import { villageClear, white, type WhiteOpening } from '../../src/contracts/whitebriar';
import type { Persona } from '../../src/contracts/people';
import {rowanLocation,rowanTraining,rowanVillage,rowanWall} from '../../src/world/abilities';

export type WhiteRegionId = 'whitebriar' | 'banner-pass';
export const whiteStart = {x: 8, y: 12};
export const whiteId = (name: string) => 'seed/white/' + name;

const place = (kind: Place['kind'], id: string, name: string, x: number, y: number): Place =>
  ({kind, id: whiteId(id), name, x, y});

const villageRoad = 'seed/link/whitebriar-banner-pass';
export const bellRopeTile={x:16,y:9};
export const passSignalTile={x:12,y:10};
export const passScreenTile={x:16,y:11};
export const passLedges={north:4,south:17};
export const passGateTile={x:25,y:12};
const ivyPersona:Persona={appearanceId:'ivy',occupation:'引路人',
  want:'帮旅人问清第一站的打算，让他们带着合适的路引出发。',
  knowledge:'熟悉木桥村、断旗关和旧王通行印。关外没走过的路，要向见过的人打听。',
  voice:'先问到了想做什么，再用旅人的话核对。遇到没走过的路，会直说。',relationships:[white.rowan,white.mara]};
const rowanPersona:Persona={appearanceId:'rowan',occupation:'守卫',
  want:'让商车和旅人平安过关。自己受了伤，也想找件力所能及的事。',
  knowledge:'熟悉断旗关的旧规矩、城墙登梯和背风的墙脚。',
  voice:'先点明眼前的危险，接着说个能做到的动作。旅人留药自用时也照常提醒。',relationships:[white.ivy,white.mara]};
const maraPersona:Persona={appearanceId:'mara',occupation:'旅店掌柜',
  want:'护住店里的人，也想照顾等着这一炉面包的邻居和老驿站。',
  knowledge:'知道旅店的粮食、账本和订货情况。关外的消息靠车夫和住店客人带回来。',
  voice:'爱用手边的东西说事。关心人时直截了当，忙完也会打趣一句。',relationships:[white.ivy,white.rowan]};
const rowan:Place={...place('speaker','rowan','守卫洛安',rowanVillage.x,rowanVillage.y),appearance:'rowan',homeRegion:white.village,persona:rowanPersona};
const ivy:Place={...place('speaker','ivy','引路人伊芙',14,10),appearance:'ivy',homeRegion:white.village,persona:ivyPersona};
const ivyAtRoad:Place={...ivy,x:17,y:10};
const ivyWaymark={...place('sign','ivy-waymark','伊芙的路牌',18,10),walkThrough:true};
const breadRest={...place('sign','bread-rest','旅店门边的长凳',5,10),walkThrough:true};
const passScreen:Place={...place('sign','pass-screen','路心的挡板',passScreenTile.x,passScreenTile.y),walkThrough:true};
const neighbor:Place={...place('speaker','bread-neighbor','邻居阿禾',6,11),appearance:'braid',occupation:'替邻里缝补'};
const guest:Place={...place('speaker','bread-guest','领面包的人',9,11),appearance:'merchant'};
const receiver:Place={...place('speaker','post-receiver','老驿站的修屋匠',24,9),appearance:'headcloth'};
const trail={...place('sign','village-trail','桥下的旧路桩',5,13),walkThrough:true};
const postTag={...place('sign','post-tag','驿站的旧货签',19,14),walkThrough:true};
const rowanNote={...place('sign','rowan-note','洛安的巡关笔记',15,8),walkThrough:true};
const saddle={...place('sign','saddle','粮仓前的驮架',10,15),walkThrough:true};
const boat={...place('sign','boat','木桥下的小艇',3,14),walkThrough:true};
const toby:Place={...place('speaker','toby','送面包的托比',4,12),appearance:'red-satchel',occupation:'旅店的送货人'};
const watchSignals={...place('sign','watch-signals','旧号台',21,14),walkThrough:true};
const basketCarrier:Place={...place('speaker','watch-first-arrival','背篓人',19,15),walkThrough:true,
  appearance:'reed-cape',occupation:'背货的山民',text:'我在石棚等了一夜。看见回号，才敢把背篓背过门。'};
const herbDriver:Place={...place('speaker','watch-second-arrival','赶药车的人',21,15),walkThrough:true,
  appearance:'red-satchel',occupation:'送药的车夫',text:'药都卸在墙根了。给你的那株，留着路上用吧。'};
const storyPlaces=new Set<string>([white.rowan,white.ivy,white.ivyWaymark,white.breadRest,white.passScreen,
  white.breadNeighbor,white.breadGuest,white.postReceiver,white.villageTrail,white.postTag,white.rowanNote,
  white.boat,white.toby,...caches.map(c=>c.id),white.saddle,white.watchSignals,white.watchFirstArrival,white.watchSecondArrival,trailMarker.id]);
export const whiteNewFooting=(region:string,x:number,y:number)=>
  (region===white.village?[neighbor,guest,receiver,ivyAtRoad,toby]:region===white.pass?[rowanWall,rowanTraining]:[])
    .some(p=>p.x===x && p.y===y);
const width = 30, height = 20;
// Positions are measured at the foot of each sprite. The beds stay low enough to step over.
export const villageYard = [
  {kind:'inn',x:7.5,y:9.5,map:{name:'旅店',x:4,y:6,w:8,h:4}},
  {kind:'watch',x:16,y:7.35,map:{name:'瞭望楼',x:14,y:5,w:5,h:3}},
  {kind:'granary',x:7,y:18.2,map:{name:'粮仓',x:5,y:17,w:5,h:2}},
  {kind:'coop',x:19,y:17,map:{x:19,y:17,w:1,h:1}},
  {kind:'fence',x:17,y:17,map:{x:16,y:17,w:2,h:1}},
  {kind:'fence',x:21,y:17,map:{x:20,y:17,w:2,h:1}},
  {kind:'beds',x:11.8,y:15.9},{kind:'beds',x:13.9,y:15.9},{kind:'beds',x:24.3,y:8},
] satisfies readonly {kind:'inn'|'watch'|'granary'|'coop'|'fence'|'beds';x:number;y:number;
  map?:{x:number;y:number;w:number;h:number;name?:string}}[];
const villageScenery:Region['props']=[
  // Bridge entry.
  {kind:'entry-grove',x:8,y:3,variant:0},
  {kind:'roadside-grove',x:1,y:8,variant:0},
  {kind:'verge',x:4,y:10,variant:0},
  {kind:'verge',x:4,y:14,variant:2},
  // Inn courtyard and granary.
  {kind:'lantern',x:6,y:10,variant:0},
  {kind:'bench',x:4,y:10,variant:0},
  {kind:'barrel',x:9,y:17,variant:0},
  {kind:'crate',x:10,y:17,variant:0},
  // Waystation.
  {kind:'shelter-grove',x:20,y:5,variant:0},
  {kind:'oak',x:12,y:8,variant:0},
  {kind:'waypost',x:16,y:9,variant:1},
  {kind:'bench',x:12,y:10,variant:0},
  {kind:'verge',x:13,y:8,variant:2},
  {kind:'verge',x:15,y:9,variant:0},
  {kind:'verge',x:17,y:10,variant:1},
  // Cart and the east road. The approach stays open across rows 12 and 13.
  {kind:'waypost',x:27,y:11,variant:1},
  {kind:'broken-banner',x:28,y:8,variant:0},
  {kind:'rock',x:28,y:15,variant:1},
  {kind:'roadside-grove',x:26,y:18,variant:0},
  {kind:'verge',x:26,y:10,variant:1},
  {kind:'verge',x:27,y:14,variant:0},
  {kind:'verge',x:23,y:14,variant:2},
];
const passScenery:Region['props']=[
  {kind:'wall-fragment',x:6,y:3,variant:0},
  {kind:'wall-fragment',x:12,y:3,variant:0},
  {kind:'broken-banner',x:20,y:3,variant:0},
  {kind:'wall-fragment',x:24,y:7,variant:0},
  {kind:'sparring-post',x:23,y:10,variant:0},
  {kind:'wall-fragment',x:24,y:15,variant:0},
  {kind:'wall-fragment',x:7,y:18,variant:0},
  {kind:'wall-fragment',x:18,y:19,variant:0},
  {kind:'verge',x:4,y:10,variant:0},
  {kind:'verge',x:8,y:15,variant:0},
];
const yardBlocks=(x:number,y:number,building:boolean)=>villageYard.some(({map})=>map && !!map.name===building &&
  x>=map.x && x<map.x+map.w && y>=map.y && y<map.y+map.h);
export const villageObstacle=(x:number,y:number)=>yardBlocks(x,y,false) || villageScenery.some(prop=>blocks(prop,{x,y}));
function mapGrid(pass: boolean): NonNullable<Region['grid']> {
  const terrain: string[] = [], blocked: string[] = [];
  for (let y = 0; y < height; y++) {
    let ground = '', collision = '';
    for (let x = 0; x < width; x++) {
      const river = 2 + Math.round(Math.sin(y / 3));
      const bridge = y >= 11 && y <= 13;
      const stream = !pass && (x === river || x === river + 1);
      const courtyard = x >= 11 && x <= 22 && y >= 8 && y <= 16;
      const cliff = pass && (y < passLedges.north || y > passLedges.south || (x >= 23 && !bridge));
      const trail = bridge || (!pass && ((x >= 5 && x <= 10 && y >= 9 && y <= 11) ||
        (x >= 14 && x <= 17 && y >= 8 && y <= 12) ||
        (x >= 9 && x <= 11 && y >= 14 && y <= 16) ||
        (x >= 21 && x <= 24 && y >= 9 && y <= 11)));
      ground += stream ? (bridge ? 'b' : 'w') : trail || (pass && courtyard) ? (pass ? 'c' : 'p') : 'g';
      const edge = (x === 0 && (!pass || y !== 12)) || (x === width - 1 && (pass || y !== 12)) ||
        y === 0 || y === height - 1 || (pass && x === 23 && bridge);
      collision += edge || cliff || !pass && (yardBlocks(x,y,true) || villageObstacle(x,y)) ? '1' : '0';
    }
    terrain.push(ground);
    blocked.push(collision);
  }
  return {width, height, terrain, blocked};
}

export const whiteMaps: Record<WhiteRegionId, Region> = {
  whitebriar: {
    id: 'whitebriar', name: whitePlaceNames.village, english: 'WHITEBRIAR', seed: 93,
    note: '边境驿站。沿车辙向东，就是断旗关。',
    paths: [], props: villageScenery, grid: mapGrid(false),
    places: [
      {...place('speaker', 'mara', '旅店掌柜玛菈', 7, 11),appearance:'mara',homeRegion:white.village,persona:maraPersona},
      ivy,
      rowan,
      {...place('sign','bread-shelf','旅店门边的面包架',10,10),walkThrough:true},
      {...place('sign','bread-sack','落在路边的面包袋',16,11),walkThrough:true},
      {...place('sign','rope-trace','瞭望楼下的旧绳',17,8),walkThrough:true},
      place('sign', 'wagon', '商队马车', 23, 10)
    ],
    exits: [{x: 29, y: 12, to: 'banner-pass', arrival: {x: 2, y: 12}, direction: 'right', connectionId: villageRoad}]
  },
  'banner-pass': {
    id: 'banner-pass', name: whitePlaceNames.pass, english: 'BANNER PASS', seed: 141,
    note: '旧王道从两面石崖间穿过。路尽头还有一座封闭的城门。',
    paths: [], props: passScenery, grid: mapGrid(true),
    places: [
      place('sign', 'inscription', '残破的军令碑', 8, 10),
      place('sign', 'seal', '墙脚的小匣', 11, 14),
      place('sign', 'gate', '出关', passGateTile.x, passGateTile.y),
      {...place('sign','pass-crank','关道绞盘',12,12),walkThrough:true},
      {...place('sign','pass-signal','验印铃',passSignalTile.x,passSignalTile.y),walkThrough:true},
      passScreen,
      {...place('sign','bell-rope','侧墙上的铃绳',bellRopeTile.x,bellRopeTile.y),walkThrough:true}
    ],
    exits: [{x: 0, y: 12, to: 'whitebriar', arrival: {x: 27, y: 12}, direction: 'left', connectionId: villageRoad}]
  }
};

export function openBannerPass(region: Region): Region {
  if (region.id !== 'banner-pass' || !region.grid) return region;
  const blocked = region.grid.blocked.map((row, y) => y >= 11 && y <= 13 ? row.slice(0, 23) + '0' + row.slice(24) : row);
  return {...region, grid: {...region.grid, blocked}};
}

export const whiteRegions: Record<string, Region> = whiteMaps;
export function syncWhitePlaces(catalog:RegionCatalog,w:WhiteOpening) {
  if(w.victory && w.vale) catalog=revealVale(catalog,!!w.vale.call);
  const village=catalog.get(white.village),pass=catalog.get(white.pass);
  const training=rowanLocation(w);
  const villagers:Place[]=training.region===white.village?[rowan]:[];
  const passPlaces:Place[]=training.region===white.pass?[{...rowan,...training.tile}]:[];
  const bread=w.breadSack;
  if(w.ivyReturnEvent) villagers.push(ivyAtRoad,ivyWaymark);
  else villagers.push(ivy);
  if(bread?.decision?.to==='village') villagers.push(breadRest);
  const plan=w.passApproach?.plan;
  passPlaces.push({...passScreen,walkThrough:!!w.victory || plan?.kind!=='screen' || !!plan.usedEvent});
  if(w.victory && bread?.decision?.to==='village') {
    villagers.push(neighbor,guest);
    if(bread.followup) villagers.push(trail);
  }
  if(w.victory && bread?.decision?.to==='old-post' && bread.receiptEvent) {
    villagers.push(receiver);
    if(bread.followup) passPlaces.push(postTag);
  }
  if(w.rowanFollowup) passPlaces.push(rowanNote);
  if(villageClear(w)) {
    villagers.push(saddle,boat);
    if(w.bridgeRun?.landings[2]) villagers.push(toby);
    const cache=caches[w.bridgeRun?.finds?.length ?? 0];
    if(w.bridgeRun?.landings[0] && cache) villagers.push({...cache,kind:'sign',walkThrough:true});
  }
  if(w.victory) {
    passPlaces.push(watchSignals,trailMarker);
    if(w.watchSignals?.entryEvent) passPlaces.push(basketCarrier);
    if(w.watchSignals?.deliveryEvent) passPlaces.push(herbDriver);
  }
  const update=(region:Region,additional:Place[])=>{
    const current=region.places.filter(p=>storyPlaces.has(p.id));
    if(current.length===additional.length && current.every(p=>additional.some(q=>
      p.id===q.id && p.x===q.x && p.y===q.y && p.walkThrough===q.walkThrough))) return region;
    return {...region,places:[...region.places.filter(p=>!storyPlaces.has(p.id)),...additional]};
  };
  const nextVillage=update(village,villagers),nextPass=update(pass,passPlaces);
  return nextVillage===village && nextPass===pass?catalog:
    new RegionCatalog({...catalog.all,[white.village]:nextVillage,[white.pass]:nextPass},catalog.connections);
}
export function whiteCatalog(gateOpen: boolean, opening?:WhiteOpening): RegionCatalog {
  const village = whiteMaps.whitebriar;
  const pass = gateOpen ? openBannerPass(whiteMaps['banner-pass']) : whiteMaps['banner-pass'];
  const east = village.exits[0], west = pass.exits[0];
  const catalog=new RegionCatalog({...whiteMaps, [pass.id]: pass}, {
    [villageRoad]: {id: villageRoad, mode: 'walk', sourceHash: 'seed', name: '木桥驿道', condition: '沿村道向东',
      bidirectional: true, open: true, ends: [
        passagePort(villageRoad + '/village', village.id, east, west.arrival, east.direction),
        passagePort(villageRoad + '/pass', pass.id, west, east.arrival, west.direction)
      ]}
  });
  return opening?syncWhitePlaces(catalog,opening):catalog;
}
