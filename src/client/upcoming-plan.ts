import {fieldClues,possibleRoads} from '../world/possible-roads';
import {inReach,type RegionCatalog} from '../../content/seed/regions';
import {nightSky} from '../world/stargazing';
import {shoal,nextFish} from '../world/waterside';
import {activeEncounter,localEncounters} from '../world/encounters';
import type {UpcomingPlanStatus} from '../contracts/chapter';
import {bookOffers} from './invitation';
import {chapterPlace,chapterRegions,currentChapter} from '../world/chapters';
import type {World} from '../world/store';
import {escapeHtml as esc} from './text';

type Plan=NonNullable<World['upcomingPlan']>;
type Progress=Pick<Plan,'planId'|'revision'> & {status:UpcomingPlanStatus;
  generation?:{productionStatus?:string;stopReason?:string;canResume?:boolean;canRecheck?:boolean;finalReview?:boolean;retryReading?:boolean;authorChanged?:boolean;nextAuthor?:string;budget?:{remainingProductionMs:number;reserveForReviewMs?:number;initialLimitMs?:number}}};
export const nextStopLabels:Record<UpcomingPlanStatus,string>={stop_unknown:'上份路引的停笔回执还没到，暂不重复委托',queued:'已记下，等候准备',preparing:'正在准备下一站',prepared:'路引已备好',
  binding:'正在核对出发时的情况',promoted:'下一站可以出发',cancelled:'已撤回',stale:'原路引已不适用',budget_exhausted:'作者额度已用完，这份路引仍留在手记里',failed:'这次准备未能完成'};
const button=(action:string,text:string)=>'<button class="action" data-act="'+esc(action)+'">'+esc(text)+'</button>';

const steps:Record<string,string>={
  waiting_for_sync:'正在等待游戏同步，已保存进度，等待不计制作时间',validating:'正在检查下一站的地图',repairing:'正在修订下一站的草稿',reviewing:'正在审读下一站的任务和对白',
  packaging:'正在整理下一站的地图',waiting_auth:'下一站的作者需要登录',waiting_approval:'下一站的作者正在等候授权',
  provider_retry:'下一站的作者正在重试'
};
export function nextStopLabel(status:UpcomingPlanStatus,job?:Progress['generation']) {
  if(status==='failed' && job?.stopReason==='sync_offline') return '游戏同步中断，路引和进度已保留';
  if(status==='failed' && job?.productionStatus==='timed_out') return job.budget?.reserveForReviewMs?'余量不足，审读前已停笔，尚未发单':'制作超时，路引和已有进度已保留';
  if(status==='failed' && job?.canResume && job.productionStatus==='suspended') return '路引已保留，可以继续';
  if(status==='preparing' && job?.productionStatus && Object.hasOwn(steps,job.productionStatus)) return steps[job.productionStatus];
  return nextStopLabels[status];
}

export function displayedPlan(s:World,c:RegionCatalog) {
  const plan=s.upcomingPlan,chapter=currentChapter(s);
  if(!plan || !chapter) return;
  if(plan.parentChapterRoot===chapter.rootEventId) return plan;
  if(plan.status==='promoted' && plan.bindingEventId===chapter.rootEventId && !chapter.result &&
    chapterRegions(s,c,chapter).some(region=>!s.facts.visited.includes(region.id))) return plan;
}

export function nextStopStatus(s:World,live?:Progress) {
  const plan=s.upcomingPlan;
  if(!plan) return;
  if(plan.status==='promoted' || plan.status==='cancelled') return plan.status;
  return live?.planId===plan.planId && live.revision===plan.revision ? live.status : plan.status;
}

// Only offer activities playable on this bank. Their normal rules still
// decide reachability, progress and rewards. Neither is a departure condition.
export function wayside(s:World,c:RegionCatalog){
  const here=c.all[s.player.region];
  if(!(s.whitebriar?.victory||s.caravan==='join') || !here?.episode?.site || localEncounters(s).some(activeEncounter))return;
  const sky=nightSky(s,c);
  if(sky?.open)return;
  const pool=shoal(c,here);
  if(sky?.steps.length && !sky.complete)return {act:'sky:page',name:'接着连「'+sky.f.name+'」',hint:'手记里还留着上次的星图。'};
  if(pool && !s.fishBook?.[nextFish(s,pool.water)])
    return {act:'sketch:find',name:'去水边画鱼',hint:'水里有鱼影，可以过去画一张。'};
  if(sky && !sky.complete)
    return {act:'sky:page',name:'一起认星 · '+sky.f.name,hint:'手记里的「'+sky.f.name+'」还没连过。'};
}

// A request made after finishing a visit goes straight to a new chapter.
// It has no reservation record, but the traveler still needs a waybill.
export function directDeparture(s:World,c:RegionCatalog,blocked=false) {
  const chapter=currentChapter(s);
  if(!chapter || chapter.kind!=='chapter' || chapter.result || chapterRegions(s,c,chapter).length)return;
  const plan=displayedPlan(s,c);
  if(plan && plan.status!=='cancelled')return;
  const spot=c.locate(chapter.anchorId);
  const paused=!!s.directorPaused;
  const pastime=!blocked && !paused?wayside(s,c):undefined;
  const action=paused?'这份路引还在。到旅程目标里就能恢复。':blocked?'路引还在手记里，查看进度就能了解原因。':
    (pastime?.hint??'沿途可以自由走动。')+'路通时会标出入口。';
  return {title:paused?'旅程已暂缓':blocked?'再看看路引':'下一站的路引',action,
    location:spot?spot.region.name+' · '+spot.place.name:'',canAsk:false,anchorId:chapter.anchorId,pastime,goal:chapter.goal};
}

export function departureNote(s:World,c:RegionCatalog,live?:Progress) {
  const plan=displayedPlan(s,c),chapter=currentChapter(s);
  if(!plan || !chapter?.result || plan.parentChapterRoot!==chapter.rootEventId) return;
  const status=nextStopStatus(s,live);
  if(!status || status==='cancelled' || status==='promoted') return;
  const spot=c.locate(plan.bindingAnchorId ?? plan.anchorId);
  const location=spot?spot.region.name+' · '+spot.place.name:'';
  const trouble=['stale','failed','budget_exhausted','stop_unknown'].includes(status);
  const canAsk=!trouble && !plan.departureEventId && plan.status==='binding' &&
    !!plan.bindingEventId && plan.parentResultEventId===chapter.result.eventId;
  const near=spot?.region.id===s.player.region && inReach(s.player,spot.place);
  const pastime=!trouble && status!=='prepared'?wayside(s,c):undefined;
  const wait=plan.departureEventId?'出发的口信已送到。':near?'就在这里出发。':'路通后会标出入口。';
  const action=status==='stop_unknown'?'新去处已记下。打开「新地图进度」核对作者状态。':
    status==='budget_exhausted'?'补充作者额度后重新启动游戏，再到手记里继续这份路引。':
    status==='failed' && live?.generation?.canResume?'翻开手记，选择「下一站」继续这份路引。':
    trouble?'这条路还没接通。打算已经保留，可以检查路引或另选去处。':
    status==='prepared'?'正在核对沿途的经历。接通后会标出入口。':
    wait+(pastime?.hint??(near||plan.departureEventId?'不必在原地等，路通后会提醒你。':'可以先过去，也可以在附近走走。'));
  return {title:trouble?'再看看路引':'下一站的路引',action,location,canAsk,status,anchorId:spot?.place.id,pastime};
}

export function tripNotice(s:World) {
  const t=s.shortTrip;
  if(t?.state!=='active')return '';
  return '<div class="trip-notice"><strong>'+esc(t.consent.goal)+'</strong>　走过 '+t.visits.length+'/2 站，约到'+
    esc(t.consent.through)+'。改道或离队后不再备后面的路，已经去过的地方仍能回访。'+button('trip-leave','退出同行')+'</div>';
}

export function chapterChoices(s:World,c:RegionCatalog,originId?:string,allowTrips=true) {
  const chapter=currentChapter(s);
  if(!chapter?.result) return '';
  if(!(s.whitebriar?.victory||s.caravan==='join')) return '<p>向伊芙报名随商队出发，或打开断旗关后再定下一段旅程。</p>'+button('close','合上手记');
  const from=originId && chapterPlace(s,c,originId);
  const next=from || chapterPlace(s,c);
  if(!next) return '<p>回到有人带路的地方，或找一块路牌，就能再出发。</p>'+button('close','合上手记');
  const offers=chapter.result.nextGoals?.flatMap((goal,i)=>{
    const place=chapterPlace(s,c,goal.anchorId);
    if(!place || chapter.refusedGoals?.includes(i)) return [];
    return ['<div><p>'+esc(goal.words)+'　出发处　'+esc(place.region.name)+' · '+esc(place.place.name)+'</p><div class="book-actions">'+
      button('chapter-accept:'+i,'选这个目标')+button('chapter-decline:'+i,'收起这条建议')+'</div></div>'];
  }).join('') ?? '';
  return '<div class="chapter-goals">'+bookOffers(s,c,allowTrips)+offers+'<label for="chapter-intent">下一段想去哪儿，做什么？</label>'+
    '<input id="chapter-intent" required minlength="2" maxlength="100" placeholder="写下自己的目标"'+
    (from?' data-origin="'+esc(from.place.id)+'"':'')+'>'+
    '<p id="chapter-start">出发处　'+esc(next.region.name)+' · '+esc(next.place.name)+'</p><div class="book-actions">'+
    button('chapter-custom','定下新目标')+button('close','先自由探索')+'</div></div>';
}

export function nextStopPage(s:World,c:RegionCatalog,live?:Progress,originId?:string,allowTrips=true) {
  const chapter=currentChapter(s),plan=displayedPlan(s,c);
  const status=plan && nextStopStatus(s,live);
  const place=chapterPlace(s,c,originId),active=chapter && !chapter.result && status!=='promoted';
  const pending=plan && plan.parentChapterRoot===chapter?.rootEventId && status && !['cancelled','promoted'].includes(status);
  if(chapter?.result && !pending) {
    return '<article class="book-detail chapter-detail next-stop"><h3 tabindex="-1">下一站</h3>'+
      (status==='cancelled'?'<p>上一份路引已撤回。</p>':'')+chapterChoices(s,c,originId,allowTrips)+'</article>';
  }
  const job=pending && live?.planId===plan.planId && live.revision===plan.revision?live.generation:undefined;
  const resume=status==='failed' && job?.canResume;
  const extra=resume && (job.budget?.remainingProductionMs===0 || !!job.budget?.reserveForReviewMs);
  const note=departureNote(s,c,live);
  const summary=plan && status?'<p><strong>'+esc(plan.words)+'</strong></p><p role="status">'+esc(nextStopLabel(status,job))+'</p>'+
    (job?.authorChanged?'<p>待接手 · '+esc(job.nextAuthor ?? '当前作者')+'</p>':'')+
    (note?(!resume?'<p>'+esc(note.action)+'</p>':'')+(note.location?'<p class="book-place">出发处 · '+esc(note.location)+'</p>':''):''):'';
  const roads=possibleRoads(s,c),clues=fieldClues(s,c);
  const suggestions=(clues?'<p>'+esc(clues)+'</p>':'')+
    (roads.length?'<p class="book-place">顺路想想 · 选了只填入草稿</p><div class="book-actions">'+
      roads.map(road=>button('consider:'+road.id,road.label)).join('')+'</div>':'');
  const form=active && place?suggestions+'<label for="upcoming-intent">办完眼前的事，接下来想去哪里？</label>'+
    '<input id="upcoming-intent" required minlength="2" maxlength="100" placeholder="写下想去的地方或想做的事">'+
    '<p class="book-place">出发处　'+esc(place.region.name)+' · '+esc(place.place.name)+'</p><div class="book-actions">'+
    button('upcoming-save',pending?'改成这个打算':'请先准备路引')+'</div>':'';
  const direct=directDeparture(s,c);
  if(direct) return '<article class="book-detail chapter-detail next-stop"><h3 tabindex="-1">'+esc(direct.title)+'</h3>'+
    tripNotice(s)+'<p><strong>'+esc(direct.goal)+'</strong></p><p class="book-place">出发处　'+esc(direct.location)+'</p><div class="book-actions">'+
    button('direct-depart','我现在想出发')+button('menu-generation','查看详细进度')+button('chapter-open','旅程目标')+
    (direct.pastime?button(direct.pastime.act,direct.pastime.name):'')+button('close','合上手记')+'</div>'+
    (form?'<details class="next-stop-editor"><summary>提前安排再下一站的打算</summary>'+form+'</details>':'')+'</article>';
  const routeHelp=!summary && !form?'<p>找附近的人或路牌问路，也可以先看看这段旅程的目标。</p>'+button('chapter-open','旅程目标'):'';
  const editor=pending && form?'<details class="next-stop-editor"><summary>更改下一站</summary>'+form+'</details>':form;
  const repairLabel=job?.authorChanged?'确认由当前作者续稿':job?.retryReading?'只重试审读':job?.finalReview?'修正文字，再审一次':job?.canRecheck?'用新版重新检查原稿':'从这份草稿继续';
  const repair=!resume?'':!extra?button('upcoming-retry',repairLabel):job.budget?.initialLimitMs?
    button('upcoming-extend','追加 '+Math.min(120,job.budget.initialLimitMs/1000)+' 秒，'+repairLabel):'';
  const chooseOther=pending && chapter?.result && ['stale','failed','budget_exhausted'].includes(status)?
    button('chapter-open','另选去处'):'';
  return '<article class="book-detail chapter-detail next-stop"><h3 tabindex="-1">下一站</h3>'+summary+tripNotice(s)+bookOffers(s,c,allowTrips)+
    editor+routeHelp+'<div class="book-actions">'+
    (pending && note?.canAsk?button('upcoming-depart','我现在想出发'):'')+
    (note?.pastime?button(note.pastime.act,note.pastime.name):'')+
    repair+chooseOther+(pending && s.shortTrip?.state!=='active'?button('upcoming-cancel','撤回这份路引'):'')+(plan?button('menu-generation','查看详细进度'):'')+
    button('close',active?'先忙眼前的事':'合上手记')+'</div></article>';
}
