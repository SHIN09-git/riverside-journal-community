import {z} from 'zod';
import {signalSpec} from './signal';
const line=z.string().trim().min(1).max(180), n=z.number().int().nonnegative();
const fieldKind=z.enum(['relay','audit','shunt','harbour','echo','recital','signal']);
export const fieldSource=z.strictObject({region:line,hash:line,eventId:line,result:line});
export const fieldSpec=z.strictObject({version:z.literal(1),kind:fieldKind,story:z.enum(['last-train','free']),
  challenge:z.enum(['quiet','adventure','boss']),source:fieldSource.optional(),goal:line,law:line,
  channels:z.tuple([line,line]),claims:z.array(z.strictObject({quote:line,action:line})).max(10).optional(),
  offset:n.max(2),signal:signalSpec.optional()
}).refine(f=>f.kind==='signal'?!!f.signal&&f.challenge==='quiet'&&f.story==='free'&&!f.source:!f.signal,
  '只有独立的三拍现场才需要作者提交信号规则。');
export const fieldAt=z.enum(['desk','left','right','ticket','witness','floor']);
export const fieldInput=z.strictObject({at:fieldAt,key:line,serial:z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),x:n.max(34),y:n.max(21),duration:n.max(120000).optional(),bell:z.enum(['shield','seek']).optional()});
export const fieldRecord=z.strictObject({version:z.literal(1),kind:fieldKind,region:line,count:n.max(Number.MAX_SAFE_INTEGER),
  inputs:z.array(fieldInput).max(160),assisted:z.boolean(),tune:z.array(z.enum(['low','high'])).length(4).optional(),
  eventId:line.optional(),result:line.optional()});
export const nightLetter=z.strictObject({hash:line,region:line,ke:line,filling:line,status:z.enum(['ask','later','decline']),
  event:line,delivered:line.optional(),lit:line.optional(),packed:line.optional(),arrival:fieldSource.optional()});
export type FieldSpec=z.infer<typeof fieldSpec>;
export type FieldInput=z.infer<typeof fieldInput>;
export type FieldRecord=z.infer<typeof fieldRecord>;
export type FieldAt=z.infer<typeof fieldAt>;
export const fieldDuration=32*1880;
export const fieldSeats=['甲 · 七号 · 圆孔','乙 · 七号 · 三角孔','丙 · 九号 · 三角孔'];
export const echoCentre={x:13,y:10};
