import type {clueFor} from './landscape';

export type Routine='apple'|'scallion'|'honey'|'crust'|'bell'|'circle'|'weave'|'curtain';

// A cue can add a playable detail to a positive, local decision. The scene
// still owns the fork, the resulting event and its full line of dialogue.
export function routineFor(at:ReturnType<typeof clueFor>,act:string,line:string,result:string,setting:string):Routine|undefined {
  if(/没(?:能|有|响|捏|熟)|来不及|失败|焦了|烧糊|摔倒|未能|扯断|洒了|破了|漏了|只好|未响|没动|没有动|没跟|扑空|还差|撞在|未熟|摔了|没等|没拉|挣脱|倒了|脱手|站不稳|没烤/.test(result))return;
  switch(at) {
    case 'apples':
      if(/铺|摆|放|排/.test(act)&&/苹果/.test(act)&&/蜜/.test(act)&&/捏|合拢|封口/.test(act)&&
         /留.{0,4}(?:边|一指)|边.{0,5}捏|捏不拢|沾了蜜/.test(line)&&/片/.test(line+result)&&/面皮|面团|面饼/.test(line+result))return 'apple';
      break;
    case 'scallions':
      if(/捣|压碎|捶|舂/.test(act)&&/葱/.test(act)&&/薯/.test(act)&&/卷/.test(act)&&
         /压.{0,5}底|缝.{0,6}朝下|收口.{0,6}下/.test(line+result))return 'scallion';
      break;
    case 'oven':
      if(/(?:蜜|糖).{0,5}泡/.test(act+line)&&/炉口/.test(act)&&/挪|移|退/.test(act)&&
         /烘成|熟了|烤好|出炉|栗子色|金黄/.test(result))return 'honey';
      if(/转|翻/.test(act)&&/烤|烘/.test(act)&&/敲/.test(act)&&/底/.test(act)&&
         /两头|两边|一头|浅色|深色/.test(line+result)&&/咚|响/.test(result))return 'crust';
      break;
    case 'diveBell':
      if(/拉.{0,7}到底.{0,6}(?:松|放)/.test(act)&&/蟹|螯|钳/.test(line+result)&&
         /钟|铃/.test(result)&&/抱住|夹住|抓住|合拢|奔向|扑向/.test(result))return 'bell';
      break;
    case 'blueFlag':case 'redFlag':case 'iceStar':
      if(!/海豹/.test(setting+line+result)||!/冰|滑|鞋跟/.test(line+act+result))return;
      if(at==='blueFlag'&&/外圈/.test(act+line)&&/转|绕|滑/.test(act)&&/圈/.test(act)&&/并肩|并排/.test(result))return 'circle';
      if(at==='redFlag'&&/交替|交错|换边/.test(act)&&/三次|三回/.test(act)&&/尾巴/.test(line+act)&&/交错|换边|拐/.test(result))return 'weave';
      if(at==='iceStar'&&/敲.{0,4}(?:两|二|2).{0,4}鞋跟/.test(act)&&/鞠躬/.test(act)&&/回了|拍|鳍声|笃/.test(result))return 'curtain';
  }
}
