import {speech,type Recording} from './recordings';
import type {SoundMark} from '../contracts/handwork';
import {playhouse} from '../contracts/venue';
import soundCatalog from '../../content/presentation/sound-v1.json';
import {sha256} from '../contracts/content';
import {distance,geometry,same,type Region} from '../../content/seed/regions';
import {bellRopeTile} from '../../content/seed/white-maps';
import type {PlayerEventV2} from '../contracts/observation';
import type {World,WorldStore} from '../world/store';
import {combatBeatId,white,type CombatPresentationEvent} from '../contracts/whitebriar';
import {episodeState} from '../contracts/episode';
import {canPullWardenBell,wardenEngaged} from '../world/whitebriar';
import {conversationGain,OpeningSoundscape,soundLocation,type SoundLocation,type ListeningMode} from './opening-soundscape';
import {random} from './pixels';
import {marketReel} from './market-music';
import type {AlbumTrack} from './box-letters';

function performing(region:Region) {
  if(region.episode?.site?.music!=='market-reel') return false;
  const stages=region.places.filter(place=>place.fixture?.kind==='music-stage');
  return !stages.length || stages.some(place=>place.fixture?.state==='playing');
}

type SyntheticSound='grass'|'sand'|'wood'|'stone'|'confirm'|'inventory'|'gate'|'water'|'wind'|'hearth'|'banner'|'world-ready'|'rope-ready'|'danger'|'hit'|'fail'|'bell'|'hammer'|'echo'|'armor'|'seal-break'|'rune';
type SampleSound='confirm'|'cancel'|'book-open'|'book-close'|'page-turn'|'slash'|'contact'|'armor'|'hammer'|'echo'|'seal-break';
const samples=new Map(soundCatalog.map(asset=>[asset.id,asset]));
export type Sound = SyntheticSound | SampleSound;
const sampleFallback:Record<SampleSound,SyntheticSound>={
  confirm:'confirm', cancel:'fail', 'book-open':'wood', 'book-close':'wood', 'page-turn':'sand',
  slash:'sand', contact:'hit', armor:'armor', hammer:'hammer', echo:'echo', 'seal-break':'seal-break'
};
const sampleUrls=typeof window==='undefined' ? {} :
  import.meta.glob<string>('./assets/sfx/*.wav',{query:'?url',import:'default',eager:true});
export const soundGroups = { ambience: '环境', effects: '音效', voice: '语音', music: '音乐' } as const;
export type SoundGroup = keyof typeof soundGroups;
const fullLevels = { ambience: 100, effects: 100, voice: 100, music: 100 };
export type SoundSettings={volume:number;muted:boolean;groups:Record<SoundGroup,number>;autoVoice?:boolean};
function percent(value:unknown, fallback:number) {
  return typeof value==='number' && Number.isFinite(value) ? Math.max(0,Math.min(100,Math.round(value))) : fallback;
}
const preference='riverside.sound.v1';
const duration:Record<SyntheticSound,number>={grass:.09,sand:.13,wood:.1,stone:.085,confirm:.13,inventory:.26,gate:.33,water:2.8,wind:4.8,hearth:3.7,banner:3.2,'world-ready':.46,'rope-ready':.27,danger:.23,hit:.17,fail:.19,bell:1.85,hammer:.57,echo:.74,armor:.25,'seal-break':1.02,rune:.76};
function sampleCue(ctx:AudioContext,cue:SyntheticSound) {
  const length=duration[cue],buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*length),ctx.sampleRate),out=buffer.getChannelData(0);
  const rng=random(173+cue.charCodeAt(0)),tau=2*Math.PI;
  let low=0,previous=0;
  for(let i=0;i<out.length;i++) {
    const t=i/ctx.sampleRate,n=t/length,white=rng()*2-1;
    low+=.068*(white-low);
    const mid=white-previous;previous=white;
    const note=(hz:number,start=0,decay=36)=>t<start?0:Math.sin(tau*hz*(t-start))*Math.exp(-decay*(t-start));
    const envelope=Math.min(1,t*650,(length-t)*130),pulse=Math.exp(-n*5);
    let wave=0;
    switch(cue) {
      case 'grass': wave=(white*.23+low*.8)*pulse;break;
      case 'sand': wave=(mid*.13+low*.65)*Math.exp(-n*2.9);break;
      case 'wood': wave=note(173)*.36+note(312,0,56)*.13+low*pulse;break;
      case 'stone': wave=note(725,0,75)*.17+mid*.18*pulse;break;
      case 'confirm': wave=note(438,0,29)*.26+note(656,.032,38)*.16;break;
      case 'inventory': wave=note(590,0,26)*.26+note(886,.083,19)*.24;break;
      case 'gate': wave=low*Math.exp(-n*2)*1.3+note(126,0,24)*.35+note(82,.18,32)*.37;break;
      case 'water': wave=(low*.47+white*.018)*(.78+.18*Math.sin(tau*n*3));break;
      case 'wind': wave=low*.23*(.7+.28*Math.sin(tau*n));break;
      case 'hearth': wave=low*.23+mid*.085*Math.max(0,Math.sin(tau*n*7))**38;break;
      case 'banner': wave=mid*.042*Math.max(0,Math.sin(tau*n))**8*(.6+.4*Math.sin(t*38));break;
      case 'world-ready': wave=note(523,0,15)*.17+note(784,.14,14)*.14;break;
      case 'rope-ready': wave=note(242,0,17)*.25+note(587,.07,19)*.15;break;
      case 'danger': wave=note(242,0,17)*.25+note(288,.09,16)*.23;break;
      case 'hit': wave=low*pulse*1.8+note(92,0,24)*.48;break;
      case 'bell': wave=note(196,0,1.7)*.33+note(327,0,2.2)*.15+note(489,0,3)*.1+note(775,0,5)*.1+mid*Math.exp(-t*90)*.21;break;
      case 'hammer': wave=(low*3+white*.39)*Math.exp(-t*20)+note(56,0,12)*.64+note(101,0,15)*.28+note(387,0,36)*.09;break;
      case 'echo': wave=low*Math.exp(-t*13)*1.9+note(73,0,13)*.41+note(108,.08,8)*.35+note(165,.13,9)*.16;break;
      case 'armor': wave=mid*Math.exp(-t*34)*.20+low*Math.exp(-t*26)*.54+note(812,0,24)*.24+note(1172,.016,35)*.1;break;
      case 'rune': wave=note(192,0,9)*.28+note(291,.085,7)*.22+note(539,.22,9)*.15+mid*Math.exp(-t*14)*.19;break;
      case 'seal-break': wave=mid*Math.exp(-t*16)*.22+note(588,0,9)*.28+note(784,.1,7)*.22+note(987,.24,7)*.19+note(130,.39,9)*.22+low*Math.max(0,1-Math.abs(t-.58)/.21)*.8;break;
      case 'fail': wave=note(236,0,24)*.27+note(167,.07,26)*.24;break;
    }
    out[i]=wave*envelope;
  }
  return buffer;
}
function surface(here:Region,p:World['player']):Sound {
  const ground=geometry(here,p.x,p.y),tile=here.grid?.terrain[p.y]?.[p.x];
  if((tile==='g'||tile==='p') && playhouse(here)?.quay)return 'wood';
  return ground==='bridge' || tile==='b'?'wood':ground==='sand'?'sand':tile==='c'?'stone':'grass';
}
function combatCues(event:CombatPresentationEvent): Sound[] {
  if(event.kind!=='attack') {
    switch(event.kind) {
      case 'bell': case 'alarm': return ['bell'];
      case 'signal': return ['rope-ready'];
      case 'phase': case 'rune': return ['rune'];
      case 'victory': return ['seal-break'];
      case 'opening': return [];
      case 'quick-step': return ['sand'];
      case 'brace': return ['stone'];
    }
  }
  if(event.phase==='telegraph') {
    if(event.attackKind==='fox_print')return ['rune'];
    if(event.attackKind==='antler_rush') return ['sand','danger'];
    if(event.attackKind==='wing_ring') return ['rune'];
    if(event.attackKind==='wing_bloom') return ['rune','echo'];
    return event.attackKind==='landing_shock'?['rune','danger']:['danger'];
  }
  const hit=event.outcomes.some(outcome=>outcome.result==='hit');
  const guarded=event.outcomes.some(outcome=>outcome.result==='blocked' && outcome.targetId==='player');
  if(guarded) return ['armor'];
  if(event.attackKind==='player_slash') {
    if(hit) return ['slash','contact'];
    return event.outcomes.some(outcome=>outcome.result==='blocked')?['slash','armor']:['slash'];
  }
  if(event.attackKind==='fox_print')return hit?['sand','hit']:['sand','echo'];
  if(event.attackKind==='antler_rush') return hit?['stone','hit']:['stone','sand'];
  if(event.attackKind==='wing_ring' || event.attackKind==='wing_bloom') return hit?['echo','hit']:['echo'];
  if(event.attackKind==='warden_slam') return hit?['hammer','hit']:['hammer'];
  if(event.attackKind==='warden_echo' || event.attackKind==='landing_shock') return hit?['echo','hit']:['echo'];
  return hit?['hit']:[];
}
function consequence(events:readonly PlayerEventV2[],before:World,after:World):Sound|undefined {
  if(after.player.hp<before.player.hp || events.some(e=>e.kind==='combat_resolved' && e.payload.rescued)) return 'hit';
  if(events.some(e=>e.kind==='frontier_action' && e.payload.action==='pass-prepare-screen')) return 'echo';
  if(events.some(e=>['mechanism_adjusted','water_allocated','timber_moved'].includes(e.kind))) return 'gate';
  if(events.some(e=>e.kind==='frontier_action' && ['sword','bread-post-gift'].includes(e.payload.action) ||
    ['resources_gathered','goods_traded','provisions_made','supplies_exchanged'].includes(e.kind)) ||
    !before.entities.chestOpened && after.entities.chestOpened) return 'inventory';
  if(Object.values(after.encounters.members).some(e=>e.aim && !before.encounters.members[e.id]?.aim)) return 'danger';
  if(events.some(e=>e.kind==='combat_resolved')) return 'hit';
  if(events.some(e=>e.origin==='player' && !['opportunity_seen','region_entered','goal_tracked','news_wait_started','news_wait_ended'].includes(e.kind))) return 'confirm';
}
export class GameAudio {
  settings:SoundSettings={volume:55,muted:false,groups:{...fullLevels},autoVoice:false};
  private context?:AudioContext;
  private master?:GainNode;
  private buses = new Map<SoundGroup,GainNode>();
  private soundscape?:OpeningSoundscape;
  private location:SoundLocation;
  private musicBox?:AlbumTrack | 'quiet';
  private listening:ListeningMode='away';
  private readyCue=false;
  private marketBand?:{source:AudioBufferSourceNode;gain:GainNode;level:number;start:number};
  private bandPosition=0;
  private bandBuffer?:AudioBuffer;
  private atPerformance=false;
  /** Foreground, controllable stage time only; not proof that a human heard the music. */
  stageElapsed=0;
  private voiceBuffers=new Map<Recording,Promise<AudioBuffer|undefined>>();
  private voiceDone?:(failed:boolean)=>void;
  private activeVoice?: AudioBufferSourceNode;
  private voiceRequest = 0;
  private buffers=new Map<SyntheticSound,AudioBuffer>();
  private sampled=new Map<SampleSound,Promise<AudioBuffer|undefined>>();
  private decoded=new Map<SampleSound,AudioBuffer>();
  private lastSample=new Map<SampleSound,number>();
  private activeSamples=new Map<SampleSound,Set<AudioBufferSourceNode>>();
  private effectEpoch=0;
  private activeCombat=new Set<AudioBufferSourceNode>();
  private horns=new Set<OscillatorNode>();
  private lastCombatRevision=0;
  private consumedCombat=new Set<string>();
  constructor(world:WorldStore) {
    try {
      const saved=JSON.parse(localStorage.getItem(preference) ?? 'null');
      if(saved && typeof saved.muted==='boolean') {
        this.settings.volume=percent(saved.volume,55);
        this.settings.muted=saved.muted;
        this.settings.autoVoice=saved.autoVoice===true;
        for(const group of Object.keys(fullLevels) as SoundGroup[]) this.settings.groups[group]=percent(saved.groups?.[group],100);
      }
    } catch { /* Sound preferences can be used for the current visit without storage. */ }
    let previous=world.state;
    const initialRegion=world.catalog.get(previous.player.region);
    this.location=soundLocation(initialRegion,previous);
    this.atPerformance=performing(initialRegion);
    const stop=world.subscribe((state,_change,events=[],presentation=[])=>{
      const before=previous;previous=state;
      const here=world.catalog.get(state.player.region),moved=before.player.region!==state.player.region || !same(before.player,state.player);
      const playing=performing(here);
      if(!playing||!this.atPerformance||before.player.region!==state.player.region)this.stageElapsed=0;
      if(moved || before.whitebriar!==state.whitebriar || events.length || presentation.length || this.atPerformance!==playing) {
        this.atPerformance=playing;
        this.location=soundLocation(here,state);this.mixField();
      }
      if(events.some(e=>e.kind==='package_activated' && e.payload.entryCondition==='available-action')) this.readyCue=true;
      if(state.whitebriar?.victory && state.activePackages.some(p=>{
        if(before.whitebriar?.victory && !events.some(e=>e.kind==='package_activated' && e.payload.contentHash===p.contentHash)) return false;
        const ep=world.catalog.all[p.regionId]?.episode;
        return ep?.anchor===white.gate && ep.site && episodeState(ep,state.decisions?.[p.regionId]).open;
      })) this.readyCue=true;
      if(before.player.region!==state.player.region) {
        this.stopVoice();this.stopEffects();
      }
      if(presentation.length) {
        for(const event of presentation) {
          const rescued=event.kind==='attack' && event.outcomes.some(outcome=>outcome.rescued) && event.regionId===before.player.region;
          if(event.stateRevision<this.lastCombatRevision || event.regionId!==state.player.region && !rescued) continue;
          if(event.stateRevision>this.lastCombatRevision) {this.consumedCombat.clear();this.lastCombatRevision=event.stateRevision;}
          const beat=combatBeatId(event);
          if(this.consumedCombat.has(beat)) continue;
          this.consumedCombat.add(beat);
          const byRope=state.whitebriar && state.player.region===white.pass && distance(state.player,bellRopeTile)<=1 && canPullWardenBell(state.whitebriar);
          for(const cue of combatCues(event)) this.play(cue==='danger' && byRope?'rope-ready':cue,true);
        }
        return;
      }
      const cue=consequence(events,before,state);
      if(this.readyCue && (!cue || cue==='confirm') && !wardenEngaged(state) && this.listening==='field') {
        this.readyCue=false;this.play('world-ready');return;
      }
      if(cue) this.play(cue);
      else if(moved) this.play(surface(here,state.player));
    });
    const blur=()=>{this.frame(false);this.stopVoice();this.stopEffects();this.level();};
    const focus=()=>this.level();
    const visibility=()=>{if(document.hidden) blur();else focus();};
    window.addEventListener('blur',blur);
    window.addEventListener('focus',focus);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',()=>{
      stop();window.removeEventListener('blur',blur);window.removeEventListener('focus',focus);this.frame(false);this.stopVoice();this.stopEffects();
      document.removeEventListener('visibilitychange',visibility);
      this.soundscape?.close();
      if(this.context) void this.context.close().catch(()=>{});
    },{once:true});
  }
  knock(pitch:number,echo:boolean,material:'wood'|'rail'|'stone'='wood') {
    const ctx=this.context,bus=this.buses.get('effects');
    if(!ctx||!bus||!this.effectsAudible())return;
    const stone=material==='stone';
    const t=ctx.currentTime,hz=(stone?(echo?349:311):echo?476:material==='rail'?218:296)*(pitch?1.14:1);
    // A short reflection from the shaft, quiet enough to keep the next tap distinct.
    const partials=stone?[[1,.26,.23,0],[2.64,.115,.10,0],[4.23,.085,.07,0],[.5,.12,.36,.053],[1,.05,.31,.097]]:
      [[1,.37,.155,0],[1.67,.15,.085,0],[3.94,.075,.042,0]];
    for(const [ratio,level,life,lag] of partials){
      const start=t+lag;
      const osc=ctx.createOscillator(),env=ctx.createGain();
      osc.frequency.setValueAtTime(hz*ratio*(stone?1.042:1.12),start);
      osc.frequency.exponentialRampToValueAtTime(hz*ratio,start+.015);
      env.gain.setValueAtTime(.001,start);
      env.gain.linearRampToValueAtTime(level,start+.002);
      env.gain.exponentialRampToValueAtTime(.0001,start+life);
      osc.connect(env);env.connect(bus);osc.start(start);osc.stop(start+life+.01);
      osc.onended=()=>{osc.disconnect();env.disconnect();};
    }
  }
  // The metal cup colours the note, the wall returns a much softer copy.
  // Use the effects mixer so mute, focus loss and skipping all stop the horn.
  signal(mark:SoundMark) {
    const ctx=this.context,bus=this.buses.get('effects');
    if(!ctx||!bus||!this.effectsAudible())return;
    const tick=mark.kind==='tick',cover=mark.kind==='haze',low=mark.side==='west';
    const hz=tick?1138:cover?165:low?147:294,span=mark.ms/1000;
    const level=(mark.soft?.26:1)*(cover?.86:1);
    const partials=tick?[[1,.16],[2.61,.072],[4.2,.02]]:
      [[1,.20],[2.004,.115],[2.991,low?.052:.035],[3.975,.026],[6.05,.008]];
    const pan=ctx.createStereoPanner();
    pan.pan.value=tick?0:cover?-.24:low?-.45:.45;
    pan.connect(bus);
    let count=partials.length;
    for(const [ratio,weight]of partials){
      const osc=ctx.createOscillator(),volume=ctx.createGain(),t=ctx.currentTime;
      osc.frequency.setValueAtTime(hz*ratio*(tick?1.08:.95),t);
      osc.frequency.linearRampToValueAtTime(hz*ratio,t+(tick?.005:.064));
      osc.frequency.linearRampToValueAtTime(hz*ratio*(tick?.92:.989),t+span);
      volume.gain.setValueAtTime(0,t);
      volume.gain.linearRampToValueAtTime(weight*level,t+(tick?.003:.052));
      if(!tick)volume.gain.linearRampToValueAtTime(weight*level*.85,t+span*.72);
      volume.gain.exponentialRampToValueAtTime(.0001,t+span);
      osc.connect(volume);volume.connect(pan);
      osc.onended=()=>{
        osc.disconnect();volume.disconnect();this.horns.delete(osc);
        if(!--count)pan.disconnect();
      };
      osc.start(t);osc.stop(t+span+.01);this.horns.add(osc);
    }
  }
  silenceSignal(){
    for(const o of this.horns)o.stop();
    this.horns.clear();
  }
  chime(pitch:number) {
    const ctx=this.context,bus=this.buses.get('effects');
    if(!ctx||!bus||this.settings.muted||document.hidden||!Number.isInteger(pitch)||pitch<0||pitch>4) return;
    const t=ctx.currentTime,f=440*2**((62+[0,2,4,7,9][pitch]-69)/12);
    // A soft hum one octave below the strike, followed by a brief bronze edge.
    for(const [ratio,volume,span] of [[.5,.041,1.68],[1,.154,1.49],[1.003,.036,1.2],[1.497,.064,.94],[2.406,.046,.58],[3.77,.025,.21],[5.16,.012,.066]]) {
      const osc=ctx.createOscillator(),env=ctx.createGain();
      osc.frequency.value=ratio*f;
      env.gain.setValueAtTime(0,t);
      env.gain.linearRampToValueAtTime(volume,t+.006);
      env.gain.exponentialRampToValueAtTime(.0001,t+span);
      osc.connect(env);env.connect(bus);osc.start(t);osc.stop(t+span+.01);
      osc.onended=()=>{osc.disconnect();env.disconnect();};
    }
  }
  private beats=new Set<OscillatorNode>();
  stopBeats(){
    for(const osc of this.beats)osc.stop();
    this.beats.clear();
    if(this.beatMix){this.beatMix=false;this.level();}
  }
  private beatMix=false;
  threeBeats(code:string){
    this.playBeats([code]);
  }
  answerBeats(replies:{left:string|null;right:string|null}){
    this.playBeats([replies.left,replies.right]);
  }
  private playBeats(parts:(string|null)[]){
    this.stopBeats();
    const ctx=this.context,bus=this.buses.get('effects');
    if(!ctx||!bus||!this.effectsAudible()||!parts.some(Boolean))return;
    this.beatMix=true;this.level();
    const start=ctx.currentTime+.025;
    parts.forEach((part,k)=>{
      if(!part)return;
      const pan=ctx.createStereoPanner();
      pan.pan.value=parts.length===1?0:k===0?-.7:.7;
      pan.connect(bus);
      let voices=0;
      [...part].forEach((beat,i)=>{
        const t=start+1.42*k+i*.42,span=beat==='s'?.12:.34,hz=beat==='s'?587.33:392;
        for(const [ratio,level] of [[1,.16],[2,.042],[3.01,.02]]){
          const osc=ctx.createOscillator(),env=ctx.createGain();
          osc.frequency.value=hz*ratio;
          env.gain.setValueAtTime(0,t);
          env.gain.linearRampToValueAtTime(level,t+.009);
          env.gain.exponentialRampToValueAtTime(level*.6,t+span*.7);
          env.gain.exponentialRampToValueAtTime(.0001,t+span);
          osc.connect(env);env.connect(pan);osc.start(t);osc.stop(t+span+.01);
          voices++;
          this.beats.add(osc);
          osc.onended=()=>{
            osc.disconnect();env.disconnect();
            voices--;
            if(voices===0)pan.disconnect();
            if(this.beats.delete(osc)&&!this.beats.size){this.beatMix=false;this.level();}
          };
        }
      });
    });
  }
  note(pitch:number,root=67) {
    const ctx=this.context,bus=this.buses.get('effects');
    if(!ctx||!bus||this.settings.muted||document.hidden) return;
    const osc=ctx.createOscillator(),env=ctx.createGain(),t=ctx.currentTime;
    osc.frequency.value=440*2**((root+[0,2,4,7,9][pitch]-69)/12);
    osc.type='triangle';
    env.gain.setValueAtTime(.001,t);
    env.gain.exponentialRampToValueAtTime(.22,t+.018);
    env.gain.exponentialRampToValueAtTime(.001,t+.46);
    osc.connect(env);env.connect(bus);osc.start(t);osc.stop(t+.48);
    osc.onended=()=>{osc.disconnect();env.disconnect();};
  }
  unlock() {
    if(!globalThis.AudioContext) return;
    try {
      if(!this.context) {
        const ctx=this.context=new AudioContext();
        this.master=ctx.createGain();
        this.master.gain.value=this.settings.muted?0:this.settings.volume/100;
        this.master.connect(ctx.destination);
        for(const group of Object.keys(fullLevels) as SoundGroup[]) {
          const bus=ctx.createGain();
          bus.gain.value=this.settings.groups[group]/100;
          bus.connect(this.master);
          this.buses.set(group,bus);
        }
        for(const asset of soundCatalog) if(asset.preload) void this.decode(asset.id as SampleSound);
        this.soundscape=new OpeningSoundscape(ctx,this.buses.get('ambience')!,this.buses.get('music')!,
          (kind,output)=>this.source(kind,output));
        this.soundscape.selectVillageRecording();
      }
      const audible=()=>this.mixField();
      if(this.context.state!=='running') void this.context.resume().then(audible).catch(()=>{});
      else audible();
    } catch { /* Some browsers have no output device. Gameplay still provides visual feedback. */ }
  }
  set(settings:SoundSettings) {
    this.settings={...settings,volume:percent(settings.volume,55)};
    try {localStorage.setItem(preference,JSON.stringify(this.settings));} catch { /* Keep the in-memory preference. */ }
    this.level();this.mixField();
    if(settings.muted || settings.volume===0 || !settings.groups.voice) this.stopVoice();
    if(settings.muted || !settings.volume || !settings.groups.effects) this.stopEffects();
  }
  setGroup(group:SoundGroup,value:number) {
    this.set({...this.settings,groups:{...this.settings.groups,[group]:percent(value,100)}});
  }
  private level() {
    if(!this.context || !this.master) return;
    const now=this.context.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted || document.hidden || !document.hasFocus()?0:this.settings.volume/100,now,.014);
    for(const [group,bus] of this.buses){
      const duck=this.beatMix&&(group==='music'||group==='ambience');
      bus.gain.setTargetAtTime(this.settings.groups[group]/100*(duck?.38:1),now,duck?.025:.06);
    }
  }
  private source(cue:SyntheticSound, output=this.buses.get('effects')) {
    const ctx=this.context;
    if(!ctx || !output || ctx.state!=='running' || this.settings.muted || !this.settings.volume || document.hidden || !document.hasFocus()) return;
    let buffer=this.buffers.get(cue);
    if(!buffer) {buffer=sampleCue(ctx,cue);this.buffers.set(cue,buffer);}
    const voice=ctx.createBufferSource();voice.buffer=buffer;voice.connect(output);voice.onended=()=>voice.disconnect();
    return voice;
  }
  private decode(cue:SampleSound) {
    const ctx=this.context!;
    let pending=this.sampled.get(cue);
    if(!pending) {
      const asset=samples.get(cue)!;
      const url=sampleUrls['./assets/sfx/'+asset.file];
      pending=url?fetch(url).then(async response=>{
        if(!response.ok) return;
        const bytes=await response.arrayBuffer();
        if(bytes.byteLength!==asset.sizeBytes || await sha256(new Uint8Array(bytes))!==asset.contentHash) return;
        const buffer=await ctx.decodeAudioData(bytes);
        this.decoded.set(cue,buffer);
        return buffer;
      }).catch(()=>undefined):Promise.resolve(undefined);
      this.sampled.set(cue,pending);
    }
    return pending;
  }
  private effectsAudible() {
    return this.context?.state==='running' && !this.settings.muted && this.settings.volume>0 &&
      this.settings.groups.effects>0 && !document.hidden && document.hasFocus();
  }
  private stopEffects() {
    this.stopBeats();
    this.effectEpoch++;
    this.silenceSignal();
    for(const sources of this.activeSamples.values()) for(const source of sources) source.stop();
    this.activeSamples.clear();
    this.stopCombat();
    this.lastSample.clear();
  }
  private stopCombat() {
    for(const source of this.activeCombat) source.stop();
    this.activeCombat.clear();
  }
  private startCue(source:AudioBufferSourceNode|undefined,combat:boolean) {
    if(!source) return;
    if(combat) {
      this.activeCombat.add(source);
      source.addEventListener('ended',()=>this.activeCombat.delete(source),{once:true});
    }
    source.start();
  }
  play(cue:Sound,combat=false) {
    if(!this.effectsAudible()) return;
    if(!samples.has(cue)) {this.startCue(this.source(cue as SyntheticSound),combat);return;}
    const name=cue as SampleSound,ctx=this.context!;
    const {intervalMs}=samples.get(name)!,now=ctx.currentTime,epoch=this.effectEpoch;
    if(now-(this.lastSample.get(name) ?? -Infinity)<intervalMs/1000) return;
    this.lastSample.set(name,now);
    const decoded=this.decode(name);
    if(combat) {
      // Play at settlement, including the first swing while its sample is still loading.
      this.playSample(name,this.decoded.get(name),true);
      return;
    }
    void decoded.then(buffer=>{
      if(this.effectsAudible() && epoch===this.effectEpoch && ctx.currentTime-now<=.24) this.playSample(name,buffer,false);
    });
  }
  private playSample(name:SampleSound,buffer:AudioBuffer|undefined,combat:boolean) {
    if(!buffer) {this.startCue(this.source(sampleFallback[name]),combat);return;}
    const {gain,concurrent}=samples.get(name)!;
    const active=this.activeSamples.get(name) ?? new Set<AudioBufferSourceNode>();
    if(active.size>=concurrent) return;
    const ctx=this.context!,source=ctx.createBufferSource(),level=ctx.createGain();
    source.buffer=buffer;level.gain.value=gain;source.connect(level);level.connect(this.buses.get('effects')!);
    active.add(source);this.activeSamples.set(name,active);
    source.onended=()=>{active.delete(source);source.disconnect();level.disconnect();};
    this.startCue(source,combat);
  }
  get voiceEnabled() {
    return !this.settings.muted && this.settings.volume>0 && this.settings.groups.voice>0;
  }
  get speaking() { return !!this.voiceDone; }
  speak(voice:Recording,done:(failed:boolean)=>void) {
    this.stopVoice();
    const ctx=this.context,master=this.buses.get('voice');
    if(!ctx || !master || !this.voiceEnabled) {done(true);return;}
    const request=this.voiceRequest;
    this.voiceDone=done;
    let pending=this.voiceBuffers.get(voice);
    if(!pending) {
      pending=fetch(speech[voice].url)
        .then(response=>response.ok?response.arrayBuffer():undefined)
        .then(bytes=>bytes && ctx.decodeAudioData(bytes))
        .catch(()=>undefined);
      this.voiceBuffers.set(voice,pending);
    }
    void pending.then(buffer=>{
      if(!buffer && this.voiceBuffers.get(voice)===pending)this.voiceBuffers.delete(voice);
      if(request!==this.voiceRequest)return;
      if(!buffer || ctx.state!=='running' || document.hidden || !document.hasFocus()) {
        this.stopVoice(!buffer);return;
      }
      const source=ctx.createBufferSource(),level=ctx.createGain();
      source.buffer=buffer;level.gain.value=.85;source.connect(level);level.connect(master);
      source.onended=()=>{
        source.disconnect();level.disconnect();
        if(this.activeVoice===source) {
          this.activeVoice=undefined;
          this.stopVoice();
        }
      };
      source.start();
      this.activeVoice=source;
    }).catch(()=>{if(request===this.voiceRequest)this.stopVoice(true);});
  }
  stopVoice(failed=false) {
    this.voiceRequest++;
    this.activeVoice?.stop();
    this.activeVoice=undefined;
    const done=this.voiceDone;this.voiceDone=undefined;
    done?.(failed);
  }
  frame(playing:boolean,mode:ListeningMode=playing?'field':'away',delta=0) {
    if(playing&&this.atPerformance&&!document.hidden&&document.hasFocus())this.stageElapsed+=Math.max(0,Math.min(delta,150));
    const next=document.hidden || !document.hasFocus()?'away':mode;
    if(next===this.listening) return;
    this.listening=next;
    if(!playing) this.stopCombat();
    this.mixField();
  }
  get customVillage(){return this.soundscape?.customVillage;}
  albumTime(theme:AlbumTrack) {
    if(theme!==this.musicBox)return;
    if(theme!=='reel')return this.soundscape?.playhead(theme);
    const band=this.marketBand;
    if(band)return band.source.context.currentTime-band.start;
  }
  listenAgain(theme?:AlbumTrack|'quiet') {
    if(this.musicBox===theme)return;
    this.musicBox=theme;
    this.mixField();
  }
  private mixField() {
    const enabled=this.context?.state==='running' && !this.settings.muted && this.settings.volume>0 &&
      !document.hidden && document.hasFocus();
    const music=enabled && this.settings.groups.music>0;
    const box=this.listening==='conversation' && this.musicBox;
    const performance=music && (box?box==='reel':
      this.atPerformance && (this.listening==='field' || this.listening==='conversation'));
    const here=box?{...this.location,theme:box==='quiet'||box==='reel'?undefined:box,musicLevel:.9,
      beds:box==='lights'?{water:.58,wind:.1,hearth:0,banner:0}:box==='hearth'?{water:0,wind:.035,hearth:.53,banner:0}:this.location.beds}:this.location;
    this.soundscape?.update(here,this.listening,enabled && this.settings.groups.ambience>0,
      music,performance);
    this.playMarketMusic(performance);
  }
  private playMarketMusic(audible:boolean) {
    const ctx=this.context,bus=this.buses.get('music');
    if(!audible || !ctx || !bus) {
      if(this.marketBand) {
        const {source,start}=this.marketBand;
        this.bandPosition=Math.max(0,source.context.currentTime-start)%source.buffer!.duration;
        source.stop();
      }
      this.marketBand=undefined;
      return;
    }
    const level=this.listening==='conversation' ? conversationGain : 1;
    if(this.marketBand) {
      if(this.marketBand.level!==level) {
        this.marketBand.gain.gain.setTargetAtTime(level,ctx.currentTime,.18);
        this.marketBand.level=level;
      }
      return;
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=this.bandBuffer ??= marketReel(ctx);
    source.loop=true;
    gain.gain.value=level;
    source.connect(gain);gain.connect(bus);
    source.onended=()=>{source.disconnect();gain.disconnect();};
    const start=ctx.currentTime-this.bandPosition;
    source.start(0,this.bandPosition);
    this.marketBand={source,gain,level,start};
  }
}
