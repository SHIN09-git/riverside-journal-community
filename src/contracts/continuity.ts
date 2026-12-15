import {z} from 'zod';

const id=z.string().min(1).max(200),count=z.number().int().nonnegative();
export const practice=z.strictObject({
  kind:z.string().regex(/^[a-z][a-z0-9-]{0,44}$/),mode:z.enum(['manual','assisted','skipped','unknown']),
  handsOn:z.boolean(),steps:count,elapsedMs:count
});
export type Practice=z.infer<typeof practice>;

// Cumulative screen time per browser page. Mutually exclusive and monotonic.
export const screenTotals=z.strictObject({field:count,dialogue:count,instrument:count,
  menu:count,tutorial:count,readback:count,wait:count});
export type ScreenTotals=z.infer<typeof screenTotals>;

// Separate, non-authoritative telemetry. Contains no free-form player text.
export const readingMark=z.strictObject({
  version:z.literal(1),worldId:z.uuid(),branchId:z.uuid(),run:z.uuid(),seq:count,
  at:count,tick:z.number().nonnegative(),origin:z.number().nonnegative(),
  kind:z.enum(['leadShown','later','refused','expired','intentExpressed','offerAccepted','arcAccepted','derived',
    'parentResult','bindingReady','packageLoaded','safeToActivate','activated','playable','gateOpen','departureDemand',
    'entered','controllable','firstAction','resolved','withdrawn','superseded','interrupted','resumed','loadFailed','operation']),
  order:id.optional(),chapter:id.optional(),planId:z.uuid().optional(),revision:count.optional(),trigger:id.optional(),
  eventId:id.optional(),hash:z.string().regex(/^[a-f0-9]{64}$/).optional(),region:id.optional(),
  screens:screenTotals.optional(),
  reason:z.string().regex(/^[a-zA-Z0-9_-]{1,56}$/).optional(),activity:practice.optional()
});
export type ReadingMark=z.infer<typeof readingMark>;
export type Mark=Pick<ReadingMark,'kind'> & Partial<Omit<ReadingMark,'kind'|'version'|'worldId'|'branchId'|'run'|'seq'|'at'|'tick'|'origin'>>;
