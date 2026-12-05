import {z} from 'zod';
import {canonical} from '../contracts/content.ts';
import {choiceActionContract,fixtureActionOutcome} from '../contracts/site-fixtures.ts';
import {collectPlayerText} from './player-text.mjs';

const details={kind:z.enum(['unbound_promise','intent','knowledge','consequence','repetition','meaning','language','fixture_conflict']),
  quote:z.string().min(1).max(140),fix:z.string().min(2).max(180)};
const review=z.strictObject({issues:z.array(z.union([
  z.strictObject({path:z.string().min(1).max(160),...details}),
  z.strictObject({nodeId:z.string().min(1).max(36),...details})
])).max(3)});

// One reading per candidate, inside the same attempt deadline and author-call budget.
export async function readStoryCandidate(authors,dir,request,draft,signal,progress,attempt,fields=collectPlayerText(draft),recoveredText) {
  const structured=draft.episode?.choiceContract===choiceActionContract;
  const prompt=[
    '审读这份准备在游戏里发布的候选。用所给结构提交会影响游玩的具体问题；没有问题可以交空列表。',
    structured && '沿可能的分支核对按钮、正文、证词和人物反应。只有 fixture 动作会改变门闩、粮车、粮架、舞台或当面交粮。观察允许描述真实的已有状态。自由文字若声称开门、装卸、交货、开演或收场已经发生，核对当前选项和之前经过的动作。发现冲突用 fixture_conflict，引用准确字段和短句，指出该补实际动作还是改写叙述。依赖已有物件现在的状态，要在 authorBasis.reads 写对应 fixture-state；引用过去发生的事要有事实来源。单纯表达偏好和听故事可以同物资、同通路收尾。',
    JSON.stringify({intent:request.story,clues:request.activity.clues,actions:request.activity.causalEvents,
      facts:request.activity.world,related:request.relatedHistory,experiences:request.storylinePlay,
      recentPlayerActions:request.recentPlay?.map(p=>({name:p.name,actions:p.novelty?.experience?.actions,
        consequences:p.novelty?.experience?.results,lastAction:p.lastAction})).slice(-4),
      budget:request.continuationBudget,candidate:draft,fixtureResults:structured?fixtureActionOutcome:undefined,
      fields:fields.map(({text,...field})=>field)})
  ].filter(Boolean).join('\n\n');
  const result=review.parse(await authors.draft(request.target,dir,review,prompt,signal,progress,{
    reviewAttempt:attempt,authorConfig:request.authorConfig,recoveredText}));
  for(const problem of result.issues) {
    const matching=fields.filter(field=>problem.path?field.path===problem.path:field.nodeId===problem.nodeId);
    if(!matching.some(field=>field.text.includes(problem.quote))) {
      const error = Error('作者审读引用了无法在'+(problem.path?'字段 '+problem.path:'节点 '+problem.nodeId)+' 核实的句子。');
      error.candidate = true;
      throw error;
    }
  }
  return result.issues;
}

export function languageRepairPaths(fields,issues) {
  if(!issues.length || issues.some(issue=>issue.kind!=='language')) return;
  const paths=new Set();
  for(const issue of issues) {
    const matching=fields.filter(field=>
      (issue.path?field.path===issue.path:field.nodeId===issue.nodeId) && field.text.includes(issue.quote));
    if(matching.length!==1) return;
    // Evidence that this candidate would create goes through a full revision and a fresh
    // review. A wording-only response may never rewrite an observation.
    if(matching[0].path.startsWith('episode.changes[')) return;
    paths.add(matching[0].path);
  }
  return [...paths];
}

export function assertTextRevision(original,revised,paths) {
  const allowed=new Set(paths);
  const originalText=new Map(collectPlayerText(original).map(field=>[field.path,field.text]));
  const originalStructure=canonical(original);
  const restored=structuredClone(revised);
  for(const field of collectPlayerText(revised).filter(field=>allowed.has(field.path))) {
    if(!originalText.has(field.path) || field.path.startsWith('episode.changes[')) continue;
    const keys=field.path.split(/[.\[\]]+/).filter(Boolean);
    const parent=keys.slice(0,-1).reduce((item,key)=>item[key],restored);
    parent[keys.at(-1)]=originalText.get(field.path);
  }
  if(originalStructure!==canonical(restored))
    throw Error('这次修订只能改列出的文案。请保留选项顺序、物品变化、后续节点和证据。');
}
