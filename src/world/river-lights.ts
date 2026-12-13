import {inReach,type RegionCatalog} from '../../content/seed/regions';
import {white} from '../contracts/whitebriar';
import type {ExperienceRecord} from '../contracts/candidate';
import type {World} from './store';

// A road memory must come from play in this save. Take the most recent
// resolution at each place, not an offered chapter or somebody else's report.
export function memories(s:World,catalog?:RegionCatalog) {
  const visited=new Set(s.facts.visited),places=new Map<string,ExperienceRecord>();
  for(const e of Object.values(s.experienceLedger??{})) {
    if(e.state!=='resolved'||e.evidence!=='observation'||!visited.has(e.regionId)||
      catalog && catalog.all[e.regionId]?.contentHash!==e.contentHash)continue;
    const prior=places.get(e.regionId);
    if(!prior||prior.eventSeq<e.eventSeq)places.set(e.regionId,e);
  }
  return [...places.values()].sort((a,b)=>a.eventSeq-b.eventSeq);
}

export const lightNames=['橘子灯','青莲灯','海棠灯'] as const;
export type LightTone=0|1|2;
export type LightStory={name:string;event:string;line:string;rank:number;seed:number};
export function lightStories(s:World,c:RegionCatalog):LightStory[] {
  if(!s.whitebriar?.victory)return [];
  return memories(s,c).map((e,index)=>{
    const region=c.get(e.regionId);
    return {name:region.name,event:e.eventId,rank:index+1,seed:region.seed,
      line:e.summary.replace(/来了，可以去听听对方怎么说。$/u,'来了。')};
  });
}

export function lightOrder(rows:readonly LightStory[]) {
  if(rows.length!==3)return [];
  const offset=Math.abs(rows[1].seed)%2+1;
  // Keep the places in actual travel order and shuffle only the slips.
  return [offset,(offset+1)%3,(offset+2)%3];
}

export function keepLight(s:World,c:RegionCatalog,slips:readonly string[],answers:readonly number[],keep:number) {
  const host=c.locate(white.mara);
  if(!host||host.region.id!==white.village||s.player.region!==white.village||!inReach(s.player,host.place)||
     !Number.isInteger(keep)||keep<0||keep>2||slips.length!==3||answers.length!==3)return;
  const stories=lightStories(s,c),start=stories.findIndex(e=>e.event===slips[0]);
  if(start<0)return;
  const rows=stories.slice(start,start+3);
  if(rows.length!==3||!rows.every((row,i)=>row.event===slips[i])||!lightOrder(rows).every((k,i)=>answers[i]===k))return;
  return {eventId:rows[keep].event,tone:keep as LightTone,lit:true};
}
