import {z} from 'zod';

export const vale={
  id:'moon-vale',road:'seed/link/moon-vale',trail:'seed/white/moon-trail',camp:'seed/vale/shepherd',
  north:'seed/vale/wind',south:'seed/vale/water',tree:'seed/vale/pear',ram:'seed/vale/ram',moth:'seed/vale/moth',
  island:'seed/vale/island',journey:'seed/white/vale',footprint:'seed/vale/footprint'
} as const;
export const valeAction=z.enum(['vale-wind','vale-water','vale-low','vale-high','vale-clear','vale-seek','vale-shield','vale-rest','vale-find']);
export type ValeAction=z.infer<typeof valeAction>;
const ev=z.string().min(1).max(220);
const outcome=z.enum(['quiet','fight']);
export const travelerBell=z.enum(['seek','shield']);
export type TravelerBell=z.infer<typeof travelerBell>;
const shrine=z.strictObject({outcome,heard:ev.optional()});
const site=z.string().min(1).max(160);
export const moonVale=z.strictObject({
  entered:ev,air:shrine.optional(),brook:shrine.optional(),held:z.literal(true).optional(),
  tune:z.array(z.enum(['low','high'])).max(3),call:ev.optional(),
  bell:travelerBell.optional(),bond:ev.optional(),wards:z.array(site).optional(),
  finds:z.array(z.strictObject({region:site,event:ev})).optional()
}).refine(v=> (!v.call || !!v.air?.heard && !!v.brook?.heard && !v.tune.length) &&
    (!v.tune.length || !!v.air?.heard && !!v.brook?.heard) && (!!v.bell===!!v.bond) && (!v.bell || !!v.call) &&
    (!v.wards?.length && !v.finds?.length || !!v.bond) &&
    new Set(v.wards).size===(v.wards?.length ?? 0) && new Set(v.finds?.map(f=>f.region)).size===(v.finds?.length ?? 0),
    '月铃谷的合奏、旅伴或路上收获缺少来历。');
export type MoonVale=z.infer<typeof moonVale>;
export function melody(v:MoonVale) {
  const wind=v.air?.outcome==='fight'?['low','low']:['low','high'];
  const water=v.brook?.outcome==='fight'?['high','low']:['high','high'];
  return [...wind,...water];
}
export const sing=(notes:readonly string[])=>notes.map(n=>n==='low'?'咚':'叮').join(' · ');
export const bellLabel=(bell:TravelerBell)=>bell==='seek'?'青铃':'铜铃';
