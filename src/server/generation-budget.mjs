export const generationClock = {
  now: () => Date.now(),
  monotonic: () => performance.now(),
  schedule: (callback, milliseconds) => setTimeout(callback, milliseconds).unref(),
  clear: timer => clearTimeout(timer)
};

const profiles = {
  standard: {soft: 240_000, hard: 600_000},
  large: {soft: 480_000, hard: 1_200_000}
};
const ticks = new WeakMap();

function limit(value) {
  const milliseconds = Number(value);
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 1 || milliseconds > 2_147_483_647)
    throw Error('作者任务总期限无效。');
  return milliseconds;
}

export function newProductionBudget(profile, kind, units = 1) {
  const {soft, hard} = profiles[profile];
  const legacyLimits = {
    content: limit(process.env.RIVERSIDE_CONTENT_DEADLINE_MS ?? hard),
    code: limit(process.env.RIVERSIDE_CODE_DEADLINE_MS ?? hard)
  };
  const initialLimitMs = legacyLimits[kind];
  return {profile, requestStartedAt: generationClock.now(), softLimitMs: soft,
    initialLimitMs, approvedProductionLimitMs: initialLimitMs, productionBudgetUsedMs: 0,
    chargedSince: null, extensions: [], settledUnits: [], unitStartedAtMs: 0, plannedUnits: units,
    legacyLimits};
}

export function useProductionKind(budget, kind) {
  if (budget.extensions.length || budget.settledUnits.length) return;
  const milliseconds = budget.legacyLimits[kind];
  budget.initialLimitMs = milliseconds;
  budget.approvedProductionLimitMs = milliseconds;
}

export function startProduction(budget, startedAt = generationClock.now()) {
  if (ticks.has(budget)) return;
  budget.chargedSince = startedAt;
  ticks.set(budget, generationClock.monotonic());
}

export function productionUsed(budget) {
  const start = ticks.get(budget);
  const elapsed = start === undefined ? 0 : Math.max(0, generationClock.monotonic() - start);
  return Math.min(budget.approvedProductionLimitMs, budget.productionBudgetUsedMs + Math.floor(elapsed));
}

export function productionLeft(budget) {
  return Math.max(0, budget.approvedProductionLimitMs - productionUsed(budget));
}

export function stopProduction(budget) {
  budget.productionBudgetUsedMs = productionUsed(budget);
  budget.chargedSince = null;
  ticks.delete(budget);
}

// A restart has no monotonic tick for the old process. When there is no confirmed
// stop, bound the unknown interval by its last durable timestamp and hard limit.
export function recoverProduction(budget, stoppedAt) {
  if (budget.chargedSince !== null) {
    const elapsedSinceWrite = Math.max(0, (stoppedAt ?? generationClock.now()) - budget.savedAt);
    budget.productionBudgetUsedMs = Math.min(budget.approvedProductionLimitMs,
      budget.productionBudgetUsedMs + elapsedSinceWrite);
  }
  if (budget.syncSince!=null) {
    budget.pureSyncMs=(budget.pureSyncMs ?? 0)+Math.max(0,budget.savedAt-budget.syncSince);
    delete budget.syncSince;
  }
  stopProduction(budget);
}

export function budgetSnapshot(budget) {
  return {...budget, productionBudgetUsedMs: productionUsed(budget), savedAt: generationClock.now()};
}

export function budgetView(budget) {
  const {profile, softLimitMs, initialLimitMs, approvedProductionLimitMs, extensions, settledUnits, plannedUnits,
    requestStartedAt, unitStartedAtMs, softExceededAt} = budget;
  const productionBudgetUsedMs = productionUsed(budget);
  return {profile, softLimitMs, initialLimitMs, approvedProductionLimitMs, productionBudgetUsedMs,
    requestWallElapsedMs: Math.max(0, generationClock.now() - requestStartedAt),
    unitProductionMs: productionBudgetUsedMs - unitStartedAtMs,
    pureSyncMs: (budget.pureSyncMs ?? 0)+(budget.syncSince==null ? 0 : Math.max(0,generationClock.now()-budget.syncSince)),
    ...(budget.reserveForReviewMs && {reserveForReviewMs:budget.reserveForReviewMs}),
    remainingProductionMs: approvedProductionLimitMs - productionBudgetUsedMs,
    softExceeded: !!softExceededAt, extensions, settledUnits, plannedUnits};
}

export function extendProduction(budget, milliseconds) {
  if (budget.extensions.length || milliseconds > budget.initialLimitMs)
    throw Error('这次制作只能追加一次预算，最多追加原预算的时长。');
  budget.extensions.push({at: generationClock.now(), addedMs: milliseconds, reason: 'player_approved'});
  budget.approvedProductionLimitMs += milliseconds;
}

export function stageUnit(budget, unitId, contentHash) {
  stopProduction(budget);
  if (budget.settledUnits.some(unit => unit.unitId === unitId)) return;
  budget.settledUnits.push({unitId, contentHash, at: generationClock.now(),
    productionMs: budget.productionBudgetUsedMs - budget.unitStartedAtMs});
}

export function nextUnitBudget(previous) {
  const budget = structuredClone(previous);
  budget.unitStartedAtMs = budget.productionBudgetUsedMs;
  return budget;
}
