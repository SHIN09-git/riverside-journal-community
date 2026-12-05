import { z } from 'zod';

export const supplyStatus = z.enum(['available','active','declined','donated','sold','kept']);
export function supplyStatusFor(quest: {stage:'available'|'active'|'declined'} | {stage:'complete';outcome:'donated'|'sold'|'kept'}) {
  return quest.stage==='complete' ? quest.outcome : quest.stage;
}

export const elderRoutes = {
  reeds: { label: '我去芦湾找药船', subject:'芦湾的药船',detail: '桑婆婆想知道芦湾那条药船靠在什么地方。' },
  terraces: { label: '我去梯田找粮仓',subject:'梯田的粮仓', detail: '桑婆婆想知道梯田边的粮仓能不能收下新麦。' }
} as const;
export const elderChoice = z.enum(['reeds', 'terraces']);
export type ElderChoice = z.infer<typeof elderChoice>;
const sentence = z.string().trim().min(2).max(100);
export const elderReply = z.union([elderChoice, z.strictObject({ words: sentence })]);
export type ElderReply = z.infer<typeof elderReply>;
export function elderDetail(reply: ElderReply) {
  return typeof reply === 'string' ? elderRoutes[reply].detail : reply.words;
}
const prose = z.string().trim().min(2).max(300);
export const errandSchema = z.strictObject({
  title: sentence.max(20),
  request: prose,
  task: z.enum(['inspect', 'gather', 'ask']),
  returnTo: z.enum(['elder', 'merchant', 'guide']),
  finding: prose,
  reply: prose,
  onward: prose
});
export const storyOrigin = z
  .string()
  .regex(/^(?:town|woods|road|whitebriar|banner-pass|[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*)$/)
  .max(160);
export const storyLeadSchema = z.strictObject({
  origin: storyOrigin,
  place: z.string().min(1).max(48),
  speaker: z.string().min(1).max(36),
  detail: sentence,
  after: errandSchema.pick({ title: true, task: true, returnTo: true }).extend({
    progress: z.enum(['active', 'found', 'done']).optional(),
    action: sentence.optional(),
    finding: prose.optional()
  }).optional(),
  choice: elderChoice.or(z.literal('custom')).optional()
});
export type StoryLead = z.infer<typeof storyLeadSchema>;
export type SceneStory = {
  origin?: string;
  giverId: string;
  objectiveId: string;
  errand: z.infer<typeof errandSchema>;
};
