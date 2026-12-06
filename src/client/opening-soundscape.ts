import type {Region} from '../../content/seed/regions';
import {distance,geometry} from '../../content/seed/regions';
import type {SiteSoundscape} from '../contracts/scenery';
import {white} from '../contracts/whitebriar';
import type {World} from '../world/store';
import {villageClear,wardenEngaged} from '../world/whitebriar';

type Bed='water'|'wind'|'hearth'|'banner';
type Theme='village'|'gate';
export type ListeningMode='field'|'conversation'|'menu'|'away';
export type SoundLocation={beds:Record<Bed,number>;theme?:Theme;musicLevel:number};
export const conversationGain=.56;
const siteBeds:Record<SiteSoundscape,Omit<SoundLocation['beds'],'water'>>={
  'quiet-field':{wind:.27,hearth:0,banner:0},
  'roadside-inn':{wind:.17,hearth:.34,banner:0},
  'ruined-post':{wind:.38,hearth:0,banner:.22},
  'intentionally-quiet':{wind:0,hearth:0,banner:0},
};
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
  const theme=village && !alarm?'village':wardenEngaged(state)?'gate':undefined;
  const site=region.episode?.site;
  const preset=site || region.contentHash ? site?.soundscape ?? 'quiet-field' : undefined;
  const beds=preset ? siteBeds[preset] : {wind:pass ? .43 : village ? .2 : 0,
    hearth:village?at(white.mara,6)*.53:0,banner:pass?at(white.gate,9)*.31:0};
  return {beds:{...beds,water:preset==='intentionally-quiet'?0:water*.44},
    theme,musicLevel:theme==='gate' ? .44 : .70*(1-.75*at(white.wagon,6))};
}

const bedKinds:Bed[]=['water','wind','hearth','banner'];
const villageUrl=new URL('./assets/music/bridge-morning.ogg',import.meta.url).href;
const gateUrl=new URL('./assets/music/at-the-gate.ogg',import.meta.url).href;

export class OpeningSoundscape {
  private loops=new Map<Bed,{source:AudioBufferSourceNode;gain:GainNode;level:number}>();
  private music?:{name:Theme;player:HTMLAudioElement;source:MediaElementAudioSourceNode;gain:GainNode;level:number};
  private villageUrl?:string;
  private position:Partial<Record<Theme,number>>={};
  private closed=false;
  private location?:SoundLocation;
  private mode:ListeningMode='away';
  private ambience=false;
  private musicEnabled=false;
  private performance=false;
  constructor(private ctx:AudioContext,private ambienceBus:GainNode,private musicBus:GainNode,
    private makeBed:(kind:Bed,output:GainNode)=>AudioBufferSourceNode|undefined) {}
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
    const audible=this.mode==='field' || this.mode==='conversation';
    const duck=this.mode==='conversation' ? conversationGain : 1;
    const bedGain=duck*(this.performance ? .22 : 1);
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
    const desired=audible && this.musicEnabled && !this.performance?this.location.theme:undefined;
    if(desired!==this.music?.name) this.stopMusic();
    if(!desired) return;
    const level=this.location.musicLevel*duck;
    if(this.music) {
      if(this.music.level!==level) {
        this.music.gain.gain.setTargetAtTime(level,this.ctx.currentTime,.18);this.music.level=level;
      }
      return;
    }
    const url=desired==='village'?this.villageUrl:gateUrl;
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
  private stopMusic() {
    if(!this.music) return;
    const {name,player,source,gain}=this.music;
    if(Number.isFinite(player.currentTime)) this.position[name]=player.currentTime;
    this.music=undefined;player.onerror=null;player.pause();source.disconnect();gain.disconnect();
    player.removeAttribute('src');player.load();
  }
  close() {
    if(this.location) this.update(this.location,'away',false,false);
    this.stopMusic();this.closed=true;
  }
}
