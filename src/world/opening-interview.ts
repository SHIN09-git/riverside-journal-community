import {openingAnswerLimit,openingInterest,openingWords,type OpeningDraft,type OpeningInterest} from '../contracts/opening-interview';
import {firstStops,white,type OpeningActivityId,type WhiteOpening} from '../contracts/whitebriar';
import {villageClear} from './whitebriar';
import type {RegionCatalog} from '../../content/seed/regions';
import type {World} from './store';

export const openingRoutes={
  adventure:{label:'接一件有危险的委托',
    question:'运粮的车夫说，有个送粮人去了旧哨所，到现在还没回来。你想先去找他，还是进边境城接一份有赏钱的活？',
    answers:[{label:'去旧哨所找送粮人',words:'去旧哨所找没回来的送粮人，先看看他走过的路。'},
      {label:'去边境城接悬赏',words:firstStops[0]}]},
  investigation:{label:'查一件奇怪的事',
    question:'回村的车夫说，王家驿道上留了几个记号，有一辆商车还没回来。你想先去看记号，还是先找见过那辆车的人？',
    answers:[{label:'先去看驿道上的记号',words:'到王家驿道找没回来的商车，先去看路上留下的记号。'},
      {label:'先问见过商车的人',words:'到王家驿道找没回来的商车，先问见过那辆车的人。'}]},
  music:{label:'找个地方听乐队演出',
    question:'听说关外有乐手在摆台子。你想找个地方坐下来听，还是也想和乐手一起做点什么？',
    answers:[{label:'坐下来听一场演出',words:'找个有乐队演出的地方，坐下来听一场演出。'},
      {label:'听演出，也问问能不能加入',words:'找个有乐队演出的地方，先听一场，也问问乐手愿不愿意让我参与。'}]}
} satisfies Record<OpeningInterest,{label:string;question:string;answers:{label:string;words:string}[]}>;

export const ivyGreeting='伊芙：要出村的话，先来我这儿认认路。';
export const hasOpeningInterview=(w:WhiteOpening,at:string)=>
  (at===white.ivy || at===white.gate && !!w.victory) &&
  (!!w.interview?.farewell || !w.destination && (!w.alarm || villageClear(w)));

export function firstStopSite(s:World,catalog:RegionCatalog) {
  const event=s.whitebriar?.destination?.eventId;
  if(!event) return;
  for(const ref of s.activePackages) {
    if(ref.anchorId!==white.gate) continue;
    const region=catalog.all[ref.regionId],edge=catalog.connections[ref.regionId+'/passage'];
    if(region?.episode?.site && region.causeEventIds?.includes(event) && edge?.open && edge.ends[0].id===white.gate)
      return region;
  }
}

export function canGuideOpeningActivity(s:World,catalog:RegionCatalog|undefined,id:OpeningActivityId) {
  const w=s.whitebriar;
  if(!w || w.victory && catalog && firstStopSite(s,catalog)) return false;
  return id===white.saddle ? villageClear(w) && !w.packSaddle?.completedEvent : !!w.victory && !w.watchSignals?.deliveryEvent;
}

export function nextOpeningDraft(draft:OpeningDraft|undefined,command:string,raw:string):OpeningDraft|undefined {
  if(command==='revise' && draft?.step==='review') return draft.previous;
  if(command.startsWith('interest:') && !draft) {
    const choice=command.slice('interest:'.length),interest=openingInterest.safeParse(choice);
    if(interest.success) return {step:'detail',interest:interest.data};
    if(choice==='own') return {step:'own',text:''};
  }
  if(draft?.step==='detail' && (command==='detail:0' || command==='detail:1')) {
    const {words}=openingRoutes[draft.interest].answers[command==='detail:0'?0:1];
    return {step:'review',words,previous:draft};
  }
  if(draft?.step!=='own' || !command.startsWith('answer')) return;
  const words=raw.trim();
  if(!openingWords.safeParse(words).success || raw.length>openingAnswerLimit(draft)) return;
  const part=command.slice('answer:'.length);
  if(!draft.known && (part==='place' || part==='activity') && words.length<=openingAnswerLimit(draft)-3)
    return {step:'own',text:'',known:{part,words}};
  if(command!=='answer') return;
  const known=draft.known;
  const full=known ? (known.part==='place'?[known.words,words]:[words,known.words]).join('，') : words;
  return {step:'review',words:full,previous:{...draft,text:raw}};
}
