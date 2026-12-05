import {cargoKind,consignments,type CargoKind,type CargoPortion,type WaterDay} from '../contracts/water-day';
import type {Item} from '../../content/seed/regions';

export function deliveredCargo(day:WaterDay) {
  return cargoKind.options.flatMap(kind=>{
    const lot=day.shipments[kind];
    return lot?.deliveredBy?[{kind,lot,deliveredBy:lot.deliveredBy}]:[];
  }).sort((a,b)=>Number(a.deliveredBy.split(':').at(-1))-Number(b.deliveredBy.split(':').at(-1)));
}

export function cargoBalance(day:WaterDay,kind:CargoKind) {
  const lot=day.shipments[kind],spec=consignments[kind];
  if(!lot?.deliveredBy) return;
  return '到货 '+lot.quantity+' '+spec.unit+'。'+(lot.remaining===undefined?'旧货单只记了到货数，查不到这担的余量。':
    lot.remaining===0?'这担已兑清。':'本担还余 '+lot.remaining+' '+spec.unit+'。');
}

// Loose goods include the opening stock, incoming purchases and old saves with no per-load records.
// An ordinary sale uses loose goods first, then the oldest recorded load. A named draw never spills over.
export function drawFreight(day:WaterDay,item:Item,amount:number,selected?:CargoKind):CargoPortion[]|undefined {
  const total=item==='grain'?day.stock.northGrain:day.stock.northHerb;
  if(amount>total) return;
  const loads=deliveredCargo(day).flatMap(({kind,lot,deliveredBy})=>
    consignments[kind].item===item && lot.remaining?[{kind,lot,deliveredBy,remaining:lot.remaining}]:[]);
  const portions:CargoPortion[]=[];
  const sources=selected?loads.filter(entry=>entry.kind===selected):loads;
  if(selected && (sources[0]?.remaining ?? 0)<amount) return;
  const loose=selected?0:total-loads.reduce((sum,entry)=>sum+entry.remaining,0);
  let needed=amount-loose;
  for(const {kind,lot,deliveredBy,remaining} of sources) {
    if(needed<=0) break;
    const take=Math.min(needed,remaining);
    lot.remaining=remaining-take;
    portions.push({load:kind,amount:take,deliveredBy});
    needed-=take;
  }
  return portions;
}
