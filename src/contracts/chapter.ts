import {z} from 'zod';

const id=z.string().min(1).max(160);
export const chapterGoal=z.string().trim().min(2).max(100);
export const nextChapterGoal=z.strictObject({words:chapterGoal,anchorId:id});
export const chapterEnd=z.strictObject({nodeId:id,choiceIndex:z.number().int().min(0).max(3),
  state:z.enum(['completed','failed']).optional(),
  nextGoals:z.array(nextChapterGoal).max(2).optional()});
export const journeyKind=z.enum(['opening','chapter']);
export const journeyMap=z.strictObject({rootEventId:id,intentEventId:id,depth:z.number().int().positive()});
export const journeyChapter=z.strictObject({
  rootEventId:id,intentEventId:id,goal:chapterGoal,kind:journeyKind,anchorId:id,sourceRegion:id,
  profile:z.enum(['standard','large']).optional(),
  goalHistory:z.array(chapterGoal).optional(),
  result:z.strictObject({state:z.enum(['completed','failed','abandoned']),eventId:id,text:z.string().min(1).max(500),
    nextGoals:z.array(nextChapterGoal).max(2).optional()}).optional(),
  refusedGoals:z.array(z.number().int().min(0).max(1)).max(2).optional()
});
export const chapterContext=journeyChapter.omit({goalHistory:true}).extend({paused:z.boolean(),
  regions:z.array(journeyMap.extend({id,remainingStepsReady:z.boolean().optional()})).max(24)});
export type JourneyChapter=z.infer<typeof journeyChapter>;
export type JourneyMap=z.infer<typeof journeyMap>;
export const chapterIntentActor='journey/goal';
