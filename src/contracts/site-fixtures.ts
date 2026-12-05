import {z} from 'zod';

// Frames in Site_Fixtures.png. Names and frame order form the v1 host contract.
export const fixtureStates = {
  'barred-door': ['closed', 'open'],
  'grain-cart': ['empty', 'loaded'],
  'grain-sacks': ['empty', 'stacked'],
  'music-stage': ['playing', 'resting']
} as const;
export const fixtureSheet = 'site-fixtures';
export const fixtureState=z.enum(['closed','open','empty','loaded','stacked','playing','resting']);
export const fixtureKind=z.enum(['barred-door', 'grain-cart', 'grain-sacks', 'music-stage']);
const trigger=z.strictObject({node:z.string().regex(/^[a-z][a-z0-9-]{0,35}$/),option:z.number().int().min(0).max(3)});
export const fixtureSchema = z.strictObject({
  kind: fixtureKind,
  initial: fixtureState,
  changes: z.array(trigger.extend({state:fixtureState})).max(12)
});
export const fixtureAction=z.discriminatedUnion('kind',[
  trigger.extend({kind:z.literal('open-latch')}),
  trigger.extend({kind:z.literal('load-grain'),from:z.string().regex(/^(?:local\/)?[a-z][a-z0-9-]{0,35}$/)}),
  trigger.extend({kind:z.literal('take-grain')}),
  trigger.extend({kind:z.literal('deliver-grain')}),
  trigger.extend({kind:z.literal('start-performance')}),
  trigger.extend({kind:z.literal('rest-stage')})
]);
export type FixtureAction=z.infer<typeof fixtureAction>;
export const fixtureActionKind=z.enum(['open-latch','load-grain','take-grain','deliver-grain','start-performance','rest-stage']);
export const choiceActionContract='choice-actions/v1' as const;
export const fixtureActionLabel:Record<FixtureAction['kind'],string>={
  'open-latch':'抬起门闩','load-grain':'装粮','take-grain':'取粮','deliver-grain':'交粮',
  'start-performance':'开始演出','rest-stage':'听演出'
};
export const fixtureActionOutcome:Record<FixtureAction['kind'],string>={
  'open-latch':'门闩抬起来了。门已经打开，可以从这里通过。',
  'load-grain':'粮架上的一份粮装上了板车。',
  'take-grain':'你取了一份粮，收进行囊。',
  'deliver-grain':'你当面交给收货人一份粮。',
  'start-performance':'乐手在台上开始演奏。',
  'rest-stage':'这首曲子演完了，乐手正在歇息。'
};
export const fixtureReceipt=z.strictObject({
  operation:fixtureActionKind,targetId:z.string().min(1).max(200),
  transitions:z.array(z.strictObject({fixtureId:z.string().min(1).max(200),before:fixtureState,after:fixtureState})).max(2),
  resources:z.array(z.strictObject({item:z.enum(['grain','herb','gold']),delta:z.number().int().min(-24).max(24)})).max(3)
});
export type FixtureReceipt=z.infer<typeof fixtureReceipt>;

export function fixtureReceiptText(receipt:FixtureReceipt) {
  const costs=receipt.resources.flatMap(({item,delta})=>{
    if(delta>=0 || item==='grain') return [];
    return ['你付了 '+(-delta)+(item==='gold'?' 枚金币。':' 份草药。')];
  });
  return [fixtureActionOutcome[receipt.operation],...costs].join('');
}
export type SiteFixture = z.infer<typeof fixtureSchema>;
export type FixtureView = Pick<SiteFixture,'kind'> & {state:SiteFixture['initial']};
export type FixtureTransition={at:string;state:FixtureView['state'];from?:FixtureView['state']};

export function fixtureObservation({kind,state}:FixtureView) {
  switch(kind) {
    case 'barred-door': return {verb:'查看门闩',text:state==='open'?'门已经打开，可以从这里通过。':'门还关着，门闩没有抬起。'};
    case 'grain-cart': return {verb:'查看板车',text:state==='loaded'?'车上装着一袋粮。':'板车空着。'};
    case 'grain-sacks': return state==='stacked' ? {verb:'查看粮袋',text:'这里还堆着粮袋。'} : {verb:'查看空架',text:'这里的粮已经被取走了。'};
    case 'music-stage': return {verb:'看看舞台',text:state==='playing'?'乐手正在台上演奏。':'这首曲子演完了，乐手正在歇息。'};
  }
}
export function fixtureFrame({kind,state}:FixtureView): readonly [number,number,number,number] {
  const column=(fixtureStates[kind] as readonly string[]).indexOf(state);
  if(column<0) throw Error('物件 '+kind+' 没有状态 '+state+'。');
  return [column*32,Object.keys(fixtureStates).indexOf(kind)*32,32,32];
}
export function fixturePassable(view:FixtureView) {
  return view.kind==='barred-door' && view.state==='open';
}
