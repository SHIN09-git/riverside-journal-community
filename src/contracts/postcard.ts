import {z} from 'zod';

// One local performance preserved on a reading. No world permissions, goods,
// route approvals or invitations can be represented here.
export const postcard=z.strictObject({
  version:z.literal(1),
  stop:z.enum(['oven','reef','ice','sail','stage']),
  moves:z.array(z.number().int().min(0).max(19)).min(1).max(128),
  voices:z.array(z.number().int().min(0).max(4).nullable()).length(4).optional()
});
export type Postcard=z.infer<typeof postcard>;
