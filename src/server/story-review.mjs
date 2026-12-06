import {z} from 'zod';
import {canonical} from '../contracts/content.ts';
import {choiceActionContract,fixtureActionOutcome} from '../contracts/site-fixtures.ts';
import {jsonPointer} from './generation-recovery.mjs';
import {collectPlayerText} from './player-text.mjs';

const details={kind:z.enum(['unbound_promise','intent','knowledge','consequence','repetition','meaning','language','fixture_conflict']),
  quote:z.string().min(1).max(140),fix:z.string().min(2).max(180)};
const review=z.strictObject({issues:z.array(z.union([
  z.strictObject({path:z.string().min(1).max(160),...details}),
  z.strictObject({nodeId:z.string().min(1).max(36),...details})
])).max(3)});

export const openingGateReviewVersion='built-in-opening-gate-v1';

export function openingGateReviewConflict(issues,passage) {
  return !!passage && issues?.length===1 && issues[0].kind==='fixture_conflict' &&
    issues[0].path==='episode.moments[0].choices['+passage.choiceIndex+'].outcome';
}

// One reading per candidate, inside the same attempt deadline and author-call budget.
export async function readStoryCandidate(authors,dir,request,draft,signal,progress,attempt,fields=collectPlayerText(draft),recoveredText,openingGate) {
  const structured=draft.episode?.choiceContract===choiceActionContract;
  const prompt=[
    '审读这份准备在游戏里发布的候选。用所给结构提交会影响游玩的具体问题；没有问题可以交空列表。'+
      '推理检查原始材料是否提前写全结论、玩家的假说怎样改变实际查验、误判怎样凭新证据纠正。观演时，舞台可开演、歇息并播放同一首曲子。核对正文是否承诺了静态乐手的演奏手势、座位听感或自动播完。把重复的系统限制改成人物的话，明确真实的收费、约定及证词范围。',
    openingGate && '断旗关的关门属于游戏内置通行条件。主持程序已核对首站的地理往返，实际进入仍须战胜守关人。请用 openingGate.victoryEvent 核对已经记录的胜利。值为 null 时，这份请求尚无已核实的胜利，出发仍要等关门打开。已经核实胜利后，从关门出发是行路。关门没有登记为剧情物件，通行依据由游戏维护。',
    structured && '沿可能的分支核对按钮、正文、证词和人物反应。用 fixture 动作核查已登记物件的门闩、粮车、粮架、舞台和交粮。观察允许描述真实的已有状态。自由文字若声称这些物件的开门、装卸、交货、开演或收场已经发生，核对当前选项和之前经过的动作。发现冲突用 fixture_conflict，引用准确字段和短句，指出该补实际动作还是改写叙述。依赖这些物件现在的状态，要在 authorBasis.reads 写对应 fixture-state；引用过去发生的事要有事实来源。单纯表达偏好和听故事可以同物资、同通路收尾。',
    JSON.stringify({intent:request.story,clues:request.activity.clues,actions:request.activity.causalEvents,
      facts:request.activity.world,related:request.relatedHistory,experiences:request.storylinePlay,
      recentPlayerActions:request.recentPlay?.map(p=>({name:p.name,actions:p.novelty?.experience?.actions,
        consequences:p.novelty?.experience?.results,lastAction:p.lastAction})).slice(-4),
      budget:request.continuationBudget,candidate:draft,openingGate,fixtureResults:structured?fixtureActionOutcome:undefined,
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

const sceneCopy=/^episode\.moments\[\d+\]\.(?:text|reading\.(?:title|paragraphs\[\d+\])|choices\[\d+\]\.(?:label|outcome|flavor|witness\.text))$/u;
const placeCopy=/^episode\.site\.people\[(\d+)\]\.text$/u;
const evidenceCopy=/^episode\.changes\[(\d+)\]\.text$/u;

// These fields can repeat the same claim across observations, testimony and
// design notes. They belong to this draft, before any world evidence exists.
export function reviewedStoryCopyPaths(raw,issues) {
  const draft=raw?.proposal?.content ?? raw;
  if(raw?.proposal && raw.proposal.kind!=='episode' || draft?.episode?.choiceContract!==choiceActionContract ||
      !issues?.length || !review.safeParse({issues}).success || !issues.some(issue=>['consequence','intent'].includes(issue.kind)) ||
      issues.some(issue=>!['consequence','intent','meaning'].includes(issue.kind))) return;
  const fields=collectPlayerText(draft);
  const paths=fields.flatMap(({path})=>{
    const person=placeCopy.exec(path), evidence=evidenceCopy.exec(path);
    if(path==='arrival' || sceneCopy.test(path) || person && !draft.episode.site.people[person[1]].fixture ||
      evidence && draft.episode.changes[evidence[1]].kind==='evidence') return [path];
    return [];
  });
  if(issues.some(issue=>{
    const matches=fields.filter(field=>(issue.path ? field.path===issue.path : field.nodeId===issue.nodeId) &&
      field.text.includes(issue.quote));
    return matches.length!==1 || !paths.includes(matches[0].path) ||
      issue.kind==='meaning' && evidenceCopy.test(matches[0].path);
  })) return;
  const plan=draft.experiencePlan;
  if(draft.editorial) for(const field of ['question','decision','consequence','distinction']) paths.push('editorial.'+field);
  if(plan?.scope==='complete_scene') {
    paths.push('experiencePlan.connection');
    plan.routes.forEach((route,r)=>route.segments.forEach((_,s)=>{
      for(const field of ['action','information','response']) paths.push(`experiencePlan.routes[${r}].segments[${s}].${field}`);
    }));
    plan.optionalExits.forEach((_,index)=>paths.push(`experiencePlan.optionalExits[${index}].reason`));
  }
  return paths;
}

export function reviewedStoryCopyPatch(raw,issues) {
  const paths=reviewedStoryCopyPaths(raw,issues);
  if (!paths) return;
  const draft=raw.proposal?.content ?? raw, fields=collectPlayerText(draft);
  const root=raw.proposal ? ['proposal','content'] : [];
  const permission={operations:['replace'],valueType:'string'};
  const keys=path=>path.split(/[.\[\]]+/u).filter(Boolean);
  const pointer=path=>jsonPointer([...root,...keys(path)]);
  const errors=issues.map(issue=>{
    const field=fields.find(field=>(issue.path ? field.path===issue.path : field.nodeId===issue.nodeId) &&
      field.text.includes(issue.quote));
    return {code:issue.kind,pointer:pointer(field.path),oldValue:field.text,quote:issue.quote,message:issue.fix,repair:permission};
  });
  const required=new Set(errors.map(issue=>issue.pointer)), related=[];
  if (required.size!==errors.length) return;
  for (const path of paths) {
    const oldValue=keys(path).reduce((value,key)=>value?.[key],draft), target=pointer(path);
    if (typeof oldValue==='string' && !required.has(target)) related.push({pointer:target,oldValue,repair:permission});
  }
  return {errors,related,paths:[...required,...related.map(field=>field.pointer)]};
}

export function assertReviewedStoryRevision(original,revised,issues) {
  const paths=reviewedStoryCopyPaths(original,issues);
  if(!paths) return;
  const restored=structuredClone(revised), changed=[];
  const root=original.proposal ? ['proposal','content'] : [];
  for(const path of paths) {
    const keys=[...root,...path.split(/[.\[\]]+/).filter(Boolean)], key=keys.pop();
    const readParent=object=>keys.reduce((part,field)=>part?.[field],object);
    const before=readParent(original)?.[key], parent=readParent(restored);
    if(typeof before!=='string' || typeof parent?.[key]!=='string' || parent[key]===before) continue;
    parent[key]=before;
    changed.push(path);
  }
  if(canonical(original)!==canonical(restored))
    throw Error('审读修订只能同步本稿的正文与说明。请保留人物、场景、事实引用、操作及其效果。');
  return changed;
}
