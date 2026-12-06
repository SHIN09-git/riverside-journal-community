import {z} from 'zod';

const signal=z.enum(['flag','lamp']);
const eventRef=z.string().min(1);
export const watchSignalsSchema=z.strictObject({
  draft:z.array(signal).max(4),
  entryEvent:eventRef.optional(),
  deliveryEvent:eventRef.optional()
}).refine(state=>state.deliveryEvent ? !!state.entryEvent && state.draft.length===0 :
  !!state.entryEvent || state.draft.length<=2);

export type WatchSignal=z.infer<typeof signal>;
export type WatchSignals=z.infer<typeof watchSignalsSchema>;

const watchActions=['watch-flag','watch-lamp','watch-undo','watch-send'] as const;
export type WatchSignalsAction=typeof watchActions[number];
export const isWatchSignalsAction=(action:string):action is WatchSignalsAction=>watchActions.some(id=>id===action);
