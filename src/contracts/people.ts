import {z} from 'zod';

// Old saves with no explicit appearance use this exact historical order.
const legacyAppearances=Object.freeze(['elder','merchant','ferryman','headcloth','braid','reed-cape','red-satchel'] as const);
export const localAppearanceId=z.enum(legacyAppearances);
export const whitebriarAppearances=['ivy','rowan','mara'] as const;
export const appearanceId=z.enum([...legacyAppearances,...whitebriarAppearances]);
export type AppearanceId=z.infer<typeof appearanceId>;
const ref=z.string().min(1).max(180),short=z.string().trim().min(1).max(100);
export const persona=z.strictObject({
  appearanceId,bundleId:z.string().max(80).nullable().optional(),occupation:short.max(24),want:short,knowledge:short,voice:short,
  relationships:z.array(ref).max(4)
});
export type Persona=z.infer<typeof persona>;
export const personView=persona.extend({entityId:ref,name:short,homeRegion:ref,currentRegion:ref,
  movable:z.boolean().optional(),capabilities:z.array(short).max(8),witnessed:z.array(ref).max(8)});
export function personKind(kind:string) {return ['elder','merchant','ferryman','speaker'].includes(kind);}
export function personRole(role:string) {return ['resident','worker','traveller','trader'].includes(role);}
export function resolvePersona(profile:Persona|null|undefined,packageId:string) {
  return profile && {...profile,relationships:profile.relationships.map(id=>id.replace(/^local\//,packageId+'/'))};
}
export function appearanceFor(id:string):AppearanceId {
  let value=0;
  for(const char of id) value=(Math.imul(value,31)+char.charCodeAt(0))>>>0;
  return legacyAppearances[value%legacyAppearances.length];
}
