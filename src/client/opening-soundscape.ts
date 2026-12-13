import type {Region} from '../../content/seed/regions';
import {distance,geometry} from '../../content/seed/regions';
import type {SiteSoundscape} from '../contracts/scenery';
import {white} from '../contracts/whitebriar';
import {vale} from '../contracts/moon-vale';
import {encounterRange} from '../contracts/encounter';
import {clockShop} from '../contracts/field-trial';
import {landscapeFor} from '../contracts/landscape';
import {localTrade} from '../contracts/venue';
import type {World} from '../world/store';
import {villageClear,wardenEngaged} from '../world/whitebriar';

type Bed='water'|'wind'|'hearth'|'banner';
export type Theme=keyof typeof import('./scores.json');
export type ListeningMode='field'|'conversation'|'instrument'|'menu'|'away';
export type SoundLocation={beds:Record<Bed,number>;theme?:Theme;musicLevel:number};
export const conversationGain=.56;
const siteBeds:Record<SiteSoundscape,Omit<SoundLocation['beds'],'water'>>={
  'quiet-field':{wind:.27,hearth:0,banner:0},
  'roadside-inn':{wind:.17,hearth:.34,banner:0},
  'ruined-post':{wind:.38,hearth:0,banner:.22},
  'tidal-quay':{wind:.14,hearth:.12,banner:.07},
  'working-mill':{wind:.17,hearth:.18,banner:0},
  'desert-wind':{wind:.32,hearth:0,banner:.13},
  'deep-wood':{wind:.26,hearth:0,banner:0},
  'hollow-quarry':{wind:.3,hearth:0,banner:.09},
  'intentionally-quiet':{wind:0,hearth:0,banner:0},
};
export function siteScore(region:Region) {
  const site=region.episode?.site;
  if(!site || site.music || site.soundscape==='intentionally-quiet' || site.people.some(p=>p.fixture?.kind==='music-stage'))return;
  if(clockShop(region.name,region.episode))return 'clock';
  const trade=localTrade(region);
  if(trade)return trade;
  const {kind}=landscapeFor(region.name,site.soundscape);
  return kind==='fort'?'ruins':kind==='court'?'road':kind;
}
export function soundLocation(region:Region,state:World):SoundLocation {
  const p=state.player;
  let water=0;
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
    const range=Math.abs(dx)+Math.abs(dy);
    if(range<=2 && geometry(region,p.x+dx,p.y+dy)==='water') water=Math.max(water,1-range*.29);
  }
  const village=region.id===white.village,pass=region.id===white.pass,w=state.whitebriar;
  const at=(id:string,radius:number)=>{
    const place=region.places.find(o=>o.id===id);
    return place?Math.max(0,1-distance(p,place)/radius):0;
  };
  const alarm=!!w && w.alarm && !villageClear(w);
  const site=region.episode?.site;
  const preset=region.id===vale.id?'deep-wood':site || region.contentHash ? site?.soundscape ?? 'quiet-field' : undefined;
  const field=siteScore(region);
  const fight=field && Object.values(state.encounters?.members ?? {}).some(e=>e.regionId===region.id && e.hp &&
    (!e.observation || e.observation==='evade') &&
    (e.aim || e.guard?.recovery || distance(e,p)<=encounterRange(e.behavior)));
  const theme=village ? alarm?'chase':'village':wardenEngaged(state)?'gate':
    region.id===vale.id?'moon':fight?'chase':field;
  const beds=preset ? siteBeds[preset] : {wind:pass ? .43 : village ? .2 : 0,
    hearth:village?at(white.mara,6)*.53:0,banner:pass?at(white.gate,9)*.31:0};
  return {beds:{...beds,water:preset==='intentionally-quiet'?0:water*.44},
    theme,musicLevel:theme==='village' ? .70*(1-.75*at(white.wagon,6)) :
      theme==='gate'||theme==='chase'?.44:theme==='ruins'||theme==='quarry'?.38:.48};
}

const bedKinds:Bed[]=['water','wind','hearth','banner'];
const villageUrl=new URL('./assets/music/bridge-morning.ogg',import.meta.url).href;
const scoreUrls:Record<Exclude<Theme,'village'>,string>={
  gate:new URL('./assets/music/at-the-gate.ogg',import.meta.url).href,
  road:new URL('./assets/music/post-road.ogg',import.meta.url).href,
  ruins:new URL('./assets/music/cold-beacon.ogg',import.meta.url).href,
  quay:new URL('./assets/music/paper-lanterns.ogg',import.meta.url).href,
  post:new URL('./assets/music/low-tide-post.ogg',import.meta.url).href,
  kite:new URL('./assets/music/paper-sails.ogg',import.meta.url).href,
  pilot:new URL('./assets/music/home-in-fog.ogg',import.meta.url).href,
  glass:new URL('./assets/music/glass-blossom.ogg',import.meta.url).href,
  chapel:new URL('./assets/music/sun-window.ogg',import.meta.url).href,
  belfry:new URL('./assets/music/bells-above-clouds.ogg',import.meta.url).href,
  bakery:new URL('./assets/music/second-batch.ogg',import.meta.url).href,
  reef:new URL('./assets/music/house-under-the-tide.ogg',import.meta.url).href,
  rink:new URL('./assets/music/whisker-waltz.ogg',import.meta.url).href,
  mill:new URL('./assets/music/mill-turns.ogg',import.meta.url).href,
  oasis:new URL('./assets/music/wind-well.ogg',import.meta.url).href,
  lights:new URL('./assets/music/three-lanterns.ogg',import.meta.url).href,
  clock:new URL('./assets/music/snow-clock.ogg',import.meta.url).href,
  wood:new URL('./assets/music/fern-letter.ogg',import.meta.url).href,
  quarry:new URL('./assets/music/crystal-well.ogg',import.meta.url).href,
  moon:new URL('./assets/music/moonbell-vale.ogg',import.meta.url).href,
  hearth:new URL('./assets/music/wait-by-the-fire.ogg',import.meta.url).href,
  chase:new URL('./assets/music/running-hooves.ogg',import.meta.url).href
};

export class OpeningSoundscape {
  private loops=new Map<Bed,{source:AudioBufferSourceNode;gain:GainNode;level:number}>();
  private music?:{name:Theme;player:HTMLAudioElement;source:MediaElementAudioSourceNode;gain:GainNode;level:number};
  private villageUrl?:string;
  private position:Partial<Record<Theme,number>>={};
  private fading?:{timer:ReturnType<typeof setTimeout>;release:()=>void};
  private closed=false;
  private location?:SoundLocation;
  private mode:ListeningMode='away';
  private ambience=false;
  private musicEnabled=false;
  private performance=false;
  constructor(private ctx:AudioContext,private ambienceBus:GainNode,private musicBus:GainNode,
    private makeBed:(kind:Bed,output:GainNode)=>AudioBufferSourceNode|undefined) {}
  get customVillage(){return this.villageUrl==='/api/music/village';}
  playhead(theme:Theme) {
    const music=this.music;
    if(!music || music.name!==theme || music.player.paused ||
      music.player.readyState<2 || theme==='village' && this.customVillage) return;
    return music.player.currentTime;
  }
  selectVillageRecording() {
    void fetch('/api/music/village',{method:'HEAD'}).then(r=>
      r.status===200 && r.headers.get('Content-Type')?.startsWith('audio/ogg')?'/api/music/village':villageUrl
    ).catch(()=>villageUrl).then(url=>{
      if(this.closed) return;
      this.villageUrl=url;
      this.mix();
    });
  }
  update(location:SoundLocation,mode:ListeningMode,ambience:boolean,music:boolean,performance=false) {
    if(this.location===location && this.mode===mode && this.ambience===ambience &&
      this.musicEnabled===music && this.performance===performance) return;
    this.location=location;this.mode=mode;this.ambience=ambience;this.musicEnabled=music;this.performance=performance;
    this.mix();
  }
  private mix() {
    if(!this.location || this.closed) return;
    const playing=this.mode==='instrument';
    const audible=this.mode==='field' || this.mode==='conversation' || playing;
    const duck=this.mode==='conversation' ? conversationGain : 1;
    const bedGain=duck*(this.performance || playing ? .22 : 1);
    for(const key of bedKinds) {
      const level=audible && this.ambience?this.location.beds[key]*bedGain:0;
      const existing=this.loops.get(key);
      if(!level) {
        if(existing) {existing.source.stop();existing.source.disconnect();existing.gain.disconnect();this.loops.delete(key);}
      } else if(existing) {
        if(existing.level!==level) {existing.gain.gain.setTargetAtTime(level,this.ctx.currentTime,.18);existing.level=level;}
      } else {
        const gain=this.ctx.createGain(),source=this.makeBed(key,gain);
        if(!source) {gain.disconnect();continue;}
        gain.gain.value=0;gain.connect(this.ambienceBus);gain.gain.setTargetAtTime(level,this.ctx.currentTime,.16);
        source.loop=true;source.start();this.loops.set(key,{source,gain,level});
      }
    }
    const desired=audible && this.musicEnabled && !this.performance && !playing?this.location.theme:undefined;
    if(desired!==this.music?.name || !desired && this.fading) this.stopMusic(!!desired);
    if(!desired) return;
    const level=this.location.musicLevel*duck;
    if(this.music) {
      if(this.music.level!==level) {
        this.music.gain.gain.setTargetAtTime(level,this.ctx.currentTime,.18);this.music.level=level;
      }
      return;
    }
    const url=desired==='village'?this.villageUrl:scoreUrls[desired];
    if(!url) return;
    const player=new Audio(url),source=this.ctx.createMediaElementSource(player),gain=this.ctx.createGain();
    player.loop=true;player.currentTime=this.position[desired] ?? 0;
    gain.gain.value=0;gain.connect(this.musicBus);source.connect(gain);
    gain.gain.setTargetAtTime(level,this.ctx.currentTime,.24);
    this.music={name:desired,player,source,gain,level};
    player.onerror=()=>{
      if(this.music?.player!==player) return;
      this.stopMusic();
      if(url==='/api/music/village') {this.villageUrl=villageUrl;this.mix();}
    };
    void player.play().catch(()=>{if(this.music?.player===player) this.stopMusic();});
  }
  private stopMusic(blend=false) {
    if(this.fading) {
      clearTimeout(this.fading.timer);
      this.fading.release();this.fading=undefined;
    }
    if(!this.music) return;
    const {name,player,source,gain}=this.music;
    if(Number.isFinite(player.currentTime)) this.position[name]=player.currentTime;
    this.music=undefined;player.onerror=null;
    const release=()=>{
      player.pause();source.disconnect();gain.disconnect();player.removeAttribute('src');player.load();
    };
    if(blend && this.ctx.state==='running') {
      gain.gain.setTargetAtTime(0,this.ctx.currentTime,.088);
      const timer=setTimeout(()=>{release();this.fading=undefined;},440);
      this.fading={timer,release};
    } else release();
  }
  close() {
    if(this.location) this.update(this.location,'away',false,false);
    this.stopMusic();this.closed=true;
  }
}
