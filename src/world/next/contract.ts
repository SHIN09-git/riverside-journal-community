// A versioned, finite author language. Unknown fields, program text as commands,
// mutable state outside this map and arbitrary asset URLs are deliberately absent.
import {z} from 'zod';
import {canonical,sha256} from '../../contracts/content';

export const digest=(value:unknown)=>sha256(new TextEncoder().encode(canonical(JSON.parse(JSON.stringify(value)))));
export const key=z.string().regex(/^[a-z][a-z0-9-]{0,39}$/).refine(k=>!Object.hasOwn(Object.prototype,k));
export const short=z.string().trim().min(1).max(105);
export const tag=z.string().trim().min(1).max(42);
export const ref=z.string().min(1).max(192);
export const fingerprint=z.string().regex(/^[a-f0-9]{64}$/);
export const pos=z.tuple([z.int().min(0).max(23),z.int().min(0).max(9)]);
export type Pos=z.infer<typeof pos>;
export const verbs=['connect','allocate','inspect','compare','track','negotiate','dodge','counter','play','rest','discover','bake','send','close'] as const;
export const feature=z.enum(['power','transport','health','current','harvest','message','performance','weather','hazard','proof','provision','passage','discovery']);
export const role=z.enum(['oven','house','relay','tower','clinic','rail','kiosk','person','archive','lamp','gate','sluice','boat','field','mill','stage','sentry','custom']);
export const capabilities:Record<z.infer<typeof role>,z.infer<typeof feature>[]>={
  oven:['provision'],house:['message','discovery'],relay:['power'],tower:['power','message'],clinic:['health','power'],
  rail:['transport','power'],kiosk:['message','power'],person:['proof','message','discovery'],archive:['proof','message'],
  lamp:['power'],gate:['passage','power'],sluice:['current','passage'],boat:['transport','current'],
  field:['harvest','current'],mill:['harvest','current'],stage:['performance','discovery'],sentry:['hazard'],custom:['discovery']
};
const distinct=(a:unknown[])=>new Set(a.map(v=>JSON.stringify(v))).size===a.length;
const keys=z.array(key).max(24).refine(distinct);
const features=z.array(feature).max(12).refine(distinct);
export const worldRule=z.strictObject({id:key,law:short,observable:feature});
export const worldSchema=z.strictObject({
  id:key,version:z.int().positive(),origin:key.nullable(),title:tag,technology:short,society:short,
  subject:tag,scene:z.enum(['coast','metro','delta','upland']),sound:z.enum(['surf','pulse','reeds','bells']),
  palette:z.array(z.string().regex(/^#[a-fA-F0-9]{6}$/)).length(5),
  rules:z.array(worldRule).min(1).max(8),requires:features,bans:z.array(role).max(18).refine(distinct),
  carry:keys,knowledge:z.literal('witness-or-delivery')
});
export type WorldSpec=z.infer<typeof worldSchema>;
const exception=z.strictObject({district:key,cause:short,until:short,rule:worldRule});
export const proposal=z.strictObject({
  mode:z.enum(['new','continue','district']),world:worldSchema,basis:z.array(ref).max(12).refine(distinct),
  arrival:short,exception:exception.optional(),transport:key.optional()
});
export type Proposal=z.infer<typeof proposal>;

// 0 is transparent. Coordinates are always relative to the lower middle
// foot; at most 4 layers, 8 frames and 32 × 32 pixels per sprite.
const grid=z.array(z.string().regex(/^[0-9a-f]{1,32}$/)).min(1).max(32);
const layer=z.strictObject({name:key,frames:z.array(grid).min(1).max(8)});
export const pixelPart=z.strictObject({id:key,version:z.int().min(1).max(99),author:tag,
  license:z.enum(['MIT','CC0-1.0','CC-BY-4.0']),credit:short,colors:z.array(z.string().regex(/^#[a-fA-F0-9]{6}$/)).min(1).max(15),
  cadence:z.int().min(80).max(2000),layers:z.array(layer).min(1).max(4),solid:z.boolean(),
  method:z.enum(['decoration','gate','lamp','beacon']),anchor:z.tuple([z.int().min(0).max(31),z.int().min(0).max(31)]).optional()}).superRefine((p,ctx)=>{
    const h=p.layers[0].frames[0].length,w=p.layers[0].frames[0][0].length;
    const issue=(message:string)=>ctx.addIssue({code:'custom',message});
    if(p.anchor && (p.anchor[0]!==Math.floor(w/2) || p.anchor[1]!==h-1)) issue('脚底偏离网格');
    if(!distinct(p.layers.map(l=>l.name)))issue('重复图层');
    if(p.method==='gate' && (!p.solid || !p.layers.some(l=>l.frames.length>=2)))issue('闸机须有阻挡和开关帧');
    for(const l of p.layers)for(const frame of l.frames){
      if(frame.length!==h || frame.some(row=>row.length!==w || [...row].some(c=>parseInt(c,16)>p.colors.length)))issue('帧尺寸或调色板不匹配');
    }
    if(!p.layers.some(l=>l.frames.some(f=>f.some(r=>/[1-9a-f]/.test(r))))) issue('空白部件');
  });
export type PixelPart=z.infer<typeof pixelPart>;
export const fixture=z.strictObject({
  id:key,role,at:pos,name:tag,part:key.optional(),speaker:tag.optional(),line:short.optional(),witnesses:z.array(ref).max(8).optional()
});
const screen=z.strictObject({
  on:keys,open:keys,people:z.int().min(0).max(8),traffic:z.enum(['none','waiting','moving','moored']),
  level:z.int().min(0).max(3),cue:z.enum(['quiet','low','high','chime','danger','rhythm']),
  proof:keys,focus:key.optional()
});
export type Screen=z.infer<typeof screen>;
export const action=z.strictObject({
  id:key,at:key,verb:z.enum(verbs),label:tag,preview:short,to:key,rule:key,
  cost:z.enum(['none','time','power','privacy','water','grain','testimony','risk']),
  mode:z.enum(['step','recover','error','commit','quiet','defer','refuse']),
  requires:keys.optional()
});
export type Step=z.infer<typeof action>;
export const sceneState=z.strictObject({
  id:key,line:short,view:screen,actions:z.array(action).max(6),
  result:z.strictObject({fact:key,description:short,grant:key.optional(),witnesses:keys,follow:key.optional()}).optional()
});
export const mapSchema=z.strictObject({entry:pos,returnAt:pos,exit:pos,walls:z.array(pos).max(130).refine(distinct),
  fixtures:z.array(fixture).min(1).max(18),parts:z.array(pixelPart).max(10)});
export const stopSchema=z.strictObject({
  schema:z.literal(1),id:key,district:key,title:tag,goal:short,world:key,
  type:z.enum(['decision','puzzle','action','quiet']),map:mapSchema,start:key,states:z.array(sceneState).min(2).max(22),
  references:z.array(ref).max(12).refine(distinct),ruleIds:keys,
  premise:z.strictObject({event:ref,fact:key,method:key}).optional(),
  module:z.strictObject({id:key,version:z.literal(1),stateVersion:z.literal(1),read:z.array(ref).max(12),
    tests:z.array(z.strictObject({actions:z.array(key).min(1).max(24),expect:key})).min(1).max(12)}).optional()
});
export type Stop=z.infer<typeof stopSchema>;
export type Site=Stop['map']['fixtures'][number];
export type Node=Stop['states'][number];
export const orderSchema=z.strictObject({
  id:ref,revision:z.int().positive(),branch:ref,origin:key.nullable(),parent:ref.nullable(),words:short,
  requires:features,forbid:z.array(role).max(18),repeat:z.boolean(),accepted:z.int().nonnegative(),basis:fingerprint,
  promises:z.array(ref).max(16)
});
export type Order=z.infer<typeof orderSchema>;
export type Switches={author:boolean;parts:boolean;extensions:boolean};
export const disabled:Switches={author:false,parts:false,extensions:false};
export const enabled:Switches={author:true,parts:true,extensions:true};
export const body=z.strictObject({proposal,stop:stopSchema});
export type Body=z.infer<typeof body>;
export const draftSchema=body.extend({order:orderSchema,fingerprint,revision:z.int().positive(),dependencies:fingerprint,
  review:z.strictObject({kind:z.enum(['full','dialogue']),paths:z.array(short),facts:z.array(ref)}),
  locks:z.record(key,fingerprint)});
export type Draft=z.infer<typeof draftSchema>;
export const targetSchema=z.strictObject({worldId:ref,branchId:ref});
export type Target=z.infer<typeof targetSchema>;
