import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { targetSchema } from '../contracts/content.ts';
import { storyLeadSchema, storyOrigin, supplyStatus } from '../contracts/story.ts';
import { FERRY_DOCK } from '../../content/seed/regions.ts';
import { packCandidate, publishBuilt, requestWithdrawal, offerResolution, saveOfferDecision } from './packages.mjs';
import { instanceId, replaceSnapshot, runtimeDir } from './local.mjs';
import { writeDestination } from './destination.mjs';
import { writeEpisode,knownEpisodeFacts,legacyOpeningPassageFailure,normalizeOpeningKitPassage,openingKitPassage } from './episode-author.mjs';
import {assertPlayerText,collectPlayerText,playerTextIssues} from './player-text.mjs';
import {generationFailure} from '../contracts/generation-feedback.ts';
import {repriseDevice} from './playbooks.mjs';
import {changedPremise} from '../contracts/candidate.ts';
import {reviewedCoastCopyPatch,languageRepairPaths,assertTextRevision,assertReviewedStoryRevision,reviewedStoryCopyPaths,reviewedStoryCopyPatch,
  openingGateReviewConflict,openingGateReviewVersion,readStoryCandidate,storyReviewInput,reviewedPlaybookCopyPatch} from './story-review.mjs';
import { requestsSluice, writeMechanic } from './mechanic-author.mjs';
import { worldContext } from '../contracts/episode.ts';
import {sceneAuthoringContract} from '../contracts/scene-authoring.ts';
import {isNewsInquiry,playReading} from '../contracts/observation.ts';
import { agentKind, authors } from './journey-agent.mjs';
import { branchKey, observedBranches, observationsFor, receiveCheckpointEvents, receiveObservations, receivePlayReadings } from './observations.mjs';
import { bindCandidate, eventFor, intentSpeaker, latestProblem, observedCauses, observedFacts, planPredicates, relevantExperience } from './candidates.mjs';
import {white} from '../contracts/whitebriar.ts';
import {adoptedComponent,applyBlueprint,reconcileBlueprint} from './blueprints.mjs';
import {addFieldFacts,bindField,fieldRequest,verifyFieldOptions} from './field-author.mjs';
import {registeredCoast} from './coast.mjs';
import {addCoastFacts,bindCoast,verifyAlternates} from './coast-continuity.mjs';
import {chapterIntentActor,upcomingIdentity,upcomingIntentActor} from '../contracts/chapter.ts';
import {readsUpcomingSelection,rebindUpcomingIntentRead,sameUpcoming,selectedUpcoming,upcomingChapterIntent} from './upcoming-plans.mjs';
import { authorUsage,knownAuthorUsage } from './author-usage.mjs';
import {authorLifecycle,reconcileAuthorRun} from './author-adapters.mjs';
import {localHostStop} from './host-author.mjs';
import {timingIdentityFor} from './generation-timing.mjs';
import {beginStageTiming,generationTiming,recordTimingRestart,writingScope} from './generation-timing.mjs';
import * as author from './journey-agent.mjs';
import {branchAction,stitchBranch} from './branch-action.mjs';
import {budgetSnapshot,budgetView,extendProduction,generationClock as clock,newProductionBudget,nextUnitBudget,
  productionLeft,productionUsed,recoverProduction,stageUnit,startProduction,stopProduction,useProductionKind} from './generation-budget.mjs';
import {activityBasisIssue,applyDraftPatch,assertBoundedRevision,assertDesignReplan,atomicGenerationJSON,basisRepairIdentity,chapterEndPatchFromRevision,designReplanScope,draftDiagnostics,draftNextDiagnostics,draftSchemaVersion,duplicateDestinationIssue,episodeDiagnostics,fixtureCopyDiagnostics,hashJSON,legacyUpcomingIntentReason,legacyUpcomingPreparedReceipt,momentTargetPatch,
  oversizeSubmission,canRecheckGameplay,checkPlaybookRetry,playbookRetryCandidate,consumesAuthorAttempt,preflightFailure,authorTransportIssue,readArtifact,recoverGenerationEvents,repairablePaths,saveArtifact,validationDependencies,writeGenerationEvent} from './generation-recovery.mjs';

const productionProfile = z.enum(['standard','large']);
const requestSchema = z.strictObject({
  target: targetSchema,
  intent: z.string().trim().min(2).max(140),
  donated: z.number().int().nonnegative(),
  quest: supplyStatus,
  retry: z.boolean().optional(),
  profile: productionProfile.optional()
});
const activitySchema = z.strictObject({
  target: targetSchema,
  donated: requestSchema.shape.donated,
  quest: requestSchema.shape.quest,
  observedAt: z.number().int().positive(),
  region: z.string().min(1).max(48),
  world: worldContext.optional(),
  evidence: z
    .array(
      z.strictObject({
        kind: z.enum(['travel', 'quest', 'gather', 'trade', 'battle', 'rest', 'find', 'walk', 'talk', 'change']),
        text: z.string().min(1).max(140)
      })
    )
    .min(1)
    .max(12),
  known: z.array(z.string().min(1).max(48)).max(8),
  story: storyLeadSchema.optional(),
  profile: productionProfile.optional(),
  anticipating: z.literal(true).optional(),
  retryId: z.uuid().optional()
});
const eventSchema = z.strictObject({
  target: targetSchema,
  origin: storyOrigin.optional(),
  kind: z.enum(['demand', 'received', 'ready', 'safeToActivate', 'entered', 'met', 'wait', 'played']),
  at: z.number().int().positive(),
  detail: z.string().max(160).optional(),
  duration: z.number().int().nonnegative().optional(),
  clientTimingId:z.uuid().optional(),
  eventId: z.uuid()
});
const key = (t) => t.worldId + '/' + t.branchId;
const selectedAuthor = () => author.authorRoute?.().id ?? agentKind;
const authorPage = z.strictObject({ target: targetSchema, clientId: z.uuid(), playReadings:z.array(playReading).max(8).optional() });
const generationControlSchema=z.strictObject({target:targetSchema,revision:z.number().int().positive(),
  eventSeq:z.number().int().nonnegative(),jobId:z.uuid().optional()});
const draftControlSchema=targetSchema.extend({jobId:z.uuid()});
const reconcileDraftSchema=draftControlSchema.extend({stop:z.boolean().optional()});
const resumeDraftSchema=draftControlSchema.extend({extensionMs:z.number().int().positive().max(2_147_483_647).optional(),
  useCurrentAuthor:z.boolean().optional(),authorPreference:z.enum(['fast','balanced','careful']).optional()});
export function authorPageEvent(raw, leaving = false) {
  const { target, clientId,playReadings } = authorPage.parse(raw);
  const k = key(target), pages = present.get(k) ?? new Set();
  if (leaving) {
    pages.delete(clientId);
    observationsFor(target)?.leave(clientId);
  } else pages.add(clientId);
  present.set(k, pages);
  if (!leaving) schedulePlans();
  if (selectedAuthor() !== 'mock' && process.env.RIVERSIDE_AUTONOMY !== 'off') {
    if (leaving) authors.release(target, clientId);
    // Keep the connection on a reload, but don't spend a returning player's
    // last reading on another "ready" response before they resume the draft.
    else authors.prepare(target, clientId,{defer:automatic.has(k) || byTarget.has(k)});
  }
  if (leaving && playReadings?.length) return receivePlayReadings(target,playReadings);
}
const base = path.join(runtimeDir, 'journeys');
const controlBase = path.join(runtimeDir,'generation-controls');
const byTarget = new Map(),
  jobsById = new Map(),
  present = new Map(),
  generationControls = new Map(),
  automatic = new Map(),
  waiting = [],
  writes = new Map();
let working = false;
let idleSince = 0;
const running = new Set(['queued', 'running', 'validating', 'publishing']);
const resumable = new Set(['suspended','interrupted','timed_out','failed']);
const generationDirectory = j => path.join(base,j.id);
const checkStop = new WeakMap();
const pendingCancellations = new WeakMap();
const stopTimers = new WeakMap();
const remoteQueries = new WeakMap();
const remoteWatchers = new WeakMap();

function persist(j, event) {
  const serializationStarted = clock.monotonic();
  const production = j.production && {...j.production,budget:budgetSnapshot(j.production.budget)};
  const snapshot = JSON.stringify({...j,production}, null, 2), dir = generationDirectory(j);
  const request = production && JSON.stringify({requestId:production.requestId,unitId:production.unitId,
    intentRevision:production.intentRevision,scope:production.scope,request:j.request,budget:production.budget});
  const checkpoint = production && JSON.stringify({...production.checkpoint,requestId:production.requestId,
    unitId:production.unitId,jobId:j.id,intentRevision:production.intentRevision,generationSeq:production.sequence,
    validChecks:production.checks,budget:production.budget,stopReceipt:production.stop ?? null});
  const queue = writes.get(j.id) ?? {tail:Promise.resolve(),depth:0};
  const timing = event && beginStageTiming(j,dir,'production_event_persist',{eventKind:event.event.kind,
    generationSeq:event.generationSeq,queueDepth:queue.depth,serializationMs:clock.monotonic()-serializationStarted});
  queue.depth++;
  const next = queue.tail
    .catch(() => {})
    .then(async () => {
      timing?.point('write_started');
      await mkdir(dir, { recursive: true });
      const tmp = path.join(dir, 'state.'+randomUUID()+'.tmp');
      try {
        await writeFile(tmp, snapshot, {flush:true});
        await replaceSnapshot(tmp, path.join(dir, 'state.json'));
      } catch(error) {
        await unlink(tmp).catch(()=>{});
        throw error;
      }
      if (event) {
        await writeGenerationEvent(dir,event);
        if (['accepted','preparing','resumed','soft_limit','staged','stopped'].includes(event.event.kind))
          await atomicGenerationJSON(path.join(dir,'request.json'),JSON.parse(request));
        await atomicGenerationJSON(path.join(dir,'checkpoint.json'),JSON.parse(checkpoint));
        const saved = JSON.parse(snapshot);
        if (saved.stage==='published' && saved.hash) await atomicGenerationJSON(path.join(dir,'package-receipt.json'),{
          requestId:production.requestId,unitId:production.unitId,jobId:saved.id,contentHash:saved.hash,
          stagedAt:saved.times.published,receivedAt:saved.times.received ?? null,resourcesReadyAt:saved.times.ready ?? null,
          safeToActivateAt:saved.times.safeToActivate ?? null,worldActivationAt:saved.times.worldActivation ?? null,
          activationAcknowledgedAt:saved.times.activationAcknowledged ?? null,actuallyPlayableAt:saved.times.actuallyPlayable ?? null,
          enteredAt:saved.times.entered ?? null,deliveryState:saved.deliveryState ?? null});
      }
    }).then(()=>timing?.finish('complete'),error=>{timing?.finish('failed',{errorCode:error.code ?? null});throw error;})
    .finally(()=>{if (--queue.depth===0) writes.delete(j.id);});
  queue.tail = next;
  writes.set(j.id, queue);
  return next;
}

function beginJourneyTiming(job,stage,details) {
  return beginStageTiming(job,generationDirectory(job),stage,details);
}

async function timedJourneyStage(job,stage,details,signal,work,resultDetails=()=>({})) {
  const timing = beginJourneyTiming(job,stage,details);
  try {
    const result = await work(timing);
    timing.finish('complete',resultDetails(result));
    return result;
  } catch (error) {
    timing.finish(signal.aborted?'aborted':'failed',{errorCode:error.code ?? null});
    throw error;
  }
}

function productionEvent(j, kind, details = {}) {
  if (!j.production) return persist(j);
  const p = j.production, used = productionUsed(p.budget);
  if (p.measuredPhase !== p.status) {
    p.phaseUsedMs ??= {};
    if (p.measuredPhase) p.phaseUsedMs[p.measuredPhase] = (p.phaseUsedMs[p.measuredPhase] ?? 0) + used-(p.phaseBeganAtMs ?? 0);
    p.measuredPhase = p.status;
    p.phaseBeganAtMs = used;
  }
  const event = {kind,at:clock.now(),tick:clock.monotonic(),origin:performance.timeOrigin,
    ...timingIdentityFor(j),activeMs:used,hash:j.hash??j.binding?.hash,phase:p.status,...details};
  return persist(j,{generationSeq:++j.production.sequence,event});
}

const milestones = {
  scope:[10,'已核对出发地点和这次要做的事。'],
  structure:[80,'已检查地图、入口和可执行的事件。'],
  review:[90,'已检查玩法结果和玩家看到的说明。'],
  staged:[100,'地图已检查并备好。']
};
function markMilestone(j, id, evidenceHash) {
  const production = j.production, at = clock.now();
  const dependencyHash = hashJSON(production.checkpoint.dependencies ?? {});
  const check = {id,at,dependencyHash,evidenceHash};
  production.checks = production.checks.filter(previous => previous.id !== id).concat(check);
  production.lastVerifiedArtifactAt = at;
  production.lastMilestone = {id,at,label:milestones[id][1]};
  return check;
}

function savedDraft(checkpoint) {
  const pending = checkpoint.pendingRepair;
  if (pending?.kind==='design_replan') return pending.rejected ? undefined : pending.revisedArtifact ?? pending.branchPatch;
  return pending?.mergedArtifact ?? (!pending ? checkpoint.artifact : undefined);
}

function recheckableDraft(j) {
  if(j.stage!=='failed' || !j.production) return false;
  const checkpoint=j.production.checkpoint,{pendingRepair,artifact}=checkpoint;
  if(!pendingRepair || !artifact?.complete || issuedProviderCalls(j)>=providerCallLimit(j)) return false;
  const reviewed=pendingRepair.kind==='full'?storedReviewAttempt(j,pendingRepair,artifact)?.storyReview.issues:undefined;
  return canRecheckGameplay(checkpoint,reviewed) ||
    !!(reviewed?.length && playbookRetryCandidate(checkpoint,j.attempts.at(-1)));
}

// A player can ask for one final verification of an exact sentence supplied by
// the last review. Never grant a writing turn, change the world or extend the
// global cost/time caps. The patch and hashes are checked again in acquireDraft.
function finalCopyReview(j) {
  if(j.stage!=='failed' || !j.production || knownAuthorUsage(j.request.target)?.exhausted) return false;
  const {pendingRepair:pending,artifact,recoveredOutput}=j.production.checkpoint;
  if(!pending?.inline || pending.kind!=='patch' || pending.mergedArtifact || recoveredOutput ||
      !artifact?.complete || artifact.internal || pending.baseDraftHash!==artifact.sha256 ||
      issuedProviderCalls(j)!==providerCallLimit(j)) return false;
  const lineage=productionLineage(j).flatMap(job=>job.attempts);
  const last=j.attempts.at(-1),review=last?.storyReview;
  const merged=last?.kind==='local_copy' && artifact.kind==='merged';
  const shared=pending.sharedLine && artifact.kind==='draft' && artifact.parentArtifactHash &&
    ['revalidate','repair'].includes(last?.kind) && review?.draftHash===artifact.sha256;
  return !!(merged||shared) && pending.reviewAttemptId===last.token &&
    !!review?.ended && review.draftHash===artifact.sha256 && !!review.issues?.length &&
    review.issues.every(issue=>issue.path && issue.quote && issue.replacement) &&
    !lineage.some(attempt=>attempt.repairAllowance==='review_copy_retry');
}

// A submitted review counts even when its reply never reaches the player.
// At the per-request limit the only extra operation is a player-approved
// reading of the same draft, within the remaining global and time budgets.
function unfinishedReading(j) {
  const checkpoint=j.production.checkpoint, saved=savedDraft(checkpoint);
  if(!saved?.complete || saved.internal || checkpoint.recoveredOutput || j.source==='mock') return;
  const last=j.attempts.at(-1), read=last?.storyReview;
  if(!read?.started || read.ended || read.draftHash!==saved.sha256 ||
      last.providerCalls?.at(-1)?.phase!=='reviewing' || issuedProviderCalls(j)<providerCallLimit(j)) return;
  return {hash:saved.sha256,token:last.token};
}

function canRetryReading(j) {
  return ['suspended','interrupted','timed_out'].includes(j.stage) && !!unfinishedReading(j) &&
    !knownAuthorUsage(j.request.target)?.exhausted && issuedProviderCalls(j)===providerCallLimit(j) &&
    !productionLineage(j).some(job=>job.attempts.some(attempt=>
      ['review_copy_retry','interrupted_review'].includes(attempt.repairAllowance)));
}

function canResume(j) {
  const p=j.production;
  if(!p || controlInvalidates(j) || !resumable.has(j.stage) || ['requested','unknown'].includes(p.stop?.state) ||
    (productionLeft(p.budget)<=0 && p.budget.extensions.length)) return false;
  if(j.prepared && j.request.upcoming)return true;
  if(unfinishedReading(j)) return canRetryReading(j);
  return !!(p.checkpoint.recoveredOutput || savedDraft(p.checkpoint) || savedExitRevision(j) || reviewerCorrection(j) ||
    canAuthor(j) || spareRepairAllowance(j) || recheckableDraft(j) || finalCopyReview(j));
}

// A retry inherits the original per-request budget. A fresh instruction must
// be a deliberate new intent, never an automatic reset of that budget.
function draftExhausted(j,resumable=canResume(j)) {
  return !!j.production && !resumable && (j.stage==='failed' ||
    ['suspended','interrupted','timed_out'].includes(j.stage) && !['requested','unknown'].includes(j.production.stop?.state) && !!unfinishedReading(j)) &&
    (issuedProviderCalls(j)>=providerCallLimit(j) ||
      j.stage==='failed' && !j.production.checkpoint.artifact && !canAuthor(j));
}

function entryProgress(j) {
  if (j.stage !== 'published' || j.deliveryState === 'declined' || j.deliveryState === 'cancel_pending_client_ack')
    return {entryState:'not_ready',entryReason:null};
  if (j.times.entered || j.entryEventId) return {entryState:'active',entryReason:null};
  if (!j.times.ready && !j.times.activationAcknowledged)
    return {entryState:'resources_loading',entryReason:'等待地图资源载入。'};
  const frontier = observationsFor(j.request.target)?.latest?.worldSummary.world?.frontier;
  if (j.request.journey?.kind === 'opening' && frontier && !frontier.victory&&!frontier.caravan)
    return {entryState:'blocked_by_gameplay',entryReason:'可从伊芙处随商队走，或先打开断旗关。'};
  if (!j.times.activationAcknowledged)
    return {entryState:'blocked_by_gameplay',entryReason:'地图已备好，等待接入当前世界。'};
  return {entryState:'ready',entryReason:null};
}

function productionSummary(j) {
  const p = j.production;
  if (!p) return {};
  const {artifact,partialArtifact,errors,updatedAt,lastOutputKind} = p.checkpoint;
  const config = j.request.authorConfig;
  const entry = entryProgress(j);
  let productionStatus = j.stage === 'published' ? entry.entryState === 'active' ? 'active' : 'staged' : p.status;
  if (p.stop?.state === 'unknown') productionStatus = 'stop_unknown';
  const remoteRun = p.checkpoint.remoteRun;
  const host = config?.route==='host';
  const launch = host && authorSettings(j.request);
  // Earlier Host receipts only established that this server rejected further drafts.
  const cancelState=host && p.stop?.state==='confirmed_stopped' ? 'local_delivery_revoked' : p.stop?.state ?? null;
  const resumable=!!canResume(j);
  const replacement=resumable && changedConnection(j);
  return {requestId:p.requestId,unitId:p.unitId,intentRevision:p.intentRevision,generationSeq:p.sequence,
    productionStatus,stopReason:p.stop?.reason,verifiedCompletionPercent:Math.max(0,...p.checks.map(check=>milestones[check.id]?.[0] ?? 0)),
    ...entry,budget:budgetView(p.budget),lastTransportEventAt:p.lastTransportEventAt ?? null,
    lastAuthorActivityAt:p.lastAuthorActivityAt ?? null,lastVerifiedArtifactAt:p.lastVerifiedArtifactAt ?? null,
    lastMilestone:p.lastMilestone ?? null,runIdentity:p.runIdentity ?? null,scope:p.scope,
    ...(config && {authorConfig:{route:config.route,providerId:config.providerId,endpointIdentity:config.endpointIdentity,
      model:config.model,explicitEffort:config.explicitEffort,preference:config.preference,fingerprint:config.fingerprint}}),
    canPause:running.has(j.stage) && !p.stop,canResume:resumable,cancelState,
    ...(replacement && {authorChanged:true,nextAuthor:[replacement.route==='host'?replacement.providerId:replacement.route,
      replacement.model,replacement.explicitEffort].filter(Boolean).join(' · ')}),
    ...(j.stage==='failed' && {canRecheck:resumable && recheckableDraft(j)}),
    ...(draftExhausted(j,resumable) && {draftExhausted:true}),
    ...(finalCopyReview(j) && {finalReview:true}),
    ...(resumable && canRetryReading(j) && {retryReading:true}),
    ...(host && {hostActivity:p.hostActivity ?? (running.has(j.stage) ? 'configured' : 'unknown'),
      hostLastReportAt:p.hostLastReportAt ?? null,hostHandedOff:!!launch && launch.hostWorker!==config.hostWorker,
      ...(p.stop && {providerStopped:p.stop.providerStopped ?? null})}),
    ...(remoteRun && {remoteRun:{state:remoteRun.status,submissionState:remoteRun.submissionState,
      providerSessionId:remoteRun.providerSessionId,providerTurnId:remoteRun.providerTurnId,
      checkedAt:remoteRun.checkedAt ?? null,providerUsage:remoteRun.providerUsage ?? null},
      canReconcile:p.stop?.state==='unknown',canRetryStop:p.stop?.state==='unknown' && !!remoteRun.providerTurnId &&
        authorLifecycle(remoteRun.route,remoteRun.adapterId)?.canRequestStop()===true}),
    ...(updatedAt && {checkpoint:{updatedAt,draftRevision:artifact?.draftRevision ?? null,draftHash:artifact?.sha256 ?? null,
      partial:lastOutputKind==='partial' || !!partialArtifact && !artifact,errors:errors ?? []}})};
}
export function summary(j) {
  if (!j) return null;
  if (j.request.upcoming && j.stage!=='published') return upcomingGeneration(j);
  const t = j.times;
  const production=productionSummary(j);
  return {
    id: j.id,
    target: j.request.target,
    intent: j.request.intent,
    source: j.source,
    model: j.model,
    number: j.request.number,
    story: j.request.story,
    anticipating: j.request.anticipating,
    observedAt: j.request.activity?.observedAt,
    evidence: j.request.activity?.evidence,
    trigger: j.request.activity?.trigger ?? j.request.activity?.evidence.at(-1),
    basis: j.basis,
    possibility: j.possibility,
    stage: j.stage,
    deliveryState: j.deliveryState,
    name: j.name,
    arrival: j.arrival,
    // The private hash is saved before committing the offer for crash recovery.
    // Only a committed offer has a public, downloadable package.
    hash: j.stage==='published' ? j.hash : undefined,
    error: j.production?.stop?.state === 'unknown' ? remoteMessage(j) : generationFailure(j.stage,j.production?.checkpoint?.errors,production) ?? j.error,
    attempt: j.attempt,
    attempts: j.attempts,
    budgetKind: j.budgetKind,
    budgetMs: j.budgetMs,
    deadlineAt: j.deadlineAt,
    causeEventIds: j.request.causeEventIds,
    triggerEventId: j.request.triggerEventId,
    topicEventIds: j.request.topicEventIds,
    responseEventIds: j.request.responseEventIds,
    mergedEventIds: j.request.mergedEventIds,
    skippedEventIds: j.request.skippedEventIds,
    deliveredCauseIds: j.candidate?.causeEventIds,
    provenance:j.candidate?.provenance.mode,
    snapshotStateRevision: j.request.snapshotStateRevision,
    chapterId: j.request.journey?.rootEventId,
    journeyKind: j.request.journey?.kind,
    ...(j.request.upcoming && {upcoming:j.request.upcoming,upcomingTiming:upcomingTiming(j)}),
    times: t,
    events: j.events,
    readyMs: t.ready ? t.ready - t.submitted : null,
    bufferMs: t.demand ? t.demand - t.submitted : null,
    gapMs: t.ready && t.demand ? Math.max(0, t.ready - t.demand) : null,
    waitMs: j.events.filter((e) => e.kind === 'wait').reduce((a, e) => a + (e.duration || 0), 0),
    ...production
  };
}
function upcomingTiming(j) {
  const p=j.production, timing=p.upcomingTiming ?? {};
  const used=j.bindingStartedWithMs ?? productionUsed(p.budget);
  return {...timing,activeProductionMs:Math.max(0,used-(timing.bindingBudgetMs ?? 0))};
}
function upcomingGeneration(j) {
  const p=j.production, detail=productionSummary(j);
  return {id:j.id,target:j.request.target,number:j.request.number,stage:j.stage,source:j.source,model:j.model,
    intent:j.request.story?.detail,journeyKind:'chapter',requestId:p.requestId,unitId:p.unitId,
    triggerEventId:j.request.upcoming.selectedAtEventId,
    productionStatus:detail.productionStatus,stopReason:detail.stopReason,verifiedCompletionPercent:detail.verifiedCompletionPercent,
    ...(j.stage==='failed' && {canRecheck:detail.canRecheck}),
    ...(detail.finalReview && {finalReview:true}),
    ...(detail.retryReading && {retryReading:true}),
    ...(detail.authorChanged && {authorChanged:true,nextAuthor:detail.nextAuthor}),
    ...(detail.draftExhausted && {draftExhausted:true}),
    canPause:detail.canPause,canResume:detail.canResume,canRetryStop:detail.canRetryStop,canReconcile:detail.canReconcile,
    cancelState:detail.cancelState,providerStopped:detail.providerStopped,budget:detail.budget,
    lastMilestone:detail.lastMilestone && {id:detail.lastMilestone.id,label:detail.lastMilestone.label,at:detail.lastMilestone.at},
    times:j.times,upcoming:j.request.upcoming,upcomingTiming:upcomingTiming(j)};
}
const blockedByStop=branch=>(automatic.get(key(branch.target))??[]).some(job=>job.production?.stop?.state==='unknown');
function upcomingStatus(branch) {
  const plan=branch?.latest?.worldSummary.upcomingPlan;
  if(!plan) return;
  const j=upcomingJob(branch,plan);
  let status=plan.status;
  if(!j && ['queued','binding'].includes(status) && knownAuthorUsage(branch.target)?.exhausted) status='budget_exhausted';
  if(j && !['cancelled','promoted'].includes(status)) {
    if(['declined','cancel_pending_client_ack'].includes(j.deliveryState) || ['superseded','stale'].includes(j.stage)) status='stale';
    else if(['prepared','queued','budget_exhausted'].includes(j.stage)) status=j.stage;
    else if(j.stage==='binding' || j.stage==='published') status='binding';
    else status=running.has(j.stage)?'preparing':'failed';
  }
  if(!['cancelled','promoted'].includes(plan.status) && (j?.production?.stop?.state==='unknown' || !j && blockedByStop(branch)))status='stop_unknown';
  return {planId:plan.planId,revision:plan.revision,status,...(j && {jobId:j.id,generation:summary(j)})};
}
function remember(j) {
  jobsById.set(j.id, j);
  const k = key(j.request.target);
  if (j.request.activity) {
    const list = automatic.get(k) ?? [];
    if (!list.some((known) => known.id === j.id)) list.push(j);
    automatic.set(
      k,
      list.sort((a, b) => a.request.number - b.request.number)
    );
  } else {
    const old = byTarget.get(k);
    if (!old || old.times.submitted <= j.times.submitted) byTarget.set(k, j);
  }
}
function delivery(j, next) {
  if (!['already_activated','declined'].includes(j.deliveryState)) j.deliveryState=next;
}
function tooEarly(branch) {
  return branch.latest?.snapshotStateRevision < (generationControls.get(key(branch.target))?.revision ?? 0);
}
let activeRuntimeRevision=null;
function controlInvalidates(j) {
  const control = generationControls.get(key(j.request.target));
  return j.controlled || j.withdrawOnPublication || j.times.cancelled ||
    control && (j.request.upcoming ? control.jobId===j.id : (j.request.snapshotStateRevision ?? -1)<control.revision);
}

function remoteMessage(j) {
  const run = j.production?.checkpoint.remoteRun;
  if (run?.status==='running') return '作者仍在处理这次制作，游戏正在查看原来的任务。';
  if (run?.status==='waiting_approval') return '作者仍在等候授权。请打开作者工具处理。';
  if (run?.status==='output_unavailable') return '作者已完成这轮，游戏还没取到稿件。可以重新查询。';
  if (!run) return '已发出停止请求，作者尚未确认。';
  if (!run.providerTurnId) return '游戏还没有收到这轮制作的编号，暂时无法确认作者是否停工。';
  return '暂时查不到这轮制作的状态。可以重新查询。';
}

const worldQuotaMessage='本次旅程的创作额度已用完。';
// Older local-only attempts recorded "reading_story" before checking the
// world quota. Only the sealed local quota diagnostic proves no turn left.
// A missing receipt or an interrupted review alone is not that evidence.
async function recoverReviewReservation(j) {
  const last=j.attempts.at(-1),checkpoint=j.production.checkpoint;
  const read=last?.storyReview,proof=last?.validation;
  if(!read || last.providerCalls!==undefined || !['local_copy','local_basis','revalidate'].includes(last.kind) ||
      !read.started || Object.keys(read).some(k=>!['started','draftHash','openingGate','reviewFingerprint','promptBytes'].includes(k)) ||
      !read.draftHash || read.draftHash!==checkpoint.artifact?.sha256 ||
      !proof?.complete || proof.kind!=='validation' || proof.jobId!==j.id || proof.sha256!==checkpoint.validation?.sha256 ||
      last.error!==worldQuotaMessage) return;
  try {
    const result=JSON.parse(await loadArtifact(j,proof));
    if(result.baseArtifactHash===read.draftHash && result.errors?.length===1 &&
        result.errors[0].code==='budget_exhausted' && result.errors[0].message===worldQuotaMessage)
      last.providerCalls=[];
  } catch { /* Leave the historical count unchanged if the proof is unavailable. */ }
}

export async function restoreJobs(revision=null) {
  const restoredRemote = [];
  activeRuntimeRevision=revision;
  await Promise.all([mkdir(base,{recursive:true}),mkdir(controlBase,{recursive:true})]);
  for(const file of await readdir(controlBase)) {
    if(!file.endsWith('.json')) continue;
    try {
      const control=generationControlSchema.parse(JSON.parse(await readFile(path.join(controlBase,file),'utf8')));
      const k=key(control.target);
      if((generationControls.get(k)?.revision ?? 0)<control.revision)
        generationControls.set(k,{...control,done:Promise.resolve({revision:control.revision})});
    } catch (error) {
      console.error('无法读取生成控制记录。',error.message);
    }
  }
  for (const n of await readdir(base)) {
    if (jobsById.has(n) || !z.uuid().safeParse(n).success) continue;
    let j;
    try {
      j = JSON.parse(await readFile(path.join(base, n, 'state.json'), 'utf8'));
      targetSchema.parse(j.request.target);
      if (j.id !== n) continue;
    } catch {
      continue;
    }
    if (j.production) {
      const journal = await recoverGenerationEvents(generationDirectory(j));
      j.production.sequence = Math.max(j.production.sequence,journal.sequence);
      if (journal.damaged) await productionEvent(j,'journal_tail_recovered');
    }
    if(j.request.upcoming && j.stage==='binding') {
      const p=j.production;
      const {offersFor}=await import('./packages.mjs');
      const committed=j.binding?.hash && (await offersFor(j.request.target)).some(offer=>offer.contentHash===j.binding.hash);
      recoverProduction(p.budget,p.budget.savedAt);
      const timing=p.upcomingTiming ??= {};
      if(j.bindingStartedWithMs!==undefined)
        timing.bindingBudgetMs=(timing.bindingBudgetMs ?? 0)+Math.max(0,productionUsed(p.budget)-j.bindingStartedWithMs);
      delete j.bindingStartedWithMs;
      timing.activeProductionMs=upcomingTiming(j).activeProductionMs;
      if(committed) completeUpcomingPublication(j);
      else {
        j.stage=p.status='prepared';
        j.prepared.waitingSince=clock.now();
        delete j.binding;
      }
      await productionEvent(j,committed?'staged':'upcoming_binding_recovered',{reason:'host_restart'});
    }
    if (running.has(j.stage)) {
      if (j.production) recordTimingRestart(j,generationDirectory(j),j.stage);
      const { offersFor } = await import('./packages.mjs');
      const committed = j.hash && (await offersFor(j.request.target)).some((o) => o.contentHash === j.hash);
      j.stage = committed ? 'published' : 'interrupted';
      if(!committed && j.request.upcoming) j.restartUpcoming=true;
      if (committed) j.times.published ??= j.production?.budget.savedAt ?? clock.now();
      else j.error = '本地服务重启，原旅程可继续。';
      if (j.production) {
        const p = j.production;
        restoreRemoteCheckpoint(j);
        recoverProduction(p.budget,committed ? j.times.published : undefined);
        p.status = j.stage;
        if (committed) {
          stageUnit(p.budget,p.unitId,j.hash);
          markMilestone(j,'staged',j.hash);
        } else if (j.request.authorConfig?.route==='host' && (p.stop || p.activeTurn)) {
          p.stop = {...p.stop,state:'requested',reason:p.stop?.reason ?? 'restart'};
          await finishStop(j,localHostStop());
        } else if (p.stop?.state === 'requested' && p.checkpoint.remoteRun?.submissionState!=='not_submitted' || pendingRemote(j)) {
          p.stop = {...p.stop,state:'unknown',reason:p.stop?.reason ?? 'restart'};
          trackUnconfirmedStop(j);
        } else if (p.stop?.state === 'requested') {
          await finishStop(j,{state:'confirmed_stopped',providerSessionResumable:false});
        }
        delete j.attemptToken;
        await productionEvent(j,committed?'staged':'interrupted',{reason:'host_restart'});
      } else await persist(j);
    } else if (j.production?.budget.chargedSince != null) {
      recordTimingRestart(j,generationDirectory(j),j.stage);
      restoreRemoteCheckpoint(j);
      recoverProduction(j.production.budget);
      if (j.production.stop?.state === 'unknown') trackUnconfirmedStop(j);
      await productionEvent(j,'interrupted',{reason:'host_restart'});
    }
    if (j.stage === 'published' && j.hash) {
      const decision = await offerResolution(j.request.target,j.hash);
      if (decision) j.deliveryState = decision.decision === 'activated' ? 'already_activated' : 'declined';
      else {
        const {offersFor}=await import('./packages.mjs');
        const offer=(await offersFor(j.request.target,true)).find(o=>o.contentHash===j.hash);
        if (offer?.withdrawalRequested || j.withdrawOnPublication) delivery(j,await requestWithdrawal(j.request.target,j.hash));
      }
    }
    remember(j);
    if (j.production?.stop?.state==='unknown') {
      restoreRemoteCheckpoint(j);
      if (pendingRemote(j) && j.production.checkpoint.remoteRun.providerTurnId) restoredRemote.push(j);
    }
  }
  // A launch quota is shared by all branches of the world. Read the whole
  // ledger and request lineage before offering a manual continuation. Keep the
  // on-disk stop intact until the player actually resumes or withdraws.
  for (const j of jobsById.values()) {
    if(j.stage==='failed' && j.production?.checkpoint.pendingRepair?.kind==='design_replan' &&
        j.production.checkpoint.pendingRepair.rejected) {
      const review=j.attempts.at(-1);
      if(review?.storyReview?.ended && review.storyReview.issues?.length) {
        await authorUsage(j.request.target).ready;
        await retainReplanCorrection(j,review,review.error);
      }
    }
    // Recompute proof for a saved review from before shared playbook
    // fields were recognized. Only the player's explicit final review
    // can use an in-place correction once the usual calls are spent.
    if(j.stage==='failed' && j.production?.checkpoint.pendingRepair?.kind==='full' && !controlInvalidates(j)){
      const {pendingRepair,artifact}=j.production.checkpoint;
      const last=j.attempts.at(-1);
      if(artifact?.complete && !artifact.internal && artifact.parentArtifactHash &&
          last?.storyReview?.issues?.length>1 && storedReviewAttempt(j,pendingRepair,artifact)===last){
        try {
          const raw=JSON.parse(await loadArtifact(j,artifact));
          if(reviewedPlaybookCopyPatch(j.request,raw,last.storyReview.issues)?.sharedLine){
            await authorUsage(j.request.target).ready;
            selectReviewCopyRepair(j,artifact,raw,last,pendingRepair.report);
          }
        }catch{ /* No proof: keep the original failed state. */ }
      }
    }
    if(j.stage!=='budget_exhausted' || !j.production || controlInvalidates(j)) continue;
    const usage=authorUsage(j.request.target);
    await usage.ready;
    const checkpoint=j.production.checkpoint;
    await recoverReviewReservation(j);
    const calls=!savedDraft(checkpoint) && checkpoint.pendingRepair?.reviewAttemptId && !checkpoint.pendingRepair.inline ? 2 : 1;
    if(usage.snapshot(calls).exhausted || issuedProviderCalls(j)+calls>providerCallLimit(j) ||
        !canResume({...j,stage:'suspended'})) continue;
    j.stage=j.production.status='suspended';
    delete j.error;
    delete j.attemptToken;
  }
  for (const j of restoredRemote) void reconcileRemote(j).catch(reportReconcileError);
  void resumeRecovered().catch(reportReconcileError);
}
export function journeyFor(t) {
  return summary(byTarget.get(key(targetSchema.parse(t))));
}
export function hasActiveHostWork(worker) {
  for (const job of jobsById.values()) {
    if (running.has(job.stage) && job.request.authorConfig?.hostWorker === worker) return true;
  }
  return false;
}
export function directorFor(t, subjectEventId) {
  const target = targetSchema.parse(t), all = automatic.get(key(target)) ?? [];
  const list=all.filter(j=>!j.request.upcoming || j.stage==='published');
  const enabled = process.env.RIVERSIDE_AUTONOMY !== 'off';
  const branch = enabled ? observationsFor(target) : undefined;
  const diagnostics={};
  const request=branch && planFrom(branch,undefined,true,diagnostics);
  const pending=subjectEventId && request?.topicEventIds.includes(subjectEventId);
  const refused=new Set(branch?.latest?.worldSummary.candidateFacts?.declined ??
    branch?.latest?.worldSummary.experiences?.filter(e=>e.state==='declined').map(e=>e.contentHash));
  const closed=new Set(branch?.latest?.worldSummary.resolvedHashes ??
    branch?.latest?.worldSummary.experiences?.filter(e=>e.state==='resolved').map(e=>e.contentHash));
  const describe=j=>{
    if(!j) return null;
    const responseState=refused.has(j.hash) || ['declined','cancel_pending_client_ack'].includes(j.deliveryState) ||
      ['cancelled','superseded','capability_gap','asset_gap','budget_exhausted'].includes(j.stage)?
      'not-expanded':closed.has(j.hash)?'resolved':j.stage==='published'?'offered':
      running.has(j.stage) || j.stage==='suspended'?'included':'needs-retry';
    return {...summary(j),responseState};
  };
  const activeGeneration = [...list, ...(byTarget.has(key(target)) ? [byTarget.get(key(target))] : [])]
    .sort((a,b)=>b.times.submitted-a.times.submitted)
    .find(j=>!j.controlled && (running.has(j.stage) || j.stage==='published' && !j.deliveryState ||
      j.stage==='suspended' || j.production?.stop?.state==='unknown' || canResume(j)));
  const mode = selectedAuthor(), current = activeGeneration ?? list.at(-1);
  return {
    enabled,
    instanceId,
    pendingSubjectEventId: pending ? subjectEventId : undefined,
    waitingForAuthorEventId: request && [...controllers.keys()].some(id=>{
      const other=jobsById.get(id);
      return other && key(other.request.target)!==key(target);
    }) ? request.triggerEventId : undefined,
    continuationNotice:diagnostics.notice,
    pendingResponses:diagnostics.pending,
    upcomingPlan:upcomingStatus(branch),
    mode,
    budget:knownAuthorUsage(t),
    author: authors.status(t),
    total: list.length,
    latest: describe(list.at(-1)),
    activeGeneration: describe(activeGeneration),
    timing:generationTiming(jobsById.values(),current?.source ?? mode,current),
    stories: Object.fromEntries(
      list.filter((j) => j.request.story).map((j) => [j.request.story.origin, { id: j.id, stage: j.stage }])
    ),
    recent: list.slice(-6).map(describe)
  };
}
export async function checkpointActivity(raw) {
  const ack=await receiveCheckpointEvents(raw);
  await yieldToRestoredGame(observationsFor({worldId:raw.target.worldId,branchId:raw.restoredBranchId}));
  schedulePlans();
  return ack;
}
export async function playerActivity(raw, buildId) {
  if (raw?.schemaVersion === 2) {
    const ack = await receiveObservations(raw, buildId);
    const branch = observationsFor(raw.target);
    if (!branch.conflict) {
      await reconcileUpcomingPlans(branch);
      const published = (automatic.get(key(branch.target)) ?? []).concat(byTarget.get(key(branch.target)) ?? []);
      await reconcileBlueprint(branch,published);
      for (const j of published) {
        if (j.stage !== 'published') continue;
        if (j.candidate && !j.deliveryState && latestProblem(j,branch)) {
          delivery(j,await requestWithdrawal(j.request.target,j.hash));
          await productionEvent(j,'offer_withdrawn');
        } else await updateEntryFacts(j,branch);
      }
    }
    await yieldToRestoredGame(branch);
    await resumeRecovered(branch);
    await acceptLetters(branch);
    schedulePlans();
    return ack;
  }
  const activity = activitySchema.parse(raw),
    target = activity.target;
  const state = directorFor(target),
    last = state.latest,
    now = Date.now();
  if (!state.enabled || generationControls.has(key(target)) || Math.abs(now - activity.observedAt) > 10000) return state;
  const story = activity.story;
  if (story) {
    const existing = state.stories[story.origin];
    if (existing && !(existing.id === activity.retryId && ['failed', 'interrupted'].includes(existing.stage)))
      return state;
    if (activity.anticipating && (working || waiting.length || activity.observedAt <= idleSince))
      return state;
  } else {
    if (!activity.world && Object.keys(state.stories).length) return state;
    const decided = activity.world && activity.evidence.at(-1)?.kind === 'change';
    const retry=activity.retryId && last?.id===activity.retryId && ['failed','interrupted'].includes(last.stage);
    if(activity.retryId && !retry) return state;
    if (activity.world && (automatic.get(key(target)) ?? []).some(j => j.id !== activity.retryId && j.request.activity?.world?.seq === activity.world.seq)) return state;
    if (
      !decided && !retry && (working || waiting.length || activity.observedAt <= idleSince ||
        activity.observedAt <= Math.max(last?.observedAt ?? 0, last?.times.published ?? 0))
    )
      return state;
    if (last && ['failed', 'interrupted'].includes(last.stage) && activity.retryId !== last.id && !activity.world) return state;
  }
  await enqueue({...makeRequest(activity, state.total),profile:activity.profile,retryOfJobId:activity.retryId}, buildId);
  return directorFor(target);
}

async function reconcileUpcomingPlans(branch) {
  const plan=branch.latest?.worldSummary.upcomingPlan;
  const installed=new Set(Object.values(observedFacts(branch).packages));
  for(const j of automatic.get(key(branch.target)) ?? []) {
    const identity=j.request.upcoming;
    if(!identity) continue;
    if(sameUpcoming(identity,plan) && plan.status!=='cancelled') {
      const demand=eventFor(branch,plan.departureEventId);
      if(!j.times.demand && demand?.kind==='upcoming_plan_departure_requested' && demand.origin==='player' &&
        sameUpcoming(identity,demand.payload) && demand.payload.parentResultEventId===plan.parentResultEventId &&
        eventFor(branch,demand.payload.bindingEventId)?.kind==='upcoming_plan_binding' &&
        demand.causeEventIds.includes(demand.payload.bindingEventId) && demand.recordedAt) {
        j.times.demand=demand.recordedAt;
        await productionEvent(j,'upcoming_departure_requested',{eventId:demand.eventId});
      }
      continue;
    }
    if(installed.has(j.hash)) continue;
    const reason=plan && plan.status!=='cancelled'?'redirect':'cancel';
    // Never hold a player heartbeat waiting for a remote author to stop.
    // Local withdrawals, however, must be durable before we acknowledge the change.
    if(running.has(j.stage)) void cancelRun(j,reason).catch(reportReconcileError);
    else await cancelRun(j,reason);
  }
}

async function updateEntryFacts(j,branch) {
  if (!j.hash || j.entryEventId && j.times.actuallyPlayable) return;
  const previous = [j.installedRegion,j.times.worldActivation,j.times.actuallyPlayable,j.entryEventId].join('|');
  // Current clients deliver actions first, then a snapshot with an empty event list.
  // Read the durable events visible at that snapshot's sequence in either protocol.
  const own = e => e.branchId===branch.target.branchId;
  const installed = [...branch.eventsForTargets([j.hash])].find(e=>own(e) && e.kind==='package_activated' &&
    e.origin==='system' && e.payload.contentHash===j.hash);
  if (installed) {
    j.installedRegion = installed.targetIds[0];
    j.times.worldActivation ??= installed.recordedAt;
  }
  if (installed?.payload.entryCondition==='available-action') j.times.actuallyPlayable ??= installed.recordedAt;
  if (installed?.payload.entryCondition==='open-gate' && !j.times.actuallyPlayable) {
    j.entryGatePending = true;
  }
  const gateId = branch.latest.worldSummary.world?.frontier?.caravan??branch.latest.worldSummary.world?.frontier?.victory;
  const gate = gateId && eventFor(branch,gateId);
  if (j.entryGatePending && gate?.recordedAt && j.times.worldActivation) {
    j.times.actuallyPlayable ??= Math.max(j.times.worldActivation,gate.recordedAt);
    j.entryGatePending = false;
  }
  const entered = !j.entryEventId && j.installedRegion && [...branch.eventsForTargets([j.installedRegion])]
    .find(e=>own(e) && e.kind==='region_entered' && e.origin==='player' && e.payload.to===j.installedRegion &&
      (!installed || e.eventSeq>installed.eventSeq));
  if (entered && !j.entryEventId) {
    j.entryEventId = entered.eventId;
    j.times.entered ??= entered.recordedAt;
  }
  if (previous!==[j.installedRegion,j.times.worldActivation,j.times.actuallyPlayable,j.entryEventId].join('|')) {
    await productionEvent(j,'entry_changed',{enteredAt:j.times.entered,actuallyPlayableAt:j.times.actuallyPlayable});
  }
}
const isLetter = e => e.kind === 'intent_expressed' && e.origin === 'player' && e.targetIds.includes(FERRY_DOCK);
async function acceptLetters(branch) {
  if (knownAuthorUsage(branch.target)?.exhausted || !branch.latest || !branch.playing || branch.conflict ||
    tooEarly(branch) || (branch.clientId && !present.get(key(branch.target))?.has(branch.clientId))) return;
  const old = byTarget.get(key(branch.target));
  const letter = [...branch.visibleEvents()].find(e => isLetter(e) && e.eventSeq>(generationControls.get(key(branch.target))?.eventSeq ?? -1) && (!old ||
    (old.request.letterEventId !== e.eventId && e.payload.retryOf === old.id && ['cancelled','failed','interrupted','timed_out'].includes(old.stage))));
  if (!letter) return;
  const {quest,donated} = branch.latest.worldSummary;
  const facts = observedFacts(branch);
  await enqueue({target:branch.target,intent:letter.payload.words,quest,donated,letterEventId:letter.eventId,
    intentRevision:letter.eventSeq,retryOfJobId:letter.payload.retryOf,
    basedOnEventSeq:branch.latest.snapshotEventSeq,snapshotStateRevision:branch.latest.snapshotStateRevision,
    planningFacts:facts,planPredicates:planPredicates(undefined,FERRY_DOCK,facts,[letter])},branch.latest.buildId);
}
function makeRequest(activity, total, promiseId, candidates=activity.evidence) {
  const {target, story} = activity;
  const prior = (automatic.get(key(target)) ?? []).slice(-8);
  const previous = [...new Set([...prior.map((j) => j.name).filter(Boolean), ...activity.known])].slice(-12);
  const used = new Set(prior.map(j => j.basis?.eventId ?? j.basis?.text));
  const fresh = candidates.filter(e => !used.has(e.eventId ?? e.text));
  const pool = fresh.length ? fresh : candidates;
  const choices = pool.filter((e) => !['walk', 'travel', 'talk'].includes(e.kind));
  const destinations = pool.filter((e) => e.kind !== 'walk');
  const hasRecordedEvidence = activity.evidence.some(e=>e.eventId);
  const promise = story && !activity.anticipating && (promiseId || !hasRecordedEvidence) &&
    { kind: 'quest', text: story.detail, ...(promiseId && {eventId:promiseId}) };
  const last=candidates.at(-1);
  const consequence = activity.world && (last?.kind==='change' || last?.action==='mechanism_crossed' || last?.action==='region_entered') ? last : undefined;
  const clues = promise
    ? [promise]
    : consequence ? [consequence]
    : activity.anticipating
      ? candidates.slice(-1)
      : choices.length
        ? choices
        : destinations.length
          ? destinations
          : pool;
  const evidence =
    promise && !activity.evidence.some((e) => e.text === promise.text)
      ? [promise, ...activity.evidence]
      : activity.evidence;
  return {
      target,
      quest: activity.quest,
      donated: activity.donated,
      story,
      anticipating: activity.anticipating,
      activity: {
        world: activity.world,
        observedAt: activity.observedAt,
        region: activity.region,
        evidence,
        clues
      },
      previous,
      recentPlay: activity.world ? prior.filter(j => j.stage === 'published' && j.play).slice(-4).map(j => j.play) : undefined,
      number: total + 1
    };
}
function upcomingRequest(branch,context) {
  const {plan,selection,snapshot,binding,result}=context;
  const {worldSummary:s,snapshotStateRevision,snapshotEventSeq,observedAt}=snapshot;
  const facts=observedFacts(branch), anchorId=binding?.payload.anchorId ?? plan.anchorId;
  const sourceRegion=binding?.payload.sourceRegion ?? plan.sourceRegion;
  const anchor=s.world.places.find(p=>p.id===anchorId && p.region===sourceRegion);
  if(!anchor || facts.locations[anchorId]!==sourceRegion) return;
  const list=automatic.get(key(branch.target)) ?? [];
  const cue={eventId:selection.eventId,kind:selection.category,action:selection.kind,text:plan.words};
  const story={origin:sourceRegion,place:anchor.area,speaker:anchor.name.slice(0,36),detail:plan.words,choice:'custom'};
  const request=makeRequest({target:branch.target,world:s.world,region:s.region,observedAt,known:s.known,quest:s.quest,
    donated:s.donated,story,evidence:[cue]},list.length,selection.eventId);
  request.upcoming={...upcomingIdentity(plan),selectedAtEventId:plan.selectedAtEventId,acceptedAt:selection.recordedAt ?? null,
    sourceRegion:s.world.region};
  request.activity.clues=[cue];
  request.activity.trigger=cue;
  const relevant=[selection,result,binding].filter(Boolean);
  request.activity.causalEvents=observedCauses(branch,relevant.map(e=>e.eventId)).map(id=>eventFor(branch,id));
  request.journey={kind:'chapter',goal:plan.words,anchorId,sourceRegion,depth:1};
  Object.assign(request,relevantExperience(branch,list,relevant),{
    triggerEventId:selection.eventId,topicEventIds:[selection.eventId],responseEventIds:[selection.eventId],
    causeEventIds:[selection.eventId],consideredEventIds:[],snapshotStateRevision,basedOnEventSeq:snapshotEventSeq,planningFacts:facts,
    planPredicates:[{kind:'intent',actorId:upcomingIntentActor,eventId:binding?.eventId ?? selection.eventId}],
    profile:plan.profile,supplyClass:plan.profile==='large'?'large':'prepared',intentRevision:selection.eventSeq,
    chainDepth:1,attemptAllowance:2
  });
  if(plan.derived)applyBlueprint(branch,request);
  return addFieldFacts(branch,addCoastFacts(branch,request,context),context);
}

function upcomingJob(branch,selected) {
  return (automatic.get(key(branch.target)) ?? []).findLast(job=>sameUpcoming(job.request.upcoming,selected));
}

function upcomingBindingRequest(j,branch,context) {
  const {plan,binding,result}=context;
  const request=upcomingRequest(branch,context);
  if(!request) return;
  const events=new Map([...j.request.activity.causalEvents,...request.activity.causalEvents].map(e=>[e.eventId,e]));
  request.activity.causalEvents=[...events.values()];
  request.activity.clues=j.request.activity.clues;
  request.journey={...request.journey,rootEventId:binding.eventId,intentEventId:binding.eventId};
  return Object.assign(request,{number:j.request.number,authorConfig:j.request.authorConfig,productionScope:j.production.scope,
    deliveryScope:j.request.deliveryScope,chainRoot:binding.eventId,upcoming:j.request.upcoming,
    upcomingBinding:{...upcomingIdentity(plan),selectedAtEventId:plan.selectedAtEventId,
      bindingEventId:binding.eventId,parentResultEventId:result.eventId}});
}
function continuationOwner(event,facts,owners) {
  return [event.payload.opportunityId,event.payload.questId,...event.targetIds]
    .map(id=>owners.get(facts.packages[id] ?? facts.packages[facts.locations[id]])).find(Boolean);
}
function availableContinuations(actions,jobs,current,facts,blocked,chapter) {
  const depthLimit=configuredLimit('RIVERSIDE_MAX_CHAIN_DEPTH',4),attemptLimit=configuredLimit('RIVERSIDE_CHAIN_ATTEMPTS',8);
  const owners=new Map(),spent=new Map();
  for(const job of jobs) {
    if(job===current) continue;
    if(job.hash) owners.set(job.hash,job);
    const root=job.request.chainRoot;
    if(root) spent.set(root,(spent.get(root) ?? 0)+authorAttempts(job));
  }
  for(const region of chapter?.regions ?? []) {
    const hash=facts.packages[region.id];
    if(hash && !owners.has(hash)) owners.set(hash,{hash,request:{chainDepth:region.depth,chainRoot:region.rootEventId}});
  }
  const choices=[],covered=new Set();
  for(let i=actions.length-1;i>=0;i--) {
    const event=actions[i];
    const parent=continuationOwner(event,facts,owners);
    const chainDepth=parent?(parent.request.chainDepth ?? 1)+1:1;
    const chainRoot=chapter?.rootEventId ?? parent?.request.chainRoot ?? (event.origin==='player'?event.eventId:event.causeEventIds[0]);
    const attemptAllowance=Math.min(2,attemptLimit-(spent.get(chainRoot) ?? 0));
    if(chainDepth>depthLimit || attemptAllowance<=0 || covered.has(event.eventId)) {
      if(!covered.has(event.eventId)) blocked.push({event,reason:chainDepth>depthLimit?'depth':'attempts'});
      // A capped automatic consequence and the action that produced it cannot fund two separate continuations.
      if(event.origin==='world') for(const id of event.causeEventIds) covered.add(id);
      continue;
    }
    choices.push({event,parent,chainDepth,chainRoot,attemptAllowance});
  }
  return choices.reverse();
}

// Separate loads of the same goods can be named at the counter. Leave room for the
// player's receipt instead of filling the journal with their routine shipping steps.
function freightChoicePending(valley,event) {
  if(!valley?.deliveries?.length || event.payload.selectedLoad ||
      !['water_allocated','shipment_arrived','supplies_exchanged'].includes(event.kind)) return false;
  const available=new Set(valley.deliveries.filter(d=>d.remaining>0).map(d=>d.load));
  const ordered=valley.allocation==='undecided'?'carriers':valley.allocation;
  if(!valley.deliveries.some(d=>d.load===ordered) && valley.stock.nurseryHerb>0) available.add(ordered);
  return available.has('nursery') && available.has('carriers');
}
function responsePriority(event,tracked) {
  const pinned=tracked && [event.payload.opportunityId,event.payload.questId,...event.targetIds].includes(tracked);
  if(event.kind==='world_reacted' || event.kind==='choice_committed')
    return (event.payload.terminal?8:5)+(pinned?1:0);
  if(event.kind==='supplies_exchanged' && event.payload.selectedLoad) return 7;
  if(['intent_expressed','quest_transition','opportunity_declined','help_declined','supplies_given','mechanism_crossed',
    'provisions_made','clues_compared','shipment_arrived','frontier_action'].includes(event.kind)) return 5+(pinned?1:0);
  if(['water_allocated','goods_traded','supplies_exchanged','clue_found','landmark_reached','region_entered'].includes(event.kind) ||
    event.kind==='timber_moved' && event.payload.bridge || event.kind==='combat_resolved' && event.payload.hpAfter===0)
    return 4+(pinned?1:0);
  return pinned?3:0;
}

const frontierPlayKinds=new Set(['choice_committed','quest_transition','combat_resolved','combat_evaded','resources_gathered',
  'landmark_reached','clue_found','clues_compared','goods_traded','supplies_exchanged','supplies_given','provisions_made','mechanism_crossed']);
function frontierActions(branch,player,list,current,facts,frontier,chapter) {
  if(chapter) {
    const scope=new Set(chapter.regions.map(r=>r.id));
    const supplied=new Set(chapter.regions.filter(r=>r.remainingStepsReady).map(r=>r.id));
    return player.filter(e=>frontierPlayKinds.has(e.kind) &&
      ![e.payload.opportunityId,...e.targetIds].some(id=>supplied.has(id) || supplied.has(facts.locations[id])) &&
      [e.payload.opportunityId,...e.targetIds].some(id=>scope.has(id) || scope.has(facts.locations[id])) &&
      (selectedAuthor()!=='mock' || e.kind==='choice_committed' && (e.payload.terminal || e.payload.nodeId==='trace')));
  }
  const site=frontier.firstSite;
  if(!site) return [];
  const history=new Set(list.filter(j=>j!==current && j.request.frontierContinuation && j.stage==='published' &&
    !['declined','cancel_pending_client_ack'].includes(j.deliveryState)).map(j=>j.hash));
  const regions=[site,...Object.keys(facts.packages).filter(id=>id!==site && history.has(facts.packages[id]))];
  const scope=new Set(regions);
  const visits=[...branch.eventsForTargets(regions)].filter(e=>e.kind==='region_entered' && e.origin==='player' && scope.has(e.payload.to));
  return player.filter(e=>frontierPlayKinds.has(e.kind) &&
    regions.some(region=>[e.payload.opportunityId,...e.targetIds].some(id=>id===region || facts.locations[id]===region) &&
      (region!==site || visits.some(v=>v.payload.to===region && v.eventSeq<e.eventSeq))));
}

function noticeFor(blocked,promises=[]) {
  const {event,reason}=blocked;
  const finished=event.payload.terminal || event.kind==='opportunity_declined';
  const recorded=event.text.length>68?event.text.slice(0,68)+'……':event.text.replace(/[。！？]$/,'')+'。';
  const active=promises.find(p=>p.regionId===event.payload.opportunityId || event.targetIds.includes(p.regionId));
  if(active) return {reason,eventId:event.eventId,text:active.state==='deferred'?
    '这项约定仍未兑现：'+active.defer.remaining+'。可回访约定的人查看已完成的进展。':
    '这项约定仍在进行。'+(active.nextStep ?? '可以回到现场继续。')};
  return {reason,eventId:event.eventId,text:finished?
    recorded+'可以回访见证人，也可以去别处查一条新线索。':
    '你刚做的事已经记下。这条线暂时写到这里，眼前能做的事仍可继续。也可以换一处走走。'};
}

function authorEventWindow(events,priorities) {
  const byId=new Map(events.filter(e=>e.origin!=='system').map(e=>[e.eventId,e]));
  const kept=new Map();
  function keep(id) {
    const event=byId.get(id);
    if(event && kept.size<24) kept.set(id,event);
  }
  for(const id of priorities) keep(id);
  for(const event of [...kept.values()]) for(const id of event.causeEventIds) keep(id);
  for(let i=events.length-1;i>=0 && kept.size<24;i--) keep(events[i].eventId);
  return [...kept.values()].sort((a,b)=>a.eventSeq-b.eventSeq);
}

function planFrom(branch, current, preview=false, diagnostics={}) {
  const target = branch.target, k = branchKey(target);
  const requested = branch.playing ? undefined : branch.requestedDestination;
  if (!branch.latest || !branch.fresh() || !branch.playing && !requested || tooEarly(branch) || knownAuthorUsage(target)?.exhausted ||
    (branch.clientId && !present.get(k)?.has(branch.clientId))) return;
  const list = automatic.get(k) ?? [];
  if (!current && list.some(job=>!job.controlled && (job.stage==='suspended' || job.production?.stop?.state==='unknown'))) return;
  const settling = configuredLimit('RIVERSIDE_REPLAN_SETTLE_MS',650) - (Date.now()-branch.lastIntentAt);
  if (!current && list.at(-1)?.stage==='superseded' && settling>0) {
    if(!preview) branch.replanWake ??= setTimeout(()=>{ branch.replanWake=undefined; schedulePlans(); },settling).unref();
    return;
  }
  const {worldSummary: s, snapshotStateRevision, snapshotEventSeq, observedAt} = branch.latest;
  const facts = observedFacts(branch);
  const frontier=s.world.frontier;
  const chapter=s.world.chapter;
  if(chapter?.result || chapter?.paused) return;
  const anchor=chapter && s.world.places.find(p=>p.id===chapter.anchorId && p.region===chapter.sourceRegion);
  const intentOrigin=chapter?.kind==='chapter'?chapter.sourceRegion:frontier?white.village:'town';
  const speaker=chapter?chapterIntentActor:intentSpeaker(intentOrigin);
  const promise=facts.intents[speaker],original=eventFor(branch,promise);
  const cutoff=generationControls.get(k)?.eventSeq ?? -1;
  // A retry heartbeat can arrive after a change of destination. Only the
  // still-current request may lend its draft and remaining attempts.
  const retryId=current?.request.retryOfJobId ?? branch.retryId;
  const retry=retryId && list.find(j=>j.id===retryId && !controlInvalidates(j) &&
    ['failed','interrupted','timed_out'].includes(j.stage) && !draftExhausted(j) &&
    (!chapter || j.request.journey?.intentEventId===chapter.intentEventId) &&
    (!j.request.story || !intentSpeaker(j.request.story.origin) || j.request.planningFacts?.intents?.[speaker]===promise));
  const considered = new Set(list.filter(j => j !== current).flatMap(j => j.request.consideredEventIds ?? []));
  if (retry) for (const id of retry.request.consideredEventIds ?? []) considered.delete(id);
  const boundIntent=chapter && upcomingChapterIntent(branch,chapter,original);
  const recordedIntent=boundIntent || original?.kind==='intent_expressed' && original.origin==='player' &&
    original.targetIds.includes(chapter?.kind==='chapter'?chapter.anchorId:frontier?white.ivy:speaker);
  if(chapter && (!anchor || !recordedIntent || promise!==chapter.intentEventId || original.payload.words!==chapter.goal ||
    !boundIntent && (original.payload.chapter?.rootEventId!==chapter.rootEventId ||
    original.payload.chapter?.kind!==chapter.kind || original.payload.chapter?.anchorId!==chapter.anchorId ||
    original.payload.chapter?.sourceRegion!==chapter.sourceRegion))) return;
  const matchesIntent=l=>!intentSpeaker(l.origin) || l.origin===intentOrigin &&
    (cutoff<0 || original?.eventSeq>cutoff) &&
    (!promise || recordedIntent && original.payload.words===l.detail);
  let story = s.leads.find(l => matchesIntent(l) && (!requested || l.origin===intentOrigin) &&
    (!frontier || !frontier.firstSite && l.origin===white.village && l.detail===frontier.destination) &&
    !list.some(j => j !== current && j !== retry && j.stage!=='superseded' &&
    !(j.stage === 'cancelled' && j.request.consideredEventIds?.length === 0) && j.request.story?.origin === l.origin &&
    (!intentSpeaker(l.origin) || j.request.planningFacts?.intents?.[speaker] === promise)));
  if(chapter) {
    story=undefined;
    const latestEntry=list.findLast(j=>j!==current && j.request.journey?.intentEventId===promise &&
      (j.request.journey.kind==='opening' || j.request.journey.kind==='chapter') &&
      j.stage!=='superseded' && !(j.stage==='cancelled' && !j.request.consideredEventIds?.length));
    if(!chapter.regions.some(r=>r.depth===1) && (!latestEntry || latestEntry===retry)) {
      story={origin:intentOrigin,place:anchor.area,speaker:anchor.name.slice(0,36),detail:chapter.goal,choice:'custom'};
      // A draft rejected against a newer world snapshot never fulfilled this request.
      // Release only the still-current chapter intent. Other past actions stay accounted for.
      if(!latestEntry && list.some(job=>job.stage==='superseded' && job.request.journey?.intentEventId===promise))
        considered.delete(promise);
    }
  }
  if(requested && (!story || promise!==requested || original?.branchId!==target.branchId || original.eventSeq!==cutoff+1)) return;
  if(frontier && !chapter && (!recordedIntent || original.payload.words!==frontier.destination || !story && !frontier.firstSite)) return;
  if(chapter && !story && !chapter.regions.length) return;
  const pending = [...branch.visibleEvents()].filter(e => e.eventSeq>cutoff && !isNewsInquiry(e.kind) &&
    !e.kind.startsWith('upcoming_plan_') && !considered.has(e.eventId)).sort((a,b) => a.eventSeq - b.eventSeq);
  // A restored promise is evidence from the checkpoint. Other past actions stay in history.
  if ((chapter && story || intentSpeaker(story?.origin)) && original && original.branchId!==target.branchId && !considered.has(promise)) pending.unshift(original);
  if(chapter?.regions.length && branch.ancestry?.length) {
    const events=new Set(pending.map(e=>e.eventId)),installed=new Set(Object.values(facts.packages));
    const answered=new Set([...jobsById.values()].filter(j=>j.request.chainRoot===chapter.rootEventId && installed.has(j.hash))
      .flatMap(j=>j.request.consideredEventIds ?? []));
    for(const e of branch.eventsForTargets(chapter.regions.map(r=>r.id)))
      if(e.branchId!==target.branchId && !events.has(e.eventId) && !considered.has(e.eventId) && !answered.has(e.eventId) && e.eventSeq>cutoff)
        pending.push(e);
    pending.sort((a,b)=>a.eventSeq-b.eventSeq);
  }
  let player = pending.filter(e => e.origin === 'player' && !isLetter(e));
  if(requested || frontier && story) player=player.filter(e=>e.eventId===promise);
  else if(frontier) player=frontierActions(branch,player,list,current,facts,frontier,chapter);
  const causes = new Set(player.map(e => e.eventId));
  const relevant = pending.filter(e => {
    if(causes.has(e.eventId)) return true;
    if(!['world_reacted','shipment_arrived'].includes(e.kind) || !e.causeEventIds.some(id=>causes.has(id) || !frontier && eventFor(branch,id)?.origin==='player') &&
      !(chapter && e.kind==='world_reacted' && e.payload.terminal && chapter.regions.some(r=>r.id===e.payload.opportunityId))) return false;
    causes.add(e.eventId);
    return true;
  });
  const obsolete=relevant.filter(e=>e.kind==='water_allocated' && facts.water?.allocationEvent && facts.water.allocationEvent!==e.eventId);
  const obsoleteIds=new Set(obsolete.map(e=>e.eventId));
  const actionable = relevant.filter(e=>{
    if(obsoleteIds.has(e.eventId)) return false;
    if(e.kind!=='region_entered') return e.kind!=='opportunity_seen' && e.kind!=='goal_tracked';
    const road=e.payload.connectionId;
    return e.origin==='player' && e.payload.firstPassage && road && e.targetIds.includes(road) &&
      e.causeEventIds.length>0 && e.factsChanged.includes('firstPassages.'+road);
  });
  if (!actionable.length) return;
  let promiseId;
  if (chapter && story || intentSpeaker(story?.origin)) promiseId=promise;
  else if (story) {
    let latest;
    for (const event of branch.visibleEvents()) {
      if (event.kind==='quest_transition' && event.payload.questId===story.origin && (!latest || event.eventSeq>latest.eventSeq)) latest=event;
    }
    promiseId=latest?.eventId;
  }
  const priorPromise=promiseId && !actionable.some(e=>e.eventId===promiseId)?eventFor(branch,promiseId):undefined;
  const priority=e=>responsePriority(e,s.world.tracked);
  const pendingLimit=24;
  const blocked=[];
  const chainJobs=chapter?[...jobsById.values()].filter(j=>j.request.target.worldId===target.worldId &&
    j.request.chainRoot===chapter.rootEventId):list;
  const eligible=availableContinuations(priorPromise?[priorPromise,...actionable]:actionable,chainJobs,current,facts,blocked,chapter);
  const ranked=[...eligible].sort((a,b)=>Number(b.event.eventId===promiseId)-Number(a.event.eventId===promiseId) ||
    priority(b.event)-priority(a.event) || b.event.eventSeq-a.event.eventSeq);
  const window=new Set(ranked.slice(0,pendingLimit));
  const options=eligible.filter(o=>window.has(o));
  const capped=blocked.filter(({event})=>priority(event)>0).sort((a,b)=>b.event.eventSeq-a.event.eventSeq).slice(0,pendingLimit);
  if(capped.length) diagnostics.notice=noticeFor(capped[0],s.world.promises);
  diagnostics.pending=options.filter(o=>priority(o.event)>0).map(({event})=>event.eventId);
  const newest=options.findLast(o=>o.event!==priorPromise);
  if(!newest) return;
  const byId=new Map(options.map(o=>[o.event.eventId,o]));
  const promised=byId.get(promiseId);
  if(promiseId && !promised) {story=undefined;promiseId=undefined;}
  const asClue=e=>({eventId:e.eventId,kind:e.category,action:e.kind,text:e.text.slice(0,140)});
  const important=options.filter(o=>priority(o.event)>0).sort((a,b)=>priority(b.event)-priority(a.event) || b.event.eventSeq-a.event.eventSeq);
  const candidates=important.length?[asClue(important[0].event)]:options.slice(-12).map(o=>asClue(o.event));
  const evidence=actionable.slice(-12).map(asClue);
  const req = makeRequest({target, observedAt, world:s.world, region:s.region, known:s.known, quest:s.quest,
    donated:s.donated, story, evidence}, list.length,promiseId,candidates);
  const selected=promised ?? (retry && byId.get(retry.request.triggerEventId)) ?? byId.get(req.activity.clues.at(-1)?.eventId) ?? newest;
  const {parent,chainDepth,chainRoot,attemptAllowance}=selected;
  req.activity.clues=req.activity.clues.filter(clue=>{
    const option=byId.get(clue.eventId);
    return option?.chainRoot===chainRoot && option?.chainDepth===chainDepth;
  });
  const last=selected.event;
  req.activity.trigger=asClue(last);
  // A retry can outrank the original top suggestion. Only mark the clue actually used as answered.
  if(!req.activity.clues.some(c=>c.eventId===last.eventId)) req.activity.clues=[req.activity.trigger];
  req.topicEventIds = observedCauses(branch,req.activity.clues.map(clue=>clue.eventId).filter(Boolean));
  const response=new Set(req.topicEventIds);
  const merged=pending.filter(e=>e.origin==='player' && !priority(e) && !response.has(e.eventId) && !isLetter(e)).slice(-48);
  req.responseEventIds=req.activity.clues.map(c=>c.eventId);
  req.mergedEventIds=merged.map(e=>e.eventId);
  req.skippedEventIds=capped.map(({event,reason})=>({eventId:event.eventId,reason})).concat(
    obsolete.slice(-24).map(e=>({eventId:e.eventId,reason:'changed'})));
  req.causeEventIds = player.slice(-48).map(e=>e.eventId);
  req.consideredEventIds = [...new Set([...response,...req.mergedEventIds,...obsolete.slice(-24).map(e=>e.eventId)])];
  req.snapshotStateRevision = snapshotStateRevision;
  req.basedOnEventSeq = snapshotEventSeq;
  // Keep the actual writing cues even when many newer observations arrived on a different storyline.
  const opening=frontier?[promise,frontier.guardEvent,frontier.victory,...(original?.causeEventIds ?? [])].map(id=>eventFor(branch,id)).filter(Boolean):[];
  const history=[...new Set([...(priorPromise && promised?[priorPromise]:[]),...opening,...pending])];
  req.activity.causalEvents=authorEventWindow(history,[last.eventId,...req.activity.clues.map(c=>c.eventId),...opening.map(e=>e.eventId)]);
  req.planningFacts = facts;
  Object.assign(req,relevantExperience(branch,list.filter(j=>j!==current),relevant));
  const capacity=configuredLimit('RIVERSIDE_PUBLIC_OPPORTUNITIES',3);
  const holdForReceipt=capacity>1 && !frontier && !parent && freightChoicePending(s.world.valley,last);
  if (req.publicOpportunities.filter(o=>!o.installed).length>=configuredLimit('RIVERSIDE_PENDING_OFFERS',2) ||
      req.publicOpportunities.length >= capacity-Number(holdForReceipt) && !story && !retry) {
    const engaged=req.recentPlay.findLast(o=>o.lastAction.state==='engaged');
    const tracked=s.world.tracked && req.publicOpportunities.find(o=>o.regionId===s.world.tracked);
    const lead=tracked ?? engaged;
    diagnostics.notice={reason:'capacity',eventId:last.eventId,text:lead?
      '这件事已记下。你正在做的「'+lead.name+'」还有后续行动，做完后可以再来看看。':
      '这件事已记下。眼下已有几处可去的地方，照你想走的路走就好。'};
    return;
  }
  req.triggerEventId = last.eventId;
  const mode=current?.source ?? selectedAuthor();
  const config=current?.request.authorConfig ?? authorSettings(req);
  const sampleModel=current?.model ?? config?.model ?? list.findLast(j=>j.model && j.source===mode)?.model;
  const timing=generationTiming(list,mode,{model:sampleModel,request:req});
  req.writingScope=writingScope(s.world,last,timing);
  if(frontier && !story) req.frontierContinuation=true;
  if(chapter) req.journey={kind:story?chapter.kind:'continuation',rootEventId:chapter.rootEventId,
    intentEventId:chapter.intentEventId,goal:chapter.goal,anchorId:chapter.anchorId,sourceRegion:chapter.sourceRegion,depth:chainDepth};
  if(story && recordedIntent) {
    req.profile=original.payload.chapter?.profile;
    req.supplyClass=req.profile==='large'?'large':original.payload.inputSource==='free'?'free-intent':
      original.payload.inputSource==='suggested'?'prepared':null;
    req.intentRevision=original.eventSeq;
  } else {
    req.supplyClass=chapter?.profile==='large'?'large':'prepared';
    req.intentRevision=last.eventSeq;
  }
  const sameRetry=retry && retry.request.triggerEventId===last.eventId;
  if(sameRetry) {
    req.retryOfJobId=retry.id;
    req.supplyClass=retry.request.supplyClass ?? req.supplyClass;
  }
  const priorUnit = parent && jobsById.get(parent.id);
  if (!story && chapter && priorUnit?.production && priorUnit.request.journey?.intentEventId === promise &&
      priorUnit.production.budget.settledUnits.length < priorUnit.production.budget.plannedUnits)
    req.continuationOfJobId=priorUnit.id;
  if (!sameRetry && story && promise) {
    const previous=list.findLast(j=>j!==current && j.request.journey?.kind===chapter?.kind &&
      j.request.journey?.goal===chapter?.goal && j.request.journey?.intentEventId!==promise);
    const device=previous && repriseDevice(req,previous);
    if(device) req.repriseTrial=device;
    const replaced = list.findLast(j=>j!==current && j.stage==='superseded' && j.request.journey?.intentEventId===promise);
    if (replaced?.production) req.replannedFromJobId=replaced.id;
  }
  if(sameRetry && retry.request.repriseTrial) req.repriseTrial=retry.request.repriseTrial;
  Object.assign(req,{chainDepth,chainRoot,attemptAllowance});
  const sameLine=chainJobs.filter(j=>j!==current && j.request.chainRoot===chainRoot);
  const remainingParts=Math.max(0,configuredLimit('RIVERSIDE_MAX_CHAIN_DEPTH',4)-chainDepth);
  const remainingAttempts=Math.max(0,configuredLimit('RIVERSIDE_CHAIN_ATTEMPTS',8)-
    sameLine.reduce((sum,j)=>sum+authorAttempts(j),0)-1);
  const due=(s.world.promises ?? []).filter(p=>{
    if(p.state!=='deferred' || !p.defer) return false;
    const origin=sameLine.find(j=>j.hash===p.contentHash);
    return origin && (!remainingParts || !remainingAttempts || chainDepth-(origin.request.chainDepth ?? 1)>=p.defer.withinParts);
  }).map(({promiseId,acceptedEventId})=>({promiseId,acceptedEventId}));
  req.continuationBudget={remainingParts,remainingAttempts,currentAttempts:attemptAllowance,due};
  const played=new Map((s.experiences ?? []).filter(e=>e.state!=='encountered').map(e=>[e.contentHash,e]));
  req.storylinePlay=sameLine.filter(j=>j.hash && j.play && played.has(j.hash)).slice(-12)
    .map(j=>({name:j.name,pattern:j.play.pattern,novelty:j.play.novelty,lastAction:played.get(j.hash).state}));
  const relevantCauses = actionable.filter(e=>e===last || last.causeEventIds.includes(e.eventId) || e.kind==='intent_expressed' && story);
  req.planPredicates = planPredicates(story,frontier?speaker:story && intentSpeaker(story.origin),facts,relevantCauses);
  if (parent && !facts.declined.includes(parent.hash) && !selected.event.payload.terminal)
    req.planPredicates.push({kind:'declined',contentHash:parent.hash,value:false});
  if (current) req.number = current.request.number;
  return addFieldFacts(branch,addCoastFacts(branch,req));
}
function configuredLimit(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isSafeInteger(value) && value>=0 ? value : fallback;
}
async function yieldToRestoredGame(branch) {
  if (process.env.RIVERSIDE_AUTONOMY==='off' || !branch?.ancestry?.length || !branch.clientId) return;
  for(const id of controllers.keys()) {
    const job=jobsById.get(id),source=job.request.target;
    if (!job.request.activity || !['queued','running','validating'].includes(job.stage) ||
      source.worldId!==branch.target.worldId || source.branchId===branch.target.branchId || present.get(key(source))?.size!==0) continue;
    if (!planFrom(branch,undefined,true)) return;
    // The old pages have left and a restored page needs the author. Keep the old actions available if someone returns.
    job.request.consideredEventIds=[];
    job.error='玩家已读取另一份进度，作者转去接续正在游玩的存档。';
    await requestStop(job,'fork');
  }
}
let planning = false, planAgain = false;
function blockedChapterRequest(request,branch) {
  const chapter=branch.latest?.worldSummary.world.chapter, trigger=request?.activity.trigger;
  const action=trigger?.eventId && eventFor(branch,trigger.eventId);
  return request && (request.retryOfJobId || chapter && (!chapter.regions.length ||
    action?.payload.terminal && !chapter.regions.some(region=>region.remainingStepsReady)));
}

function legacyUpcomingIntentFailure(j) {
  return j?.stage==='stale' && !j.upcomingIntentRecovery && !j.hash && !j.binding && !j.prepared &&
    j.replanUpcoming==='依据最新已发生的事实重拟下一站。接入检查：'+legacyUpcomingIntentReason &&
    j.authorBasis?.reads?.some(read=>readsUpcomingSelection(read,j.request.upcoming.selectedAtEventId));
}

async function recoverUpcomingIntentDraft(j,branch,context) {
  const p=j.production, checkpoint=p?.checkpoint, source=checkpoint?.previousArtifact;
  if(!context.binding || !source?.complete || !checkpoint.validation?.complete || checkpoint.artifact ||
    p.intentRevision!==context.selection.eventSeq || j.basis?.eventId!==context.selection.eventId ||
    !j.request.planPredicates?.some(read=>readsUpcomingSelection(read,context.selection.eventId)) ||
    j.request.planningFacts?.intents[upcomingIntentActor]!==context.selection.eventId ||
    p.stop || p.budget.settledUnits.length || controlInvalidates(j) || productionLeft(p.budget)<=0) return false;
  let receipt, draft, validation;
  try {
    receipt=await legacyUpcomingPreparedReceipt(generationDirectory(j),j,context);
    if(!receipt) return false;
    const [prepared,review]=await Promise.all([loadArtifact(j,receipt.artifact),loadArtifact(j,checkpoint.validation),loadArtifact(j,source)]);
    draft=JSON.parse(prepared);
    validation=JSON.parse(review);
  } catch { return false; }
  if(validation?.baseArtifactHash!==source.sha256 || !Array.isArray(validation.errors) || validation.errors.length ||
    !Array.isArray(validation.checks) || !['structure','review'].every(id=>validation.checks.some(check=>
      check.id===id && check.evidenceHash===receipt.contentHash)) || branch.latest!==context.snapshot || j.stage!=='stale' || controlInvalidates(j)) return false;
  const request=upcomingBindingRequest(j,branch,context);
  const rebound=request && rebindUpcomingIntentRead(request,branch,draft.authorBasis);
  if(!rebound || changedPremise(rebound.basis.reads,request.planningFacts)) return false;
  j.upcomingIntentRecovery={...rebound.mapping,previousFailureAt:receipt.failedAt,preparedArtifactHash:receipt.artifact.sha256};
  j.prepared={artifact:receipt.artifact,attemptId:receipt.attemptId,contentHash:receipt.contentHash,waitingSince:clock.now()};
  j.stage=p.status='prepared';
  checkpoint.artifact=source;
  delete j.replanUpcoming;
  await productionEvent(j,'upcoming_intent_binding_recovered',j.upcomingIntentRecovery);
  return true;
}

function liveOrder(branch) {
  const context=selectedUpcoming(branch);
  if(!context || tooEarly(branch) || !branch.fresh() || context.snapshot.worldSummary.world.chapter.paused ||
    branch.clientId && !present.get(key(branch.target))?.has(branch.clientId) ||
    !branch.playing && branch.requestedUpcomingPlan!==context.selection.eventId) return;
  return context;
}
const independentBinding=()=>process.env.RIVERSIDE_LOCAL_BINDING!=='serial';
const localWork=new Map();
function wakeLocal(branch) {
  if(!branch || !independentBinding() || process.env.RIVERSIDE_AUTONOMY==='off')return;
  const context=liveOrder(branch);
  if(!context?.binding)return;
  const id=key(branch.target),work=localWork.get(id);
  if(work){work.again=true;return;}
  const j=upcomingJob(branch,context.plan);
  if(!j || controllers.has(j.id) || j.stage!=='prepared' && !legacyUpcomingIntentFailure(j))return;
  const task={again:false};
  localWork.set(id,task);
  void (async()=>{
    // Coalesce pulses per branch. A new binding arriving while the previous
    // one is being checked is reconsidered against the latest durable facts.
    do {
      task.again=false;
      await branch.tail;
      const current=liveOrder(branch);
      if(current?.binding)await linkPrepared(branch,current);
    }while(task.again);
  })().catch(reportReconcileError).finally(()=>{
    localWork.delete(id);
    if(task.again)wakeLocal(branch);
  });
}
async function linkPrepared(branch,context) {
  const j=upcomingJob(branch,context.plan);
  if(!j || controllers.has(j.id) || controlInvalidates(j) || j.production?.stop ||
     !context.binding || (j.stage!=='prepared' && !legacyUpcomingIntentFailure(j)))return false;
  if(j.stage!=='prepared' && !await recoverUpcomingIntentDraft(j,branch,context))return false;
  if(j.stage!=='prepared'||liveOrder(branch)?.snapshot!==context.snapshot||controlInvalidates(j))return false;
  if(productionLeft(j.production.budget)<=0) {
    j.stage=j.production.status='timed_out';
    j.times.timedOut=clock.now();
    await productionEvent(j,'binding_budget_exhausted');
    return false;
  }
  await promoteUpcoming(j,branch,context);
  return true;
}
async function scheduleUpcoming(branch) {
  const context=liveOrder(branch);
  if(!context)return false;
  const j=upcomingJob(branch,context.plan);
  const legacy=legacyUpcomingIntentFailure(j);
  // Private drafts can be linked locally even if the author has reached their call limit.
  if(context.binding && (j?.stage==='prepared' || legacy)) {
    if(!independentBinding())return linkPrepared(branch,context);
    wakeLocal(branch);
    return false;
  }
  if(legacy) return false;
  if(knownAuthorUsage(branch.target)?.exhausted || blockedByStop(branch)) return false;
  if(j?.stage==='interrupted' && j.restartUpcoming && canResume(j) && !changedConnection(j) && !canRetryReading(j) && productionLeft(j.production.budget)>0) {
    await resumeJourney({...branch.target,jobId:j.id});
    return true;
  }
  if(j?.stage==='stale' && j.replanUpcoming && canAuthor(j) && productionLeft(j.production.budget)>0) {
    const latest=upcomingRequest(branch,context);
    if(!latest) return false;
    const p=j.production;
    j.request={...latest,upcoming:j.request.upcoming,number:j.request.number,authorConfig:j.request.authorConfig,productionScope:p.scope,
      deliveryScope:j.request.deliveryScope};
    j.buildId=context.snapshot.buildId;
    j.stage=p.status='queued';
    await productionEvent(j,'upcoming_replan_queued');
    waiting.push(j);
    void drain();
    return true;
  }
  if(j) return false;
  const request=upcomingRequest(branch,context);
  if(!request) return false;
  await enqueue(request,context.snapshot.buildId);
  return true;
}
function schedulePlans() {
  if (process.env.RIVERSIDE_AUTONOMY === 'off') return;
  for(const branch of observedBranches())wakeLocal(branch);
  if (planning) { planAgain = true; return; }
  if (working || waiting.length) return;
  planning = true;
  void (async () => {
    const ready=[];
    for (const branch of observedBranches()) {
      await branch.tail;
      if (working || waiting.length) return;
      const request = planFrom(branch);
      if (blockedChapterRequest(request,branch)) {
        await enqueue(request, branch.latest.buildId);
        branch.retryId = undefined;
        return;
      }
      ready.push({branch,request});
    }
    for(const {branch} of ready) {
      if(working || waiting.length || await scheduleUpcoming(branch)) return;
    }
    for(const {branch,request} of ready) if(request) {
      if(working || waiting.length) return;
      await enqueue(request,branch.latest.buildId);
      branch.retryId=undefined;
      return;
    }
  })().catch(error => console.error('作者规划未能保存。', error.message)).finally(() => {
    planning = false;
    if (planAgain) { planAgain = false; schedulePlans(); }
  });
}
export async function startJourney(raw, buildId) {
  const request = requestSchema.parse(raw), old = byTarget.get(key(request.target));
  if (old && !(request.retry && ['cancelled','failed','interrupted','timed_out'].includes(old.stage))) return summary(old);
  if (old?.request.intent === request.intent) request.retryOfJobId = old.id;
  return enqueue(request, buildId);
}

function plannedBudget(request) {
  return !request.activity?.world || requestsSluice(request) ? 'code' : 'content';
}

function updateDeadline(j) {
  const budget = j.production.budget;
  j.budgetMs = budget.approvedProductionLimitMs;
  j.deadlineAt = budget.chargedSince==null?null:budget.chargedSince+Math.max(0,j.budgetMs-budget.productionBudgetUsedMs);
}

function priorRun(request) {
  const id = request.retryOfJobId ?? request.continuationOfJobId ?? request.replannedFromJobId;
  const previous = jobsById.get(id);
  if (previous?.production && key(previous.request.target) === key(request.target)) return previous;
}

function authorSettings(request) {
  return author.snapshotAuthorSettings?.(request.authorPreference);
}

function changedConnection(j) {
  const saved=j.request.authorConfig;
  if(!saved?.connectionFingerprint || saved.route==='host') return false;
  const current=authorSettings(j.request);
  return current && current.connectionFingerprint!==saved.connectionFingerprint ? current : undefined;
}

async function enqueue(request, buildId) {
  const id = randomUUID(), kind = plannedBudget(request), previous = priorRun(request);
  const p = previous?.production;
  if (p?.stop?.state==='unknown' || p?.stop?.state==='requested') return summary(previous);
  const continuation = !!p && request.continuationOfJobId===previous.id && request.retryOfJobId!==previous.id;
  const profile = p?.budget.profile ?? request.profile ?? 'standard';
  const plannedUnits = request.journey && profile === 'large' ? 2 : 1;
  const budget = p ? continuation ? nextUnitBudget(p.budget) : structuredClone(budgetSnapshot(p.budget)) :
    newProductionBudget(profile,kind,plannedUnits);
  const checkpoint = p && !continuation ? structuredClone(p.checkpoint) : {};
  const retryFailed = previous?.stage==='failed' && request.retryOfJobId===previous.id;
  if (retryFailed) {
    delete checkpoint.providerSessionId;
    delete checkpoint.providerTurnId;
    delete checkpoint.remoteRun;
    delete checkpoint.recoveredOutput;
  }
  if (request.replannedFromJobId) {
    // Replanning against a different premise retains the original artifact for
    // inspection, but cannot reuse it as the current draft.
    checkpoint.previousArtifact = checkpoint.artifact;
    delete checkpoint.artifact;
    delete checkpoint.pendingRepair;
  }
  request.authorConfig = p && !continuation && !retryFailed && previous.request.authorConfig || authorSettings(request);
  if (previous?.request.deliveryScope) request.deliveryScope=previous.request.deliveryScope;
  if (!previous && !request.deliveryScope && request.activity?.world && request.journey && kind==='content' &&
      author.sceneAuthoringContract===sceneAuthoringContract && request.planningFacts?.capabilities.includes(sceneAuthoringContract) &&
      request.authorConfig?.route!=='mock')
    request.deliveryScope='complete_scene';
  const production = {requestId:p?.requestId ?? id,unitId:p && !continuation ? p.unitId : id,
    intentRevision:p?.intentRevision ?? request.intentRevision ?? request.basedOnEventSeq ?? 1,
    attemptPolicy:p?.attemptPolicy,
    scope:{profile,plannedUnits:budget.plannedUnits,goal:request.story?.detail ?? request.intent ??
      request.activity?.trigger?.text ?? request.activity?.clues?.at(-1)?.text ?? null},
    sequence:0,status:'queued',budget,checks:[],checkpoint,draftRevision:p && !continuation ? p.draftRevision : 0};
  request.productionScope = production.scope;
  const j = {id,request,buildId,authorRuntimeRevision:activeRuntimeRevision,source:request.authorConfig?.route ?? agentKind,stage:'queued',attempt:0,attempts:[],
    times:{submitted:p?clock.now():budget.requestStartedAt},
    budgetKind:p && !continuation ? previous.budgetKind : kind,events:[],production};
  if (p) j.previousJobId = previous.id;
  if (checkpoint.artifact || checkpoint.partialArtifact) j.resumeSaved = true;
  if (!request.upcoming) startProduction(budget,j.times.submitted);
  updateDeadline(j);
  remember(j);
  waiting.push(j);
  try {
    await productionEvent(j,'accepted',{previousJobId:j.previousJobId});
  } catch (error) {
    stopProduction(budget);
    j.stage = 'failed';
    j.production.status = 'failed';
    j.error = '本地任务记录写入失败。';
    const index = waiting.indexOf(j);
    if (index !== -1) waiting.splice(index, 1);
    j.request.consideredEventIds = [];
    throw error;
  }
  if (!request.upcoming) armProduction(j);
  void drain();
  return summary(j);
}

const controllers = new Map();
const budgetTimers = new WeakMap();

function clearProductionTimers(j) {
  const timers = budgetTimers.get(j);
  if (timers) for (const timer of timers) clock.clear(timer);
  budgetTimers.delete(j);
}

function armProduction(j) {
  clearProductionTimers(j);
  const p = j.production, budget = p.budget;
  if (!running.has(j.stage)) return;
  const timers = [];
  const soft = () => {
    if (!running.has(j.stage) || budget.softExceededAt || p.stop) return;
    budget.softExceededAt = clock.now();
    void productionEvent(j,'soft_limit').catch(() => {});
  };
  const hard = () => {
    if (running.has(j.stage)) void requestStop(j,'timeout').catch(() => {});
  };
  const left = productionLeft(budget);
  if (left <= 0) { hard(); return; }
  const untilSoft = budget.softLimitMs - productionUsed(budget);
  if (!budget.softExceededAt && untilSoft < left) {
    if (untilSoft <= 0) soft();
    else timers.push(clock.schedule(soft,untilSoft));
  }
  timers.push(clock.schedule(hard,left));
  budgetTimers.set(j,timers);
}

function watchUnconfirmedStop(j) {
  clock.clear(stopTimers.get(j));
  const budget = j.production.budget;
  const settle = () => {
    clock.clear(remoteWatchers.get(j));
    stopProduction(budget);
    if (!['cancelled','superseded'].includes(j.stage)) {
      j.stage = 'timed_out';
      j.production.status = 'timed_out';
      j.times.timedOut ??= clock.now();
    }
    void productionEvent(j,'hard_limit',{stopState:'unknown'}).catch(() => {});
  };
  const remaining = productionLeft(budget);
  if (remaining <= 0) settle();
  else stopTimers.set(j,clock.schedule(settle,remaining));
}

function trackUnconfirmedStop(j) {
  const p = j.production;
  if (productionLeft(p.budget)>0) startProduction(p.budget);
  watchUnconfirmedStop(j);
}

function restoreRemoteCheckpoint(j) {
  const p = j.production;
  const adapter = authorLifecycle(j.source,p.runIdentity?.adapterId);
  if (p.checkpoint.remoteRun || !adapter?.workMayOutliveHost || !p.activeTurn && p.stop?.state!=='unknown') return;
  p.checkpoint.remoteRun = {route:adapter.route,adapterId:adapter.adapterId,phase:p.activeTurn ?? 'authoring',
    attemptId:j.attemptToken ?? j.attempts.at(-1)?.token,requestId:p.requestId,unitId:p.unitId,
    providerSessionId:p.checkpoint.providerSessionId,providerTurnId:p.checkpoint.providerTurnId,
    submissionState:p.checkpoint.providerTurnId?'confirmed':'possibly_submitted',status:'unknown'};
}

function issuedProviderCalls(j, currentToken) {
  const calls = attempt => {
    if (attempt.providerCalls) return attempt.providerCalls.length-Number(!!attempt.providerCalls.length && !!preflightFailure(attempt));
    const authored = consumesAuthorAttempt(attempt) && Boolean(attempt.sessionId ?? attempt.artifact ?? attempt.patch);
    const reviewed = attempt.token!==currentToken && Boolean(attempt.storyReview?.started);
    return Number(authored)+Number(reviewed);
  };
  return productionLineage(j).flatMap(job=>job.attempts).reduce((sum,attempt)=>sum+calls(attempt),0);
}

function providerCallLimit(j) {
  const {attemptPolicy,budget}=j.production;
  return attemptPolicy?.providerCalls ?? (attemptPolicy?.total ?? (j.request.attemptAllowance ?? 2)*budget.plannedUnits)*2;
}

async function beginProviderTurn(j, token, phase, signal) {
  const p = j.production;
  const measurement = j.attempts.find(attempt=>attempt.token===token);
  if (j.source!=='mock') {
    const usage=authorUsage(j.request.target);
    await usage.ready;
    signal.throwIfAborted();
    const needsReview=phase==='repairing' && p.checkpoint.pendingRepair?.reviewAttemptId;
    if (usage.snapshot(needsReview?2:1).exhausted)
      throw Object.assign(Error(worldQuotaMessage),{budgetExhausted:true});
  }
  const issued = issuedProviderCalls(j,token);
  // Neither exception can grant a writing turn or stack with the other.
  const copyReview = phase==='reviewing' && productionLineage(j).some(job=>job.attempts.some(attempt=>
    attempt.repairAllowance==='review_copy_retry' && (attempt===measurement || attempt.artifact?.sha256 &&
      attempt.artifact.sha256===p.checkpoint.artifact?.sha256)));
  const reread=phase==='reviewing' && measurement.repairAllowance==='interrupted_review' &&
    measurement.kind==='revalidate' && measurement.reviewDraftHash===measurement.storyReview?.draftHash &&
    measurement.reviewDraftHash===p.checkpoint.artifact?.sha256;
  const limit = providerCallLimit(j)+Number(copyReview || reread);
  if (issued>=limit) throw Object.assign(Error('这份草稿已用完原请求的作者调用次数。'),{budgetExhausted:true});
  (measurement.providerCalls ??= []).push({phase,at:clock.now()});
  p.activeTurn = phase;
  authors.reserve?.(signal);
  const adapter = authorLifecycle(j.source,p.runIdentity?.adapterId);
  if (adapter?.workMayOutliveHost)
    p.checkpoint.remoteRun = {route:adapter.route,adapterId:adapter.adapterId,phase,attemptId:token,requestId:p.requestId,
      unitId:p.unitId,providerId:j.request.authorConfig?.providerId,authorFingerprint:j.request.authorConfig?.fingerprint,
      dependencyHash:hashJSON(p.checkpoint.dependencies ?? {}),baseArtifactHash:p.checkpoint.artifact?.sha256 ?? null,
      submissionState:'not_submitted',status:'none'};
  return productionEvent(j,'provider_preparing',{phase});
}

function pendingRemote(j) {
  const run = j.production?.checkpoint.remoteRun;
  return run && run.submissionState!=='not_submitted' && !run.handledAt && run.status!=='stopped';
}

function reportProviderTurn(j, token, phase, stats) {
  const p = j.production, run = p.checkpoint.remoteRun;
  if (!run || run.attemptId!==token || run.phase!==phase || run.handledAt) return;
  const {submissionState,providerRunStatus,providerTurnId,sessionId,cancelReceipt,authorEvent} = stats;
  if (!(submissionState || providerRunStatus || providerTurnId || cancelReceipt || authorEvent==='provider_completed')) return;
  if (submissionState) run.submissionState = submissionState;
  if (sessionId && submissionState) {
    run.providerSessionId = sessionId;
    p.checkpoint.providerSessionId = sessionId;
  }
  if (providerTurnId) {
    run.providerTurnId = providerTurnId;
    p.checkpoint.providerTurnId = providerTurnId;
  }
  if (providerRunStatus || authorEvent==='provider_completed') run.status = providerRunStatus ?? 'completed';
  if (cancelReceipt) run.stopReceipt = {...cancelReceipt,at:clock.now()};
  if (stats.runIdentity) run.identity = stats.runIdentity;
  return productionEvent(j,'provider_run',{phase,attemptId:token,providerSessionId:run.providerSessionId,
    providerTurnId:run.providerTurnId,submissionState:run.submissionState,providerStatus:run.status});
}

function markProviderHandled(j, token, phase) {
  const run = j.production.checkpoint.remoteRun;
  if (run?.attemptId===token && run.phase===phase) run.handledAt = clock.now();
}

function reportReconcileError(error) {
  console.error('作者状态无法保存。',safeFailure(error));
}

async function resumeRecovered(branch) {
  const jobs = branch ? [...(automatic.get(key(branch.target)) ?? []),byTarget.get(key(branch.target))].filter(Boolean) : jobsById.values();
  for (const j of jobs) {
    if(j.request.upcoming) continue;
    const p = j.production;
    if (!p?.checkpoint.recoveredOutput || !['restart','connection_lost'].includes(p.stop?.reason) ||
        !canResume(j) || changedConnection(j) || productionLeft(p.budget)<=0) continue;
    if (j.request.planningFacts && !observationsFor(j.request.target)?.fresh()) continue;
    await resumeJourney({...j.request.target,jobId:j.id});
  }
}

async function checkRemoteRun(j, stop) {
  const p = j.production, run = p.checkpoint.remoteRun;
  if (!run || p.stop?.state!=='unknown') return;
  let outcome;
  try {
    outcome = await reconcileAuthorRun(generationDirectory(j),j.request.authorConfig,run,{signal:AbortSignal.timeout(5000),stop});
    delete run.queryError;
  } catch (error) {
    outcome = {state:'unknown'};
    run.queryError = safeFailure(error);
  }
  run.checkedAt = clock.now();
  const {state,providerStatus,providerSessionResumable,text} = outcome;
  run.status = state==='completed' && (!text || Buffer.byteLength(text)>1024*1024) ? 'output_unavailable' :
    outcome.waitingApproval ? 'waiting_approval' : state;
  run.providerStatus = providerStatus ?? null;
  if (run.status==='completed' || run.status==='stopped') {
    if (run.status==='completed') {
      const token = run.attemptId && /^[a-f0-9-]+$/.test(run.attemptId) ? run.attemptId : randomUUID();
      const artifact = await saveArtifact(generationDirectory(j),'attempt-'+token+'/recovered-'+randomUUID()+'.txt',text,
        {jobId:j.id,kind:'recovered',at:clock.now(),phase:run.phase,providerTurnId:run.providerTurnId,
          dependencyHash:run.dependencyHash,baseArtifactHash:run.baseArtifactHash});
      run.artifact = artifact;
      if (!controlInvalidates(j) && j.stage!=='superseded' && p.stop.reason!=='cancel') p.checkpoint.recoveredOutput = artifact;
    }
    run.handledAt = clock.now();
    run.stopReceipt = {state:run.status,at:run.handledAt,providerSessionResumable};
    Object.assign(p.stop,{state:'confirmed_stopped',settledAt:run.handledAt,providerSessionResumable});
    if (controlInvalidates(j) || p.stop.reason==='cancel') j.stage = 'cancelled';
    else if (j.stage!=='superseded') j.stage = p.stop.reason==='pause'?'suspended':
      p.stop.reason==='timeout' || productionLeft(p.budget)<=0?'timed_out':'interrupted';
    p.status = j.stage;
    stopProduction(p.budget);
    clock.clear(stopTimers.get(j));
    p.checkpoint.updatedAt = clock.now();
    if (run.artifact) p.checkpoint.lastOutputKind = 'recovered';
  }
  await productionEvent(j,'provider_reconciled',{providerSessionId:run.providerSessionId,providerTurnId:run.providerTurnId,
    providerStatus:run.status,stopRequested:stop,artifactHash:run.artifact?.sha256,
    stopReason:p.stop.reason,stopState:p.stop.state,attemptId:run.attemptId});
  if (run.status==='running' || run.status==='waiting_approval') {
    if (productionLeft(p.budget)>0) remoteWatchers.set(j,clock.schedule(()=>void reconcileRemote(j).catch(reportReconcileError),2500));
  } else if (p.checkpoint.recoveredOutput) await resumeRecovered(observationsFor(j.request.target));
}

async function reconcileRemote(j, stop=false) {
  const current = remoteQueries.get(j);
  if (current) {
    await current;
    if (!stop || j.production.stop?.state!=='unknown') return;
    return reconcileRemote(j,true);
  }
  clock.clear(remoteWatchers.get(j));
  const pending = checkRemoteRun(j,stop);
  remoteQueries.set(j,pending);
  try { await pending; } finally { remoteQueries.delete(j); }
}

async function finishStop(j, receipt) {
  const p = j.production, stop = p.stop;
  if (!stop || stop.state !== 'requested') return;
  const localOnly = j.request.authorConfig?.route==='host';
  const confirmed = !localOnly && receipt?.state === 'confirmed_stopped';
  stop.state = localOnly ? 'local_delivery_revoked' : confirmed ? 'confirmed_stopped' : 'unknown';
  if (localOnly) {
    stop.providerStopped = null;
    p.hostActivity = 'revoked';
  }
  const settled = confirmed || localOnly;
  if(confirmed && receipt.notSubmitted){
    const attempt=j.attempts.find(a=>a.token===j.attemptToken);
    const slot=attempt?.providerCalls?.at(-1);
    if(slot && slot.phase===stop.phase)slot.notSubmitted=true;
    stop.notSubmitted=true;
  }
  stop.settledAt = clock.now();
  stop.providerSessionResumable = receipt?.providerSessionResumable ?? null;
  const run = p.checkpoint.remoteRun;
  if (confirmed && run && !run.handledAt && run.submissionState!=='not_submitted') {
    run.status = 'stopped';
    run.handledAt = stop.settledAt;
    run.stopReceipt = {...receipt,at:stop.settledAt};
  }
  // A fork may retire a disposable background observation, never a player's route.
  // Keep its trigger available to the old branch, not a suspended duplicate task.
  if (stop.reason==='fork' && j.request.activity && !j.request.upcoming && !j.request.journey?.intentEventId) j.stage='cancelled';
  else if (['pause','sync_offline','fork'].includes(stop.reason)) j.stage = settled ? 'suspended' : 'interrupted';
  else if (stop.reason === 'restart') j.stage = 'interrupted';
  else if (stop.reason === 'timeout') j.stage = 'timed_out';
  else j.stage = 'cancelled';
  p.status = j.stage;
  if (settled || stop.reason === 'timeout') stopProduction(p.budget);
  clearProductionTimers(j);
  if (!settled && stop.reason !== 'timeout') watchUnconfirmedStop(j);
  p.checkpoint.updatedAt = clock.now();
  await productionEvent(j,'stopped',{stopState:stop.state,reason:stop.reason,...(stop.notSubmitted&&{notSubmitted:true})});
}

async function requestStop(j, reason) {
  const p = j.production, ctl = controllers.get(j.id);
  if (p.stop?.state === 'requested') {
    if (reason !== 'pause') {
      p.stop.reason = reason;
      if (reason === 'timeout') j.times.timedOut ??= clock.now();
      await productionEvent(j,'stop_reason_changed',{reason});
    }
    return checkStop.get(j)?.promise;
  }
  if (!running.has(j.stage)) return;
  p.stop = {reason,state:'requested',at:clock.now(),authorWorkPending:!!p.activeTurn,phase:p.activeTurn};
  if (reason === 'timeout') j.times.timedOut = clock.now();
  else if (!['pause','sync_offline','fork'].includes(reason)) {
    j.times.cancelled = clock.now();
    j.withdrawOnPublication = true;
  }
  p.status = ['pause','sync_offline','fork'].includes(reason) ? 'suspend_requested' : reason === 'timeout' ? 'timed_out' : 'cancelled';
  const pending = Promise.withResolvers();
  // A control request may be overtaken by another request. All waiters see the same receipt.
  void pending.promise.catch(() => {});
  checkStop.set(j,pending);
  const written = productionEvent(j,reason==='pause'?'suspend_requested':reason==='timeout'?'hard_limit':'cancel_requested');
  if (ctl) ctl.abort(Object.assign(Error(reason === 'timeout' ? '制作时间不足，未自动加时。' :
    reason === 'pause' ? '玩家申请保留草稿并暂停。' : reason==='sync_offline'?'等待游戏同步过久，已挂起。':'这次请求已结束。'),
    {stopReason:reason,resume:['cancel','redirect'].includes(reason)?null:{
      step:p.lastMilestone?.id??'start',draftRevision:p.checkpoint.artifact?.draftRevision??null,
      remainingMs:productionLeft(p.budget),needsExtension:!!p.budget.reserveForReviewMs||productionLeft(p.budget)===0}}));
  else {
    try {
      await written;
      await finishStop(j,{state:'confirmed_stopped',providerSessionResumable:null});
      pending.resolve();
    } catch(error) { pending.reject(error); }
    return pending.promise;
  }
  await written;
  return pending.promise;
}

const transportStates = {
  waiting_auth:'waiting_auth',waiting_approval:'waiting_approval',waiting_provider:'waiting_provider',
  retry_scheduled:'provider_retry'
};
const authorTimeFields = ['dispatched','spawned','firstEvent','turnSubmitted','turnStarted','firstDelta','draftWritten','turnCompleted'];

function authorProgress(j, measurement, valid, stats, phase, token=measurement.token) {
  if (!valid()) return reportProviderTurn(j,token,phase,stats);
  const {model,usage,reconnects,sessionId,sessionTurn,proposalKind,authorEvent,runIdentity,providerTurnId,providerResume} = stats;
  const before = j.production.status, at = clock.now();
  if (stats.hostActivity) {
    j.production.hostActivity = stats.hostActivity;
    if (stats.hostActivity==='claimed' || stats.hostActivity==='delivered') j.production.hostLastReportAt = at;
  }
  if (proposalKind && phase==='authoring') {
    const kind = proposalKind === 'mechanic' ? 'code' : 'content';
    if (kind !== j.budgetKind) {
      j.budgetKind = kind;
      useProductionKind(j.production.budget,kind);
      updateDeadline(j);
      armProduction(j);
      if (!valid()) return;
    }
  }
  if (model) j.model = model;
  if (sessionId) {
    Object.assign(measurement,{sessionId,sessionTurn});
    j.production.checkpoint.providerSessionId = sessionId;
  }
  if (providerTurnId) {
    measurement.providerTurnId = providerTurnId;
    j.production.checkpoint.providerTurnId = providerTurnId;
  }
  if (providerResume) measurement.providerResume = providerResume;
  if (runIdentity) j.production.runIdentity = {...j.production.runIdentity,...runIdentity};
  if (runIdentity) measurement.runIdentity = {...measurement.runIdentity,...runIdentity};
  if (usage) measurement.usage = usage;
  if (reconnects !== undefined) measurement.reconnects = reconnects;
  for (const field of authorTimeFields) if (Number.isFinite(stats[field])) {
    measurement[field] = stats[field];
    if (phase!=='reviewing') j.times[field] = stats[field];
  }
  if (authorEvent || stats.firstEvent || stats.turnStarted || stats.firstDelta || stats.turnCompleted)
    j.production.lastTransportEventAt = at;
  if (['accepted','activity','provider_completed'].includes(authorEvent) || stats.turnStarted || stats.firstDelta)
    j.production.lastAuthorActivityAt = at;
  if (transportStates[authorEvent]) j.production.status = transportStates[authorEvent];
  else if (['activity','accepted','provider_completed'].includes(authorEvent) || stats.turnStarted)
    j.production.status = phase;
  const durable = reportProviderTurn(j,token,phase,stats);
  if (before !== j.production.status || usage || runIdentity || proposalKind || stats.hostActivity ||
      (authorEvent || stats.firstDelta) && (!measurement.lastJournalAt || at-measurement.lastJournalAt >= 2000)) {
    measurement.lastJournalAt = at;
    void productionEvent(j,'author_state',{authorEvent:authorEvent ?? null,status:j.production.status,phase,
      ...(stats.hostActivity && {hostActivity:stats.hostActivity}),...(runIdentity && {runIdentity})}).catch(() => {});
  }
  return durable;
}

function artifactDirectory(j, artifact) {
  if (!artifact.jobId || artifact.jobId === j.id) return generationDirectory(j);
  const previous = jobsById.get(artifact.jobId);
  if (!previous || previous.production?.requestId !== j.production.requestId) throw Error('草稿不属于这次制作。');
  return generationDirectory(previous);
}
const loadArtifact = (j, artifact) => readArtifact(artifactDirectory(j,artifact),artifact);

async function captureArtifact(j, measurement, signal, info) {
  const {kind,text,complete,internal,parentHash,outputKind=kind,promote=true,verifyBeforePromotion=false} = info;
  if (!['partial','draft','patch','merged'].includes(kind) || typeof text !== 'string' || text.length === 0) return;
  if (j.attemptToken !== measurement.token || signal.aborted && kind !== 'partial') {
    if (!measurement.lateArtifact) {
      measurement.lateArtifact = true;
      await productionEvent(j,'late_artifact_ignored',{attemptId:measurement.token,artifactKind:kind});
    }
    return;
  }
  const p = j.production, checkpoint = p.checkpoint, capturedAt = clock.now();
  const prefix = 'attempt-'+measurement.token+'/';
  const parsed = complete && kind !== 'partial' ? parseJSON(text) : {valid:false};
  let artifact;
  if (!parsed.valid) {
    artifact = await saveArtifact(generationDirectory(j),prefix+'partial-'+randomUUID()+'.txt',text,{
      jobId:j.id,at:capturedAt,complete:false,kind:'partial',outputKind,syntaxError:parsed.error ?? null});
    checkpoint.partialArtifact = artifact;
    checkpoint.lastOutputKind = 'partial';
  } else if (kind === 'patch') {
    artifact = await saveArtifact(generationDirectory(j),prefix+'patch-'+randomUUID()+'.json',text,{
      jobId:j.id,at:capturedAt,complete:true,kind,parentArtifactHash:parentHash ?? parsed.value?.baseDraftHash ?? checkpoint.artifact?.sha256});
    measurement.patch = artifact;
    const pending=checkpoint.pendingRepair;
    if(pending?.kind==='design_replan' && pending.grant?.format==='branch_action_v1' && !pending.revisedArtifact)
      pending.branchPatch=artifact;
  } else {
    const draftRevision = ++p.draftRevision;
    const name = (kind === 'merged' ? 'merged-draft-' : 'draft-')+draftRevision+'.json';
    artifact = await saveArtifact(generationDirectory(j),prefix+name,text,{
      jobId:j.id,at:capturedAt,complete:true,kind,draftRevision,internal:!!internal,
      parentArtifactHash:parentHash ?? checkpoint.artifact?.sha256});
    if (verifyBeforePromotion) checkpoint.pendingRepair.mergedArtifact = artifact;
    else if (kind==='draft' && checkpoint.pendingRepair?.kind==='design_replan') checkpoint.pendingRepair.revisedArtifact = artifact;
    else if (promote && !(kind==='draft' && checkpoint.pendingRepair?.kind==='full')) checkpoint.artifact = artifact;
    measurement.artifact = artifact;
    if (promote) checkpoint.lastOutputKind = kind;
  }
  j.times.firstArtifact ??= capturedAt;
  checkpoint.updatedAt = capturedAt;
  await productionEvent(j,artifact.kind === 'partial'?'partial_saved':artifact.kind === 'patch'?'patch_saved':'draft_saved',
    {artifactHash:artifact.sha256,draftRevision:artifact.draftRevision,parentArtifactHash:artifact.parentArtifactHash});
  return artifact;
}

function parseJSON(text) {
  try { return {valid:true,value:JSON.parse(text)}; }
  catch (error) { return {valid:false,error:String(error.message).slice(0,220)}; }
}

const diagnostic = (error,code='validation') => ({
  code,pointer:error.pointer ?? '',message:safeFailure(error)
});
const safeFailure = error => String(error.message ?? error).replace(/(?:sk-|Bearer\s+)[\w.-]+/giu,'[凭证]').slice(0,450);

async function validationRecord(j, measurement, errors, details = {}) {
  const p = j.production, baseArtifactHash = p.checkpoint.artifact?.sha256 ?? null;
  const record = {schemaVersion:draftSchemaVersion,baseArtifactHash,dependencies:p.checkpoint.dependencies,
    checks:p.checks,errors,...details};
  const result = await saveArtifact(generationDirectory(j),'attempt-'+measurement.token+'/validation-'+randomUUID()+'.json',
    JSON.stringify(record,null,2),{jobId:j.id,kind:'validation',complete:true,at:clock.now()});
  p.checkpoint.updatedAt = result.at;
  p.checkpoint.validation = result;
  p.checkpoint.errors = errors;
  measurement.validation = result;
  await productionEvent(j,'validation_result',{artifactHash:baseArtifactHash,validationHash:result.sha256,
    errorPaths:errors.map(error=>error.pointer)});
}

function normalizeDraft(j, raw, artifact) {
  return artifact.internal ? raw : author.parseDestinationDraft(j.request,raw);
}

async function mergedDraft(j, measurement, signal, artifact, raw, verifyBeforePromotion = false) {
  const merged = await captureArtifact(j,measurement,signal,{kind:'merged',text:JSON.stringify(raw,null,2),complete:true,
    internal:artifact.internal,parentHash:artifact.sha256,promote:!verifyBeforePromotion,verifyBeforePromotion});
  signal.throwIfAborted();
  if (!merged) throw Error('修订属于已结束的一次尝试。');
  if (!verifyBeforePromotion) delete j.production.checkpoint.pendingRepair;
  return normalizeDraft(j,raw,merged);
}

function replanConstraints(j) {
  const p = j.production;
  return hashJSON({requestId:p.requestId,unitId:p.unitId,intentRevision:p.intentRevision,scope:p.scope,
    dependencies:p.checkpoint.dependencies,approvedUnits:p.budget.settledUnits});
}

function basisIssueFor(j, raw, branch = observationsFor(j.request.target)) {
  const r = j.request;
  const declared = raw?.proposal?.causes ?? raw?.authorBasis?.causes;
  const roots = Array.isArray(declared) ? declared : [r.triggerEventId].filter(Boolean);
  return activityBasisIssue(raw,r,new Set(branch ? observedCauses(branch,roots) : []));
}

const localBasisRepair = pending => pending?.kind==='patch' && pending.basisGrant &&
  pending.errors[0]?.repair?.candidateReferences?.length===1;

function selectRepair(j, base, raw, issues, report) {
  const invalidBasis = issues.find(issue=>issue.code==='invalid_basis_index');
  if (invalidBasis) {
    const errors = [invalidBasis], paths = repairablePaths(errors,raw);
    j.production.checkpoint.pendingRepair = {kind:paths.length?'patch':'basis_unbound',baseDraftHash:base.sha256,paths,errors,report,
      ...(paths.length && {basisGrant:basisRepairIdentity(j,base)})};
    return;
  }
  const issue = issues.find(issue=>issue.designScope);
  const scope = issue && !base.internal && designReplanScope(raw,issue);
  if (scope) {
    const p = j.production;
    const local=issues.length===1 && j.source!=='mock' && j.request.deliveryScope==='complete_scene' &&
      branchAction(raw,{scope,reasonCode:issue.code});
    p.checkpoint.pendingRepair = {kind:'design_replan',baseDraftHash:base.sha256,errors:issues,report,
      grant:{mode:'design_replan',requestId:p.requestId,unitId:p.unitId,parentArtifactHash:base.sha256,
        ...(local && {format:'branch_action_v1'}),
        intentRevision:p.intentRevision,reasonCode:issue.code,scope,constraintsSnapshotHash:replanConstraints(j)}};
    return;
  }
  const paths = repairablePaths(issues,raw);
  const kind=paths.length?'patch':issues.some(issue=>issue.code==='chapter_end_binding')?'chapter_end_unbound':'full';
  j.production.checkpoint.pendingRepair = {kind,baseDraftHash:base.sha256,paths,errors:issues,report};
}

function selectFixtureCopyRepair(j, base, raw, reviews) {
  const errors = base && !base.internal ? fixtureCopyDiagnostics(raw,reviews) : [];
  if (!errors.length) return;
  const report = '将指出的物件固定名称与说明改成所有机械状态下都成立的文字。游戏会自行显示当前状态。';
  selectRepair(j,base,raw,errors,report);
  return {errors,report};
}

function checkReplanGrant(j, pending, base) {
  const p = j.production, grant = pending.grant;
  if (!grant || grant.requestId!==p.requestId || grant.unitId!==p.unitId || grant.intentRevision!==p.intentRevision ||
      grant.parentArtifactHash!==base?.sha256 || grant.constraintsSnapshotHash!==replanConstraints(j) ||
      p.budget.settledUnits.some(unit=>unit.unitId===p.unitId) || controlInvalidates(j))
    throw Error('这次设计重拟对应的草稿、玩家意图或世界条件已改变。');
}

async function finishBranch(j,pending,base,measurement,signal) {
  checkReplanGrant(j,pending,base);
  const patch=pending.branchPatch;
  if(!patch?.complete || patch.kind!=='patch' || patch.parentArtifactHash!==base.sha256)
    throw Error('局部分支所依据的原稿已更新。');
  const [raw,note]=await Promise.all([loadArtifact(j,base),loadArtifact(j,patch)]);
  signal.throwIfAborted();
  checkReplanGrant(j,pending,base);
  const draft=stitchBranch(JSON.parse(raw),pending.grant,JSON.parse(note));
  measurement.patch=patch;
  await captureArtifact(j,measurement,signal,{kind:'draft',text:JSON.stringify(draft),complete:true,parentHash:base.sha256});
  return validateReplanDraft(j,pending,base,measurement.artifact,signal);
}

async function validateReplanDraft(j, pending, base, revised, signal) {
  checkReplanGrant(j,pending,base);
  if (revised.parentArtifactHash!==base.sha256) throw Error('重拟稿对应另一份原稿。');
  const [before,after] = (await Promise.all([loadArtifact(j,base),loadArtifact(j,revised)])).map(text=>JSON.parse(text));
  signal.throwIfAborted();
  const draft = normalizeDraft(j,after,revised);
  assertDesignReplan(before,after,pending.grant);
  return draft;
}

function storedReviewAttempt(j,pending,base) {
  if(j.source==='mock' || pending.baseDraftHash!==base.sha256 || !pending.errors?.length) return;
  for(const job of productionLineage(j)) {
    const attempt=job.attempts.findLast(attempt=>{
      const checked=attempt.storyReview, issues=checked?.issues;
      return (checked?.draftHash ?? attempt.artifact?.sha256)===base.sha256 && checked?.ended && issues?.length===pending.errors.length &&
        issues.every(({kind,path,fix},i)=>{
          const error=pending.errors[i];
          return kind===error.code && (path ?? '')===error.pointer && fix===error.message;
        });
    });
    if(attempt) return attempt;
  }
}

function reviewCopyPatch(j,base,raw,attempt) {
  if (!base || !attempt?.storyReview?.ended ||
      (attempt.storyReview.draftHash ?? attempt.artifact?.sha256)!==base.sha256) return;
  const firstReview = productionLineage(j).reverse().filter(job=>job.production.unitId===j.production.unitId)
    .flatMap(job=>job.attempts).find(attempt=>attempt.storyReview?.ended);
  const issues=attempt.storyReview.issues;
  const coastal=registeredCoast(j.request);
  const compact=coastal || raw?.proposal?.content?.playbook;
  const copy=coastal?reviewedCoastCopyPatch(j.request,raw,issues):
    compact?reviewedPlaybookCopyPatch(j.request,raw,issues):reviewedStoryCopyPatch(raw,issues);
  if (!copy) return;
  const corrected=copy.replacements??issues.map(i=>i.replacement);
  if (corrected.length===copy.errors.length && corrected.every((line,i)=>line && line!==copy.errors[i].oldValue)) {
    const operations=copy.errors.map(({pointer,oldValue},i)=>({
      op:'replace',path:pointer,oldValue,value:corrected[i]
    }));
    const patch={baseDraftHash:base.sha256,operations};
    try {
      const draft=applyDraftPatch(base,raw,patch,copy.paths,copy.errors);
      if(compact) assertBoundedRevision(raw,draft);
      else assertReviewedStoryRevision(raw,draft,issues);
      assertPlayerText(collectPlayerText(compact?normalizeDraft(j,draft,base):draft.proposal?.content ?? draft));
      if (!draftDiagnostics(author.destinationSchema(j.request),draft,j.request.activity?.world).length)
        return {...copy,patch};
    } catch { /* An invalid proposed edit stays an issue for the writer. */ }
  }
  if (compact || issues.some(issue=>issue.path==='possibility' || ['unbound_promise','fixture_conflict'].includes(issue.kind))) return;
  if (attempt===firstReview && (attempt.artifact?.kind==='merged' || issues.every(issue=>issue.path))) return copy;
}

function selectReviewCopyRepair(j,base,raw,attempt,report) {
  const copy = reviewCopyPatch(j,base,raw,attempt);
  if (!copy) return false;
  j.production.checkpoint.pendingRepair={kind:'patch',baseDraftHash:base.sha256,reviewAttemptId:attempt.token,
    paths:copy.paths,errors:copy.errors,report,...(copy.patch && {inline:true}),...(copy.sharedLine&&{sharedLine:true})};
  return true;
}

// A structural replan may pass all gameplay checks and still contain a single
// wrong line. The reviewer can supply text, never a second structural edit.
// Check both the replan grant and the narrower copy grant, including on reload.
async function retainReplanCorrection(j,attempt,report) {
  const c=j.production.checkpoint, pending=c.pendingRepair, draft=pending?.revisedArtifact;
  if(pending?.kind!=='design_replan' || !draft?.complete || draft.internal || c.recoveredOutput ||
      !c.artifact?.complete || c.artifact.sha256!==pending.baseDraftHash ||
      draft.parentArtifactHash!==c.artifact.sha256 || draft.sha256!==attempt.artifact?.sha256 ||
      draft.sha256!==attempt.storyReview?.draftHash || !attempt.storyReview.ended ||
      !attempt.storyReview.issues?.length || issuedProviderCalls(j)>=providerCallLimit(j) ||
      knownAuthorUsage(j.request.target)?.exhausted) return false;
  try {
    checkReplanGrant(j,pending,c.artifact);
    const [before,after]=await Promise.all([c.artifact,draft].map(async a=>JSON.parse(await loadArtifact(j,a))));
    assertDesignReplan(before,after,pending.grant);
    const copy=reviewCopyPatch(j,draft,after,attempt);
    if(!copy?.patch) return false;
    const fixed=applyDraftPatch(draft,after,copy.patch,copy.paths,copy.errors);
    assertDesignReplan(before,fixed,pending.grant);
    checkReplanGrant(j,pending,c.artifact);
    c.pendingRepair={kind:'patch',baseDraftHash:draft.sha256,reviewAttemptId:attempt.token,
      paths:copy.paths,errors:copy.errors,report,inline:true};
    c.artifact=draft;
    c.lastOutputKind='draft';
    return true;
  } catch {
    // Changed drafts, invalid fixes and edits outside the grant remain rejected.
    return false;
  }
}

async function validateDraftShape(j, measurement, signal, artifact, shape, parsed) {
  const raw = artifact.internal && parsed || JSON.parse(await loadArtifact(j,artifact));
  const errors = await timedJourneyStage(j,'validate_draft_shape',{draftHash:artifact.sha256},signal,()=>
    checkDraftShape(j,raw,artifact,shape,parsed),result=>({issueCodes:result.map(issue=>issue.code)}));
  const [basisIssue] = errors;
  if (basisIssue?.code==='invalid_basis_index') {
    selectRepair(j,artifact,raw,errors,basisIssue.message);
    await validationRecord(j,measurement,errors);
    throw Object.assign(Error(basisIssue.message),{draftDiagnosed:true});
  }
  if (artifact.internal) return raw;
  if (!errors.length) return parsed ?? normalizeDraft(j,raw,artifact);
  await validationRecord(j,measurement,errors);
  const local = momentTargetPatch(artifact,raw,shape,j.request.activity?.world);
  if (local) {
    j.production.status = 'repairing';
    await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(local.patch,null,2),complete:true});
    await productionEvent(j,'local_repair',{allowedPatchPaths:local.paths,baseArtifactHash:artifact.sha256});
    return mergedDraft(j,measurement,signal,artifact,local.merged);
  }
  const paths = repairablePaths(errors,raw);
  const report = errors.map(error=>(error.pointer || '/')+' '+error.message).join(' ').slice(0,2400);
  j.production.checkpoint.pendingRepair = oversizeSubmission(artifact,raw,errors) ??
    {kind:paths.length?'patch':'full',baseDraftHash:artifact.sha256,paths,errors,report};
  const error = Error(report || '候选数据格式错误。');
  error.draftDiagnosed = true;
  throw error;
}

function checkDraftShape(j,raw,artifact,shape,parsed) {
  const errors = artifact.internal ? [] : parsed ? draftNextDiagnostics(raw) : draftDiagnostics(shape,raw,j.request.activity?.world);
  const basisIssue = basisIssueFor(j,raw);
  return basisIssue && errors.every(issue=>issue.pointer===basisIssue.pointer) ? [basisIssue] : errors;
}

function textRevisionRaw(raw, draft) {
  if (!raw.proposal?.content) return draft;
  const {authorBasis,_mechanic,...content} = draft;
  return {...raw,proposal:{...raw.proposal,content}};
}

// Only an actual wait on stale world confirmation may freeze the production
// clock. An active or remotely unconfirmed author is never given free time.
async function waitForConfirmedWorld(j,branch,signal) {
  const p=j.production, b=p.budget, previous=p.status;
  let timer, since, saving;
  try {
    await branch.waitForCurrent(signal,()=>{
      if(p.activeTurn || pendingRemote(j) || p.stop || b.chargedSince==null || !productionLeft(b)) return;
      clearProductionTimers(j);
      stopProduction(b);
      updateDeadline(j);
      since=clock.monotonic();
      b.syncSince=clock.now();
      p.status='waiting_for_sync';
      saving=productionEvent(j,'sync_started');
      void saving.catch(reportReconcileError);
      timer=clock.schedule(()=>void requestStop(j,'sync_offline').catch(reportReconcileError),180_000);
    });
  } finally {
    if(since!==undefined) {
      clock.clear(timer);
      const elapsed=Math.max(0,Math.round(clock.monotonic()-since));
      b.pureSyncMs=(b.pureSyncMs??0)+elapsed;
      delete b.syncSince;
      if(!signal.aborted && !p.stop && running.has(j.stage)) {
        p.status=previous;
        startProduction(b);
        updateDeadline(j);
        armProduction(j);
      }
      await saving;
      await productionEvent(j,'sync_finished',{pureSyncMs:elapsed});
    }
  }
  signal.throwIfAborted();
}

async function checkBasisRepair(j, pending, base, raw, signal) {
  const branch = observationsFor(j.request.target), p = j.production;
  if (branch && j.request.planningFacts) await waitForConfirmedWorld(j,branch,signal);
  signal.throwIfAborted();
  ensureCurrent(j,branch);
  const current = basisIssueFor(j,raw,branch);
  if (p.checkpoint.artifact !== base || p.checkpoint.pendingRepair !== pending ||
      hashJSON(pending.basisGrant)!==hashJSON(basisRepairIdentity(j,base)) ||
      !current?.repair || hashJSON(current)!==hashJSON(pending.errors[0])) {
    pending.kind = 'basis_unbound';
    throw Object.assign(Error('行动索引修稿对应的原稿、玩家意图或可用行动已改变。'),
      {code:'stale_basis_repair',pointer:pending.paths[0]});
  }
  return current;
}

async function acceptBasisRepair(j, measurement, signal, shape, pending, base, patch) {
  const raw = JSON.parse(await loadArtifact(j,base));
  const issue = await checkBasisRepair(j,pending,base,raw,signal);
  const revised = applyDraftPatch(base,raw,patch,pending.paths,[issue]);
  const draft = await timedJourneyStage(j,'validate_draft_shape',{draftHash:base.sha256,kind:'basis_patch'},signal,()=>{
    const errors = checkDraftShape(j,revised,base,shape);
    if (errors.length) throw Error('行动索引修复没有通过草稿结构检查。');
    return normalizeDraft(j,revised,base);
  });
  const artifact = await captureArtifact(j,measurement,signal,{kind:'merged',text:JSON.stringify(revised,null,2),complete:true,
    internal:base.internal,parentHash:base.sha256,promote:false});
  await checkBasisRepair(j,pending,base,raw,signal);
  if (!artifact) throw Error('行动索引修稿属于已结束的一次尝试。');
  const p = j.production, selected = issue.repair.candidateReferences.find(ref=>ref.value===draft.basisIndex);
  p.checkpoint.artifact = artifact;
  p.checkpoint.lastOutputKind = 'merged';
  delete p.checkpoint.pendingRepair;
  const details = {normalization:measurement.kind==='local_basis'?'basis_index':null,allowedPatchPaths:pending.paths,
    parentAttemptId:measurement.parentAttemptId,baseArtifactHash:base.sha256,artifactHash:artifact.sha256,
    factsHash:pending.basisGrant.factsHash,oldValue:issue.oldValue,value:selected.value,eventId:selected.eventId,
    productionBudgetUsedMs:productionUsed(p.budget)};
  measurement.basisRepair = details;
  await productionEvent(j,details.normalization?'local_repair':'basis_patch_accepted',details);
  return draft;
}

async function acquireDraft(j, dir, measurement, signal, valid, shape, useSaved, exitRevision) {
  const checkpoint = j.production.checkpoint;
  const retained = checkpoint.recoveredOutput, recovered = retained && retained.phase!=='reviewing' && retained.phase!=='review' ? retained : null;
  const pending = checkpoint.pendingRepair;
  const saved = savedDraft(checkpoint);
  if (exitRevision && !retained) {
    const base = checkpoint.artifact, raw = JSON.parse(await loadArtifact(j,base));
    const archived = await loadArtifact(j,exitRevision).then(parseJSON,()=>({valid:false}));
    const local = archived.valid && chapterEndPatchFromRevision(base,raw,archived.value);
    if (local?.errors[0]?.code==='voluntary_exit_failure_conflict' &&
        !draftDiagnostics(shape,archived.value,j.request.activity?.world).length) {
      signal.throwIfAborted();
      checkpoint.pendingRepair={kind:'patch',baseDraftHash:base.sha256,paths:local.paths,errors:local.errors,report:local.errors[0].message};
      await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(local.patch,null,2),complete:true});
      await productionEvent(j,'local_repair',{allowedPatchPaths:local.paths,baseArtifactHash:base.sha256,reusedArtifactHash:exitRevision.sha256});
      return mergedDraft(j,measurement,signal,base,archived.value,true);
    }
    if (!saved) throw Error('已保存的修稿超出原稿允许的改动范围。');
  }
  if (useSaved && saved && !recovered) {
    if (pending?.kind==='design_replan') {
      if(saved===pending.branchPatch)return finishBranch(j,pending,checkpoint.artifact,measurement,signal);
      measurement.artifact = saved;
      return validateReplanDraft(j,pending,checkpoint.artifact,saved,signal);
    }
    if (pending?.mergedArtifact === saved) measurement.artifact = saved;
    const opening=checkpoint.openingPassageRecovery;
    if (opening) {
      if (opening.baseArtifactHash!==saved.sha256) throw Error('已保存的首站原稿已改变。');
      measurement.parentAttemptId=opening.parentAttemptId;
      measurement.parentArtifactHash=opening.baseArtifactHash;
    }
    return validateDraftShape(j,measurement,signal,saved,shape);
  }
  const base = pending && checkpoint.artifact;
  if (pending?.baseDraftHash && pending.baseDraftHash !== base?.sha256) throw Error('修稿对应的原稿已更新。');
  const raw = base ? JSON.parse(await loadArtifact(j,base)) : null;
  if (pending?.basisGrant) {
    measurement.parentAttemptId = base.path.split('/')[0].slice('attempt-'.length);
    measurement.parentArtifactHash = base.sha256;
    const issue = await checkBasisRepair(j,pending,base,raw,signal);
    if (localBasisRepair(pending)) {
      j.production.status = 'repairing';
      await productionEvent(j,'repairing',{baseArtifactHash:base.sha256,parentAttemptId:measurement.parentAttemptId,local:true});
      const patch = {baseDraftHash:base.sha256,operations:[{op:'replace',path:issue.pointer,
        oldValue:issue.oldValue,value:issue.repair.candidateReferences[0].value}]};
      await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(patch,null,2),complete:true,parentHash:base.sha256});
      return acceptBasisRepair(j,measurement,signal,shape,pending,base,patch);
    }
  }
  const inputs = {authorConfig:j.request.authorConfig,attemptId:measurement.token,
    providerSessionId:checkpoint.providerSessionId,
    capture:info=>captureArtifact(j,measurement,signal,info)};
  if (recovered) inputs.recoveredText = await loadArtifact(j,recovered);
  const partial = checkpoint.partialArtifact;
  if (!raw && partial && partial.outputKind !== 'patch') inputs.partial = await loadArtifact(j,partial);
  let textRepair;
  if (pending?.kind === 'text' && base) textRepair = {draft:normalizeDraft(j,raw,base),paths:pending.paths};
  let reviewCopy;
  if (pending?.reviewAttemptId) {
    const reviewed = productionLineage(j).flatMap(job=>job.attempts).find(attempt=>attempt.token===pending.reviewAttemptId);
    reviewCopy = reviewCopyPatch(j,base,raw,reviewed);
    if (!reviewCopy || hashJSON(reviewCopy.errors)!==hashJSON(pending.errors) || hashJSON(reviewCopy.paths)!==hashJSON(pending.paths))
      throw Error('保存的审读意见与原稿不符。');
    if (measurement.kind==='local_copy') {
      const patch=reviewCopy.patch;
      if (!patch || !pending.inline || recovered) throw Error('待复核的原文已改变。');
      const revised=applyDraftPatch(base,raw,patch,pending.paths,reviewCopy.errors);
      measurement.copyFields=patch.operations.map(op=>op.path);
      await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(patch),complete:true,parentHash:base.sha256});
      await productionEvent(j,'local_repair',{baseArtifactHash:base.sha256,reviewAttemptId:reviewed.token,
        allowedPatchPaths:measurement.copyFields});
      return mergedDraft(j,measurement,signal,base,revised,true);
    }
  }
  const fixtureCopy = pending?.kind==='patch' && pending.errors.length && pending.errors.every(issue=>issue.code==='fixture_copy_conflict');
  const repair = base && {schemaVersion:draftSchemaVersion,baseDraftHash:base.sha256,...(!fixtureCopy && !reviewCopy && {draft:raw}),
    errors:pending.errors,allowedPatchPaths:pending.paths ?? [],preservedFactsHash:checkpoint.dependencies?.factsHash,
    dependencies:checkpoint.dependencies,
    remainingProductionMs:productionLeft(j.production.budget),outputMode:'patch',
    ...(reviewCopy && {requiredPatchPaths:reviewCopy.errors.map(issue=>issue.pointer),
      relatedText:reviewCopy.related.map(({pointer,oldValue})=>({pointer,oldValue}))})};
  if (pending?.kind === 'patch' && repair) inputs.repair = repair;
  let reviewIssues;
  if (pending?.kind === 'full' && repair) {
    reviewIssues=storedReviewAttempt(j,pending,base)?.storyReview.issues;
    const copyPaths=reviewedStoryCopyPaths(raw,reviewIssues);
    inputs.fullRevision = {...repair,outputMode:'bounded_full_revision',scopeReason:pending.report,
      ...(copyPaths && {reviewedCopyPaths:copyPaths})};
  }
  if (pending?.kind === 'design_replan') {
    checkReplanGrant(j,pending,base);
    const grant = {...pending.grant,budgetRemainingMs:productionLeft(j.production.budget)};
    measurement.designReplan = grant;
    inputs.designReplan = {...grant,draft:raw,errors:pending.errors};
  }
  const phase = recovered?.phase ?? (pending || partial ? 'repairing' : 'authoring');
  j.times.authoring ??= clock.now();
  j.production.status = phase;
  await productionEvent(j,phase,{baseArtifactHash:base?.sha256,parentAttemptId:measurement.parentAttemptId,
    ...(measurement.designReplan && {designReplan:measurement.designReplan})});
  signal.throwIfAborted();
  let result;
  try {
    if (!recovered) await beginProviderTurn(j,measurement.token,phase,signal);
    signal.throwIfAborted();
    const feedback = reviewCopy ? pending.report+' 逐处替换已指出的原文。其他可改文字只用于同步修正同一个说法。' : pending?.report;
    const work = author.generateDestination(dir,j.request,signal,feedback,
      stats => authorProgress(j,measurement,valid,stats,phase),textRepair,inputs);
    void work.then(() => {
      if (signal.aborted && !measurement.lateArtifact) {
        measurement.lateArtifact = true;
        return productionEvent(j,'late_artifact_ignored',{attemptId:measurement.token});
      }
    }).catch(() => {});
    result = await abortable(signal,work);
    markProviderHandled(j,measurement.token,phase);
    if (recovered) delete checkpoint.recoveredOutput;
  } catch (error) {
    signal.throwIfAborted();
    if (error.candidate || measurement.artifact || measurement.patch) {
      markProviderHandled(j,measurement.token,phase);
      if (recovered) delete checkpoint.recoveredOutput;
    }
    if (error.candidate && measurement.artifact && !pending)
      return validateDraftShape(j,measurement,signal,measurement.artifact,shape);
    if (error.candidate && !measurement.artifact && !pending) {
      const issue = diagnostic(error,checkpoint.partialArtifact?.syntaxError?'json_syntax':'missing_draft');
      await validationRecord(j,measurement,[issue]);
      checkpoint.pendingRepair = {kind:'regenerate',report:issue.message,errors:[issue]};
      error.draftDiagnosed = true;
    }
    throw error;
  } finally { delete j.production.activeTurn; }
  signal.throwIfAborted();
  if (!valid()) throw Error('作者结果属于已结束的一次尝试。');
  if (inputs.designReplan) {
    if(inputs.designReplan.format==='branch_action_v1'){
      if(measurement.artifact)throw Error('局部分支只允许提交获准的一次动作。');
      if(!measurement.patch)await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(result),complete:true,parentHash:base.sha256});
      return finishBranch(j,pending,base,measurement,signal);
    }
    if (!measurement.artifact) throw Error('设计重拟未返回可核对的完整草稿。');
    return validateReplanDraft(j,pending,base,measurement.artifact,signal);
  }
  if (textRepair) {
    assertTextRevision(textRepair.draft,result,textRepair.paths);
    if (!measurement.patch) {
      const fields = Object.fromEntries(collectPlayerText(result).filter(field=>textRepair.paths.includes(field.path))
        .map(field=>[field.path,field.text]));
      await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(fields),complete:true,parentHash:base.sha256});
    }
    return mergedDraft(j,measurement,signal,base,textRevisionRaw(raw,result));
  }
  if (inputs.repair) {
    if (!measurement.patch)
      await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(result),complete:true,parentHash:base.sha256});
    if (checkpoint.artifact !== base) throw Error('修稿对应的原稿已更新。');
    if (pending.basisGrant) return acceptBasisRepair(j,measurement,signal,shape,pending,base,result);
    const errorsForPatch=reviewCopy ? [...reviewCopy.errors,...reviewCopy.related] : pending.errors;
    const revised = applyDraftPatch(base,raw,result,pending.paths,errorsForPatch,
      j.request.activity?.world?knownEpisodeFacts(j.request):[]);
    const omitted=reviewCopy?.errors.find(issue=>!result.operations.some(operation=>
      operation.path===issue.pointer && operation.value!==operation.oldValue));
    if (omitted) throw Object.assign(Error('审读补丁须替换指出的每一处原文。'),{pointer:omitted.pointer});
    const errors = draftDiagnostics(shape,revised,j.request.activity?.world);
    if (errors.length) {
      const rejected = await captureArtifact(j,measurement,signal,{kind:'merged',text:JSON.stringify(revised,null,2),
        complete:true,internal:base.internal,parentHash:base.sha256,promote:false});
      await validationRecord(j,measurement,errors,{repairRejected:true,mergedArtifactHash:rejected?.sha256});
      const error = Error('局部修复没有通过结构检查。');
      error.draftDiagnosed = true;
      throw error;
    }
    return mergedDraft(j,measurement,signal,base,revised,true);
  }
  if (inputs.fullRevision) {
    const accepted = measurement.artifact ? JSON.parse(await loadArtifact(j,measurement.artifact)) : result;
    const updatedCopy=assertReviewedStoryRevision(raw,accepted,reviewIssues);
    const local=!updatedCopy && chapterEndPatchFromRevision(base,raw,accepted);
    if (local && checkpoint.artifact===base) {
      const revised=applyDraftPatch(base,raw,local.patch,local.paths,local.errors);
      if (!draftDiagnostics(shape,revised,j.request.activity?.world).length) {
        checkpoint.pendingRepair={kind:'patch',baseDraftHash:base.sha256,paths:local.paths,errors:local.errors,report:local.errors[0].message};
        await captureArtifact(j,measurement,signal,{kind:'patch',text:JSON.stringify(local.patch,null,2),complete:true});
        await productionEvent(j,'local_repair',{allowedPatchPaths:local.paths,baseArtifactHash:base.sha256});
        return mergedDraft(j,measurement,signal,base,revised,true);
      }
    }
    if(!updatedCopy) assertBoundedRevision(raw,accepted);
    signal.throwIfAborted();
    if (checkpoint.artifact !== base) throw Error('修稿对应的原稿已更新。');
    if (measurement.artifact) checkpoint.artifact = measurement.artifact;
    await productionEvent(j,'revision_accepted',{baseArtifactHash:base.sha256,artifactHash:measurement.artifact?.sha256,
      ...(updatedCopy && {reviewedCopyFields:updatedCopy})});
  }
  if (!measurement.artifact) {
    await captureArtifact(j,measurement,signal,{kind:'draft',text:JSON.stringify(result,null,2),complete:true,internal:true});
  }
  delete checkpoint.pendingRepair;
  return measurement.artifact ? validateDraftShape(j,measurement,signal,measurement.artifact,shape,result) : result;
}

function openingGateEvidence(branch,request,draft) {
  if (request.journey?.kind!=='opening' || !draft.sceneKitPlan || draft.episode.anchor!==white.gate) return;
  const victory=branch?.latest?.worldSummary.world?.frontier?.victory;
  const event=victory && eventFor(branch,victory);
  const verified=event?.kind==='combat_resolved' && event.origin==='player' && event.payload.hpAfter===0 &&
    event.targetIds.includes(white.gate) && event.targetIds.includes(white.warden);
  return {anchorId:white.gate,sourceRegion:white.pass,physicalPassage:'host_built',requires:'defeat_warden',
    victoryEvent:verified ? {eventId:event.eventId,kind:event.kind,targetIds:event.targetIds} : null};
}

async function validatePlayable(j,dir,draft,measurement,signal,valid,branch) {
  const candidate = path.join(dir,measurement.number===1?'candidate':'candidate-'+measurement.number);
  const draftHash = (measurement.artifact ?? j.production.checkpoint.artifact)?.sha256 ?? null;
  if (j.request.activity) {
    const {basisIndex,possibility,...destination} = draft;
    const basis = j.request.activity.clues[basisIndex];
    if (!basis || j.request.previous.includes(destination.name)) {
      const artifact = measurement.artifact ?? j.production.checkpoint.artifact;
      const raw = artifact ? JSON.parse(await loadArtifact(j,artifact)) : draft;
      const issue = !basis ? basisIssueFor(j,raw,branch) : duplicateDestinationIssue(raw,destination.name);
      if (!issue) throw Error('所选行动索引无效。');
      if (artifact && !j.production.checkpoint.pendingRepair) selectRepair(j,artifact,raw,[issue],issue.message);
      await validationRecord(j,measurement,[issue]);
      throw Object.assign(Error(issue.message),{draftDiagnosed:true});
    }
    j.basis = basis;
    j.possibility = possibility;
    if (j.request.activity.world) {
      j.authorBasis = draft.authorBasis;
      const write = draft._mechanic ? writeMechanic : writeEpisode;
      j.play = await timedJourneyStage(j,'write_episode',{draftHash,kind:draft._mechanic?'mechanic':'episode'},signal,()=>(
        write(candidate,draft,j.request,'river/event-'+j.id.replaceAll('-',''))),
        play=>play.openingPassage ? {openingPassage:play.openingPassage} : {});
    } else await timedJourneyStage(j,'write_episode',{draftHash,kind:'destination'},signal,()=>
      writeDestination(candidate,destination,j.request.target,'river/voyage-'+j.id.replaceAll('-',''),FERRY_DOCK,j.request.story));
  } else await timedJourneyStage(j,'write_episode',{draftHash,kind:'letter'},signal,()=>(
    writeDestination(candidate,draft,j.request.target,'river/letter-'+j.id.slice(0,8))));
  if (j.request.planningFacts) {
    j.candidate = await timedJourneyStage(j,'bind_candidate',{draftHash,plannedFactsRevision:j.request.snapshotStateRevision ?? null,
      currentFactsRevision:branch?.latest?.snapshotStateRevision ?? null},signal,()=>bindCandidate(candidate,j,branch,j.play),
    result=>({readPredicates:result.readPredicates}));
    // The draft can introduce location dependencies that the opening plan did
    // not know about. Check the current branch before spending a review turn.
    ensureCurrent(j,branch);
  }
  const fields = await timedJourneyStage(j,'collect_player_text',{draftHash},signal,()=>collectPlayerText(draft),
    fields=>({fieldCount:fields.length}));
  await timedJourneyStage(j,'write_player_text',{draftHash},signal,()=>
    writeFile(path.join(dir,'player-text-'+measurement.number+'.json'),JSON.stringify(fields,null,2)));
  const checkpoint = j.production.checkpoint;
  await timedJourneyStage(j,'validate_player_text',{draftHash},signal,async()=>{
    if(checkpoint.pendingRepair) return assertPlayerText(fields);
    const issues=playerTextIssues(fields);
    if(!issues.length) return;
    const paths=languageRepairPaths(fields,issues);
    const errors=issues.map(({path,quote,fix})=>({code:'language',pointer:path,message:'「'+quote+'」。'+fix}));
    const report=errors.map(issue=>issue.pointer+' '+issue.message).join(' ').slice(0,2400);
    checkpoint.pendingRepair={kind:paths?'text':'full',baseDraftHash:draftHash,paths,errors,report};
    await validationRecord(j,measurement,errors);
    throw Object.assign(Error(report),{draftDiagnosed:true});
  });
  j.production.status = 'packaging';
  await productionEvent(j,'checking_package');
  signal.throwIfAborted();
  const built = await timedJourneyStage(j,'pack_candidate',{draftHash,buildId:j.buildId},signal,()=>
    packCandidate(candidate,j.request.target,j.buildId,proof=>writeFile(path.join(dir,'mechanic-proof.json'),JSON.stringify(proof))),
  packed=>({contentHash:path.basename(packed)}));
  signal.throwIfAborted();
  const contentHash = path.basename(built);
  const replan = checkpoint.pendingRepair?.kind==='design_replan' ? checkpoint.pendingRepair : null;
  if (checkpoint.pendingRepair?.mergedArtifact && checkpoint.pendingRepair.mergedArtifact === measurement.artifact) {
    checkpoint.artifact = measurement.artifact;
    checkpoint.lastOutputKind = 'merged';
    delete checkpoint.pendingRepair;
  }
  markMilestone(j,'structure',contentHash);
  await productionEvent(j,'milestone',{id:'structure',artifactHash:contentHash});
  if (j.source!=='mock' && draft.episode && !draft._mechanic) {
    const openingGate=openingGateEvidence(branch,j.request,draft);
    const storyDraft=j.play?.openingPassage ? {...draft,episode:normalizeOpeningKitPassage(draft.episode,j.play.openingPassage)} : draft;
    const coastal=registeredCoast(j.request) && !measurement.artifact?.internal && measurement.artifact ?
      JSON.parse(await loadArtifact(j,measurement.artifact)) : undefined;
    const reviewInput=storyReviewInput(j.request,storyDraft,fields,openingGate,measurement.copyFields,coastal);
    const reviewFingerprint=hashJSON({target:j.request.target,intentRevision:j.production.intentRevision,
      parent:j.request.upcoming?.parentChapterRoot,plan:j.request.upcoming,
      dependencies:checkpoint.dependencies,draftHash,prompt:reviewInput.prompt});
    if (checkpoint.approvedReview?.fingerprint===reviewFingerprint && !checkpoint.recoveredOutput) {
      // Always rebuild and validate the real package, even on a review cache hit.
      measurement.reusedReview=checkpoint.approvedReview.attemptId;
      await productionEvent(j,'review_reused',{reviewFingerprint});
    } else {
    const b=j.production.budget;
    const reserve=Math.min(60_000,Math.floor(b.initialLimitMs/10));
    if(!checkpoint.recoveredOutput && !b.extensions.length && productionLeft(b)<reserve) {
      b.reserveForReviewMs=reserve;
      // requestStop resolves only after the controller unwinds. Never await it here.
      void requestStop(j,'timeout').catch(reportReconcileError);
      signal.throwIfAborted();
    }
    // Persist the empty list before the review can be stopped at the quota
    // check. Legacy records with no list infer a call from storyReview.started.
    measurement.providerCalls ??= [];
    const reading = measurement.storyReview = {started:clock.now(),draftHash,reviewFingerprint,promptBytes:Buffer.byteLength(reviewInput.prompt),...(openingGate && {openingGate})};
    j.production.status = 'reviewing';
    await productionEvent(j,'reading_story');
    const recovered = ['reviewing','review'].includes(checkpoint.recoveredOutput?.phase) ? checkpoint.recoveredOutput : null;
    const recoveredText = recovered ? await loadArtifact(j,recovered) : undefined;
    const reviewTiming = beginJourneyTiming(j,'story_review',{draftHash,contentHash,recovered:!!recovered});
    const points = new Set();
    function point(name,reportedAt) {
      if (points.has(name)) return;
      points.add(name);
      reviewTiming.point(name,Number.isFinite(reportedAt)?{reportedAt}:{});
    }
    let issues;
    try {
      if (!recovered) await beginProviderTurn(j,measurement.token,'reviewing',signal);
      signal.throwIfAborted();
      issues = await abortable(signal,readStoryCandidate(authors,dir,j.request,storyDraft,signal,stats=>{
        if (stats.turnSubmitted || stats.hostActivity==='awaiting_claim') point('submitted',stats.turnSubmitted);
        if (stats.hostActivity==='claimed') point('claimed');
        if (stats.turnStarted) point('provider_started',stats.turnStarted);
        if (stats.firstDelta || stats.hostActivity==='delivered') point('first_result',stats.firstDelta);
        if (stats.turnCompleted) point('provider_completed',stats.turnCompleted);
        return authorProgress(j,reading,valid,stats,'reviewing',measurement.token);
      },measurement.token,fields,recoveredText,openingGate,measurement.copyFields,coastal,reviewInput));
      markProviderHandled(j,measurement.token,'reviewing');
      if (recovered) delete checkpoint.recoveredOutput;
    } catch (error) {
      signal.throwIfAborted();
      if (error.candidate) {
        markProviderHandled(j,measurement.token,'reviewing');
        if (recovered) delete checkpoint.recoveredOutput;
      }
      throw error;
    } finally {
      delete j.production.activeTurn;
      reviewTiming.finish(signal.aborted?'aborted':issues?'complete':'failed',{
        providerId:reading.runIdentity?.providerId ?? j.request.authorConfig?.providerId ?? null,
        adapterId:reading.runIdentity?.adapterId ?? null,usage:Object.keys(reading.usage ?? {}).length?reading.usage:null,
        issueCount:issues?.length ?? null});
    }
    Object.assign(reading,{ended:clock.now(),issues});
    if (issues.length) {
      const base = checkpoint.artifact;
      const raw = base && JSON.parse(await loadArtifact(j,base));
      const fixtureCopy = !replan && selectFixtureCopyRepair(j,base,raw,issues);
      // Never edit the expanded nodes of a compact submission. Rebuild them
      // from the author fields, including after an exact reviewer correction.
      const compact=registeredCoast(j.request) || raw?.proposal?.kind==='field-v1' ||
        (raw?.proposal?.kind==='episode' && raw.proposal.content?.playbook);
      const paths = !compact && languageRepairPaths(fields,issues);
      const errors = fixtureCopy?.errors ?? issues.map(issue=>{
        const nodeId = issue.nodeId ?? fields.find(field=>field.path===issue.path)?.nodeId;
        return {code:issue.kind,pointer:issue.path ?? '',message:issue.fix,
          ...(issue.kind==='fixture_conflict' && nodeId && {designScope:{nodeIds:[nodeId]}})};
      });
      const reasons = issues.map(issue=>(issue.path ?? '节点 '+issue.nodeId)+'「'+issue.quote+'」：'+issue.fix).join(' ');
      const languageReport = paths && '这次仅修正文案，允许更改的字段为 '+paths.join('、')+'。保持其他字段、选项顺序和实际效果。'+reasons;
      const report = fixtureCopy?.report ?? (languageReport || reasons);
      if (replan) {
        if(await retainReplanCorrection(j,measurement,report)) {
          await productionEvent(j,'design_replan_copy_pending',{designReplan:replan.grant,artifactHash:measurement.artifact.sha256});
        } else replan.rejected = true;
      }
      else if (paths || !base) checkpoint.pendingRepair = {kind:paths?'text':'full',baseDraftHash:base?.sha256,paths:paths||undefined,errors,report};
      else if (!fixtureCopy && !selectReviewCopyRepair(j,base,raw,measurement,report)) {
        if(compact) checkpoint.pendingRepair={kind:'full',baseDraftHash:base.sha256,errors,report};
        else selectRepair(j,base,raw,errors,report);
      }
      await validationRecord(j,measurement,errors,replan ? {designReplanRejected:!!replan.rejected,checkedArtifactHash:measurement.artifact?.sha256} : {});
      const error = Error(report);
      error.draftDiagnosed = true;
      throw error;
    }
    checkpoint.approvedReview={fingerprint:reviewFingerprint,attemptId:measurement.token};
    }
  }
  if (replan) {
    checkReplanGrant(j,replan,checkpoint.artifact);
    signal.throwIfAborted();
    checkpoint.artifact = measurement.artifact;
    checkpoint.lastOutputKind = 'draft';
    delete checkpoint.pendingRepair;
    await productionEvent(j,'design_replan_validated',{designReplan:replan.grant,artifactHash:measurement.artifact.sha256});
  }
  markMilestone(j,'review',contentHash);
  await validationRecord(j,measurement,[]);
  await productionEvent(j,'milestone',{id:'review',artifactHash:contentHash});
  return built;
}

function ensureCurrent(j, branch) {
  const reason = controlInvalidates(j) ? '玩家已撤回这份路引。' : j.request.upcoming ?
    !sameUpcoming(j.request.upcoming,selectedUpcoming(branch)?.plan) && '下一站的打算已经改变。' :
    j.request.planningFacts && latestProblem(j,branch);
  if (!reason) return;
  j.stage = 'superseded';
  j.production.status = 'superseded';
  j.error = reason;
  j.times.superseded = clock.now();
  throw Error(reason);
}

function retainDraftInputs(j,branch) {
  const p=j.production, artifact=p.checkpoint.artifact, source=artifact && jobsById.get(artifact.jobId);
  const original=source?.request, request=j.request;
  if (!original?.activity || !request.activity || !failedRetry(j) || source.production?.requestId!==p.requestId ||
      source.production.unitId!==p.unitId || original.triggerEventId!==request.triggerEventId) return;
  const {clues,evidence,causalEvents,trigger}=original.activity;
  const visible=eventId=>!!eventFor(branch,eventId);
  if (clues.some(clue=>clue.eventId && !visible(clue.eventId))) throw Error('原稿引用的行动不在当前存档中。');
  Object.assign(request.activity,{clues,evidence,causalEvents:causalEvents?.filter(event=>visible(event.eventId)),trigger});
  request.causeEventIds=original.causeEventIds?.filter(visible);
  request.relatedHistory=original.relatedHistory?.filter(event=>visible(event.id));
  request.recentPlay=original.recentPlay;
  request.experiences=original.experiences;
}

async function prepareRun(j, branch, signal) {
  const p = j.production;
  j.times.started ??= clock.now();
  if (!p.queueFinishedAt) p.queueFinishedAt = j.times.started;
  if (j.request.upcoming) {
    p.upcomingTiming ??= {queuedMs:Math.max(0,j.times.started-(j.request.upcoming.acceptedAt ?? j.times.submitted))};
    startProduction(p.budget);
    updateDeadline(j);
    armProduction(j);
  }
  p.status = 'preparing';
  await productionEvent(j,'preparing');
  signal.throwIfAborted();
  if (branch && j.request.causeEventIds && !j.resumeSaved && !j.request.upcoming) {
    await branch.tail;
    signal.throwIfAborted();
    const latest = planFrom(branch,j);
    if (!latest) {
      j.stage = 'cancelled';
      p.status = 'cancelled';
      j.times.cancelled = clock.now();
      j.request.consideredEventIds = [];
      return;
    }
    const scope=j.request.deliveryScope;
    j.request = {...latest,authorConfig:j.request.authorConfig,productionScope:p.scope,...(scope && {deliveryScope:scope})};
    const kind = plannedBudget(latest);
    if (kind !== j.budgetKind) {
      j.budgetKind = kind;
      useProductionKind(p.budget,kind);
      updateDeadline(j);
      armProduction(j);
    }
  }
  if (branch && j.request.planningFacts && j.resumeSaved && !j.request.upcoming) {
    await waitForConfirmedWorld(j,branch,signal);
    ensureCurrent(j,branch);
    retainDraftInputs(j,branch);
    delete j.candidate;
    const latest = branch.latest;
    j.request.snapshotStateRevision = latest.snapshotStateRevision;
    j.request.planningFacts = observedFacts(branch);
    if (j.request.activity) j.request.activity.world = latest.worldSummary.world;
    j.buildId = latest.buildId;
  }
  if (j.request.activity?.world && !j.request.planningFacts) {
    j.request.recentPlay = (automatic.get(key(j.request.target)) ?? [])
      .filter(job=>job.stage==='published' && job.play).slice(-4).map(job=>job.play);
  }
  ensureCurrent(j,branch);
  signal.throwIfAborted();
  const shape = author.destinationSchema(j.request);
  const next = validationDependencies(j.request,shape,j.buildId);
  const previousRepair = p.checkpoint.pendingRepair;
  const retry=failedRetry(j);
  // Resume keeps the same job, whereas a retry starts a new job with no attempts.
  const candidate=j.resumeSaved && previousRepair && issuedProviderCalls(j)<providerCallLimit(j) &&
    playbookRetryCandidate(p.checkpoint,j.attempts.at(-1) ?? retry?.attempts.at(-1));
  if(candidate && storedReviewAttempt(j,previousRepair,p.checkpoint.artifact)) {
    const base=p.checkpoint.artifact;
    const [original,revision]=await Promise.all([base,candidate].map(async file=>JSON.parse(await loadArtifact(j,file))));
    if(original?.proposal?.content?.playbook) {
      checkPlaybookRetry(original,revision,shape);
      signal.throwIfAborted();
      p.checkpoint.artifact=candidate;
      await productionEvent(j,'playbook_revision_recheck',{baseArtifactHash:base.sha256,artifactHash:candidate.sha256});
    }
  }
  const changed = Object.keys(next).filter(key=>p.checkpoint.dependencies && p.checkpoint.dependencies[key]!==next[key]);
  p.checkpoint.dependencies = next;
  const reopened = await reopenFailedOpeningPassage(j,branch,changed.includes('validatorVersion'));
  if (changed.length) {
    p.checks = [];
    if (!reopened && !await keepFailedPromiseRepair(j,changed.includes('validatorVersion'))) delete p.checkpoint.pendingRepair;
    await productionEvent(j,'checks_revoked',{changed});
  }
  if(j.replanUpcoming) {
    p.checkpoint.pendingRepair={kind:'regenerate',report:j.replanUpcoming};
    delete j.replanUpcoming;
  }
  const recovered = p.checkpoint.recoveredOutput;
  if (recovered && recovered.phase!=='authoring' &&
      (recovered.dependencyHash!==hashJSON(next) || recovered.baseArtifactHash!==p.checkpoint.artifact?.sha256)) {
    delete p.checkpoint.recoveredOutput;
    await productionEvent(j,'recovered_output_archived',{artifactHash:recovered.sha256,reason:'changed_dependencies'});
  }
  const base = p.checkpoint.artifact;
  if (!reopened && (previousRepair?.kind==='full' || previousRepair?.reviewAttemptId) && base?.sha256 &&
      previousRepair.baseDraftHash===base.sha256 && !p.checkpoint.recoveredOutput) {
    const attempts = productionLineage(j).flatMap(job=>job.attempts);
    const reviewed = previousRepair.reviewAttemptId ? attempts.find(attempt=>attempt.token===previousRepair.reviewAttemptId) :
      storedReviewAttempt(j,previousRepair,base);
    const fixtureReview = !previousRepair.reviewAttemptId && attempts.findLast(attempt=>
      attempt.artifact?.sha256===base.sha256 && attempt.storyReview?.issues?.length);
    if (fixtureReview && selectFixtureCopyRepair(j,base,JSON.parse(await loadArtifact(j,base)),fixtureReview.storyReview.issues))
      await productionEvent(j,'repair_selected',{mode:'patch',baseArtifactHash:base.sha256});
    else if (reviewed) {
      const raw = JSON.parse(await loadArtifact(j,base));
      if (shape.safeParse(raw).success) selectReviewCopyRepair(j,base,raw,reviewed,previousRepair.report);
    }
  }
  markMilestone(j,'scope',hashJSON(p.scope));
  await productionEvent(j,'milestone',{id:'scope',changed});
  return shape;
}

function productionLineage(j) {
  const jobs = [];
  for (let job=j; job && job.production?.requestId===j.production.requestId; job=jobsById.get(job.previousJobId)) jobs.push(job);
  return jobs;
}

const authorAttempts = job => job.attempts.filter(consumesAuthorAttempt).length;

async function reopenFailedOpeningPassage(j,branch,validatorChanged) {
  const p=j.production, {artifact,pendingRepair}=p.checkpoint;
  const previous=j.request.retryOfJobId && jobsById.get(j.request.retryOfJobId);
  if (previous?.stage!=='failed' || previous.request.journey?.kind!=='opening') return false;
  const diagnosis=pendingRepair?.errors?.[0];
  const priorGrant=previous.production.checkpoint.openingPassageRecovery, last=previous.attempts.at(-1);
  const oldPassage=pendingRepair?.kind==='full' && pendingRepair.errors.length===1 && diagnosis?.code==='gameplay' &&
    diagnosis.pointer==='' && diagnosis.message===legacyOpeningPassageFailure;
  const reviewIssue=last?.storyReview?.issues?.[0];
  const oldReview=priorGrant && last?.kind==='revalidate' && last.parentAttemptId===priorGrant.parentAttemptId &&
    last.parentArtifactHash===priorGrant.baseArtifactHash && pendingRepair?.kind==='design_replan' &&
    pendingRepair.errors.length===1 && diagnosis?.code==='fixture_conflict' && diagnosis.pointer===reviewIssue?.path &&
    openingGateReviewConflict(last.storyReview?.issues,previous.play?.openingPassage);
  if (priorGrant && (!oldReview || priorGrant.reviewRuleVersion===openingGateReviewVersion))
    throw Error('这份首站已按当前的通道规则重验。已保存审读指出的问题。');
  if (!oldPassage && !oldReview) return false;
  const old=previous.request.journey, current=j.request.journey, saved=previous.production.checkpoint.artifact;
  const chapter=branch?.latest?.worldSummary.world?.chapter, intent=branch && eventFor(branch,old.intentEventId);
  const source=productionLineage(previous).find(job=>job.id===artifact?.jobId);
  const parent=source?.attempts.find(attempt=>attempt.kind==='author' && attempt.artifact?.sha256===artifact?.sha256 &&
    attempt.artifact?.path===artifact?.path);
  if (!validatorChanged || !artifact?.complete || artifact.internal || artifact.kind!=='draft' || !parent ||
      saved?.sha256!==artifact.sha256 || pendingRepair.baseDraftHash!==artifact.sha256 ||
      p.requestId!==previous.production.requestId || p.unitId!==previous.production.unitId || !intent || p.intentRevision!==intent.eventSeq ||
      current?.kind!=='opening' || current.rootEventId!==old.rootEventId || current.intentEventId!==old.intentEventId || current.goal!==old.goal ||
      chapter?.rootEventId!==old.rootEventId || chapter?.intentEventId!==old.intentEventId || chapter?.goal!==old.goal ||
      intent.kind!=='intent_expressed' || intent.origin!=='player' || intent.payload.words!==old.goal)
    throw Error('当前路引与保存的首站原稿不再匹配，请核对当前愿望。');
  const raw=JSON.parse(await loadArtifact(j,artifact));
  const draft=raw.proposal?.kind==='episode' && normalizeDraft(j,raw,artifact);
  const passage=draft && openingKitPassage(draft,j.request);
  if (!passage)
    throw Error('首站原稿需要不同的开路条件，无法沿用这次通道修正。');
  if (oldReview) {
    const previousWorld=previous.request.activity.world, gate=openingGateEvidence(branch,j.request,draft);
    if (priorGrant.baseArtifactHash!==artifact.sha256 || priorGrant.intentEventId!==intent.eventId ||
        priorGrant.intentRevision!==p.intentRevision || !openingGateReviewConflict([reviewIssue],passage) ||
        !gate?.victoryEvent || gate.victoryEvent.eventId!==previousWorld.frontier?.victory ||
        previousWorld.fixtures?.some(fixture=>fixture.id===white.gate))
      throw Error('保存的审读意见与这次核对的关门事实不一致。');
  }
  p.checkpoint.openingPassageRecovery={sourceJobId:source.id,parentAttemptId:parent.token,baseArtifactHash:artifact.sha256,
    intentEventId:old.intentEventId,intentRevision:p.intentRevision,validatorVersion:p.checkpoint.dependencies.validatorVersion,
    reviewRuleVersion:openingGateReviewVersion,...(oldReview && {reviewedJobId:previous.id,reviewedAttemptId:last.token}),
    productionBudgetUsedMs:productionUsed(p.budget)};
  delete p.checkpoint.pendingRepair;
  await productionEvent(j,'opening_passage_recheck',p.checkpoint.openingPassageRecovery);
  return true;
}

async function keepFailedPromiseRepair(j, validatorChanged) {
  const p = j.production, {artifact,pendingRepair} = p.checkpoint;
  const previous = j.request.retryOfJobId && jobsById.get(j.request.retryOfJobId);
  if (previous?.stage!=='failed' || pendingRepair?.kind!=='design_replan' ||
      pendingRepair.grant?.reasonCode!=='unbound_promise' || pendingRepair.baseDraftHash!==artifact?.sha256 || canAuthor(j)) return false;

  // A later snapshot does not turn this rejected draft back into a candidate.
  pendingRepair.rejected = true;
  if (!validatorChanged || !p.attemptPolicy || p.attemptPolicy.promiseRepairRetryUnitId) return true;

  // An explicit retry after an upgrade can use the new repair instructions once under the original production and provider budgets.
  const raw = JSON.parse(await loadArtifact(j,artifact));
  selectRepair(j,artifact,raw,pendingRepair.errors,pendingRepair.report);
  if (p.checkpoint.pendingRepair.kind==='design_replan') {
    p.attemptPolicy = {...p.attemptPolicy,promiseRepairRetryUnitId:p.unitId};
  } else p.checkpoint.pendingRepair = pendingRepair;
  return true;
}

function canAuthor(j) {
  const p = j.production;
  if(issuedProviderCalls(j)>=providerCallLimit(j)) return false;
  if (p.checkpoint.openingPassageRecovery) return false;
  if (['chapter_end_unbound','basis_unbound'].includes(p.checkpoint.pendingRepair?.kind)) return false;
  const perUnit = p.attemptPolicy?.perUnit ?? j.request.attemptAllowance ?? 2;
  const total = p.attemptPolicy?.total ?? perUnit*p.budget.plannedUnits;
  const promiseRetryUnitId = p.attemptPolicy?.promiseRepairRetryUnitId;
  const jobs = productionLineage(j);
  if (jobs.reduce((sum,job)=>sum+authorAttempts(job),0)>=total+Number(!!promiseRetryUnitId) ||
      jobs.filter(job=>job.production.unitId===p.unitId).reduce((sum,job)=>sum+authorAttempts(job),0)>=perUnit+Number(promiseRetryUnitId===p.unitId)) return false;
  if (p.checkpoint.pendingRepair?.kind!=='design_replan') return true;
  const replans = jobs.flatMap(job=>job.attempts).filter(attempt=>attempt.kind==='design_replan' && consumesAuthorAttempt(attempt)).length;
  return !p.checkpoint.pendingRepair.rejected && replans<(p.attemptPolicy?.designReplans ?? 1)+Number(!!promiseRetryUnitId);
}

function failedRetry(j) {
  const p=j.production, request=j.request, previous=jobsById.get(request.retryOfJobId);
  if (previous?.stage==='failed' && previous.production?.unitId===p.unitId &&
      (request.intentRevision ?? p.intentRevision)===p.intentRevision && request.triggerEventId===previous.request.triggerEventId) return previous;
}

function savedExitRevision(j) {
  const previous=failedRetry(j), base=j.production.checkpoint.artifact, pending=previous?.production.checkpoint.pendingRepair;
  if (!base?.complete || base.internal || pending?.kind!=='full' || pending.baseDraftHash!==base.sha256 ||
      pending.errors?.length!==1 || pending.errors[0].code!=='gameplay' ||
      !pending.errors[0].message.startsWith('自愿退出或失败须指向彼此不同的非成功结尾：')) return;
  return productionLineage(j).flatMap(job=>job.attempts).find(attempt=>attempt.kind==='repair' && attempt.error &&
    attempt.artifact?.complete && !attempt.artifact.internal && attempt.artifact.kind==='draft' &&
    attempt.artifact.parentArtifactHash===base.sha256)?.artifact;
}

function spareRepairAllowance(j) {
  const p = j.production, {pendingRepair:pending,artifact} = p.checkpoint, request = j.request;
  if (p.checkpoint.openingPassageRecovery || !artifact?.complete || pending?.baseDraftHash!==artifact.sha256 ||
      !['patch','text','full'].includes(pending.kind) || pending.basisGrant || pending.mergedArtifact) return;
  if (knownAuthorUsage(request.target)?.exhausted) return;
  const attempts = productionLineage(j).flatMap(job=>job.attempts);
  if (attempts.some(attempt=>attempt.repairAllowance)) return;
  if (request.chainRoot) {
    const chain = [...jobsById.values()].filter(job=>job.request.target.worldId===request.target.worldId &&
      job.request.chainRoot===request.chainRoot);
    if (chain.reduce((sum,job)=>sum+authorAttempts(job),0)>=configuredLimit('RIVERSIDE_CHAIN_ATTEMPTS',8)) return;
  }
  const issued = issuedProviderCalls(j), limit = providerCallLimit(j);
  const sameRetry = failedRetry(j);
  if (pending.reviewAttemptId) {
    if (issued+2<=limit) return 'review_copy';
    if (sameRetry && issued+2===limit+1) return 'review_copy_retry';
    return;
  }
  const callsNeeded = j.source!=='mock' && j.budgetKind==='content' ? 2 : 1;
  if (sameRetry && issued+callsNeeded<=limit && attempts.some(attempt=>attempt.kind==='repair' && attempt.error &&
        (attempt.artifact?.parentArtifactHash ?? attempt.patch?.parentArtifactHash)===artifact.sha256)) return 'player_retry';
}

function reviewerCorrection(j) {
  const {pendingRepair:pending,recoveredOutput}=j.production.checkpoint;
  return pending?.kind==='patch' && pending.inline && pending.reviewAttemptId && !recoveredOutput &&
    !pending.mergedArtifact && issuedProviderCalls(j)<providerCallLimit(j);
}

async function produce(j, ctl, dir) {
  const branch = observationsFor(j.request.target), p = j.production, signal = ctl.signal;
  const shape = await prepareRun(j,branch,signal);
  if (!shape) return;
  let useSaved = j.resumeSaved;
  delete j.resumeSaved;
  const perUnit = j.request.attemptAllowance ?? 2;
  const total = perUnit*p.budget.plannedUnits;
  p.attemptPolicy ??= {perUnit,total,designReplans:1,providerCalls:total*2};
  for (;;) {
    const exitRevision = useSaved && savedExitRevision(j);
    const revalidate = useSaved && (p.checkpoint.recoveredOutput || savedDraft(p.checkpoint) || exitRevision);
    const pending=p.checkpoint.pendingRepair,grant=p.checkpoint.finalCopyReview;
    const reading=p.checkpoint.interruptedReview;
    delete p.checkpoint.interruptedReview;
    const reread=reading && revalidate && revalidate.sha256===reading.hash &&
      j.attempts.at(-1)?.token===reading.token && unfinishedReading(j)?.hash===reading.hash;
    const confirmed=!!grant && useSaved && !revalidate && pending?.kind==='patch' && pending.inline && !pending.mergedArtifact &&
      pending.reviewAttemptId===grant.token && pending.baseDraftHash===grant.hash && issuedProviderCalls(j)===providerCallLimit(j);
    delete p.checkpoint.finalCopyReview;
    const copy = !revalidate && (confirmed || reviewerCorrection(j));
    const local = copy || localBasisRepair(p.checkpoint.pendingRepair);
    const write = !revalidate && !local && canAuthor(j);
    const repairAllowance = reread?'interrupted_review':confirmed?'review_copy_retry':!revalidate && !local && !write && spareRepairAllowance(j);
    if (!revalidate && !local && !write && !repairAllowance) throw Error('这份草稿已用完本次允许的作者尝试。');
    signal.throwIfAborted();
    const prior = j.attempts.at(-1);
    const measurement = {number:j.attempts.length+1,token:randomUUID(),parentAttemptId:prior?.token ?? jobsById.get(j.previousJobId)?.attempts.at(-1)?.token,
      authorRuntimeRevision:activeRuntimeRevision,...(reread && {reviewDraftHash:reading.hash}),
      kind:revalidate?'revalidate':copy?'local_copy':local?'local_basis':p.checkpoint.pendingRepair?.kind==='design_replan'?'design_replan':
        p.checkpoint.pendingRepair?'repair':'author',...(repairAllowance && {repairAllowance})};
    j.attempt = measurement.number;
    j.attemptToken = measurement.token;
    const valid = () => {
      if (productionLeft(p.budget)<=0 && !signal.aborted && running.has(j.stage)) void requestStop(j,'timeout').catch(()=>{});
      return j.attemptToken===measurement.token && !signal.aborted;
    };
    j.attempts.push(measurement);
    j.stage = 'running';
    let built, draft, alternatives;
    try {
      draft = await acquireDraft(j,dir,measurement,signal,valid,shape,useSaved,exitRevision);
      if (!valid()) throw Error('作者结果属于已结束的一次尝试。');
      j.times.generated = measurement.generated = clock.now();
      j.stage = 'validating';
      p.status = 'validating';
      await productionEvent(j,'validating');
      if (branch && j.request.planningFacts) await timedJourneyStage(j,'wait_for_current',{before:'validation'},signal,()=>
        waitForConfirmedWorld(j,branch,signal));
      ensureCurrent(j,branch);
      built = await validatePlayable(j,dir,draft,measurement,signal,valid,branch);
      if(j.request.upcoming && (registeredCoast(j.request)||fieldRequest(j.request))) {
        alternatives=await timedJourneyStage(j,'check_alternatives',{contentHash:path.basename(built)},signal,()=>
          (fieldRequest(j.request)?verifyFieldOptions:verifyAlternates)(j.request,draft,path.join(dir,'attempt-'+measurement.token,'checks'),
            'river/event-'+j.id.replaceAll('-',''),signal),choices=>({options:Object.keys(choices??{}).length}));
        ensureCurrent(j,branch);
      }
    } catch (error) {
      signal.throwIfAborted();
      if (j.stage==='superseded') throw error;
      measurement.error = safeFailure(error);
      if (pendingRemote(j)) {
        j.stage = p.status = 'interrupted';
        p.stop = {reason:'connection_lost',state:'unknown',at:clock.now()};
        trackUnconfirmedStop(j);
        await productionEvent(j,'provider_connection_lost');
        return;
      }
      const preflight=preflightFailure(measurement,error);
      if(preflight==='author_quota') measurement.preflight=preflight;
      else if (preflight) {
        measurement.preflight=preflight;
        await validationRecord(j,measurement,[diagnostic(error,preflight)]);
        throw error;
      }
      for (const [flag,stage] of [['capabilityGap','capability_gap'],['assetGap','asset_gap'],['budgetExhausted','budget_exhausted']]) {
        if (error[flag]) {
          j.stage = p.status = stage;
          j.error = safeFailure(error);
          await validationRecord(j,measurement,[diagnostic(error,stage)]);
          throw error;
        }
      }
      const transport=(j.stage==='running' || measurement.storyReview?.started && !measurement.storyReview.ended) && authorTransportIssue(error);
      if(transport) {
        await validationRecord(j,measurement,[diagnostic(error,transport)]);
        throw error;
      }
      if (!error.draftDiagnosed) {
        const saved = p.checkpoint.artifact, pending = p.checkpoint.pendingRepair;
        const merged = pending?.mergedArtifact, revised = pending?.kind==='design_replan' ? pending.revisedArtifact : null;
        const checked = revised ?? merged ?? saved;
        const raw = checked && error.draftPath ? JSON.parse(await loadArtifact(j,checked)) : null;
        const [matched,...related] = episodeDiagnostics(error,raw);
        const issue = matched ?? diagnostic(error,error.code==='stale_basis_repair'?error.code:error.candidate?'draft_shape':'gameplay');
        const rejectedPatch = pending?.kind==='patch' && (measurement.patch || merged);
        const issues = rejectedPatch && !issue.pointer ? pending.paths.map(pointer=>({...issue,pointer})) :
          rejectedPatch ? [issue] : [issue,...related];
        if (merged) delete pending.mergedArtifact;
        if (pending?.kind==='design_replan') pending.rejected = true;
        if (saved && !pending) {
          selectRepair(j,saved,raw,issues,measurement.error);
          p.checks = p.checks.filter(check=>check.id==='scope');
        }
        await validationRecord(j,measurement,issues,{...(rejectedPatch && {repairRejected:true,mergedArtifactHash:merged?.sha256}),
          ...(pending?.kind==='design_replan' && {designReplanRejected:true,checkedArtifactHash:revised?.sha256})});
      }
      if (measurement.kind==='local_basis' && localBasisRepair(p.checkpoint.pendingRepair)) p.checkpoint.pendingRepair.kind = 'basis_unbound';
      if (copy && !measurement.storyReview && p.checkpoint.pendingRepair) delete p.checkpoint.pendingRepair.inline;
      if (!reviewerCorrection(j) && !localBasisRepair(p.checkpoint.pendingRepair) && !canAuthor(j) && !spareRepairAllowance(j)) throw error;
      delete j.candidate;
      useSaved = false;
      p.status = 'repairing';
      await productionEvent(j,'repair_selected',{mode:p.checkpoint.pendingRepair?.kind ?? 'regenerate'});
      continue;
    }
    signal.throwIfAborted();
    j.times.validated = measurement.validated = clock.now();
    if(j.request.upcoming) {
      const artifact=await saveArtifact(dir,'attempt-'+measurement.token+'/prepared.json',JSON.stringify(draft),{
        jobId:j.id,kind:'prepared',at:clock.now(),parentArtifactHash:p.checkpoint.artifact?.sha256});
      signal.throwIfAborted();
      ensureCurrent(j,branch);
      j.times.prepared ??= clock.now();
      j.prepared={artifact,...(alternatives && {alternatives}),contentHash:path.basename(built),waitingSince:clock.now(),attemptId:measurement.token};
      j.stage=p.status='prepared';
      stopProduction(p.budget);
      updateDeadline(j);
      clearProductionTimers(j);
      p.upcomingTiming.activeProductionMs=upcomingTiming(j).activeProductionMs;
      await productionEvent(j,'upcoming_prepared',{preparedArtifactHash:artifact.sha256,privateContentHash:j.prepared.contentHash});
      return;
    }
    j.name = draft.name;
    j.arrival = draft.arrival;
    j.hash = path.basename(built);
    await timedJourneyStage(j,'final_publish',{contentHash:j.hash},signal,timing=>publishBuilt(built,async () => {
      if (branch && j.request.planningFacts) await timedJourneyStage(j,'wait_for_current',{before:'publication'},signal,()=>
        waitForConfirmedWorld(j,branch,signal));
      signal.throwIfAborted();
      if (!valid() || j.stage !== 'validating') throw Error('投递已取消。');
      j.stage = 'publishing';
      p.status = 'packaging';
      await productionEvent(j,'publishing');
      if (!valid()) throw Error('投递已取消。');
      ensureCurrent(j,branch);
    },{
      check:() => {
        if (!valid()) throw Error('投递已取消。');
        ensureCurrent(j,branch);
        timing.point('ensure_current',{factsRevision:branch?.latest?.snapshotStateRevision ?? null});
      },
      done:() => {
        timing.point('offer_registered',{contentHash:j.hash});
        j.stage = 'published';
        p.status = 'staged';
        j.times.published = clock.now();
        stageUnit(p.budget,p.unitId,j.hash);
        clearProductionTimers(j);
        markMilestone(j,'staged',j.hash);
      }
    }));
    if (j.withdrawOnPublication || j.candidate && latestProblem(j,branch))
      delivery(j,await requestWithdrawal(j.request.target,j.hash));
    await productionEvent(j,'staged',{contentHash:j.hash});
    return;
  }
}

function completeUpcomingPublication(j) {
  const p=j.production;
  Object.assign(j,j.binding);
  delete j.binding;
  delete j.prepared;
  j.stage='published';
  p.status='staged';
  j.times.published=clock.now();
  stageUnit(p.budget,p.unitId,j.hash);
  markMilestone(j,'staged',j.hash);
}

async function promoteUpcoming(j,branch,context) {
  const p=j.production, {snapshot,binding,result}=context, {artifact}=j.prepared;
  const dir=generationDirectory(j), signal=new AbortController().signal;
  const timing=p.upcomingTiming ??= {};
  const started=clock.monotonic(), used=productionUsed(p.budget);
  j.times.binding ??= clock.now();
  timing.preparedResidenceMs=(timing.preparedResidenceMs ?? 0)+Math.max(0,clock.now()-j.prepared.waitingSince);
  j.stage=p.status='binding';
  j.bindingStartedWithMs=used;
  j.attemptToken=j.prepared.attemptId;
  startProduction(p.budget);
  const finish=()=>{
    stopProduction(p.budget);
    updateDeadline(j);
    timing.bindingMs=(timing.bindingMs ?? 0)+Math.max(0,Math.floor(clock.monotonic()-started));
    timing.bindingBudgetMs=(timing.bindingBudgetMs ?? 0)+productionUsed(p.budget)-used;
    delete j.bindingStartedWithMs;
    timing.activeProductionMs=upcomingTiming(j).activeProductionMs;
  };
  let phase='validation';
  const check=()=>{
    const current=liveOrder(branch);
    if(j.stage!=='binding' || j.production.stop || controlInvalidates(j) || process.env.RIVERSIDE_AUTONOMY==='off' ||
      !sameUpcoming(j.request.upcoming,current?.plan) ||
      current.binding?.eventId!==binding.eventId || branch.latest!==snapshot || !branch.fresh())
      throw Object.assign(Error('下一站或世界记录已经更新，等待新的接入检查。'),{code:'binding_snapshot_advanced'});
    if(productionLeft(p.budget)<=0) throw Object.assign(Error('这次制作已经用完可用时间。'),{code:'binding_budget_exhausted'});
    const problem=j.binding && latestProblem(j.binding,branch);
    if(problem) throw Error(problem);
  };
  try {
    await productionEvent(j,'upcoming_binding',{bindingEventId:binding.eventId,parentResultEventId:result.eventId,
      factsRevision:snapshot.snapshotStateRevision,preparedArtifactHash:artifact.sha256});
    check();
    const request=upcomingBindingRequest(j,branch,context);
    if(!request) throw Error('原来的出发地点在当前世界不可用。');
    const {draft,variant}=(fieldRequest(j.request)?bindField:bindCoast)(j.request,request,JSON.parse(await loadArtifact(j,artifact)),j.prepared.alternatives);
    const suffix=p.lastBindingAttempt===j.attempt?'-'+randomUUID():'';
    p.lastBindingAttempt=j.attempt;
    const candidateDir=path.join(dir,'binding-'+j.attempt+suffix);
    const write=draft._mechanic?writeMechanic:writeEpisode;
    const info={preparedArtifactHash:artifact.sha256,factsRevision:snapshot.snapshotStateRevision,...(variant && {variant})};
    const play=await timedJourneyStage(j,'write_episode',{...info,promotion:true},signal,()=>
      write(candidateDir,draft,request,'river/event-'+j.id.replaceAll('-','')));
    check();
    const rebound=rebindUpcomingIntentRead(request,branch,draft.authorBasis);
    if(rebound) request.upcomingIntentBinding={...rebound.mapping,originalPlanPredicates:j.request.planPredicates};
    const bound={id:j.id,source:j.source,model:j.model,request,basis:j.basis,authorBasis:rebound?.basis ?? draft.authorBasis};
    const candidate=await timedJourneyStage(j,'bind_candidate',{...info,promotion:true},signal,()=>bindCandidate(candidateDir,bound,branch,play),
      value=>({readPredicates:value.readPredicates}));
    const built=await timedJourneyStage(j,'pack_candidate',{...info,promotion:true},signal,()=>packCandidate(candidateDir,j.request.target,snapshot.buildId));
    check();
    const coastUse=adoptedComponent(j.request,request,draft);
    j.binding={request,candidate,play,buildId:snapshot.buildId,hash:path.basename(built),name:draft.name,arrival:draft.arrival,
      ...(coastUse && {coastUse})};
    phase='publication';
    await productionEvent(j,'upcoming_binding_checked',{...info,coastUse,contentHash:j.binding.hash,upcomingIntentBinding:rebound?.mapping});
    await timedJourneyStage(j,'final_publish',{...info,promotion:true,contentHash:j.binding.hash},signal,timing=>
      publishBuilt(built,()=>branch.tail,{
        serialize:work=>branch.enqueue(work),
        check:offer=>{
          if(j.binding?.hash!==path.basename(built) || j.binding.hash!==offer.contentHash ||
            key(offer.target)!==key(branch.target) || j.binding.buildId!==branch.latest?.buildId)
            throw Error('等待接入的内容已经改变。');
          check();
          timing.point('ensure_current',{factsRevision:snapshot.snapshotStateRevision});
        },
        done:()=>{
          finish();
          completeUpcomingPublication(j);
          timing.point('offer_registered',{contentHash:j.hash});
        }
      }));
  } catch(error) {
    if(j.stage==='published') throw error;
    finish();
    delete j.binding;
    if(j.stage==='cancelled') return;
    if(error.code==='binding_budget_exhausted'){
      j.stage=p.status='timed_out';
      j.times.timedOut=clock.now();
      await productionEvent(j,'binding_budget_exhausted',{preparedArtifactHash:artifact.sha256});
      return;
    }
    if(error.code==='binding_snapshot_advanced') {
      j.stage=p.status='prepared';
      j.prepared.waitingSince=clock.now();
      await productionEvent(j,'upcoming_binding_deferred',{reason:safeFailure(error)});
      return;
    }
    if(phase==='publication'){
      // A disk or offer registration error is neither a content conflict nor
      // a fresh fact. Keep the sealed draft for an explicit, local-only retry.
      j.stage=p.status='failed';
      j.error='下一站已写好，但本机没能保存通路。检查文件夹可写、空间足够后，再点继续。';
      j.failureDetail=safeFailure(error);
      j.prepared.waitingSince=clock.now();
      delete j.attemptToken;
      await productionEvent(j,'binding_publish_failed',{code:error.code??null,preparedArtifactHash:artifact.sha256});
      return;
    }
    j.stage=p.status='stale';
    j.replanUpcoming='依据最新已发生的事实重拟下一站。接入检查：'+safeFailure(error);
    p.checkpoint.previousArtifact=p.checkpoint.artifact;
    delete p.checkpoint.artifact;
    delete p.checkpoint.partialArtifact;
    delete p.checkpoint.pendingRepair;
    delete p.checkpoint.recoveredOutput;
    delete p.checkpoint.providerSessionId;
    delete j.prepared;
    delete j.candidate;
    await productionEvent(j,'upcoming_binding_stale',{reason:safeFailure(error),preparedArtifactHash:artifact.sha256});
    schedulePlans();
    return;
  }
  await productionEvent(j,'staged',{contentHash:j.hash,bindingEventId:binding.eventId,parentResultEventId:result.eventId});
  delete j.attemptToken;
}

// The state file drives recovery. Re-save a terminal state if the first
// snapshot or journal write failed. Use a fresh sequence in case the first
// event was already appended before its checkpoint failed.
async function persistSettled(j) {
  try {
    if(j.stage==='prepared') await persist(j);
    else await productionEvent(j,j.stage);
  } catch (error) {
    await productionEvent(j,'settled_retry',{stage:j.stage,errorCode:error.code ?? null}).catch(reportReconcileError);
  }
}

async function drain() {
  if (working) return;
  working = true;
  try {
    while (waiting.length) {
      const j = waiting.shift();
      if (j.stage !== 'queued' || j.production.stop) continue;
      const ctl = new AbortController(), p = j.production;
      controllers.set(j.id,ctl);
      try {
        await produce(j,ctl,generationDirectory(j));
      } catch (error) {
        if (!p.stop && !['cancelled','superseded','capability_gap','asset_gap','budget_exhausted','published'].includes(j.stage)) {
          j.stage = 'failed';
          if (!['waiting_auth','waiting_approval'].includes(p.status)) p.status = 'failed';
          j.failureDetail = safeFailure(error);
          j.error = generationFailure(j.stage);
        }
      } finally {
        if (p.stop?.state === 'requested') {
          const stopped = checkStop.get(j);
          try {
            let receipt = {state:'confirmed_stopped',providerSessionResumable:null};
            const run = p.checkpoint.remoteRun;
            const knownFinished = run && run.attemptId===j.attemptToken && run.phase===p.stop.phase &&
              (run.submissionState==='not_submitted' || !!run.handledAt || run.status==='stopped');
            if (j.source!=='mock' && p.stop.authorWorkPending && !knownFinished)
              receipt = await authors.finishInterrupt(j.request.target,j.request.authorConfig,ctl.signal) ?? {state:'unknown'};
            await finishStop(j,receipt);
            if (j.source!=='mock') await authorUsage(j.request.target).settleInterrupted(j.id).catch(()=>{});
            stopped?.resolve();
          } catch(error) {
            await finishStop(j,{state:'unknown'}).catch(()=>{});
            stopped?.reject(error);
          }
        } else if (j.stage !== 'published' && j.stage!=='prepared' && p.stop?.state!=='unknown') {
          stopProduction(p.budget);
          clearProductionTimers(j);
          await persistSettled(j);
        }
        delete j.attemptToken;
        if(j.stage==='prepared') await persistSettled(j);
        idleSince = clock.now();
        controllers.delete(j.id);
        if(j.stage==='prepared')wakeLocal(observationsFor(j.request.target));
        if (p.stop?.state==='unknown' && pendingRemote(j) && p.checkpoint.remoteRun.providerTurnId)
          void reconcileRemote(j).catch(reportReconcileError);
      }
    }
  } finally {
    working = false;
    schedulePlans();
  }
}
function abortable(signal, work) {
  if (signal.aborted) { work.catch(() => {}); return Promise.reject(signal.reason); }
  const aborted = Promise.withResolvers();
  const reject = () => aborted.reject(signal.reason);
  signal.addEventListener('abort', reject, {once:true});
  return Promise.race([work, aborted.promise]).finally(() => signal.removeEventListener('abort', reject));
}
export async function controlGeneration(raw) {
  const control=generationControlSchema.parse(raw), {target,jobId,revision}=control, k=key(target);
  const previous=generationControls.get(k);
  if(previous && previous.revision>=revision) return previous.done;
  const jobs=[...(automatic.get(k) ?? []),byTarget.get(k)].filter(Boolean);
  const branch=observationsFor(target);
  const installed=new Set(Object.values(branch?.latest ? observedFacts(branch).packages : {}));
  const old=jobs.filter(j=>j.request.upcoming?j.id===jobId:(j.request.snapshotStateRevision ?? -1)<revision);
  const newest=old.filter(j=>j.stage==='published' && !j.deliveryState && !installed.has(j.hash))
    .sort((a,b)=>b.times.submitted-a.times.submitted)[0];
  const cancellations=Promise.all(old.filter(j=>running.has(j.stage) || j.stage==='suspended' ||
    (j.id===jobId && resumable.has(j.stage)) ||
    j.stage==='published' && !installed.has(j.hash) && (j.id===jobId || !jobId && j===newest)).map(async j=>{
    j.controlled=true;
    await cancelRun(j);
  }));
  const saved=(previous?.done.catch(()=>{}) ?? Promise.resolve()).then(async()=>{
    await mkdir(controlBase,{recursive:true});
    const temp=path.join(controlBase,randomUUID()+'.tmp');
    await writeFile(temp,JSON.stringify(control));
    await replaceSnapshot(temp,path.join(controlBase,target.worldId+'.'+target.branchId+'.json'));
  });
  const done=Promise.allSettled([cancellations,saved]).then(results=>{
    const failed=results.find(result=>result.status==='rejected');
    if(failed) throw failed.reason;
    return {revision};
  });
  generationControls.set(k,{...control,done});
  try {
    return await done;
  } catch (error) {
    if(generationControls.get(k)?.done===done) generationControls.delete(k);
    throw error;
  }
}
function draftControlJob({worldId,branchId,jobId}) {
  const j = jobsById.get(jobId);
  if (!j || key(j.request.target) !== key({worldId,branchId})) return null;
  return j;
}

export async function pauseJourney(raw) {
  const j = draftControlJob(draftControlSchema.parse(raw));
  if (!j || !j.production || j.controlled) return summary(j);
  await requestStop(j,'pause');
  return summary(j);
}

export async function reconcileJourney(raw) {
  const control = reconcileDraftSchema.parse(raw), j = draftControlJob(control);
  const p = j?.production, run = p?.checkpoint.remoteRun;
  if (!run || p.stop?.state!=='unknown') return summary(j);
  if (control.stop) {
    if (!run.providerTurnId || !authorLifecycle(run.route,run.adapterId)?.canRequestStop())
      throw Error('当前作者连接不能替你停止这一轮。可以在作者工具里停工后重新查询。');
    if (['restart','connection_lost'].includes(p.stop.reason)) p.stop.reason = 'pause';
    await productionEvent(j,'stop_requested_again',{reason:p.stop.reason,providerTurnId:run.providerTurnId});
  }
  await reconcileRemote(j,control.stop);
  return summary(j);
}

export async function resumeJourney(raw) {
  const control = resumeDraftSchema.parse(raw), j = draftControlJob(control);
  if (!j || !canResume(j)) return summary(j);
  if(!j.prepared && !control.useCurrentAuthor && !control.authorPreference && changedConnection(j)) return summary(j);
  const p = j.production;
  const branch = observationsFor(j.request.target);
  if (j.request.planningFacts && !branch?.latest) throw Error('世界记录正在同步，请稍后继续制作。');
  const changed=j.request.upcoming ? !sameUpcoming(j.request.upcoming,selectedUpcoming(branch)?.plan) :
    j.request.journey && branch?.latest?.worldSummary.world?.chapter?.intentEventId !== j.request.journey.intentEventId;
  if (changed) {
    j.stage = p.status = 'superseded';
    await productionEvent(j,'superseded',{reason:'changed_intent'});
    return summary(j);
  }
  const savedConfig = j.request.authorConfig;
  const preference = control.authorPreference ?? j.request.authorPreference;
  // A stopped host draft belongs to the game. Its next turn must be claimable by the current chat.
  const selected = savedConfig?.route === 'host' || control.useCurrentAuthor || control.authorPreference
    ? authorSettings({...j.request,authorPreference:preference}) : undefined;
  if (p.budget.reserveForReviewMs && !control.extensionMs) throw Error('剩余制作时间不足一次审读，需要确认追加预算。');
  if (control.extensionMs) {
    extendProduction(p.budget,control.extensionMs);
    delete p.budget.reserveForReviewMs;
  }
  if (productionLeft(p.budget)<=0) throw Error('制作时间已经用完。需要追加预算才能继续。');
  if(j.prepared && j.request.upcoming) {
    delete j.times.timedOut;
    delete p.stop;
    j.stage=p.status='prepared';
    delete j.error;delete j.failureDetail;
    j.prepared.waitingSince=clock.now();
    await productionEvent(j,'resumed',{localBinding:true});
    schedulePlans();
    return summary(j);
  }
  if(finalCopyReview(j)) {
    const pending=p.checkpoint.pendingRepair;
    p.checkpoint.finalCopyReview={token:pending.reviewAttemptId,hash:pending.baseDraftHash};
  }
  if(canRetryReading(j)) p.checkpoint.interruptedReview=unfinishedReading(j);
  if (control.authorPreference) j.request.authorPreference = preference;
  if (selected && selected.fingerprint !== savedConfig?.fingerprint) {
    j.request.authorConfig = selected;
    j.source = selected.route;
    p.runIdentity = null;
    delete p.checkpoint.providerSessionId;
  }
  if (p.stop?.providerSessionResumable !== true) delete p.checkpoint.providerSessionId;
  if (['confirmed_stopped','local_delivery_revoked'].includes(p.stop?.state) && p.stop.reason==='pause') p.pausedMs = (p.pausedMs ?? 0) + clock.now()-p.stop.settledAt;
  delete p.hostActivity;
  delete p.hostLastReportAt;
  delete p.stop;
  delete j.error;
  delete j.failureDetail;
  delete j.times.timedOut;
  delete j.restartUpcoming;
  j.resumeSaved = true;
  j.stage = p.status = 'queued';
  if(!j.request.upcoming) startProduction(p.budget);
  updateDeadline(j);
  waiting.push(j);
  try { await productionEvent(j,'resumed'); }
  catch (error) {
    j.stage = p.status = 'interrupted';
    stopProduction(p.budget);
    throw error;
  }
  if(!j.request.upcoming) armProduction(j);
  void drain();
  return summary(j);
}

async function saveCancellation(j) {
  // Concurrent heartbeats share the write. A failed write leaves a retry marker,
  // so the in-memory 'cancelled' stage cannot turn the next heartbeat into a false ack.
  const pending = pendingCancellations.get(j);
  if (pending) return pending;
  const saved = productionEvent(j,'cancelled');
  pendingCancellations.set(j,saved);
  try {
    await saved;
    pendingCancellations.delete(j);
  } catch (error) {
    pendingCancellations.set(j,null);
    throw error;
  }
}

async function cancelRun(j,reason='cancel') {
  if (pendingCancellations.has(j)) return saveCancellation(j);
  if (running.has(j.stage)) await requestStop(j,reason);
  else if (j.stage==='published' && j.hash && !j.deliveryState) {
    delivery(j,await requestWithdrawal(j.request.target,j.hash));
    await productionEvent(j,'offer_withdrawn');
  } else if (resumable.has(j.stage) || ['prepared','binding','stale'].includes(j.stage)) {
    if(j.stage==='prepared' && j.prepared && j.production?.upcomingTiming) {
      const timing=j.production.upcomingTiming;
      timing.preparedResidenceMs=(timing.preparedResidenceMs ?? 0)+Math.max(0,clock.now()-j.prepared.waitingSince);
    }
    j.stage = 'cancelled';
    j.times.cancelled = clock.now();
    if (j.production) j.production.status = 'cancelled';
    await saveCancellation(j);
  }
}

export async function cancelJourney(raw) {
  const {jobId, ...rest} = raw, target = targetSchema.parse(rest), k = key(target);
  const j = jobId ? jobsById.get(z.uuid().parse(jobId)) : byTarget.get(k) ?? automatic.get(k)?.at(-1);
  if (j && key(j.request.target) !== k) return null;
  if (!j) return null;
  await cancelRun(j);
  return summary(j);
}
export async function confirmOffer(raw) {
  const receipt = await saveOfferDecision(raw);
  const job = [...jobsById.values()].find(j => j.hash===receipt.offerId && key(j.request.target)===key(receipt.target));
  if (job) {
    delivery(job,receipt.decision === 'activated' ? 'already_activated' : 'declined');
    if(receipt.decision==='activated') job.times.activationAcknowledged??=clock.now();
    await productionEvent(job,receipt.decision==='activated'?'activation_acknowledged':'offer_declined');
  }
  schedulePlans();
  return receipt;
}
export async function journeyEvent(raw) {
  const event = eventSchema.parse(raw),
    isClientTiming = ['received','ready','safeToActivate'].includes(event.kind),
    lookupByHash = isClientTiming || ['entered','met'].includes(event.kind),
    targetKey = key(event.target),
    j = lookupByHash && event.detail ?
      [...jobsById.values()].find(job=>key(job.request.target)===targetKey && job.hash===event.detail) : event.origin
      ? automatic
          .get(targetKey)
          ?.findLast(
            (job) =>
              job.request.story?.origin === event.origin &&
              (event.kind !== 'ready' || job.hash === event.detail)
          )
      : byTarget.get(targetKey);
  if (!j || j.events.some((e) => e.eventId === event.eventId)) return summary(j);
  if (lookupByHash && event.detail !== j.hash) return summary(j);
  const hasNewClientTiming = isClientTiming && event.clientTimingId && !j.clientTiming?.[event.kind];
  if (event.kind !== 'wait' && event.kind !== 'played' && j.times[event.kind] && !hasNewClientTiming) return summary(j);
  const at = Math.max(j.times.submitted, Math.min(event.at, Date.now()));
  if (event.kind !== 'wait' && event.kind !== 'played') j.times[event.kind] ??= at;
  if (hasNewClientTiming) {
    j.clientTiming ??= {};
    j.clientTiming[event.kind] = {at,clientAt:event.at,receivedByServerAt:clock.now(),
      clientTimingId:event.clientTimingId,monotonicSinceReceivedMs:event.duration ?? null};
  }
  if (j.events.length < 300)
    j.events.push({
      kind: event.kind,
      at,
      detail: event.detail,
      duration: event.duration,
      eventId: event.eventId
    });
  await productionEvent(j,event.kind==='ready'?'resources_ready':'player_receipt',{receiptKind:event.kind});
  return summary(j);
}
