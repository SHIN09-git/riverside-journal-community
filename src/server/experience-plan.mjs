import {choiceChanges,EpisodeCheckError} from '../contracts/episode.ts';
import {experienceTarget} from '../contracts/scene-authoring.ts';

const key=({nodeId,choiceIndex})=>nodeId+'/'+choiceIndex;
const matches=(a,b)=>a.nodeId===b.nodeId && a.choiceIndex===b.choiceIndex;
const budget=(sum,part)=>[sum[0]+part[0],sum[1]+part[1]];

function hasPayoff(episode,step,node,choice) {
  switch(step.effect) {
    case 'fixture':
    case 'evidence':
      return choiceChanges(episode,node.id,step.choiceIndex).some(change=>change.kind===step.effect);
    case 'action':
      return ['harvest','victory','evade','buy','sell','work','traverse'].includes(node.on);
    case 'resource':
      return Boolean(choice.pay || choice.gain);
    default:
      return Boolean(choice[step.effect]);
  }
}

export function checkExperiencePlan(episode,plan,scope,world) {
  if (!plan && !scope) return;
  if (!plan || scope && scope!==plan.scope) throw Error('请求的交付范围为 '+scope+'，请返回对应的 experiencePlan。');
  const nodes=new Map(episode.moments.map(node=>[node.id,node]));
  const start=episode.moments[0].id;
  const near=(step)=>nodes.get(step.nodeId)?.choices[step.choiceIndex];
  const chapterEnds=episode.playContract?.chapterEnds ?? [];
  const ends=new Map(chapterEnds.map(end=>[key(end),end.state ?? 'completed']));
  const lead=plan.earlyLead;
  if(lead) {
    const node=nodes.get(lead.after.nodeId),first=nodes.get(start);
    const earlyIds=new Set([start,...first.choices.map(c=>c.next)]);
    const local=episode.site?.people.find(person=>person.id===lead.anchorId.replace(/^local\//,''));
    const anchor=local ?? world.places.find(place=>place.id===lead.anchorId);
    if(node?.on!=='choice' || !near(lead.after)?.next || !earlyIds.has(node.id) ||
       !anchor || ['grain','herb'].includes(local?.role ?? anchor.kind))
      throw Error('提前线索要绑定前两项中的现场选择，选择后继续当前活动，并指向已有可交互的出发点。');
  }
  if(plan.scope==='entry_fragment') {
    if([...ends.values()].includes('completed') || !near(plan.firstAction) || nodes.get(plan.firstAction.nodeId).on==='enter')
      throw Error('入口片段需有可操作的开端，并保留完整目标待办。');
    return {scope:plan.scope,status:'partial',remainingWork:plan.remainingWork};
  }
  if(!episode.playContract) throw Error('完整活动需要明确的玩家目标与可兑现的章节结果。');
  const exits=new Map();
  for(const exit of plan.optionalExits) {
    const id=key(exit),choice=near(exit),ending=ends.get(id);
    if(exits.has(id) || !choice || choice.next || ending==='completed' || exit.state==='failed' && ending!=='failed')
      throw Error('自愿退出或失败须指向彼此不同的非成功结尾：'+id+'。');
    if(exit.state!=='failed' && ending==='failed')
      throw new EpisodeCheckError('自愿离开 '+id+' 同时被登记为章节失败。','voluntary_exit_failure_conflict',
        ['episode','playContract','chapterEnds',chapterEnds.findLastIndex(end=>matches(exit,end))]);
    exits.set(id,exit.state);
  }
  if(plan.routes.filter(r=>r.kind==='main').length!==1 || new Set(plan.routes.map(r=>r.id)).size!==plan.routes.length)
    throw Error('完整活动需要一条主路线，所有路线使用不同 id。');

  const signatures=new Set();
  const budgets=plan.routes.map(route=>{
    let expected=start, payoff=false;
    const path=route.segments.flatMap(segment=>segment.steps);
    for(const step of path) {
      const node=nodes.get(step.nodeId),choice=near(step);
      if(!choice || expected!==step.nodeId)
        throw Error('路线 '+route.id+' 在 '+key(step)+' 不符合实际的选择顺序。');
      if(matches(step,route.payoff)) payoff=hasPayoff(episode,route.payoff,node,choice);
      expected=choice.next;
    }
    if(expected || ends.get(key(path.at(-1)))!=='completed' || !payoff)
      throw Error('路线 '+route.id+' 须走到明确的成功结尾，并兑现可核验的目标后果。');
    const signature=path.map(key).join('|');
    if(signatures.has(signature)) throw Error('同一条路线只可计算一次。');
    signatures.add(signature);
    const offer=route.segments.map(s=>s.estimateSeconds);
    const estimateSeconds=offer.reduce(budget,[0,0]);
    if(offer.some(([low,high])=>low>high) || estimateSeconds[0]<experienceTarget.min)
      throw Error('路线 '+route.id+' 的设计预算不足 '+experienceTarget.min+' 秒，需补足实质活动。');
    return {id:route.id,kind:route.kind,estimateSeconds,stepCount:path.length};
  });
  // Count every completion path in the checked DAG without expanding all choice sequences.
  const counts=new Map();
  function count(id) {
    if(counts.has(id)) return counts.get(id);
    const total=nodes.get(id).choices.reduce((amount,choice,choiceIndex)=>{
      const at=key({nodeId:id,choiceIndex});
      if(choice.next) return amount+count(choice.next);
      if(ends.get(at)==='completed') return amount+1;
      if(!exits.has(at)) throw Error('未说明结尾 '+at+'。请列为完整路线、自愿离开或失败。');
      return amount;
    },0);
    counts.set(id,total);
    return total;
  }
  if (count(start)!==signatures.size) throw Error('有成功结尾的可走路线未被逐条纳入设计预算。');
  const reached=plan.routes.some(route=>route.segments.flatMap(s=>s.steps).some(step=>matches(step,lead.after)));
  if(!reached) throw Error('下一站线索必须出现在可以完成的路线前段。');
  return {scope:plan.scope,status:'designed',durationSource:'design_estimate',humanObservedSeconds:null,
    targetSeconds:experienceTarget,routes:budgets};
}
