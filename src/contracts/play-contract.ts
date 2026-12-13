import {z} from 'zod';
import type {Episode,WorldContext} from './episode';
import {chapterEnd} from './chapter';

const id=z.string().min(1).max(160);
const key=z.string().regex(/^[a-z][a-z0-9-]{0,35}$/);
const option=z.strictObject({nodeId:key,choiceIndex:z.number().int().min(0).max(3)});
const effect=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('gain'),item:z.enum(['gold','herb','grain']),amount:z.number().int().min(1).max(24)}),
  z.strictObject({kind:z.literal('witness'),at:id}),
  z.strictObject({kind:z.literal('evidence'),at:id,key}),
  z.strictObject({kind:z.literal('open')})
]);
const defer=z.strictObject({nextStepNodeId:key,remaining:id,withinParts:z.number().int().min(1).max(3),finalEffect:effect});
const settlement=z.strictObject({promiseId:key,acceptedEventId:id,by:option,state:z.enum(['completed','failed','abandoned'])});
const promise=z.strictObject({id:key,acceptedBy:option,completionNodeIds:z.array(key).max(6),
  targetRefs:z.array(id).min(1).max(6),payoffRefs:z.array(option.extend({expectedEffect:effect})).min(1).max(6),
  revisitRefs:z.array(id).min(1).max(6),allowPriorEvidence:z.boolean(),defer:defer.nullable()});
export const playContract=z.strictObject({purpose:z.enum(['objective','discovery','reaction','breather','closure']),
  intentEventRefs:z.array(id).max(6),localGoal:id,promises:z.array(promise).max(4),factsUsed:z.array(id).max(8),
  settlements:z.array(settlement).max(4).optional(),chapterEnds:z.array(chapterEnd).max(4).optional()});
export const authoredPlayContract=playContract.extend({settlements:z.array(settlement).max(4),
  chapterEnds:z.array(chapterEnd.extend({state:chapterEnd.shape.state.unwrap(),nextGoals:chapterEnd.shape.nextGoals.unwrap()})).max(4)});
export type PromiseSettlement=z.infer<typeof settlement>;
export type StoryPromise=z.infer<typeof promise>;
export const chapterEndLocation=chapterEnd.pick({nodeId:true,choiceIndex:true});
type ChapterEndLocation=z.infer<typeof chapterEndLocation>;
export const promiseRecord=z.strictObject({
  promiseId:key,regionId:id,contentHash:id,acceptedEventId:id,acceptedBy:id,state:z.enum(['progress','completed','failed','abandoned','deferred']),
  progressEventId:id,currentNodeId:key.optional(),nextStep:id.optional(),effectIds:z.array(id).max(7),revisitRefs:z.array(id),
  targetRefs:z.array(id),defer:defer.nullable()
});

export function matchesPayoff(e:Episode,by:z.infer<typeof option>,x:z.infer<typeof effect>) {
  const c=e.moments.find(n=>n.id===by.nodeId)?.choices[by.choiceIndex];
  if(!c) return false;
  switch(x.kind) {
    case 'gain': return c.gain?.item===x.item && c.gain.amount===x.amount;
    case 'open': return c.open;
    case 'witness': return c.witness?.at===x.at;
    case 'evidence': return e.changes?.some(change=>change.kind==='evidence' && change.node===by.nodeId &&
      change.option===by.choiceIndex && change.at===x.at && change.key===x.key) ?? false;
  }
}

export function settlementProblem(e:Episode,entry:PromiseSettlement,p:z.infer<typeof promiseRecord>|undefined) {
  const node=e.moments.find(n=>n.id===entry.by.nodeId),c=node?.choices[entry.by.choiceIndex];
  if(!p?.defer || p.state!=='deferred') return '原约定当前没有未兑现的分期结果。';
  if(!c || node?.on!=='choice' || !p.revisitRefs.includes(node.at) || !c.witness || !p.revisitRefs.includes(c.witness.at))
    return '必须由玩家在原回访点当面选择，并留下可回访记录。';
  if(entry.state==='completed' && !matchesPayoff(e,entry.by,p.defer.finalEffect)) return '实际效果与原分期约定不符。';
  if(entry.state!=='completed' && (c.pay || c.gain || c.open || c.land || c.visitor))
    return '确认失败或放弃时，只记录结果。';
}

export class PromiseBindingError extends Error {
  readonly code='unbound_promise';
  readonly draftPath:(string|number)[];
  readonly designScope:{nodeIds:string[];promiseId:string};

  constructor(message:string,index:number,p:StoryPromise) {
    super(message);
    this.draftPath=['episode','playContract','promises',index];
    this.designScope={nodeIds:[p.acceptedBy.nodeId],promiseId:p.id};
  }
}

export class ChapterEndBindingError extends Error {
  readonly code='chapter_end_binding';
  readonly draftPath:(string|number)[];

  constructor(index:number,end:ChapterEndLocation,next:string|null|undefined) {
    super('第 '+(index+1)+' 个章节结果绑定在 '+end.nodeId+' 的第 '+(end.choiceIndex+1)+' 个选项。'+
      (next?'这个选项继续到 '+next+'。':'这个选项不是有效的结尾。')+' 请绑定到玩家实际能走到的结尾。');
    this.draftPath=['episode','playContract','chapterEnds',index];
  }
}

export function chapterEndTargets(e:Pick<Episode,'moments'|'playContract'>,index:number):ChapterEndLocation[] {
  const ends=e.playContract?.chapterEnds ?? [], end=ends[index], first=e.moments[0]?.id;
  const nodes=new Map(e.moments.map(node=>[node.id,node]));
  const origin=end && nodes.get(end.nodeId), next=origin?.choices[end.choiceIndex]?.next;
  if(!origin || origin.on==='enter' || !first || !next || !nodes.has(next) || nodes.size!==e.moments.length) return [];

  function reachable(start:string,skipEndingEdge=false) {
    const pending=[start],seen=new Set<string>();
    for(const id of pending) {
      const node=nodes.get(id);
      if(!node || seen.has(id)) continue;
      seen.add(id);
      for(const [choiceIndex,choice] of node.choices.entries()) {
        if(choice.next && !(skipEndingEdge && id===end.nodeId && choiceIndex===end.choiceIndex)) pending.push(choice.next);
      }
    }
    return seen;
  }
  // A terminal must be downstream of this choice and inaccessible if the choice is skipped.
  const outside=reachable(first,true);
  if(!outside.has(origin.id)) return [];
  const downstream=reachable(next);
  return e.moments.flatMap(node=>{
    if(node.on==='enter' || !downstream.has(node.id) || outside.has(node.id)) return [];
    return node.choices.flatMap((choice,choiceIndex)=>choice.next===null &&
      !ends.some(ending=>ending.nodeId===node.id && ending.choiceIndex===choiceIndex)?[{nodeId:node.id,choiceIndex}]:[]);
  });
}

// Authors sometimes enumerate the whole itinerary as the settlement target.
// Narrow it only when every other stop is provably unavoidable on the one
// local, unbranched walk to that exact person. No inferred enemies or rewards.
export function settlementTargets(e:Episode,p:StoryPromise):string[] {
  const original=p.targetRefs;
  if(p.defer || p.allowPriorEvidence || p.completionNodeIds.length!==1 || original.length<2 ||
      new Set(original).size!==original.length) return original;
  const nodes=new Map(e.moments.map(n=>[n.id,n]));
  const end=nodes.get(p.completionNodeIds[0]);
  const local=(at:string)=>e.site?.people.some(o=>o.id===at);
  if(end?.on!=='choice' || !local(end.at) || !original.includes(end.at)) return original;
  let id=nodes.get(p.acceptedBy.nodeId)?.choices[p.acceptedBy.choiceIndex]?.next;
  const steps=new Set<string>(),sites=new Set([end.at]);
  while(id && id!==end.id) {
    const n=nodes.get(id);
    if(steps.has(id) || n?.on!=='choice' || !local(n.at) || n.choices.length!==1) return original;
    sites.add(n.at);
    steps.add(id);
    id=n.choices[0].next;
  }
  return id===end.id && original.every(ref=>sites.has(ref))?[end.at]:original;
}

export function checkPlayContract(e:Episode,places?:WorldContext['places']) {
  const contract=e.playContract;
  if(!contract) return;
  const node=(key:string)=>e.moments.find(n=>n.id===key);
  const known=(ref:string)=>e.site?.people.some(p=>p.id===ref && !['grain','herb'].includes(p.role)) ||
    (places ? places.some(p=>p.id===ref && !['grain','herb'].includes(p.kind)) : ref.includes('/'));
  for(const [index,end] of (contract.chapterEnds ?? []).entries()) {
    const n=node(end.nodeId),choice=n?.choices[end.choiceIndex];
    if(!choice || choice.next || n?.on==='enter')
      throw new ChapterEndBindingError(index,end,choice?.next);
    if(end.nextGoals?.some(g=>!known(g.anchorId))) throw Error('下一目标必须从已知人物或地标出发。');
  }
  if(new Set(contract.promises.map(p=>p.id)).size!==contract.promises.length) throw Error('剧情承诺 ID 重复。');
  for(const [index,p] of contract.promises.entries()) {
    const fail=(reason:string)=>{throw new PromiseBindingError('节点 '+p.acceptedBy.nodeId+' 的承诺 '+p.id+' 未实现。'+reason,index,p);};
    const accept=node(p.acceptedBy.nodeId);
    const next=accept?.choices[p.acceptedBy.choiceIndex]?.next;
    if(accept?.on!=='choice' || !next) {fail('接受必须由玩家在现场选择，并进入可执行步骤。');continue;}
    if(p.revisitRefs.some(ref=>!known(ref))) fail('回访对象必须是实际存在的人物或地标。');
    const seen=new Set<string>();
    function follow(key:string) {
      if(seen.has(key)) return;
      seen.add(key);
      for(const c of node(key)?.choices ?? []) if(c.next) follow(c.next);
    }
    follow(next);
    const milestones=p.defer?[p.defer.nextStepNodeId]:p.completionNodeIds;
    if(!milestones.length || p.defer && p.completionNodeIds.length || milestones.some(id=>!seen.has(id) || !node(id) || node(id)!.on==='enter'))
      fail('完成或分期节点必须绑定真实行动，抵达地区不足以兑现承诺。');
    for(const r of p.payoffRefs) {
      if(!milestones.includes(r.nodeId))
        fail('payoffRefs 的 '+r.nodeId+' 没有列入实际结算节点 '+milestones.join('、')+'。若交给管事领赏，完成节点和 targetRefs 对应领赏选项和管事。若在战场即时给奖，把 gain、证词和 payoffRefs 都放在胜利节点。');
      if(!matchesPayoff(e,r,r.expectedEffect))
        fail('节点 '+r.nodeId+' 的物品、数量或世界变化与约定不符。');
    }
    const unpaid=milestones.find(id=>!p.payoffRefs.some(payoff=>payoff.nodeId===id));
    if(unpaid)
      fail('节点 '+unpaid+' 缺少实际结算效果。若战斗只是领赏前的步骤，只把领赏节点写进 completionNodeIds，targetRefs 填领赏所用的人物或地点，allowPriorEvidence 填 false。若胜利时立即领赏，把收益和可回访记录放在胜利节点。');
    if(new Set(p.payoffRefs.map(r=>JSON.stringify(r))).size!==p.payoffRefs.length)
      fail('同一效果只登记一次。');
    if(p.defer && 'at' in p.defer.finalEffect && !p.revisitRefs.includes(p.defer.finalEffect.at))
      fail('后续记录必须留在约定的回访对象上。');
    const combat=milestones.some(id=>node(id)?.on==='victory' || node(id)?.on==='evade');
    if(combat) {
      const foes=e.site?.encounters ?? [];
      if(foes.length!==1 || p.targetRefs.length!==1 || foes[0].id!==p.targetRefs[0] ||
        milestones.some(id=>node(id)?.at!=='site'))
        fail('战斗承诺需要本站唯一且明确绑定的实际敌人。');
    } else {
      const tied=(ref:string)=>milestones.some(id=>node(id)?.at===ref);
      const unbound=p.targetRefs.find(ref=>!tied(ref));
      if(unbound) fail('targetRefs 中的 '+unbound+' 未在实际结算节点使用。若向管事领赏，只填该结算所用的人物或地点，allowPriorEvidence 填 false。');
    }
    if(p.allowPriorEvidence && (!combat || milestones.some(id=>node(id)?.on!=='victory')))
      fail('只有本站唯一战斗目标的提前胜利可用于接取后的结算。');
    if(p.payoffRefs.some(r=>{
      const witness=node(r.nodeId)?.choices[r.choiceIndex]?.witness;
      return !(witness && p.revisitRefs.includes(witness.at) || e.changes?.some(edit=>edit.kind==='evidence' &&
        edit.node===r.nodeId && edit.option===r.choiceIndex && p.revisitRefs.includes(edit.at)));
    })) fail('兑现或进展必须在可回访对象上留下实际证词或记录。');
  }
}
