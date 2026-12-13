import {river} from '../../content/seed/water-day';
import {white} from '../contracts/whitebriar';
import type {RegionCatalog} from '../../content/seed/regions';
import {isPerson} from '../../content/seed/people';
import {episodesForQuestion,eventPlace,experiences,stepWitnesses} from './episodes';
import {episodeState} from '../contracts/episode';
import {goals,type Goal} from './goals';
import type {World} from './store';
import {describeRoad,roadDestination} from '../contracts/connections';
import {serviceOpen} from './patches';
import {currentChapter} from './chapters';

export type Inquiry = {id:string; subjectEventId:string; personId:string};

// When the person who sent us never witnessed the ending, the player
// tells it. Only use an ending this save resolved, never an unchosen branch.
function travelersAccount(s:World,e:ReturnType<typeof experiences>[number],speaker:string,subject:string) {
  if(!e.completed || e.declined || e.module || e.episode.anchor!==speaker)return;
  const last=e.steps.at(-1);
  if(!last || last.node.id===subject || stepWitnesses(e.region,last.node,last.choice).has(speaker))return;
  const receipt=Object.values(s.experienceLedger??{}).find(x=>x.state==='resolved' &&
    x.contentHash===e.ref.contentHash && x.nodeId===last.node.id);
  const journey=e.region.journey;
  const result=journey && s.chapters?.find(ch=>ch.rootEventId===journey.rootEventId && ch.intentEventId===journey.intentEventId)?.result;
  if(result?.state==='completed' && receipt?.summary===result.text)return result.text;
}

export function questionsFor(s:World,catalog:RegionCatalog,personId:string) {
  const questions:{subjectEventId:string;label:string;localRegion?:string}[]=[];
  const person=catalog.locate(personId);
  const chapter=currentChapter(s);
  if(person && chapter?.kind==='chapter' && !chapter.result && chapter.anchorId===personId)
    questions.push({subjectEventId:chapter.intentEventId,label:isPerson(person.place)?'我上次说的去处，有消息了吗？':'查看上次留下的路引'});
  if(personId===white.gate && s.whitebriar?.victory && s.whitebriar.destination) {
    questions.push({subjectEventId:s.whitebriar.destination.eventId,label:'按路引出关'});
    return questions;
  }
  if(!person || !isPerson(person.place)) return questions;
  const promise=s.intentEvents?.[river.elder];
  if(personId===white.ivy && s.whitebriar?.destination) questions.push({subjectEventId:s.whitebriar.destination.eventId,label:'伊芙，路引上那一站有消息吗？'});
  if(personId===river.elder && promise) questions.push({subjectEventId:promise,label:'婆婆，上次托您打听的事有消息吗？'});
  const day=s.waterDay;
  if(day?.allocationEvent) {
    if(personId===river.miller && day.allocation==='mill')
      questions.push({subjectEventId:day.allocationEvent,label:serviceOpen(s,river.mill)?
        '水轮转起来后，河下游有什么消息？':'上次给西槽放水后，河下游有什么消息？'});
    if(personId===river.grower && day.allocation==='nursery')
      questions.push({subjectEventId:day.allocationEvent,label:'给药畦放水后，旧渠那边怎么样了？'});
  }
  // A field event can introduce its own witness. Moving someone elsewhere does not give them a remote conversation.
  const settled=new Map(Object.values(s.experienceLedger ?? {}).filter(entry=>entry.state==='engaged' || entry.state==='resolved')
    .map(entry=>[entry.contentHash+'|'+entry.nodeId,entry]));
  const witnessed=experiences(s,catalog).flatMap(e=>e.steps.flatMap(({node,choice})=>{
    if(!stepWitnesses(e.region,node,choice).has(personId)) return [];
    const step=settled.get(e.ref.contentHash+'|'+node.id);
    if(!step)return [];
    const account=!choice.witness && travelersAccount(s,e,personId,node.id) &&
      !episodesForQuestion(s,catalog,step.eventId).size;
    return [{seq:step.eventSeq,regionId:e.region.id,subjectEventId:step.eventId,label:account?
      '想听听我在「'+e.region.name+'」遇到了什么吗？':'「'+e.region.name+'」后来怎么样了？'}];
  })).sort((a,b)=>b.seq-a.seq);
  const latest=witnessed[0],pinned=witnessed.find(q=>q.regionId===s.pinnedGoal);
  if(latest) questions.unshift(latest);
  if(pinned && pinned!==latest) questions.unshift(pinned);
  for(const [roadId,subjectEventId] of Object.entries(s.firstPassages ?? {}).reverse()) {
    const road=catalog.connections[roadId];
    if(road?.mode==='walk' && road.ends.some(end=>end.region===person.region.id))
      questions.push({subjectEventId,localRegion:person.region.id,label:'我走过'+describeRoad(road).name+'，这边有什么新动静？'});
  }
  return questions;
}

type Answer={hash:string;regionId:string;title:string;goal?:Goal;reply:string;detail?:string;
  account?:string;recall?:boolean;witnessEventId?:string};
export function answerFor(s:World,catalog:RegionCatalog,subjectEventId:string,speaker?:string):Answer|undefined {
  const linkedIds=episodesForQuestion(s,catalog,subjectEventId);
  const linked=s.activePackages.filter(ref=>linkedIds.has(ref.regionId));
  // No new episode yet. Recall only the speaker's part of the chosen path.
  if(!linked.length) {
    if(!speaker) return;
    const receipt=Object.values(s.experienceLedger ?? {}).find(entry=>entry.eventId===subjectEventId &&
      (entry.state==='engaged' || entry.state==='resolved'));
    if(!receipt) return;
    const e=experiences(s,catalog).find(e=>e.ref.contentHash===receipt.contentHash);
    const step=e?.steps.find(step=>step.node.id===receipt.nodeId);
    if(!e || !step || !stepWitnesses(e.region,step.node,step.choice).has(speaker)) return;
    const witness=step.choice.witness;
    const direct=witness && eventPlace(e.region,witness.at)===speaker;
    const account=!witness && travelersAccount(s,e,speaker,step.node.id);
    const reply=direct ? witness.text : account ? '你翻到「'+e.region.name+'」的最后一页，讲起了回程前的事。' : step.node.on==='choice' && eventPlace(e.region,step.node.at)===speaker
      ? step.choice.outcome : undefined;
    if(!reply) return;
    return {hash:e.ref.contentHash,regionId:e.region.id,title:e.region.name,
      goal:goals(s,catalog).find(g=>g.id===e.region.id),reply,...(account?{account}:{}),
      witnessEventId:receipt.eventId,recall:true as const};
  }
  const localGoals=goals(s,catalog);
  let choices=linked.reverse().map(ref=>({ref,goal:localGoals.find(g=>g.id===ref.regionId)}));
  // The traveler tells a local which path they took. A person there can point out local activity or an entrance there.
  const trail=Object.values(s.firstPassages ?? {}).includes(subjectEventId);
  if(trail) {
    const here=s.player.region;
    choices=choices.filter(({ref,goal})=>goal && !goal.done && (goal.area===here ||
      goal.area===ref.regionId && Object.values(catalog.connections).some(road=>road.open &&
        road.sourceHash===ref.contentHash && roadDestination(describeRoad(road),here)===goal.area)));
    if(!choices.length) return;
  }
  const {ref,goal}=choices.find(entry=>entry.goal && !entry.goal.done) ?? choices[0];
  const region=catalog.get(ref.regionId);
  if(speaker===white.ivy && s.whitebriar && !s.whitebriar.victory && region.episode?.anchor===white.gate) {
    return {hash:ref.contentHash,regionId:region.id,title:region.name,goal,
      reply:'打听到了，是「'+region.name+'」。等你打开断旗关，带上路引，从守门人身后的关门出发。',detail:region.note};
  }
  const target=goal?.target && catalog.locate(goal.target);
  const area=goal?.area && catalog.all[goal.area];
  const where=target?target.region.name+'的'+target.place.name:area?area.name:undefined;
  const localNews=trail && !s.decisions?.[region.id]?.length && region.episode && catalog.locate(region.episode.anchor)?.region.id===s.player.region;
  if(speaker && goal?.done && !goal.declined && region.episode && !region.mechanic) {
    const last=episodeState(region.episode,s.decisions?.[region.id]).steps.at(-1);
    const witness=last?.choice.witness;
    if(last && witness && eventPlace(region,witness.at)===speaker) {
      const receipt=Object.values(s.experienceLedger ?? {}).find(e=>e.contentHash===ref.contentHash && e.nodeId===last.node.id && e.state==='resolved');
      return {hash:ref.contentHash,regionId:region.id,title:region.name,goal,reply:witness.text,witnessEventId:receipt?.eventId};
    }
  }
  const direction=goal?.hint ?? (where?'去'+where+'，可以接着打听。':region.note);
  const news=direction.includes(region.name)?'有回音了。':'打听到「'+region.name+'」的事了。';
  return {hash:ref.contentHash,regionId:region.id,title:region.name,goal,
    reply:goal?.done?goal.text:localNews?region.note:news+direction,
    detail:goal && !goal.done?goal.text:undefined};
}
