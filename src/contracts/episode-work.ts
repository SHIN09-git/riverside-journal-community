import type {Episode} from './episode';
import type {FactPredicate} from './candidate';
import {workFamily,workPlace,workVerb} from './field-work';
import {riverWorkSites as sites,serviceWithFlow,type Allocation} from './water-day';
import {services} from './world-patch';

type FieldRead=Extract<FactPredicate,{kind:'service'|'work-available'}>;
type FieldFacts={
  work?:string[];
  workAfterOpening?:string[];
  water?:{services?:Record<string,boolean>;serviceOverrides?:Record<string,boolean>};
};

export function fieldReadProblem(read:FieldRead,facts:FieldFacts) {
  if(read.kind==='work-available') {
    if(!facts.work?.includes(read.workId) && !(read.afterOpening && facts.workAfterOpening?.includes(read.workId)))
      return '这条路线上的现场操作已经完成、尚未恢复，或所需的货物已用尽。';
  } else {
    const water=facts.water;
    if(water?.services?.[read.serviceId]===undefined) return '这份存档里找不到约定的服务。';
    const open=read.afterAllocation
      ? water?.serviceOverrides && (water.serviceOverrides[read.serviceId] ?? serviceWithFlow(read.serviceId,read.afterAllocation))
      : water?.services?.[read.serviceId];
    if(open!==read.open) return '当地服务的开闭状态与这条路线的前提不符。';
  }
}

// Only conditions read before the player's own changes belong on the candidate envelope.
export function episodeFieldPlan(episode:Episode) {
  const reads=new Map<string,FieldRead>();
  const seen=new Set<string>();
  const nodes=new Map(episode.moments.map(n=>[n.id,n]));
  const changes=episode.changes?.filter(p=>p.kind==='service') ?? [];
  const remember=(read:FieldRead)=>reads.set(JSON.stringify(read),read);
  function visit(id:string,local:ReadonlyMap<string,boolean>,flow?:Allocation):string|undefined {
    const key=JSON.stringify([id,flow,...services.options.map(site=>local.get(site))]);
    if(seen.has(key)) return;
    seen.add(key);
    const n=nodes.get(id);
    if(!n) return '现场操作引用了不存在的步骤。';
    if(n.on==='work') {
      const place=workPlace(n.at),verb=workVerb(n.at),family=workFamily(n.at);
      const open=family==='prepare-supplies' || family==='exchange-supplies'?local.get(place):undefined;
      if(open===false) return '这条路线已经停工，需要先恢复服务才能进行现场操作。';
      remember({kind:'work-available',workId:n.at,...(open===true && {afterOpening:true})});
      if(place===sites.gate && (verb==='mill' || verb==='nursery' || verb==='undecided')) flow=verb;
    }
    for(const [index,choice] of n.choices.entries()) {
      const next=new Map(local);
      for(const change of changes) {
        if(change.node!==id || change.option!==index) continue;
        const prior=next.get(change.service);
        if(change.expected===change.open || prior!==undefined && prior!==change.expected)
          return '这一选择要求的开闭状态与这条路线前面实际做过的改变不符。';
        if(prior===undefined) {
          remember({kind:'service',serviceId:change.service,open:change.expected,
            ...(flow && change.service!==sites.freight && {afterAllocation:flow})});
        }
        next.set(change.service,change.open);
      }
      const issue=choice.next && visit(choice.next,next,flow);
      if(issue) return issue;
    }
  }
  const problem=visit(episode.moments[0].id,new Map());
  return {reads:[...reads.values()],problem};
}

export function episodeFieldProblem(episode:Episode,facts:FieldFacts) {
  const {reads,problem}=episodeFieldPlan(episode);
  if(problem) return problem;
  for(const read of reads) {
    const issue=fieldReadProblem(read,facts);
    if(issue) return issue;
  }
}
