import {RegionCatalog,passagePort,type Place,type Region} from './regions';
import {riverWorkSites,type WaterDay} from '../../src/contracts/water-day';
import type {Connection} from '../../src/contracts/connections';
import {riverPeople} from './people';
export {riverPeople};

export const river = {
  elder:'seed/town/elder', merchant:'seed/town/merchant', miller:'seed/river/miller', grower:'seed/river/grower',
  ...riverWorkSites, ruler:'seed/river/ruler',
  log:'seed/woods/timber', silt:'seed/woods/silt', survey:'seed/woods/ridge',
  woodsHigh:'seed/woods/high-ruts',woodsLow:'seed/woods/tow-marks',roadHigh:'seed/road/high-ruts',roadLow:'seed/road/tow-marks',
  oldCanal:'seed/link/old-canal', ridgePath:'seed/link/north-ridge'
} as const;
export const riverPorts = {
  forest:passagePort('seed/port/forest-bank','woods',{x:33,y:12},{x:32,y:12},'right'),
  road:passagePort('seed/port/road-bank','road',{x:33,y:13},{x:32,y:13},'right'),
  forestRidge:passagePort('seed/port/forest-ridge','woods',{x:24,y:0},{x:24,y:1},'up'),
  roadRidge:passagePort('seed/port/road-ridge','road',{x:28,y:0},{x:28,y:1},'up'),
  forestBranch:passagePort('seed/port/forest-branch','woods',{x:20,y:0},{x:20,y:1},'up'),
  roadBranch:passagePort('seed/port/road-branch','road',{x:32,y:0},{x:32,y:1},'up')
} as const;
const ids=new Set<string>(Object.values(river).filter(id=>id!==river.elder && !id.startsWith('seed/link/')));
const prop=(id:string,x:number,y:number,name:string,sprite:Place['sprite'],text:string):Place=>({id,x,y,name,sprite,text,kind:'sign'});
const highRuts=(id:string,x:number,y:number):Place=>({...prop(id,x,y,'碎石上的浅辙','high-ruts','两条窄印越过晒白的碎石，朝山口拐去。车轮旁还留着驮兽的蹄窝。'),walkThrough:true});
const towMarks=(id:string,x:number,y:number):Place=>({...prop(id,x,y,'低岸的拖痕','tow-marks','泥槽只在一侧磨得发亮，桩眼里夹着几丝麻。另一道印到桩脚就折了回来。'),walkThrough:true});
function person(id:keyof typeof riverPeople,x:number,y:number,text:string):Place {
  const p=riverPeople[id]; return {id,x,y,name:p.name,kind:id===river.merchant?'merchant':'speaker',appearance:p.appearance,occupation:p.occupation,text};
}
export function canalOpen(d:WaterDay) {
  // Earlier saves recorded the ridge discovery as a right to use the eastern exit.
  const known = d.clues['north-track'];
  return d.allocation==='mill' || d.bridge || Boolean(known && !known.placeId);
}
export function waterCatalog(previous:RegionCatalog,d:WaterDay):RegionCatalog {
  const all={...previous.all};
  const places:Record<string,Place[]>={
    town:[
      prop(river.gate,13,9,'三槽分水闸','sluice','一根闸杆带着两扇木门。西槽通水磨，东槽灌药床，中槽让水照常流过。'),
      prop(river.ruler,11,11,'井渠水尺','watermark','旧刻线刻在朝磨坊的一面，红泥沾在背面。'),
      prop(river.mill,12,8,'河岸水磨','millwheel',d.allocation==='mill'?'轮斗带起水，磨盘开始转了。':'石磨停着，槽里还有昨天的麦壳。')],
    woods:[
      person(river.grower,12,13,'我守着两畦苗。看水要看泥贴在叶背还是叶面。'),
      prop(river.bed,13,13,'药苗畦','seedbed',d.allocation==='nursery'?'水漫到细根，叶子重新挺了起来。':'叶子微卷，畦沟里积着细灰。'),
      prop(river.silt,20,9,'旧渠弯的水痕','watermark','石缝卡着一撮麦壳，泥面有一圈旧水线。'),
      prop(river.survey,22,5,'北坡界桩','watermark','桩东北的碎石上有两行浅印，西南靠渠处有一道深痕。'),
      highRuts(river.woodsHigh,24,3),towMarks(river.woodsLow,20,10)],
    road:[prop(river.freight,20,15,'北驿货台','crate','货担分成麦、药两栏。一张旧签压在绳结里。'),
      highRuts(river.roadHigh,28,3),towMarks(river.roadLow,26,9)]
  };
  places[d.millerAt].push(person(river.miller,d.millerAt==='town'?14:21,d.millerAt==='town'?9:14,
    d.millerAt==='town'?'昨夜轮斗空转，我把木楔留在渠边了。':'那担新粮是我押来的。木斗上还有磨石擦的白印。'));
  places[d.merchantAt].push(person(river.merchant,d.merchantAt==='town'?26:22,d.merchantAt==='town'?15:15,
    d.merchantAt==='town'?'米斗在这头，草药在那头。我下一趟往北驿送货。':'担子到了北驿，咱们按货单上的实数换。'));
  if (!d.bridge) places.woods.push(prop(river.log,d.log.x,d.log.y,'带绳的杉木','timber','木身上还留着套绳。站在一侧，可以把它向另一侧推一格。'));
  else places.woods.push({...prop(river.log,18,11,'杉木桥的绳桩','watermark','原先套在杉木上的绳索系在桥头。杉木已经搭稳，可以从这里过渠。'),walkThrough:true});
  const surfaces:Record<string,NonNullable<Region['surfaces']>>={
    town:[{x:10,y:8,w:2,h:1,surface:d.allocation==='mill'?'water':'sand'}],
    woods:[...(d.bridge ? [{x:19,y:12,w:1,h:1,surface:'bridge' as const}] : []),
      {x:19,y:9,w:1,h:8,surface:d.allocation==='mill'?'sand':'water'}],road:[]};
  for (const regionId of ['town','woods','road']) {
    const r=all[regionId];
    const ports=regionId==='woods'?[riverPorts.forestBranch]:regionId==='road'?[riverPorts.roadBranch]:
      [passagePort('seed/port/town-lane','town',{x:25,y:20},{x:25,y:19},'down')];
    all[regionId]={...r,surfaceKey:[regionId,d.allocation,d.bridge].join('-'),surfaces:surfaces[regionId],ports,
      places:[...r.places.filter(p=>!ids.has(p.id)),...places[regionId]]};
  }
  const canal:Connection={id:river.oldCanal,name:'旧渠',ends:[riverPorts.forest,riverPorts.road],bidirectional:true,
    open:canalOpen(d),condition:'渠底退水，或用杉木搭桥',sourceHash:'seed',mode:'walk'};
  const ridge:Connection={id:river.ridgePath,name:'北坡',ends:[riverPorts.forestRidge,riverPorts.roadRidge],bidirectional:true,
    open:!!d.clues['north-track'],condition:'到界桩东北或望台正北，在碎石浅辙旁核对水线或货签',sourceHash:'seed',mode:'walk'};
  return new RegionCatalog(all,previous.connections).withConnection(canal).withConnection(ridge);
}
