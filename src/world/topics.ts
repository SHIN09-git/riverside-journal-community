import {river} from '../../content/seed/water-day';
import type {Place,RegionCatalog} from '../../content/seed/regions';
import type {Moment} from '../contracts/episode';
import {eventPlace,experiences,momentText} from './episodes';
import type {World} from './store';
import {workPlace} from '../contracts/field-work';
import {revisitablePassage} from './navigation';

type Experience=ReturnType<typeof experiences>[number];
type Condition='witness'|'choice'|'entrance'|'message'|'shipment'|'aid'|'refusal'|'arrival';
type Topic={
  topicId:string;actorId:string;condition:Condition;priority:number;exclusiveGroup:string;
  sourceEventIds:string[];read:boolean;repeat:'while-available'|'recall';seq:number;
  title:string;text:string;episode?:Experience;node?:Moment;passage?:boolean;
};
export function testimonyId(hash:string,node:string,actor:string) {return [hash,node,actor].join('|');}
export const arrivalTopic=(person:Place)=>'arrival|'+person.id;

export function residentTopics(s:World,person:Place):Topic[] {
  const day=s.waterDay, actor=person.id;
  if(!day || actor!==river.miller && actor!==river.grower && actor!==river.merchant) return [];
  const out:Topic[]=[];
  const witnessed=(load:NonNullable<typeof day.shipments.mill>)=>load.witnessIds?load.witnessIds.includes(actor):!s.edits?.people[actor];
  function add(condition:Condition,eventId:string|undefined,title:string,text:string) {
    if(!eventId) return;
    const id=[actor,condition,eventId].join('|');
    out.push({topicId:id,actorId:actor,condition,sourceEventIds:[eventId],seq:Number(eventId.split(':').at(-1))||0,
      exclusiveGroup:actor+'/opening',priority:0,read:!!s.readTopics?.[id],repeat:'recall',title,text});
  }
  if(actor===river.merchant) {
    for(const [kind,load] of Object.entries(day.shipments)) if(load && witnessed(load))
      add('shipment',load.deliveredBy,kind==='nursery'?'北驿的药包':kind==='mill'?'北驿的粮担':'绕行的脚夫',
        '我在货台清点过了。这趟送来的'+(kind==='mill'?'是粮食，共':'是药材，共')+load.quantity+'份，账上有数。');
  } else {
    const mill=actor===river.miller,side=mill?'mill':'nursery';
    if(mill && day.shipments.mill && witnessed(day.shipments.mill))
      add('shipment',day.shipments.mill.deliveredBy,'木斗上的白印','那担新粮是我押来的。你看木斗上这道白印，磨石擦出来的。');
    add('aid',day.aid[side],mill?'给停工伙伴的口粮':'重新栽下的药根',
      mill?'你留的那份粮，我分给停工的伙伴了。':'你留下的根苗扎住了。我给它钉了块护苗牌。');
    add('refusal',day.declinedAid?.[side],mill?'收起的粮袋':'没接下的补苗差事',
      mill?'上回你说要留着口粮，我记得。空口袋在柜里，你不必再跑一趟。':'上回你说有别的事。我已经自己去挑带芽的根了。');
  }
  return out;
}

export function topicsAt(s:World,catalog:RegionCatalog,person:Place) {
  const actor=person.id,out=residentTopics(s,person), ledger=Object.values(s.experienceLedger ?? {});
  const settled=new Map(ledger.filter(x=>x.state==='engaged' || x.state==='resolved').map(x=>[x.contentHash+'|'+x.nodeId,x]));
  for(const e of experiences(s,catalog).reverse()) {
    const {ref,region,node}=e,hash=ref.contentHash,anchor=e.episode.anchor===actor;
    function add(condition:'witness'|'choice'|'entrance'|'message',n:Moment|undefined,title:string,text:string,passage=false) {
      const part=n?.id ?? 'route',entry=settled.get(hash+'|'+part);
      const key=testimonyId(hash,part,actor),id=condition==='witness'?key:condition+'|'+key;
      const sources=condition==='witness' && entry?[entry.eventId]:region.causeEventIds ?? [];
      out.push({topicId:id,actorId:actor,exclusiveGroup:actor+'/opening',condition,sourceEventIds:sources,
        read:!!s.readTopics?.[id],seq:entry?.eventSeq ?? 0,repeat:condition==='witness'?'recall':'while-available',
        priority:condition==='witness'?0:region.id===s.pinnedGoal?1:condition==='choice'?2:3,
        title,text,episode:e,node:n,passage});
    }
    for(const {node:n,choice} of e.steps) if(choice.witness && eventPlace(region,choice.witness.at)===actor) {
      const label=Array.from(choice.label);
      add('witness',n,region.name+' · '+label.slice(0,16).join('')+(label.length>16?'…':''),choice.witness.text);
    }
    const choice=node?.on==='choice' && eventPlace(region,node.at)===actor;
    const passage=anchor && e.open && !!e.episode.site && !e.episode.route && !revisitablePassage(catalog,region.id);
    if(choice) add('choice',node,region.name,node.text,passage);
    else if((anchor || node?.on==='work' && workPlace(node.at)===actor) && (node || passage)) {
      const text=!node && passage?'从这里可以回到「'+region.name+'」。':
        node && !passage?momentText(s,region.id,node,catalog):region.note;
      add('entrance',node,region.name,text,passage);
    }
    else if(person.kind==='elder' && s.elderLead && region.episodeOrigin==='town' && !e.past.length && node &&
      (!s.intentEvents?.[river.elder] || region.causeEventIds?.includes(s.intentEvents[river.elder]))) {
      const where=catalog.locate(e.episode.anchor);
      if(where) add('message',node,region.name,'你托我打听的事有了回音。去'+where.region.name+'找'+where.place.name+'，你自己看看。');
    }
  }
  // A visitor created by a choice still has an introduction when the
  // chapter ends. Track it like other conversations, without a new quest.
  if(person.visitor && person.text && !s.readTopics?.[arrivalTopic(person)])
    out.push({topicId:arrivalTopic(person),actorId:actor,condition:'arrival',priority:4,exclusiveGroup:actor+'/opening',
      sourceEventIds:[],read:false,repeat:'recall',seq:0,title:person.name+'的来意',text:person.text});
  return out.sort((a,b)=>a.priority-b.priority || b.seq-a.seq);
}
export function openingTopic(topics:Topic[],selected?:string) {
  return topics.find(t=>t.topicId===selected) ?? topics.find(t=>!t.read || t.repeat==='while-available');
}
