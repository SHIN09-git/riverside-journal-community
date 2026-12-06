import type {RegionCatalog} from '../../content/seed/regions';
import {episodeState} from '../contracts/episode';
import type {UpcomingPlanStatus} from '../contracts/chapter';
import {chapterPlace,chapterRegions,currentChapter} from '../world/chapters';
import type {World} from '../world/store';
import {escapeHtml as esc} from './text';

type Plan=NonNullable<World['upcomingPlan']>;
type Progress=Pick<Plan,'planId'|'revision'> & {status:UpcomingPlanStatus};
const labels:Record<UpcomingPlanStatus,string>={queued:'已记下，等候准备',preparing:'正在准备下一站',prepared:'路引已备好',
  binding:'正在核对出发时的情况',promoted:'路引已接入',cancelled:'已撤回',stale:'原路引已不适用',failed:'这次准备未能完成'};
const button=(action:string,text:string)=>'<button class="action" data-act="'+esc(action)+'">'+esc(text)+'</button>';

export function earlyLead(s:World,c:RegionCatalog) {
  const chapter=currentChapter(s),region=c.get(s.player.region),lead=region.earlyLead;
  if(!chapter || chapter.result || !region.episode || !lead || !chapterRegions(s,c,chapter).some(ref=>ref.id===region.id)) return;
  const steps=episodeState(region.episode,s.decisions?.[region.id]).steps;
  if(steps.some(({node,choice})=>node.id===lead.after.nodeId && node.choices.indexOf(choice)===lead.after.choiceIndex) &&
    chapterPlace(s,c,lead.anchorId)) return lead;
}

export function nextStopStatus(s:World,live?:Progress) {
  const plan=s.upcomingPlan;
  if(!plan) return;
  return live?.planId===plan.planId && live.revision===plan.revision ? live.status : plan.status;
}

export function nextStopPage(s:World,c:RegionCatalog,live?:Progress,originId?:string) {
  const chapter=currentChapter(s),plan=s.upcomingPlan,status=nextStopStatus(s,live),lead=earlyLead(s,c);
  const place=chapterPlace(s,c,originId),active=chapter && !chapter.result;
  const pending=plan && plan.parentChapterRoot===chapter?.rootEventId && status && !['cancelled','promoted','failed','stale'].includes(status);
  const summary=plan && status?'<p><strong>'+esc(plan.words)+'</strong></p><p role="status">'+esc(labels[status])+'</p>':'';
  const form=active && place?'<label for="upcoming-intent">办完眼前的事，接下来想去哪里？</label>'+
    '<input id="upcoming-intent" required minlength="2" maxlength="100" placeholder="写下想去的地方或想做的事">'+
    '<p class="book-place">从'+esc(place.region.name)+'的'+esc(place.place.name)+'托人备路。</p><div class="book-actions">'+
    button('upcoming-save',pending?'改成这个打算':'请先准备路引')+(lead && (!pending || lead.words!==plan.words)?button('upcoming-lead',lead.label):'')+'</div>':'';
  return '<article class="book-detail chapter-detail next-stop"><h3 tabindex="-1">下一站</h3>'+summary+
    (active?'<p>眼下的目标是「'+esc(chapter.goal)+'」。</p>':'')+form+'<div class="book-actions">'+
    (pending && chapter?.result && !plan.departureEventId?button('upcoming-depart','我现在想出发'):'')+
    (pending?button('upcoming-cancel','撤回这份路引'):'')+(plan?button('menu-generation','查看详细进度'):'')+
    button('close',active?'先忙眼前的事':'合上手记')+'</div></article>';
}
