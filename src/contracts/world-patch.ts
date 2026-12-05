import {z} from 'zod';
import {riverWorkSites} from './water-day';
export class PatchConflict extends Error {}

const id=z.string().min(1).max(160), key=z.string().regex(/^[a-z][a-z0-9-]{0,35}$/);
const branch={node:key,option:z.number().int().min(0).max(3)};
export const residents=z.enum(['seed/river/miller','seed/river/grower','seed/town/merchant']);
const residentRef=z.union([residents,z.string().regex(/^(?!seed\/)[a-z][a-z0-9-]{0,47}\/[a-z][a-z0-9-]{0,47}\/[a-z][a-z0-9-]{0,47}$/)]);
export const residentNames:Readonly<Record<string,string>>={'seed/town/elder':'桑婆婆','seed/river/miller':'谷生','seed/river/grower':'何青','seed/town/merchant':'陶叔','seed/town/ferryman':'阿芦'};
export const services=z.enum([riverWorkSites.mill,riverWorkSites.bed,riverWorkSites.freight]);
const surface=z.enum(['water','bridge','sand']);
export const worldPatch=z.discriminatedUnion('kind',[
  z.strictObject({...branch,kind:z.literal('move-resident'),person:residentRef,from:id,near:id}),
  z.strictObject({...branch,kind:z.literal('service'),service:services,expected:z.boolean(),open:z.boolean()}),
  z.strictObject({...branch,kind:z.literal('crossing'),expected:surface,to:surface}),
  z.strictObject({...branch,kind:z.literal('road'),connectionId:z.enum(['own-a','own-b','seed/link/old-canal']),expected:z.boolean(),open:z.boolean()}),
  z.strictObject({...branch,kind:z.literal('evidence'),key,at:id,text:z.string().min(1).max(140)})
]);
export type WorldPatch=z.infer<typeof worldPatch>;
const provenance={hash:z.string().regex(/^[a-f0-9]{64}$/),eventId:id};
const position=z.number().int().min(0).max(63);
export const worldEdits=z.strictObject({
  people:z.record(residentRef,z.strictObject({...provenance,region:id,x:position,y:position})),
  services:z.partialRecord(services,z.strictObject({...provenance,open:z.boolean()})),
  crossing:z.strictObject({...provenance,surface}).optional(),
  roads:z.record(id,z.strictObject({...provenance,open:z.boolean()})),
  evidence:z.record(id,z.strictObject({...provenance,text:z.string().min(1).max(140),at:id}))
});
