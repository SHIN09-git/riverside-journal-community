import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {episodeState,fixtureActionAt,fixtureTransitions} from '../src/contracts/episode.ts';

const sameTarget=(value,target)=>!!value && !!target && value.worldId===target.worldId && value.branchId===target.branchId;
const supported=new Set(['S-02','S-03']);
export const hasCaseEvidence=caseId=>supported.has(caseId);

export async function loadCasePackages(jobs,packagesDir) {
  const hashes=new Set(jobs.filter(job=>job.caseEvents?.some(event=>event.kind==='choice_committed')).map(job=>job.hash));
  return Object.fromEntries(await Promise.all([...hashes].filter(hash=>/^[a-f0-9]{64}$/.test(hash)).map(async hash=>{
    try {
      const dir=path.join(packagesDir,hash);
      const descriptor=await checkDescriptor(JSON.parse(await readFile(path.join(dir,'descriptor.json'),'utf8')),hash);
      const files=new Map(await Promise.all(descriptor.payloadFiles.map(async file=>[file.path,await readFile(path.join(dir,file.path))])));
      const pack=await checkPayload(descriptor,files);
      return [hash,{pack}];
    } catch(error) {return [hash,{error:error.code==='ENOENT'?'未保留发布包文件。':error.message}];}
  })));
}

function installedEpisode(job,pack) {
  if(pack?.descriptor.contentHash!==job.hash || !sameTarget(pack?.descriptor.manifest.target,job.target) ||
      pack?.region.id!==job.regionId || pack.region.journey && pack.region.journey.intentEventId!==job.intentEventId) return null;
  return pack.region;
}

const localId=(region,id)=>id.includes('/')?id:region.id.slice(0,region.id.lastIndexOf('/')+1)+id;

function choiceAt(region,event) {
  if(!region?.episode || event.origin!=='player' || event.kind!=='choice_committed' || event.payload.opportunityId!==region.id) return null;
  const {nodeId,option}=event.payload;
  const node=region.episode.moments.find(node=>node.id===nodeId && node.on==='choice');
  const choice=node?.choices[option];
  if(!choice || !event.targetIds.includes(localId(region,node.at))) return null;
  const patches=region.episode.changes?.filter(change=>change.node===nodeId && change.option===option) ?? [];
  return {node,choice,patches,placeId:localId(region,node.at)};
}

const eventProof=(event,extra={})=>({eventId:event.id,at:event.at,sequence:event.sequence,...extra});

function causallyUses(causes,eventId,events) {
  const byId=new Map(events.map(event=>[event.id,event]));
  const parents=new Set(causes);
  for(const id of parents) {
    if(id===eventId) return true;
    for(const parent of byId.get(id)?.causeEventIds ?? []) parents.add(parent);
  }
  return false;
}

const endingUses=(chapter,event,events)=>chapter?.state==='completed' && causallyUses(chapter.causeEventIds,event.id,events);

function savedEvidence(bound,event,region,save,hash) {
  return bound.patches.filter(patch=>patch.kind==='evidence').flatMap(patch=>{
    const key=region.id+'/'+patch.key, note=save?.edits?.evidence?.[key];
    return note?.eventId===event.id && note.hash===hash ? [key] : [];
  });
}

function investigation(events,region,save,chapter,job) {
  const clues=[], observations=[], deductions=[], recordedDecisions=[];
  for(const event of events) {
    const bound=choiceAt(region,event);
    if(bound?.choice.action?.kind==='observe') {
      const records=savedEvidence(bound,event,region,save,job.hash);
      observations.push(eventProof(event,{kind:'observed_at_place',nodeId:bound.node.id,option:event.payload.option,placeId:bound.placeId,records}));
    }
    if(bound?.choice.action?.kind==='decision') {
      const records=savedEvidence(bound,event,region,save,job.hash);
      if(records.length) recordedDecisions.push(eventProof(event,{kind:'decision_record_persisted',nodeId:bound.node.id,
        option:event.payload.option,placeId:bound.placeId,records,chapterResultEventId:endingUses(chapter,event,events)?chapter.id:null}));
    }
    if(event.origin!=='player') continue;
    const clueId=event.payload.clueId, savedClue=save?.waterDay?.clues?.[clueId];
    if(event.kind==='clue_found' && savedClue?.eventId===event.id && savedClue.region===job.regionId && event.targetIds.includes(savedClue.placeId))
      clues.push(eventProof(event,{kind:'clue_recorded',clueId,placeId:savedClue.placeId}));
    if(event.kind!=='clues_compared') continue;
    const {clueIds,conclusion}=event.payload, savedDeduction=save?.waterDay?.clues?.[conclusion];
    const sources=[...new Set(clueIds)].map(id=>clues.find(clue=>clue.clueId===id && event.causeEventIds.includes(clue.eventId)));
    if(savedDeduction?.kind!=='inference' || savedDeduction.eventId!==event.id || savedDeduction.region!==job.regionId ||
        !event.targetIds.includes(savedDeduction.placeId) || sources.some(clue=>!clue || !savedDeduction.causes.includes(clue.eventId)) ||
        new Set(sources.map(clue=>clue.placeId)).size<2) continue;
    deductions.push(eventProof(event,{kind:'linked_inference_persisted',conclusionId:conclusion,
      placeId:savedDeduction.placeId,sourceEvents:sources,chapterResultEventId:endingUses(chapter,event,events)?chapter.id:null}));
  }
  const activity=[...observations,...clues].sort((a,b)=>a.sequence-b.sequence)[0] ?? null;
  const payoff=deductions.find(deduction=>deduction.chapterResultEventId) ?? null;
  return {activity,payoff,trace:{observations,clues,deductions,recordedDecisions,manualReview:[
    '核对决定性事实是否写在原发布稿里，玩家是否在判断前实际读到两条独立而且能排除其他解释的线索。',
    '核对玩家能否换调查顺序、暂不判断，以及结论和丢失乐器的实际去向是否一致。'
  ]}};
}

function verifiedLatch(event,region,bound,save) {
  const episode=region.episode, door=episode.site?.people.find(place=>
    place.fixture?.kind==='barred-door' && localId(region,place.id)===bound.placeId);
  if(!door) return null;
  const {option,step,fixtureReceipt:receipt}=event.payload;
  if(receipt) return receipt.operation==='open-latch' && receipt.targetId===bound.placeId &&
    receipt.transitions.some(change=>change.fixtureId===receipt.targetId && change.before==='closed' && change.after==='open') ?
    {fixtureId:receipt.targetId,source:'fixture_receipt',resources:receipt.resources} : null;
  const decisions=save?.decisions?.[region.id];
  if(episode.choiceContract || !Number.isInteger(step) || decisions?.[step]!==option ||
      !event.factsChanged.includes('decisions.'+region.id) || fixtureActionAt(episode,bound.node.id,option)?.kind!=='open-latch') return null;
  let played;
  try {played=episodeState(episode,decisions.slice(0,step+1)).steps;}
  catch {return null;}
  if(played.length!==step+1 || played.at(-1)?.node.id!==bound.node.id) return null;
  let state=door.fixture.initial;
  for(const {node,choice} of played.slice(0,-1)) {
    const transition=fixtureTransitions(episode,node,node.choices.indexOf(choice)).find(change=>change.at===door.id);
    if(transition?.from && transition.from!==state) return null;
    state=transition?.state ?? state;
  }
  return state==='closed' ? {fixtureId:bound.placeId,source:'saved_choice_replay',resources:null} : null;
}

function rescue(events,region,save,chapter,job) {
  const combat=[], unlocked=[], personChanges=[], releases=[];
  for(const event of events) {
    const {kind,payload,targetIds,origin}=event;
    const foe=targetIds.find(id=>id!==job.regionId && id!=='player');
    if(kind==='combat_evaded' && origin==='player' && foe && payload.region===job.regionId)
      combat.push(eventProof(event,{kind:'evaded_attack',opponentId:foe,tile:payload.tile}));
    if(kind==='combat_resolved' && origin==='player' && foe && !targetIds.includes('player') && payload.hpAfter<payload.hpBefore)
      combat.push(eventProof(event,{kind:payload.hpAfter===0?'opponent_defeated':'opponent_hit',opponentId:foe,hpBefore:payload.hpBefore,hpAfter:payload.hpAfter}));
    if(kind==='combat_resolved' && targetIds.includes('player') && (payload.rescued || payload.hpAfter<payload.hpBefore))
      combat.push(eventProof(event,{kind:payload.rescued?'player_recovered':'player_hit',hpBefore:payload.hpBefore,hpAfter:payload.hpAfter}));
    const bound=choiceAt(region,event);
    if(!bound) continue;
    const people=[];
    if(bound.choice.visitor) {
      const personId=localId(region,bound.choice.visitor.id), location=save?.visitors?.[personId];
      if(location?.region===region.id && event.factsChanged.includes('visitors.'+personId+'.region'))
        people.push(eventProof(event,{kind:'person_present',personId,location}));
    }
    for(const patch of bound.patches.filter(patch=>patch.kind==='move-resident')) {
      const location=save?.edits?.people?.[patch.person];
      if(location?.eventId===event.id && location.hash===job.hash)
        people.push(eventProof(event,{kind:'person_moved',personId:patch.person,fromRegion:patch.from,location}));
    }
    personChanges.push(...people);
    const latch=verifiedLatch(event,region,bound,save);
    if(latch) unlocked.push(eventProof(event,{kind:'opened_barred_door',...latch}));
    const opened=unlocked.findLast(door=>door.eventId===event.id || causallyUses(event.causeEventIds,door.eventId,events));
    if(opened && people.length) releases.push(eventProof(event,{kind:'door_and_person_state_changed',door:opened,people,
      chapterResultEventId:endingUses(chapter,event,events)?chapter.id:null}));
  }
  const activity=[...combat,...unlocked].sort((a,b)=>a.sequence-b.sequence)[0] ?? null;
  const payoff=releases.find(release=>release.chapterResultEventId) ?? null;
  return {activity,payoff,trace:{combat,unlocked,personChanges,releases,manualReview:[
    '核对预警和命中反馈是否看得清、玩家是否理解应对，以及场地或机关实际改变了什么。',
    '核对状态发生变化的是否是原来被困的人，是否到达安全地点，以及失败恢复、物资账和保存重开。'
  ]}};
}

export function readCaseEvidence(caseId,job,chapter,{packages={},endSave}={}) {
  if(!hasCaseEvidence(caseId)) return null;
  const loaded=packages[job.hash];
  const region=installedEpisode(job,loaded?.pack);
  const save=sameTarget(endSave,job.target) && endSave.buildId===job.buildId &&
    endSave.activePackages?.some(ref=>ref.regionId===job.regionId && ref.contentHash===job.hash) ? endSave : null;
  const events=job.caseEvents ?? [];
  const result=caseId==='S-02' ? investigation(events,region,save,chapter,job) : rescue(events,region,save,chapter,job);
  return {...result,trace:{caseId,playEvidence:events.length?'observed':'not_observed',packageHash:region?job.hash:null,
    packageStatus:region?'observed':'not_observed',packageIssue:loaded?.error ?? null,saveEventSeq:save?.eventSeq ?? null,...result.trace}};
}
