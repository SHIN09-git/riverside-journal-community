import {createHash, randomUUID} from 'node:crypto';
import {appendFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {z} from 'zod';
import {assetCatalog, assetVersions} from '../contracts/assets.ts';
import {canonical} from '../contracts/content.ts';
import {EpisodeCheckError, sceneEpisodeDraft, episodeSchema, maxEpisodeMoments, momentTargetReferences} from '../contracts/episode.ts';
import {ChapterEndBindingError, PromiseBindingError, chapterEndLocation, chapterEndTargets, playContract} from '../contracts/play-contract.ts';
import {completeScenePlan} from '../contracts/scene-authoring.ts';
import {playbookText,submittedPlaybook} from './playbooks.mjs';
import {replaceSnapshot} from './local.mjs';

export const draftSchemaVersion = 'riverside-author-draft-v1';
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const hashJSON = value => digest(canonical(JSON.parse(JSON.stringify(value))));

const validationFiles = ['../contracts/episode.ts','../contracts/episode-work.ts','../contracts/play-contract.ts',
  '../contracts/content.ts','../contracts/assets.ts','../contracts/candidate.ts','./candidates.mjs','./destination.mjs','./episode-author.mjs','./experience-plan.mjs','./gameplay.mjs',
  './mechanic-author.mjs','./packages.mjs','./rule-compiler.mjs','./verify-mechanic.mjs','./story-review.mjs',
  './player-text.mjs','./generation-recovery.mjs','./site-scenery.mjs','./playbooks.mjs',
  '../contracts/site-fixtures.ts','../contracts/scene-authoring.ts','../contracts/scenery.ts','../contracts/landscape.ts','../contracts/field-trial.ts',
  '../contracts/coast.ts','../contracts/chapter.ts','../contracts/shore-work.ts','./coast.mjs','./coast-scenes.mjs',
  './coast-sites.mjs','./coast-continuity.mjs','./blueprints.mjs','./upcoming-plans.mjs',
  '../contracts/wayfarer-puzzles.ts','../../content/authoring/scene-kits.mjs','../../content/authoring/districts.mjs'];
const validatorVersion = hashJSON(validationFiles.map(name => digest(readFileSync(new URL(name, import.meta.url)))));

// Permit a player-initiated recheck of an intact draft after a compiler upgrade.
// Reuse the original artifact, never a rejected rewrite. The dependency check
// consumes this chance, even when the new validator rejects the draft again.
export function canRecheckGameplay(checkpoint,reviewed=[]) {
  const {artifact,pendingRepair:repair,dependencies}=checkpoint;
  return !!(dependencies?.validatorVersion && dependencies.validatorVersion!==validatorVersion &&
    artifact?.complete && !artifact.internal && artifact.kind==='draft' && !checkpoint.recoveredOutput &&
    repair && !repair.mergedArtifact && repair.baseDraftHash===artifact.sha256 && repair.errors?.length &&
    (repair.kind==='patch' && !repair.rejected && !repair.reviewAttemptId &&
       repair.errors.every(e=>e.code==='unrecognized_keys' && e.oldValue===null && e.expected==='absent' &&
          /^\/proposal\/content\/episode\/moments\/\d+\/reading$/.test(e.pointer)) ||
    repair.kind==='full' && (repair.errors.every(e=>e.code==='gameplay') ||
      repair.errors.length===1 && momentOverflow(repair.errors[0]) && repair.errors[0].received.length<=maxEpisodeMoments ||
      reviewed.length===repair.errors.length && reviewed.every((issue,i)=>
        issue.path && issue.quote && issue.replacement && issue.path===repair.errors[i].pointer &&
        issue.kind===repair.errors[i].code && issue.fix===repair.errors[i].message &&
        (['consequence','intent','meaning','knowledge','repetition','language'].includes(issue.kind) ||
          issue.kind==='unbound_promise' && /^episode\.moments\[\d+\]\.choices\[\d+\]\.label$/.test(issue.path))))));
}

function momentOverflow(issue) {
  return issue.code==='too_big' && issue.pointer==='/proposal/content/episode/moments' &&
    issue.received?.type==='array' && Number.isSafeInteger(issue.received.length) && issue.received.length>0;
}

// A first submission that never fit the transport schema has no approved
// event graph. Asking for a length-preserving edit here is unsatisfiable.
// Never give a revision of a previous, possibly reviewed graph this freedom.
export function oversizeSubmission(artifact,raw,errors) {
  const nodes=raw?.proposal?.kind==='episode' && raw.proposal.content?.episode?.moments;
  if (artifact.kind!=='draft' || artifact.internal || artifact.parentArtifactHash || artifact.draftRevision!==1 ||
    !Array.isArray(nodes) || errors.length!==1 || !momentOverflow(errors[0]) ||
    errors[0].received.length!==nodes.length || nodes.length<=maxEpisodeMoments) return;
  return {kind:'regenerate',baseDraftHash:artifact.sha256,errors,
    report:'首稿有 '+nodes.length+' 个事件，超过 '+maxEpisodeMoments+' 个的上限。按同一路引重新提交较短的完整一站。合并过场和连句，保留事实、操作、不同选项的后果和可回访的结尾。'};
}

// Older builds confused playbook copy ("next") with a graph edge. Only
// revisit a complete child of this exact draft on an explicit upgrade retry.
export function playbookRetryCandidate(checkpoint,last) {
  const {artifact,dependencies,pendingRepair:repair}=checkpoint,child=last?.artifact;
  if(!dependencies?.validatorVersion || dependencies.validatorVersion===validatorVersion ||
    checkpoint.recoveredOutput || repair?.kind!=='full' || repair.mergedArtifact || !repair.errors?.length ||
    last?.kind!=='repair' || last.error!=='完整修订改动了原稿中的剧情连边。' ||
    !artifact?.complete || artifact.internal || artifact.kind!=='draft' || repair.baseDraftHash!==artifact.sha256 ||
    !child?.complete || child.internal || child.kind!=='draft' || child.parentArtifactHash!==artifact.sha256) return;
  return child;
}

export function checkPlaybookRetry(original,revision,shape) {
  if(!submittedPlaybook(original) || !shape.safeParse(original).success || !shape.safeParse(revision).success)
    throw Error('当前任务无法沿用保存的简稿。');
  assertBoundedRevision(original,revision);
}

// Local capability checks happen after a turn is reserved but before it is
// submitted. Never refund an accepted, uncertain or partially written turn.
export function preflightFailure(attempt, error) {
  const phase=attempt.providerCalls?.at(-1)?.phase;
  const turn=phase==='reviewing' ? attempt.storyReview : attempt;
  if (!turn || turn.turnSubmitted || turn.turnStarted || turn.providerTurnId || turn.firstDelta ||
      turn.usage || turn.artifact || turn.patch || turn.turnCompleted) return;
  if (attempt.providerCalls?.at(-1)?.notSubmitted) return 'cancel_before_dispatch';
  if (error?.authorEvent==='waiting_auth') return 'author_login';
  if (error?.code==='author_connection_changed') return 'author_changed';
  if (['effort_capability_unknown','unsupported_effort'].includes(error?.code)) return 'author_settings';
  // beginProviderTurn checks the world limit before reserving a call. Keep
  // the stop in the history, but never count it as a rejected design.
  if (!attempt.providerCalls?.length && !attempt.storyReview && !attempt.sessionId &&
      (error?.budgetExhausted || !error && (attempt.preflight==='author_quota' ||
        attempt.validation?.complete && attempt.validation.kind==='validation' &&
        attempt.error==='本次旅程的创作额度已用完。'))) return 'author_quota';
  if (error) return;
  if (['author_login','author_settings','author_changed'].includes(attempt.preflight)) return attempt.preflight;
  if (phase && attempt.validation?.complete && attempt.validation.kind==='validation' &&
      attempt.error==='原作者的连接配置已更改。请用当前作者设置继续保留的草稿。') return 'author_changed';
  // Pre-0.11 clients wrote this diagnostic without a machine-readable code.
  if (attempt.runIdentity?.effortRequested && !attempt.runIdentity.effortApplied &&
      !attempt.runIdentity.modelReported && attempt.error?.startsWith('当前作者无法为 ') &&
      attempt.error.endsWith('请选择支持的档位或使用默认设置。')) return 'author_settings';
}

// A lost connection says nothing about the design of a level. Keep this
// separate from a partial/invalid reply and from unconfirmed remote work.
export function authorTransportIssue(error) {
  if(!error || error.candidate || error.draftDiagnosed || error.draftPath)return;
  const status=Number(error.status ?? error.statusCode ?? error.cause?.status);
  const code=String(error.code ?? error.cause?.code ?? '');
  const text=String(error.message??'');
  if(status===429 || /\b(?:HTTP(?: error)?\s*429|429 Too Many Requests|rate[ -]?limit(?:ed| exceeded)?)\b|请求过于频繁/iu.test(text))
    return 'author_busy';
  if([502,503,504].includes(status) || /^(?:ECONNRESET|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|UND_ERR_(?:SOCKET|CONNECT_TIMEOUT))$/u.test(code) ||
    /(?:\bHTTP\s*50[234]\b|\b(?:ECONNRESET|ETIMEDOUT|fetch failed|network error|socket hang up|connection (?:reset|refused|lost)|stream disconnected)\b|连接中断|网络连接失败|无法连接到作者)/iu.test(text))
    return 'author_connection';
}

export function consumesAuthorAttempt(attempt) {
  return !['revalidate','local_basis','local_copy'].includes(attempt.kind) &&
    (attempt.providerCalls?.at(-1)?.phase==='reviewing' || !preflightFailure(attempt));
}

export function validationDependencies(request, shape, buildId) {
  return {schemaVersion: draftSchemaVersion, schemaHash: hashJSON(z.toJSONSchema(shape)), validatorVersion,
    assetsHash: hashJSON([Object.fromEntries(assetCatalog), Object.fromEntries(assetVersions)]),
    factsHash: validationFactsHash(request,buildId)};
}

const validationFactsHash = (request,buildId) => hashJSON({predicates:request.planPredicates,facts:request.planningFacts,
  world:request.activity?.world,intent:request.intent ?? request.story ?? null,
  journey:request.journey,clues:request.activity?.clues,buildId});

export function basisRepairIdentity({production:p,request:r,buildId},base) {
  return {requestId:p.requestId,unitId:p.unitId,intentRevision:p.intentRevision,parentArtifactHash:base.sha256,
    factsHash:validationFactsHash(r,buildId),cluesHash:hashJSON(r.activity.clues),
    intentHash:hashJSON([r.target,r.intentRevision,r.intent,r.story,r.journey,r.planPredicates])};
}

export async function atomicGenerationJSON(file, value) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, JSON.stringify(value, null, 2), {flush:true});
  await replaceSnapshot(temporary, file);
}

export async function writeGenerationEvent(dir, entry) {
  await appendFile(path.join(dir, 'events.jsonl'), JSON.stringify(entry) + '\n', {flush:true});
}

export async function recoverGenerationEvents(dir) {
  const file = path.join(dir, 'events.jsonl');
  const raw = await readFile(file, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const valid = [];
  let sequence = 0, damaged = false;
  for (const line of raw.split('\n').filter(Boolean)) {
    try {
      const entry = JSON.parse(line);
      if (!Number.isSafeInteger(entry.generationSeq) || entry.generationSeq <= sequence || !entry.event?.kind)
        throw Error('生成事件序号无效。');
      sequence = entry.generationSeq;
      valid.push(line);
    } catch {
      damaged = true;
      break;
    }
  }
  if (damaged) {
    const temporary = file + '.' + randomUUID() + '.tmp';
    await writeFile(temporary, valid.map(line => line + '\n').join(''), {flush:true});
    await replaceSnapshot(temporary, file);
  }
  return {sequence, damaged};
}

export const legacyUpcomingIntentReason = '玩家已经改了打算。';

export async function legacyUpcomingPreparedReceipt(dir,job,{binding,result}) {
  const p=job.production, attemptId=job.attempts.at(-1)?.token;
  if(!z.uuid().safeParse(attemptId).success) return;
  const raw=await readFile(path.join(dir,'events.jsonl'),'utf8');
  const events=[];
  let sequence=0;
  for(const line of raw.split('\n').filter(Boolean)) {
    const {generationSeq,event}=JSON.parse(line);
    if(!event || !Number.isSafeInteger(generationSeq) || generationSeq<=sequence) return;
    sequence=generationSeq;
    if(event.jobId===job.id && event.requestId===p.requestId && event.unitId===p.unitId && event.intentRevision===p.intentRevision &&
      ['upcoming_prepared','upcoming_binding','upcoming_binding_checked','upcoming_binding_deferred','upcoming_binding_stale',
        'upcoming_replan_queued'].includes(event.kind)) events.push(event);
  }
  const [bound,failed]=events.slice(-2), prepared=events.slice(0,-2).findLast(e=>e.kind==='upcoming_prepared');
  if(failed?.kind!=='upcoming_binding_stale' || failed.reason!==legacyUpcomingIntentReason || bound?.kind!=='upcoming_binding' ||
    bound.bindingEventId!==binding.eventId || bound.parentResultEventId!==result.eventId || !prepared ||
    [failed,bound,prepared].some(e=>e.attemptId!==attemptId || e.preparedArtifactHash!==prepared.preparedArtifactHash) ||
    !/^[a-f0-9]{64}$/.test(prepared.preparedArtifactHash) || !/^[a-f0-9]{64}$/.test(prepared.privateContentHash)) return;
  const artifact={path:'attempt-'+attemptId+'/prepared.json',sha256:prepared.preparedArtifactHash,jobId:job.id,kind:'prepared',at:prepared.at};
  return {artifact,attemptId,contentHash:prepared.privateContentHash,failedAt:failed.at};
}

const artifactName = /^(?:attempt-[a-f0-9-]+\/)(?:draft-\d+\.json|merged-draft-\d+\.json|prepared\.json|(?:partial|recovered)-[a-f0-9-]+\.txt|patch-[a-f0-9-]+\.json|validation-[a-f0-9-]+\.json)$/;

export async function saveArtifact(dir, name, text, metadata) {
  if (!artifactName.test(name)) throw Error('草稿文件路径无效。');
  const file = path.join(dir, name);
  await mkdir(path.dirname(file), {recursive:true});
  await writeFile(file, text, {flag:'wx', flush:true});
  return {path:name, sha256:digest(text), ...metadata};
}

export async function readArtifact(dir, artifact) {
  if (!artifactName.test(artifact.path)) throw Error('草稿文件路径无效。');
  const text = await readFile(path.join(dir, artifact.path), 'utf8');
  if (digest(text) !== artifact.sha256) throw Error('保存的草稿与原来的校验值不符。');
  return text;
}

const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);
const protectedKeys = new Set(['id','kind','anchor','pay','gain','reward','rewards','next','via','open','land','item','route','intents',
  'causes','reads','authorBasis','changes','witness','visitor','chapterEnds','playContract','fixtureActions']);

export function jsonPointer(keys) {
  return keys.length ? '/' + keys.map(key => String(key).replaceAll('~','~0').replaceAll('/','~1')).join('/') : '';
}

function pointerKeys(pointer) {
  if (!pointer.startsWith('/') || pointer.length > 420) throw Error('修稿路径无效。');
  const keys = pointer.slice(1).split('/').map(key => {
    if (/~(?![01])/u.test(key)) throw Error('修稿路径无效。');
    return key.replaceAll('~1','/').replaceAll('~0','~');
  });
  if (keys.some(key => !key || unsafeKeys.has(key)) || jsonPointer(keys) !== pointer) throw Error('修稿路径无效。');
  return keys;
}

const lookup = (root, keys) => keys.reduce((object,key) => object && typeof object === 'object' &&
  Object.hasOwn(object,key) ? object[key] : undefined, root);

const cleanKeys = value => !value || typeof value !== 'object' || Object.entries(value).every(([key,child]) =>
  !unsafeKeys.has(key) && cleanKeys(child));

function summarizeValue(value) {
  if (value === undefined) return {type:'missing'};
  if (value === null) return {type:'null', value};
  if (Array.isArray(value)) return {type:'array', length:value.length};
  if (typeof value === 'object') return {type:'object'};
  return {type:typeof value, value:typeof value === 'string' ? value.slice(0,120) : value};
}

const draftRoot = raw => raw?.proposal ? ['proposal','content'] : [];
const references = candidates => [...new Map(candidates.map(candidate=>[candidate.value,candidate])).values()].slice(0,24);
const basisPath = raw => jsonPointer([...draftRoot(raw),'basisIndex']);

export function activityBasisIssue(raw, request, visibleCauses) {
  const clues = request.activity?.clues;
  if (!clues || raw?.proposal && !['episode','mechanic'].includes(raw.proposal.kind)) return;
  const content = lookup(raw,draftRoot(raw));
  if (!content || !Object.hasOwn(content,'basisIndex')) return;
  const oldValue = content.basisIndex;
  if (Number.isInteger(oldValue) && oldValue>=0 && oldValue<=11 && clues[oldValue]) return;
  const seen = new Set();
  const candidateReferences = clues.flatMap((clue,value)=>{
    const id = clue?.eventId;
    if (value>11 || !id || seen.has(id) || !visibleCauses.has(id)) return [];
    seen.add(id);
    return [{value,source:'request.activity.clues',eventId:id,...(clue.text && {text:clue.text})}];
  });
  const options = candidateReferences.map(ref=>`${ref.value} (${ref.eventId})`).join('、');
  return {code:'invalid_basis_index',pointer:basisPath(raw),oldValue,received:summarizeValue(oldValue),
    message:options?'所选行动索引无效。只可从与原稿因果一致的行动中选择 '+options+'。':'所选行动索引无效。原稿没有可核对的候选行动。',
    ...(candidateReferences.length && {repair:{operations:['replace'],valueType:'number',candidateReferences}})};
}

export function duplicateDestinationIssue(raw, name) {
  return {code:'duplicate_destination_name',pointer:jsonPointer([...draftRoot(raw),'name']),oldValue:name,
    message:'新地点「'+name+'」与已有地点同名。'};
}

function factEntry(keys,raw) {
  const path=keys.slice(draftRoot(raw).length);
  return /^\d+$/.test(String(path.at(-1))) && (
    path.length===3 && path[0]==='editorial' && path[1]==='sourceEventIds' ||
    path.length===4 && path[0]==='episode' && path[1]==='playContract' && ['intentEventRefs','factsUsed'].includes(path[2]));
}

const draftMoment = episodeSchema.shape.moments.element.shape;
const choiceNext = draftMoment.choices.element.shape.next;

export function draftNextDiagnostics(raw) {
  const root = draftRoot(raw);
  if (root.length && raw.proposal.kind !== 'episode') return [];
  const momentsPath = [...root,'episode','moments'];
  const moments = lookup(raw,momentsPath);
  if (!Array.isArray(moments)) return [];
  const ids = new Map();
  for (const moment of moments) {
    if (draftMoment.id.safeParse(moment?.id).success) ids.set(moment.id,(ids.get(moment.id) ?? 0)+1);
  }
  const issues = [];
  for (const [i,moment] of moments.entries()) {
    if (!Array.isArray(moment?.choices)) continue;
    const candidates = [...ids].filter(([id,count])=>id!==moment.id && count===1)
      .map(([value])=>({value,source:'episode.moments'}));
    for (const [j,choice] of moment.choices.entries()) {
      if (!choice || typeof choice !== 'object' || Array.isArray(choice)) continue;
      const oldValue = Object.hasOwn(choice,'next') ? choice.next : undefined;
      const parsed = choiceNext.safeParse(oldValue);
      if (parsed.success && (oldValue===null || ids.has(oldValue))) continue;
      const code = oldValue===undefined ? 'missing_field' : parsed.success ? 'invalid_reference' :
        typeof oldValue==='string' ? 'invalid_format' : 'invalid_type';
      const message = oldValue===undefined ? '这个选项缺少 next 字段。' : parsed.success ?
        'next 指向原稿中未声明的事件节点。' : 'next 的值不符合事件节点 ID 的格式。';
      issues.push({code,pointer:jsonPointer([...momentsPath,i,'choices',j,'next']),oldValue,
        expected:'episode.moments[].id',received:summarizeValue(oldValue),message,
        ...(candidates.length && {repair:{operations:[oldValue===undefined?'add':'replace'],candidateReferences:candidates}})});
    }
  }
  return issues;
}

function declaredReferences(keys, raw, world) {
  if (!world) return [];
  const root = draftRoot(raw), relative = keys.slice(root.length);
  const draft = lookup(raw,root), episode = draft?.episode;
  const actors = on=>momentTargetReferences(on,episode?.site,world);
  if (relative.length===2 && relative[0]==='episode' && relative[1]==='anchor')
    return world.places.map(place=>({value:place.id,source:'world.places'}));
  if (relative[0]!=='episode' || relative[1]!=='moments') return [];
  const node = lookup(raw,[...root,...relative.slice(0,3)]);
  if (relative.length===4 && relative[3]==='at' && typeof node?.on==='string') return actors(node.on);
  if (relative.length!==7 || relative[3]!=='choices') return [];
  if (relative[5]==='witness' && relative[6]==='at' || relative[5]==='visitor' && relative[6]==='near') return actors('choice');
  return [];
}

export function draftDiagnostics(shape, raw, world) {
  const links = draftNextDiagnostics(raw);
  const result = shape.safeParse(raw);
  if (result.success) return links.slice(0,30);
  const issues = [];
  function collect(branch, prefix = []) {
    for (const issue of branch) {
      const at = [...prefix,...issue.path];
      if (issue.code === 'invalid_union' && issue.errors.length) {
        // Prefer the branch with the fewest conflicts with values such as `on` or `kind`.
        const score = errors => errors.reduce((sum, error) => sum + (error.code === 'invalid_value' &&
          ['on','kind'].includes(error.path.at(-1)) ? 10 : 1),0);
        const ordered = [...issue.errors].sort((a,b) => score(a)-score(b));
        if (ordered.length === 1 || score(ordered[0]) < score(ordered[1])) {
          collect(ordered[0],at);
          continue;
        }
      }
      const keys = issue.code === 'unrecognized_keys' ? issue.keys.map(key => [...at,key]) : [at];
      for (const key of keys) {
        const oldValue = lookup(raw,key), pointer = jsonPointer(key);
        if(factEntry(key,raw) && issue.code==='invalid_value' && issue.values?.length) {
          issues.push({code:'invalid_fact_reference',pointer,oldValue,received:summarizeValue(oldValue),
            message:'此处只接受当前请求中已发生事件的 ID。',repair:{operations:['replace'],
              candidateReferences:references(issue.values.map(value=>({value,source:'observedEvents'})))}});
          continue;
        }
        const available = declaredReferences(key,raw,world);
        const known = world && (oldValue==='site' && !!lookup(raw,draftRoot(raw))?.episode?.site ||
          [world.places,world.areas,world.work,world.workAfterOpening].some(group=>group?.some(item=>item.id===oldValue)) ||
          available.some(candidate=>candidate.value===oldValue));
        const candidates = known ? [] : references(available);
        const badName = ['name','english'].includes(key.at(-1)) && issue.code==='invalid_type';
        issues.push({code:issue.code,pointer,oldValue,
          expected:issue.expected ?? issue.values?.slice(0,12) ?? (issue.code === 'unrecognized_keys' ? 'absent' : null),
          received:summarizeValue(oldValue), message:issue.message.slice(0,300),
          ...(candidates.length || badName ? {repair:{operations:[oldValue===undefined?'add':'replace'],
            ...(candidates.length && {candidateReferences:candidates})}} : {})});
      }
    }
  }
  collect(result.error.issues);
  const linkPaths = new Set(links.map(issue=>issue.pointer));
  const remaining = issues.filter(issue=>!linkPaths.has(issue.pointer)).sort((a,b) =>
    Number(Boolean(b.pointer))-Number(Boolean(a.pointer)) || b.pointer.split('/').length-a.pointer.split('/').length);
  return [...links,...remaining].slice(0,30);
}

export function episodeDiagnostic(error, raw) {
  if (!(error instanceof EpisodeCheckError || error instanceof PromiseBindingError || error instanceof ChapterEndBindingError) || !raw) return;
  const keys = [...draftRoot(raw),...error.draftPath], oldValue = lookup(raw,keys), pointer = jsonPointer(keys);
  if (keys.at(-1)==='next') return draftNextDiagnostics(raw).find(issue=>issue.pointer===pointer);
  if (error.code==='voluntary_exit_failure_conflict') return voluntaryExitFailureDiagnostic(raw,keys,error.message);
  if (error instanceof ChapterEndBindingError) {
    const candidates=chapterEndScope(raw,keys);
    const message=error.message+(candidates.length?' 只提交结尾定位，保留原结果与下一目标。value 是 [{"nodeId":"节点 ID","choiceIndex":0}] 这样的数组。':
      ' 原稿里没有只能通过这个选项到达的有效结尾。');
    return {code:error.code,pointer,oldValue,received:summarizeValue(oldValue),message,
      ...(candidates.length && {repair:{operations:['replace'],chapterEndTargets:candidates}})};
  }
  if (designReasons.has(error.code)) {
    const node = lookup(raw,[...draftRoot(raw),...error.draftPath.slice(0,3)]);
    return {code:error.code,pointer,message:error.message.slice(0,450),
      designScope:error.designScope ?? {nodeIds:node?.id?[node.id]:[]}};
  }
  const candidates = references(error.candidateReferences ?? []);
  const mayReplace = oldValue!==undefined && (candidates.length || error.code==='unreachable_target');
  return {code:error.code,pointer,oldValue,received:summarizeValue(oldValue),message:error.message.slice(0,450),
    ...(mayReplace && {repair:{operations:['replace'],...(candidates.length && {candidateReferences:candidates})}})};
}

const readEpisode = raw => sceneEpisodeDraft.shape.episode.safeParse(lookup(raw,[...draftRoot(raw),'episode'])).data;

export function episodeDiagnostics(error,raw) {
  if (error instanceof EpisodeCheckError && error.code==='cyclic_next') {
    const pointer=jsonPointer([...draftRoot(raw),...error.draftPath]);
    const cycles=cycleDiagnostics(raw);
    return cycles.sort((a,b)=>Number(b.pointer===pointer)-Number(a.pointer===pointer));
  }
  const issue=episodeDiagnostic(error,raw);
  return issue?[issue]:[];
}

function cycleDiagnostics(raw) {
  const episode=readEpisode(raw);
  if (!episode) return [];
  const nodes=new Map(episode.moments.map(node=>[node.id,node]));
  if (nodes.size!==episode.moments.length) return [];
  const reachable=reachableNodes(nodes,[episode.moments[0].id]);
  const base=[...draftRoot(raw),'episode','moments'];
  function route(from,to) {
    const pending=[[from]], seen=new Set([from]);
    for(const path of pending) {
      const id=path.at(-1);
      if (id===to) return path;
      for(const {next} of nodes.get(id).choices) {
        if (!nodes.has(next) || seen.has(next)) continue;
        seen.add(next);
        pending.push([...path,next]);
      }
    }
  }
  return episode.moments.flatMap((node,index)=>{
    if (!reachable.has(node.id)) return [];
    const routes=new Map([...nodes.keys()].map(id=>[id,route(id,node.id)]));
    const candidateReferences=[{value:null,source:'terminal'},...[...routes]
      .filter(([,path])=>!path).map(([value])=>({value,source:'episode.moments'}))];
    return node.choices.flatMap((choice,choiceIndex)=>{
      const back=routes.get(choice.next);
      if (!back) return [];
      const cycle=[node.id,...back];
      return [{code:'cyclic_next',pointer:jsonPointer([...base,index,'choices',choiceIndex,'next']),
        nodeId:node.id,choiceIndex,oldValue:choice.next,cycle,
        message:'事件的选择不能循环结算。'+cycle.join(' → ')+'。改动造成回跳的连边，保留其他步骤。'+
          '仍需继续时，连到候选中不会回到此节点的后续。分支确实结束时填 null。',
        repair:{operations:['replace'],candidateReferences}}];
    });
  });
}

const linkDiagnostics = (raw,errors) => [...draftNextDiagnostics(raw),
  ...(errors.some(issue=>issue.code==='cyclic_next') ? cycleDiagnostics(raw) : [])];
const sameLocation = (a,b) => a.nodeId===b.nodeId && a.choiceIndex===b.choiceIndex;
const chapterEndsPath = raw => [...draftRoot(raw),'episode','playContract','chapterEnds'];
function chapterEndIndex(raw,keys) {
  const path=chapterEndsPath(raw);
  if (keys.length===path.length+1 && path.every((key,index)=>keys[index]===key) && /^[0-3]$/u.test(keys.at(-1)))
    return Number(keys.at(-1));
}

function chapterEndScope(raw,keys) {
  const index=chapterEndIndex(raw,keys);
  if (index===undefined) return [];
  const episode=readEpisode(raw);
  return episode ? chapterEndTargets(episode,index) : [];
}

function removableVoluntaryFailure(raw,keys) {
  const index=chapterEndIndex(raw,keys);
  if (index===undefined) return false;
  const episode=readEpisode(raw), ends=episode?.playContract?.chapterEnds, end=ends?.[index];
  if (end?.state!=='failed' || end.nextGoals?.length || ends.filter(other=>sameLocation(other,end)).length!==1) return false;
  const node=episode.moments.find(node=>node.id===end.nodeId);
  if (node?.on!=='choice' || node.choices[end.choiceIndex]?.next!==null) return false;
  const plan=completeScenePlan.safeParse(lookup(raw,[...draftRoot(raw),'experiencePlan'])).data;
  const exits=plan?.optionalExits.filter(exit=>sameLocation(exit,end));
  return exits?.length===1 && exits[0].state!=='failed';
}

function voluntaryExitFailureDiagnostic(raw,keys,message='自愿离开同时被登记为章节失败。') {
  const oldValue=lookup(raw,keys), mayRemove=removableVoluntaryFailure(raw,keys);
  return {code:'voluntary_exit_failure_conflict',pointer:jsonPointer(keys),oldValue,received:summarizeValue(oldValue),
    message:message+(mayRemove?' 保留现场的离开选项。用 remove 删除这条失败登记，并把整条登记填入 oldValue。':''),
    ...(mayRemove && {repair:{operations:['remove']}})};
}

export function chapterEndPatchFromRevision(base,raw,revised) {
  const original=readEpisode(raw), replacement=readEpisode(revised);
  if (!original || !replacement) return;
  const ends=original.playContract?.chapterEnds ?? [];
  const revisedEnds=replacement.playContract?.chapterEnds;
  if (revisedEnds?.length===ends.length-1) {
    const removed=ends.findIndex((end,index)=>!revisedEnds[index] || !sameLocation(end,revisedEnds[index]));
    const issue=voluntaryExitFailureDiagnostic(raw,[...chapterEndsPath(raw),removed]);
    if (issue.repair) {
      const patch={baseDraftHash:base.sha256,operations:[{op:'remove',path:issue.pointer,oldValue:issue.oldValue}]};
      const paths=[issue.pointer], errors=[issue];
      if (canonical(applyDraftPatch(base,raw,patch,paths,errors))===canonical(revised)) return {patch,paths,errors};
    }
  }
  const unbound=ends.flatMap((end,index)=>{
    const node=original.moments.find(node=>node.id===end.nodeId), choice=node?.choices[end.choiceIndex];
    return !choice || choice.next || node.on==='enter'?[{end,index,choice}]:[];
  });
  if (unbound.length!==1) return;
  const {end,index,choice}=unbound[0];
  const issue=episodeDiagnostic(new ChapterEndBindingError(index,end,choice?.next),raw);
  const targets=issue.repair?.chapterEndTargets ?? [];
  const value=targets.filter(ref=>(replacement.playContract?.chapterEnds ?? []).some(item=>sameLocation(item,ref) &&
    item.state===end.state && canonical(item.nextGoals ?? [])===canonical(end.nextGoals ?? [])) &&
    canonical(original.moments.find(node=>node.id===ref.nodeId))===canonical(replacement.moments.find(node=>node.id===ref.nodeId) ?? null));
  if (!value.length || !playContract.shape.chapterEnds.safeParse([...ends.slice(0,index),...value.map(ref=>({...end,...ref})),...ends.slice(index+1)]).success) return;
  const patch={baseDraftHash:base.sha256,operations:[{op:'replace',path:issue.pointer,oldValue:issue.oldValue,value}]};
  return {patch,paths:[issue.pointer],errors:[issue]};
}

export function fixtureCopyDiagnostics(raw, reviews) {
  const root = draftRoot(raw);
  const changes = new Map();
  for (const issue of reviews) {
    const match = issue.kind==='fixture_conflict' && /^episode\.site\.people\[(0|[1-9]\d*)\]\.(name|text)$/u.exec(issue.path ?? '');
    if (!match) return [];
    const target = [...root,'episode','site','people',Number(match[1])];
    const fixture = lookup(raw,target);
    if (fixture?.role!=='sign' || !fixture.fixture || typeof fixture.name!=='string' || typeof fixture.text!=='string' ||
        !issue.quote || !fixture[match[2]].includes(issue.quote)) return [];
    for (const key of ['name','text']) {
      const pointer = jsonPointer([...target,key]);
      changes.set(pointer,{code:'fixture_copy_conflict',pointer,oldValue:fixture[key],fixtureId:fixture.id,
        fixtureKind:fixture.fixture.kind,quote:issue.quote,message:issue.fix,repair:{operations:['replace'],valueType:'string'}});
    }
  }
  return [...changes.values()];
}

const hashString = z.string().regex(/^[a-f0-9]{64}$/);
export const draftPatchSchema = z.strictObject({baseDraftHash:hashString,operations:z.array(z.strictObject({
  op:z.enum(['add','remove','replace']),path:z.string().min(2).max(420),
  value:z.json().optional(),oldValue:z.json().optional()
})).min(1).max(24)});

export function repairablePaths(errors, raw) {
  const result = new Set(), invalidLinks = new Set(linkDiagnostics(raw,errors).filter(issue=>issue.repair).map(issue=>issue.pointer));
  for (const {pointer,repair,code} of errors) {
    if (designReasons.has(code)) continue;
    if (!pointer) continue;
    let keys;
    try { keys = pointerKeys(pointer); } catch { continue; }
    const terminal = keys.at(-1);
    const current = lookup(raw,keys);
    if (pointer===basisPath(raw)) {
      if (code==='invalid_basis_index' && repair?.candidateReferences?.length) result.add(pointer);
      continue;
    }
    if (keys.includes('next')) {
      if (repair && invalidLinks.has(pointer)) result.add(pointer);
      continue;
    }
    if (keys.includes('chapterEnds')) {
      if (code==='chapter_end_binding' && repair?.chapterEndTargets?.length && chapterEndScope(raw,keys).length ||
          code==='voluntary_exit_failure_conflict' && repair?.operations?.includes('remove') && removableVoluntaryFailure(raw,keys))
        result.add(pointer);
      continue;
    }
    if (repair) { result.add(pointer); continue; }
    if (keys.some(key => protectedKeys.has(key)) || /^\d+$/u.test(terminal) ||
        ['proposal','content','episode','site','moments','choices','people','name','english','at','on','basisIndex'].includes(terminal) ||
        current !== null && typeof current === 'object') continue;
    result.add(pointer);
  }
  return [...result].slice(0,24);
}

const designReasons = new Set(['equivalent_choices','unbound_promise','missing_choice_action','invalid_choice_action','fixture_conflict']);

function reachableNodes(nodes, start, stop = new Set()) {
  const seen = new Set();
  for (const id of start) {
    if (id === null || !nodes.has(id) || seen.has(id) || stop.has(id)) continue;
    seen.add(id);
    start.push(...nodes.get(id).choices.map(choice=>choice.next));
  }
  return seen;
}

export function designReplanScope(raw, issue) {
  if (!designReasons.has(issue.code) || raw?.proposal && raw.proposal.kind !== 'episode') return;
  const moments = lookup(raw,[...draftRoot(raw),'episode','moments']);
  if (!Array.isArray(moments) || !moments.length) return;
  const nodes = new Map(moments.map(node=>[node.id,node]));
  const roots = [...new Set(issue.designScope?.nodeIds?.filter(id=>nodes.has(id)) ?? [])];
  if (!roots.length) return;
  // Keep any node still reachable through an unaffected branch. Its outcome may
  // already be a dependency of that branch, even though this draft is private.
  const unchanged = reachableNodes(nodes,[moments[0].id],new Set(roots));
  const nodeIds = [...reachableNodes(nodes,[...roots],unchanged)];
  const briefingNodeIds = moments.filter(node=>unchanged.has(node.id) && node.choices.some(choice=>roots.includes(choice.next)))
    .map(node=>node.id);
  return {rootNodeIds:roots,nodeIds,briefingNodeIds,...(issue.designScope?.promiseId && {promiseId:issue.designScope.promiseId})};
}

export function assertDesignReplan(original, revised, {scope,reasonCode}) {
  const root = draftRoot(original);
  const fail = (keys,message) => {throw patchError(jsonPointer(keys),message);};
  const unchanged = (before,after,keys,message) => {
    if (before !== after && (before === undefined || after === undefined || canonical(before) !== canonical(after)))
      fail(keys,message);
  };
  const omit = (value,keys) => Object.fromEntries(Object.entries(value ?? {}).filter(([key])=>!keys.includes(key)));
  if (!cleanKeys(revised)) fail([],'设计重拟包含无效字段。');
  const before = lookup(original,root), after = lookup(revised,root);
  if (root.length) {
    unchanged(omit(original,['proposal']),omit(revised,['proposal']),[],'设计重拟改动了宿主字段。');
    unchanged(omit(original.proposal,['content']),omit(revised?.proposal,['content']),['proposal'],'设计重拟改动了真实事实引用或作者方案类型。');
  }
  unchanged(omit(before,['arrival','possibility','episode','editorial']),omit(after,['arrival','possibility','episode','editorial']),root,
    '设计重拟改动了地点身份、玩家行动依据或宿主字段。');
  unchanged(before?.editorial?.sourceEventIds,after?.editorial?.sourceEventIds,[...root,'editorial','sourceEventIds'],
    '设计重拟改动了事件来源。');

  const episodePath = [...root,'episode'], oldEpisode = before?.episode, newEpisode = after?.episode;
  if (!oldEpisode || !newEpisode) fail(episodePath,'设计重拟缺少待修事件。');
  unchanged(omit(oldEpisode,['moments','site','changes','fixtureActions','playContract']),
    omit(newEpisode,['moments','site','changes','fixtureActions','playContract']),episodePath,'设计重拟改动了既定入口或路线。');
  const oldNodes = new Map(oldEpisode.moments.map(node=>[node.id,node]));
  const newNodes = new Map(newEpisode.moments.map(node=>[node.id,node]));
  const roots = new Set(scope.rootNodeIds), authorized = new Set(scope.nodeIds);
  const outside = new Set([...oldNodes.keys()].filter(id=>!authorized.has(id)));
  const nodesPath = [...episodePath,'moments'];
  unchanged(oldEpisode.moments[0].id,newEpisode.moments[0]?.id,nodesPath,'设计重拟改动了开头的事件入口。');
  for (const id of roots) {
    const oldNode=oldNodes.get(id), newNode=newNodes.get(id);
    if (!newNode) fail(nodesPath,'设计重拟删除了需要修复的事件。');
    if (reasonCode==='equivalent_choices' && (newNode.on!==oldNode.on || newNode.at!==oldNode.at || newNode.choices.length<2))
      fail(nodesPath,'需要把原决定修成至少两种实际选项，并保留它的触发方式和场所。');
  }
  const briefing = node => !scope.briefingNodeIds.includes(node.id) ? node : {
    ...omit(node,['text']), choices:node.choices.map(choice=>roots.has(choice.next)?omit(choice,['outcome']):choice)
  };
  unchanged(oldEpisode.moments.filter(node=>outside.has(node.id)).map(briefing),
    newEpisode.moments.filter(node=>outside.has(node.id)).map(briefing),nodesPath,'设计重拟改动了范围外的事件或连边。');
  const revisedScope = reachableNodes(newNodes,[...roots],outside);
  const exits = new Set(oldEpisode.moments.filter(node=>authorized.has(node.id))
    .flatMap(node=>node.choices.map(choice=>choice.next)).filter(id=>outside.has(id)));
  for (const node of newEpisode.moments) {
    if (outside.has(node.id)) continue;
    if (!revisedScope.has(node.id)) fail(nodesPath,'新增或重拟的事件必须通向获准修复的分支。');
    if (node.choices.some(choice=>outside.has(choice.next) && !exits.has(choice.next)))
      fail(nodesPath,'设计重拟新增了通往范围外的连边。');
  }
  const preserveBindings = (before,after,key,keys) => unchanged((before ?? []).filter(item=>!authorized.has(key(item))),
    (after ?? []).filter(item=>!revisedScope.has(key(item))),keys,'设计重拟改动了范围外的后果、操作或约定。');
  for (const key of ['changes','fixtureActions'])
    preserveBindings(oldEpisode[key],newEpisode[key],item=>item.node,[...episodePath,key]);

  const oldContract = oldEpisode.playContract, newContract = newEpisode.playContract;
  const contractPath = [...episodePath,'playContract'];
  if (Boolean(oldContract) !== Boolean(newContract)) fail(contractPath,'设计重拟增删了本段剧情契约。');
  if (oldContract) {
    unchanged(omit(oldContract,['localGoal','promises','chapterEnds']),omit(newContract,['localGoal','promises','chapterEnds']),
      contractPath,'设计重拟改动了已接受承诺、确认意图或真实事实。');
    preserveBindings(oldContract.chapterEnds,newContract.chapterEnds,item=>item.nodeId,[...contractPath,'chapterEnds']);
    const fixedPromises = (promises,ids) => (promises ?? []).filter(promise=>!ids.has(promise.acceptedBy.nodeId) ||
      [ ...(promise.completionNodeIds ?? []), ...promise.payoffRefs.map(payoff=>payoff.nodeId), promise.defer?.nextStepNodeId ]
        .some(id=>outside.has(id)));
    unchanged(fixedPromises(oldContract.promises,authorized),fixedPromises(newContract.promises,revisedScope),[...contractPath,'promises'],
      '设计重拟改动了范围外绑定的约定。');
  }

  const oldSite = oldEpisode.site, newSite = newEpisode.site, sitePath = [...episodePath,'site'];
  if (Boolean(oldSite) !== Boolean(newSite)) fail(sitePath,'设计重拟增删了已定的场所。');
  if (oldSite) {
    unchanged(omit(oldSite,['people']),omit(newSite,['people']),sitePath,'设计重拟改动了场地、地形或战斗设置。');
    const actorRefs = (nodes, ids) => new Set([...ids].flatMap(id=>{
      const node = nodes.get(id);
      return node ? [node.at,...node.choices.flatMap(choice=>[choice.witness?.at,choice.visitor?.near])] : [];
    }));
    const refs = actorRefs(newNodes,revisedScope), oldRefs = actorRefs(oldNodes,authorized);
    const peoplePath = [...sitePath,'people'], oldPeople = new Set(oldSite.people.map(actor=>actor.id));
    const description = actor => oldRefs.has('local/'+actor.id) ? omit(actor,['text']) : actor;
    unchanged(oldSite.people.map(description),newSite.people.filter(actor=>oldPeople.has(actor.id)).map(description),peoplePath,
      '设计重拟移动、替换或重新定义了原有场景人物。');
    for (const actor of newSite.people) {
      if (!oldPeople.has(actor.id) && (!refs.has('local/'+actor.id) || actor.fixture || ['grain','herb'].includes(actor.role)))
        fail(peoplePath,'新增人物须由获准重拟的事件实际使用，且不能新增共享物件或采集资源。');
    }
  }
}

const patchError = (pointer,message) => Object.assign(Error(message),{pointer});

export function applyDraftPatch(base, raw, patch, allowedPaths, diagnostics = [], factIds = []) {
  const {baseDraftHash,operations} = draftPatchSchema.parse(patch);
  if (base.sha256 !== baseDraftHash) throw patchError(operations[0].path,'修稿对应另一份原稿。');
  const revised = structuredClone(raw), permitted = new Set(allowedPaths), touched = new Set();
  const invalidLinks = new Map(linkDiagnostics(raw,diagnostics).map(issue=>[issue.pointer,issue.repair]));
  for (const {op,path,oldValue,value} of operations) {
    const keys = pointerKeys(path);
    if (!permitted.has(path) || touched.has(path)) throw patchError(path,'修稿修改了允许范围以外的内容。');
    const issue = diagnostics.find(issue=>issue.pointer===path), scope=issue?.repair;
    if (path===basisPath(raw) && (operations.length!==1 || op!=='replace' || issue?.code!=='invalid_basis_index' ||
        !scope?.candidateReferences?.length || oldValue===undefined || canonical(oldValue)!==canonical(issue.oldValue)))
      throw patchError(path,'只能单独替换已核对的无效行动索引。');
    if (keys.includes('chapterEnds')) {
      const index=Number(keys.at(-1)), end=lookup(raw,keys);
      if (issue?.code==='voluntary_exit_failure_conflict') {
        if (operations.length!==1 || op!=='remove' || value!==undefined || !scope?.operations?.includes('remove') ||
            !removableVoluntaryFailure(raw,keys) || oldValue===undefined || canonical(oldValue)!==canonical(end))
          throw patchError(path,'只能删除自愿离开选项上冲突的失败登记。');
        lookup(revised,keys.slice(0,-1)).splice(index,1);
        continue;
      }
      const candidates=chapterEndScope(raw,keys), selected=z.array(chapterEndLocation).min(1).max(4).safeParse(value);
      if (operations.length!==1 || op!=='replace' || issue?.code!=='chapter_end_binding' || !candidates.length ||
          !selected.success || oldValue===undefined || canonical(oldValue)!==canonical(end) ||
          selected.data.some((location,i)=>selected.data.slice(0,i).some(prior=>sameLocation(prior,location)) ||
            !candidates.some(candidate=>sameLocation(candidate,location)) ||
            !scope?.chapterEndTargets?.some(candidate=>sameLocation(candidate,location))))
        throw patchError(path,'只能选这条原有分支上的结尾位置，不得改动章节结果。');
      const chapters=lookup(revised,keys.slice(0,-1));
      chapters.splice(index,1,...selected.data.map(location=>({...end,...location})));
      if (!playContract.shape.chapterEnds.safeParse(chapters).success) throw patchError(path,'章节结尾数超出原合同上限。');
      continue;
    }
    const link = invalidLinks.get(path);
    const lead=path==='/proposal/content/next' && submittedPlaybook(raw) && op==='replace' &&
      scope?.valueType==='string' && issue.quote===oldValue && issue.oldValue===oldValue;
    if (keys.includes('next') && !lead && (!scope || !link)) throw patchError(path,'这个剧情连边没有获得修稿许可。');
    for (const permission of [scope,link]) {
      if (permission && (!permission.operations.includes(op) || permission.valueType && typeof value!==permission.valueType ||
          permission.candidateReferences && !permission.candidateReferences.some(candidate=>candidate.value===value)))
        throw patchError(path,'修稿只能选择检查时已列出的有效目标并使用允许的操作。');
    }
    if (!cleanKeys(value)) throw patchError(path,'修稿数据包含无效字段。');
    touched.add(path);
    const parent = lookup(revised,keys.slice(0,-1)), key = keys.at(-1);
    if(Array.isArray(parent)) {
      if(!factEntry(keys,raw) || !scope?.candidateReferences?.length || op!=='replace' ||
          factIds.includes(parent[key]) || !factIds.includes(value) || !Object.hasOwn(parent,key) || parent[key]!==oldValue)
        throw patchError(path,'只能逐项更正原稿中无效的事实引用。');
      parent[key]=value;
      continue;
    }
    if (!parent || typeof parent !== 'object') throw patchError(path,'修稿目标不是可修改的字段。');
    if (op === 'add') {
      if (Object.hasOwn(parent,key) || value === undefined || oldValue !== undefined)
        throw patchError(path,'修稿新增字段与原稿的缺失状态冲突。');
      parent[key] = value;
      continue;
    }
    if (!Object.hasOwn(parent,key) || oldValue === undefined || canonical(oldValue) !== canonical(parent[key]))
      throw patchError(path,'修稿字段的旧值与原稿不符。');
    if (op === 'remove') delete parent[key];
    else {
      if (value === undefined) throw patchError(path,'修稿缺少字段的新值。');
      parent[key] = value;
    }
  }
  return revised;
}

function localTargetOperations(episode, world, momentsPath) {
  const site = episode.site;
  if (!world || !Array.isArray(site?.people)) return [];
  const targets = new Set(momentTargetReferences('choice',site,{}).map(ref=>ref.value));
  const unavailable = new Set(['site','scene','return',world.region]);
  // A bare ID shared with an existing place or another scene entity is ambiguous.
  for (const place of world.places ?? []) unavailable.add(place.id.split('/').at(-1));
  for (const group of [world.areas,world.work,world.workAfterOpening,site.encounters])
    if (Array.isArray(group)) for (const entry of group) unavailable.add(entry?.id);
  const declared = new Set();
  for (const person of site.people) {
    const id = person?.id;
    if (declared.has(id)) unavailable.add(id);
    declared.add(id);
  }
  for (const moment of episode.moments)
    if (Array.isArray(moment?.choices)) for (const choice of moment.choices) unavailable.add(choice?.visitor?.id);

  const operations = [];
  function add(oldValue, keys) {
    if (typeof oldValue !== 'string' || oldValue.includes('/') || unavailable.has(oldValue)) return;
    const value = 'local/'+oldValue;
    if (targets.has(value)) operations.push({op:'replace',path:jsonPointer(keys),oldValue,value});
  }
  for (const [index,moment] of episode.moments.entries()) {
    const keys = [...momentsPath,index];
    if (moment?.on === 'choice') add(moment.at,[...keys,'at']);
    if (Array.isArray(moment?.choices)) for (const [choiceIndex,choice] of moment.choices.entries())
      add(choice?.witness?.at,[...keys,'choices',choiceIndex,'witness','at']);
  }
  return operations;
}

function misplacedTargetOperations(episode, world, momentsPath) {
  const misplaced = episode.moments.map((moment,index) => ({moment,index})).filter(({moment}) =>
    moment && Object.hasOwn(moment,'site') && !Object.hasOwn(moment,'at'));
  if (misplaced.length !== 1) return;
  const {moment,index} = misplaced[0];
  const value = moment.site;
  if (typeof value !== 'string') return;
  if (value.startsWith('local/') && !episode.site?.people?.some(person => person.id === value.slice(6))) return;
  if (value === 'site' && !episode.site) return;
  if (!value.startsWith('local/') && value !== 'site' && !world?.places?.some(place =>
    place.id === value || place.region === value) && !world?.areas?.some(area => area.id === value) &&
    ![...(world?.work ?? []),...(world?.workAfterOpening ?? [])].some(work => work.id === value)) return;
  const keys = [...momentsPath,index];
  return [{op:'remove',path:jsonPointer([...keys,'site']),oldValue:value},
    {op:'add',path:jsonPointer([...keys,'at']),value}];
}

// Normalize known location syntax through the existing archived draft and patch.
// The merged candidate still goes through the regular episode and story checks.
export function momentTargetPatch(base, raw, shape, world) {
  if (raw?.proposal && raw.proposal.kind !== 'episode') return;
  const root = draftRoot(raw), episode = lookup(raw,[...root,'episode']);
  if (!Array.isArray(episode?.moments) || shape.safeParse(raw).success) return;
  const momentsPath = [...root,'episode','moments'];
  const prefixOps = localTargetOperations(episode,world,momentsPath);
  const operations = prefixOps.length ? prefixOps : misplacedTargetOperations(episode,world,momentsPath);
  if (!operations) return;
  const patch = {baseDraftHash:base.sha256,operations};
  if (!draftPatchSchema.safeParse(patch).success) return;
  const paths = operations.map(op=>op.path);
  const merged = applyDraftPatch(base, raw, patch, paths);
  if (!shape.safeParse(merged).success || prefixOps.length && draftNextDiagnostics(merged).length) return;
  return {patch, merged, paths};
}

// Compare the parts a wider revision cannot rewrite. A missing malformed field
// may be filled, but an existing valid identity or cost may never be replaced.
export function assertBoundedRevision(original, revised) {
  // A playbook's next is prose, not an episode choice edge. Only the five
  // lines of player-facing copy may vary. Protect even the actor and basis.
  if (submittedPlaybook(original)) {
    if (!submittedPlaybook(revised)) throw Error('请按原来简稿的格式修订。');
    const identity=raw=>{
      const result=structuredClone(raw);
      for(const field of playbookText) delete result.proposal.content[field];
      return canonical(result);
    };
    if(identity(original)!==identity(revised)) throw Error('简稿修订改动了玩法、人物、地点或事实依据。');
    return;
  }
  function verify(before, after, keys = []) {
    const key = keys.at(-1), parent = keys.at(-2);
    if (key==='next') {
      if (before !== after && (before === undefined || after === undefined || canonical(before) !== canonical(after)))
        throw patchError(jsonPointer(keys),'完整修订改动了原稿中的剧情连边。');
      return;
    }
    if (before === undefined) {
      if (['pay','gain','land','reward','rewards','witness','visitor','route'].includes(key) && after!=null || key==='open' && after===true ||
          key==='fixtureActions' && after?.length)
        throw Error('修订新增了原稿没有的代价、报酬或现场结果。');
      return;
    }
    if (protectedKeys.has(key) || ['name','english','at','on','basisIndex'].includes(key) || parent==='episode' && key==='site') {
      if (after === undefined || canonical(before) !== canonical(after)) throw Error('修订改动了原稿中的人物、地点、事件或代价。');
    } else if (Array.isArray(before)) {
      if (!Array.isArray(after) || before.length !== after.length) throw Error('修订改动了原稿的事件或选项数量。');
      before.forEach((item,index) => verify(item,after[index],[...keys,index]));
    } else if (before && typeof before === 'object') {
      for (const name of new Set([...Object.keys(before),...Object.keys(after ?? {})]))
        verify(before[name],after?.[name],[...keys,name]);
    }
  }
  verify(original,revised);
}
