import {inReach,type RegionCatalog} from '../../content/seed/regions';
import {coastStop} from '../contracts/coast';
import {episodeState} from '../contracts/episode';
import type {Postcard} from '../contracts/postcard';
import {chapterRegions,currentChapter} from './chapters';
import {containsEvent} from './events';
import {printCard,stops,studios} from './postcard-game';
import type {ReadingRecord} from './readings';
import type {World} from './store';

function genuine(s:World,r?:ReadingRecord) {
  if(!r?.postcard || !r.eventId || !r.eventId.endsWith(':'+r.sequence) || !containsEvent(s,r.eventId) ||
     r.id!=='postcard:'+r.region || !s.activePackages.some(p=>p.regionId===r.region&&p.contentHash===r.contentVersion)) return;
  return printCard(r.postcard);
}

export function voicesSoFar(s:World){
  const voices:(number|null)[]=[null,null,null,null];
  for(const r of Object.values(s.readingRecords??{})){
    const part=r.postcard && stops.indexOf(r.postcard.stop);
    if(part===undefined || part<0 || part>=4)continue;
    const card=genuine(s,r);
    if(card)voices[part]=card.tone;
  }
  return voices;
}

export function atStudio(s:World,catalog:RegionCatalog,placeId:string) {
  const region=catalog.all[s.player.region],hash=region?.contentHash;
  if(!hash||!region.episode || !s.facts.visited.includes(region.id))return;
  const local=region.id.slice(0,region.id.lastIndexOf('/')+1);
  if(!placeId.startsWith(local))return;
  const recent=currentChapter(s);
  const chapter=(s.chapters??(recent?[recent]:[])).find(c=>c.intentEventId===region.journey?.intentEventId ||
    !region.journey&&c.kind==='opening');
  const stop=coastStop(chapter?.goal);
  if(!chapter || !stop || !chapterRegions(s,catalog,chapter).some(r=>r.id===region.id) ||
    !s.activePackages.some(p=>p.regionId===region.id&&p.contentHash===hash))return;
  const {at,after}=studios[stop];
  const spot=catalog.locate(placeId);
  if(placeId!==local+at || spot?.region.id!==region.id || !inReach(s.player,spot.place))return;
  const actual=episodeState(region.episode,s.decisions?.[region.id]).steps.some(({node})=>
    node.id===after && node.at===at && node.on==='choice');
  if(!actual)return;
  const proof=Object.values(s.experienceLedger??{}).find(e=>e.regionId===region.id&&e.contentHash===hash &&
    e.nodeId===after && (e.state==='engaged'||e.state==='resolved') && containsEvent(s,e.eventId));
  if(!proof)return;
  const id='postcard:'+region.id,record=s.readingRecords?.[id];
  const previous=genuine(s,record);
  if(record && (!previous || record.postcard?.stop!==stop))return;
  return {stop,hash,placeId,region:region.id,trigger:proof.eventId,id,previous,record,
    voices:stop==='stage'?voicesSoFar(s):undefined};
}
export type Studio=NonNullable<ReturnType<typeof atStudio>>;
export function takeImprint(studio:Studio,moves:readonly number[]):Postcard {
  return {version:1,stop:studio.stop,moves:[...moves],...(studio.voices&&{voices:studio.voices})};
}
