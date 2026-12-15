import {z} from 'zod';
import {canonical} from '../contracts/content.ts';
import {choiceActionContract,fixtureActionOutcome} from '../contracts/site-fixtures.ts';
import {jsonPointer} from './generation-recovery.mjs';
import {collectPlayerText} from './player-text.mjs';
import {fieldReviewVariants} from './field-author.mjs';
import {coastDraft,coastLines,coastReading,coastShape,registeredCoast} from './coast.mjs';
import {expandPlaybook,submittedPlaybook} from './playbooks.mjs';

const details={kind:z.enum(['unbound_promise','intent','knowledge','consequence','repetition','meaning','language','fixture_conflict']),
  quote:z.string().min(1).max(140),fix:z.string().min(2).max(180),
  replacement:z.string().trim().min(1).max(480).nullable().optional()};
const review=z.strictObject({issues:z.array(z.union([
  z.strictObject({path:z.string().min(1).max(160),...details}),
  z.strictObject({nodeId:z.string().min(1).max(36),...details})
])).max(8)});

const coastReview=z.strictObject({issues:z.array(z.strictObject({path:z.enum(coastLines),...details})).max(coastLines.length)});

export const openingGateReviewVersion='built-in-opening-gate-v1';

export function openingGateReviewConflict(issues,passage) {
  return !!passage && issues?.length===1 && issues[0].kind==='fixture_conflict' &&
    issues[0].path==='episode.moments[0].choices['+passage.choiceIndex+'].outcome';
}

// One reading per candidate, inside the same attempt deadline and author-call budget.
export function storyReviewInput(request,draft,fields=collectPlayerText(draft),openingGate,revision,raw) {
  const structured=draft.episode?.choiceContract===choiceActionContract;
  // Narrow the review only for a byte-for-byte re-expansion of the registered template.
  // Player text, packages, variant graphs and dependencies still get their normal full checks.
  const small=coastReading(request,draft,raw,revision);
  const compact=small && canonical(collectPlayerText(coastDraft(request,raw.proposal.content)))===canonical(fields);
  const schema=compact?coastReview:review;
  if(compact)fields=small.fields;
  const prompt=compact?small.prompt:[
    '审读这份准备在游戏里发布的候选。只报告会让玩家做错决定、无法兑现行动、关键推理被直接说破、明显矛盾或看不懂的具体问题。可以交空列表。'+
      '一次检查整条路线，合并同一字段的问题，优先写 fields 中的准确 path 和该处原文 quote。措辞和审美偏好不要求返工。'+
      '只要改字就能解决时，replacement 写这个字段替换后的完整短句，保留人物身份、已知事实、费用和实际动作。需要更改规则或不确定时留空为 null。'+
      '推理检查原始材料是否提前写全结论、玩家的假说怎样改变实际查验、误判怎样凭新证据纠正。观演时，舞台可开演、歇息并播放同一首曲子。核对正文是否承诺了静态乐手的演奏手势、座位听感或自动播完。把重复的系统限制改成人物的话，明确真实的收费、约定及证词范围。',
    draft.episode?.field && '现场操作由程序逐步验证，不是看到按钮就能拿到结果。预约时下列现场互斥，只能据实接入一份：'+JSON.stringify(fieldReviewVariants(request,draft)??draft.episode.field),
    revision?.length && '复审以下已改字段及其关联事实。确认原问题是否解决，检查修改有无引入矛盾。保留已经成立的内容。'+JSON.stringify(revision),
    draft.episode?.moments?.some(n=>n.trial) && '带 trial 的选择要由玩家亲手完成，程序核对完整操作记录后才发生结果。millrace 接通水槽，boatman 送三位乘客过河，quarry 开矿车收齐三颗照明石回站，tracks 在翻画箱配四对画片找剩下的一幅，其余地点辨认四对足迹找幼鹿，patrol 躲巡灯取钥匙穿过右门，balance 配秤，echo 按顺序弹五音（琴、五只铃或木响板），beacon 点九灯，clockwork 在船铃处带动铃绳，其余地点带动木鸟。玩家可退出后重试。',
    openingGate && '断旗关的关门属于游戏内置通行条件。主持程序已核对首站的地理往返，真实进入首站时，玩家也可以不经关门、从伊芙处随商队入场。请用 openingGate.victoryEvent 核对已经记录的胜利。值为 null 时，这份请求尚无已核实的胜利，不可宣称已经打赢。已经核实胜利后，从关门出发是行路。关门没有登记为剧情物件，通行依据由游戏维护。',
    structured && '沿可能的分支核对按钮、正文、证词和人物反应。用 fixture 动作核查已登记物件的门闩、粮车、粮架、舞台和交粮。观察允许描述真实的已有状态。自由文字若声称这些物件的开门、装卸、交货、开演或收场已经发生，核对当前选项和之前经过的动作。明确提示接下来去操作舞台，不等于已执行。发现冲突用 fixture_conflict，引用准确字段和短句，指出该补实际动作还是改写叙述。依赖这些物件现在的状态，要在 authorBasis.reads 写对应 fixture-state；引用过去发生的事要有事实来源。单纯表达偏好和听故事可以同物资、同通路收尾。',
    JSON.stringify({intent:request.story,clues:request.activity.clues,actions:request.activity.causalEvents,
      facts:request.activity.world,related:request.relatedHistory,experiences:request.storylinePlay,
      recentPlayerActions:request.recentPlay?.map(p=>({name:p.name,actions:p.novelty?.experience?.actions,
        consequences:p.novelty?.experience?.results,lastAction:p.lastAction})).slice(-4),
      budget:request.continuationBudget,candidate:draft,openingGate,fixtureResults:structured?fixtureActionOutcome:undefined,
      fields:fields.map(({text,...field})=>field)})
  ].filter(Boolean).join('\n\n');
  return {schema,prompt,fields};
}

export async function readStoryCandidate(authors,dir,request,draft,signal,progress,attempt,allFields=collectPlayerText(draft),recoveredText,openingGate,revision,raw,input) {
  const {schema,prompt,fields}=input ?? storyReviewInput(request,draft,allFields,openingGate,revision,raw);
  const result=schema.parse(await authors.draft(request.target,dir,schema,prompt,signal,progress,{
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

// A button can promise two actions when it only starts the first. The
// reviewer may clarify that label, but never revise a contracted promise,
// a price, a route or an action. A new reading of the whole draft follows.
function plainDecisionLabel(draft,issue) {
  if(issue.kind!=='unbound_promise' || !issue.replacement || !issue.path) return false;
  const match=/^episode\.moments\[(\d+)\]\.choices\[(\d+)\]\.label$/.exec(issue.path);
  if(!match) return false;
  const e=draft.episode,n=e.moments[match[1]],c=n?.choices[match[2]];
  return n?.on==='choice' && c?.action?.kind==='decision' && !c.pay && !c.gain && !c.open && !c.land && !c.visitor &&
    !e.playContract?.promises?.length && !e.playContract?.settlements?.length;
}

// Only clarify the direction leading to a single free stage action. The
// fixture itself and its derived words always belong to the game.
function stageDirection(draft,issue) {
  if(issue.kind!=='fixture_conflict' || !issue.replacement || !issue.path) return false;
  const match=/^episode\.moments\[(\d+)\]\.choices\[(\d+)\]\.outcome$/.exec(issue.path);
  if(!match) return false;
  const e=draft.episode,n=e.moments[match[1]],c=n?.choices?.[match[2]];
  if(n?.on!=='choice' || n.trial || c?.action?.kind!=='decision' || !c.next || c.pay || c.gain || c.open ||
      c.land || c.visitor || c.witness || e.playContract?.promises?.length || e.playContract?.settlements?.length) return false;
  const next=e.moments.filter(m=>m.id===c.next);
  if(next.length!==1 || next[0].on!=='choice' || next[0].choices?.length!==1 ||
      !e.site?.people?.some(p=>'local/'+p.id===next[0].at && p.fixture?.kind==='music-stage')) return false;
  const {action}=next[0].choices[0];
  return action?.kind==='fixture' && !action.cost && ['start-performance','rest-stage'].includes(action.operation);
}

// These fields can repeat the same claim across observations, testimony and
// design notes. They belong to this draft, before any world evidence exists.
export function reviewedStoryCopyPaths(raw,issues) {
  const draft=raw?.proposal?.content ?? raw;
  if(raw?.proposal && raw.proposal.kind!=='episode' || draft?.episode?.choiceContract!==choiceActionContract ||
      !issues?.length || !review.safeParse({issues}).success ||
      issues.some(issue=>!['consequence','intent','meaning','knowledge','repetition','language'].includes(issue.kind) &&
        !plainDecisionLabel(draft,issue) && !stageDirection(draft,issue))) return;
  const fields=collectPlayerText(draft);
  // The route teaser is also displayed before travel. It may only change to
  // the exact line the reviewer supplied, never as a related free edit.
  const teaser=issues.some(issue=>issue.path==='possibility');
  const paths=fields.flatMap(({path})=>{
    const person=placeCopy.exec(path), evidence=evidenceCopy.exec(path);
    if(teaser && path==='possibility' || path==='arrival' || path==='episode.playContract.localGoal' || sceneCopy.test(path) || person && !draft.episode.site.people[person[1]].fixture ||
      evidence && draft.episode.changes[evidence[1]].kind==='evidence') return [path];
    return [];
  });
  if(issues.some(issue=>{
    const matches=fields.filter(field=>(issue.path ? field.path===issue.path : field.nodeId===issue.nodeId) &&
      field.text.includes(issue.quote));
    return matches.length!==1 || !paths.includes(matches[0].path) ||
      ['language','repetition','meaning'].includes(issue.kind) && evidenceCopy.test(matches[0].path);
  })) return;
  if(teaser || issues.some(issue=>issue.kind==='fixture_conflict')) {
    if(issues.some(issue=>!issue.path || !issue.replacement)) return;
    return issues.map(issue=>issue.path);
  }
  const plan=draft.experiencePlan;
  if(draft.editorial) for(const field of ['question','decision','consequence','distinction']) paths.push('editorial.'+field);
  if(plan?.scope==='complete_scene') {
    paths.push('experiencePlan.connection');
    plan.routes?.forEach((route,r)=>route.segments.forEach((_,s)=>{
      for(const field of ['action','information','response']) paths.push(`experiencePlan.routes[${r}].segments[${s}].${field}`);
    }));
    plan.optionalExits.forEach((_,index)=>paths.push(`experiencePlan.optionalExits[${index}].reason`));
  }
  return paths;
}

// Compact stories repeat a single sentence in several places on screen.
// Map the review back to its one source only when the entire line matches.
export function reviewedCoastCopyPatch(request,raw,issues) {
  if(!registeredCoast(request)||!coastShape.safeParse(raw).success||!issues?.length||!coastReview.safeParse({issues}).success)return;
  const paths=[],errors=[];
  for(const i of issues) {
    const oldValue=raw.proposal.content[i.path];
    if(!i.replacement || i.quote!==oldValue || i.replacement===oldValue)return;
    const pointer=jsonPointer(['proposal','content',i.path]);
    if(paths.includes(pointer))return;
    paths.push(pointer);
    errors.push({code:i.kind,pointer,oldValue,quote:i.quote,message:i.fix,repair:{operations:['replace'],valueType:'string'}});
  }
  return {paths,errors,related:[]};
}

export function reviewedPlaybookCopyPatch(request,raw,issues) {
  if(!submittedPlaybook(raw) || !issues?.length || !review.safeParse({issues}).success) return;
  const source=raw.proposal.content, story=expandPlaybook(request,source);
  const lines=collectPlayerText(story);
  const field=new Map([['experiencePlan.earlyLead.words','next'],['episode.changes[0].text','discovery'],
    ['episode.site.people[0].text','hook'],['episode.moments[0].text','hook']]);
  // Both endings and the earlier invitation display the same original
  // sentence. Its provenance is the single playbook field, not a graph edge.
  story.episode.playContract.chapterEnds.forEach((end,i)=>{
    end.nextGoals.forEach((goal,k)=>{
      if(goal.words===source.next)field.set('episode.playContract.chapterEnds['+i+'].nextGoals['+k+'].words','next');
    });
  });
  story.episode.moments.forEach((node,i)=>{
    if(['public','private'].includes(node.id)) field.set('episode.moments['+i+'].choices[0].witness.text',node.id+'Reply');
  });
  const paths=[], errors=[], replacements=[], composites=[];
  const device=story.episode.moments.findIndex(n=>n.id==='device');
  const combined=new Map([['episode.moments['+device+'].choices[0].outcome','discovery'],['arrival','hook']]);
  // Text in a composite outcome includes an engine-owned prefix. We may
  // never replace that prefix. Only a matching primary field can authorize
  // the edit, with independent evidence that both corrections agree.
  const fragments=new Map();
  for(const issue of issues) {
    if(!issue.replacement || issue.quote===issue.replacement ||
      !['language','repetition','meaning','intent','consequence','knowledge'].includes(issue.kind))return;
    if(combined.has(issue.path)){composites.push(issue);continue;}
    const key=field.get(issue.path);
    const old=source[key],next=issue.replacement;
    if(!key || old===next || !lines.some(line=>line.path===issue.path && line.text===old))return;
    const parts=old.split(issue.quote);
    if(parts.length!==2 || !next.startsWith(parts[0]) || !next.endsWith(parts[1]))return;
    const value=next.slice(parts[0].length,next.length-parts[1].length);
    if(!value.trim())return;
    const pointer=jsonPointer(['proposal','content',key]);
    if(paths.includes(pointer)){
      if(replacements[paths.indexOf(pointer)]!==next)return;
      continue;
    }
    fragments.set(key,{quote:issue.quote,value});
    paths.push(pointer);replacements.push(next);
    errors.push({code:issue.kind,pointer,oldValue:old,quote:old,message:issue.fix,
      repair:{operations:['replace'],valueType:'string'}});
  }
  for(const issue of composites){
    const key=combined.get(issue.path),edit=fragments.get(key);
    if(!edit || edit.quote!==issue.quote || !issue.replacement.includes(edit.value) ||
       issue.replacement.includes(issue.quote) || !lines.some(l=>l.path===issue.path && l.text.endsWith(source[key])))return;
  }
  return {paths,errors,related:[],replacements,sharedLine:!!composites.length};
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
  if(issues.some(issue=>issue.kind==='fixture_conflict' || issue.path==='possibility')) {
    for(const {path,replacement} of issues) {
      const value=[...root,...path.split(/[.\[\]]+/).filter(Boolean)].reduce((part,field)=>part?.[field],revised);
      if(!changed.includes(path) || value!==replacement) throw Error('路引只能采用审读确认的整句修改。');
    }
  }
  if(canonical(original)!==canonical(restored))
    throw Error('审读修订只能同步本稿的正文与说明。请保留人物、场景、事实引用、操作及其效果。');
  return changed;
}
