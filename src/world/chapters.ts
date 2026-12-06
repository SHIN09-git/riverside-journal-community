import type {RegionCatalog} from '../../content/seed/regions';
import {chapterIntentActor,upcomingIdentity,upcomingIntentActor,type JourneyChapter} from '../contracts/chapter';
import {episodeState} from '../contracts/episode';
import {white} from '../contracts/whitebriar';
import {eventIdAt,appendEvent} from './events';
import {routeTo} from './navigation';
import type {PlayerEventV2} from '../contracts/observation';
import type {World} from './store';

export function currentChapter(s:World):JourneyChapter|undefined {
  const saved=s.chapters?.at(-1);
  if(saved) return saved;
  const first=s.whitebriar?.destination;
  if(first) return {rootEventId:first.eventId,intentEventId:first.eventId,goal:first.words,
    kind:'opening',anchorId:white.gate,sourceRegion:white.pass};
}

export function chapterRegions(s:World,catalog:RegionCatalog,chapter:JourneyChapter) {
  return s.activePackages.flatMap(ref=>{
    const r=catalog.all[ref.regionId];
    if(r?.journey?.rootEventId===chapter.rootEventId)
      return [{id:r.id,...r.journey}];
    if(chapter.kind==='opening' && !r?.journey && r?.episodeOrigin===white.village &&
      r.episode?.site && r.episode.anchor===white.gate && r.causeEventIds?.includes(chapter.intentEventId))
      return [{id:r.id,rootEventId:chapter.rootEventId,intentEventId:chapter.intentEventId,depth:1}];
    return [];
  }).filter(r=>r.intentEventId===chapter.intentEventId);
}

export function chapterPlace(s:World,catalog:RegionCatalog,anchorId?:string) {
  const usable=(id:string)=>{
    const spot=catalog.locate(id);
    if(spot && s.facts.visited.includes(spot.region.id) &&
      ['elder','merchant','speaker','ferryman','sign','overlook','rest'].includes(spot.place.kind) &&
      (spot.region.id===s.player.region || routeTo(s,catalog,spot.region.id).path.length)) return spot;
  };
  if(anchorId) return usable(anchorId);
  const places=catalog.get(s.player.region).places;
  const nearby=[...places].sort((a,b)=>Math.abs(a.x-s.player.x)+Math.abs(a.y-s.player.y)-Math.abs(b.x-s.player.x)-Math.abs(b.y-s.player.y));
  for(const place of nearby) {
    const spot=usable(place.id);
    if(spot) return spot;
  }
  return usable(currentChapter(s)?.anchorId ?? white.ivy) ?? usable(white.ivy);
}

export const normalizeChapterGoal=(words:string)=>words.normalize('NFKC').replace(/[\p{P}\p{Z}]/gu,'');
export function chapterEarlyLead(s:World,catalog:RegionCatalog) {
  const chapter=currentChapter(s),region=catalog.get(s.player.region),lead=region.earlyLead;
  if(!chapter || chapter.result || !region.episode || !lead || !chapterRegions(s,catalog,chapter).some(ref=>ref.id===region.id)) return;
  const steps=episodeState(region.episode,s.decisions?.[region.id]).steps;
  if(steps.some(({node,choice})=>node.id===lead.after.nodeId && node.choices.indexOf(choice)===lead.after.choiceIndex) &&
    chapterPlace(s,catalog,lead.anchorId)) return lead;
}

export function chapterStartPlace(s:World,catalog:RegionCatalog,words:string,anchorId?:string) {
  if(anchorId) return chapterPlace(s,catalog,anchorId);
  const normalized=normalizeChapterGoal(words);
  const suggestion=[...(s.chapters ?? [])].reverse().flatMap(chapter=>chapter.result?.nextGoals ?? [])
    .find(goal=>normalizeChapterGoal(goal.words)===normalized && chapterPlace(s,catalog,goal.anchorId));
  return chapterPlace(s,catalog,suggestion?.anchorId);
}

export function openUpcomingBinding(s:World,catalog:RegionCatalog,events?:PlayerEventV2[]) {
  const plan=s.upcomingPlan,chapter=currentChapter(s);
  if(!plan || !['queued','binding'].includes(plan.status) || plan.branchId!==s.branchId || !chapter?.result || !s.whitebriar?.victory ||
    chapter.rootEventId!==plan.parentChapterRoot || chapter.intentEventId!==plan.parentIntentEventId) return;
  if(plan.status==='binding' && chapterPlace(s,catalog,plan.bindingAnchorId)?.region.id===plan.bindingSourceRegion) return;
  const spot=chapterPlace(s,catalog,plan.anchorId) ?? chapterPlace(s,catalog);
  if(!spot) return;
  const before=structuredClone(s), bindingEventId=eventIdAt(s,s.eventSeq+1), parentResultEventId=chapter.result.eventId;
  Object.assign(plan,{status:'binding',bindingEventId,parentResultEventId,
    bindingAnchorId:spot.place.id,bindingSourceRegion:spot.region.id});
  (s.intentEvents ??= {})[upcomingIntentActor]=bindingEventId;
  appendEvent(before,s,'quest','行纪开始衔接下一段旅程。',{
    kind:'upcoming_plan_binding',targetIds:[spot.place.id],causeEventIds:[plan.selectedAtEventId,parentResultEventId],
    payload:{...upcomingIdentity(plan),selectedAtEventId:plan.selectedAtEventId,parentResultEventId,
      anchorId:spot.place.id,sourceRegion:spot.region.id,words:plan.words,profile:plan.profile}
  },'system',events);
}

export function settleChapter(s:World,catalog:RegionCatalog,events?:PlayerEventV2[]) {
  const chapter=s.chapters?.at(-1);
  if(!chapter || chapter.result) return;
  const ids=new Set(chapterRegions(s,catalog,chapter).map(r=>r.id));
  if(Object.values(s.promiseLedger ?? {}).some(p=>ids.has(p.regionId) && ['progress','deferred'].includes(p.state))) return;
  const ledger=Object.values(s.experienceLedger ?? {});
  for(const id of ids) {
    const region=catalog.get(id), episode=region.episode;
    if(!episode) continue;
    const state=episodeState(episode,s.decisions?.[id]),step=state.steps.at(-1);
    const ending=step && !state.node ? episode.playContract?.chapterEnds?.find(e=>
      e.nodeId===step.node.id && e.choiceIndex===step.node.choices.indexOf(step.choice)) : undefined;
    const proof=ledger.find(e=>e.regionId===id && e.state==='resolved' &&
      (ending ? e.nodeId===ending.nodeId : region.mechanic && region.journey?.depth===1 && e.nodeId.startsWith('mechanic/cross/')));
    if(!proof) continue;
    const before=structuredClone(s), eventId=eventIdAt(s,s.eventSeq+1);
    const previous=s.chapters?.at(-2);
    const refused = new Set(previous?.refusedGoals?.flatMap(index=>{
      const offer=previous.result?.nextGoals?.[index];
      return offer ? [normalizeChapterGoal(offer.words)] : [];
    }));
    const nextGoals=ending?.nextGoals?.map(goal=>({...goal,
      anchorId:goal.anchorId.includes('/')?goal.anchorId:id.slice(0,id.lastIndexOf('/')+1)+goal.anchorId
    })).filter(goal=>!refused.has(normalizeChapterGoal(goal.words)) && chapterPlace(s,catalog,goal.anchorId));
    const result=ending?.state ?? 'completed';
    chapter.result={state:result,eventId,text:proof.summary,...(nextGoals?.length && {nextGoals})};
    (s.intentEvents ??= {})[chapterIntentActor]=eventId;
    appendEvent(before,s,'quest','旅程告一段落。'+proof.summary,
      {kind:'chapter_transition',targetIds:[id],causeEventIds:[chapter.rootEventId,proof.eventId],
        payload:{rootEventId:chapter.rootEventId,state:result}},'world',events);
    return;
  }
}
