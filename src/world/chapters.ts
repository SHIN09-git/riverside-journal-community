import {canTravel} from './caravan';
import type {InvitationLink,InvitationRecord} from '../contracts/chapter';
import {offeredTrip} from '../contracts/coast';
import type {RegionCatalog} from '../../content/seed/regions';
import {chapterIntentActor,upcomingIdentity,upcomingIntentActor,type JourneyChapter} from '../contracts/chapter';
import {episodeState} from '../contracts/episode';
import {white} from '../contracts/whitebriar';
import {containsEvent,eventIdAt,appendEvent} from './events';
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
// Re-read the signed region and the player's actual choice each time. A saved
// invitation is a bookmark, never a source of words, permission or rewards.
export function chapterInvitation(s:World,catalog:RegionCatalog,trigger?:string) {
  const chapter=currentChapter(s);
  if(!chapter || chapter.result && chapter.result.state!=='completed')return;
  const prior=trigger?s.invitations?.find(i=>i.triggerEventId===trigger):undefined;
  if(prior && prior.parentIntentEventId!==chapter.intentEventId)return;
  const region=catalog.all[prior?.regionId??s.player.region],lead=region?.earlyLead;
  if(!region?.episode || !lead || !chapterRegions(s,catalog,chapter).some(ref=>ref.id===region.id))return;
  const step=episodeState(region.episode,s.decisions?.[region.id]).steps.find(({node,choice})=>
    node.on==='choice' && node.id===lead.after.nodeId && node.choices.indexOf(choice)===lead.after.choiceIndex);
  const spot=chapterPlace(s,catalog,lead.anchorId);
  if(!step || !spot || !region.contentHash)return;
  const ledger=Object.values(s.experienceLedger??{}).filter(e=>e.regionId===region.id && e.contentHash===region.contentHash);
  const proof=ledger.find(e=>e.nodeId===step.node.id && (e.state==='engaged'||e.state==='resolved'));
  if(!proof || !containsEvent(s,proof.eventId) || trigger && proof.eventId!==trigger || ledger.some(e=>e.state==='declined'))return;
  const issuerId=step.node.at.includes('/')?step.node.at:region.id.slice(0,region.id.lastIndexOf('/')+1)+step.node.at;
  const speaker=catalog.locate(issuerId);
  // A local speaker or signed notice knows its own offer. A note carried
  // through a gate is not dialogue attributed to a stranger at the dock.
  if(!speaker || !s.facts.visited.includes(speaker.region.id))return;
  const link:InvitationLink={triggerEventId:proof.eventId,contentHash:region.contentHash,regionId:region.id,issuerId,
    anchorId:lead.anchorId,parentIntentEventId:chapter.intentEventId};
  const record=prior??s.invitations?.find(i=>i.triggerEventId===proof.eventId);
  if(record && (Object.entries(link).some(([k,v])=>record[k as keyof InvitationLink]!==v) ||
      !containsEvent(s,record.seenEventId) || record.answerEventId && !containsEvent(s,record.answerEventId)))return;
  if(chapter.result && !record)return;
  const words=normalizeChapterGoal(lead.words);
  if(!words || (s.chapters??[chapter]).some(c=>[c.goal,...(c.goalHistory??[])].some(w=>normalizeChapterGoal(w)===words)) ||
     (s.chapters??[]).some(c=>c.refusedGoals?.some(i=>normalizeChapterGoal(c.result?.nextGoals?.[i]?.words??'')===words)))return;
  const trip=offeredTrip(chapter.goal,step.node.id,step.node.at,lead.words);
  return {link,record,lead,speaker,spot,trip};
}
export type Invitation=NonNullable<ReturnType<typeof chapterInvitation>>;
export function openOffer(i:Invitation|undefined):i is Invitation {
  return !!i && (!i.record || i.record.state==='seen'||i.record.state==='later');
}
export function seenInvitations(s:World,catalog:RegionCatalog) {
  const chapter=currentChapter(s);
  return (s.invitations??[]).filter(i=>i.parentIntentEventId===chapter?.intentEventId)
    .map(i=>chapterInvitation(s,catalog,i.triggerEventId)).filter(openOffer);
}
export function chapterEarlyLead(s:World,catalog:RegionCatalog) {
  if(currentChapter(s)?.result)return;
  const i=chapterInvitation(s,catalog);
  if(openOffer(i))return i.lead;
}
export function answerInvitation(s:World,invitation:Invitation,state:InvitationRecord['state'],eventId:string) {
  const record=s.invitations?.find(i=>i.triggerEventId===invitation.link.triggerEventId);
  if(record) {
    record.state=state;
    record.answerEventId=eventId;
  }else if(state==='seen') (s.invitations??=[]).push({...invitation.link,version:1,state,seenEventId:eventId});
}
export function expireInvitations(s:World,catalog:RegionCatalog,events?:PlayerEventV2[]) {
  for(const i of s.invitations??[]) {
    if(!['seen','later'].includes(i.state)||chapterInvitation(s,catalog,i.triggerEventId))continue;
    const {version,seenEventId,answerEventId,state,...link}=i;
    i.state='expired';
    i.answerEventId=appendEvent(s,s,'quest','这张路条已不再适用。',{kind:'invitation_changed',
      targetIds:[i.issuerId],causeEventIds:[seenEventId],payload:{...link,state:'expired'}},'system',events);
  }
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
  if(!plan || !['queued','binding'].includes(plan.status) || plan.branchId!==s.branchId || !chapter?.result || !canTravel(s) ||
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
    // Keep the regular ending. De-duplicate the early offer, including silent,
    // refused or now invalid repeats. A seen live offer keeps its own provenance.
    for(const regionId of ids) {
      const clue=catalog.get(regionId).earlyLead;
      if(clue) refused.add(normalizeChapterGoal(clue.words));
    }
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
