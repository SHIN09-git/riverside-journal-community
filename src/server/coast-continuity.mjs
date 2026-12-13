import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {coastGoals} from '../contracts/coast.ts';
import {eventFor,observedFacts} from './candidates.mjs';
import {verifiedConsent} from './upcoming-plans.mjs';
import {coastDraft,registeredCoast} from './coast.mjs';
import {assertPlayerText,collectPlayerText} from './player-text.mjs';
import {writeEpisode} from './episode-author.mjs';
import {hashJSON} from './generation-recovery.mjs';

// Walk backwards from the *actual* settlement. A node in an unplayed arm,
// an action on a different map or a discarded future is never testimony.
function precedingChoices(branch,end,prior) {
  const intro=end && eventFor(branch,end.payload.rootEventId);
  if(!intro || intro.payload.words!==coastGoals[prior] || end.origin!=='world' ||
    end.kind!=='chapter_transition' || end.payload.state!=='completed' || !end.causeEventIds.includes(intro.eventId))return;
  const region=end.targetIds[0],hash=observedFacts(branch).packages[region];
  if(!hash || end.targetIds.length!==1)return;
  const choices=[...branch.eventsForTargets([region])].filter(e=>e.kind==='choice_committed'&&e.origin==='player'&&
    e.payload.opportunityId===region && e.eventSeq>intro.eventSeq && e.eventSeq<end.eventSeq && e.worldId===end.worldId)
    .sort((a,b)=>a.eventSeq-b.eventSeq);
  if(!choices.length || !choices.at(-1).payload.terminal || !end.causeEventIds.includes(choices.at(-1).eventId) ||
    choices.some((e,i)=>i && e.payload.step<=choices[i-1].payload.step))return;
  return (id,option)=>choices.find(e=>e.payload.nodeId===id && (option==null || e.payload.option===option));
}
export function addCoastFacts(branch,req,context) {
  const stop=registeredCoast(req);
  if(!stop)return req;
  const entry=context?.selection??eventFor(branch,req.journey.intentEventId);
  const parent=context?.result??entry?.causeEventIds.map(id=>eventFor(branch,id)).find(e=>e?.kind==='chapter_transition');
  const facts=req.coastFacts={sources:[]};
  const remember=(...events)=>{
    for(const e of events) {
      facts.sources.push(e.eventId);
      if(!req.activity.causalEvents.some(a=>a.eventId===e.eventId))req.activity.causalEvents.push(e);
    }
  };
  if(stop==='sail' && verifiedConsent(branch,entry)?.first==='sail') {
    facts.troupe=true;
    remember(entry);
  }
  const prior={reef:'oven',ice:'reef',stage:'sail'}[stop];
  if(!prior || !parent)return req;
  const did=precedingChoices(branch,parent,prior);
  if(!did)return req;
  if(stop==='reef' && did('mix') && did('heat') && (did('ship')||did('halves'))) {
    facts.bread=did('mix').payload.option===0?'苹果面包':'葱薯卷';
    remember(did('mix'),did('heat'),did('ship')??did('halves'));
  }
  if(stop==='ice' && did('choice',0) && did('permission',0) && did('glow')) {
    facts.public=true;
    remember(did('choice'),did('permission'),did('glow'));
  }
  if(stop==='stage')for(const row of ['front','back']) {
    const teach=did('teach-'+row);
    if(teach && did('audience',row==='front'?0:1) && did('finish')) {
      facts.row=row;
      remember(did('audience'),teach,did('finish'));
    }
  }
  return req;
}

const selection=f=>f?.bread??f?.row??(f?.public?'duet':f?.troupe?'coach':'ordinary');
const options={reef:[{bread:'苹果面包'},{bread:'葱薯卷'}],ice:[{public:true}],stage:[{row:'front'},{row:'back'}]};

// Only replace the affected rows of an audited module. Preserve all authored
// lines and approved copy edits outside those rows. A conflict must go back
// through the bounded author queue, never a silent edit at publication.
function variation(req,draft,facts) {
  if(selection(req.coastFacts)===selection(facts))return structuredClone(draft);
  const pattern=coastDraft(req),variant=coastDraft({...req,coastFacts:facts});
  const changed=structuredClone(draft);
  for(const list of ['moments','site.people']) {
    const rows=ep=>list==='moments'?ep.moments:ep.site.people;
    const old=rows(pattern.episode),edited=rows(changed.episode),to=rows(variant.episode);
    if(old.length!==edited.length || edited.some((row,i)=>row.id!==old[i].id))
      throw Error('本地后备路线和已审读的节点不符，需要重新核对。');
    const result=to.map(row=>{
      const i=old.findIndex(item=>item.id===row.id);
      if(i<0)return row;
      if(isDeepStrictEqual(old[i],row))return edited[i];
      // The reviewed question may contain an extra player action. Bind just
      // the newly proven fact, never replace the author's independent work.
      const adjusted=structuredClone(edited[i]);
      for(const key of new Set([...Object.keys(old[i]),...Object.keys(row)])){
        if(isDeepStrictEqual(old[i][key],row[key]))continue;
        if(!isDeepStrictEqual(old[i][key],edited[i][key]))throw Error('作者已改写备选节点，请重新核对。');
        if(key in row)adjusted[key]=row[key];else delete adjusted[key];
      }
      return adjusted;
    });
    edited.splice(0,edited.length,...result);
  }
  changed.episode.playContract.chapterEnds=variant.episode.playContract.chapterEnds;
  changed.episode.changes=variant.episode.changes;
  return changed;
}

// Check each conditional component before marking the common draft ready.
// None of these directories is a package offer, nor can it mutate a world.
export async function verifyAlternates(req,draft,dir,packageId,signal) {
  const stop=registeredCoast(req);
  if(!req.upcoming || !stop || !options[stop] || selection(req.coastFacts)!=='ordinary')return;
  const alternatives={};
  for(const [index,facts] of options[stop].entries()){
    signal.throwIfAborted();
    const other=variation(req,draft,facts);
    assertPlayerText(collectPlayerText(other));
    const play=await writeEpisode(path.join(dir,'option-'+index),other,req,packageId);
    alternatives[selection(facts)]={hash:hashJSON(other),paths:play.delivery.pathCount};
  }
  return alternatives;
}

export function bindCoast(initial,request,draft,alternatives) {
  if(!registeredCoast(request))return {draft};
  if(registeredCoast(initial)!==registeredCoast(request))throw Error('本次邀约的目标已经改变。');
  const choice=selection(request.coastFacts);
  const changed=choice!==selection(initial.coastFacts);
  const next=variation(initial,draft,request.coastFacts);
  if(changed && alternatives?.[choice]?.hash!==hashJSON(next))
    throw Error('沿途所需的分支尚未通过本地预检。');
  next.episode.playContract.factsUsed=request.coastFacts.sources;
  assertPlayerText(collectPlayerText(next));
  return {draft:next,variant:{choice,changed,sources:request.coastFacts.sources,checkedHash:alternatives?.[choice]?.hash}};
}
