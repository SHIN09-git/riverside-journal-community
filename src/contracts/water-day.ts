import {z} from 'zod';

export const allocation = z.enum(['undecided','mill','nursery']);
export const riverWorkSites={gate:'seed/river/sluice',mill:'seed/river/wheel',bed:'seed/river/seedbed',freight:'seed/road/freight'} as const;
export function serviceWithFlow(site:string,flow?:Allocation) {
  return site===riverWorkSites.freight || site===riverWorkSites.mill && flow==='mill' || site===riverWorkSites.bed && flow==='nursery';
}
export const clue = z.enum(['town-mark','mill-account','nursery-account','silt-mark','cargo-mark','accounts','compared','cargo-route','north-track','tow-knot']);
export const cargoKind = z.enum(['mill','nursery','carriers']);
export type CargoKind=z.infer<typeof cargoKind>;
export const consignments={
  mill:{name:'磨坊粮担',origin:'西槽给磨坊放水后，水磨装出了这担粮。',item:'grain',unit:'份',barter:'barter-grain',amount:2},
  nursery:{name:'苗圃药担',origin:'东槽给苗圃放水后，何青给送往北驿的药扎了签。',item:'herb',unit:'株',barter:'barter-herb',amount:1},
  carriers:{name:'脚夫备用药',origin:'水走中槽时，脚夫从原有的药里分出一包，绕北坡送来。',item:'herb',unit:'株',barter:'barter-herb',amount:1}
} as const;
export const preparedFood = z.enum(['cake','balm']);
export const preparations = {
  cake:{name:'麦饼',material:'grain',count:2,healing:2},
  balm:{name:'药膏',material:'herb',count:1,healing:6}
} as const;
const count = z.number().int().nonnegative();
export const cargoPortion=z.strictObject({load:cargoKind,amount:count.positive(),deliveredBy:z.string().min(1)});
export type CargoPortion=z.infer<typeof cargoPortion>;
const knowledge = z.strictObject({kind:z.enum(['observation','testimony','inference']),region:z.string(),
  placeId:z.string().optional(),eventId:z.string(),note:z.string().min(1).max(180),causes:z.array(z.string()).max(4).optional()});
const shipment = z.strictObject({orderedBy:z.string(),quantity:count.positive(),deliveredBy:z.string().optional(),
  witnessIds:z.array(z.string()).max(2).optional(),remaining:count.optional()});
export const waterDay = z.strictObject({
  source:z.literal('seed'),allocation,allocationEvent:z.string().optional(),deferred:z.boolean(),
  log:z.strictObject({x:count,y:count}),bridge:z.boolean(),bridgeEvent:z.string().min(1).optional(),
  clues:z.partialRecord(clue,knowledge),shipments:z.partialRecord(cargoKind,shipment),
  merchantAt:z.enum(['town','road']),millerAt:z.enum(['town','road']),
  stock:z.strictObject({millGrain:count,nurseryHerb:count,northGrain:count,northHerb:count,northGold:count}),
  townStall:z.strictObject({grain:count,herb:count,gold:count}).optional(),
  exchanges:count,aid:z.partialRecord(z.enum(['mill','nursery']),z.string()),
  declinedAid:z.partialRecord(z.enum(['mill','nursery']),z.string()).optional(),
  provisions:z.strictObject({cake:count,balm:count}).optional()
}).refine(d=>{
  const marked={grain:0,herb:0};
  for(const kind of cargoKind.options) {
    const lot=d.shipments[kind];
    if(lot?.remaining===undefined) continue;
    if(!lot.deliveredBy || lot.remaining>lot.quantity) return false;
    marked[consignments[kind].item]+=lot.remaining;
  }
  return marked.grain<=d.stock.northGrain && marked.herb<=d.stock.northHerb;
},'分担余量超过到货数或北驿实存。');
export type WaterDay = z.infer<typeof waterDay>;
export type Allocation = z.infer<typeof allocation>;
export type WaterClue = z.infer<typeof clue>;
export const waterActions = z.enum(['measure','ask-mill','ask-nursery','inspect-silt','inspect-cargo','compare-silt','compare-cargo','compare-accounts',
  'bake','make-balm','decline-mill','decline-nursery',
  'survey','trace-rope','mill','nursery','undecided','push','tow','reset-log','barter-grain','barter-herb','sell-herb','aid-mill','aid-nursery']);
export type WaterAction = z.infer<typeof waterActions>;
export function newWaterDay(): WaterDay {
  return {source:'seed',allocation:'undecided',deferred:false,log:{x:17,y:12},bridge:false,clues:{},shipments:{},
    merchantAt:'town',millerAt:'town',stock:{millGrain:4,nurseryHerb:4,northGrain:2,northHerb:1,northGold:6},
    townStall:{grain:8,herb:4,gold:18},exchanges:0,aid:{}};
}
