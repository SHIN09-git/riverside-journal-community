import type {RegionCatalog} from '../../content/seed/regions';
import {river} from '../../content/seed/water-day';
import type {WorkOption} from '../contracts/field-work';
import type {EventDetail} from '../contracts/observation';
import type {World} from './store';
import {serviceOpen} from './patches';
import {waterLabels} from './water-day';
import {consignments} from '../contracts/water-day';
import {deliveredCargo} from './freight';

const comparisons={
  compared:{at:river.silt,verb:'compare-silt'},'cargo-route':{at:river.freight,verb:'compare-cargo'},
  accounts:{at:river.ruler,verb:'compare-accounts'}
} as const;

export function localWork(s:World,catalog:RegionCatalog) {
  const options:WorkOption[]=[],afterOpening:WorkOption[]=[];
  const add=(at:string,verb:string,label:string)=>options.push({id:at+'#'+verb,label});
  const addService=(at:typeof river.mill|typeof river.bed|typeof river.freight,verb:string,label:string)=>{
    const list=s.edits?.services[at]?.open===false?afterOpening:options;
    list.push({id:at+'#'+verb,label});
  };
  const d=s.waterDay;
  if(d) {
    for(const to of ['mill','nursery','undecided'] as const)
      if(d.allocation!==to || to==='undecided' && !d.deferred) add(river.gate,to,waterLabels[to]);
    for(const [key,{at,verb}] of Object.entries(comparisons))
      if(!d.clues[key as keyof typeof comparisons]) add(at,verb,waterLabels[verb]);
    if(!d.bridge && s.edits?.crossing?.surface!=='water') add(river.log,'bridge',d.clues['tow-knot']?
      '在林地杉木旁推木，或按低岸的绳印从侧面把木头牵入桥位':'从岸上把杉木推到旧渠两岸之间，实际搭成桥');
    for(const [at,verb,side] of [[river.mill,'bake','磨坊'],[river.bed,'make-balm','苗圃']] as const)
      addService(at,verb,waterLabels[verb]+(s.edits?.services[at] || serviceOpen(s,at)?'':'（需先把水分给'+side+'）'));
    for(const [verb,stock,need] of [
      ['barter-grain',d.stock.northGrain,2],['barter-herb',d.stock.northHerb,1],['sell-herb',d.stock.northGold,3]
    ] as const) if(stock>=need) addService(river.freight,verb,waterLabels[verb]);
    for(const {kind,lot} of deliveredCargo(d)) {
      const spec=consignments[kind];
      const total=spec.item==='grain'?d.stock.northGrain:d.stock.northHerb;
      if(total>=spec.amount && (lot.remaining ?? 0)>=spec.amount)
        addService(river.freight,spec.barter+'/'+kind,'按「'+spec.name+'」的货单兑货：'+waterLabels[spec.barter]);
    }
  }
  for(const ref of s.activePackages) {
    const rule=catalog.all[ref.regionId]?.mechanic, state=rule && s.mechanisms?.[rule.moduleId];
    if(!rule || !state || state.suspended) continue;
    for(const c of rule.controls) add(rule.objectId,'adjust/'+c.key,'到机关前确认调整'+c.label);
    for(const g of rule.land) if(!state.crossed?.[g.id] && g.allowed.some(t=>t!=='w'))
      add(rule.objectId,'cross/'+g.id,'走过第 '+(g.x+1)+' 列、第 '+(g.y+1)+' 行的踏脚处，积水时可以先调闸');
  }
  return {available:options,afterOpening};
}

// The original WorldStore event remains the proof, including its exact location, cost and eventId.
export function performedWork(e:EventDetail):string|undefined {
  switch(e.kind) {
    case 'water_allocated': return river.gate+'#'+e.payload.to;
    case 'clues_compared': {
      const key=e.payload.conclusion;
      if(!Object.hasOwn(comparisons,key)) return;
      const c=comparisons[key as keyof typeof comparisons];return c.at+'#'+c.verb;
    }
    case 'timber_moved': return e.payload.bridge?river.log+'#bridge':undefined;
    case 'provisions_made': return e.payload.recipe==='cake'?river.mill+'#bake':river.bed+'#make-balm';
    case 'supplies_exchanged':
      if(e.payload.serviceId!==river.freight) return;
      if(e.payload.selectedLoad) return river.freight+'#'+consignments[e.payload.selectedLoad].barter+'/'+e.payload.selectedLoad;
      return river.freight+'#'+(e.payload.got==='grain'?'barter-grain':e.payload.got==='herb'?'barter-herb':'sell-herb');
    case 'mechanism_adjusted': return e.targetIds[1]+'#adjust/'+e.payload.control;
    case 'mechanism_crossed': return e.targetIds[1]+'#cross/'+e.payload.land;
  }
}
