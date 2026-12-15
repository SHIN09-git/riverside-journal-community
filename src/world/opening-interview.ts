import {roadGoals} from '../contracts/living-road';
import {coastGoals} from '../contracts/coast';
import {openingAnswerLimit,openingInterest,openingWords,type OpeningDraft,type OpeningInterest} from '../contracts/opening-interview';
import {firstStops,white,type OpeningActivityId,type WhiteOpening} from '../contracts/whitebriar';
import {villageClear} from './whitebriar';
import {foxTrip} from '../contracts/encounter';
import {trialTrips} from '../contracts/field-trial';
import type {RegionCatalog} from '../../content/seed/regions';
import type {World} from './store';

export const openingRoutes={
  adventure:{label:'接一件有危险的委托',
    question:'旧哨所少了个送粮人，边境城有人出钱招帮手。还有件怪事，秋灯岭上，一只狐狸每晚都在给谁点灯。你想先去看看哪一件？',
    answers:[{label:'去旧哨所找送粮人',words:'去旧哨所找没回来的送粮人，先看看他走过的路。'},
      {label:'去边境城接悬赏',words:firstStops[0]},
      {label:'去秋灯岭跟灯尾狐交朋友',words:foxTrip},{label:'循井壁水纹救人',words:roadGoals.echo},
      {label:'挑战井底守卫',words:roadGoals.boss}]},
  investigation:{label:'查一件奇怪的事',
    question:'回村的车夫说，王家驿道上有辆商车不见了。还有件更怪的事，雪松林的木鸟每晚都倒着走去敲窗。你想查哪一件？',
    answers:[{label:'先去看驿道上的记号',words:'到王家驿道找没回来的商车，先去看路上留下的记号。'},
      {label:'先问见过商车的人',words:'到王家驿道找没回来的商车，先问见过那辆车的人。'},
      {label:'去雪松林修好倒着走的木鸟',words:trialTrips.clockwork},
      {label:'去记忆城看那封没寄出的信',words:roadGoals.relay}]},
  music:{label:'找个地方听乐队演出',
    question:'听说关外有乐手在摆台子。你想找个地方坐下来听，还是也想和乐手一起做点什么？',
    answers:[{label:'坐下来听一场演出',words:'找个有乐队演出的地方，坐下来听一场演出。'},
      {label:'听演出，也问问能不能加入',words:'找个有乐队演出的地方，先听一场，也问问乐手愿不愿意让我参与。'},
      {label:'安静听完檐下晚场',words:roadGoals.recital}]},
  outdoors:{label:'听听河谷最近的传闻',
    question:'河边有人在等末班船，磨坊的水也断了。山里呢，护林人在找一只幼鹿，矿坑里还压着三颗照明石。你想往哪儿走？',
    answers:[{label:'去夜市帮忙摆渡',words:trialTrips.boatman},{label:'去磨坊把水接回来',words:trialTrips.millrace},
      {label:'进林子追踪幼鹿',words:trialTrips.tracks},{label:'进矿坑开矿车',words:trialTrips.quarry}]},
  craft:{label:'找个能动手解谜的地方',
    question:'麦穗驿缺粮，雨铃院缺半支曲子。再往北，一边要点灯搭桥，一边得躲开铜鸮的灯才开得了门。想试哪一件？',
    answers:[{label:'去麦穗驿配秤验粮',words:trialTrips.balance},{label:'去雨铃院合奏五弦琴',words:trialTrips.echo},
      {label:'去沉灯哨点灯架桥',words:trialTrips.beacon},{label:'去铜鸮夜关躲巡灯',words:trialTrips.patrol}]}
} satisfies Record<OpeningInterest,{label:string;question:string;answers:{label:string;words:string}[]}>;

export const ivyGreeting='伊芙：要出村的话，先来我这儿认认路。';
export const hasOpeningInterview=(w:WhiteOpening,at:string,packages:World['activePackages'])=>
  (at===white.ivy || at===white.gate && !!w.victory) &&
  (!!w.interview?.farewell || !w.destination && (!w.alarm || villageClear(w)) &&
    !packages.some(p=>p.anchorId===white.gate));

export function firstStopSite(s:World,catalog:RegionCatalog) {
  const event=s.whitebriar?.destination?.eventId;
  if(!event) return;
  for(const ref of s.activePackages) {
    if(ref.anchorId!==white.gate) continue;
    const region=catalog.all[ref.regionId],edge=catalog.connections[ref.regionId+'/passage'];
    if(region?.episode?.site && region.causeEventIds?.includes(event) && edge?.open && (edge.ends[0].id===white.gate||edge.ends[0].id===white.ivy&&s.caravan==='join'))
      return region;
  }
}

export function canGuideOpeningActivity(s:World,catalog:RegionCatalog|undefined,id:OpeningActivityId) {
  const w=s.whitebriar;
  if(!w || w.victory && catalog && firstStopSite(s,catalog)) return false;
  if(id===white.boat) return villageClear(w) && !w.bridgeRun?.landings[2];
  return id===white.saddle ? villageClear(w) && !w.packSaddle?.completedEvent : !!w.victory && !w.watchSignals?.deliveryEvent;
}

export function nextOpeningDraft(draft:OpeningDraft|undefined,command:string,raw:string):OpeningDraft|undefined {
  if(command==='revise' && draft?.step==='review') return draft.previous;
  if(command.startsWith('interest:') && !draft) {
    const choice=command.slice('interest:'.length),interest=openingInterest.safeParse(choice);
    if(interest.success) return {step:'detail',interest:interest.data};
    if(choice==='coast')return {step:'review',words:coastGoals.oven,previous:{step:'own',text:coastGoals.oven}};
    if(choice==='own') return {step:'own',text:''};
  }
  if(draft?.step==='detail' && /^detail:\d$/.test(command)) {
    const answer=openingRoutes[draft.interest].answers[Number(command.slice(7))];
    if(!answer) return;
    const {words}=answer;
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
