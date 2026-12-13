import {z} from 'zod';

export const openingWordLimit=100;
export const openingInterest=z.enum(['adventure','investigation','music','craft','outdoors']);
export const openingWords=z.string().min(2).max(openingWordLimit);
const detail=z.object({step:z.literal('detail'),interest:openingInterest});
const own=z.object({step:z.literal('own'),text:z.string().max(openingWordLimit),
  known:z.object({part:z.enum(['place','activity']),words:openingWords.max(openingWordLimit-3)}).optional()});
export const openingDraft=z.discriminatedUnion('step',[
  detail,own,z.object({step:z.literal('review'),words:openingWords,previous:z.discriminatedUnion('step',[detail,own])})
]);
export const openingInterview=z.object({version:z.literal(1),greeted:z.literal(true).optional(),
  draft:openingDraft.optional(),farewell:z.literal(true).optional()});

export type OpeningInterest=z.infer<typeof openingInterest>;
export type OpeningDraft=z.infer<typeof openingDraft>;
type OwnDraft=z.infer<typeof own>;
export function openingAnswerLimit({known}:OwnDraft) {
  return known ? openingWordLimit-known.words.length-1 : openingWordLimit;
}
