import type {Region} from '../../content/seed/regions';
import {episodeState,type Moment} from '../contracts/episode';
import type {PreparedMap} from '../contracts/content';
import {settlementProblem,type PromiseSettlement} from '../contracts/play-contract';
import {PatchConflict} from '../contracts/world-patch';
import type {World} from './store';
import {containsEvent} from './events';

const pending=(state:string)=>state==='progress' || state==='deferred';
const resolve=(region:Region,id:string)=>id.includes('/')?id:region.id.slice(0,region.id.lastIndexOf('/')+1)+id;
function settlementRecord(s:World,entry:PromiseSettlement) {
  return Object.values(s.promiseLedger ?? {}).find(p=>p.acceptedEventId===entry.acceptedEventId && p.promiseId===entry.promiseId);
}
export function promiseSettlementProblem(s:World,region:Region,entry:PromiseSettlement) {
  return settlementProblem(region.episode!,entry,settlementRecord(s,entry));
}

export function abandonPromises(s:World,regionId:string,eventId:string) {
  for(const p of Object.values(s.promiseLedger ?? {})) {
    if(p.regionId!==regionId || !pending(p.state)) continue;
    p.state='abandoned';
    p.progressEventId=eventId;
  }
}

export function enactPromises(s:World,region:Region,node:Moment,index:number,eventId:string) {
  const episode=region.episode, contract=episode?.playContract;
  if(!episode || !contract) return;
  const ref=s.activePackages.find(p=>p.regionId===region.id);
  if(!ref) return;
  const next=episode.moments.find(n=>n.id===node.choices[index].next);
  for(const promise of contract.promises) {
    const key=region.id+'|'+promise.id;
    if(promise.acceptedBy.nodeId===node.id && promise.acceptedBy.choiceIndex===index) {
      (s.promiseLedger ??= {})[key] ??= {
        promiseId:promise.id,regionId:region.id,contentHash:ref.contentHash,acceptedEventId:eventId,
        acceptedBy:resolve(region,node.at),state:'progress',progressEventId:eventId,effectIds:[],
        revisitRefs:promise.revisitRefs.map(id=>resolve(region,id)),
        targetRefs:promise.targetRefs.map(id=>id==='site'?region.id:id===next?.at?id:resolve(region,id)),
        currentNodeId:next?.id,nextStep:next?.text,defer:promise.defer && {...promise.defer,
          finalEffect:'at' in promise.defer.finalEffect ? {...promise.defer.finalEffect,
            at:resolve(region,promise.defer.finalEffect.at)}:promise.defer.finalEffect}
      };
      continue;
    }
    const record=s.promiseLedger?.[key];
    if(!record || !pending(record.state)) continue;
    const applied=promise.payoffRefs.flatMap((p,i)=>p.nodeId===node.id && p.choiceIndex===index?[ref.contentHash+'/'+promise.id+'/'+i]:[]);
    record.progressEventId=eventId;
    record.currentNodeId=next?.id;
    record.nextStep=next?.text;
    if(applied.length) {
      record.effectIds.push(...applied);
      if(promise.completionNodeIds.includes(node.id)) record.state='completed';
      if(promise.defer?.nextStepNodeId===node.id) record.state='deferred';
    }
    if(!next && record.state==='progress') record.state='failed';
  }
  for(const entry of contract.settlements ?? []) {
    if(entry.by.nodeId!==node.id || entry.by.choiceIndex!==index) continue;
    const original=settlementRecord(s,entry);
    const issue=settlementProblem(episode,entry,original);
    if(issue || !original) throw new PatchConflict(issue ?? '这项原约定已不可核实。');
    original.state=entry.state;
    original.progressEventId=eventId;
    if(entry.state==='completed') original.effectIds.push(ref.contentHash+'/'+node.id+'/'+index);
  }
}

// Imported choices alone do not prove that the player accepted or settled a promise.
export function restorePromises(s:World,packs:PreparedMap[]) {
  if(s.promiseLedger) return;
  const contractPacks=packs.filter(p=>p.region.episode?.playContract);
  if(!contractPacks.length) return;
  const byRegion=new Map(contractPacks.map(({region,descriptor})=>[region.id,{
    region,hash:descriptor.contentHash,steps:episodeState(region.episode!,s.decisions?.[region.id]).steps
  }]));
  const replay={...s,promiseLedger:{}};
  const receipts=Object.values(s.experienceLedger ?? {}).sort((a,b)=>a.eventSeq-b.eventSeq);
  for(const receipt of receipts) {
    const source=byRegion.get(receipt.regionId);
    if(!source || receipt.contentHash!==source.hash || !containsEvent(s,receipt.eventId)) continue;
    const {region,steps}=source;
    if(receipt.state==='declined') {
      abandonPromises(replay,region.id,receipt.eventId);
      continue;
    }
    if(receipt.state==='encountered') continue;
    const step=steps.find(s=>s.node.id===receipt.nodeId);
    if(!step) continue;
    try {
      enactPromises(replay,region,step.node,step.node.choices.indexOf(step.choice),receipt.eventId);
    } catch(error) {
      if(!(error instanceof PatchConflict)) throw error;
    }
  }
  if(Object.keys(replay.promiseLedger).length) {
    s.promiseLedger=replay.promiseLedger;
    s.stateRevision++;
  }
}
