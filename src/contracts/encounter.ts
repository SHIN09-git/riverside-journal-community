import {z} from 'zod';

const coord=z.number().int().min(0).max(63);
const tile=z.strictObject({x:coord,y:coord});
export const encounterBehavior=z.enum(['pursue','mark','guard']);
export const encounterDesign=tile.extend({
  id:z.string().min(1).max(160), name:z.string().trim().min(1).max(24),
  behavior:encounterBehavior, loot:z.enum(['grain','herb']),
  assetId:z.string().max(80).nullable().optional()
});
export type EncounterDesign=z.infer<typeof encounterDesign>;
const encounter=encounterDesign.extend({
  regionId:z.string().min(1).max(160), home:tile, hp:z.number().int().min(0).max(5),
  aim:tile.nullable(), drop:tile.nullable(), dodges:z.number().int().nonnegative(),
  actionId:z.string().optional(),
  guard:z.strictObject({kind:z.enum(['line','shock']),tiles:z.array(tile).max(6),ticks:z.number().int().min(0).max(2),
    recovery:z.number().int().min(0).max(3)}).optional()
});
export type Encounter=z.infer<typeof encounter>;
export const encounterBook=z.strictObject({
  members:z.record(z.string(),encounter), grace:z.number().int().min(0).max(2)
});
export type EncounterBook=z.infer<typeof encounterBook>;
