import {coastGoals} from '../contracts/coast';
import {signalHint,signals} from './signal';
import {roadGoals,signalTrips} from '../contracts/living-road';
import type {World} from './store';
import type {RegionCatalog} from '../../content/seed/regions';
import {replayField} from './field';
import {currentChapter,chapterRegions} from './chapters';

// Suggestions are computed from this save only. No call to an author or implicit consent.
export function possibleRoads(s:World,c:RegionCatalog){
  const chapter=currentChapter(s),r=c.all[s.player.region];
  if(!r?.episode?.site||!chapter||!chapterRegions(s,c,chapter).some(x=>x.id===r.id))return [];
  const options={...roadGoals,...signalTrips,reef:coastGoals.reef};
  const labels={skyline:'去霓虹城辨认巡航车',spire:'听风铃塔的回声',relayRing:'去轨道环站接穿梭舱',relay:'看记忆城的末班车',reef:'去珊瑚城查潮沟',luggage:'去行李房取包',harbour:'到码头送信',storm:'冒雨救人再送信',echo:'去井边救人',recital:'安静听一场演出',boss:'挑战井底守卫'};
  const kind=r.episode.field?.kind;
  const pair:(keyof typeof options)[]=kind==='relay'&&r.episode.field?.story==='last-train'?['luggage','recital']:
    kind==='audit'||kind==='shunt'?['harbour','storm']:r.places.some(p=>p.id.endsWith('/ke'))?['relay','reef']:
    kind==='harbour'?['skyline','recital','spire']:kind==='signal'?['echo','spire','relayRing','recital']:
    kind==='recital'?['echo','relay']:['recital','echo','relay'];
  return pair.filter(id=>![chapter,...(s.chapters??[])].some(ch=>ch.goal===options[id])).slice(0,2).map(id=>({id,label:labels[id],words:options[id]}));
}
export function fieldClues(s:World,c:RegionCatalog){
  const r=c.all[s.player.region],f=r?.episode?.field;
  if(!f||!r.contentHash)return '';
  const row=s.fields?.[r.contentHash],q=replayField(f,row);
  if(row?.result)return f.goal+' · 已记下结果。';
  if(signals(f))return signalHint(f,q)?.text??f.goal;
  const clues=[f.goal,q.reported?(f.kind==='audit'?'乘客记得七号。':f.kind==='shunt'?'司机说，过道岔、进白框、转接货闸。':'船票写着：发信，空一拍，再接。'):'',
    q.punch?'票上的孔是三角形。':'',q.lamp!=='off'?f.channels[q.lamp==='left'?0:1]+'正在通电。':'',q.buffer?'小车已经停进白框。':'',q.shield?'铜铃可护一次。':''];
  return clues.filter(Boolean).join(' ');
}
