import {z} from 'zod';
import {draftSchema, proactiveDraft} from '../../src/server/destination.mjs';
import {episodeShapeFor} from '../../src/contracts/episode.ts';

// Most recovery tests cover legacy envelopes. A scenario can opt in to
// the current complete-scene transport for the duration of the test.
export let sceneAuthoringContract;
export function useSceneContract(value) {sceneAuthoringContract=value;}
export const scenarios = new Map();
export const agentKind = 'fixture';
export const launchAuthor = {current:{route:'fixture',providerId:'local-fixture',fingerprint:'local-fixture'}};
export const snapshotAuthorSettings = () => ({...launchAuthor.current});
export const authors = {
  prepare() {}, release() {}, status() {},
  finishInterrupt(target) {
    return scenarios.get(target.worldId)?.stop?.() ?? {state:'confirmed_stopped',providerSessionResumable:false};
  },
  async draft(target,dir,shape,prompt,signal,progress,options) {
    return shape.parse(await scenarios.get(target.worldId).review?.(signal,{dir,shape,prompt,progress,options}) ?? {issues:[]});
  }
};

export function destinationSchema(request) {
  const scenario=scenarios.get(request.target.worldId);
  if (scenario?.schema) return scenario.schema.destinationSchema(request);
  const content = request.activity?.world ? episodeShapeFor(request.activity.world,false,false,undefined,scenario?.structuredChoices) :
    request.activity ? proactiveDraft : draftSchema;
  if (!scenario?.proposalEnvelope) return content;
  return z.strictObject({proposal:z.strictObject({kind:z.literal('episode'),causes:z.array(z.string()),reads:z.array(z.never()),content})});
}

export function parseDestinationDraft(request,raw) {
  const schema=scenarios.get(request.target.worldId)?.schema;
  if (schema) return schema.parseDestinationDraft(request,raw);
  const draft = destinationSchema(request).parse(raw);
  if (!draft.proposal) return draft;
  const {content,causes,reads} = draft.proposal;
  return {...content,authorBasis:{causes,reads}};
}

export async function generateDestination(dir,request,signal,feedback,progress,textRepair,recovery) {
  const scenario = scenarios.get(request.target.worldId);
  progress({authorEvent:'accepted',sessionId:'local-fixture',sessionTurn:++scenario.turns});
  const result = await scenario.write({request,signal,feedback,progress,textRepair,recovery});
  if (textRepair || recovery.repair || recovery.designReplan?.format==='branch_action_v1') return result;
  await recovery.capture({kind:'draft',text:JSON.stringify(result),complete:true});
  scenario.afterCapture?.(recovery);
  try { return parseDestinationDraft(request,result); }
  catch(error) {
    error.candidate = true;
    throw error;
  }
}
