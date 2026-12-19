import {rememberReading} from './readings';
import {acceptsTrial,instrumentJob,fieldTrial} from '../contracts/field-trial';
import { distance, geometry, inReach, type Place, type Region, RegionCatalog } from '../../content/seed/regions';
import {choiceActionContract,fixtureActionLabel,fixtureObservation,fixturePassable,type FixtureAction,type FixtureReceipt} from '../contracts/site-fixtures';
import {sceneAuthoringContract} from '../contracts/scene-authoring';
import { episodeState, fixtureActionAt, fixtureTransitions, inArea, reachArea, type Choice, type Moment, type Signal, type WorldContext } from '../contracts/episode';
import type { World } from './store';
import type { PlayerEventV2 } from '../contracts/observation';
import {fieldFinish,fieldOpen,fieldSpot,replayField} from './field';
import {signalHint,signals} from './signal';
import { appendEvent, containsEvent, eventIdAt } from './events';
import {enactPromises,promiseSettlementProblem} from './promises';
import type { CandidateFacts, ExperienceRecord } from '../contracts/candidate';
import { river, riverPeople } from '../../content/seed/water-day';
import {white} from '../contracts/whitebriar';
import {caches} from '../contracts/bridge-run';
import {applyPatches,serviceOpen} from './patches';
import {PatchConflict} from '../contracts/world-patch';
import {completedEvasion,localEncounters,syncObservation} from './encounters';
import {personInfo} from '../../content/seed/people';
import {personKind,resolvePersona} from '../contracts/people';
import {characterBundles} from '../contracts/assets';
import {localWork} from './field-work';
import {matchesWork,singleUseWork,workPlace} from '../contracts/field-work';
import {supplyStatusFor} from '../contracts/story';
import {describeRoad,resolveRoad,roadDestination,type Connection} from '../contracts/connections';
import {availableAbility} from './abilities';
import {chapterRegions} from './chapters';
import {revisitablePassage} from './navigation';
import {returnedBaker} from './whitebriar';

export const eventPlace = (region: Region, at: string) => at.includes('/') ? at : region.id.slice(0, region.id.lastIndexOf('/') + 1) + at;

// A plain departure and the physical passage are the same gesture. Never
// accept a promise, spend money or pick a branch on the player's behalf.
export function gateDeparture(s:World,region:Region) {
  const e=region.episode, first=e?.moments[0];
  if (!s.whitebriar?.victory || !e?.site?.open || e.route || e.anchor!==white.gate ||
      first?.on!=='choice' || first.at!==white.gate || first.trial ||
      s.decisions?.[region.id]?.length || !region.contentHash ||
      Object.values(s.experienceLedger ?? {}).some(r=>r.contentHash===region.contentHash && r.state==='declined')) return;
  const paths=first.choices.flatMap((c,index)=>c.next?[index]:[]);
  if (paths.length!==1) return;
  const index=paths[0], c=first.choices[index], dest=e.moments.find(m=>m.id===c.next);
  if (c.action?.kind!=='decision' || c.open || c.pay || c.gain || c.land || c.visitor || c.witness ||
      e.changes?.some(change=>change.node===first.id && change.option===index) ||
      e.playContract?.promises.some(p=>p.acceptedBy.nodeId===first.id) ||
      e.playContract?.settlements?.some(p=>p.by.nodeId===first.id) ||
      !dest || !(dest.at==='site' || dest.on==='choice' && region.places.some(p=>p.id===eventPlace(region,dest.at)))) return;
  return {node:first.id,index};
}
export function roadOpening(s:World,catalog:RegionCatalog,road:Connection) {
  if(road.mode!=='walk' || !road.open) return;
  const edit=s.edits?.roads[road.id];
  if(edit?.open) return edit.eventId;
  const day=s.waterDay;
  if(road.id===river.ridgePath) return day?.clues['north-track']?.eventId;
  if(road.id===river.oldCanal && day) return day.bridge?day.bridgeEvent:
    day.allocation==='mill'?day.allocationEvent:day.clues['north-track']?.eventId;
  if(road.sourceHash==='seed') return;
  const ref=s.activePackages.find(p=>p.contentHash===road.sourceHash);
  const ep=ref && catalog.all[ref.regionId]?.episode;
  if(!ref || !ep?.route || ep.site?.open) return;
  const opened=episodeState(ep,s.decisions?.[ref.regionId]).steps.find(step=>step.choice.open);
  if(opened) return Object.values(s.experienceLedger ?? {}).find(e=>e.contentHash===ref.contentHash &&
    e.nodeId===opened.node.id && (e.state==='engaged' || e.state==='resolved'))?.eventId;
}
export function stepWitnesses(region:Region,node:Moment,choice:Choice) {
  const ids=new Set<string>();
  if(node.on==='choice') ids.add(eventPlace(region,node.at));
  if(choice.witness) ids.add(eventPlace(region,choice.witness.at));
  if(node.on!=='choice' && choice.visitor) ids.add(eventPlace(region,choice.visitor.id));
  return ids;
}
function momentLocation(catalog:RegionCatalog,region:Region,n:Moment) {
  const at=n.on==='work'?workPlace(n.at):n.on==='choice'?eventPlace(region,n.at):n.on==='reach' && n.at!=='site'?n.at:undefined;
  const where=at?catalog.locate(at):undefined;
  const area=where?.region ?? catalog.get(n.at==='site' || n.on==='choice' || n.on==='work'?region.id:n.at);
  return {area,where};
}
function channelFacts(s:World,catalog:RegionCatalog) {
  const surface=geometry(catalog.get('woods'),19,12);
  return {services:{[river.mill]:serviceOpen(s,river.mill),[river.bed]:serviceOpen(s,river.bed),[river.freight]:serviceOpen(s,river.freight)},
    serviceOverrides:Object.fromEntries(Object.entries(s.edits?.services ?? {}).map(([id,edit])=>[id,edit!.open])),
    crossing:surface==='grass'?undefined:surface};
}
export function experiences(s: World, catalog: RegionCatalog) {
  const declined = new Set(Object.values(s.experienceLedger ?? {}).filter(x => x.state === 'declined').map(x => x.contentHash));
  return s.activePackages.flatMap(ref => {
    const region = catalog.all[ref.regionId];
    if (!region?.episode) return [];
    const progress = episodeState(region.episode, s.decisions?.[region.id]);
    const module=region.mechanic && s.mechanisms?.[region.mechanic.moduleId];
    const completed=module?!!Object.keys(module.crossed ?? {}).length:!progress.node;
    return [{ref,region,episode:region.episode,...progress,module,completed,declined:declined.has(ref.contentHash),
      node:declined.has(ref.contentHash) ? undefined : progress.node}];
  });
}
function lastEpisodeActions(ledger:ExperienceRecord[]) {
  const lastAction=new Map<string,ExperienceRecord>();
  for(const entry of ledger) {
    if(entry.state!=='encountered' && entry.eventSeq>(lastAction.get(entry.contentHash)?.eventSeq ?? 0)) lastAction.set(entry.contentHash,entry);
  }
  return lastAction;
}
export function authorExperiences(s:World,catalog:RegionCatalog) {
  const ledger=Object.values(s.experienceLedger ?? {}).sort((a,b)=>a.eventSeq-b.eventSeq);
  const lastAction=lastEpisodeActions(ledger), resolved=new Set<string>();
  const recent=new Map([...lastAction].sort((a,b)=>b[1].eventSeq-a[1].eventSeq).slice(0,5));
  const installedPlay=experiences(s,catalog).flatMap(({ref,region,episode,completed,declined})=>{
    const hash=ref.contentHash;
    if(completed || declined) resolved.add(hash);
    if(!region.novelty || resolved.has(hash) && !recent.has(hash)) return [];
    return [{hash,name:region.name,anchor:episode.anchor,novelty:region.novelty,lastAction:recent.get(hash)}];
  });
  return {experiences:ledger.slice(-40),resolvedHashes:[...resolved],installedPlay};
}
// Installed dependencies precede their continuations. A later opportunity belongs to this question
// when it cites the question itself or something the player actually did in an earlier answer.
export function episodesForQuestion(s:World,catalog:RegionCatalog,subject:string) {
  const causes=new Set([subject]), matches=new Set<string>();
  const byPackage=new Map<string,string[]>();
  for(const entry of Object.values(s.experienceLedger ?? {})) {
    if(entry.state==='encountered') continue;
    const ids=byPackage.get(entry.contentHash) ?? [];
    ids.push(entry.eventId);
    byPackage.set(entry.contentHash,ids);
  }
  for(const ref of s.activePackages) {
    const region=catalog.all[ref.regionId];
    if(!region?.causeEventIds?.some(id=>causes.has(id))) continue;
    matches.add(region.id);
    for(const id of byPackage.get(ref.contentHash) ?? []) causes.add(id);
    const module=region.mechanic && s.mechanisms?.[region.mechanic.moduleId];
    if(module?.lastAdjustment) causes.add(module.lastAdjustment);
    for(const id of Object.values(module?.crossed ?? {})) causes.add(id);
  }
  return matches;
}
export function factsForCandidate(s: World, catalog: RegionCatalog): CandidateFacts {
  const d=s.waterDay;
  const work=localWork(s,catalog);
  const fixtures=Object.values(catalog.all).flatMap(r=>r.places.flatMap(p=>p.fixture?[[p.id,p.fixture.state] as const]:[]));
  return { target:{worldId:s.worldId,branchId:s.branchId},intents:s.intentEvents ?? {},supplies:supplyStatusFor(s.quest),
    locations:Object.fromEntries(Object.values(catalog.all).flatMap(r => r.places.map(p => [p.id,r.id]))),
    packages:Object.fromEntries(s.activePackages.map(r => [r.regionId,r.contentHash])),choices:s.decisions ?? {},
    ...(fixtures.length && {fixtures:Object.fromEntries(fixtures)}),
    declined:Object.values(s.experienceLedger ?? {}).filter(e => e.state==='declined').map(e=>e.contentHash),
    resources:{...s.player.bag,gold:s.player.gold},capabilities:['map/v1','episode/v1','market/v1','interaction/v1','field-work/v1','field-work/v2','route-choice/v1','site-fixtures/v1','site-fixtures/v2',choiceActionContract,sceneAuthoringContract],
    ...(s.whitebriar?.guardEvent && s.whitebriar.medicine!=='undecided' &&
      {medicineReceipt:{decision:s.whitebriar.medicine,eventId:s.whitebriar.guardEvent}}),
    work:work.available.map(w=>w.id),...(work.afterOpening.length && {workAfterOpening:work.afterOpening.map(w=>w.id)}),
    ...(s.promiseLedger && {deferredPromises:Object.values(s.promiseLedger).filter(p=>p.state==='deferred')
      .map(({promiseId,acceptedEventId})=>({promiseId,acceptedEventId}))}),
    connections:Object.fromEntries(Object.values(catalog.connections).map(c=>[c.id,c.open])),freePorts:catalog.freePorts().map(p=>p.id),
    encounters:Object.fromEntries(Object.keys(catalog.all).map(id=>[id,localEncounters(s,id).filter(e=>e.hp && !e.observation).map(e=>e.behavior)])),
    ...(d && {water:{allocation:d.allocation,allocationEvent:d.allocationEvent,
      clues:Object.fromEntries(Object.entries(d.clues).map(([id,k])=>[id,k!.eventId])),
      delivered:Object.fromEntries(Object.entries(d.shipments).filter(([,v])=>v!.deliveredBy).map(([load,v])=>[load,v!.deliveredBy!])),
      ...channelFacts(s,catalog)}}) };
}
export function authorWorld(s: World, catalog: RegionCatalog): WorldContext {
  const recent=experiences(s,catalog);
  const ledger=Object.values(s.experienceLedger ?? {});
  const lastPlay=lastEpisodeActions(ledger), settled=new Map<string,ExperienceRecord>();
  for(const entry of ledger) {
    if(entry.state==='engaged' || entry.state==='resolved') settled.set(entry.contentHash+'|'+entry.nodeId,entry);
  }
  const ordered=[...recent].reverse().sort((a,b)=>Number(b.region.id===s.pinnedGoal)-Number(a.region.id===s.pinnedGoal) ||
    (lastPlay.get(b.ref.contentHash)?.eventSeq ?? 0)-(lastPlay.get(a.ref.contentHash)?.eventSeq ?? 0));
  const ids=new Set([s.player.region,...(s.whitebriar?[white.village,white.pass]:['town','woods','road'])]), preferred=new Map<string,number>();
  function focusPlace(id:string) {
    if(preferred.has(id)) return;
    const where=catalog.locate(id);
    if(where) {ids.add(where.region.id);preferred.set(id,preferred.size);}
  }
  const chapter=s.chapters?.at(-1);
  if(chapter) focusPlace(chapter.anchorId);
  const plan=s.upcomingPlan;
  if(plan?.status==='queued' || plan?.status==='binding') focusPlace(plan.bindingAnchorId ?? plan.anchorId);
  const chapterView=chapter && {...chapter,paused:!!s.directorPaused,regions:chapterRegions(s,catalog,chapter).map(entry=>{
    const {episode,deliveryScope}=catalog.get(entry.id);
    if(deliveryScope==='complete_scene') return {...entry,remainingStepsReady:true};
    const ends=episode?.playContract?.chapterEnds;
    if(!episode || !ends?.length || episode.playContract?.promises.some(p=>p.defer)) return entry;
    const current=episodeState(episode,s.decisions?.[entry.id]).node;
    if(!current) return entry;
    const pending=[current],seen=new Set<string>();
    while(pending.length) {
      const node=pending.pop()!;
      if(seen.has(node.id)) continue;
      seen.add(node.id);
      for(const [i,c] of node.choices.entries()) {
        if(c.next) pending.push(episode.moments.find(n=>n.id===c.next)!);
        else if(!ends.some(e=>e.nodeId===node.id && e.choiceIndex===i)) return entry;
      }
    }
    return {...entry,remainingStepsReady:true};
  })};
  if(chapterView) delete chapterView.goalHistory;
  if(s.pinnedGoal && catalog.all[s.pinnedGoal]) ids.add(s.pinnedGoal);
  for(const e of ordered.filter(e=>e.region.id===s.pinnedGoal || lastPlay.has(e.ref.contentHash)).slice(0,12)) {
    ids.add(e.region.id);
    const step=e.steps.at(-1);
    const last=lastPlay.get(e.ref.contentHash);
    const declined=last?.state==='declined'?e.episode.moments.find(n=>n.id===last.nodeId):undefined;
    for(const node of [e.node ?? declined,step?.node]) if(node) {
      const {area,where}=momentLocation(catalog,e.region,node);
      ids.add(area.id);
      if(where) focusPlace(where.place.id);
    }
    if(step) for(const id of stepWitnesses(e.region,step.node,step.choice)) focusPlace(id);
    focusPlace(e.episode.anchor);
  }
  const openSites=new Set(recent.filter(e=>e.open && e.episode.site).map(e=>e.region.id));
  const focused=new Set(ids);
  for(const ref of [...s.activePackages].reverse()) ids.add(ref.regionId);
  const visible=[...ids].map(id=>catalog.get(id)).filter(r=>!r.episode || openSites.has(r.id)).slice(0,16);
  const landmarks=visible.flatMap(region=>region.places.filter(p=>!caches.some(c=>c.id===p.id) &&
    ['elder','merchant','speaker','ferryman','sign','overlook','rest'].includes(p.kind))
    .map(place=>({region,place}))).sort((a,b)=>(preferred.get(a.place.id) ?? preferred.size)-(preferred.get(b.place.id) ?? preferred.size)).slice(0,100);
  const places=landmarks.map(({region,place})=>({region:region.id,area:region.name,id:place.id,name:place.name,kind:place.kind}));
  const fixtures:NonNullable<WorldContext['fixtures']>=[];
  const byRegion=new Map(recent.map(e=>[e.region.id,e]));
  for(const r of visible.filter(r=>focused.has(r.id))) {
    const experience=byRegion.get(r.id);
    if(!experience || !r.places.some(p=>p.fixture)) continue;
    const {episode,steps,ref}=experience;
    const states=new Map(episode.site?.people.flatMap(p=>p.fixture?[[p.id,p.fixture.initial] as const]:[]));
    const lastChanged=new Map<string,string>();
    for(const {node,choice} of steps) for(const {at,state} of fixtureTransitions(episode,node,node.choices.indexOf(choice))) {
      if(states.get(at)===state) continue;
      states.set(at,state);
      const receipt=settled.get(ref.contentHash+'|'+node.id);
      if(receipt) lastChanged.set(at,receipt.eventId);
      else lastChanged.delete(at);
    }
    const sites=r.places.filter(p=>p.fixture).sort((a,b)=>(preferred.get(a.id) ?? preferred.size)-(preferred.get(b.id) ?? preferred.size));
    for(const p of sites) {
      const lastChangedBy=lastChanged.get(p.id.slice(p.id.lastIndexOf('/')+1));
      fixtures.push({id:p.id,region:r.id,name:p.name,...p.fixture!,contentHash:ref.contentHash,
        ...(lastChangedBy && {lastChangedBy}),actions:siteActionsAt(s,catalog,p,false,recent)});
      if(fixtures.length===12) break;
    }
    if(fixtures.length===12) break;
  }
  const areas = visible.map(r => {
    const actions: NonNullable<WorldContext['areas']>[number]['actions'] = ['enter'];
    const foes=localEncounters(s,r.id).filter(e=>e.hp>0 && !e.observation);
    if(foes.length) actions.push('victory');
    if(foes.some(e=>e.behavior!=='pursue')) actions.push('evade');
    if (r.places.some(p => p.kind === 'rest')) actions.push('rest');
    if (r.places.some(p => p.kind === 'grain' || p.kind === 'herb')) actions.push('harvest');
    if (r.places.some(p => p.kind === 'merchant')) actions.push('buy');
    if (r.places.some(p => p.kind === 'merchant' && r.market?.merchantId !== p.id)) actions.push('sell');
    const crops = (['grain','herb'] as const).filter(kind => r.places.some(p => p.kind === kind));
    return {id:r.id,name:r.name,actions,crops};
  });
  const last = [...s.history].reverse().find(e => e.origin !== 'world');
  const d=s.waterDay;
  const witnesses=new Map<string,string[]>();
  function remember(person:string,event:string|undefined) {
    if(!event) return;
    const memory=witnesses.get(person) ?? [];
    memory.push(event);witnesses.set(person,memory);
  }
  const refusals=ledger.filter(entry=>entry.state==='declined').map(entry=>({pinned:entry.regionId===s.pinnedGoal,seq:entry.eventSeq,text:entry.summary.slice(0,200)}));
  const memories=ordered.flatMap(e=>e.steps.map(({node,choice})=>{
    const receipt=settled.get(e.ref.contentHash+'|'+node.id);
    for(const person of stepWitnesses(e.region,node,choice)) remember(person,receipt?.eventId);
    const words=choice.action?.kind==='express'?'「'+choice.label+'」':'';
    const text=[e.region.name+'：'+words+(receipt?.summary ?? choice.outcome),choice.flavor].filter(Boolean).join(' ').slice(0,200);
    return {pinned:e.region.id===s.pinnedGoal,seq:receipt?.eventSeq ?? 0,text};
  })).concat(refusals).sort((a,b)=>Number(b.pinned)-Number(a.pinned) || b.seq-a.seq).slice(0,16).sort((a,b)=>a.seq-b.seq);
  remember(river.miller,d?.clues['mill-account']?.eventId);
  const opening=s.whitebriar, bell=opening?.boss.bell;
  remember(white.rowan,opening?.guardEvent);
  if(bell?.by==='rowan') remember(white.rowan,bell.eventId);
  remember(white.ivy,opening?.destination?.eventId);
  const rescue=opening?.bridgeRun;
  remember(white.toby,rescue?.landings[2]?.event);
  remember(white.toby,rescue?.bell?.event);
  if(rescue?.bell?.to==='inn') remember(white.mara,rescue.bell.event);
  const bread=opening?.breadSack, breadDecision=bread?.decision;
  remember(white.mara,bread?.testimonyEvent);
  remember(white.mara,breadDecision?.eventId);
  if(breadDecision?.to==='village') remember(white.mara,bread?.receiptEvent);
  if(opening) remember(white.mara,returnedBaker(s)?.eventId);
  remember(river.grower,d?.clues['nursery-account']?.eventId);
  for(const shipment of Object.values(d?.shipments ?? {}))
    for(const id of shipment?.witnessIds ?? []) remember(id,shipment?.deliveredBy);
  const sequence=(id:string)=>Number(id.slice(id.lastIndexOf(':')+1)) || 0;
  for(const ids of witnesses.values()) ids.sort((a,b)=>sequence(a)-sequence(b));
  const visiblePlaces=new Set(places.map(p=>p.id));
  const local=localWork(s,catalog),inView=(w:{id:string})=>visiblePlaces.has(workPlace(w.id));
  const work=local.available.filter(inView).slice(0,64),workAfterOpening=local.afterOpening.filter(inView);
  const visibleRegions=new Set(visible.map(r=>r.id));
  const roads=Object.values(catalog.connections).filter(c=>c.mode==='walk' && c.ends.every(p=>visibleRegions.has(p.region))).map(describeRoad);
  roads.sort((a,b)=>Number(b.from===s.player.region || b.to===s.player.region)-Number(a.from===s.player.region || a.to===s.player.region));
  return { region: s.player.region, seq: last?.seq ?? 0, places, areas,work,tracked:s.pinnedGoal,ports:catalog.freePorts().filter(p=>visible.some(r=>p.region===r.id)).slice(0,48), resources: { ...s.player.bag, gold: s.player.gold },
    ...(fixtures.length && {fixtures}),
    roads:roads.slice(0,64),...(workAfterOpening.length && {workAfterOpening}),
    ...(s.abilities && {abilities:{learned:s.abilities.learned,available:availableAbility(s)}}),
    localEvidence:Object.entries(s.edits?.evidence ?? {}).filter(([,e])=>visiblePlaces.has(e.at)).slice(-16)
      .map(([id,e])=>({id,at:e.at,note:e.text,eventId:e.eventId,hash:e.hash})),
    ...(chapterView && {chapter:chapterView}),
    ...(opening && {frontier:{destination:opening.destination?.words ?? null,sword:opening.sword,
      medicine:opening.medicine,used:opening.used,guardEvent:opening.guardEvent,inscription:opening.inscription,
      seal:opening.seal,passport:!!opening.victory,victory:opening.victory,...(s.caravanEvent&&{caravan:s.caravanEvent}),
      ...(opening.breadShelfSeenEvent && {breadShelfSeenEvent:opening.breadShelfSeenEvent}),
      ...(opening.vale?.bell && opening.vale.bond && {companion:{name:'栗米' as const,bell:opening.vale.bell,
        found:opening.vale.finds?.length ?? 0,bond:opening.vale.bond}}),
      ...(opening.ropeTraceEvent && {ropeTraceEvent:opening.ropeTraceEvent}),
      ...(rescue?.landings[0] && {riverRescue:{captain:rescue.landings[0].event,chicks:rescue.landings[1]?.event,
        toby:rescue.landings[2]?.event,shipBell:rescue.landings[3]?.event,hung:rescue.bell,patrolCap:rescue.finds?.[2]}}),
      ...(bell && {bell}),
      ...(bread && {breadSack:{...(bread.foundEvent && {foundEvent:bread.foundEvent}),
        ...(bread.testimonyEvent && {testimonyEvent:bread.testimonyEvent}),
        ...(breadDecision && {decision:breadDecision,
          ...(bread.receiptEvent && {receipt:{eventId:bread.receiptEvent,
            kind:breadDecision.to==='village'?'ration-collected':'loaded-for-old-post'}})})}}),
      firstSite:[...s.activePackages].reverse().find(p=>{
        const r=catalog.get(p.regionId);
        return (!r.journey || r.journey.depth===1) && r.episodeOrigin===white.village && r.episode?.site && r.episode.anchor===white.gate &&
          r.causeEventIds?.includes(opening.destination?.eventId ?? '');
      })?.regionId}}),
    people:landmarks.flatMap(({region,place})=>{
      const person=personInfo(place,region,witnesses.get(place.id));
      return person?[person]:[];
    }).slice(0,64),
    encounters:visible.flatMap(r=>localEncounters(s,r.id).filter(e=>!e.observation).map(e=>({id:e.id,region:r.id,name:e.name,behavior:e.behavior,hp:e.hp,
      dodges:e.dodges,lootAvailable:!!e.drop}))).slice(0,32),
    ...(s.mechanisms && {mechanisms:visible.flatMap(r=>{
      const rule=r.mechanic, m=rule && s.mechanisms?.[rule.moduleId];
      return rule && m ? [{moduleId:rule.moduleId,region:r.id,codeHash:m.codeHash,revision:m.revision,
        tick:m.lastAppliedGameTick,state:m.state,land:m.land,status:m.suspended ?? m.ui?.status,
        lastAdjustment:m.lastAdjustment,crossed:m.crossed}] : [];
    }).slice(0,6)}),
    ...(d && {valley:{source:d.source,allocation:d.allocation,stock:d.stock,aid:d.aid,refusedAid:d.declinedAid,...channelFacts(s,catalog),
      localEvidence:Object.values(s.edits?.evidence ?? {}).slice(-16).map(e=>({at:e.at,note:e.text,eventId:e.eventId,hash:e.hash})),
      clues:Object.entries(d.clues).map(([id,k])=>({id,evidence:k!.kind,note:k!.note,eventId:k!.eventId,region:k!.region,placeId:k!.placeId,causes:k!.causes})),
      deliveries:Object.entries(d.shipments).map(([load,q])=>({load,amount:q!.quantity,orderedBy:q!.orderedBy,deliveredBy:q!.deliveredBy ?? null,remaining:q!.remaining})),
      people:Object.entries(riverPeople).flatMap(([id,p])=>{
        const where=catalog.locate(id);
        return where?[{id,occupation:p.occupation,home:p.home,current:where.region.id,service:p.service,ties:[...p.ties]}]:[];
      })}}),
    promises:Object.values(s.promiseLedger ?? {}).filter(p=>p.state==='progress' || p.state==='deferred').slice(-16),
    memories:memories.map(m=>m.text),
    ongoing:ordered.flatMap(e=>e.node?[e.region.name+'：'+e.node.text]:
      e.module && !e.completed && !e.declined ? [e.region.name+'：'+(e.module.suspended ?? e.module.ui?.risk ?? '到渠边查看机关和踏脚处。')] : []).slice(0,10) };
}
export function canPay(s: World, cost: Choice['pay']) {
  return !cost || (cost.item === 'gold' ? s.player.gold : s.player.bag[cost.item]) >= cost.amount;
}
function enact(s: World, catalog: RegionCatalog, region: Region, node: Moment, index: number) {
  const choice = node.choices[index];
  for (const [amount, sign] of [[choice.pay, -1], [choice.gain, 1]] as const) {
    if (!amount) continue;
    if (amount.item === 'gold') s.player.gold += sign * amount.amount;
    else s.player.bag[amount.item] += sign * amount.amount;
  }
  ((s.decisions ??= {})[region.id] ??= []).push(index);
  enactPromises(s,region,node,index,eventIdAt(s,s.eventSeq+1));
  let changed = applyWorldChange(catalog, region, node, index, s.visitors,choice.visitor?s:undefined);
  changed=applyPatches(s,changed,region,(region.episode?.changes ?? []).filter(p=>p.node===node.id && p.option===index));
  if (choice.land?.tile === 'w' && s.player.region === region.id && region.episodeSpawn &&
      (!changed.walkable(region.id,s.player) || !changed.route(region.id,s.player,p => distance(p, region.episodeSpawn!) === 0)))
    throw new PatchConflict('涨水会截断你脚下的退路。先走到岸上，这里才能放水。');
  if (choice.visitor) {
    const id = eventPlace(region,choice.visitor.id);
    const found = changed.locate(id)!;
    (s.visitors ??= {})[id] = {x:found.place.x,y:found.place.y,region:found.region.id};
  }
  syncObservation(s.encounters,changed.get(region.id),s,changed);
  return changed;
}
export function applyWorldChange(catalog: RegionCatalog, region: Region, node: Moment, index:number,
  positions?: World['visitors'],live?:World) {
  const choice=node.choices[index];
  const changes=new Map(region.episode && fixtureTransitions(region.episode,node,index)
    .map(({at,state})=>[eventPlace(region,at),state] as const));
  if(changes.size) {
    const here=catalog.get(region.id);
    const places=here.places.map(place=>{
      const state=changes.get(place.id);
      if(!state || !place.fixture) return place;
      const fixture={...place.fixture,state};
      return {...place,fixture,walkThrough:fixturePassable(fixture)};
    });
    catalog=new RegionCatalog({...catalog.all,[region.id]:{...here,places}},catalog.connections);
  }
  if (choice.land) catalog = catalog.changeLand(region.id, choice.land);
  if (choice.open) catalog = catalog.openEpisodeRoutes(region.id);
  if (choice.visitor) {
    const id = eventPlace(region,choice.visitor.id);
    const visitor={...choice.visitor,near:eventPlace(region,choice.visitor.near)};
    if(visitor.persona) visitor.persona=resolvePersona(visitor.persona,id.slice(0,id.lastIndexOf('/')));
    const bundle=visitor.persona && characterBundles.get(visitor.persona.appearanceId);
    catalog = catalog.introduce(id,visitor,positions?.[id],{
      presentationProfile:region.presentationProfile,
      presentationTexture:region.presentationTextures?.[bundle?.worldSpriteId ?? 'npcs'],
      portraitTexture:region.presentationTextures?.[bundle?.portraitSetId ?? 'npcs'],
    },live && {region:live.player.region,tiles:[live.player,...localEncounters(live).filter(e=>e.hp)]});
  }
  return catalog;
}
export function episodeChoiceProblem(s:World,catalog:RegionCatalog,r:Region,node:Moment,index:number,checkDistance=true):string|undefined {
  const id=r.id,nodeId=node.id,choice=node.choices[index];
  if (!choice) return '这件事眼下办不了。';
  if(checkDistance && node.on==='choice') {
    const where=catalog.locate(eventPlace(r,node.at));
    if(!where || where.region.id!==s.player.region || !inReach(s.player,where.place)) return '再靠近一点。';
  }
  if (choice.pay && !canPay(s,choice.pay)) {
    const {item,amount}=choice.pay;
    const held=item==='gold'?s.player.gold:s.player.bag[item];
    const name={gold:'枚金币',herb:'份草药',grain:'份口粮'}[item];
    return '还差'+(amount-held)+name+'。备齐后可以回来，也可以先离开。';
  }
  const episode=r.episode;
  if(!episode) return '这件事眼下办不了。';
  if(fixtureActionAt(episode,node.id,index)?.kind==='deliver-grain') {
    const receiver=catalog.locate(eventPlace(r,node.at));
    if(!receiver || !personKind(receiver.place.kind)) return '收货人眼下不在这里。';
  }
  for(const {at,from} of fixtureTransitions(episode,node,index)) if(from) {
    const place=catalog.locate(eventPlace(r,at))?.place;
    if(place?.fixture?.state!==from) return (place?.name ?? '这件物品')+'的状态已经改变。';
  }
  for(const promise of episode.playContract?.promises ?? []) {
    if(promise.acceptedBy.nodeId!==nodeId || promise.acceptedBy.choiceIndex!==index) continue;
    const victory=episode.moments.find(n=>n.on==='victory' &&
      (promise.completionNodeIds.includes(n.id) || promise.defer?.nextStepNodeId===n.id));
    if(!victory) continue;
    const target=eventPlace(r,promise.targetRefs[0]),foe=s.encounters.members[target];
    const proof=s.pendingWork?.[id]?.[proofKey(victory)];
    if(foe?.hp || promise.allowPriorEvidence && proof?.targetId===target && containsEvent(s,proof.eventId)) continue;
    return '此目标已不在现场，也没有可核验的先前击败记录。';
  }
  for(const entry of episode.playContract?.settlements ?? []) {
    if(entry.by.nodeId!==nodeId || entry.by.choiceIndex!==index) continue;
    const problem=promiseSettlementProblem(s,r,entry);
    if(problem) return problem;
  }
}
function siteActionsAt(s:World,catalog:RegionCatalog,place:Place,checkDistance:boolean,current=experiences(s,catalog)) {
  const actions=new Set<FixtureAction['kind']>();
  for(const {episode,node,region} of current) {
    if(node?.on!=='choice' || eventPlace(region,node.at)!==place.id) continue;
    for(const [index] of node.choices.entries()) {
      if(episodeChoiceProblem(s,catalog,region,node,index,checkDistance)) continue;
      const action=fixtureActionAt(episode,node.id,index)?.kind;
      if(action) {actions.add(action);continue;}
      const state=fixtureTransitions(episode,node,index).find(change=>change.at===node.at)?.state;
      switch(place.fixture?.kind) {
        case 'barred-door': if(state==='open') actions.add('open-latch');break;
        case 'grain-cart': if(state==='loaded') actions.add('load-grain');break;
        case 'grain-sacks': if(state==='empty') actions.add('take-grain');break;
        case 'music-stage': if(state==='playing' || state==='resting') actions.add(state==='playing'?'start-performance':'rest-stage');break;
      }
    }
  }
  return [...actions];
}
export function siteGame(s:World,catalog:RegionCatalog,place:Place) {
  const r=catalog.get(s.player.region);
  if(place.kind!=='sign' || place.fixture || !r.episode?.moments.some(n=>eventPlace(r,n.at)===place.id && fieldTrial(r.episode,n)))return;
  const {node,steps}=episodeState(r.episode,s.decisions?.[r.id]);
  const here=node?.on==='choice' && eventPlace(r,node.at)===place.id &&
    !Object.values(s.experienceLedger ?? {}).some(e=>e.regionId===r.id && e.state==='declined');
  const active=here && fieldTrial(r.episode,node);
  if(active)return {verb:instrumentJob(active,place.name)[0],active};
  const played=fieldTrial(r.episode,steps.reverse().find(step=>eventPlace(r,step.node.at)===place.id && fieldTrial(r.episode,step.node))?.node);
  if(here && played)return {verb:node.choices.length>1?'做决定':'查看'};
  if(played)return {verb:'再玩',practice:played,text:instrumentJob(played,place.name)[3]};
  return {verb:'查看'};
}
export function siteInteraction(s:World,catalog:RegionCatalog,place:Place) {
  const game=siteGame(s,catalog,place);
  if(place.kind==='sign' && !game?.active) {
    const next=s.activePackages.find(ref=>ref.anchorId===place.id &&
      catalog.connections[ref.regionId+'/passage']?.open && !revisitablePassage(catalog,ref.regionId));
    if(next)return {...game,verb:'问路'};
  }
  if(game)return game;
  const observation=place.fixture && fixtureObservation(place.fixture);
  if(!inReach(s.player,place)) return observation && {...observation,verb:'靠近查看'};
  const [action]=siteActionsAt(s,catalog,place,true);
  return action ? {...observation,verb:fixtureActionLabel[action]} : observation;
}
export function playerChoice(s: World, catalog: RegionCatalog, id: string, nodeId: string, index: number, expectedHash?:string, moves?:readonly number[]) {
  const r = catalog.all[id];
  if (!r?.episode) return;
  const structured=r.episode.choiceContract===choiceActionContract;
  if(structured || expectedHash) {
    const active=s.activePackages.find(p=>p.regionId===id);
    if(!active || active.contentHash!==r.contentHash || expectedHash && active.contentHash!==expectedHash) return;
  }
  if (Object.values(s.experienceLedger ?? {}).some(x => x.regionId===id && x.state==='declined')) return;
  const { node } = episodeState(r.episode, s.decisions?.[id]);
  if (!node || node.id !== nodeId || node.on !== 'choice' || !Number.isInteger(index)) return;
  if(r.episode.field&&node.id==='field-'+r.episode.field.kind&&!fieldFinish(s,r,index))throw new PatchConflict('先在现场完成操作。');
  const kind=fieldTrial(r.episode,node);
  if(kind && (node.trial || moves!==undefined) && !acceptsTrial(kind,r.seed,moves)) throw new PatchConflict('再试试，机关还没有解开。');
  const choice=node.choices[index];
  const problem=episodeChoiceProblem(s,catalog,r,node,index);
  if(problem) throw new PatchConflict(problem);
  const settlements=r.episode.playContract?.settlements?.filter(p=>p.by.nodeId===nodeId && p.by.choiceIndex===index) ?? [];
  const causes=settlements.map(p=>p.acceptedEventId);
  const transitionIds=fixtureTransitions(r.episode,node,index).map(({at})=>eventPlace(r,at));
  const targets=new Set([id,...stepWitnesses(r,node,choice),...transitionIds]);
  const action=structured && fixtureActionAt(r.episode,node.id,index);
  const before=action && {...s.player.bag,gold:s.player.gold};
  const changed=enact(s,catalog,r,node,index);
  let receipt:FixtureReceipt|undefined;
  if(action && before) {
    const after={...s.player.bag,gold:s.player.gold};
    const transitions=transitionIds.map(fixtureId=>{
      const from=catalog.locate(fixtureId)?.place.fixture;
      const to=changed.locate(fixtureId)?.place.fixture;
      if(!from || !to) throw new PatchConflict('这件物品眼下无法操作。');
      return {fixtureId,before:from.state,after:to.state};
    });
    const resources=(['grain','herb','gold'] as const).flatMap(item=>before[item]===after[item]?[]:[{item,delta:after[item]-before[item]}]);
    receipt={operation:action.kind,targetId:eventPlace(r,node.at),transitions,resources};
  }
  return { catalog:changed,choice,targets:[...targets],causes,receipt };
}
const proofKey=(node:Moment)=>node.on==='work'?node.at:'moment/'+node.id;
export function isMechanicIntroduction(region:Region,node:Moment) {
  const c=node.choices[0];
  return !!region.mechanic && node.on==='enter' && node.at==='site' && node.choices.length===1 &&
    !c.next && !c.open && !c.pay && !c.gain && !c.land && !c.visitor && !c.witness &&
    !region.episode?.changes?.some(p=>p.node===node.id);
}
// Each new action can settle one matching step per episode. Earlier, single-use work retains its own proof.
export function actionConsequences(before: World, next: World, catalog: RegionCatalog, kind?: string,
  events?: PlayerEventV2[], cause?: string, work?:{id:string;eventId:string},walkedRoad?:string) {
  let signal: Signal | undefined;
  if (before.player.region !== next.player.region) signal = 'enter';
  else if (before.player.x !== next.player.x || before.player.y !== next.player.y) signal = 'reach';
  else if (next.facts.rests > before.facts.rests) signal = 'rest';
  else if(kind==='battle') {
    const foes=localEncounters(next);
    if(foes.some(e=>e.hp===0 && before.encounters.members[e.id]?.hp>0)) signal='victory';
    else if(foes.some(e=>e.dodges>before.encounters.members[e.id]?.dodges && completedEvasion(e))) signal='evade';
  }
  else if (next.entities.harvested.length > before.entities.harvested.length) signal = 'harvest';
  else if (kind === 'trade' && next.player.gold !== before.player.gold) signal = next.player.gold < before.player.gold ? 'buy' : 'sell';
  if (!signal && !work && !next.pendingWork) return catalog;
  const item = (signal==='harvest' || signal==='buy' || signal==='sell') ?
    (['grain','herb'] as const).find(id => next.player.bag[id] !== before.player.bag[id]) : undefined;
  const harvested=signal==='harvest' && next.entities.harvested.find(id=>!before.entities.harvested.includes(id));
  const defeated=signal==='victory' && localEncounters(next).find(e=>e.hp===0 && before.encounters.members[e.id]?.hp>0)?.id;
  function respond(region:Region,n:Moment,proof?:string,option=0) {
    const changed=structuredClone(next);
    let changedCatalog:RegionCatalog;
    try {changedCatalog=enact(changed,catalog,region,n,option);}
    catch(error) {
      if(!proof || !(error instanceof PatchConflict)) throw error;
      const pending=((next.pendingWork ??= {})[region.id] ??= {});
      pending[proofKey(n)]={...pending[proofKey(n)],eventId:proof,reason:error.message,...(n.on==='traverse' && {option})};
      return false;
    }
    const c = n.choices[option];
    const intermediate = !!c.next && !c.open && !c.gain && !c.land && !c.visitor && !c.witness &&
      !region.episode?.changes?.some(p=>p.node===n.id && p.option===option);
    const causes=proof?[proof]:[];
    const held=next.pendingWork?.[region.id]?.[proofKey(n)];
    if(cause && cause!==proof && (held?.reason || held && n.at==='site' && (n.on==='victory' || n.on==='harvest'))) causes.push(cause);
    const machine=region.mechanic && changed.mechanisms?.[region.mechanic.moduleId];
    const ref=changed.activePackages.find(p=>p.regionId===region.id);
    if(ref && !(machine && isMechanicIntroduction(region,n)) &&
      (c.gain || c.witness || region.episode?.playContract?.promises.some(p=>p.completionNodeIds.includes(n.id)) ||
        region.episode?.playContract?.settlements?.some(p=>p.by.nodeId===n.id && p.by.choiceIndex===option)))
      rememberReading(changed,{
        id:'episode:outcome:'+eventIdAt(changed,changed.eventSeq+1),
        sourceId:n.on==='work'?workPlace(n.at):n.at==='site'?region.id:eventPlace(region,n.at),
        title:region.name+' · '+c.label,category:'outcome',body:[c.outcome]
      },ref.contentHash);
    appendEvent(next, changed, 'change', c.outcome, machine && isMechanicIntroduction(region,n) ? {
      kind:'opportunity_seen',targetIds:[region.id],causeEventIds:causes,
      payload:{opportunityId:region.id,nodeId:n.id,contentHash:machine.contentHash}
    } : { kind: 'world_reacted', targetIds: [...new Set([region.id,n.on==='work'?workPlace(n.at):n.at==='site'?region.id:n.at,...stepWitnesses(region,n,c)])],
      causeEventIds: causes, payload: { opportunityId: region.id, nodeId: n.id, terminal:!c.next,
        ...(n.on==='traverse' && {option,step:changed.decisions![region.id].length-1}) } }, 'world', events, intermediate);
    Object.assign(next,changed);
    catalog=changedCatalog;
    return true;
  }
  function consume(id:string,eventId:string) {
    const pending=next.pendingWork?.[id];
    if(pending) for(const [key,held] of Object.entries(pending))
      if(held.eventId===eventId) delete pending[key];
  }
  for (const e of experiences(next, catalog)) {
    const n=e.node, id=e.region.id;
    if (!n) {if(next.pendingWork) delete next.pendingWork[id];continue;}
    if (work && singleUseWork(work.id) && e.episode.moments.some(m=>m.on==='work' && m.at===work.id))
      ((next.pendingWork ??= {})[id] ??= {})[work.id] ??= {eventId:work.eventId};
    if(cause && before.player.region===id && next.player.region===id && e.episode.site) {
      // An early action counts when it consumed the last eligible object on
      // this site. While any alternative remains, keep the player's choice open.
      const cleared=defeated && e.region.encounters?.some(f=>f.id===defeated) &&
        e.region.encounters.every(f=>next.encounters.members[f.id]?.hp===0);
      for(const m of e.episode.moments) {
        if(m.at!=='site' || e.steps.some(step=>step.node.id===m.id)) continue;
        const contract=e.episode.playContract?.promises.find(p=>p.completionNodeIds.includes(m.id) || p.defer?.nextStepNodeId===m.id);
        if(contract && !contract.allowPriorEvidence && e.node?.id!==m.id) continue;
        const crops=m.on==='harvest' && harvested && e.region.places.filter(p=>
          (p.kind==='grain' || p.kind==='herb') && (!m.item || p.kind===m.item));
        if(m.on==='victory' && cleared || crops && crops.some(p=>p.id===harvested) &&
            crops.every(p=>next.entities.harvested.includes(p.id)))
          ((next.pendingWork ??= {})[id] ??= {})[proofKey(m)] ??= {eventId:cause,
            ...(m.on==='victory' && defeated ? {targetId:defeated} : {})};
      }
    }
    const key=proofKey(n);
    let held=next.pendingWork?.[id]?.[key];
    if(held && n.at==='site' && (n.on==='victory' || n.on==='harvest')) {
      const promise=e.episode.playContract?.promises.find(p=>p.completionNodeIds.includes(n.id) || p.defer?.nextStepNodeId===n.id);
      const wrongTarget=promise && held.targetId!==eventPlace(e.region,promise.targetRefs[0]);
      if(wrongTarget || !containsEvent(next,held.eventId)) {
        consume(id,held.eventId);
        held=undefined;
      }
    }
    if(held) {
      if(n.at==='site' && (n.on==='victory' || n.on==='harvest') && next.player.region!==id) continue;
      if(!respond(e.region,n,held.eventId,held.option)) continue;
      consume(id,held.eventId);
    } else if(n.on==='traverse') {
      if(signal!=='enter' || !walkedRoad || !cause || before.player.region!==(n.at==='site'?id:n.at)) continue;
      const option=n.choices.findIndex(c=>resolveRoad(id,c.via!)===walkedRoad);
      if(option<0 || !respond(e.region,n,cause,option)) continue;
    } else if(n.on==='work') {
      if(!work || !matchesWork(n.at,work.id) || !respond(e.region,n,work.eventId)) continue;
    } else {
      if(!signal || (n.item && n.item!==item)) continue;
      const landmark=n.on==='reach' && n.at!=='site'?catalog.locate(n.at):undefined;
      if((landmark?.region.id ?? (n.at==='site'?id:n.at))!==next.player.region) continue;
      if(n.on==='reach') {
        if(signal!=='reach' && signal!=='enter') continue;
        const area=reachArea(n.tile,e.past.flatMap(c=>c.land?[c.land]:[]));
        if(landmark?distance(next.player,landmark.place)>1:!area || !inArea(next.player,area)) continue;
        if(!cause) cause=appendEvent(before,next,'find',n.text,{kind:'landmark_reached',targetIds:[id],
          payload:{landmarkId:n.at==='site'?id+'/'+n.id:n.at}},'player',events);
      } else if(n.on!==signal) continue;
      if(n.on==='victory') {
        const promise=e.episode.playContract?.promises.find(p=>p.completionNodeIds.includes(n.id) || p.defer?.nextStepNodeId===n.id);
        if(promise && defeated!==eventPlace(e.region,promise.targetRefs[0])) continue;
      }
      if(!respond(e.region,n,cause)) continue;
    }
    if(next.pendingWork?.[id]) {
      let follow=episodeState(e.episode,next.decisions?.[id]).node;
      while(follow?.on==='work' && next.pendingWork[id][follow.at]) {
        const {eventId}=next.pendingWork[id][follow.at];
        if(!respond(e.region,follow,eventId)) break;
        consume(id,eventId);
        follow=episodeState(e.episode,next.decisions?.[id]).node;
      }
      if(!follow || !Object.keys(next.pendingWork[id]).length) delete next.pendingWork[id];
    }
  }
  if(next.pendingWork && !Object.keys(next.pendingWork).length) delete next.pendingWork;
  return catalog;
}
export function momentText(s:World,regionId:string,node:Moment,catalog:RegionCatalog) {
  const held=s.pendingWork?.[regionId]?.[proofKey(node)]?.reason;
  if(held) return '你做过的事已记下。'+held;
  if(node.on!=='traverse') return node.text;
  const from=node.at==='site'?regionId:node.at;
  const signs=node.choices.flatMap(c=>{
    const path=catalog.connections[resolveRoad(regionId,c.via!)];
    if(!path) return [];
    const road=describeRoad(path),to=roadDestination(road,from);
    return to?[road.name+'通往'+catalog.get(to).name+(road.open?'':'（暂不通）')]:[];
  });
  return [node.text,signs.join('，')+(signs.length?'。':'')].filter(Boolean).join(' ');
}
export function episodeEntries(s: World, catalog: RegionCatalog) {
  return experiences(s, catalog).reverse().filter(e => e.node).map(e => {
    const n = e.node!;
    const {where,area}=momentLocation(catalog,e.region,n);
    const f=e.episode.field&&fieldOpen(s,e.region);
    if(f&&signals(f)){
      const hint=signalHint(f,replayField(f,s.fields?.[e.region.contentHash!]));
      const target=hint&&fieldSpot(e.region,hint.at);
      if(hint&&target)return {id:e.region.id,area:e.region.id,target:target.id,title:e.region.name,
        tag:'见闻',hint:hint.text,text:hint.text};
    }
    const anchor = catalog.locate(e.episode.anchor)!;
    const roads=e.episode.route && Object.values(catalog.connections).filter(c=>c.id.startsWith(e.region.id+'/road-') && c.open);
    const entrances=roads?.flatMap(c=>c.ends.filter(p=>p.region!==e.region.id));
    const retained=revisitablePassage(catalog,e.region.id);
    const location = area.id === e.region.id && area.id !== s.player.region
      ? retained?'从'+retained.source.name+'的路牌步行前往'+area.name
        : entrances?.length?'从'+entrances.map(p=>catalog.get(p.region).name).join('或')+'的路口步行前往'+area.name
        : '从' + anchor.region.name + '的' + anchor.place.name + '前往' + area.name : area.name;
    let hint:string|undefined;
    if(s.pendingWork?.[e.region.id]?.[proofKey(n)]?.reason) {
      hint=momentText(s,e.region.id,n,catalog);
    } else if(area.id!==s.player.region) {
      const entrance=area.id===e.region.id && entrances?.find(p=>p.region===s.player.region);
      if(entrance) {
        const side={up:'北',right:'东',down:'南',left:'西'}[entrance.direction];
        hint='从'+catalog.get(entrance.region).name+side+'边的路口去'+area.name+'。';
      } else hint=area.id===e.region.id?location+'。':'去'+area.name+(where?'的'+where.place.name:'')+'。';
    } else if(n.on==='traverse') {
      const paths=n.choices.filter(c=>catalog.connections[resolveRoad(e.region.id,c.via!)]?.open);
      hint=paths.length?paths.map(c=>c.label).join('，或')+'。':'约好的路口暂时走不通。';
    }
    return { id:e.region.id,area:area.id,target:where?.place.id,title:e.region.name,tag:'见闻',
      hint,text:location+(where?' · '+where.place.name:'')+'。'+momentText(s,e.region.id,n,catalog) };
  });
}
