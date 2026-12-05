import {river,waterCatalog} from '../../content/seed/water-day';
import {dirs,inReach,same,items,ROAD_LOOKOUT,type Item,type Place,type RegionCatalog} from '../../content/seed/regions';
import {consignments,preparations,type CargoKind,type CargoPortion,type WaterAction,type WaterClue,type WaterDay} from '../contracts/water-day';
import type {EventDetail,PlayerEventV2} from '../contracts/observation';
import {appendEvent,eventIdAt} from './events';
import {restoreEdits,serviceOpen} from './patches';
import type {World} from './store';
import {drawFreight} from './freight';

export type WaterResult={text:string;event?:EventDetail;spatial?:boolean};
function hasCargoInTransit(d:WaterDay) {
  return Object.values(d.shipments).some(cargo=>cargo && !cargo.deliveredBy);
}
function plannedCargo(d:WaterDay) {
  const load=d.allocation==='undecided'?'carriers':d.allocation;
  const material=load==='mill'?'millGrain':'nurseryHerb';
  const quantity=Math.min(load==='carriers'?1:3,d.stock[material]);
  if(d.allocationEvent && !d.shipments[load] && quantity) return {load,material,quantity,orderedBy:d.allocationEvent} as const;
}
function shippingPlan(d:WaterDay) {
  const plan=plannedCargo(d);
  if(hasCargoInTransit(d))
    return '先把已经起运的旧货送到北驿。'+(plan?'「'+consignments[plan.load].name+'」等下一趟。':'');
  return '北驿每趟只腾得出一个新货位。'+(plan?
    '这趟先装「'+consignments[plan.load].name+'」，其余留待下趟。到北驿前可改槽换货。':
    !d.allocationEvent?'先选一槽，再到北驿收货。':
    '要送尚未运过的那一担，换槽后再走一趟北驿。');
}
export function stallStock(d:WaterDay,region:string) {
  const s=d.stock;
  return region==='road'?{grain:s.northGrain,herb:s.northHerb,gold:s.northGold}:{...(d.townStall ?? {grain:8,herb:4,gold:18})};
}
export function settleStall(world:World,side:'buy'|'sell',item:Item,count:number):CargoPortion[]|string {
  const d=world.waterDay, region=world.player.region;
  if(!d) return [];
  if(region==='road' && !serviceOpen(world,river.freight)) return '北驿货台已经收摊。';
  const stock=stallStock(d,region), payment=items[item][side]*count;
  if(side==='buy' && stock[item]<count) return '这批货已经售罄。';
  if(side==='sell' && stock.gold<payment) return '陶叔带来的零钱不够这笔收购。';
  const cargo=region==='road' && side==='buy'?drawFreight(d,item,count):[];
  if(!cargo) return '这批货的数量已经变了。';
  const received=side==='buy'?-count:count;
  stock[item]+=received;stock.gold+=side==='buy'?payment:-payment;
  if(region==='road') Object.assign(d.stock,{northGrain:stock.grain,northHerb:stock.herb,northGold:stock.gold});
  else d.townStall=stock;
  return cargo;
}
export function freightCauses(world:World,parts:CargoPortion[]) {
  const service=world.edits?.services[river.freight];
  return [...parts.map(p=>p.deliveredBy),...(service?.open?[service.eventId]:[])];
}
const clues:Partial<Record<WaterAction,[WaterClue, string, 'observation'|'testimony']>>={
  measure:['town-mark','水尺背面的红泥高过正面的新印，昨夜有水倒灌。','observation'],
  'ask-mill':['mill-account','谷生说轮斗里全是干麦壳，怀疑上游有人截了水。','testimony'],
  'ask-nursery':['nursery-account','何青说苗叶背面沾着红泥，顺流浇水沾不到那里。','testimony'],
  'inspect-silt':['silt-mark','旧渠石缝里的麦壳停在朝山的一面，与下行水流相反。','observation'],
  'inspect-cargo':['cargo-mark','货签上画着泥黄的旧渠，昨夜这担粮绕了北坡，出发比平日早。','observation']
};
const at:Record<WaterAction,string[]> = {
  measure:[river.ruler], 'ask-mill':[river.miller], 'ask-nursery':[river.grower], 'inspect-silt':[river.silt],
  'inspect-cargo':[river.freight], 'compare-silt':[river.ruler,river.silt,river.survey],
  'compare-cargo':[river.ruler,river.freight,river.survey], 'compare-accounts':[river.elder,river.miller,river.grower,river.ruler],
  survey:[river.woodsHigh,river.roadHigh],'trace-rope':[river.woodsLow,river.roadLow],
  bake:[river.mill], 'make-balm':[river.bed,river.grower],
  mill:[river.gate],nursery:[river.gate],undecided:[river.gate],push:[river.log],tow:[river.log],'reset-log':[river.log],
  'barter-grain':[river.freight,river.merchant],'barter-herb':[river.freight,river.merchant],'sell-herb':[river.freight,river.merchant],
  'aid-mill':[river.mill,river.miller],'aid-nursery':[river.bed,river.grower],
  'decline-mill':[river.miller],'decline-nursery':[river.grower]
};
export function waterActionsAt(id:string,d:WaterDay) {
  return (Object.keys(at) as WaterAction[]).filter(a=>{
    if(!at[a].includes(id)) return false;
    if(a==='survey') return !d.clues['north-track'];
    if(a==='trace-rope') return !d.clues['tow-knot'];
    if(a==='tow') return !!d.clues['tow-knot'] && !d.bridge;
    if(d.bridge && (a==='push' || a==='reset-log')) return false;
    if(a==='compare-accounts') return !!d.clues['mill-account'] && !!d.clues['nursery-account'] && !d.clues.accounts;
    if(a==='compare-cargo') return !!d.clues['town-mark'] && !!d.clues['cargo-mark'] && !d.clues['cargo-route'];
    if(a==='compare-silt') return !!d.clues['town-mark'] && !!d.clues['silt-mark'] && !d.clues.compared;
    if(a.startsWith('aid-') || a.startsWith('decline-')) {
      const who=a.endsWith('mill')?'mill':'nursery';
      return !d.aid[who] && d.allocation!==who && !(a.startsWith('decline-') && d.declinedAid?.[who]);
    }
    return true;
  });
}
export function waterStatus(id:string,world:World):string|undefined {
  const d=world.waterDay!;
  if(id===river.survey || id===ROAD_LOOKOUT) {
    return (id===ROAD_LOOKOUT?'望台正北有一道浅辙，西南低岸的桩旁拖着一道深印。':'林间两道痕迹在这里分开。')+
      (d.clues['north-track']?'你已经认出通往北坡的高路。':'走到痕迹跟前，才看得清它是怎么留下的。');
  }
  if(id===river.woodsHigh || id===river.roadHigh) return d.clues['north-track']?.note;
  if(id===river.woodsLow || id===river.roadLow) return d.clues['tow-knot']?.note;
  if(id===river.log && d.clues['tow-knot'] && !d.bridge)
    return '你认得那道回绳。把杉木放在对准缺口的西岸绳槽里，就能从侧面牵它上桥位。';
  if (id===river.gate) return '西槽给水磨，东槽给苗畦；转动闸杆会改变两处的用水。现在'+
    ({mill:'西槽行水。',nursery:'东槽行水。',undecided:'走中槽。'}[d.allocation])+shippingPlan(d);
  if(id===river.mill || id===river.miller) return (serviceOpen(world,river.mill)?'磨坊收粮加工，可以自带一份粮做麦饼。':'磨坊今天歇工。')+
    (d.aid.mill?'谷生还留着你上次接济用的粮袋。':d.allocation!=='mill'?'等工的人还缺一份口粮。':'');
  if(id===river.bed || id===river.grower) return (serviceOpen(world,river.bed)?'药圃开着，可以带一株草药来制膏。':'药圃暂停制膏。')+
    (d.aid.nursery?'上次你留下的药根已经栽好了。':d.allocation!=='nursery'?'何青想留一株药根补种。':'');
  if(id===river.freight || id===river.merchant && world.player.region==='road') return (serviceOpen(world,river.freight)?'北驿可以兑货。':'货台已收摊，货签留在柜前。')+
    '货单现存粮食 '+d.stock.northGrain+' 份、草药 '+d.stock.northHerb+' 株，收货的零钱有 '+d.stock.northGold+' 枚。'+
    (d.clues['cargo-route'] && !d.clues['north-track']?'送货人把驿站东边的望台画在签角。':'');
}
export const waterLabels:Record<WaterAction,string>={
  measure:'蹲下看水尺两面的泥线','ask-mill':'问昨夜磨轮怎么停的','ask-nursery':'问药苗上的红泥',
  'inspect-silt':'翻看石缝里的麦壳','inspect-cargo':'把旧货签翻过来','compare-silt':'比较水尺泥线和石缝里的麦壳',
  'compare-cargo':'对照水尺和绕行货签','compare-accounts':'把磨工与苗师的说法放在一起',survey:'沿着浅辙核对车轮和蹄印',
  'trace-rope':'顺着深痕摸一遍桩上的旧绳',tow:'把绳子穿回岸桩，把杉木牵到桥位',
  bake:'用 1 份粮食做 2 张麦饼','make-balm':'用 1 株草药制 1 盒药膏',
  'decline-mill':'告诉谷生这次不接济','decline-nursery':'告诉何青这次不补种',
  mill:'把闸杆扳向磨坊',nursery:'把闸杆扳向苗圃',undecided:'让水沿中槽流，暂不分配',push:'从站立的一侧推一格',
  'reset-log':'套上绳子，拉回原来的木桩','barter-grain':'交 1 株草药，换 2 份粮食','barter-herb':'交 1 份粮食，换 1 株草药',
  'sell-herb':'交 1 株草药，收 3 金币','aid-mill':'留下 1 份粮食给等工的磨工','aid-nursery':'用 1 株草药补种枯畦'
};
export function waterLabel(action:WaterAction,placeId:string) {
  return action==='survey' && placeId===river.roadHigh?'把货签摊在浅辙旁，对照轮距':waterLabels[action];
}
export function waterAction(next:World,catalog:RegionCatalog,obj:Place,action:WaterAction,selected?:CargoKind):WaterResult {
  const d=next.waterDay,p=next.player;
  if (!d || !at[action].includes(obj.id) || !inReach(p,obj) || !catalog.get(p.region).places.some(o=>o.id===obj.id))
    return {text:'先走到现场，再动手。'};
  if(selected && (obj.id!==river.freight || consignments[selected].barter!==action)) return {text:'这张货单不能兑这笔货。'};
  const eventId=eventIdAt(next,next.eventSeq+1);
  const remember=(id:WaterClue,note:string,kind:'observation'|'testimony'|'inference',causeEventIds:string[]=[]):WaterResult=>{
    if(d.clues[id]) return {text:d.clues[id]!.note};
    d.clues[id]={eventId,note,kind,region:p.region,placeId:obj.id,causes:causeEventIds};
    const detail=kind==='inference' ? {kind:'clues_compared' as const,payload:{clueIds:Object.entries(d.clues).filter(([,k])=>causeEventIds.includes(k!.eventId)).map(([k])=>k),conclusion:id}} :
      {kind:'clue_found' as const,payload:{clueId:id}};
    return {text:note,event:{...detail,targetIds:[obj.id],causeEventIds},spatial:id==='north-track'};
  };
  const clue=clues[action];
  if (clue) return remember(...clue);
  if(action==='compare-accounts') {
    const mill=d.clues['mill-account'], grower=d.clues['nursery-account'];
    if(!mill || !grower) return {text:'谷生亲眼看过轮斗，何青守着苗床。还缺其中一人的说法。'};
    return remember('accounts','谷生猜是上游截水，何青却在叶背看见逆流溅起的红泥。可以翻林地旧渠的石缝，或者去北驿问昨夜从哪儿运的货。','inference',[mill.eventId,grower.eventId]);
  }
  if(action==='compare-silt' || action==='compare-cargo') {
    const gauge=d.clues['town-mark'],silt=action==='compare-silt',other=d.clues[silt?'silt-mark':'cargo-mark'];
    if(!gauge || !other) return {text:silt?'还需要看过井渠水尺和林地旧渠的石缝。':'还需要看过井渠水尺和北驿货台的旧货签。'};
    return remember(silt?'compared':'cargo-route',silt?'石缝里的麦壳逆着水线。昨夜倒灌过，沿北坡界桩能避开渠底。':
      '货签和水尺的泥色相同。脚夫绕过了被淹的旧渠。签角画着驿站东边的望台，从那里能看清北坡的两道车辙。','inference',[gauge.eventId,other.eventId]);
  }
  if(action==='survey' || action==='trace-rope') {
    const proof=p.region==='road'?d.clues['cargo-route']:d.clues.compared ?? d.clues['cargo-route'];
    if(action==='trace-rope') return remember('tow-knot','深痕到桩眼就折了回来，是拖木的回绳磨出的。照这个穿法，在林地旧渠的西岸能从侧面把杉木牵上桥位。','observation',proof?[proof.eventId]:[]);
    if(!proof) return {text:p.region==='road'?'浅辙在碎石间断了。北驿旧货签上画过轮距，可以拿它和镇上水尺对一对。':
      '这辙比泥印高，可昨夜的水淹到哪儿？把井西水尺和渠弯的麦壳或北驿货签对一对。'};
    return remember('north-track',p.region==='road'?'碎石上的轮距正和货签对上，蹄印一直通向北坡。沿坡顶可以走到林地界桩。':
      '你顺着碎石间的轮印走了一截。蹄窝都在昨夜的水线之上，这条高路能翻到北驿。','observation',[proof.eventId]);
  }
  if (action==='mill' || action==='nursery' || action==='undecided') {
    if (d.allocation===action && (action!=='undecided' || d.deferred)) return {text:'闸杆就在这一槽。'};
    const from=d.allocation; d.allocation=action; d.deferred=action==='undecided'; d.allocationEvent=eventId;
    const millWorking=serviceOpen(next,river.mill),canalUnchanged=d.bridge || next.edits?.crossing;
    const text=action==='mill'?'西槽进水。'+(millWorking?'磨轮转了。':'磨坊仍然歇工。')+
      (canalUnchanged?'':'林间旧渠露出了渠底。'):
      action==='nursery'?'东槽进水，苗畦的细根喝到了水。'+(millWorking?'磨坊仍然收粮加工。':'磨坊歇工。')+(canalUnchanged?'':'林间旧渠涨水了。'):
      '闸杆回到中槽。水沿原河道流去。沿镇路可以去林地查泥线，也可以到北驿看脚夫怎样送货。';
    return {text:text+shippingPlan(d),spatial:true,event:{kind:'water_allocated',targetIds:[river.gate,river.mill,river.bed],
      payload:{from,to:action}}};
  }
  if(action==='bake' || action==='make-balm') {
    const atMill=action==='bake', recipe=atMill?'cake':'balm', item=preparations[recipe];
    const service=atMill?river.mill:river.bed;
    if(!serviceOpen(next,service)) return {text:atMill?'磨盘暂歇。':'何青先把最后的根苗留种。'};
    if(!p.bag[item.material]) return {text:atMill?'需要自带 1 份粮食才能磨面。':'需要自带 1 株草药才能配膏。'};
    p.bag[item.material]--;
    (d.provisions ??= {cake:0,balm:0})[recipe]+=item.count;
    const enabledBy=next.edits?.services[service]?.eventId ?? d.allocationEvent;
    return {text:atMill?'你在水磨旁磨面，烙了两张麦饼。包好后收入行囊。':'何青挑了两片叶尖，帮你把自带的草药煨成一盒药膏。',
      event:{kind:'provisions_made',targetIds:[obj.id],causeEventIds:enabledBy?[enabledBy]:[],payload:{recipe,amount:item.count}}};
  }
  if(action==='push' || action==='tow' || action==='reset-log') {
    const old={...d.log},delta=dirs[p.x===old.x ? p.y<old.y?'down':'up' : p.x<old.x?'right':'left'];
    const knot=d.clues['tow-knot'];
    if(action==='tow') {
      if(!knot) return {text:'绳子一收就滑。低岸的旧桩上还留着穿绳的印子。'};
      if(d.bridge) return {text:'杉木已经搭稳。'};
      if(old.y!==12 || old.x>=19) return {text:'绳槽没对准缺口。可以先把杉木拉回西岸木桩。'};
      for(let x=old.x+1;x<19;x++)
        if(same(p,{x,y:12}) || !catalog.walkable('woods',{x,y:12})) return {text:'绳路上有阻挡。让开木身前方，从侧面收绳。'};
    }
    const to=action==='tow'?{x:19,y:12}:action==='reset-log'?{x:17,y:12}:{x:old.x+delta.x,y:old.y+delta.y};
    if(d.bridge || same(old,to)) return {text:'杉木已经放稳。'};
    const bridge=to.x===19 && to.y===12;
    if(same(p,to) || to.x<15 || to.x>21 || to.y<10 || to.y>14 || (!bridge && !catalog.walkable('woods',to)))
      return {text:'木头顶住了。绕到另一侧推，或套绳拉回木桩。'};
    if(bridge && next.edits?.crossing?.surface==='water') return {text:'当前的水势会把木头冲走，杉木留在原处。'};
    d.log=to; d.bridge=bridge;
    if(bridge) d.bridgeEvent=eventId;
    return {text:action==='tow'?'你从侧面一收回绳，杉木顺着绳槽横过渠口，两头搭稳了。':bridge?'杉木搭住两岸。脚下多了一座能过人的木桥。':
      action==='reset-log'?'杉木被拉回西岸的旧木桩。':'杉木沿着你推的方向滚了一格。',
      spatial:true,event:{kind:'timber_moved',targetIds:[river.log,river.oldCanal],causeEventIds:action==='tow'?[knot!.eventId]:[],
        payload:{from:old,to,bridge,...(action==='tow' && {method:'tow'})}}};
  }
  if(action==='decline-mill' || action==='decline-nursery') {
    const who=action==='decline-mill'?'mill':'nursery';
    if(d.declinedAid?.[who] || d.aid[who] || d.allocation===who) return {text:'这件事你们已经谈过了。'};
    (d.declinedAid ??= {})[who]=eventId;
    return {text:who==='mill'?'谷生点了头，把空口袋叠回柜里。':'何青把药铲收起来，自己去找还带青芽的根。',
      event:{kind:'help_declined',targetIds:[obj.id],payload:{serviceId:who}}};
  }
  if(action==='aid-mill' || action==='aid-nursery') {
    const who=action==='aid-mill'?'mill':'nursery',item=who==='mill'?'grain':'herb';
    if(d.aid[who]) return {text:'他们还记得你先前留下的那一份。'};
    if(d.allocation===who) return {text:'这边已经分到水了。可以去看看另一头还缺什么。'};
    if(!p.bag[item]) return {text:who==='mill'?'你手头没有粮食。':'行囊里没有草药可以补种。'};
    p.bag[item]--; d.stock[who==='mill'?'millGrain':'nurseryHerb']++; d.aid[who]=eventId;
    return {text:who==='mill'?'谷生把这份粮留给停工的伙伴。':'何青把你留下的药根栽进枯畦，钉了块护苗牌。',
      spatial:true,event:{kind:'supplies_exchanged',targetIds:[obj.id],causeEventIds:d.declinedAid?.[who]?[d.declinedAid[who]!]:[],payload:{serviceId:who,gave:item,got:'aid',amount:1}}};
  }
  if(p.region!=='road') return {text:'这张换货单由北驿货台兑付。'};
  if(!serviceOpen(next,river.freight)) return {text:'货台已经收摊，旧货签仍能翻看。'};
  const give=action==='barter-herb'?'grain':'herb';
  const get=action==='barter-herb'?'herb':action==='barter-grain'?'grain':'gold';
  const amount=get==='gold'?3:get==='grain'?2:1;
  const receiving=give==='grain'?'northGrain':'northHerb',paying=get==='grain'?'northGrain':get==='herb'?'northHerb':'northGold';
  if(!p.bag[give]) return {text:give==='herb'?'行囊里没有草药。这笔交换暂时做不了。':'这笔交换需要 1 份粮食。'};
  if(d.stock[paying]<amount) return {text:'货台剩下的数量不够。货签仍留在这里，可以另选或离开。'};
  const cargo=get==='gold'?[]:drawFreight(d,get,amount,selected);
  if(!cargo) return {text:'这张货单的余量不够，尚未兑货。'};
  p.bag[give]--;d.stock[receiving]++;d.stock[paying]-=amount;
  if(get==='gold') p.gold+=amount; else p.bag[get]+=amount;
  d.exchanges++;
  const counterparty=catalog.locate(river.merchant)?.region.id==='road'?[river.merchant]:[];
  return {text:(selected?'你从'+consignments[selected].name+'兑了货。':'你在北驿兑了货。')+waterLabels[action]+'。',
    event:{kind:'supplies_exchanged',targetIds:[river.freight,...counterparty],causeEventIds:freightCauses(next,cargo),
      payload:{serviceId:river.freight,gave:give,got:get,amount,...(selected && {selectedLoad:selected}),...(cargo.length && {cargo})}}};
}

export function receiveShipments(next:World,catalog:RegionCatalog,events:PlayerEventV2[]|undefined,cause:string) {
  const d=next.waterDay;
  if (!d || next.player.region!=='road') return catalog;
  const plan=hasCargoInTransit(d)?undefined:plannedCargo(d);
  let changed=false;
  for (const load of ['mill','nursery','carriers'] as const) {
    if(load!==plan?.load && (!d.shipments[load] || d.shipments[load].deliveredBy)) continue;
    const before=structuredClone(next);
    if(load===plan?.load) {
      d.stock[plan.material]-=plan.quantity;
      d.shipments[load]={orderedBy:plan.orderedBy,quantity:plan.quantity};
    }
    const cargo=d.shipments[load]!;
    cargo.deliveredBy=eventIdAt(next,next.eventSeq+1);
    cargo.remaining=cargo.quantity;
    d.stock[load==='mill'?'northGrain':'northHerb']+=cargo.quantity;
    d.merchantAt='road'; if(load==='mill') d.millerAt='road';
    const millerHere=!next.edits?.people[river.miller] || next.edits.people[river.miller]?.region==='road';
    const merchantHere=!next.edits?.people[river.merchant] || next.edits.people[river.merchant]?.region==='road';
    cargo.witnessIds=[...(merchantHere?[river.merchant]:[]),...(load==='mill' && millerHere?[river.miller]:[])];
    const arrival=load==='mill'?'北驿收下新粮。'+(millerHere?'谷生卸下了粮担。':'货台边堆着刚卸下的粮袋。'):
      load==='nursery'?'药包送到北驿，何青的药签还系在上面。':'两名脚夫绕北坡送来一包备用药。';
    appendEvent(before,next,'travel',arrival+(merchantHere?'陶叔把数量记进货单。':'柜前的货单添了这笔数。'),
      {kind:'shipment_arrived',targetIds:[river.freight,river.merchant,load==='mill'?river.miller:river.grower],
        causeEventIds:[cause,cargo.orderedBy],payload:{load,amount:cargo.quantity}},'world',events);
    changed=true;
  }
  return changed?restoreEdits(next,waterCatalog(catalog,d)):catalog;
}
