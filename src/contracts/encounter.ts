import {z} from 'zod';

export const foxTrip='去秋灯岭找一只会点灯的狐狸，不要伤它。我想知道它每晚在给谁照路。';
const coord=z.number().int().min(0).max(63);
const tile=z.strictObject({x:coord,y:coord});
export const encounterBehavior=z.enum(['pursue','mark','guard','charge','moth','fox']);
export const isWatchSpirit=(behavior:string,name:string)=>behavior==='mark' && /盾|护符|镜灵|镜怪|飞盘|徽记/u.test(name);
export const encounterRange=(behavior:z.infer<typeof encounterBehavior>)=>behavior==='mark'?3:behavior==='moth'||behavior==='fox'?4:5;
export const encounterDesign=tile.extend({
  id:z.string().min(1).max(160), name:z.string().trim().min(1).max(24),
  behavior:encounterBehavior, loot:z.enum(['grain','herb']),
  assetId:z.string().max(80).nullable().optional()
});
export type EncounterDesign=z.infer<typeof encounterDesign>;
const encounter=encounterDesign.extend({
  regionId:z.string().min(1).max(160), home:tile, hp:z.number().int().min(0).max(5),
  aim:tile.nullable(), drop:tile.nullable(), dodges:z.number().int().nonnegative(),
  observation:z.enum(['waiting','evade','friendly','trace']).optional(),
  actionId:z.string().optional(),
  guard:z.strictObject({kind:z.enum(['line','shock','rush','ring','bloom','prints']),tiles:z.array(tile).min(1).max(8),ticks:z.number().int().min(0).max(2),
    center:tile.optional(),heldCenter:z.literal(true).optional(),
    recovery:z.number().int().min(0).max(3)}).optional()
});
export type Encounter=z.infer<typeof encounter>;
export const encounterBook=z.strictObject({
  members:z.record(z.string(),encounter), grace:z.number().int().min(0).max(2)
});
export type EncounterBook=z.infer<typeof encounterBook>;
