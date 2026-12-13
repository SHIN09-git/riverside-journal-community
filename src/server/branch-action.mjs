import {z} from 'zod';
import {maxEpisodeMoments} from '../contracts/episode.ts';

// A final decision may gain a short encore only after both sides have
// already delivered their on-site account. Preserve each account verbatim.
function canExtendEnding(content,root) {
  const e=content.episode,contract=e.playContract,plan=content.experiencePlan;
  const ends=contract?.chapterEnds?.filter(end=>end.nodeId===root.id)??[];
  return plan?.scope==='complete_scene' && !contract?.settlements?.length &&
    !plan.optionalExits?.some(exit=>exit.nodeId===root.id) && plan.earlyLead?.after?.nodeId!==root.id &&
    !e.fixtureActions?.length && !e.changes?.some(change=>change.node===root.id) &&
    e.site.people.some(p=>'local/'+p.id===root.at && !p.fixture && ['worker','resident','traveller','trader'].includes(p.role)) &&
    ends.length===2 && root.choices.every((c,i)=>c.next===null && c.witness?.at===root.at && c.outcome?.length<=220 &&
      ends.some(end=>end.choiceIndex===i && end.state==='completed' && !end.nextGoals?.length));
}
export function branchAction(raw,grant) {
  const content=raw?.proposal?.kind==='episode' && raw.proposal.content;
  const e=content?.episode,ids=grant?.scope?.rootNodeIds;
  if(!e?.site?.people || !content.sceneKitPlan || content.experiencePlan?.routes || e.choiceContract!=='choice-actions/v1' ||
      grant.reasonCode!=='equivalent_choices'||ids?.length!==1 || e.moments.length>=maxEpisodeMoments ||
      e.playContract?.promises?.length || e.route || e.site.encounters?.length)return;
  const root=e.moments.find(n=>n.id===ids[0]);
  if(root?.on!=='choice'||!root.at.startsWith('local/')||root.trial || root.choices.length!==2 ||
      root.choices.some(c=>c.action?.kind!=='decision'||c.visitor||c.pay||c.gain||c.land||c.open||c.via))return;
  const ending=canExtendEnding(content,root);
  if(!ending && root.choices.some(c=>!c.next||c.witness))return;
  const targets=ending?[]:root.choices.map(c=>e.moments.find(n=>n.id===c.next));
  if(targets.some(t=>t?.on!=='choice'||!t.at.startsWith('local/')))return;
  const reserved=new Set([root.at,...targets.map(t=>t.at)]);
  const spots=e.site.people.filter(p=>!p.fixture && ['worker','resident','traveller','sign','trader'].includes(p.role) &&
    !reserved.has('local/'+p.id)).map(p=>'local/'+p.id);
  if(!spots.length)return;
  const name='branch-'+e.moments.indexOf(root);
  if(e.moments.some(n=>n.id===name))return;
  return {id:root.id,name,spots,ending};
}

export function branchShape({spots,ending}) {
  const prose=z.string().trim().min(1).max(300);
  return z.strictObject({side:z.enum(['first','second']),at:z.enum(spots),lead:ending?prose.max(80):prose,
    text:prose,label:z.string().trim().min(1).max(34),outcome:prose});
}

export function branchPrompt(raw,plan,goal){
  const {name,episode:e}=raw.proposal.content;
  return [
    '你是这个游戏场景的作者。玩家做了不同决定，接下来却是相同的操作。请只补写其中一边的一个现场动作，读起来接得上原文，能让玩家亲手做件不同的事。只返回约定的六个字段。',
    'side 选 first 或 second，指待修决定的第一或第二项。该项原按钮、已留下的痕迹及原后继全部保留。at 从可选现场选一个现有人物或物件。不要另造人、物品、付费、奖品或隐形通道。',
    plan.ending ?
    '两项都在同一人这里收尾。系统会原样保留两段结果和原证言。为其中一项加一段可亲自完成的返场。lead 只写接在原结果之后的一句邀请（80 字以内），自然引向 at，不能复述、改口或撤回已发生的事。text 是到了 at 看到或听到的事，label 让玩家做一个具体动作。outcome 写动作带来的可见反应，在当地收场，别再布置差事。' :
    'lead 将替换所选项原结果，写出该项立即生效的原后果，保留证据所述事实，结尾自然引到 at，删去旧的带路话。text 是走到 at 所见所闻。label 是玩家在那里亲手做的具体动作，不能只是去问一句或继续走。outcome 描述动作引起的可见反应，指回该项原 next 所在的地方。下一段还没发生，不要提前兑现。',
    '下面都是供写作参考的故事数据。正文用简体中文，隐藏编号和规则，保留原有叙述人称。',
    JSON.stringify({地点:name,意图:goal,目标:e.playContract?.localGoal,待修决定:plan.id,可选现场:plan.spots,
      现场:e.site.people.map(({id,name,role,text})=>({id:'local/'+id,name,role,text})),原稿:e.moments,痕迹:e.changes})
  ].join('\n');
}

export function stitchBranch(raw,grant,patch) {
  const plan=branchAction(raw,grant);
  if(!plan || grant.format!=='branch_action_v1')throw Error('该原稿不支持局部分支设计。');
  const {side,at,lead,text,label,outcome}=branchShape(plan).parse(patch);
  const result=structuredClone(raw),e=result.proposal.content.episode;
  const root=e.moments.find(n=>n.id===plan.id),index=side==='first'?0:1,choice=root.choices[index];
  const action={id:plan.name,at,on:'choice',tile:null,reading:null,text,choices:[{
    action:{kind:'decision'},label,outcome,next:choice.next,pay:null,gain:null,open:false,land:null,witness:null,visitor:null
  }]};
  choice.next=action.id;
  if(plan.ending){
    choice.outcome+=lead;
    const end=e.playContract.chapterEnds.find(c=>c.nodeId===root.id && c.choiceIndex===index);
    end.nodeId=action.id;end.choiceIndex=0;
  }else choice.outcome=lead;
  e.moments.splice(e.moments.indexOf(root)+1,0,action);
  return result;
}
