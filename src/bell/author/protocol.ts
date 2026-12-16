import type {Anchor} from '../content/isle.ts';
import type {Observation} from '../core/model.ts';

export type Brief={
  protocol:'GateBrief/v1',worldId:string,branchId:string,orderRev:number,requestId:string,
  buildHash:string,basisHash:string,allowedFacts:Observation[],anchors:Anchor[],
  capabilities:string[],forbidden:string[],requestedChange:string
};
export type EvidenceMethod='witness'|'reflection';
export const verbs=['observe','compare','reflect','askWitness','retry'] as const;
export const effects=['showCue','addLocalEvidence','openOptionalInteraction','giveHint'] as const;
export type Option={label:string,verb:typeof verbs[number],effect:typeof effects[number],next:string};
export type Node={id:string,at:Anchor,actions:Option[]};
export type Patch={
  protocol:'GatePatch/v1',requestId:string,basisHash:string,label:string,cueText:string,
  reads:string[],nodes:Node[],start:string,completion:string,reason:EvidenceMethod
};
