import {z} from 'zod';

// "at" names one concrete operation at a real object. Ordinary episode object IDs never contain #.
export const workId=z.string().max(160).regex(/^[a-z][a-z0-9_/-]+#(?:mill|nursery|undecided|compare-silt|compare-cargo|compare-accounts|bridge|bake|make-balm|barter-grain(?:\/mill)?|barter-herb(?:\/(?:nursery|carriers))?|sell-herb|(?:adjust|cross)\/[a-z][a-z0-9_-]{0,31})$/);
export const workOption=z.strictObject({id:workId,label:z.string().min(1).max(100)});
export type WorkOption=z.infer<typeof workOption>;
export const workPlace=(id:string)=>id.slice(0,id.indexOf('#'));
export const workVerb=(id:string)=>id.slice(id.indexOf('#')+1);
export function matchesWork(expected:string,performed:string) {
  return performed===expected || (expected.endsWith('#barter-herb') || expected.endsWith('#barter-grain')) &&
    performed.startsWith(expected+'/');
}
export function singleUseWork(id:string) {
  const verb=workVerb(id);
  return verb==='bridge' || verb.startsWith('compare-') || verb.startsWith('cross/');
}
export function workFamily(id:string) {
  const verb=workVerb(id);
  if (['mill','nursery','undecided'].includes(verb)) return 'allocate-water';
  if (verb.startsWith('compare-')) return 'compare-evidence';
  if (verb.startsWith('barter-') || verb==='sell-herb') return 'exchange-supplies';
  if (verb==='bake' || verb==='make-balm') return 'prepare-supplies';
  if (verb==='bridge') return 'build-crossing';
  return verb.startsWith('adjust/')?'adjust-control':'cross-mechanism';
}
