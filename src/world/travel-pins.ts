import type {World} from './store';
import {memories} from './river-lights';
import {items,type Item} from '../../content/seed/regions';
import type {TravelPin} from '../contracts/whitebriar';

export const pins:Record<TravelPin,{name:string;effect:string;road:string;stops:number}>={
  wheat:{name:'麦穗扣',effect:'粮食和草药多恢复 1 点体力',road:'救出托比或装好驮架',stops:1},
  wind:{name:'回风扣',effect:'招式少等 1 拍就能再用',road:'让旧号台收到回信',stops:2},
  lamp:{name:'萤灯扣',effect:'初到关外新地点时恢复 2 点体力',road:'带栗米回到牧童身边',stops:3}
};

export function travelStamps(s:World){
  return memories(s).length;
}
export function hasPin(s:World,id:TravelPin,stamps=travelStamps(s)){
  const w=s.whitebriar;
  if(!w?.victory)return false;
  const earned=id==='wheat'?w.bridgeRun?.landings[2]||w.packSaddle?.completedEvent:
    id==='wind'?w.watchSignals?.deliveryEvent:w.vale?.bond;
  return !!earned || stamps>=pins[id].stops;
}

export const healingFrom=(s:World,item:Item)=>items[item].heal+(s.whitebriar?.wornPin==='wheat'?1:0);
