import { z } from 'zod';
import {trialKinds} from './field-trial';
import {chapterContext} from './chapter';
import { allocation } from './water-day';
import { isOwnRoad, port, roadDestination, roadView, routePlan } from './connections';
import { residentNames, worldPatch } from './world-patch';
import {encounterBehavior,encounterDesign} from './encounter';
import {localAppearanceId,persona,personKind,personRole,personView} from './people';
import {singleUseWork,workId,workOption,workPlace} from './field-work';
import {fieldSpec} from './field-activity';
import {episodeFieldProblem} from './episode-work';
import {abilityId} from './abilities';
import {militaryBell} from './whitebriar';
import {editorialNote} from './editorial';
import {choiceActionContract,fixtureAction,fixtureActionKind,fixtureActionLabel,fixtureActionOutcome,fixtureFrame,fixtureKind,fixtureSchema,fixtureState,
  type FixtureAction,type FixtureTransition,type FixtureView} from './site-fixtures';
import {authoredPlayContract,checkPlayContract,playContract,promiseRecord} from './play-contract';
import {propKinds,siteRecipeIds,siteSoundscapes} from './scenery';
import {completeScenePlan,customScene,entryFragmentPlan,experiencePlan,kitSlot,maxEpisodeMoments,sceneKitPlan,type DeliveryScope} from './scene-authoring';
export {maxEpisodeMoments};

const word = z.string().trim().min(1).max(100);
const prose = z.string().trim().min(1).max(300);
const narration = z.string().trim().min(1).max(300);
const memory = z.string().trim().min(1).max(200);
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,35}$/);
const ref = z.string().min(1).max(160);
const coord = z.number().int().min(0).max(63);
const size = z.number().int().min(1).max(64);
const tilePoint = z.strictObject({x:coord,y:coord});
const goal = z.union([z.literal('changed-land'),tilePoint]);
const patch = z.strictObject({ x: coord, y: coord, w: size, h: size, tile: z.enum(['g','p','s','w','c','b']) });
const resource = z.strictObject({ item: z.enum(['grain','herb','gold']), amount: z.number().int().min(1).max(24) });
const goods = z.enum(['grain','herb']);
const visitor = z.strictObject({ id: slug, near: ref, name: word.max(24), role: z.enum(['resident','traveller','worker']), text: prose,persona:persona.nullable().optional() });
const actor = z.strictObject({
  id: slug, name: word.max(24), role: z.enum(['resident','traveller','worker','trader','sign','grain','herb']),
  x: coord, y: coord, text: prose, propView:z.enum(['reading-desk','letter','bench','crank']).optional(),persona:persona.nullable().optional(),fixture:fixtureSchema.nullable().optional()
});
const siteEncounters=z.array(encounterDesign.extend({id:slug})).max(4);
const site = z.strictObject({
  width: z.number().int().min(14).max(34), height: z.number().int().min(10).max(21),
  ground: z.enum(['g','s','c']), open: z.boolean(), passage: word.max(34),
  music: z.literal('market-reel').nullable().optional(),
  soundscape: z.enum(siteSoundscapes).optional(),
  patches: z.array(patch).max(18), people: z.array(actor).max(12),encounters:siteEncounters.optional(),
  props: z.array(z.strictObject({ kind: z.enum(propKinds),
    x: coord, y: coord, variant: z.number().int().min(0).max(3),assetId:z.string().max(80).nullable().optional() })).max(48)
});
const plainChoice = z.strictObject({
  label: word.max(34), outcome: prose, next: slug.nullable(), pay: resource.nullable(), gain: resource.nullable(),
  via:ref.optional(),
  open: z.boolean(), land: patch.nullable(), witness: z.strictObject({ at: ref, text: prose }).nullable(),
  visitor: visitor.nullable().optional()
});
const conversationAction = z.strictObject({kind:z.enum(['decision','observe','express','continue'])});
const fixtureSource = z.string().regex(/^(?:local\/)?[a-z][a-z0-9-]{0,35}$/);
const fixtureCost = resource.extend({item:z.enum(['gold','herb'])});
const fixtureFollowup = word.max(18);
const fixtureChoiceAction = z.strictObject({kind:z.literal('fixture'),operation:fixtureActionKind,
  from:fixtureSource.nullable().optional(),cost:fixtureCost.nullable().optional(),followup:fixtureFollowup.nullable().optional()});
const choiceAction = z.union([conversationAction,fixtureChoiceAction]);
const choice = plainChoice.extend({action:choiceAction.optional(),flavor:prose.nullable().optional()});
const choiceContract = z.literal(choiceActionContract);
export const authoredReading = z.strictObject({
  title:word.max(32), paragraphs:z.array(memory).min(1).max(5)
});
const moment = z.strictObject({
  trial:z.enum(trialKinds).optional(),
  id: slug, at: ref, on: z.enum(['choice','enter','reach','harvest','victory','evade','rest','buy','sell','work','traverse']), tile:goal.nullable().optional(),
  item:goods.nullable().optional(),
  text: prose, reading:authoredReading.nullable().optional(), choices: z.array(choice).min(1).max(4)
});
export const episodeSchema = z.strictObject({
  field:fieldSpec.optional(),
  playContract:playContract.nullable().optional(),
  route:routePlan.nullable().optional(),
  changes:z.array(worldPatch).max(8).optional(),
  fixtureActions:z.array(fixtureAction).max(48).optional(),
  choiceContract:choiceContract.optional(),
  anchor: ref, site: site.nullable(), moments: z.array(moment).min(1).max(maxEpisodeMoments)
});
const scenery = z.enum(['courtyard','woodland','quay',...siteRecipeIds]).nullable();
const authorActor=actor.omit({propView:true});
const authoredSite = site.omit({soundscape:true}).extend({people:z.array(authorActor).max(12),scenery:scenery.optional()});
const kitSite=z.strictObject({
  open:site.shape.open,passage:site.shape.passage,
  people:z.array(authorActor.omit({x:true,y:true}).extend({slot:kitSlot})).max(12),
  encounters:z.array(siteEncounters.element.omit({x:true,y:true,assetId:true}).extend({slot:kitSlot})).max(4)
});
const authoredPlainChoice = plainChoice.extend({visitor:visitor.nullable()});
const authoredFixtureChoice = authoredPlainChoice.omit({label:true,outcome:true,pay:true,gain:true,via:true})
  .extend({action:fixtureChoiceAction,flavor:prose.nullable()});
const authoredEpisode = episodeSchema.extend({site:authoredSite.nullable(), moments: z.array(moment.extend({
  choices: z.array(z.union([authoredPlainChoice,authoredPlainChoice.extend({action:conversationAction}),authoredFixtureChoice])).min(1).max(4)
})).min(1).max(maxEpisodeMoments) });
export const episodeDraft = z.strictObject({
  name: word.max(24), english: word.max(45), arrival: narration, basisIndex: z.number().int().min(0).max(11),
  possibility: word, episode: authoredEpisode, editorial:editorialNote.nullable().optional()
});
export const sceneEpisodeDraft=episodeDraft.extend({
  episode:authoredEpisode.extend({site:z.union([authoredSite,kitSite,z.null()])}),
  sceneKitPlan:sceneKitPlan.optional(),customScene:customScene.optional(),experiencePlan:experiencePlan.optional()
});
export const worldContext = z.strictObject({
  availableActivities:z.array(z.strictObject({id:z.string().max(240),title:z.string().max(240),action:z.string().max(2000)})).max(3).optional(),
  chapter:chapterContext.optional(),
  frontier:z.strictObject({caravan:ref.optional(),destination:word.nullable(),sword:z.boolean(),medicine:z.enum(['undecided','kept','given']),
    used:z.boolean(),guardEvent:ref.optional(),inscription:z.boolean(),seal:z.boolean(),passport:z.boolean(),victory:ref.optional(),firstSite:ref.optional(),
    breadShelfSeenEvent:ref.optional(), ropeTraceEvent:ref.optional(), bell:militaryBell.optional(),
    companion:z.strictObject({name:z.literal('栗米'),bell:z.enum(['seek','shield']),found:z.number().int().nonnegative(),bond:ref}).optional(),
    riverRescue:z.strictObject({captain:ref,chicks:ref.optional(),toby:ref.optional(),shipBell:ref.optional(),patrolCap:ref.optional(),
      hung:z.strictObject({to:z.enum(['inn','captain']),event:ref}).optional()}).optional(),
    breadSack:z.strictObject({
      foundEvent:ref.optional(),testimonyEvent:ref.optional(),
      decision:z.strictObject({to:z.enum(['village','old-post']),eventId:ref}).optional(),
      receipt:z.strictObject({kind:z.enum(['ration-collected','loaded-for-old-post']),eventId:ref}).optional()
    }).optional()}).optional(),
  promises:z.array(promiseRecord).max(16).optional(),
  abilities:z.strictObject({learned:abilityId.optional(),available:abilityId.optional()}).optional(),
  localEvidence:z.array(z.strictObject({id:ref,at:ref,note:memory,eventId:ref,hash:ref})).max(16).optional(),
  region: ref, seq: z.number().int().nonnegative(),
  people:z.array(personView).max(64).optional(),
  work:z.array(workOption).max(64).optional(),workAfterOpening:z.array(workOption).max(64).optional(),
  tracked:ref.nullable().optional(),
  mechanisms:z.array(z.strictObject({moduleId:ref,region:ref,codeHash:ref,revision:z.number().int().nonnegative(),
    tick:z.number().int().nonnegative(),state:z.record(ref,z.number().int()),land:z.record(ref,ref),status:memory.optional(),
    lastAdjustment:ref.optional(),crossed:z.record(ref,ref).optional()})).max(6).optional(),
  ports:z.array(port).max(48).optional(),
  roads:z.array(roadView).max(64).optional(),
  areas:z.array(z.strictObject({id:ref,name:word,actions:z.array(z.enum(['enter','harvest','victory','evade','rest','buy','sell'])),crops:z.array(goods).optional()})).max(32).optional(),
  encounters:z.array(z.strictObject({id:ref,region:ref,name:word,behavior:encounterBehavior,hp:z.number().int().min(0).max(5),
    dodges:z.number().int().nonnegative(),lootAvailable:z.boolean()})).max(32).optional(),
  places: z.array(z.strictObject({ id: ref, region: ref, area: word, name: word, kind: word })).min(1).max(100),
  fixtures:z.array(z.strictObject({id:ref,region:ref,name:word,kind:fixtureKind,state:fixtureState,
    contentHash:ref,lastChangedBy:ref.optional(),actions:z.array(fixtureActionKind).max(6)})).max(12).optional(),
  resources: z.strictObject({ grain: z.number().int().nonnegative(), herb: z.number().int().nonnegative(), gold: z.number().int().nonnegative() }),
  memories: z.array(memory).max(16), ongoing: z.array(memory).max(10),
  valley:z.strictObject({allocation,source:z.literal('seed'),stock:z.record(ref,z.number().int().nonnegative()),
    services:z.record(ref,z.boolean()).optional(),serviceOverrides:z.record(ref,z.boolean()).optional(),
    crossing:z.enum(['bridge','sand','water']).optional(),
    aid:z.record(ref,ref).optional(),refusedAid:z.record(ref,ref).optional(),
    localEvidence:z.array(z.strictObject({at:ref,note:memory,eventId:ref,hash:ref})).max(16).optional(),
    clues:z.array(z.strictObject({id:ref,evidence:z.enum(['observation','testimony','inference']),note:memory,eventId:ref,
      region:ref.optional(),placeId:ref.optional(),causes:z.array(ref).optional()})).max(16),
    deliveries:z.array(z.strictObject({load:ref,amount:size,orderedBy:ref,deliveredBy:ref.nullable(),remaining:z.number().int().nonnegative().optional()})).max(3),
    people:z.array(z.strictObject({id:ref,occupation:word,home:ref,current:ref,service:word,ties:z.array(ref)})).max(8)}).optional()
});
export type WorldContext = z.infer<typeof worldContext>;
// Restrict externally generated references to the IDs the player can actually reach.
export function episodeShapeFor(world: WorldContext, structuredOutput=false, sharedOperations=false, factIds?:string[],
  structuredChoices=false, scope?:DeliveryScope) {
  const anchors = z.enum(world.places.map(p => p.id));
  const knownPeople=world.places.filter(p=>personKind(p.kind)).map(p=>p.id);
  const localPerson=z.string().regex(/^local\/[a-z][a-z0-9-]{0,35}$/);
  const personRefs=knownPeople.length?z.union([z.enum(knownPeople),localPerson]):localPerson;
  const bundleSlot=persona.shape.bundleId.unwrap();
  const profile=persona.extend({appearanceId:localAppearanceId,relationships:z.array(personRefs).max(4),
    bundleId:structuredOutput?bundleSlot:bundleSlot.optional()}).nullable();
  const profileSlot=structuredOutput?profile:profile.optional();
  const actorRef = z.union([anchors, z.string().regex(/^local\/[a-z][a-z0-9-]{0,35}$/)]);
  const known = [...new Set([world.region,...(world.areas?.map(a => a.id) ?? world.places.map(p => p.region))])];
  const ports=world.ports?.map(p=>p.id) ?? [];
  const declaredRoute=ports.length>=2 ? routePlan.extend({from:z.enum(ports),to:z.enum(ports)}).nullable() : z.null();
  const route=structuredOutput?declaredRoute:declaredRoute.optional();
  const [moveResident,...fixedEdits]=worldPatch.options;
  const movable=world.people?.filter(p=>p.movable!==false).map(p=>p.entityId) ??
    world.places.filter(p=>p.id in residentNames && !['elder','ferryman'].includes(p.kind)).map(p=>p.id);
  const patchOptions=structuredOutput ? movable.length
    ? [moveResident.extend({person:z.enum(movable)}),...fixedEdits] : fixedEdits : worldPatch.options;
  const edits=z.array(z.union(patchOptions)).max(8), changes=structuredOutput?edits:edits.optional();
  const offeredEpisode=authoredEpisode.omit({field:true});
  const authoredShape=structuredChoices ? offeredEpisode.omit({fixtureActions:true}).extend({choiceContract}) : structuredOutput ? sharedOperations
    ? offeredEpisode.omit({choiceContract:true}).extend({fixtureActions:episodeSchema.shape.fixtureActions.unwrap()})
    : offeredEpisode.omit({fixtureActions:true,choiceContract:true}) : authoredEpisode;
  const oldArea = z.enum(known), area = z.enum(['site',...known]);
  const reply = plainChoice.omit({via:true}).extend({
    next:plainChoice.shape.next.describe('要继续时填下一项 moment 的 id。每个可玩分支从 moments[0] 沿 next 进入，只有本分支结束才填 null。'),
    witness:z.strictObject({at:actorRef,text:prose}).nullable(),
    visitor:visitor.extend({near:actorRef,persona:profileSlot}).nullable()
  });
  // One all-or-nothing short form for choices without effects. Never permit a
  // partial payment, visitor or terrain patch to disappear into this branch.
  const compact=structuredOutput && structuredChoices && !!scope;
  const common=moment.omit({item:true,reading:true,trial:true});
  const base=compact?common.extend({reading:z.null().optional()}):common;
  const brief=reply.pick({label:true,outcome:true,next:true});
  const fullAuto=reply.extend({pay:z.null()});
  const automatic = base.extend({
    on:z.literal('enter'), at:area,
    choices:z.array(compact?z.union([brief,fullAuto]):fullAuto).length(1)
  });
  const arrival = automatic.extend({tile:z.null()});
  const withGoods = arrival.extend({on:z.enum(['harvest','buy','sell']),item:goods.nullable()});
  const reach = automatic.extend({on:z.literal('reach'),at:z.literal('site'),tile:goal});
  const landmark = automatic.extend({on:z.literal('reach'),at:anchors,tile:z.null()});
  const manualReply = structuredChoices ? z.union([
    ...(compact?[brief.extend({action:conversationAction})]:[]),reply.extend({action:conversationAction}),
    reply.omit({label:true,outcome:true,pay:true,gain:true}).extend({flavor:prose.nullable(),
      action:structuredOutput ? fixtureChoiceAction.extend({from:fixtureSource.nullable(),cost:fixtureCost.nullable(),
        followup:fixtureFollowup.nullable()}) : fixtureChoiceAction})]) : reply;
  const manual = base.extend({on:z.literal('choice'), at:actorRef,tile:z.null(),
    reading:structuredOutput?authoredReading.nullable():authoredReading.nullable().optional(), choices:z.array(manualReply).min(1).max(4)});
  // A full story can borrow one instrument without inheriting a playbook's
  // plot. A failed attempt never spends money or commits the consequence.
  const instrumentAction=z.strictObject({kind:z.literal('decision')});
  const prize=fullAuto.extend({action:instrumentAction});
  const instrument=structuredChoices?[manual.extend({
    at:z.string().regex(/^local\/[a-z][a-z0-9-]{0,35}$/),trial:z.enum(trialKinds),
    choices:z.array(compact?z.union([brief.extend({action:instrumentAction}),prize]):prize).length(1)
  })]:[];
  const sleep = arrival.extend({on:z.literal('rest'),at:z.literal('town')});
  const challenge = arrival.extend({on:z.enum(['victory','evade'])});
  const workIds=[...(world.work ?? []),...(world.workAfterOpening ?? [])].map(w=>w.id);
  const field=workIds.length?[arrival.extend({on:z.literal('work'),at:z.enum(workIds)})]:[];
  const paths=world.roads?.filter(r=>r.open).map(r=>r.id) ?? [];
  if(world.roads && ports.length>=2) paths.push('own-a','own-b');
  const via=z.enum(paths),crossing=fullAuto.extend({via});
  const walking=paths.length?[base.extend({on:z.literal('traverse'),at:area,tile:z.null(),
    choices:z.array(compact?z.union([brief.extend({via}),crossing]):crossing).min(1).max(4)})]:[];
  const fact=factIds?.length?z.enum(factIds):undefined;
  const authoredContract=fact?authoredPlayContract.extend({intentEventRefs:z.array(fact).max(6),factsUsed:z.array(fact).max(8)}):authoredPlayContract;
  const editorial=fact?editorialNote.extend({sourceEventIds:z.array(fact).min(1).max(4)}):editorialNote;
  const contract=structuredOutput?((world.chapter || scope)?authoredContract:authoredContract.omit({chapterEnds:true})).nullable():
    playContract.nullable().optional();
  const encounterSlots=siteEncounters.element;
  const propSlots=site.shape.props.element;
  const withSite = authoredShape.extend({playContract:contract,site:authoredSite.extend({scenery:structuredOutput?scenery:scenery.optional(),
    music:structuredOutput?site.shape.music.unwrap():site.shape.music,
    encounters:structuredOutput?z.array(encounterSlots.extend({assetId:encounterSlots.shape.assetId.unwrap()})).max(4):siteEncounters.optional(),
    props:structuredOutput?z.array(propSlots.extend({assetId:propSlots.shape.assetId.unwrap()})).max(48):site.shape.props,
    people:z.array(authorActor.extend({persona:profileSlot,fixture:structuredOutput?fixtureSchema.nullable():actor.shape.fixture})).max(12)}),route,changes,anchor:anchors,
    moments:z.array(z.union([manual,...instrument,arrival,sleep,challenge,reach,landmark,withGoods,...field,...walking])).min(1).max(maxEpisodeMoments)});
  const inOldWorld = authoredShape.extend({playContract:contract,site:z.null(),route,changes,anchor:anchors,
    moments:z.array(z.union([manual,arrival.extend({at:oldArea}),sleep,challenge.extend({at:oldArea}),landmark,withGoods.extend({at:oldArea}),...field,
      ...walking.map(node=>node.extend({at:oldArea}))])).min(1).max(maxEpisodeMoments)});
  const draft=episodeDraft.extend({editorial:structuredOutput?editorial.nullable():editorial.nullable().optional()});
  if(!scope) return draft.extend({episode:z.union([withSite,inOldWorld])});
  const scoped=draft.extend({experiencePlan:scope==='complete_scene'?completeScenePlan:entryFragmentPlan});
  const withKit=withSite.extend({site:kitSite.extend({
    people:z.array(kitSite.shape.people.element.extend({persona:profileSlot,fixture:fixtureSchema.nullable()})).max(12)
  })});
  return z.union([
    scoped.extend({episode:withKit,sceneKitPlan}),
    scoped.extend({episode:withSite,customScene}),
    scoped.extend({episode:inOldWorld})
  ]);
}
export type Episode = z.infer<typeof episodeSchema>;
export type Moment = Episode['moments'][number];
export type Choice = Moment['choices'][number];
export type Land = NonNullable<Choice['land']>;
export type Visitor = z.infer<typeof visitor>;
export type Signal = Exclude<Moment['on'], 'choice'>;

export function authoredDestination(episode:Episode,world:Pick<WorldContext,'roads'|'ports'>,from:string,via:string) {
  if(!isOwnRoad(via)) {
    const path=world.roads?.find(r=>r.id===via && r.open);
    return path && roadDestination(path,from);
  }
  const plan=episode.route;
  if(!plan || via==='own-b' && !episode.site) return;
  const a=world.ports?.find(p=>p.id===plan.from),b=world.ports?.find(p=>p.id===plan.to);
  if(!a || !b) return;
  return roadDestination({from:via==='own-a'?a.region:b.region,to:episode.site?'site':b.region,bidirectional:true},from);
}

export function fixtureActionAt(e:Episode,nodeId:string,index:number) {
  if(e.choiceContract===choiceActionContract) {
    const action=e.moments.find(node=>node.id===nodeId)?.choices[index]?.action;
    if(action?.kind!=='fixture') return;
    const binding={node:nodeId,option:index};
    if(action.operation==='load-grain') return action.from ? {...binding,kind:action.operation,from:action.from} : undefined;
    return {...binding,kind:action.operation};
  }
  return e.fixtureActions?.find(action=>action.node===nodeId && action.option===index);
}
export function fixtureTransitions(e:Episode,node:Moment,index:number):FixtureTransition[] {
  const action=fixtureActionAt(e,node.id,index);
  if(!action) return (e.site?.people ?? []).flatMap(actor=>(actor.fixture?.changes ?? [])
    .filter(change=>change.node===node.id && change.option===index).map(change=>({at:actor.id,state:change.state})));
  const at=node.at;
  const kind=e.site?.people.find(actor=>actor.id===at)?.fixture?.kind;
  switch(action.kind) {
    case 'open-latch': return [{at,from:'closed',state:'open'}];
    case 'load-grain': return [{at:action.from,from:'stacked',state:'empty'},{at,from:'empty',state:'loaded'}];
    case 'take-grain': return [{at,from:kind==='grain-cart'?'loaded':'stacked',state:'empty'}];
    case 'deliver-grain': return [];
    case 'start-performance': return [{at,from:'resting',state:'playing'}];
    case 'rest-stage': return [{at,from:'playing',state:'resting'}];
  }
}
function fixtureEffects(e:Episode,nodeId:string,index:number) {
  const node=e.moments.find(n=>n.id===nodeId);
  return node ? fixtureTransitions(e,node,index).map(({at,state})=>({kind:'fixture' as const,at,state})) : [];
}
function grainTransfer(kind:FixtureAction['kind']):'gain'|'pay'|undefined {
  return kind==='take-grain'?'gain':kind==='deliver-grain'?'pay':undefined;
}
function matchFixtureTransfer(amount:Choice['gain']) {
  return amount?.item==='grain' && amount.amount===1;
}
function fixtureTerms(action:z.infer<typeof fixtureChoiceAction>):Pick<Choice,'label'|'outcome'|'pay'|'gain'> {
  const base=fixtureActionLabel[action.operation], transfer=grainTransfer(action.operation);
  const grain={item:'grain' as const,amount:1};
  return {label:action.followup?base+' · '+action.followup:base,outcome:fixtureActionOutcome[action.operation],
    pay:transfer==='pay'?grain:action.cost ?? null,gain:transfer==='gain'?grain:null};
}
export function assertChoiceActionBindings(e:{choiceContract?:unknown;moments?:unknown}) {
  if(e.choiceContract!==choiceActionContract || !Array.isArray(e.moments)) return;
  for(const [nodeIndex,node] of e.moments.entries()) {
    if(node?.on!=='choice' || !Array.isArray(node.choices)) continue;
    for(const [index,c] of node.choices.entries()) if(c && typeof c==='object' && c.action===undefined)
      throw new EpisodeCheckError('节点 '+node.id+' 的现场选项 '+(index+1)+' 缺少 action。请明确玩家按下按钮时的操作。',
        'missing_choice_action',['episode','moments',nodeIndex,'choices',index,'action']);
  }
}
export function compileAuthoredChoices(e:Omit<z.infer<typeof authoredEpisode>,'site'> & Pick<Episode,'site'>):Episode {
  return {...e,moments:e.moments.map(node=>({...node,choices:node.choices.map(c=>{
    if('label' in c) return c;
    const action=c.action.from ? {...c.action,from:c.action.from.replace(/^local\//,'')} : c.action;
    return {...c,action,...fixtureTerms(action)};
  })}))};
}
export function compileFixtureActions(e:Episode) {
  if(e.choiceContract===choiceActionContract) return;
  if(e.site?.people.some(actor=>actor.fixture?.changes.length))
    throw Error('新稿用 episode.fixtureActions 绑定共享操作。fixture.changes 请填空数组。');
  for(const action of e.fixtureActions ?? []) {
    if(action.kind==='load-grain') action.from=action.from.replace(/^local\//,'');
    const field=grainTransfer(action.kind),choice=e.moments.find(n=>n.id===action.node)?.choices[action.option];
    if(!field || !choice) continue;
    if(choice[field] && !matchFixtureTransfer(choice[field]))
      throw Error('共享物件操作 '+action.node+' 的资源与宿主结算不符。');
    choice[field]={item:'grain',amount:1};
  }
}
function choiceActionError(nodeIndex:number,index:number,message:string) {
  return new EpisodeCheckError(message,'invalid_choice_action',['episode','moments',nodeIndex,'choices',index,'action']);
}
function checkChoiceActions(e:Episode) {
  const structured=e.choiceContract===choiceActionContract;
  assertChoiceActionBindings(e);
  if(structured && (e.fixtureActions!==undefined || e.site?.people.some(actor=>actor.fixture?.changes.length)))
    throw choiceActionError(0,0,'新版现场动作只在选项的 action 中声明。请删除 fixtureActions，并清空 fixture.changes。');
  for(const [nodeIndex,n] of e.moments.entries()) for(const [index,c] of n.choices.entries()) {
    const action=c.action;
    const fail=(reason:string)=>{throw choiceActionError(nodeIndex,index,'节点 '+n.id+' 的现场选项 '+(index+1)+' '+reason);};
    if(!structured || n.on!=='choice') {
      if(action || c.flavor!==undefined) fail('只能在声明新版契约的现场 choice 中填写 action 或 flavor。');
      continue;
    }
    if(action?.kind==='fixture') {
      if((action.operation==='load-grain')!==!!action.from) fail('只有装粮会从另一处紧邻的粮架取粮，请核对 action.from。');
      if(action.operation==='deliver-grain' && action.cost) fail('交粮的成本由宿主结算，请清空 action.cost。');
      const terms=fixtureTerms(action);
      const same=(a:Choice['pay'],b:Choice['pay'])=>a?.item===b?.item && a?.amount===b?.amount;
      if(c.label!==terms.label || c.outcome!==terms.outcome || !same(c.pay,terms.pay) || !same(c.gain,terms.gain))
        fail('的按钮、结果与物资必须由共享操作生成。请核对 action 和生成结果。');
      continue;
    }
    if(c.flavor!==undefined) fail('只有共享动作可以填写 flavor。');
    if(action?.kind==='decision') continue;
    const changes=e.changes?.some(change=>change.node===n.id && change.option===index && change.kind!=='evidence');
    const promises=e.playContract?.promises.some(p=>
      p.acceptedBy.nodeId===n.id && p.acceptedBy.choiceIndex===index || p.payoffRefs.some(ref=>
        ref.nodeId===n.id && ref.choiceIndex===index && !(action?.kind==='observe' && ref.expectedEffect.kind==='evidence')));
    const settlements=e.playContract?.settlements?.some(p=>p.by.nodeId===n.id && p.by.choiceIndex===index);
    if(c.pay || c.gain || c.open || c.land || c.visitor || changes || promises || settlements)
      fail('声明为观察、表达或继续，却要改变物资、通路、人物或约定。请绑定实际决定或共享动作。');
  }
}
function checkFixtureActions(e:Episode,places?:WorldContext['places']) {
  const structured=e.choiceContract===choiceActionContract;
  const operations=structured ? e.moments.flatMap(n=>n.choices.flatMap((_,i)=>fixtureActionAt(e,n.id,i) ?? [])) : e.fixtureActions ?? [];
  if(!operations.length) return;
  if(e.site?.people.some(actor=>actor.fixture?.changes.length)) throw Error('共享操作与旧物件状态表不能同时生效。');
  const seen=new Set<string>(),local=new Map(e.site?.people.map(actor=>[actor.id,actor]));
  for(const action of operations) {
    const nodeIndex=e.moments.findIndex(n=>n.id===action.node);
    const key=action.node+'/'+action.option, node=e.moments[nodeIndex], choice=node?.choices[action.option];
    const bad=(message:string)=>structured ? choiceActionError(nodeIndex,action.option,message) : Error(message);
    if(seen.has(key) || node?.on!=='choice' || !choice) throw Error('共享物件操作须绑定唯一且存在的现场选项 '+key+'。');
    seen.add(key);
    const actor=local.get(node.at),kind=actor?.fixture?.kind;
    const targets={
      'open-latch':['barred-door'],'load-grain':['grain-cart'],'take-grain':['grain-cart','grain-sacks'],
      'start-performance':['music-stage'],'rest-stage':['music-stage']
    };
    if(action.kind==='deliver-grain') {
      const existing=places?.find(place=>place.id===node.at);
      const person=actor ? personRole(actor.role):existing ? personKind(existing.kind) : !places && node.at.includes('/') ||
        e.moments.some(m=>m.choices.some(c=>c.visitor?.id===node.at));
      if(!person || choice.witness?.at!==node.at) throw bad('交粮要当面交给收货人，并把回执留在同一人处。');
    } else if(!kind || !targets[action.kind].includes(kind)) {
      throw bad('共享物件操作 '+key+' 与目标类型不符。请绑定这项操作对应的当地物件。');
    }
    if(action.kind==='load-grain') {
      const source=local.get(action.from);
      if(source?.fixture?.kind!=='grain-sacks' || !actor || Math.abs(source.x-actor.x)+Math.abs(source.y-actor.y)!==1)
        throw bad('装粮需要紧挨板车的粮架作为来源。');
    }
    const field=grainTransfer(action.kind);
    if(field && !matchFixtureTransfer(choice[field]) || (['load-grain','take-grain','deliver-grain'].includes(action.kind) &&
      (['pay','gain'] as const).some(slot=>slot!==field && choice[slot]?.item==='grain')))
      throw Error('共享物件操作 '+key+' 的粮食只由宿主结算一次。');
  }
}
export function choiceChanges(e:Episode,nodeId:string,index:number) {
  const patches=(e.changes ?? []).filter(p=>p.node===nodeId && p.option===index).map(({node,option,...p})=>
    p.kind==='evidence'?{kind:p.kind,at:p.at}:p);
  return [...patches,...fixtureEffects(e,nodeId,index)];
}
export function conversationChoices(e:Episode,n:Moment) {
  return e.choiceContract===choiceActionContract && n.on==='choice' && n.choices.every(c=>
    c.action?.kind==='observe' || c.action?.kind==='express' || c.action?.kind==='continue');
}
export function distinctChoiceResults(e:Episode,n:Moment,world?:Pick<WorldContext,'roads'|'ports'>) {
  if(n.choices.length<2 || conversationChoices(e,n)) return true;
  const results=n.choices.map((c,i)=>{
    // While reading an immutable package the world is not attached yet. Activation resolves the actual ends.
    const arrival=n.on==='traverse' && c.via ? (world ? authoredDestination(e,world,n.at,c.via) : c.via) : null;
    const changes=world ? choiceChanges(e,n.id,i) : [...(e.changes ?? []).filter(p=>p.node===n.id && p.option===i).map(({node,option,...p})=>p),
      ...fixtureEffects(e,n.id,i)];
    return JSON.stringify([arrival,c.next,c.pay,c.gain,c.open,c.land,c.visitor,world?c.witness?.at:c.witness,changes]);
  });
  return new Set(results).size>1;
}

// Indices replay only against the immutable content hash pinned in the save.
export function episodeState(episode: Episode, decisions: readonly number[] = []) {
  let node: Moment | undefined = episode.moments[0];
  let open = episode.site?.open ?? false;
  const past: Choice[] = [];
  const steps:{node:Moment;choice:Choice}[]=[];
  for (const index of decisions) {
    const picked: Choice | undefined = node?.choices[index];
    if (!node || !picked) throw Error('这段经历与存档记录的选择不符。');
    past.push(picked);
    steps.push({node,choice:picked});
    open ||= picked.open;
    node = episode.moments.find(n => n.id === picked.next);
  }
  return { node, open, past, steps };
}
export function paintLand(rows: string[], patch: Land) {
  for (let y = patch.y; y < patch.y + patch.h; y++)
    rows[y] = rows[y].slice(0, patch.x) + patch.tile.repeat(patch.w) + rows[y].slice(patch.x + patch.w);
}
export function reachArea(tile: Moment['tile'], changes: Land[]) {
  if (tile === 'changed-land') return changes.at(-1);
  if (tile) return { ...tile,w:1,h:1 };
}
export function inArea(p: {x:number;y:number}, a: Pick<Land,'x'|'y'|'w'|'h'>) {
  return p.x >= a.x && p.y >= a.y && p.x < a.x+a.w && p.y < a.y+a.h;
}

type EpisodeReference = { value:string; source:string };
type EpisodeTargets = Pick<WorldContext,'places'|'areas'|'work'|'workAfterOpening'>;
export function momentTargetReferences(on: string, scene: Episode['site'] | undefined, world: Partial<EpisodeTargets>,
  visitors: Iterable<string> = []): EpisodeReference[] {
  const places = (world.places ?? []).map(place=>({value:place.id,source:'world.places'}));
  if (on==='choice') return [
    ...(Array.isArray(scene?.people) ? scene.people : []).filter(person=>person && typeof person.id==='string' && !['grain','herb'].includes(person.role))
      .map(person=>({value:'local/'+person.id,source:'episode.site.people'})),
    ...Array.from(visitors,value=>({value:'local/'+value,source:'episode.moments.choices.visitor'})),...places
  ];
  if (on==='work') return [...(world.work ?? []).map(work=>({value:work.id,source:'world.work'})),
    ...(world.workAfterOpening ?? []).map(work=>({value:work.id,source:'world.workAfterOpening'}))];
  if (on==='rest') return [{value:'town',source:'world.areas'}];
  return [...(scene ? [{value:'site',source:'episode.site'}] : []),...(on==='reach' ? places : []),
    ...(world.areas ?? []).filter(area=>on==='traverse' || area.actions.some(action=>action===on))
      .map(area=>({value:area.id,source:'world.areas'}))];
}

export class EpisodeCheckError extends Error {
  constructor(message: string, readonly code: string, readonly draftPath: (string|number)[],
    readonly candidateReferences?: EpisodeReference[],
    readonly designScope?: {nodeIds:string[]; choiceIndexes?:number[]; promiseId?:string}) { super(message); }
}

type EpisodeRoutes={
  beside(id:string,patches:Land[],doors:string[]):boolean;
  reach(area:Pick<Land,'x'|'y'|'w'|'h'>,patches:Land[],doors:string[]):boolean;
  reveal?(patches:Land[],doors:string[]):void;
};
export function checkEpisode(e: Episode, places?: WorldContext['places'], areas?: WorldContext['areas'],
  routes?:EpisodeRoutes, work?:WorldContext['work'],
  world?:Pick<WorldContext,'roads'|'ports'|'valley'|'workAfterOpening'>) {
  checkChoiceActions(e);
  checkFixtureActions(e,places);
  checkPlayContract(e,places);
  if(e.moments.some(n=>n.reading && n.on!=='choice')) throw Error('关键文书应放在可主动调查的 choice 节点。');
  const scene = e.site, ids = new Set(e.moments.map(n => n.id));
  if (ids.size !== e.moments.length) throw Error('事件节点的 id 需要各不相同。');
  const local = new Map(scene?.people.map(p => [p.id, p]) ?? []);
  if (local.size !== (scene?.people.length ?? 0) || local.has('site')) throw Error('当地人物或物件 id 重复。');
  const names = new Set(places?.filter(p => ['elder','merchant','speaker','ferryman'].includes(p.kind)).map(p => p.name.replace(/^(货郎|渡船人)/,'')));
  const original=(name:string)=>places?.find(p=>personKind(p.kind) && (name===p.name || residentNames[p.id] && name.endsWith(residentNames[p.id])));
  function checkTies(person:{id:string;role:string;persona?:z.infer<typeof persona>|null},arrived:ReadonlySet<string>=new Set()) {
    const profile=person.persona;
    if(!profile) return;
    if(!personRole(person.role)) throw Error('人物档案只能属于真正可交谈的居民。');
    for(const id of profile.relationships) {
      const short=id.replace(/^local\//,'');
      const relative=short!==id || !id.includes('/');
      const valid=relative ? short!==person.id && (personRole(local.get(short)?.role ?? '') || arrived.has(short))
        : places?places.some(p=>p.id===id && personKind(p.kind)):id.split('/').length>=3;
      if(!valid) throw Error('人物关系需要引用另一位已在场的具名人物：'+id);
    }
  }
  for (const actor of scene?.people ?? []) {
    checkTies(actor);
    const fixture=actor.fixture;
    if(fixture) {
      if(actor.role!=='sign') throw Error('场景物件需要 role=sign，不能替换居民或采集行为。');
      fixtureFrame({kind:fixture.kind,state:fixture.initial});
      const triggers=new Set<string>();
      for(const {node,option,state} of fixture.changes) {
        fixtureFrame({kind:fixture.kind,state});
        const key=node+'/'+option;
        const bound=e.moments.find(n=>n.id===node),choice=bound?.choices[option];
        if(triggers.has(key) || !choice)
          throw Error('物件 '+actor.id+' 的状态须绑定唯一且存在的节点选项：'+key);
        if((fixture.kind==='grain-cart' || fixture.kind==='grain-sacks') && ![choice.pay,choice.gain].some(c=>c?.item==='grain') &&
          !(bound?.item==='grain' && ['buy','sell','harvest'].includes(bound.on)))
          throw Error('粮车和粮架装卸时要实际领取、交付或采收粮食。');
        if(fixture.kind==='barred-door' && state==='closed') throw Error('已经开启的门必须保留退路。');
        triggers.add(key);
      }
      if(fixture.kind==='music-stage' && scene?.music!=='market-reel') throw Error('演出场地需要登记 site.music 曲目。');
    }
    if (['sign','grain','herb'].includes(actor.role)) continue;
    const existing=original(actor.name);
    if (existing || names.has(actor.name)) throw Error('居民 '+actor.name+' 已存在。请从 site.people 移除副本，引用 '+(existing?.id ?? actor.name)+
      ' 的证词或 move-resident。新地点需要等待操作时，也可把选项放在真实的当地告示或机关。');
    names.add(actor.name);
  }
  const external = (id: string) => places ? places.some(p => p.id === id) : id.includes('/');
  if (!external(e.anchor)) throw new EpisodeCheckError('事件入口必须是世界中已有的可交互地点。','invalid_reference',
    ['episode','anchor'],places?.map(place=>({value:place.id,source:'world.places'})));
  const within = (p: {x:number;y:number}, w = 1, h = 1) => scene && p.x + w <= scene.width && p.y + h <= scene.height;
  if (scene && (scene.patches.some(p => !within(p, p.w, p.h)) || [...scene.people, ...scene.props].some(p => !within(p))))
    throw Error('新地点的地形或物件越界。');
  const isActor = (id: string) => external(id) || (!!local.get(id) && !['grain','herb'].includes(local.get(id)!.role));
  const isArea = (id: string) => (id === 'site' && !!scene) || (areas ? areas.some(a => a.id === id) : places ? places.some(p => p.region === id) : !!id);
  const targets = {places,areas,work,workAfterOpening:world?.workAfterOpening};
  const seen = new Set<string>(), visited = new Set<string>();
  for(const patch of e.changes ?? []) {
    const n=e.moments.find(n=>n.id===patch.node);
    // An on-site sign can record a witnessed crossing, harvest or fight at that site.
    const localRecord=patch.kind==='evidence' && local.has(patch.at) && n?.at==='site' &&
      ['reach','harvest','victory','evade'].includes(n.on);
    if(!n || !n.choices[patch.option] || !localRecord && !['choice','work','traverse'].includes(n.on))
      throw Error('改变旧世界需要绑定现场选项或确实完成的操作。');
    if(patch.kind==='move-resident' && places && !places.some(p=>p.id===patch.person && p.region===patch.from && personKind(p.kind)))
      throw Error('只有目前确实在原地的居民可以迁移。');
    if(patch.kind==='move-resident' && !isActor(patch.near) || patch.kind==='evidence' && !isActor(patch.at))
      throw Error('迁移和证据需要可到达的人或物作参照。');
  }
  if(e.route && (e.route.from===e.route.to || !scene && !e.moments.some(n=>n.choices.some(c=>c.open))))
    throw Error('新路需要两处不同的路口。在旧地图连路时，至少有一个现场选择真正开路。');
  const hasWalk = e.moments.some(n => n.on === 'reach' || n.choices.some(c=>c.land));
  const once=e.moments.filter(n=>n.on==='work' && singleUseWork(n.at));
  const doors=scene?.people.filter(p=>p.fixture?.kind==='barred-door') ?? [];
  const initialFixtures=new Map((scene?.people ?? []).flatMap(p=>p.fixture?[[p.id,p.fixture.initial] as const]:[]));
  function visit(id: string, opened: boolean, path: Set<string>, residents: Set<string>, changes: Land[], states:ReadonlyMap<string,FixtureView['state']>) {
    const consumed=once.filter(n=>path.has(n.id)).map(n=>n.at);
    const openDoors=doors.filter(p=>states.get(p.id)==='open').map(p=>p.id);
    const key = id + ':' + opened + ':' + [...residents].sort().join(',') + (hasWalk || doors.length ? JSON.stringify(changes) : '')+consumed.join('|')+':'+[...states.values()].join(',');
    if (visited.has(key)) return;
    // Bound distinct changes to doors, visitors and terrain, not the number
    // of paths that reconverge without affecting the world.
    if(visited.size>=4096)throw Error('这段故事产生了太多互相独立的现场变化。请让分支汇合后再改动地点。');
    const n = e.moments.find(m => m.id === id);
    if (!n) throw Error('next=' + id + ' 找不到，已有节点为 ' + [...ids].join('、') + '。若分支结束请填 null。');
    const nodePath = ['episode','moments',e.moments.indexOf(n)];
    const invalidTarget = (message: string, code = 'invalid_reference') => new EpisodeCheckError(message,code,
      [...nodePath,'at'], places && code==='invalid_reference' ? momentTargetReferences(n.on,scene,targets,residents) : undefined);
    const approach = n.on === 'reach' && n.at !== 'site' && external(n.at);
    if(n.on==='traverse') {
      const roads=n.choices.map(c=>c.via);
      if(n.tile || new Set(roads).size!==roads.length || n.choices.some(c=>!c.via || c.pay))
        throw Error('每个走法需要一条不同的步道。走路不自动扣费。');
      for(const via of roads as string[]) {
        if(isOwnRoad(via) && (!e.route || !opened || via==='own-b' && !scene) ||
          !isOwnRoad(via) && (n.at==='site' || !via.includes('/')) ||
          world && !authoredDestination(e,world,n.at,via))
          throw Error('从 '+n.at+' 无法实际走上 '+via+'。请按已通步道的起点选择 via，或先打开本段新路。');
      }
    } else if(n.choices.some(c=>c.via!==undefined)) throw Error('只有实走步道的节点可以按 via 分岔。');
    if(n.on==='work' && (!workId.safeParse(n.at).success || !external(workPlace(n.at)) ||
      (places && !work?.some(w=>w.id===n.at) && !world?.workAfterOpening?.some(w=>w.id===n.at))))
      throw invalidTarget('现场操作必须选存档里仍可完成的一项。');
    if(n.on==='work' && (n.tile || consumed.includes(n.at)))
      throw invalidTarget('搭同一座桥或得出同一结论只结算一次。现场操作的 tile 必须为 null。','invalid_action_at_target');
    if (n.on === 'choice' ? !(isActor(n.at) || residents.has(n.at)) : n.on!=='work' && !approach && !isArea(n.at))
      throw invalidTarget('节点 ' + n.id + '（' + n.on + '）的目标 ' + n.at + ' 无效。' +
        (n.on === 'choice' ? '作决定要对着人或物件。请用 world.places 中的 id，或用 local/ 加上本图人物或物件的短名。'
          : '用 world.areas 的真实区域 id；只有创作了新地点才能填 site。'),
        external(n.at) || local.has(n.at) || areas?.some(a=>a.id===n.at) || n.at==='site' && !!scene ? 'invalid_action_at_target' : 'invalid_reference');
    if(n.on==='rest' && n.at!=='town') throw Error('营火休息在 town。');
    if(n.at==='site' && (n.on==='victory' || n.on==='evade') &&
       !scene?.encounters?.some(e=>n.on==='victory' || e.behavior!=='pursue')) throw Error('该行动需要现场有对应意图的遭遇。');
    if (n.on !== 'choice' && n.on!=='work' && n.on!=='traverse' && !approach && n.at !== 'site' && areas && !areas.find(a => a.id === n.at)?.actions.some(on => on === n.on))
      throw invalidTarget(n.at + ' 无法进行 ' + n.on + '。请查看 world.areas 中当地实际能做的动作。','invalid_action_at_target');
    if (n.on === 'harvest' && (n.at === 'site' ? !scene?.people.some(p => ['grain','herb'].includes(p.role)) : ['town','road'].includes(n.at)))
      throw Error('采集需要选择有植物的场所。');
    if (n.item && !['harvest','buy','sell'].includes(n.on)) throw Error('指定物品需要玩家真的采集或交易。');
    if (n.item && n.on === 'harvest') {
      const crops = n.at === 'site' ? scene?.people.map(p => p.role) : areas?.find(a => a.id === n.at)?.crops;
      if (crops && !crops.includes(n.item)) throw Error('这个地点没有指定的作物，请按当地实际生长的作物填写 item。');
    }
    if (['buy','sell'].includes(n.on) && (n.at === 'site' ? !scene?.people.some(p => p.role === 'trader') : places && !places.some(p => p.region === n.at && p.kind === 'merchant')))
      throw Error('交易需要选择有商人的场所。');
    if ((local.has(n.at) || n.at === 'site') && !opened)
      throw invalidTarget('该分支尚未打开通道，无法抵达下一事件。','unreachable_reference');
    if (approach && n.tile) throw Error('走近已有地标时直接用它的 id，tile 填 null。');
    const nearby=n.on==='choice' && local.get(n.at);
    if(n.trial && (!nearby || nearby.role!=='sign'|| nearby.fixture || n.choices.length!==1 || e.choiceContract!==choiceActionContract || n.choices[0].action?.kind!=='decision' || n.choices[0].pay))
      throw Error('现场小游戏只能绑定当地一个可自由尝试、无入场费的决定。');
    if(nearby && routes && !routes.beside(nearby.id,changes,openDoors))
      throw invalidTarget('这条路还没打开，走不到「'+nearby.name+'」旁边。','unreachable_reference');
    if (n.on === 'reach' && !approach) {
      const area = reachArea(n.tile,changes);
      if (n.at !== 'site' || !area || !within(area,area.w,area.h) || (routes && !routes.reach(area,changes,openDoors)))
        throw new EpisodeCheckError('节点 ' + n.id + ' 的 reach 目标 ' + JSON.stringify(n.tile) +
          ' 必须可步行抵达。走上刚铺的地形用 changed-land，前一步要有 land。','unreachable_target',[...nodePath,'tile']);
    }
    if (n.on !== 'choice' && n.on!=='traverse' && (n.choices.length !== 1 || n.choices[0].pay))
      throw Error('行动触发的节点必须有一个自动后果，不能自动扣费。');
    if (new Set(n.choices.map(c => c.label)).size !== n.choices.length) throw Error('同一节点的选项需要能分辨。');
    for (const [index,c] of n.choices.entries()) {
      const fixtureChanges=fixtureTransitions(e,n,index);
      for(const {at,from} of fixtureChanges) {
        if(!from || states.get(at)===from) continue;
        const message='节点 '+n.id+' 的物件 '+at+' 必须处于 '+from+' 才能这样操作。';
        throw e.choiceContract===choiceActionContract ? choiceActionError(e.moments.indexOf(n),index,message) : Error(message);
      }
      const arrivals = new Set(residents);
      if (c.visitor) {
        checkTies(c.visitor,residents);
        if (!isActor(c.visitor.near) || local.has(c.visitor.near) && !opened && !c.open ||
            original(c.visitor.name) || names.has(c.visitor.name) || local.has(c.visitor.id) || arrivals.has(c.visitor.id) || ['site','scene','return'].includes(c.visitor.id))
          throw Error('来访者需要新的短 id，并在已有地点附近出现。');
        arrivals.add(c.visitor.id);
      }
      if (c.open && !scene && !e.route) throw Error('开启通道需要新地点或两处已登记的旧路口。');
      if(opened && e.playContract?.promises.some(p=>p.payoffRefs.some(effect=>
        effect.nodeId===n.id && effect.choiceIndex===index && effect.expectedEffect.kind==='open')))
        throw Error('节点 '+n.id+' 约定开路，但到这一步时通道已经打开。');
      if (c.land && !scene) throw Error('site=null 时没有本段地形，所有 land 必须为 null。用 visitor、witness 或物资表达旧场所的变化。');
      if (c.land && !within(c.land,c.land.w,c.land.h)) throw Error('land 矩形越界：' + JSON.stringify(c.land) + '，本图为 ' + scene!.width + '×' + scene!.height);
      const nextStates=fixtureChanges.length?new Map(states):states;
      if(nextStates instanceof Map && fixtureChanges.length) for(const {at,state} of fixtureChanges) nextStates.set(at,state);
      const nextChanges=c.land?[...changes,c.land]:changes;
      if(c.land || fixtureChanges.some(f=>f.state==='open'))
        routes?.reveal?.(nextChanges,doors.filter(p=>nextStates.get(p.id)==='open').map(p=>p.id));
      if (c.witness && !isActor(c.witness.at) && !arrivals.has(c.witness.at)) {
        const readable = [...local.values()].filter(p=>p.role!=='grain' && p.role!=='herb').map(p=>'local/'+p.id);
        throw new EpisodeCheckError('节点 '+n.id+' 的「'+c.label+'」把证词写到了 '+c.witness.at+'，那里不能阅读。'+
          '这份草稿的现场可读对象有 '+(readable.join('、') || '0 个')+'。也可绑定现有地点 '+e.anchor+'，或将 witness 设为 null。',
          'invalid_reference',[...nodePath,'choices',index,'witness','at'],
          places && !local.has(c.witness.at) ? momentTargetReferences('choice',scene,targets,arrivals) : undefined);
      }
      if (c.next) {
        if (c.next===id || path.has(c.next)) {
          const route=[...path,id], cycle=[...route.slice(route.indexOf(c.next)),c.next];
          throw new EpisodeCheckError('事件的选择不能循环结算。'+cycle.join(' → ')+'。',
            'cyclic_next',[...nodePath,'choices',index,'next']);
        }
        const following = e.moments.find(m => m.id === c.next);
        if (!following) throw new EpisodeCheckError('next='+c.next+' 找不到对应的事件。','invalid_reference',
          [...nodePath,'choices',index,'next'],e.moments.filter(moment=>moment!==n)
            .map(moment=>({value:moment.id,source:'episode.moments'})));
        const here = n.on==='traverse'?world && authoredDestination(e,world,n.at,c.via!):
          local.has(n.at) ? 'site' : n.on==='work'?places?.find(p=>p.id===workPlace(n.at))?.region :
          n.on === 'choice' || approach ? places?.find(p => p.id === n.at)?.region : n.at;
        if (places && following?.on === 'enter' && following.at === here)
          throw Error('玩家已在 ' + here + '，这个 enter 会逼人出图再原路回来。走到本地既有地标用 reach、at=它的 id、tile=null；走上刚改的地形用 reach、at=site、tile="changed-land"。事情已办完则 next=null。');
        visit(c.next, opened || c.open, new Set([...path, id]), arrivals, nextChanges,nextStates);
      }
    }
    if (!distinctChoiceResults(e,n,world))
      throw new EpisodeCheckError('这个决定的所有选项都只有文案差异。请给它们不同后果、后续行动或持久的人物反应。',
        'equivalent_choices',['episode','moments',e.moments.indexOf(n),'choices'],undefined,
        {nodeIds:[n.id],choiceIndexes:n.choices.map((_,index)=>index)});
    seen.add(id); visited.add(key);
  }
  visit(e.moments[0].id, scene?.open ?? false, new Set(), new Set(), [],initialFixtures);
  if (seen.size !== ids.size) throw new EpisodeCheckError('从开头走不到 '+[...ids].filter(id=>!seen.has(id)).join('、')+
    '。把真实分岔写在同一 choice 节点的 choices 中，用 next 指向对应后续。到达终点的选项直接令 next=null。',
    'unreachable_node',['episode','moments',e.moments.findIndex(node=>!seen.has(node.id))]);
  if (scene && !scene.open && !e.moments.some(n => n.choices.some(c => c.open))) throw Error('新地点没有可打开的入口。');
  if(world) {
    const issue=episodeFieldProblem(e,{work:work?.map(w=>w.id),workAfterOpening:world.workAfterOpening?.map(w=>w.id),water:world.valley});
    if(issue) throw Error(issue);
  }
}
