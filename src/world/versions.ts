import {fieldRecord,nightLetter} from '../contracts/field-activity';
import {z} from 'zod';
import {canonical, hashSchema, type PreparedMap} from '../contracts/content';
import type {World, WorldV1} from './store';
import type {Choice} from '../contracts/episode';
import {encounterBook} from '../contracts/encounter';
import {readingRecord,restoreReadings} from './readings';
import {seedEncounters} from './encounters';
import {isMechanicIntroduction} from './episodes';
import type {ExperienceRecord} from '../contracts/candidate';
import {upcomingIntentActor} from '../contracts/chapter';

const id=z.string().min(1).max(200), count=z.number().int().nonnegative();
export const versionFields={
  fields:z.record(hashSchema,fieldRecord).optional(),nightLetter:nightLetter.optional(),caravan:z.enum(['join','defend']).optional(),caravanEvent:id.optional(),
  schemaVersion:z.literal(2),gameTick:count,encounters:encounterBook,
  // Opaque, opt-in map book. Old maps still open even if the extension cannot be decoded.
  expedition:z.string().optional(),
  readingRecords:z.record(z.string().min(1).max(500),readingRecord).optional(),
  firstPassages:z.record(id,id).optional(),
  ancestry:z.array(z.strictObject({branchId:id,throughEventSeq:count,packages:z.array(hashSchema).optional()})),
  inheritedPackages:z.record(hashSchema,id),
  importedChoices:z.record(hashSchema,z.array(z.strictObject({nodeId:id,option:count,eventId:z.null()}))),
  moduleIdentities:z.record(id,z.strictObject({handlerId:z.enum(['market/v1','interaction/v1']),contentHash:hashSchema,
    sourceHash:hashSchema,codeHash:hashSchema,stateSchemaVersion:z.literal(1),requires:z.array(hashSchema)}))
};
export function dependencies(pack:PreparedMap) {
  const m=pack.descriptor.manifest;
  return [...new Set([...m.dependencies.filter(s=>s!=='seed'),...(m.candidate?.requiredPackageHashes ?? [])])];
}
export function moduleIdentity(pack:PreparedMap) {
  const {manifest:m,payloadFiles,compiledRuleEntry,contentHash}=pack.descriptor,binding=m.mechanic ?? m.rule;
  if(!binding) return;
  return {handlerId:binding.handlerId,contentHash,stateSchemaVersion:1 as const,requires:dependencies(pack),
    sourceHash:payloadFiles.find(f=>f.path===binding.sourceEntry)!.sha256,
    codeHash:payloadFiles.find(f=>f.path===compiledRuleEntry)!.sha256};
}
export function upgradeV1(old:WorldV1,packs:PreparedMap[]):World {
  const next:World={...old,schemaVersion:2,stateRevision:old.stateRevision+1,gameTick:old.gameTick ?? 0,
    ancestry:[],inheritedPackages:{},moduleIdentities:{},importedChoices:{},encounters:seedEncounters(old.entities)};
  if (old.activePackages.length!==packs.length) throw Error('请先准备这份旧存档原来的地图文件。');
  for(const [index,pack] of packs.entries()) {
    const ref=old.activePackages[index], identity=moduleIdentity(pack), binding=pack.region.mechanic ?? pack.descriptor.manifest.rule;
    if(ref.contentHash!==pack.descriptor.contentHash) throw Error('旧存档与地图版本不符。');
    if(ref.target.branchId!==old.branchId) next.inheritedPackages[ref.contentHash]=ref.target.branchId;
    if(binding && identity) next.moduleIdentities[binding.moduleId]=identity;
    const episode=pack.region.episode;
    if(!episode) continue;
    let node:typeof episode.moments[number]|undefined=episode.moments[0];
    for(const option of old.decisions?.[ref.regionId] ?? []) {
      const choice:Choice|undefined=node?.choices[option];
      if(!node || !choice) throw Error('旧存档的选项与原地图不符。');
      if(!Object.values(old.experienceLedger ?? {}).some(e=>e.contentHash===ref.contentHash && e.nodeId===node!.id && e.state!=='encountered'))
        (next.importedChoices[ref.contentHash] ??= []).push({nodeId:node.id,option,eventId:null});
      node=episode.moments.find(n=>n.id===choice.next);
    }
  }
  restoreReadings(next,old.buildId);
  return next;
}
export function checkModules(s:World,packs:PreparedMap[]) {
  const bound:World['moduleIdentities']={};
  for(const pack of packs) {
    const id=moduleIdentity(pack), binding=pack.region.mechanic ?? pack.descriptor.manifest.rule;
    if(binding && id) bound[binding.moduleId]=id;
  }
  if(canonical(bound)!==canonical(s.moduleIdentities)) throw Error('存档绑定的机关或商人程序与原版本不符。');
  for(const id of [...Object.keys(s.moduleStates),...Object.keys(s.mechanisms ?? {})])
    if(!Object.hasOwn(bound,id)) throw Error('存档内有找不到原程序的模块。');
}
// Early V2 marked the arrival description as the outcome and stored the real adjustments and footprints in the module.
export function restoreMechanicExperiences(s:World,packs:PreparedMap[]) {
  if(!s.mechanisms) return;
  const ledger=s.experienceLedger ?? {};
  let changed=false;
  for(const pack of packs) {
    const region=pack.region, machine=region.mechanic && s.mechanisms[region.mechanic.moduleId];
    if(!machine || !region.episode) continue;
    const hash=machine.contentHash,intros=new Set(region.episode.moments.filter(n=>isMechanicIntroduction(region,n)).map(n=>n.id));
    for(const record of Object.values(ledger)) if(record.contentHash===hash && intros.has(record.nodeId) && record.state==='resolved') {
      record.state='encountered';changed=true;
    }
    function recover(eventId:string|undefined,nodeId:string,state:ExperienceRecord['state'],kind:'change'|'travel') {
      if(!eventId) return;
      const key=[hash,nodeId,eventId].join('|');
      if(ledger[key]) return;
      const event=s.history.find(e=>e.eventId===eventId && e.kind===kind && !e.origin);
      if(!event || event.seq>s.eventSeq) return;
      const branch=eventId.slice(0,eventId.lastIndexOf(':'));
      if(eventId!==branch+':'+event.seq || branch!==s.branchId && !s.ancestry.some(p=>p.branchId===branch && p.throughEventSeq>=event.seq)) return;
      ledger[key]={contentHash:hash,regionId:region.id,nodeId,eventId,eventSeq:event.seq,state,evidence:'observation',summary:event.text};
      changed=true;
    }
    recover(machine.lastAdjustment,'mechanic/adjust','engaged','change');
    for(const [land,id] of Object.entries(machine.crossed ?? {})) recover(id,'mechanic/cross/'+land,'resolved','travel');
  }
  if(changed) {
    s.experienceLedger=Object.fromEntries(Object.entries(ledger).sort((a,b)=>a[1].eventSeq-b[1].eventSeq));
    s.stateRevision++;
  }
}
export function forkWorld(backup:World,branchId=crypto.randomUUID()):World {
  const next=structuredClone(backup);
  next.ancestry.push({branchId:backup.branchId,throughEventSeq:backup.eventSeq,
    packages:backup.activePackages.filter(ref=>ref.target.branchId===backup.branchId).map(ref=>ref.contentHash)});
  next.branchId=branchId;
  if(next.shortTrip)next.shortTrip.branchId=branchId;
  const plan=next.upcomingPlan;
  if(plan && (plan.status==='queued' || plan.status==='binding')) {
    plan.branchId=branchId;
    plan.status='queued';
    delete plan.bindingEventId;
    delete plan.parentResultEventId;
    delete plan.bindingAnchorId;
    delete plan.bindingSourceRegion;
    delete plan.departureEventId;
    (next.intentEvents ??= {})[upcomingIntentActor]=plan.selectedAtEventId;
  } else if(plan?.status==='promoted' && next.shortTrip?.state==='active' &&
            next.chapters?.at(-1)?.orderedBy===plan.selectedAtEventId) {
    // This is a receipt for a map already in the save. Keep its provenance
    // across a fork made between activation and actual entry. Never resubmit it.
    plan.branchId=branchId;
    delete next.intentEvents?.[upcomingIntentActor];
  } else {
    delete next.upcomingPlan;
    delete next.intentEvents?.[upcomingIntentActor];
  }
  next.stateRevision++;
  return next;
}
