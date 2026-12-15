import type {World} from './store';
import type {Region,RegionCatalog} from '../../content/seed/regions';
import {episodeState} from '../contracts/episode';
import {containsEvent,eventIdAt} from './events';

export function oldKe(s:World,r:Region){
  const hash=r.contentHash,e=r.episode;
  if(!hash||!e||!s.activePackages.some(p=>p.regionId===r.id&&p.contentHash===hash))return;
  const ke=r.places.find(p=>p.id.endsWith('/ke')&&p.name==='老柯');
  const filling=Object.values(s.experienceLedger??{}).find(x=>x.contentHash===hash&&x.regionId===r.id&&x.nodeId==='filling'&&
    x.state==='engaged'&&containsEvent(s,x.eventId));
  if(!filling||!ke||!episodeState(e,s.decisions?.[r.id]).steps.some(step=>step.node.id==='filling'&&step.node.at==='ke'))return;
  return {hash,region:r.id,ke:ke.id,filling:filling.eventId};
}
const verbs={ask:'听老柯讲那封信',later:'先专心烤面包',decline:'这次先不带消息',deliver:'把码头的消息告诉老柯',light:'帮老柯挂回程灯',pack:'包一份夜路口粮'} as const;
const answer={ask:'“那座城的末班车上，有一封没寄出去的信。见到小棠的话，回来告诉我她还好不好。”',later:'“先烤吧。等你空了再说。”',
  decline:'“好。出来玩，不是替我跑腿的。”',deliver:'“谢天谢地！等我挂盏灯，给她留条回来吃面包的路。”',light:'灯挂在老窗上。灯光一直铺到了退潮的石阶。',pack:'老柯把热面包包好了。行囊里多了一份口粮。'} as const;
export type LetterKey=keyof typeof verbs;
function harbour(s:World){
  for(const [hash,row] of Object.entries(s.fields??{}).reverse()){
    if(row.kind==='harbour'&&row.eventId&&row.result&&containsEvent(s,row.eventId))return {hash,region:row.region,eventId:row.eventId,result:row.result};
  }
}
export function keChoices(s:World,r:Region){
  const proof=oldKe(s,r),l=s.nightLetter;
  if(!proof||l&&l.hash!==proof.hash)return;
  const end=harbour(s),keys:LetterKey[]=!l?['ask','later','decline']:
    l.delivered?[]:l.status==='ask'?end?['deliver','decline']:['decline']:['ask'];
  if(l?.delivered){if(!l.lit)keys.push('light');if(!l.packed)keys.push('pack');}
  return {proof,end,options:keys.map(key=>({key,label:verbs[key]})),message:l?.delivered?
    (l.arrival?.result==='returned'?'“她肯自己写回信了。”':'“一家人可算在灯下见到面了。”')+(l.lit?'窗边的回程灯一直亮着。':''):
    l?.status==='ask'?'“我还不知道她到港了没有。”':l?answer[l.status]:'“还有件事，等你忙完再说。”'};
}
export function recordLetter(s:World,r:Region,key:LetterKey){
  const choices=keChoices(s,r);if(!choices?.options.some(o=>o.key===key))return;
  const current=s.nightLetter,event=eventIdAt(s,s.eventSeq+1);
  const causes=[choices.proof.filling];
  if(key==='ask'||key==='later'||key==='decline')s.nightLetter={...choices.proof,status:key,event};
  else if(current){
    causes.push(current.event);
    if(key==='deliver'&&choices.end){current.arrival=choices.end;current.delivered=event;causes.push(choices.end.eventId);}
    else if(current.delivered){
      causes.push(current.delivered);
      if(key==='light')current.lit=event;
      else if(key==='pack'){if(s.player.bag.grain>=99)return;current.packed=event;s.player.bag.grain++;}
    }else return;
  }else return;
  return {key,text:answer[key],proof:choices.proof,causes};
}
export function validateLetter(s:World,c:RegionCatalog){
  const a=s.nightLetter;if(!a)return;
  const proof=oldKe(s,c.get(a.region)),row=a.arrival&&s.fields?.[a.arrival.hash];
  if(proof?.hash!==a.hash||proof.ke!==a.ke||proof.filling!==a.filling||
    [a.event,a.delivered,a.lit,a.packed].some(e=>e&&!containsEvent(s,e))||!!a.delivered!==!!a.arrival||
    (a.lit||a.packed)&&!a.delivered||a.arrival&&(a.status!=='ask'||row?.kind!=='harbour'||a.arrival.result!==row.result||
      row.eventId!==a.arrival.eventId||row.region!==a.arrival.region))throw Error('送信、收信和原来那家店的记录不相符。');
}
