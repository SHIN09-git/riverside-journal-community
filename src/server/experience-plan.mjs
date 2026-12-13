import {choiceChanges,EpisodeCheckError} from '../contracts/episode.ts';
import {experienceTarget,earlyChoice} from '../contracts/scene-authoring.ts';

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

// Derive from the checked acyclic graph. Merge suffixes by ending and length:
// even twelve consecutive four-way forks never require enumerating 4^12 paths.
function traceRoutes(episode,plan,nodes,start,ends,exits) {
  const memo=new Map();
  function visit(id) {
    if(memo.has(id)) return memo.get(id);
    const node=nodes.get(id),paths=new Map();
    node.choices.forEach((choice,choiceIndex)=>{
      const step={nodeId:id,choiceIndex},at=key(step);
      if(!choice.next && ends.get(at)!=='completed') {
        if(!exits.has(at)) throw Error('未说明结尾 '+at+'。请列为完整路线、自愿离开或失败。');
        return;
      }
      const payoff=!!node.trial || ['fixture','land','visitor','evidence','witness','resource','open','action']
        .some(effect=>hasPayoff(episode,{...step,effect},node,choice));
      // Reading and action estimates only. No waiting, walking or replay time.
      const chars=(node.text+choice.label+choice.outcome).length;
      const action=node.trial?[15,85]:node.on==='evade'||node.on==='victory'?[3,24]:[0,0];
      const cost=budget(action,[Math.ceil(chars/14),Math.ceil(chars/5)]);
      const tails=choice.next?visit(choice.next).values():[
        {end:at,stepCount:0,count:1,allPaid:false,lead:false,estimateSeconds:[0,0]}];
      for(const tail of tails) {
        const group=tail.end+'/'+(tail.stepCount+1);
        const path={end:tail.end,stepCount:tail.stepCount+1,count:tail.count,
          allPaid:payoff||tail.allPaid,lead:tail.lead||matches(step,plan.earlyLead.after),
          estimateSeconds:budget(cost,tail.estimateSeconds)};
        const old=paths.get(group);
        if(old) {
          path.count+=old.count;
          path.allPaid &&= old.allPaid;
          path.lead ||= old.lead;
          path.estimateSeconds=[Math.min(path.estimateSeconds[0],old.estimateSeconds[0]),
            Math.max(path.estimateSeconds[1],old.estimateSeconds[1])];
        }
        paths.set(group,path);
      }
    });
    memo.set(id,paths);
    return paths;
  }
  const results=[...visit(start).values()];
  if(!results.length || results.some(p=>!p.allPaid))
    throw Error('每条成功路线都须兑现一次玩家操作、现场证据或可核验的世界变化。');
  if(!results.some(p=>p.lead)) throw Error('下一站线索必须出现在可以完成的路线前段。');
  return {scope:plan.scope,status:'designed',durationSource:'design_estimate',humanObservedSeconds:null,
    targetSeconds:experienceTarget,routeSource:'graph',pathCount:results.reduce((n,p)=>n+p.count,0),
    routes:results.map(({end,stepCount,count,estimateSeconds},i)=>({
      id:'route-'+(i+1),kind:i?'alternate':'main',end,stepCount,count,estimateSeconds
    }))};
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
    const local=episode.site?.people.find(person=>person.id===lead.anchorId.replace(/^local\//,''));
    const anchor=local ?? world.places.find(place=>place.id===lead.anchorId);
    if(!earlyChoice(episode.moments,lead.after) ||
       !anchor || ['grain','herb'].includes(local?.role ?? anchor.kind))
      throw Error('提前线索要绑定前两项玩家操作中的现场选择（自动抵达不计），选择后继续当前活动，并指向已有可交互的出发点。');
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
  if(plan.routes===null) return traceRoutes(episode,plan,nodes,start,ends,exits);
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
    if(offer.some(([low,high])=>low>high))
      throw Error('路线 '+route.id+' 的估时区间上下限颠倒。');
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
