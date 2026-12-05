import {appearanceFor,personKind,type AppearanceId,type Persona} from '../../src/contracts/people';
import {residents} from '../../src/contracts/world-patch';
import type {Place,Region} from './regions';

export const riverPeople={
  'seed/town/elder':{name:'桑婆婆',home:'town',appearance:'elder',occupation:'看水人',service:'读水尺',
    want:'弄清粮渠和药渠为何同时报缺水。',knowledge:'井西木尺记着往年分水的刻线。',voice:'慢声，常问对方亲眼看见了什么。',ties:['seed/river/miller','seed/river/grower']},
  'seed/river/miller':{name:'磨工谷生',home:'town',appearance:'headcloth',occupation:'磨工',service:'收麦加工',
    want:'先让磨轮带得动石盘，好把积麦送上北路。',knowledge:'木斗上的白印能认出磨坊出过的粮。',voice:'拿手边的木楔、磨盘说事。',ties:['seed/town/merchant']},
  'seed/river/grower':{name:'苗师何青',home:'woods',appearance:'braid',occupation:'苗师',service:'育苗换药',
    want:'让两畦新苗的细根浸到清水。',knowledge:'新泥沾在叶背还是叶面，能看出水从哪边来。',voice:'先说观察到的细处，再开口求助。',ties:['seed/town/elder']},
  'seed/town/merchant':{name:'货郎陶叔',home:'road',appearance:'merchant',occupation:'北路行商',service:'河谷供货',
    want:'弄清驿站缺哪样货，来回都不走空担。',knowledge:'药包和麦担各有不同的封绳。',voice:'说清实数和价钱，句子短。',ties:['seed/river/miller','seed/river/grower']},
  'seed/town/ferryman':{name:'渡船人阿芦',home:'town',appearance:'ferryman',occupation:'渡船人',service:'摆渡',
    want:'在水势合适时把旅人送过河。',knowledge:'望台石柱上的水痕能判断浅船能否通行。',voice:'用水位、风向和船上见闻说话。',ties:['seed/town/elder']}
} as const;
export function isPerson(p:Place) {return personKind(p.kind);}
export function canRelocate(p:Place,r:Region) {
  if(p.id.startsWith('seed/')) return residents.safeParse(p.id).success;
  return isPerson(p) && !p.ferryService && r.market?.merchantId!==p.id && r.story?.giverId!==p.id && r.story?.objectiveId!==p.id;
}
export function residentInfo(p:Place) {return riverPeople[p.id as keyof typeof riverPeople];}
export function personSkin(p:Place):AppearanceId|undefined {
  if(!isPerson(p)) return;
  return p.persona?.appearanceId ?? residentInfo(p)?.appearance ?? p.appearance ?? appearanceFor(p.id);
}
export function personInfo(p:Place,region:Region,witnessed:string[]=[]) {
  const skin=personSkin(p);
  if(!skin) return;
  const resident=residentInfo(p);
  const details:Persona=p.persona ?? {appearanceId:skin,occupation:resident?.occupation ?? p.occupation ?? (p.kind==='merchant'?'摊主':'河谷居民'),
    want:resident?.want ?? '尚未说起自己的打算。',
    knowledge:resident?.knowledge ?? (p.text ?? '尚无现场证词。').slice(0,100),
    voice:resident?.voice ?? '按已有的现场台词交谈。',relationships:[...(resident?.ties ?? [])]};
  return {...details,entityId:p.id,name:p.name,homeRegion:resident?.home ?? p.homeRegion ?? region.id,currentRegion:region.id,movable:canRelocate(p,region),
    capabilities:[...new Set(['交谈',...(resident?[resident.service]:[]),...(p.kind==='merchant'?['交易']:[]),...(p.ferryService?['摆渡']:[])])],
    witnessed:[...new Set(witnessed)].slice(-8)};
}
