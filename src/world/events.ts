import { experienceStep, playerEvent, type EventDetail, type PlayerEventV2 } from '../contracts/observation';
import type { World } from './store';

type Origin = PlayerEventV2['origin'];
export const eventIdAt = (world: World, seq: number) => world.branchId + ':' + seq;
export function containsEvent(world:World,id:string) {
  const [branch,number]=id.split(':'),seq=Number(number);
  const through=branch===world.branchId?world.eventSeq:world.ancestry.find(a=>a.branchId===branch)?.throughEventSeq;
  return through!==undefined && Number.isSafeInteger(seq) && seq>=1 && seq<=through && id===branch+':'+seq;
}

function changedFacts(before: World, after: World) {
  const keys: string[] = [];
  function compare(prefix: string, a: unknown, b: unknown) {
    if (a === b) return;
    if (Array.isArray(a) || Array.isArray(b)) {
      if (JSON.stringify(a) !== JSON.stringify(b)) keys.push(prefix);
    } else if ((a && typeof a === 'object') || (b && typeof b === 'object')) {
      const left = (a ?? {}) as Record<string, unknown>, right = (b ?? {}) as Record<string, unknown>;
      for (const k of new Set([...Object.keys(left), ...Object.keys(right)])) compare(prefix + '.' + k, left[k], right[k]);
    } else keys.push(prefix);
  }
  for (const k of ['player','facts','quest','entities','encounters','whitebriar','abilities','elderLead','intentEvents','ferryErrand','errands','decisions','visitors','activePackages','moduleStates','mechanisms','gameTick','waterDay','edits','pinnedGoal','firstPassages','promiseLedger','chapters','upcomingPlan'] as const)
    compare(k, before[k], after[k]);
  return keys;
}

export function appendEvent(before: World, next: World, category: PlayerEventV2['category'], text: string,
  detail: EventDetail, origin: Origin = 'player', collect?: PlayerEventV2[], intermediate = false) {
  const eventSeq = ++next.eventSeq;
  const eventId = eventIdAt(next, eventSeq);
  const step = experienceStep(detail,origin);
  const ref = step && next.activePackages.find(p => p.regionId === step.regionId);
  const causes = new Set(detail.causeEventIds);
  if (step && ref) {
    const previous = Object.values(next.experienceLedger ?? {}).reverse().find(x => x.contentHash === ref.contentHash);
    if (previous) causes.add(previous.eventId);
  }
  const event = playerEvent.parse({
    ...detail, schemaVersion: 2, worldId: next.worldId, branchId: next.branchId, gameTick: next.gameTick ?? 0,
    eventSeq, eventId, actorId: detail.actorId ?? origin, origin, category, text,
    causeEventIds: [...causes], factsChanged: changedFacts(before, next)
  });
  if (step && ref) {
    (next.experienceLedger ??= {})[[ref.contentHash,step.nodeId,eventId].join('|')] =
      {...step,contentHash:ref.contentHash,eventId,eventSeq,summary:text};
  }
  collect?.push(event);
  if(detail.kind==='invitation_changed' || detail.kind==='news_wait_started' || detail.kind==='news_wait_ended') return eventId;
  next.history.push({ seq: eventSeq, eventId, kind: category, text,
    ...(origin !== 'player' && { origin: 'world' as const }), ...(intermediate && { intermediate: true as const }) });
  if (next.history.length > 50) next.history.shift();
  return eventId;
}
