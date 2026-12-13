import type {RegionCatalog} from '../../content/seed/regions';
import {coastGoals,shortTrips} from '../contracts/coast';
import {upcomingIdentity,upcomingIntentActor,type ShortTrip,type UpcomingPlan} from '../contracts/chapter';
import type {PlayerEventV2} from '../contracts/observation';
import {chapterPlace,chapterRegions,currentChapter,type Invitation} from './chapters';
import {appendEvent,containsEvent,eventIdAt} from './events';
import type {World} from './store';

export function consentFor(s:World,invite:Invitation,eventId:string) {
  if(!invite.trip || !invite.record)return;
  const trip=shortTrips[invite.trip];
  const consent={version:1 as const,key:invite.trip,limit:2 as const,goal:trip.goal,through:trip.through,
    triggerEventId:invite.link.triggerEventId,seenEventId:invite.record.seenEventId,by:'player' as const,revision:s.eventSeq+1};
  s.shortTrip={consent,acceptedAt:eventId,visits:[],branchId:s.branchId,state:'active'};
  return consent;
}

function belongs(p:UpcomingPlan|undefined,t:ShortTrip){
  return p?.selectedAtEventId===t.acceptedAt || p?.derived?.consentId===t.acceptedAt;
}
export function endTrip(s:World,t:ShortTrip,reason:'withdrawn'|'expired'|'arrived') {
  const p=s.upcomingPlan;
  if(p && belongs(p,t) && (p.status==='queued'||p.status==='binding')) {
    p.status='cancelled';p.revision++;
    delete s.intentEvents?.[upcomingIntentActor];
  }
  t.state=reason;
  t.endedBy=eventIdAt(s,s.eventSeq+1);
  return {kind:'trip_ended' as const,targetIds:[s.player.region],
    causeEventIds:[t.acceptedAt,...t.visits.map(v=>v.eventId)],
    payload:{consentId:t.acceptedAt,revision:t.consent.revision,reason}};
}

export function validTrip(s:World,t:ShortTrip) {
  const {consent:a,visits}=t,term=shortTrips[a.key];
  const proof=s.invitations?.find(i=>i.triggerEventId===a.triggerEventId);
  return t.state==='active' && t.branchId===s.branchId && !t.endedBy && visits.length<a.limit &&
    a.goal===term.goal && term.through===a.through && proof?.state==='accepted' && proof.seenEventId===a.seenEventId &&
    proof.answerEventId===t.acceptedAt && [a.triggerEventId,a.seenEventId,t.acceptedAt].every(id=>containsEvent(s,id)) &&
    a.revision===Number(t.acceptedAt.split(':')[1]) && visits.every(v=>containsEvent(s,v.eventId)&&
      s.activePackages.some(r=>r.contentHash===v.contentHash&&r.regionId===v.regionId) && s.facts.visited.includes(v.regionId));
}

export function derivedAllowed(s:World,p:UpcomingPlan) {
  const t=s.shortTrip,leg=p.derived;
  if(p.source!=='derived-trip')return !leg;
  if(!t || !validTrip(s,t) || t.visits.length!==1 || !leg)return false;
  return leg.arrivalId===t.visits[0].eventId && p.parentChapterRoot===t.visits[0].chapterId &&
    leg.consentId===t.acceptedAt && leg.consentRevision===t.consent.revision && p.words===coastGoals[shortTrips[t.consent.key].last];
}

// Called after committed world actions, never on activation, redraw or an
// observation heartbeat. Only a genuine first arrival spends a leg.
export function advanceTrip(s:World,c:RegionCatalog,entry:string|undefined,events:PlayerEventV2[]|undefined,enabled:boolean){
  const t=s.shortTrip;
  if(!t||t.state!=='active')return;
  const p=s.upcomingPlan,chapter=currentChapter(s),term=shortTrips[t.consent.key];
  const end=(reason:'expired'|'arrived'|'withdrawn')=>{
    const before=structuredClone(s);
    const detail=endTrip(s,t,reason);
    appendEvent(before,s,'quest',reason==='arrived'?'到了约好的最后一站。接下来的路由你自己定。':
      '这趟同行就到这里。已经走过的路还在。',detail,'system',events);
  };
  if(!chapter || !validTrip(s,t)) {end('expired');return;}
  const ordered=chapter.orderedBy??chapter.intentEventId;
  const owner=t.visits.length ? p?.derived?.consentId===t.acceptedAt && ordered===p.selectedAtEventId : ordered===t.acceptedAt;
  const pending=p && (p.status==='queued'||p.status==='binding');
  if(!enabled || chapter.result && chapter.result.state!=='completed') {end('expired');return;}
  if(pending && !belongs(p,t) || !pending && !owner || p?.status==='cancelled' && belongs(p,t)) {end('withdrawn');return;}
  if(!entry || !owner || pending || !chapterRegions(s,c,chapter).some(r=>r.id===s.player.region))return;
  const region=c.get(s.player.region);
  if(!region.contentHash||t.visits.some(v=>v.regionId===region.id||v.chapterId===chapter.rootEventId))return;
  const leg=t.visits.length?term.last:term.first;
  if(chapter.goal!==coastGoals[leg]){end('expired');return;}
  t.visits.push({eventId:entry,regionId:region.id,contentHash:region.contentHash,chapterId:chapter.rootEventId});
  if(t.visits.length===t.consent.limit){end('arrived');return;}
  const id=region.id.slice(0,region.id.lastIndexOf('/')+1)+'dock';
  const anchor=chapterPlace(s,c,id);
  if(!anchor||anchor.region.id!==region.id){end('expired');return;}
  const before=structuredClone(s),selectedAtEventId=eventIdAt(s,s.eventSeq+1);
  const derived={consentId:t.acceptedAt,consentRevision:t.consent.revision,arrivalId:entry,leg:2 as const};
  const plan:UpcomingPlan={planId:crypto.randomUUID(),branchId:s.branchId,revision:1,source:'derived-trip',derived,selectedAtEventId,
    parentChapterRoot:chapter.rootEventId,parentIntentEventId:chapter.intentEventId,words:coastGoals[term.last],
    anchorId:id,sourceRegion:region.id,status:'queued',profile:s.productionProfile??'standard'};
  s.upcomingPlan=plan;
  (s.intentEvents??={})[upcomingIntentActor]=selectedAtEventId;
  appendEvent(before,s,'quest','按原来的约定，船家开始为去'+term.through+'的那一程备船。',{
    kind:'upcoming_plan_derived',targetIds:[id],causeEventIds:[...new Set([t.acceptedAt,chapter.intentEventId,entry])],
    payload:{...upcomingIdentity(plan),source:'derived-trip',derived,anchorId:id,sourceRegion:region.id,words:plan.words,profile:plan.profile}
  },'system',events);
}
