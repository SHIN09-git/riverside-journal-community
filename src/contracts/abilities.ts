import {z} from 'zod';

export const abilityId=z.enum(['ability/quick-step','ability/brace']);
export type AbilityId=z.infer<typeof abilityId>;
export const abilities={
  'ability/quick-step':{name:'快速侧步',cooldown:3},
  'ability/brace':{name:'稳住格挡',cooldown:4}
} as const;

export const abilityState=z.strictObject({
  version:z.literal(1), learned:abilityId.optional(), trial:abilityId.optional(),
  cooldown:z.number().int().min(0).max(4).optional(),
  brace:z.enum(['up','right','down','left']).optional(),
  braceTurns:z.number().int().min(1).max(2).optional(),
  practice:z.boolean().optional()
});
