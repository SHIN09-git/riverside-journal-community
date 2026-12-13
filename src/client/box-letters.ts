import type {Region,RegionCatalog} from '../../content/seed/regions';
import score from './scores.json' with {type:'json'};
import {reelTickMs} from './market-music';
import {white} from '../contracts/whitebriar';
import {vale,melody,sing} from '../contracts/moon-vale';
import {episodeState} from '../contracts/episode';
import type {World} from '../world/store';
import {memories} from '../world/river-lights';
import {arrivalTopic} from '../world/topics';
import {siteScore,type Theme} from './opening-soundscape';

export type AlbumTrack=Theme|'reel';
export type SongLetter={region:Region;theme:AlbumTrack;line:string};

// Pentatonic roots are MIDI pitches. The score and the inn use the same eighth notes.
export const songs={...score, reel:{title:'浮台小舞曲',root:67,tempo:60000/reelTickMs}} satisfies Record<AlbumTrack,{title:string;root:number;tempo:number}>;

function albumScore(s:World,region:Region):AlbumTrack|undefined {
  const e=region.episode;
  if(e?.site?.music!=='market-reel')return siteScore(region);
  const stages=e.site.people.filter(p=>p.fixture?.kind==='music-stage');
  if(!stages.length || stages.some(p=>p.fixture?.initial==='playing'))return 'reel';
  for(const step of episodeState(e,s.decisions?.[region.id]).steps) {
    const action=step.choice.action;
    if(action?.kind==='fixture' && action.operation==='start-performance')return 'reel';
  }
}

// The journey stays in the save. The inn only lays out what this branch
// actually witnessed. A rumour or an installed-but-unvisited scene won't do.
export function songLetters(s:World,catalog:RegionCatalog) {
  const w=s.whitebriar,letters:SongLetter[]=[];
  if(!w?.victory)return letters;
  const seen=new Set(s.facts.visited);
  const village=catalog.get(white.village);
  for(const e of memories(s,catalog).reverse()) {
    const region=catalog.get(e.regionId),theme=albumScore(s,region);
    if(!theme)continue;
    const heard=region.places.find(p=>p.visitor && p.text && s.readTopics?.[arrivalTopic(p)]);
    const line=heard?heard.name+'说：“'+heard.text+'”':e.summary.replace(/来了，可以去听听对方怎么说。$/u,'来了。');
    letters.push({region,theme,line});
  }
  if(w.vale?.call && seen.has(vale.id) && catalog.all[vale.id]) {
    letters.push({region:catalog.get(vale.id),theme:'moon',line:w.vale.bond?
      '玛菈刚学会用手指敲那四个音，栗米就把脑袋搁到了她膝上。':sing(melody(w.vale))+'。山谷里那串羊铃，在匣子里也响得很轻。'});
  }
  if(seen.has(white.pass))letters.push({region:catalog.get(white.pass),theme:'gate',
    line:'旧关门升起时，铁链一环一环滑过去。最后一环落下，风就从远处吹进来了。'});
  if(w.riverLight)letters.push({region:village,theme:'lights',line:'三点灯火漂在木桥下。走出好远才发现，原来有一盏跟着我。'});
  if(w.hearth)letters.push({region:village,theme:'hearth',line:'一件路上的事，换了窗外一面小旗。有人把这晚的炉火声收进了匣子。'});
  letters.push({region:village,theme:'chase',line:'车轮上那两道深痕还留着。车夫说，不磨了，等路上有人问，就能把你的事好好讲一遍。'});
  letters.push({region:village,theme:'village',line:w.bridgeRun?.landings[2]?
    '炉边那两只靴子早晾干了。每次门铃一响，托比都要先低头，看看有没有鸡溜进来。':
    w.breadSack?.decision?.to==='old-post'?'门口压着一张旧货签，写着「第一炉，捎给老驿站」。':
    '你第一次进村时，木桥踩上去吱呀一声。玛菈说，熟客光听脚步就知道谁来了。'});
  return letters;
}
