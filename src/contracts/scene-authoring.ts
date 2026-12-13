import {z} from 'zod';
import {chapterGoal} from './chapter';

export const sceneAuthoringContract='scene-authoring/v1' as const;
// A complete graph can have more nodes than any one playable route. This
// bound must travel with the package, its signature and saved choice indices.
export const maxEpisodeMoments=16;
export const sceneKitVariants = {
  'kit/roadside-station/v1':['oak-crossroads','sheltered-bend'],
  'kit/river-town/v1':['tide-lanterns','mill-island'],
  'kit/wild-trail/v1':['fern-gully','quarry-pool','lantern-ridge','star-oasis'],
  'kit/inn-courtyard/v1':['lantern-court','west-stage'],
  'kit/ruined-post/v1':['courtyard-sidepath','western-ford']
} as const;
export const kitSlot=z.string().regex(/^[a-z][a-z0-9-]{0,35}$/);
const kitOverride=z.strictObject({slot:kitSlot,position:z.literal('alternate')});
export const sceneKitPlan=z.union(Object.entries(sceneKitVariants).map(([kitId,variants])=>z.strictObject({
  kitId:z.literal(kitId),variant:z.enum(variants),overrides:z.array(kitOverride).max(3)
})));
export const customScene=z.strictObject({
  reason:z.enum(['existing-route','different-terrain','different-activity']),
  explanation:z.string().trim().min(12).max(160)
});

export const deliveryScope=z.enum(['complete_scene','entry_fragment']);
export type DeliveryScope=z.infer<typeof deliveryScope>;
export const experienceTarget = {min:300,max:480} as const;
const prose=z.string().trim().min(3).max(160);
const step=z.strictObject({nodeId:kitSlot,choiceIndex:z.number().int().min(0).max(3)});
export const earlyLead=z.strictObject({
  after:step,anchorId:z.string().min(1).max(160),words:chapterGoal,label:z.string().trim().min(3).max(36)
});
export type EarlyLead=z.infer<typeof earlyLead>;

// Enter narration is automatic. It must not use up either opportunity for
// the player's first two actions. Use the same rule when reading a package.
export function earlyChoice(moments:readonly {id:string;on:string;choices:readonly {next:string|null}[]}[],
                            after:EarlyLead['after']) {
  if(!moments.length) return false;
  const nodes=new Map(moments.map(m=>[m.id,m]));
  const pending=[{id:moments[0].id,actions:0}], visited=new Map<string,number>();
  for(const {id,actions} of pending) {
    const node=nodes.get(id);
    if(!node || (visited.get(id)??2)<=actions) continue;
    visited.set(id,actions);
    if(node.id===after.nodeId && node.on==='choice' && node.choices[after.choiceIndex]?.next) return true;
    const spent=actions+Number(node.on!=='enter');
    if(spent<2) for(const c of node.choices) if(c.next) pending.push({id:c.next,actions:spent});
  }
  return false;
}

const segment=z.strictObject({
  steps:z.array(step).min(1).max(8),
  action:prose,information:prose,response:prose,
  estimateSeconds:z.tuple([z.number().int().positive(),z.number().int().positive()])
});
const route=z.strictObject({
  id:kitSlot,kind:z.enum(['main','alternate']),segments:z.array(segment).min(1).max(maxEpisodeMoments),
  payoff:step.extend({effect:z.enum(['fixture','land','visitor','evidence','witness','resource','open','action'])})
});
export const completeScenePlan=z.strictObject({
  scope:z.literal('complete_scene'),goal:prose,connection:prose,earlyLead,
  // null asks the engine to trace the playable graph. Older explicit plans retain all checks.
  routes:z.array(route).min(1).max(8).nullable(),
  optionalExits:z.array(step.extend({state:z.enum(['declined','abandoned','failed']),reason:prose})).max(maxEpisodeMoments)
});
export const entryFragmentPlan=z.strictObject({
  scope:z.literal('entry_fragment'),goal:prose,connection:prose,earlyLead:earlyLead.nullable(),
  firstAction:step,remainingWork:z.array(prose).min(1).max(6)
});
export const experiencePlan=z.union([completeScenePlan,entryFragmentPlan]);
