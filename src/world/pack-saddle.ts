import {packSaddleCargoIds,type PackSaddleAction,type PackSaddleCargo,type PackSaddlePosition,type PackSaddlePositions} from '../contracts/pack-saddle';
import {villageClear,white} from '../contracts/whitebriar';
import {eventIdAt} from './events';
import type {World} from './store';
import type {WhiteResult} from './whitebriar';

export const packSaddleCargo={
  wheat:{name:'麦袋',weight:8},
  oats:{name:'燕麦袋',weight:6},
  oil:{name:'油罐',weight:4},
  beans:{name:'豆袋',weight:4},
  barley:{name:'大麦袋',weight:4},
  salt:{name:'盐包',weight:2}
} satisfies Record<PackSaddleCargo,{name:string;weight:number}>;

const unloaded:PackSaddlePositions={
  wheat:'ground',oats:'ground',oil:'ground',beans:'ground',barley:'ground',salt:'ground'
};

export function packSaddleLoads(positions=unloaded) {
  const loads:Record<PackSaddlePosition,{cargo:PackSaddleCargo[];weight:number}>={
    left:{cargo:[],weight:0},right:{cargo:[],weight:0},ground:{cargo:[],weight:0}
  };
  for(const cargo of packSaddleCargoIds) {
    const load=loads[positions[cargo]];
    load.cargo.push(cargo);
    load.weight+=packSaddleCargo[cargo].weight;
  }
  return loads;
}

export function playPackSaddle(s:World,action:PackSaddleAction):WhiteResult {
  const w=s.whitebriar;
  if(!w || s.player.region!==white.village || !villageClear(w))
    return {changed:false,text:'等村口安静了，再来给驴装货。'};
  if(w.packSaddle?.completedEvent) return {changed:false,text:'这趟货已经装好。货签上记着你配好的装法。'};
  const positions=w.packSaddle?.positions ?? unloaded;
  if(action==='saddle-reset') {
    if(Object.values(positions).every(position=>position==='ground')) return {changed:false,text:'货都在地上。'};
    w.packSaddle={positions:{...unloaded}};
    return {changed:true,text:'你卸下驮架上的货，摆回粮仓门前。'};
  }
  if(action==='saddle-test') {
    const {left,right,ground}=packSaddleLoads(positions);
    const remaining=ground.cargo.length;
    if(left.weight!==right.weight) {
      const heavy=left.weight>right.weight?'左':'右';
      return {changed:false,text:'驴刚抬蹄，驮架就朝'+heavy+'边滑。你伸手扶住。'+(remaining?'地上还剩 '+remaining+' 件货。':'')};
    }
    if(remaining) return {changed:false,text:'驮架两头是平的。地上还有 '+remaining+' 件货，装齐了再试。'};
    w.packSaddle={positions,completedEvent:eventIdAt(s,s.eventSeq+1)};
    s.player.bag.grain++;
    return {changed:true,category:'quest',
      text:'灰驴走了两步，左右两头各 '+left.weight+' 斤，驮架没晃。管粮的照你的装法写好货签，给了你一份路上吃的粮食。',
      detail:{kind:'frontier_action',targetIds:[white.saddle],payload:{action}}};
  }
  const [,position,cargo]=action.split('-') as [string,PackSaddlePosition,PackSaddleCargo];
  const name=packSaddleCargo[cargo].name;
  if(positions[cargo]===position) return {changed:false,text:name+'已经放在那儿了。'};
  w.packSaddle={positions:{...positions,[cargo]:position}};
  const destination=position==='left'?'左':'右';
  return {changed:true,text:position==='ground'?'你把'+name+'卸回地上。':'你把'+name+'挂到驮架'+destination+'边。'};
}
