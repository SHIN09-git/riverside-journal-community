import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { candidateEnvelope, candidateProblem, changedPremise } from '../contracts/candidate.ts';
import {experienceStep} from '../contracts/observation.ts';
import {workPlace} from '../contracts/field-work.ts';
import {episodeFieldPlan} from '../contracts/episode-work.ts';
import {isOwnRoad,roadDestination} from '../contracts/connections.ts';
import {white} from '../contracts/whitebriar.ts';
import {resolvePresentation} from '../contracts/assets.ts';
import {choiceActionContract} from '../contracts/site-fixtures.ts';
import {sceneAuthoringContract} from '../contracts/scene-authoring.ts';

const unique = a => [...new Set(a)];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const elder = 'seed/town/elder';
export const intentSpeaker=origin=>origin===white.village?white.ivy:origin==='town'?elder:undefined;
export function observedFacts(branch) {
  const s = branch.latest.worldSummary;
  return s.candidateFacts ?? {target:branch.target,intents:{},locations:Object.fromEntries(s.world.places.map(p=>[p.id,p.region])),
    packages:{},choices:{},resources:s.world.resources,declined:[],capabilities:['map/v1','episode/v1','market/v1']};
}
export function planPredicates(story, actor, facts, events) {
  const predicates = [];
  if (actor && facts.intents[actor]) predicates.push({kind:'intent',actorId:actor,eventId:facts.intents[actor]});
  const speaker=intentSpeaker(story?.origin) ?? elder;
  if (story?.choice && actor !== speaker && facts.intents[speaker])
    predicates.push({kind:'intent',actorId:speaker,eventId:facts.intents[speaker]});
  for (const e of events) {
    if(e.kind==='quest_transition' && e.payload.questId==='seed/supplies') {
      const status=e.payload.stage==='accepted'?'active':e.payload.stage==='declined'?'declined':e.payload.outcome;
      if(status && facts.supplies===status) predicates.push({kind:'supplies-status',value:status});
    }
    if (e.kind==='water_allocated' && facts.water?.allocation===e.payload.to)
      predicates.push({kind:'water-allocation',value:e.payload.to});
    if (e.kind==='shipment_arrived' && facts.water?.delivered[e.payload.load]===e.eventId)
      predicates.push({kind:'delivered',load:e.payload.load,eventId:e.eventId});
    if (e.kind==='clues_compared' || e.kind==='clue_found') {
      const key=e.payload.conclusion ?? e.payload.clueId;
      if(facts.water?.clues[key]===e.eventId) predicates.push({kind:'clue',key,eventId:e.eventId});
    }
    if ((e.kind==='choice_committed' || e.kind==='world_reacted' && e.payload.option!==undefined) && facts.choices[e.payload.opportunityId]) {
      const path = facts.choices[e.payload.opportunityId];
      if (e.payload.step !== undefined || path.at(-1)===e.payload.option)
        predicates.push({kind:'choice',regionId:e.payload.opportunityId,step:e.payload.step ?? path.length-1,option:e.payload.option});
    }
    if (e.kind==='opportunity_declined') predicates.push({kind:'declined',contentHash:e.payload.contentHash,value:true});
  }
  return predicates;
}
function playContext(branch,jobs,experience) {
  const installed=new Map(Object.entries(observedFacts(branch).packages).map(([regionId,hash])=>[hash,regionId]));
  const closed=new Set(branch.latest.worldSummary.resolvedHashes ?? experience.filter(e=>e.state==='resolved' || e.state==='declined').map(e=>e.contentHash));
  const plays=new Map(),lastAction=new Map(),visible=new Map();
  function remember(entry) {
    if(entry && entry.state!=='encountered' && entry.eventSeq>(lastAction.get(entry.contentHash)?.eventSeq ?? 0))
      lastAction.set(entry.contentHash,entry);
  }
  for(const entry of experience) remember(entry);
  // A restored save can contain episodes whose original author jobs are on another branch or computer.
  for(const {hash,name,anchor,novelty,lastAction:entry} of branch.latest.installedPlay ?? []) {
    if(!installed.has(hash)) continue;
    const pattern=novelty.structure;
    plays.set(hash,{name,anchor,novelty,pattern});
    remember(entry);
    if(!closed.has(hash)) visible.set(hash,{name,pattern,novelty,anchor,regionId:installed.get(hash),installed:true});
  }
  for(const j of jobs) {
    if(!j.hash || !j.play || j.stage!=='published') continue;
    plays.set(j.hash,j.play);
    if(['declined','cancel_pending_client_ack'].includes(j.deliveryState) || installed.has(j.hash) && closed.has(j.hash)) continue;
    visible.set(j.hash,{name:j.name,pattern:j.play.pattern,novelty:j.play.novelty,anchor:j.play.anchor,regionId:installed.get(j.hash),
      installed:installed.has(j.hash) || j.deliveryState==='already_activated'});
  }
  const recentPlay=[];
  for(const entry of [...lastAction.values()].sort((a,b)=>a.eventSeq-b.eventSeq).slice(-5)) {
    const play=plays.get(entry.contentHash);
    if(!play) continue;
    const {regionId,nodeId,state,summary}=entry,proof=eventFor(branch,entry.eventId);
    const step=proof && experienceStep(proof,proof.origin);
    const verified=step && step.regionId===regionId && step.nodeId===nodeId && step.state===state && proof.text===summary;
    const participation={manual:0,assisted:0,skipped:0,reply:0,unknown:0,handsOn:0};
    const actions=branch.eventsForTargets?.([regionId])??branch.events.values();
    for(const action of actions) {
      if(action.kind!=='choice_committed'||action.origin!=='player'||action.payload.opportunityId!==regionId)continue;
      const p=action.payload.practice;
      if(p?.handsOn)participation.handsOn++;
      participation[p?.kind==='reply'?'reply':p?.mode??'unknown']++;
    }
    recentPlay.push({...play,participation,lastAction:{regionId,nodeId,state,summary,eventId:verified?entry.eventId:null}});
  }
  return {recentPlay,publicOpportunities:[...visible.values()]};
}
const historicalActions=new Set(['intent_expressed','choice_committed','quest_transition','opportunity_declined','help_declined',
  'water_allocated','shipment_arrived','clue_found','clues_compared','timber_moved','goods_traded','supplies_exchanged',
  'provisions_made','mechanism_adjusted','mechanism_crossed','combat_resolved','combat_evaded','world_reacted','frontier_action']);
export function relevantExperience(branch, jobs, events) {
  const experience=branch.latest.worldSummary.experiences ?? [];
  const current=new Set(events.map(e=>e.eventId)), targets=new Set(events.flatMap(e=>e.targetIds).filter(id=>id!=='player'));
  const history=new Map();
  function include(e,relation) {
    if(e && !current.has(e.eventId) && !history.has(e.eventId)) history.set(e.eventId,{e,relation});
  }
  for(const id of observedCauses(branch,events.flatMap(e=>e.causeEventIds))) include(eventFor(branch,id),'cause');
  const pastFor=ids=>branch.eventsForTargets?.(ids) ?? branch.events.values();
  const tracked=branch.latest.worldSummary.world?.tracked;
  if(tracked) {
    let last;
    for(const e of pastFor([tracked])) {
      const goal=e.payload.opportunityId ?? e.payload.questId ?? (e.kind==='mechanism_adjusted' || e.kind==='mechanism_crossed'?e.targetIds[0]:undefined);
      if(goal===tracked && historicalActions.has(e.kind) && !current.has(e.eventId) && (!last || e.eventSeq>last.eventSeq)) last=e;
    }
    include(last,'tracked');
  }
  // Earlier saves name some witnesses on the settled step, without including them in the original event's targets.
  for(const person of branch.latest.worldSummary.world?.people ?? []) {
    if(!targets.has(person.entityId) && !person.witnessed.some(id=>current.has(id))) continue;
    targets.add(person.entityId);
    for(const id of person.witnessed) include(eventFor(branch,id),'witnessed');
  }
  for(const e of pastFor(targets)) {
    if(historicalActions.has(e.kind) && e.targetIds.some(id=>targets.has(id))) include(e,'shared-target');
  }
  const priority={cause:0,tracked:1,witnessed:2,'shared-target':3};
  const relevantHistory=[...history.values()].sort((a,b)=>priority[a.relation]-priority[b.relation] || b.e.eventSeq-a.e.eventSeq)
    .slice(0,10).sort((a,b)=>a.e.eventSeq-b.e.eventSeq);
  return {experiences:experience.slice(-12), ...playContext(branch,jobs,experience),
    relatedHistory:relevantHistory.map(({e,relation})=>({id:e.eventId,kind:e.kind,text:e.text.slice(0,200),relation,
      payload:e.payload,places:e.targetIds,causes:e.causeEventIds}))};
}

export function eventFor(branch,id) {
  if (!id) return;
  const own=branch.visibleEvent ? branch.visibleEvent(id) : branch.events.get(id);
  return own ?? branch.inheritedEvent?.(id);
}
export function observedCauses(branch, eventIds) {
  const pendingCauses = [...eventIds];
  const causes = [], visited = new Set();
  for (let i = 0; i < pendingCauses.length && causes.length < 32; i++) {
    const id = pendingCauses[i];
    if (visited.has(id)) continue;
    visited.add(id);
    const event = eventFor(branch,id);
    if (!event) continue;
    causes.push(id);
    if (['world_reacted','shipment_arrived','clues_compared','clue_found','timber_moved','region_entered','supplies_exchanged','goods_traded','provisions_made','mechanism_crossed','chapter_transition','upcoming_plan_binding','upcoming_plan_selected','upcoming_plan_derived','invitation_changed'].includes(event.kind)) pendingCauses.push(...event.causeEventIds);
  }
  return causes;
}

// The host chooses verified causal IDs and computes dependencies from actual payload references.
export async function bindCandidate(dir, job, branch, play) {
  const req = job.request, facts = req.planningFacts;
  const manifestPath = path.join(dir,'manifest.json');
  const m = JSON.parse(await readFile(manifestPath,'utf8'));
  const entry = m.files.find(f=>f.startsWith('regions/'));
  const mapBytes = await readFile(path.join(dir,entry)), map = JSON.parse(mapBytes);
  if(m.formatVersion===2) resolvePresentation(map,m.presentationDependencies);
  const ep = map.episode, regionId = m.attachment.entryRegionId;
  const basisId = req.letterEventId ?? job.basis?.eventId;
  const speaker=intentSpeaker(req.story?.origin) ?? elder;
  // Older plans stored only the displayed clue. New plans retain the exact occurrence.
  const basis = basisId ? eventFor(branch,basisId) :
    [...(req.activity?.causalEvents ?? [])].reverse().find(e=>e.text.slice(0,140)===job.basis?.text) ??
    (req.story?.choice && eventFor(branch,facts.intents[speaker]));
  if (!basis) throw Error('这段内容选用的行动无法追溯到本分支的记录。');
  const contractRefs=[...(ep?.playContract?.intentEventRefs ?? []),...(ep?.playContract?.factsUsed ?? []),
    ...(ep?.playContract?.settlements ?? []).map(p=>p.acceptedEventId),...(play?.editorial?.sourceEventIds ?? [])];
  for(const id of contractRefs) if(!eventFor(branch,id)) throw Error('剧情契约引用了本分支不可见的事实 '+id+'。');
  const roots = [basis.eventId, ...basis.causeEventIds, ...(job.authorBasis?.causes ?? []),...contractRefs];
  if (req.upcomingBinding) roots.unshift(req.upcomingBinding.bindingEventId,req.upcomingBinding.parentResultEventId,req.upcomingBinding.selectedAtEventId);
  if (!req.upcoming && req.story?.choice && facts.intents[speaker]) roots.push(facts.intents[speaker]);
  const causes = observedCauses(branch,roots);
  const refs = new Set([m.attachment.anchorId]), followupRefs = new Set(), regions = new Set();
  const roadHashes=new Set();
  const predicates = [...(req.planPredicates ?? []),...(job.authorBasis?.reads ?? [])];
  for(const premise of predicates) if(premise.kind==='fixture-state') {
    const fixture=req.activity?.world.fixtures?.find(fixture=>fixture.id===premise.fixtureId);
    if(!fixture || fixture.state!==premise.state || facts.locations[fixture.id]!==fixture.region ||
      facts.packages[fixture.region]!==fixture.contentHash)
      throw Error('共享物件依赖须引用已提供的当前状态（'+premise.fixtureId+'）。');
    refs.add(premise.fixtureId);
  }
  if(facts.medicineReceipt && contractRefs.includes(facts.medicineReceipt.eventId))
    predicates.push({kind:'medicine-receipt',...facts.medicineReceipt});
  if(ep) {
    const {reads,problem}=episodeFieldPlan(ep);
    if(problem) throw Error(problem);
    predicates.push(...reads);
    for(const {promiseId,acceptedEventId} of ep.playContract?.settlements ?? [])
      predicates.push({kind:'promise-deferred',promiseId,acceptedEventId});
  }
  if (ep?.site || !ep) regions.add(regionId);
  const add = id => { if (id && facts.locations[id]) refs.add(id); };
  for(const p of ep?.playContract?.promises ?? []) for(const id of p.revisitRefs) add(id);
  // Next-goal suggestions resolve their speaker when this chapter ends.
  for(const ending of ep?.playContract?.chapterEnds ?? []) for(const goal of ending.nextGoals ?? [])
    if(facts.locations[goal.anchorId]) followupRefs.add(goal.anchorId);
  if(facts.locations[map.earlyLead?.anchorId]) followupRefs.add(map.earlyLead.anchorId);
  for(const p of ep?.site?.people ?? []) for(const id of p.persona?.relationships ?? []) add(id);
  for (const n of ep?.moments ?? []) {
    if(n.on==='traverse') for(const c of n.choices) {
      if(isOwnRoad(c.via)) continue;
      const road=req.activity.world.roads?.find(r=>r.id===c.via);
      const to=road && roadDestination(road,n.at);
      if(!to || !facts.connections?.[road.id]) throw Error('这条步道不能从约定的地区出发。');
      regions.add(n.at);regions.add(to);
      if(!predicates.some(p=>p.kind==='connection' && p.connectionId===road.id && p.open))
        predicates.push({kind:'connection',connectionId:road.id,open:true});
      if(road.sourceHash!=='seed') roadHashes.add(road.sourceHash);
    }
    add(n.on==='work'?workPlace(n.at):n.at);
    if (req.activity?.world.areas?.some(a=>a.id===n.at)) regions.add(n.at);
    if((n.on==='victory' || n.on==='evade') && n.at!=='site' && facts.encounters)
      predicates.push({kind:'encounter-available',regionId:n.at,action:n.on});
    for (const c of n.choices) {
      add(c.witness?.at);add(c.visitor?.near);
      for(const id of c.visitor?.persona?.relationships ?? []) add(id);
    }
  }
  for(const patch of ep?.changes ?? []) {
    if(patch.kind==='move-resident') {
      add(patch.person);add(patch.near);
      if(facts.locations[patch.person]!==patch.from) throw Error('迁移的居民已不在草稿写的原地。');
    }
    if(patch.kind==='evidence') add(patch.at);
    if(patch.kind==='crossing') {regions.add('woods');predicates.push({kind:'crossing',surface:patch.expected});}
    if(patch.kind==='road' && patch.connectionId==='seed/link/old-canal') predicates.push({kind:'connection',connectionId:patch.connectionId,open:patch.expected});
  }
  if (ep?.route) for(const portId of [ep.route.from,ep.route.to]) {
    const port=req.activity.world.ports?.find(p=>p.id===portId);
    if(!port || !facts.freePorts?.includes(portId)) throw Error('候选连接的路口未登记或已接入别处。');
    regions.add(port.region);
    predicates.push({kind:'free-port',portId});
  }
  const affectedRefs = [...new Set([...refs,...followupRefs])];
  for (const entityId of affectedRefs) {
    const location = facts.locations[entityId];
    if (!location) throw Error('事件引用的既有入口或角色没有所在地。');
    regions.add(location);
    if(refs.has(entityId)) predicates.push({kind:'entity-at',entityId,regionId:location});
  }
  const first = ep?.moments[0], choices = first?.choices ?? [];
  if (first?.on==='choice' && choices[0].pay && choices.every(c=>c.pay?.item===choices[0].pay.item)) {
    predicates.push({kind:'resource-at-least',item:choices[0].pay.item,amount:Math.min(...choices.map(c=>c.pay.amount))});
  }
  const causalTargets=causes.flatMap(id=>eventFor(branch,id)?.targetIds ?? []);
  const usedRegions = [...regions,...causalTargets,...causalTargets.map(id=>facts.locations[id])];
  const requiredPackageHashes = Object.entries(facts.packages).filter(([id])=>usedRegions.includes(id) ||
    affectedRefs.some(ref=>ref.startsWith(id.slice(0,id.lastIndexOf('/')+1)))).map(([,hash])=>hash).concat([...roadHashes]);
  m.dependencies=['seed',...unique(requiredPackageHashes)];
  const binding=m.mechanic ?? m.rule, source = binding && await readFile(path.join(dir,binding.sourceEntry));
  const novelty = play?.novelty ?? {operation:'buy',decision:'resource-tradeoff',completion:'trade',space:'market',
    effects:['exchange'],rhythm:'exchange',relation:'new-place',structure:sha('market/v1')};
  const requiredCapabilities=binding?['map/v1',...(ep?['episode/v1']:[]),binding.handlerId]:['map/v1','episode/v1'];
  if(ep?.moments.some(n=>n.on==='work')) requiredCapabilities.push('field-work/v1');
  if(predicates.some(p=>p.kind==='work-available' && p.afterOpening || p.kind==='service' && p.afterAllocation))
    requiredCapabilities.push('field-work/v2');
  if(ep?.moments.some(n=>n.on==='traverse')) requiredCapabilities.push('route-choice/v1');
  if(ep?.site?.people.some(place=>place.fixture)) requiredCapabilities.push('site-fixtures/v1');
  if(ep?.fixtureActions?.length || predicates.some(p=>p.kind==='fixture-state')) requiredCapabilities.push('site-fixtures/v2');
  if(ep?.choiceContract===choiceActionContract) requiredCapabilities.push(choiceActionContract);
  if(map.deliveryScope) requiredCapabilities.push(sceneAuthoringContract);
  const candidate = candidateEnvelope.parse({schemaVersion:2,candidateId:job.id,jobId:job.id,target:req.target,
    basedOnEventSeq:req.basedOnEventSeq,causeEventIds:causes,readPredicates:predicates,
    affectedEntityIds:unique([...affectedRefs,...map.places.map(p=>p.id),...(ep?.site?.encounters ?? []).map(e=>m.packageId+'/'+e.id),
      ...(ep?.moments ?? []).flatMap(n=>n.choices.flatMap(c=>c.visitor ? [m.packageId+'/'+c.visitor.id] : []))]),
    affectedRegionIds:[...regions],requiredPackageHashes:unique(requiredPackageHashes),requiredCapabilities,
    opportunity:{question:first?.text ?? map.note,actionFamily:novelty.operation,playerCanDecline:true,
      expectedVisibleChanges:ep ? unique(ep.moments.flatMap(n=>n.choices.map(c=>c.outcome))).slice(0,12) : [map.note]},
    novelty,editorial:play?.editorial,payload:binding ? {kind:'mechanic',entry:binding.sourceEntry,handler:binding.handlerId} : {kind:'episode',entry},
    provenance:{mode:job.source==='mock' ? 'mock' : binding ? 'generated-code' : 'generated-data',
      authorVersion:'riverside-v03',promptVersion:'world-events-3',model:job.model,sourceHash:sha(source ?? mapBytes)}});
  const problem = candidateProblem(candidate,facts);
  if (problem) throw Error(problem);
  await writeFile(manifestPath,JSON.stringify({...m,candidate,...(req.upcomingBinding && {upcomingBinding:req.upcomingBinding})}));
  return candidate;
}
export function latestProblem(job, branch) {
  if (!branch?.latest || branch.conflict) return '最新世界记录仍在同步。';
  const facts = observedFacts(branch);
  if (job.candidate) {
    if (job.candidate.causeEventIds.some(id=>!eventFor(branch,id))) return '候选的因果记录不属于当前分支或其存档。';
    return candidateProblem(job.candidate,facts);
  }
  return changedPremise(job.request.planPredicates ?? [],facts);
}
