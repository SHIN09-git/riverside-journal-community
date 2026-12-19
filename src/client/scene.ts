import {fieldDevice} from './field-art';
import {signalEdge} from './signal-art';
import {signals} from '../world/signal';
import {FieldActivity} from './field-activity';
import {paperPicture} from './ui-ink';
import {choosePace,combatInterval,currentPace,retimeEnemy} from './combat-pace';
import {CombatEffects} from './combat-effects';
import {combatFooting} from './combat-warning';
import {combatBeatId,wardenSecondPhase,white,type CombatPresentationEvent} from '../contracts/whitebriar';
import Phaser from 'phaser';
import { blocks,dirs,distance, geometry, HEIGHT, inReach, same, TILE, WIDTH } from '../../content/seed/regions';
import type { Direction, Exit, Place, Point, Region } from '../../content/seed/regions';
import { textureKey } from '../contracts/content';
import { face, WorldStore, type World } from '../world/store';
import {activeEncounter,closestFoe,dangerTiles,encounterHealth,encounterVulnerable,localEncounters,observeAnimal,range} from '../world/encounters';
import {deriveQuestMarkers, describeGoal, goals, type NextActionView, type QuestMarker} from '../world/goals';
import {connectionLock, type MapMarker} from '../world/navigation';
import {followBorder,oldRoad,type RoadLeg} from '../world/familiar-road';
import { creatureArt, placeArt } from './characters';
import {personSkin} from '../../content/seed/people';
import { riverArt } from './river-art';
import { propArt } from './scenery';
import { terrainArt } from './terrain-art';
import { Pixels, random } from './pixels';
import {clueFor,tradeFronts} from '../contracts/landscape';
import {tradeFacade,tender} from './trade-art';
import {cloisterWall,sunDoor,bellRack} from './hill-art';
import {pipeValve,planter} from './nursery-art';
import {firstLight,onRidge} from './cloud-ridge';
import {clearExit} from './exit-clearance';
import {flowerBed} from './nursery-art';
import {TradeWinds} from './trade-winds';
import {clueArt} from './clue-art';
import {dressedResident,localPortrait,localStyle,type LocalStyle} from './locals-art';
import {wildArt,wildShape} from './bestiary-art';
import {vale} from '../contracts/moon-vale';
import {findSpot} from '../world/moon-vale';
import {lamb,valeProp,shrine,tent} from './vale-art';
import type {Encounter} from '../contracts/encounter';
import {sconces,wallFire} from './pass-art';
import {nightGate,battlement} from './fort-art';
import {driftingColor,leafTint,seasonHere,snowCap} from './seasons';
import {settingFor,gradeProp,eveningMeadow} from './landscape-art';
import {localTrade,playhouse} from '../contracts/venue';
import {reefProp} from './reef-art';
import {grandstand} from './rink-art';
import {TidePlayers,sealShow,touchedClue} from './tide-players';
import {displayedClue,bareHooks} from '../world/displayed-clue';
import {openWater,sailMast} from './theatre-art';
import {travelStamps} from '../world/travel-pins';
import {pennant} from './hearth-art';
import {oasisProp,restingCamel,sandTile} from './oasis-art';
import {projectSky,starFrame} from './star-art';
import {activeSky,skyCollection} from '../world/stargazing';
import {beltLight} from './river-light-art';
import type {Light} from '../contracts/landscape';
import {canalBoat,festoon,millSeat,riverLight,traderStall,votiveSeats,wheel} from './landmarks';
import {mineProp,mossGate,pines} from './border-art';
import {brassBell,chick,paintRiver,skiff} from './bridge-art';
import {caches} from '../contracts/bridge-run';
import {breadPlacement,canDiscussBread,canPullWardenBell,villageClear,wardenEngaged,wardenOpenForCounter,whiteBattle} from '../world/whitebriar';
import {breadAtInn,breadDisplay,gateArt, guardian, isWhiteMap, isWhitePerson, loadedBreadCrate, packDonkey, whitePlace, whiteScenery, whiteTerrain} from './white-art';
import {packSaddleLoads} from '../world/pack-saddle';
import {fieldTargets,nearbyTargets,type FieldTarget} from './targets';
import {shoal} from '../world/waterside';
import {siteInteraction} from '../world/episodes';
import {passGateTile,passLedges,villageYard} from '../../content/seed/white-maps';
import {peopleSheetUrl, propsSheetUrl, villageFrame, villagePerson, villagePlace, villageProp, villageSheetUrl, type VillagePerson, type VillageSprite} from './village-sprites';
import {legacyVillageGround, legacyVillageGroundKey, villageGround} from './village-ground';
import {sharedKey} from './presentation';
import { cutaway, inkCanvas, isHeath } from './world-ink';
import {blocksTraveller,lowStand,travellerRim} from './actor-visibility';
import { NativeWeather } from './weather';
import {landscapeEdge,margin} from './world-edge';
import {shoreProp,shoreSign} from './shore-props';
import {trialArt} from './trial-art';
import {walkingShop,watchBench} from './clockwork-art';
import {trailGuest,trailGuestArt,trailRoute,type GuestKind} from './trail-guest';
import {fieldFrames,workedTool} from './field-keepsakes';
import {beaconState,chimes,clockShop,fieldTrial,marineTrial,type TrialKind} from '../contracts/field-trial';
import {episodeState} from '../contracts/episode';
import {fixtureFrame,fixtureSheet} from '../contracts/site-fixtures';
import {characterBundle, LEGACY_PRESENTATION, propImageIds, type CharacterBundle, type CharacterExpression} from '../contracts/assets';
import {
  adventureAssets, adventureChest, adventureCreature, adventureGather, adventureGatherable, adventurePerson, adventurePlayer, adventurePortrait, adventureProp, adventureSoldier,
  adventureVariants, adventureYard, cut, passCliffs, usesAdventure
} from './adventure-art';

type WalkDestination = Pick<MapMarker,'x'|'y'|'kind'|'w'|'h'>;
type MapWalk = {
  kind:'map';
  to:WalkDestination;
  regionId:string;
  targetId?:string;
  goalId?:string;
  initialAction?:NextActionView;
  route?:RoadLeg[];
};
type Target = { kind: 'place'; place: Place } | { kind: 'enemy' | 'drop'; id:string } | { kind: 'tile' } | {kind:'shoal'} | {kind:'star';index:number} | MapWalk;
type BufferedInput = {region:string;expiresAt:number} & (
  {kind:'step';direction:Direction} | {kind:'attack';at:Point;targetId:string}
);
type FeaturedActor = {
  place:Place; skin:Exclude<VillagePerson,'hero'>; body:Phaser.GameObjects.Image;
  sheet:string; bundle:CharacterBundle; gestureAt?:number; dress?:LocalStyle;
};
const stepInterval=126;
const attackInterval=340;
const inputWindow=100;
const questEdgePreference='riverside.quest-edge-hint';
const questMarkDepth=2000;
function storedQuestEdgePreference() {
  try {return localStorage.getItem(questEdgePreference)!=='off';}
  catch {return true;}
}
function markerTargetId(mark:QuestMarker) {
  const prefix='map-person:';
  return mark.targetId ?? (mark.marker.action?.startsWith(prefix) ? mark.marker.action.slice(prefix.length) : undefined);
}
function placeQuestText(label:HTMLElement,x:number,y:number,text:string) {
  if(label.textContent!==text) label.textContent=text;
  const tileX=String(x/TILE),tileY=String(y/TILE);
  if(label.style.getPropertyValue('--object-x')!==tileX) label.style.setProperty('--object-x',tileX);
  if(label.style.getPropertyValue('--object-y')!==tileY) label.style.setProperty('--object-y',tileY);
}
export type SceneUI = {
  paused: () => boolean;
  fieldTone: (pitch: number, root: number) => void;
  played: (delta: number, playing: boolean) => void;
  interact: (o: Place) => void;
  observeWater: () => void;
  touchStar: (index:number) => void;
  toast: (text: string) => void;
  failed:()=>void;
  entered: () => void;
};
export const tileX = (x: number) => (x + 0.5) * TILE;
export const feet = (y: number) => (y + 0.5) * TILE + 8;

export class WorldScene extends Phaser.Scene {
  private field?: FieldActivity;
  private shown?: Region;
  private opaqueGround=false;
  private floor!:Phaser.GameObjects.Image;
  private framed=false;
  private homeLight?:Light;
  private daylight?:Light;
  private ridge=false;
  private hungNight?:number;
  private hero!: Phaser.GameObjects.Image;
  private passing?:{id:string; offset:number};
  private rim?:Phaser.GameObjects.Image;
  private lowStands=new WeakSet<Phaser.GameObjects.Image>();
  private packLight?:Phaser.GameObjects.Image;
  private foes=new Map<string,{body:Phaser.GameObjects.Image;drop:Phaser.GameObjects.Image}>();
  private whiteFoes=new Map<string,Phaser.GameObjects.Image>();
  private watchFires:Phaser.GameObjects.Image[]=[];
  private whiteFlags: Phaser.GameObjects.Image[] = [];
  private chickens: Phaser.GameObjects.Image[] = [];
  private chicks: Phaser.GameObjects.Image[] = [];
  private captain?:Phaser.GameObjects.Image;
  private lamb?:Phaser.GameObjects.Image;
  private lambTrack?:Point;
  private lambFoot?:Point;
  private affection?:{id:string;until:number};
  private innBell?:Phaser.GameObjects.Image;
  private breadBasket?: Phaser.GameObjects.Image;
  private breadCrate?: Phaser.GameObjects.Image;
  private whiteGate?: Phaser.GameObjects.Image;
  private readonly combatEffects = new CombatEffects(this);
  private combatRevision=0;
  private consumedCombat=new Set<string>();
  private combatTime=0;
  private combatMarks:{object:Phaser.GameObjects.Graphics;until:number}[]=[];
  private hurtUntil=0;
  private wardenHurtUntil=0;
  private combatPaused=false;
  private danger!:Phaser.GameObjects.Graphics;
  private signals!:Phaser.GameObjects.Graphics;
  private focusMark!:Phaser.GameObjects.Graphics;
  private selected?:string;
  private selectionOrigin='';
  private hover?:FieldTarget;
  private constellation?:Phaser.GameObjects.Image;
  private nightShade?:Phaser.GameObjects.Rectangle;
  private skyKey='';
  private projectedStars?:{x:number;y:number}[];
  private sparkle=0;
  private foreground:Phaser.GameObjects.Image[]=[];
  private windows=new Map<Phaser.GameObjects.Image,{source:string;key:string;stamp:string;canvas:HTMLCanvasElement}>();
  private weather=new NativeWeather();
  private questMarks!:Phaser.GameObjects.Graphics;
  private questLayer!:HTMLDivElement;
  private questLabels=new Map<string,HTMLSpanElement>();
  private trackedTop?:Point;
  private signExclusions={left:0,right:0,leftY:0,rightY:0};
  private signPose='';
  private feedbackBox={width:0,height:0};
  private edgeMark!:Phaser.GameObjects.Graphics;
  private edgeLabel!:HTMLSpanElement;
  private edgeHint=storedQuestEdgePreference();
  private questMarkers:QuestMarker[]=[];
  private edgeRoute?:{marker:MapMarker;steps:Point[]};
  private introducedMarkers=new Set<QuestMarker['kind']>();
  private destination!: Phaser.GameObjects.Graphics;
  private nature!: Phaser.GameObjects.Graphics;
  private surroundings!:Phaser.GameObjects.TileSprite;
  private plants = new Map<string, Phaser.GameObjects.Image>();
  private featured = new Map<string, FeaturedActor>();
  private water: Point[] = [];
  private waterwheel?:Phaser.GameObjects.Image;
  private wheelTurning=true;
  private worked=new Map<Phaser.GameObjects.Image,TrialKind>();
  private lampBoard?:{sprite:Phaser.GameObjects.Image;node:string;state:number};
  private trailStep=-1;
  private guest?:{kind:GuestKind;target:string;sprite:Phaser.GameObjects.Image;route:Point[];elapsed:number};
  private lamplight:Point[]=[];
  private skiffs:{sprite:Phaser.GameObjects.Image;berth:number}[]=[];
  private tradeWinds=new TradeWinds();
  private tidePlayers=new TidePlayers();
  private readonly keys = new Map<string,Direction>();
  private buffered?: BufferedInput;
  private inputEpoch=0;
  private path: Point[] = [];
  private target?: Target;
  private transit?:RoadLeg;
  private walkingUntil = 0;
  private stepping = false;
  private swingAt = -1000;
  private attackPending=false;
  private enemyAt = 0;
  private enteringBattle = true;
  setCombatPace(value:string){
    const before=currentPace(), after=choosePace(value);
    this.enemyAt=retimeEnemy(this.combatTime,this.enemyAt,before,after,this.enteringBattle);
  }
  private enemyPending=false;
  private stride = 0;
  private gatherPose?: number;
  private attackPose?: { direction: Direction; hitAt?: number };
  private soldierMotion = new Map<string, {x: number; y: number; left: boolean; mode: 'walk' | 'attack' | 'hurt'; start: number}>();
  private readonly adventureImage = (id: string) => this.sheet(sharedKey(id, this.shown));
  private readonly portraitCache = new Map<string, string>();
  private residentBundle(skin: VillagePerson, place?: Place) {
    if((place?.presentationProfile ?? this.shown?.presentationProfile)!==LEGACY_PRESENTATION)
      return characterBundle(skin,place?.persona?.bundleId,place?.id);
  }
  private residentSheet(bundle:CharacterBundle, place?: Place, portrait=false) {
    return portrait
      ? place?.portraitTexture ?? sharedKey(bundle.portraitSetId,this.shown)
      : place?.presentationTexture ?? sharedKey(bundle.worldSpriteId,this.shown);
  }
  private expression(id:string):CharacterExpression {
    const state=this.world.state, w=state.whitebriar;
    if(!w) return 'neutral';
    if(id===white.ivy) return w.destination?'resolve':w.interview?.draft?'intent':'neutral';
    if(id===white.rowan) return state.abilities?.learned || w.medicine==='given' || w.victory?'resolve':w.alarm?'intent':'neutral';
    if(id===white.mara) return w.victory?'resolve':canDiscussBread(w)?'neutral':'intent';
    return 'neutral';
  }
  portrait(skin: VillagePerson, place?: Place) {
    if (!this.shown) return;
    const bundle=this.residentBundle(skin,place);
    const source=skin==='hero' ? (this.modernArt ? sharedKey('player',this.shown) : undefined)
      : bundle && this.residentSheet(bundle,place,true);
    if (!source) return;
    const expression=bundle?.version===2 && place?this.expression(place.id):'neutral';
    const dress=place && bundle?.worldSpriteId==='npcs'?localStyle(place,skin):undefined;
    const key=source+'/'+skin+'/'+expression+(dress?'/'+dress.key:'');
    let url=this.portraitCache.get(key);
    if (!url) {
      const image=this.sheet(source);
      url=paperPicture(skin==='hero' ? cut(image,[8,5,16,16]) : dress?localPortrait(dress):adventurePortrait(image,skin,bundle,expression));
      this.portraitCache.set(key,url);
    }
    return url;
  }
  showNpcGesture(id:string) {
    const actor=this.featured.get(id), w=this.world.state.whitebriar;
    if(!actor) return;
    if(id===white.mara && w && !w.victory && !canDiscussBread(w)) return;
    if(id===white.rowan && w?.alarm && !villageClear(w)) return;
    actor.gestureAt=this.time.now;
  }
  private updateResidents(now:number, still:boolean) {
    if(!this.featured.size) return;
    const player=this.world.state.player;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    for(const actor of this.featured.values()) {
      const elapsed=actor.gestureAt===undefined?Infinity:now-actor.gestureAt;
      if(actor.bundle.version===1) {
        const near=distance(player,actor.place)<=3;
        if(!still && near && player.x!==actor.place.x) actor.body.setFlipX(player.x<actor.place.x);
        if(actor.dress) {
          const blink=!still && (Math.floor(now/170)+actor.place.x+actor.place.y*2)%24===0;
          const gesture=reduced?0:elapsed<940?2:blink?1:0;
          const key=actor.sheet+'/local/'+actor.dress.key+'/'+gesture;
          if(actor.body.texture.key!==key) actor.body.setTexture(this.texture(key,()=>dressedResident(
            adventurePerson(this.sheet(actor.sheet),actor.skin,actor.bundle),actor.dress!,gesture)));
        }
        const nod=!reduced && elapsed<520 && elapsed>150;
        const breath=!reduced && !still && (Math.floor(now/300)+actor.place.x)%9===0;
        actor.body.y=feet(actor.place.y)+(nod?1:breath?-1:0);
        continue;
      }
      let frame=0;
      if(elapsed<960) frame=reduced?4:elapsed<230?2:elapsed<470?3:4;
      else if(!still && distance(player,actor.place)<=3 && player.x!==actor.place.x)
        frame=player.x<actor.place.x?5:6;
      else if(!still && !reduced && (Math.floor(now/180)+actor.place.x)%17===0) frame=1;
      const key=actor.sheet+'/person-'+actor.skin+(frame?'-'+frame:'');
      if(actor.body.texture.key!==key)
        actor.body.setTexture(this.texture(key,()=>adventurePerson(this.sheet(actor.sheet),actor.skin,actor.bundle,frame)));
    }
  }
  private get modernArt() { return !this.shown || usesAdventure(this.shown); }
  private lastAmbient = -1;
  private viewLeft = NaN;
  private viewTop = NaN;
  private tileSize = 0;
  private changedSurface?: string;
  constructor(
    private world: WorldStore,
    private ui: SceneUI
  ) {
    super('world');
  }
  private texture(key: string, draw: () => HTMLCanvasElement) {
    if (!this.textures.exists(key)) {
      const canvas=draw();
      this.textures.addCanvas(key, this.modernArt?inkCanvas(canvas):canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    return key;
  }
  private person(direction: Direction, frame: number, action: 'idle' | 'walk' | 'attack' = frame ? 'walk' : 'idle') {
    if (this.modernArt) return this.texture(sharedKey('player',this.shown) + '/hero-' + action + direction + frame, () =>
      adventurePlayer(this.adventureImage('player'), direction, action, frame));
    return this.texture('hero-' + direction + frame, () => villagePerson(this.sheet('village-people'), 'hero', direction, frame));
  }
  preload() {
    this.weather.load(this);
    this.load.image('village-sheet', villageSheetUrl);
    this.load.image('village-people', peopleSheetUrl);
    this.load.image('village-props', propsSheetUrl);

  }
  private sheet(key: string): CanvasImageSource {
    return this.textures.get(key).getSourceImage() as HTMLImageElement;
  }
  private villageSprite(kind: VillageSprite, frame = 0) {
    return this.texture('village-' + kind + '-' + frame, () =>
      adventureYard(this.adventureImage, kind, frame) ?? villageFrame(this.sheet('village-sheet'), kind, frame));
  }
  paintRiver(root:HTMLElement) {
    const skin='red-satchel',bundle=this.residentBundle(skin);
    const toby=bundle?adventurePerson(this.sheet(this.residentSheet(bundle)),skin,bundle):
      villagePerson(this.sheet('village-people'),skin);
    paintRiver(root,this.world.state.whitebriar?.bridgeRun,this.sheet(this.villageSprite('chicken')),toby,
      this.sheet(this.person('down',0)));
  }
  private objectTexture(view:NonNullable<Place['propView']>) {
    if(view==='bench') return this.texture(sharedKey('opening-props',this.shown)+'/seat',
      ()=>adventureProp(this.adventureImage,'bench',0));
    return this.texture('station-object-'+view,()=>whitePlace(view,false,false));
  }
  private placeSprite(kind: Place['kind'], spent = false) {
    const material=kind==='chest'?'chest':kind==='grain' || kind==='herb'?'decor':undefined;
    const scope=this.modernArt && material ? sharedKey(material,this.shown)+'/' : '';
    return this.texture(scope + 'place-' + kind + (spent ? '-spent' : ''), () => {
      if(this.modernArt && kind==='chest') return adventureChest(this.adventureImage, spent);
      if(this.modernArt && (kind==='grain' || kind==='herb')) return adventureGatherable(this.adventureImage, kind, spent);
      return villagePlace(this.sheet('village-props'), kind, spent) ?? placeArt(kind, spent);
    });
  }
  create() {
    // Phaser's Canvas renderer adds half a source pixel to every blit when roundPixels
    // is enabled. frameMap already rounds the camera, so keep the exact sprite extents.
    this.cameras.main.roundPixels=false;
    this.questLayer=document.createElement('div');
    this.questLayer.id='quest-labels';
    this.game.canvas.parentElement!.append(this.questLayer);
    this.edgeLabel=document.createElement('span');
    this.edgeLabel.className='quest-edge-label';
    this.edgeLabel.hidden=true;
    this.questLayer.append(this.edgeLabel);
    const shields=['.hud-left','.hud-right'].map(q=>document.querySelector<HTMLElement>(q));
    const feedback=document.getElementById('field-feedback');
    const hudObserver=new ResizeObserver(()=>{
      this.signPose='';
      if(feedback) this.feedbackBox={width:Math.max(...Array.from(feedback.children,el=>el.clientWidth)),height:feedback.clientHeight};
      const [a,b]=shields.map(h=>h?.getBoundingClientRect());
      const map=this.questLayer.getBoundingClientRect();
      this.signExclusions={left:a?Math.ceil(a.right-map.left)+5:0,right:b?Math.ceil(map.right-b.left)+5:0,
        leftY:a?Math.ceil(a.bottom-map.top)+8:0,rightY:b?Math.ceil(b.bottom-map.top)+8:0};
      const exits=document.getElementById('exits');
      if(exits) {
        exits.style.setProperty('--under-journal',this.signExclusions.rightY+'px');
        exits.style.setProperty('--under-quest',this.signExclusions.leftY+'px');
      }
    });
    for(const el of [...shields,this.questLayer,feedback,...(feedback?.children ?? [])]) if(el) hudObserver.observe(el);
    this.showRegion();
    // The combat HUD can resize the field without a browser window resize.
    const resize=this.scale.scaleMode===Phaser.Scale.RESIZE?new ResizeObserver(()=>{
      if(this.scale.getParentBounds()) this.scale.refresh();
    }):undefined;
    resize?.observe(this.game.canvas.parentElement!);
    const stop=this.world.subscribe((_world, change, _events, cues) => this.sync(change === 'move',cues));
    const {SHUTDOWN,DESTROY}=Phaser.Scenes.Events;
    const cleanup=()=>{
      resize?.disconnect();
      hudObserver.disconnect();
      stop();
      this.questLayer.remove();
      this.questLabels.clear();
      this.events.off(SHUTDOWN,cleanup);
      this.events.off(DESTROY,cleanup);
    };
    this.events.once(SHUTDOWN,cleanup);
    this.events.once(DESTROY,cleanup);
    this.input.on('pointermove',(pointer:Phaser.Input.Pointer,objects:Phaser.GameObjects.GameObject[])=>{
      if(this.ui.paused()) return;
      const next=this.hit(pointer,objects);
      if(next?.id===this.hover?.id) return;
      this.hover=next;this.drawFocus();
    });
    this.input.on('gameout',()=>{this.hover=undefined;this.drawFocus();});
    this.input.on(
      'pointerdown',
      (pointer: Phaser.Input.Pointer, objects: Phaser.GameObjects.GameObject[]) => {
        if (this.inputBlocked() || pointer.rightButtonDown()) return;
        const hit=this.hit(pointer,objects);
        if(!hit) this.navigate(this.pointerTile(pointer),{kind:'tile'});
        else if(hit.kind==='enemy' && distance(this.world.state.player,hit.at)===1) {
          this.clearInput();
          void this.attack(hit.enemyId,true);
        }
        else if(hit.kind==='star')this.walkToStar(hit.index);
        else if(hit.kind==='shoal')this.navigate(hit.at,{kind:'shoal'});
        else this.navigate(hit.at,hit.kind==='place'?{kind:'place',place:hit.place}:{kind:hit.kind,id:hit.enemyId});
      }
    );
    this.ui.entered();
  }
  private pointerTile(pointer:Phaser.Input.Pointer) {
    return {x:Math.floor(this.viewLeft/TILE+pointer.x/this.tileSize),y:Math.floor(this.viewTop/TILE+pointer.y/this.tileSize)};
  }
  private hit(pointer:Phaser.Input.Pointer,objects:Phaser.GameObjects.GameObject[]) {
    const p=this.pointerTile(pointer),targets=fieldTargets(this.world),exact=targets.find(t=>same(t.at,p));
    const state=this.world.state;
    // The crank, stamp bell and spent screen are walkable. A retreat click on them must
    // reach that tile instead of stopping one step short and opening a conversation.
    if(wardenEngaged(state) && this.world.catalog.walkable(state.player.region,p)) {
      if(exact?.kind==='place' && exact.place.walkThrough && exact.id!==white.bellRope) return;
      return exact;
    }
    // A passing visitor can lean into the neighbouring tile. Their actual
    // silhouette wins a click there, not the transparent sprite padding.
    if(this.passing){
      const body=this.plants.get(this.passing.id);
      const x=this.viewLeft+pointer.x*TILE/this.tileSize;
      const y=this.viewTop+pointer.y*TILE/this.tileSize;
      if(body?.visible && Math.abs(x-body.x)<=6 && y<body.y && y>=body.y-15)
        return targets.find(t=>t.id===this.passing!.id) ?? exact;
    }
    if(exact) return exact;
    const id=objects.find(o=>o.getData('target'))?.getData('target');
    return targets.find(t=>t.id===id);
  }
  focus() {
    const p=this.world.state.player,origin=[p.region,p.x,p.y,p.facing].join('|');
    if(this.selectionOrigin!==origin) {this.selected=undefined;this.selectionOrigin=origin;}
    const available=nearbyTargets(this.world);
    return {available,target:available.find(t=>t.id===this.selected) ?? available[0]};
  }
  cycleFocus() {
    const {available,target}=this.focus();
    if(available.length<2) return;
    this.selected=available[(available.indexOf(target)+1)%available.length].id;
    this.hover=undefined;this.drawFocus();
  }
  private drawFocus() {
    if(!this.focusMark) return;
    const label=document.getElementById('field-label')!,focus=this.focus().target;
    const target=this.ui.paused()?undefined:this.hover ?? focus;
    this.focusMark.clear();label.hidden=wardenEngaged(this.world.state) || !target || !this.hover && !this.selected ||
      !(this.hover?.kind==='place' && this.hover.place.fixture) &&
      this.questMarkers.some(mark=>mark.kind==='tracked' && markerTargetId(mark)===target?.id);
    if(!target) return;
    if(!label.hidden) {
      const state=this.world.state;
      const threatened=(p:Point)=>Math.abs(p.x-target.at.x)<=2 && p.y>=target.at.y-2 && p.y<=target.at.y;
      if(whiteBattle(state)?.danger.some(threatened) || localEncounters(state).some(e=>e.aim && dangerTiles(e).some(threatened))) label.hidden=true;
    }
    const shift=this.passing?.id===target.id?this.passing.offset:0;
    const x=target.at.x*TILE+1+shift,y=target.at.y*TILE+2;
    this.focusMark.lineStyle(1,0xffdd88,.95);
    for(const dx of [0,1]) for(const dy of [0,1]) {
      const cx=x+dx*13,cy=y+dy*12;
      this.focusMark.lineBetween(cx,cy,cx+(dx?-4:4),cy).lineBetween(cx,cy,cx,cy+(dy?-3:3));
    }
    if(!label.hidden) {
      const action=target.kind==='place' && siteInteraction(this.world.state,this.world.catalog,target.place);
      const name=target.kind==='place'?displayedClue(this.shown,target.place,this.world.state.decisions).name:target.name;
      label.textContent=action ? action.verb+' · '+name : name;
      label.style.setProperty('--object-x',String(target.at.x+.5+shift/TILE));label.style.setProperty('--object-y',String(target.at.y-.65));
    }
  }
  private showRegion() {
    try {
      this.paintRegion();
    } catch (error) {
      if (!this.world.state.activePackages.some(p => p.regionId === this.world.state.player.region)) throw error;
      void this.world.perform(draft => draft.returnFromBrokenRegion()).then(moved => {
        if (moved) this.ui.toast('地图显示遇到问题，已返回' + this.world.catalog.get(this.world.state.player.region).name + '。');
      }).catch(this.writeError);
    }
  }
  private paintRegion() {
    const s = this.world.state,
      r = this.world.catalog.get(s.player.region);
    // Opening a gate extends the current map. Its walkable tiles and the player's destination still exist.
    const crossing=this.shown?.id!==r.id;
    if (crossing) {
      const transfer=this.transit;
      this.clearInput();
      if(transfer?.to===r.id)this.transit=transfer;
    }
    this.tweens.killAll();
    this.combatEffects.clear();
    this.combatMarks=[];
    this.hurtUntil=0;
    this.wardenHurtUntil=0;
    this.field?.reset();
    this.children.removeAll(true);
    this.rim=undefined;
    this.constellation=undefined;this.nightShade=undefined;
    this.skyKey='';
    if(this.textures.exists('field-sky'))this.textures.remove('field-sky');
    if(this.framed){this.textures.remove('scene-margin');this.framed=false;}
    for(const window of this.windows.values()) this.textures.remove(window.key);
    this.windows.clear();
    if(this.shown?.contentHash && this.shown.contentHash!==r.contentHash) {
      const prior=textureKey(this.shown.contentHash,'terrain');
      if(this.textures.exists(prior)) this.textures.remove(prior);
    }
    if (this.changedSurface) {
      this.textures.remove(this.changedSurface);
      this.changedSurface = undefined;
    }
    this.plants.clear();
    this.passing=undefined;
    this.featured.clear();
    this.foes.clear();
    this.whiteFoes.clear();
    this.soldierMotion.clear();
    this.attackPose=undefined;
    this.gatherPose=undefined;
    this.watchFires=[];
    this.whiteFlags=[];
    this.chickens=[];
    this.chicks=[];
    this.captain=undefined;
    this.lamb=undefined;this.lambTrack=undefined;this.lambFoot=undefined;
    this.innBell=undefined;
    this.breadBasket=undefined;
    this.breadCrate=undefined;
    this.whiteGate=undefined;
    this.foreground=[];
    this.waterwheel=undefined;
    this.wheelTurning=true;
    this.worked.clear();
    this.lampBoard=undefined;
    this.trailStep=-1;
    this.guest=undefined;
    this.lamplight=[];
    this.skiffs=[];
    this.shown = r;
    this.signPose='';
    const width = r.grid?.width ?? WIDTH,
      height = r.grid?.height ?? HEIGHT;
    this.cameras.main.setOrigin(0, 0);
    const pass=isHeath(r);
    const stamps=this.modernArt && r.id===white.village && s.whitebriar?.victory?travelStamps(s):0;
    const stay=r.id===white.village?s.whitebriar?.hearth:undefined;
    this.packLight=undefined;
    this.hungNight=stay?.night;
    this.homeLight=stay?.stamps===stamps?'sun':stamps?(['sun','moon','amber'] as const)[stamps%3]:undefined;
    const setting=this.modernArt?settingFor(r):{light:'sun' as const,kind:'road' as const};
    this.daylight=this.modernArt?firstLight(r,s):undefined;
    this.ridge=this.modernArt && onRidge(r) && setting.kind!=='oasis' && setting.kind!=='quarry' && !playhouse(r)?.quay;
    const light=this.homeLight??this.daylight??setting.light,landscapeKind=setting.kind;
    const season=this.modernArt?seasonHere(r):undefined;
    const stage=this.modernArt?playhouse(r):undefined;
    const shop=this.modernArt && clockShop(r.name,r.episode);
    const trade=this.modernArt?localTrade(r):undefined;
    const workshops=tradeFronts(trade,r.props,landscapeKind==='quay');
    const marine=stage?.quay || trade==='reef' || trade==='bakery' && landscapeKind==='quay';
    const channel=r.episode?.field&&signals(r.episode.field)?.stage;
    this.surroundings=this.add.tileSprite(0,0,1,1,this.texture(channel?'signal-edge/'+channel:light+(marine?'ocean-edge':pass?'banner-stone-edge':season==='snow'?'snow-edge':landscapeKind==='oasis'?'desert-edge':'woodland-edge'),()=>{
      if(channel)return signalEdge(channel);
      if(marine)return gradeProp(openWater(),light);
      if(landscapeKind==='oasis')return gradeProp(sandTile(),light);
      const pixels=new Pixels(96,80),rng=random(119);
      pixels.rect(0,0,96,80,pass?'#42545b':season==='snow'?'#536172':'#405e50');
      for(let i=0;i<115;i++) {
        const x=Math.floor(rng()*96),y=Math.floor(rng()*80);
        pixels.oval(x,y,4,2,pass?'#4b5e62':season==='snow'?'#365769':'#314b49');
        pixels.rect(x-1,y-1,2,1,pass?'#56625f':season==='snow'?'#8995a0':i%3?'#507153':'#597951');
      }
      return gradeProp(pixels.canvas,light);
    })).setOrigin(0).setDepth(-1100);
    const landscape = () => r.grid ? (this.modernArt ? villageGround(r, this.sheet(sharedKey('ground', r)),false,this.daylight) :
      legacyVillageGround(r, this.sheet(legacyVillageGroundKey))) : terrainArt(r);
    const floor=this.add
      .image(
        0,
        0,
        r.id === 'whitebriar'
          ? this.texture('white-village-meadow/'+light,()=>eveningMeadow(landscape(),light))
          : isWhiteMap(r.id)
          ? this.texture('white-land-' + r.id, () => this.modernArt ? passCliffs(landscape(), this.adventureImage, r) : whiteTerrain(r))
          : this.daylight
          ? this.texture(this.changedSurface='hillside-'+r.id+'-'+this.daylight,landscape)
          : r.terrainRevision
          ? this.texture(this.changedSurface = 'changed-' + r.id, landscape)
          : r.contentHash
          ? this.texture(textureKey(r.contentHash, 'terrain'), landscape)
          : this.texture('land-' + (r.surfaceKey ?? r.id), landscape)
      )
      .setOrigin(0)
      .setDepth(-1000);
    this.floor=floor;
    const source=floor.texture.getSourceImage();
    this.opaqueGround=source instanceof HTMLCanvasElement && source.width===width*TILE && source.height===height*TILE;
    if(this.opaqueGround) {
      const canvas=source as HTMLCanvasElement;
      const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==255){this.opaqueGround=false;break;}
    }
    this.weather.place(this,r,this.modernArt,!!this.homeLight && this.homeLight!=='sun');
    this.tradeWinds.begin(this,r,trade,light==='mist');
    this.tidePlayers.begin(this,r,trade);
    if (isWhiteMap(r.id)) this.paintWhiteScenery(r.id);
    if(r.id===vale.id) {
      const v=s.whitebriar!.vale!,gifts=Math.min(6,v.finds?.length ?? 0);
      const canvas=this.texture('vale/shrine/'+!!v.call+'/'+gifts,()=>shrine(!!v.call,gifts));
      if(!v.call) this.add.image(tileX(18),feet(11),canvas).setOrigin(.5,1).setDepth(feet(11)-1);
      const camp=this.add.image(tileX(4),feet(9),this.texture('vale/tent',tent)).setOrigin(.5,1).setDepth(feet(9)-1);
      this.foreground.push(camp);
      if(v.call) this.lamplight.push({x:tileX(18),y:feet(11)-22});
    }
    if(landscapeKind==='mill') {
      const mill=millSeat(r);
      if(mill) this.waterwheel=this.add.image(tileX(mill.x),feet(mill.y)+3,
        this.texture('waterwheel-0',()=>wheel(0))).setOrigin(.5,1).setDepth(-11);
    }
    if((landscapeKind==='quay'||landscapeKind==='court') && r.grid) {
      if(landscapeKind==='quay' && (light==='moon'||light==='amber')) {
        for(const [i,seat] of votiveSeats(r).entries()){
          const cool=i%3===2,berth=feet(seat.y)+2;
          const sprite=this.add.image(tileX(seat.x),berth,this.texture('lotus/'+cool,()=>riverLight(cool))).setOrigin(.5,1).setDepth(-90);
          this.skiffs.push({sprite,berth});
        }
      }
      const lamps=r.props.filter(p=>p.kind==='lantern').sort((a,b)=>a.x-b.x);
      const start=lamps.find(a=>lamps.some(b=>b.x-a.x>=5 && b.y===a.y && a.y>=3));
      const end=start && lamps.find(b=>b.x-start.x>=5 && b.y===start.y);
      if(start && end && !stage && !trade) {
        const span=(end.x-start.x)*TILE;
        this.add.image(tileX(start.x),feet(start.y)-39,this.texture('festoon/'+light+'/'+span,
          ()=>festoon(span,light,span))).setOrigin(0).setDepth(-7);
      }
    }
    for (const item of r.decorations ?? []) {
      this.add
        .image(tileX(item.x), feet(item.y), textureKey(r.contentHash!, item.asset))
        .setOrigin(0.5, 1)
        .setDepth(feet(item.y) - 0.5);
    }
    const wellMarker=r.episode?.site && r.places.find(o=>o.kind==='sign' && !o.fixture && clueFor(o.name)==='well');
    const camp=landscapeKind==='oasis' && r.props.find(p=>p.kind===(wellMarker?'well':'rock'));
    let boats=0;
    for (const prop of r.props) {
      if(stage && prop.x>=stage.a && prop.x<=stage.b && prop.y>=stage.top && prop.y<stage.y &&
        (prop.kind==='fence'||prop.kind==='lantern'))continue;
      if(stage?.quay && prop.kind==='verge')continue;
      const mast=stage?.quay && prop.kind.endsWith('-grove');
      const variant = this.modernArt ? prop.variant % adventureVariants(prop.kind) : prop.variant;
      const images = propImageIds(prop.kind, variant);
      const scope = !this.modernArt ? '' : (images.length ? images.map(id=>sharedKey(id,r)).join('/') : 'adventure')+'/';
      const house=shop && prop.kind==='ruin'?'workshop':pass?'watch':landscapeKind==='mill' && prop.kind==='lodge'?'mill':prop.kind==='cottage'?'granary':'inn';
      const stone=landscapeKind==='quarry',tint=Math.abs(prop.x+prop.y*3+r.seed)%4;
      const pine=(landscapeKind==='wood'||season==='snow') && prop.kind==='pine' ||
        landscapeKind==='wood' && r.episode && (prop.kind.endsWith('-grove') || prop.kind==='oak') &&
        (this.ridge || (/松|杉|针叶/u.test(r.name) ? tint!==3 : tint===1));
      const moss=landscapeKind==='wood' && prop.kind==='ruin';
      const fort=landscapeKind==='fort' && (prop.kind==='ruin'||prop.kind==='wall-fragment');
      const gap=(dx:number)=>!r.props.some(o=>o.kind==='wall-fragment' && o.y===prop.y && o.x===prop.x+dx);
      const ends=fort && prop.kind==='wall-fragment'?Number(gap(-1))+Number(gap(1))*2:0;
      const foliage=season && (prop.kind==='oak'||prop.kind.endsWith('-grove')||prop.kind==='pine')?season:undefined;
      const theme=prop===camp?'resting-camel/':landscapeKind==='oasis'?'oasis-'+tint+'/':(season==='snow'?'snowcaps/':'')+(foliage?foliage+'-'+(pine?'pine-':'leaf-')+tint:fort?'fort-'+tint+'-'+ends:stone?'mine-'+tint:pine?'pine-'+tint:moss?'moss-'+tint:'');
      const boatStyle=prop.kind==='boat'?(boats++ + Math.abs(r.seed))%3:0;
      const front=workshops.get(prop);
      const dinghy=prop.kind==='boat' && [...workshops].some(([p,id])=>id==='pilot' && Math.abs(p.x-prop.x)<4 && p.y-prop.y<6);
      const flowers=(trade==='glass'||trade==='chapel')&&prop.kind==='verge';
      const cloister=trade==='chapel' && prop.kind==='wall-fragment';
      const audience=trade==='rink' && prop.kind==='bench' && sealShow(r);
      const tidal=trade==='reef' && ['wall-fragment','rock','ruin'].includes(prop.kind);
      const detail=cloister?'cloister/':audience?'stand/'+tint+'/':tidal?'coral/'+tint+'/':'';
      const key = this.texture(scope+light+'/'+detail+(front?front+'/'+(season==='snow'?'snow/':''):flowers?'flowers/'+tint+'/':dinghy?'tender/':mast?'sail/':theme)+prop.kind+'/'+variant+'/'+house+'/'+boatStyle,()=>{
        if(!this.modernArt) return villageProp(this.sheet('village-sheet'),this.sheet('village-props'),prop.kind,variant) ?? propArt(prop.kind,variant);
        const finish=(sheet:HTMLCanvasElement)=>gradeProp(season==='snow'?snowCap(sheet):sheet,light);
        if(front)return finish(tradeFacade(front));
        if(audience)return gradeProp(grandstand(tint),light);
        if(tidal)return reefProp(prop.kind,tint)!;
        if(cloister)return finish(cloisterWall(tint,ends));
        if(flowers)return finish(flowerBed(tint));
        if(dinghy)return finish(tender());
        if(mast)return finish(sailMast());
        if(prop===camp)return finish(restingCamel(0));
        if(landscapeKind==='oasis'){
          const desert=oasisProp(prop.kind,tint);
          if(desert)return finish(desert);
        }
        if(house==='workshop')return finish(walkingShop(adventureYard(this.adventureImage,'inn',0)!));
        if(fort) return finish(prop.kind==='ruin'?nightGate(tint):battlement(tint,ends));
        if(stone) {
          const ore=mineProp(prop.kind,tint);
          if(ore) return ore;
        }
        if(foliage && (foliage==='snow'||!pine)) {
          const leaves=pine?pines(prop.kind,(variant+tint)%4):adventureProp(this.adventureImage,prop.kind,variant);
          const colored=leafTint(leaves,foliage,tint);
          return light==='moon'?gradeProp(colored,light):colored;
        }
        if(season==='snow' && moss)return finish(leafTint(mossGate(tint),'snow',tint));
        if(pine||moss) return gradeProp(moss?mossGate(tint):pines(prop.kind,(variant+tint)%4),light==='shade'?'sun':light);
        if(prop.kind==='stall') return traderStall(variant);
        if(prop.kind==='boat') return light==='mist'?finish(canalBoat(boatStyle)):canalBoat(boatStyle);
        const source=prop.kind==='cottage'||prop.kind==='lodge'?adventureYard(this.adventureImage,house,0)!:
          adventureProp(this.adventureImage,prop.kind,variant);
        return finish(source);
      });
      const floor = ['garden', 'dock', 'boat', 'verge'].includes(prop.kind);
      const painted=this.add
        .image(tileX(prop.x), feet(prop.y), key)
        .setOrigin(0.5, 1)
        .setDepth(floor ? -100 : feet(prop.y) - 1);
      if(!floor && painted.height>TILE) this.foreground.push(painted);
      if(front==='pilot' && light==='mist')this.tradeWinds.beacon(painted.x-11,painted.y-65);
      if(front==='glass')this.tradeWinds.greenhouse(this,painted);
      if(front==='bakery')this.tidePlayers.smoke(painted);
      if(prop===camp && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const frames=[key,...[1,2].map(f=>this.texture('resting-camel/'+light+'/'+f,()=>gradeProp(restingCamel(f),light)))];
        this.tweens.addCounter({from:0,to:1,duration:2050,repeat:-1,yoyo:true,
          onUpdate:t=>{
            const phase=t.getValue()??0,frame=frames[phase>.92?2:phase>.55?1:0];
            if((this.windows.get(painted)?.key===painted.texture.key ? this.windows.get(painted)?.source : painted.texture.key)!==frame)
              painted.setTexture(frame);
          }});
      }
      if(this.modernArt && prop.kind==='lantern' && light!=='sun')
        this.lamplight.push({x:painted.x,y:painted.y-35});
      if(this.modernArt && prop.kind==='boat') this.skiffs.push({sprite:painted,berth:painted.y});
    }
    for (const o of r.places) {
      const flow=s.waterDay?.allocation ?? 'undecided';
      const white = isWhiteMap(r.id) && o.id.startsWith('seed/white/') ? o.id.split('/').at(-1) : undefined;
      const whitePerson = white && isWhitePerson(white) ? white : undefined;
      const skin = whitePerson ?? (!o.sprite ? personSkin(o) : undefined);
      const bundle=skin && this.residentBundle(skin,o);
      const sheet=bundle && this.residentSheet(bundle,o);
      const dress=skin && bundle?.worldSpriteId==='npcs'?localStyle(o,skin):undefined;
      const fixture=o.fixture;
      const clue=this.modernArt && o.kind==='sign' && r.episode?.site &&
        (clueFor(o.name)??(!o.propView && !o.sprite?'waymark':undefined));
      const task=r.episode?.moments.find(n=>o.id.endsWith('/'+n.at) && fieldTrial(r.episode,n));
      const trial=fieldTrial(r.episode,task);
      const shore=trial?marineTrial(trial,o.name):clue?shoreSign(o.name):undefined;
      const field=r.episode?.field, device=o.id.split('/').at(-1)!;
      const texture = field&&o.kind==='sign'?
        this.texture('field-device/'+field.story+'/'+field.kind+'/'+(field.signal?.stage??'default')+'/'+device,()=>fieldDevice(field,device)):
        o.id===vale.island?'vale/shrine/true/'+Math.min(6,s.whitebriar?.vale?.finds?.length ?? 0):
        [vale.tree,vale.trail,vale.north,vale.south].some(id=>id===o.id)
        ? this.texture('vale/'+o.id,()=>valeProp(o.id)) :
        shore ? this.texture('shore/'+shore,()=>shoreProp(shore)) :
        chimes(trial,o.name) ? this.texture('trial-bell',()=>bellRack()) :
        trial ? this.texture('trial-'+trial,()=>trialArt(trial,0)) :
        fixture?.kind==='barred-door' && trade==='chapel' ? this.texture('sun-door/'+fixture.state,()=>sunDoor(fixture.state==='open')) :
        fixture ? this.texture(sharedKey(fixtureSheet,r)+'/'+fixture.kind+'/'+fixture.state,
        ()=>cut(this.adventureImage(fixtureSheet),fixtureFrame(fixture))) :
        clue ? this.texture('stream-object/'+clue,()=>clueArt(clue)) :
        o.propView ? this.objectTexture(o.propView) :
        white === 'bread-sack' ? this.villageSprite('empty-sack') :
        white === 'boat' ? this.texture('river-skiff',skiff) :
        caches.some(cache=>cache.id===o.id) ? this.texture('patrol-mound',()=>{
          const p=new Pixels(16,10);
          p.oval(8,7,7,2,'#74482e');p.oval(8,6,6,2,'#be8748');
          p.rect(5,5,3,1,'#f6cd73');p.rect(11,7,2,1,'#996138');
          return p.canvas;
        }) :
        dress && skin && sheet ? this.texture(sheet+'/local/'+dress.key+'/0',()=>
          dressedResident(adventurePerson(this.sheet(sheet),skin,bundle),dress)) :
        skin ? this.texture((sheet ? sheet+'/' : '') + 'person-' + skin, () =>
          sheet ? adventurePerson(this.sheet(sheet),skin,bundle) : villagePerson(this.sheet('village-people'),skin)) :
        white ? this.texture('white-place-' + white, () => whitePlace(white, false, false)) :
        o.sprite ? this.texture('river-' + o.sprite + '-' + flow, () => riverArt(o.sprite!, flow)) :
        this.placeSprite(o.kind);
      const sprite = this.add
        .image(
          tileX(o.x),
          feet(o.y),
          texture
        )
        .setOrigin(bundle ? bundle.footAnchor[0]/bundle.frameRect[2] : 0.5,
          bundle ? bundle.footAnchor[1]/bundle.frameRect[3] : 1)
        .setDepth(feet(o.y))
        .setInteractive({ useHandCursor: true })
        .setData('target', o.id);
      if(o.sprite==='millwheel' && flow==='mill' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const wheel=this.texture('river-millwheel-running',()=>riverArt('millwheel','mill',true));
        this.tweens.addCounter({from:0,to:1,duration:360,repeat:-1,yoyo:true,
          onUpdate:t=>sprite.setTexture((t.getValue() ?? 0)>.5?wheel:texture)});
      }
      this.plants.set(o.id, sprite);
      if(trial==='beacon' && task)this.lampBoard={sprite,node:task.id,state:-1};
      if(o.kind==='sign' && r.episode?.site && !fixture && sprite.height>TILE &&
          r.places.some(place=>place.y===o.y-1 && place.x===o.x && place.kind!=='sign')) {
        this.lowStands.add(sprite);
        this.toolFrame(sprite,texture);
      }
      if(o.id===vale.tree || o.id===vale.island || clue==='window' || clue==='well') this.foreground.push(sprite);
      if(skin && sheet && bundle)
        this.featured.set(o.id,{place:o,skin,body:sprite,sheet,bundle,dress});
    }
    this.danger=this.add.graphics().setDepth(5);
    this.signals=this.add.graphics().setDepth(870);
    this.focusMark=this.add.graphics().setDepth(869);
    for(const foe of localEncounters(s)) {
      const armored=foe.behavior!=='pursue',wild=wildShape(foe.behavior,foe.name);
      const body = this.add
        .image(0, 0, wild?this.wildSprite(foe,0):this.modernArt ? this.creature(armored, false, 0) :
          this.texture('foe-'+foe.behavior,()=>creatureArt(armored)))
        .setOrigin(0.5, wild || (this.modernArt && armored) ? 25 / 32 : 1)
        .setInteractive({ useHandCursor: true })
        .setData('target',foe.id);
      const drop = this.add
        .image(
          0,
          0,
          this.texture('loot-'+foe.loot, () => placeArt(foe.loot==='herb'?'drop':'grain'))
        )
        .setOrigin(0.5, 1)
        .setInteractive({ useHandCursor: true })
        .setData('target',foe.id+'/loot');
      this.foes.set(foe.id,{body,drop});
    }
    this.hero = this.add
      .image(tileX(s.player.x), feet(s.player.y), this.person(s.player.facing, 0))
      .setOrigin(0.5, this.modernArt ? 25 / 32 : 1)
      .setDepth(feet(s.player.y) + 0.1);
    this.questMarks=this.add.graphics().setDepth(questMarkDepth);
    this.edgeMark=this.add.graphics().setDepth(questMarkDepth+2);
    this.destination = this.add.graphics().setDepth(4);
    this.nature = this.add.graphics().setDepth(800);
    this.water = [];
    const rand = random(r.seed * 325);
    for (let i = 0; i < 330; i++) {
      const x = rand() * width,
        y = rand() * height;
      if (!['harbour','signal'].includes(r.episode?.field?.kind??'')&&geometry(r, x - 0.5, y - 0.5) === 'water')
        this.water.push({ x: x * TILE, y: y * TILE });
    }
    if(crossing) {
      this.enteringBattle=true;
      this.enemyAt=this.combatTime+combatInterval(currentPace(),true);
    }
    this.lastAmbient = -1;
    this.sync(false);
    this.frameMap();
  }
  private wildSprite(foe:Encounter,f:number) {
    const kind=wildShape(foe.behavior,foe.name)!;
    if(!foe.hp && foe.regionId===vale.id) {
      const breath=Number(f%13<4);
      return this.texture('wild/'+kind+'/rest/'+breath,()=>wildArt(kind,breath,'rest','right'));
    }
    const target=foe.aim && foe.guard?.kind==='prints'?foe.guard.tiles.at(-1):foe.aim;
    const direction=kind==='ram'||kind==='fox'||kind==='sentinel'?face(foe,target ?? this.world.state.player):'right';
    const pose=foe.aim?'windup':kind==='fox' && foe.observation==='friendly'?'rest':foe.guard?.recovery?'dazed':'idle';
    return this.texture(['wild',kind,f%4,pose,direction].join('/'),()=>wildArt(kind,f%4,pose,direction));
  }
  private creature(mark: boolean, active: boolean, frame: number, direction: Direction = 'down', hurt = false) {
    return this.texture([sharedKey(mark?'skeleton':'slime',this.shown), mark, active, frame, direction, hurt].join('-'), () =>
      adventureCreature(this.adventureImage, mark, active, frame, direction, hurt));
  }
  private soldier(action: 'idle' | 'walk' | 'attack' | 'hurt' | 'death', frame: number, left: boolean) {
    return this.texture(['adventure/soldier', action, frame, left].join('-'), () =>
      adventureSoldier(this.adventureImage, action, frame, left));
  }
  private paintWhiteScenery(id: string) {
    if (id==='whitebriar') {
      const place = (texture: string, x: number, y: number) =>
        this.add.image(Math.round(tileX(x)), Math.round(feet(y)), texture).setOrigin(.5,1).setDepth(feet(y)-1);
      for (const {kind, x, y} of villageYard) {
        const home=this.villageSprite(kind),light=this.homeLight;
        const piece = place(light && light!=='sun'?
          this.texture(home+'/'+light,()=>gradeProp(this.sheet(home) as HTMLCanvasElement,light)):home, x, y);
        if (kind === 'beds') piece.setDepth(-1);
        else if (piece.height > TILE) this.foreground.push(piece);
      }
      const crest=this.world.state.whitebriar?.hearth?.crest;
      if(crest)place(this.texture('home-crest/'+crest,()=>pennant(crest)),7.5,7.22).setDepth(feet(9.5)+.2);
      if(this.homeLight) {
        const light=this.homeLight;
        for(const [x,y,span,z] of [[150,101,95,159],[97,258,52,309]]){
          this.add.image(x,y,this.texture('homecoming/'+light+'/'+span,()=>festoon(span,light,3)))
            .setOrigin(0).setDepth(z);
        }
        if(light!=='sun'){
          for(const [x,y] of [[52,173],[43,219],[312,268],[406,174]]) {
            this.add.image(x,y,this.texture('return-lamp/'+x,()=>{
              const p=new Pixels(14,24);
              p.rect(5,6,4,17,'#4b3033');p.rect(6,6,1,15,'#b67257');p.rect(3,21,8,3,'#362532');
              p.rect(2,3,10,11,'#503332');p.rect(3,4,8,8,'#e89963');
              p.rect(4,5,6,6,'#ffedbf');p.rect(6,4,2,9,'#f6b44f');
              p.poly([[0,5],[7,0],[14,5]],'#6b3c32');p.rect(0,4,14,1,'#314b49');p.rect(5,1,4,1,'#cc945b');
              return p.canvas;
            })).setOrigin(.5,1).setDepth(y-2);
            this.lamplight.push({x,y:y-16});
          }
        }
      }
      this.chickens = [place(this.villageSprite('chicken'),18.4,15.6), place(this.villageSprite('chicken'),20.5,16.1)];
      const yellow=this.texture('river-chick',chick);
      this.chicks=[place(yellow,18,17).setVisible(false),place(yellow,20,17).setVisible(false)];
      this.innBell=place(this.texture('inn-bell',()=>{
        const p=new Pixels(11,15);
        p.rect(5,0,1,8,'#613727');brassBell(p,1,7);
        return p.canvas;
      }),9,8.72).setDepth(feet(9.5)).setVisible(false);
      this.breadBasket = place(this.texture('white-bread-inn',()=>breadAtInn(false)),5.6,10.3).setVisible(false);
      const wagon = this.shown!.places.find(p=>p.id==='seed/white/wagon')!;
      this.breadCrate = this.add.image(tileX(wagon.x)-12, feet(wagon.y)-11, this.texture('white-freight-crate',loadedBreadCrate))
        .setOrigin(.5,1).setDepth(feet(wagon.y)+.1).setVisible(false);
      return;
    }
    if(this.modernArt) {
      this.watchFires=sconces.map(([x,y])=>this.add.image(x,y,this.fireSprite(0,false)).setOrigin(.5,1).setDepth(y-1));
    }
    for (const [x,y] of [[7,4],[22,5],[25,18]]) {
      const banner=this.add.image(tileX(x),feet(y),this.texture('white-flag',whiteScenery.flag))
        .setOrigin(.5,1).setDepth(feet(y)-1);
      this.whiteFlags.push(banner);
    }
    this.whiteGate=this.add.image(tileX(24.75),feet(12)+12,this.texture('white-gate-closed',()=>gateArt(false)))
      .setOrigin(.5,1).setDepth(feet(12)+11);
    this.foreground.push(this.whiteGate);
  }
  private fireSprite(frame:number,opened:boolean) {
    return this.texture('watch-fire/'+opened+'/'+frame,()=>wallFire(frame,opened));
  }
  private wardenSprite(pose:NonNullable<World['whitebriar']>['boss']['pose'],phase:boolean,facing:Direction,frame=0) {
    return this.texture(['white-armor',pose,phase,facing,frame].join('-'),()=>guardian(true,pose,phase,frame,facing));
  }
  private syncWhiteBattle(strikingSoldier?: string) {
    const state=this.world.state, battle=whiteBattle(state);
    if(!battle) return;
    if(this.whiteGate) this.whiteGate.setTexture(this.texture('white-gate-'+battle.gateOpen,()=>gateArt(battle.gateOpen)))
      .setDepth(battle.gateOpen?feet(9)-1:feet(12)+11);
    this.plants.get('seed/white/gate')?.setVisible(battle.gateOpen);
    const intro=state.whitebriar;
    if(intro) {
      this.innBell?.setVisible(intro.bridgeRun?.bell?.to==='inn');
      this.chicks.forEach(bird=>bird.setVisible(!!intro.bridgeRun?.landings[1]));
      if(!intro.bridgeRun?.landings[0] && this.captain) {
        this.captain.destroy();
        this.captain=undefined;
      }
      const cache=caches[intro.bridgeRun?.finds?.length ?? 0];
      if(cache) this.plants.get(cache.id)?.setVisible(distance(state.player,cache)<=4);
      if(intro.bridgeRun?.landings[0] && !this.captain) {
        this.captain=this.add.image(this.hero.x-13,this.hero.y,this.villageSprite('chicken')).setOrigin(.5,1).setDepth(this.hero.depth-1);
      }
      const saddle=this.plants.get(white.saddle);
      if(saddle) {
        if(intro.packSaddle?.completedEvent) saddle.setTexture(this.texture('saddle-waybill',()=>whitePlace('post-tag',false,true)));
        else {
          const {left,right}=packSaddleLoads(intro.packSaddle?.positions);
          const shape=[Number(!!left.weight),Number(!!right.weight),Math.sign(left.weight-right.weight)].join('/');
          saddle.setTexture(this.texture('pack-donkey/'+shape,
            ()=>packDonkey(this.sheet(this.villageSprite('empty-sack')),left.weight,right.weight)));
        }
      }
      const watch=this.plants.get(white.watchSignals);
      if(watch) {
        const lit=!!intro.watchSignals?.entryEvent;
        watch.setTexture(this.texture('watch-signals-'+lit,()=>whitePlace('watch-signals',false,lit)));
      }
      const placement=breadPlacement(intro);
      this.breadBasket?.setVisible(placement==='inn' || placement==='shared');
      this.breadBasket?.setTexture(this.texture(placement==='shared'?'white-bread-shared':'white-bread-inn',
        ()=>breadAtInn(placement==='shared')));
      this.breadCrate?.setVisible(placement==='on-wagon');
      this.plants.get(white.breadShelf)?.setTexture(this.texture('white-bread-display-'+placement,()=>breadDisplay(placement)));
      const plan=intro.passApproach?.plan,raised=plan?.kind==='screen';
      const spent=!!plan?.usedEvent;
      this.plants.get(white.passScreen)?.setTexture(this.texture('pass-screen-'+raised+'-'+spent,()=>whitePlace('pass-screen',raised,spent)));
      const rested=!!intro.breadSack?.restEvent,giftTaken=!!intro.breadSack?.postGiftEvent;
      this.plants.get(white.breadRest)?.setTexture(this.texture('bread-rest-'+rested,()=>whitePlace('bread-rest',false,rested)));
      this.plants.get(white.postTag)?.setTexture(this.texture('post-tag-'+giftTaken,()=>whitePlace('post-tag',false,giftTaken)));
      const ready=canPullWardenBell(intro);
      this.plants.get(white.bellRope)?.setTexture(this.texture('white-bell-ready-'+ready,()=>whitePlace('bell-rope',false,ready)));
    }
    const wagon=this.plants.get('seed/white/wagon');
    if(wagon && intro) {
      const wrecked=intro.alarm && intro.soldiers.some(s=>s.hp>0);
      wagon.setTexture(this.texture('white-wagon-'+wrecked,()=>whitePlace('wagon',false,!wrecked)));
    }
    const seal=this.plants.get('seed/white/seal');
    if(seal && intro?.seal) seal.setTexture(this.texture('white-seal-open',()=>whitePlace('seal',true,false)));
    const displayed = new Set<string>();
    for(const enemy of battle.foes) {
      if(!enemy.hp && !(enemy.boss && enemy.pose==='kneel')) continue;
      displayed.add(enemy.id);
      const phase=enemy.boss && !!intro && wardenSecondPhase(intro.boss);
      const p=state.player, previous=this.soldierMotion.get(enemy.id);
      const left=p.x === enemy.x ? previous?.left ?? false : p.x < enemy.x;
      const moving=!!previous && (previous.x!==enemy.x || previous.y!==enemy.y);
      const hit=strikingSoldier===enemy.id;
      const mode=moving?'walk':hit?'attack':previous?.mode ?? 'walk';
      if(!enemy.boss) this.soldierMotion.set(enemy.id,{x:enemy.x,y:enemy.y,left,mode,
        start: moving || hit ? this.combatTime : previous?.start ?? -1000});
      const aimed=battle.danger[0];
      const facing=intro?.boss.facing ?? (aimed ? face(enemy,aimed) : 'right');
      const key=enemy.boss ? this.wardenSprite(enemy.pose,phase,facing) :
        hit ? this.soldier('attack',3,left) : this.soldier('idle',0,left);
      let body=this.whiteFoes.get(enemy.id);
      if(!body) {
        body=this.add.image(0,0,key).setOrigin(.5,1).setInteractive({useHandCursor:true}).setData('target',enemy.id);
        this.whiteFoes.set(enemy.id,body);
      }
      body.setVisible(true).setTexture(key).setPosition(tileX(enemy.x),feet(enemy.y)).setDepth(feet(enemy.y));
      if(body.input) body.input.enabled=enemy.hp>0;
    }
    for(const [id,body] of this.whiteFoes) if(!displayed.has(id)) {
      if(body.input) body.input.enabled=false;
      const motion=this.soldierMotion.get(id);
      this.soldierMotion.delete(id);
      if(!motion) body.destroy();
      this.whiteFoes.delete(id);
      if(motion) {
        this.tweens.addCounter({from:0,to:4,duration:280,onUpdate:t=>{
          if(body.active) body.setTexture(this.soldier('death',Math.min(3,Math.floor(t.getValue() ?? 0)),motion.left));
        },onComplete:()=>body.destroy()});
      }
    }
    const echo=battle.foes.some(e=>e.boss && e.pose==='echo');
    const shock=battle.foes.some(e=>e.boss && e.pose==='shock');
    const edge=echo?0xffdbc0:0xffcb70;
    for(const tile of battle.danger) {
      const x=tile.x*TILE, y=tile.y*TILE;
      this.danger.fillStyle(shock?0x6c385f:echo?0xab5948:0x9a3c36,.78).fillRect(x,y,TILE,TILE);
      this.danger.lineStyle(1,edge,.97).strokeRect(x+.5,y+.5,TILE-1,TILE-1);
      if(shock) this.danger.strokeCircle(x+8,y+8,5).fillStyle(0xffdbf8,1).fillCircle(x+8,y+8,1.5);
      else this.danger.lineBetween(x+4,y+4,x+12,y+12).lineBetween(x+12,y+4,x+4,y+12);
      const boss=this.whiteFoes.get(white.warden);
      if(boss && !same(tile,state.player) && blocksTraveller(boss,x+8,y+TILE)) {
        // The floor mark disappears under the armour when the swing points
        // north. Keep its corners visible without painting over the pose.
        for(const dx of [0,1])for(const dy of [0,1]) {
          const a=x+dx*15,b=y+dy*15,u=dx?-4:4,v=dy?-4:4;
          this.signals.lineStyle(3,shock?0x6c385f:0x9a3c36).lineBetween(a,b,a+u,b).lineBetween(a,b,a,b+v);
          this.signals.lineStyle(1,shock?0xffdbf8:edge).lineBetween(a,b,a+u,b).lineBetween(a,b,a,b+v);
        }
      }
    }
  }
  private toolFrame(tool:Phaser.GameObjects.Image,key:string){
    if(!this.lowStands.has(tool)){tool.setTexture(key);return;}
    const original=this.sheet(key) as HTMLCanvasElement;
    tool.setTexture(this.texture('low-stand/'+key,()=>lowStand(original)));
    if(tool.input)tool.input.hitArea.setTo(0,0,tool.width,tool.height);
  }
  private protectSilhouette(){
    const hero=this.hero;
    if(!hero.visible || this.projectedStars) {this.rim?.setVisible(false);return;}
    let covered=false;
    for(const body of this.whiteFoes.values())if(blocksTraveller(body,hero.x,hero.y)){covered=true;break;}
    if(!covered)for(const {body} of this.foes.values())if(blocksTraveller(body,hero.x,hero.y)){covered=true;break;}
    if(!covered)for(const body of this.plants.values()){
      if(body.depth<=hero.y || this.foreground.includes(body))continue;
      if(blocksTraveller(body,hero.x,hero.y)){covered=true;break;}
    }
    const shock=this.shown?.id===white.pass && this.world.state.whitebriar?.boss.pose==='shock';
    const depth=covered || shock ? 860 : feet(this.world.state.player.y)+.1;
    if(hero.depth!==depth)hero.setDepth(depth);
    if(!covered){this.rim?.setVisible(false);return;}
    const key=this.texture('rim/'+hero.texture.key,()=>travellerRim(this.sheet(hero.texture.key),hero.width,hero.height));
    this.rim??=this.add.image(0,0,key).setDepth(859);
    this.rim.setTexture(key).setPosition(hero.x,hero.y).setOrigin(hero.originX,hero.originY).setVisible(true);
  }
  private markFooting() {
    const state=combatFooting(this.world);
    if(!state) return;
    const p=this.world.state.player,x=p.x*TILE,y=p.y*TILE;
    const line=this.signals,c=state.threatened?0xffda76:0xfff0cc;
    for(const off of [0,1]) {
      const tx=x+off*15,k=off?-1:1;
      line.lineStyle(3,0x331636).lineBetween(tx,y+11,tx,y+15).lineBetween(tx,y+15,tx+5*k,y+15);
      line.lineStyle(1,c).lineBetween(tx,y+11,tx,y+15).lineBetween(tx,y+15,tx+5*k,y+15);
      if(state.threatened) line.fillStyle(0xff7258).fillRect(tx-(off?1:0),y+7,2,3);
    }
    for(const to of state.escapes.slice(0,2)) {
      const {x:u,y:v}=dirs[to.direction],a=tileX(to.x),b=feet(to.y)-7;
      const g=this.signals;
      g.fillStyle(0x331636,.9).fillRect(a-7,b-7,14,14);
      g.fillStyle(0x823b9d).fillRect(a-6,b-6,12,12);
      g.lineStyle(1,0xffdf87).strokeRect(a-6.5,b-6.5,13,13);
      g.lineStyle(2,0xfff5da).lineBetween(a-4*u,b-4*v,a+3*u,b+3*v);
      for(const d of [-1,1]) g.lineStyle(2,0xfff5da).lineBetween(a-u+4*d*v,b-v+4*d*u,a+3*u,b+3*v);
    }
  }
  private showCombat(cues:readonly CombatPresentationEvent[]) {
    for(const event of cues) {
      if(event.regionId!==this.shown?.id || event.stateRevision<this.combatRevision) continue;
      if(event.stateRevision>this.combatRevision) {this.combatRevision=event.stateRevision;this.consumedCombat.clear();}
      const beat=combatBeatId(event);
      if(this.consumedCombat.has(beat)) continue;
      this.consumedCombat.add(beat);
      const fx=this.combatEffects;
      if(event.kind!=='attack') {
        const x=tileX(event.tile.x),y=feet(event.tile.y);
        if(event.kind==='quick-step') {
          const mark=this.combatMark();
          mark.lineStyle(2,0xffebba,.8).lineBetween(tileX(event.from.x),feet(event.from.y)-6,x,y-6);
          continue;
        }
        if(event.text && event.kind!=='opening') this.ui.toast(event.text);
        if(event.kind==='victory') fx.play('quest-complete',x,y-20,y+1,{from:2});
        if(event.kind==='phase' || event.kind==='rune') fx.play('arcane-cast',x,y-9,y+1,{from:3,scale:.75});
        if(event.kind==='bell' || event.kind==='signal' || event.kind==='alarm') fx.play('attack-glint',x,y-21,y+1,{from:5});
        if(event.kind==='alarm' && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.cameras.main.shake(170,.003);
        if(event.kind==='brace') fx.play('metal-clang',x,y-10,y+1,{from:2,scale:.85});
        if(event.kind==='opening') {
          fx.play('attack-glint',x,y-21,y+1,{from:4,scale:.65});
        }
        continue;
      }
      const x=tileX(event.sourceTile.x),y=feet(event.sourceTile.y);
      const angle={right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2}[event.facing];
      if(event.text) this.ui.toast(event.text);
      if(event.phase==='telegraph') {
        if(event.sourceId===white.rowan) this.showNpcGesture(white.rowan);
        if(event.attackKind==='fox_print') {
          fx.play('attack-glint',x,y-10,y+1,{speed:1.2,scale:.45});
        } else if(event.attackKind==='antler_rush' || event.attackKind==='creature_strike') {
          fx.play('attack-glint',x,y-17,y+1,{speed:1,scale:.5});
        } else if(event.attackKind==='wing_ring' || event.attackKind==='wing_bloom') {
          fx.play('arcane-cast',x,y-12,y+1,{speed:1,scale:.5});
        } else if(event.attackKind==='landing_shock' && event.impactTile) {
          fx.play('arcane-cast',tileX(event.impactTile.x),feet(event.impactTile.y)-3,830,{speed:.75,scale:.65});
        } else if(event.attackKind==='soldier_slash') {
          fx.play('attack-glint',x,y-23,y+1,{speed:.75,scale:.55});
        } else fx.play('attack-glint',x+(event.facing==='left'?-18:18),y-55,y+1,{speed:.75,scale:.75});
        continue;
      }
      if(event.attackKind==='player_slash') {
        const hit=event.outcomes.find(o=>o.targetId===white.warden && (o.damage ?? 0)>2);
        if(hit && this.captain && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.tweens.add({targets:this.captain,x:tileX(hit.targetTile.x),y:feet(hit.targetTile.y)-19,
            duration:180,yoyo:true,ease:'Sine.easeOut'});
        }
        this.attackPose={direction:event.facing,hitAt:this.combatTime};
        if(this.modernArt) this.hero.setTexture(this.person(event.facing,1,'attack')).setOrigin(.5,25/32);
        fx.play('dagger-slash',x,y-10,y+2,{angle,from:2,speed:1.75,scale:.8});
        const trail=[-.62,0,.62].map(offset=>({x:x+Math.round(Math.cos(angle+offset)*14),
          y:y-9+Math.round(Math.sin(angle+offset)*14)}));
        this.combatMark().lineStyle(1,0xe8dcc4,.9).strokePoints(trail);
      }
      if(event.attackKind==='fox_print') {
        const marker=this.combatMark(8);
        for(const tile of event.dangerTiles) {
          const dx=tileX(tile.x),dy=feet(tile.y)-8;
          marker.fillStyle(0xa33740).fillRect(dx-7,dy-7,14,14);
          marker.fillStyle(0xf39030).fillRect(dx-5,dy-4,10,9).fillRect(dx-2,dy-8,3,9);
          marker.fillStyle(0xffda76).fillRect(dx-2,dy-1,5,5).fillRect(dx+1,dy-4,2,4);
          fx.play('attack-glint',dx,dy,9,{speed:1.4,scale:.52});
        }
      } else if(event.attackKind==='antler_rush') {
        const current=this.world.state.encounters.members[event.sourceId],mark=this.combatMark(8);
        if(current) {
          const dx=tileX(current.x),dy=feet(current.y);
          for(const offset of [-4,0,4]) mark.lineStyle(1,offset?0xd3af80:0xffedbf,.8)
            .lineBetween(x+offset,y-6+offset,dx+offset,dy-6+offset);
          fx.play('ground-slam',dx,dy-4,8,{angle,from:6,speed:1.6,scale:.6,aspect:.46});
        }
      } else if(event.attackKind==='wing_ring' || event.attackKind==='wing_bloom') {
        const mark=this.combatMark(8);
        for(const tile of event.dangerTiles) {
          const dx=tileX(tile.x),dy=feet(tile.y)-8;
          mark.fillStyle(0x9e3648,.94).fillRect(dx-6,dy-6,12,12);
          mark.fillStyle(0xffdf95).fillRect(dx-1,dy-4,2,8).fillRect(dx-4,dy-1,8,2);
        }
      }
      if((event.attackKind==='warden_slam' || event.attackKind==='warden_echo' || event.attackKind==='landing_shock') && event.impactTile) {
        const echo=event.attackKind==='warden_echo',shock=event.attackKind==='landing_shock',mark=this.combatMark(7);
        for(const tile of event.dangerTiles) {
          const xx=tile.x*TILE,yy=tile.y*TILE;
          mark.fillStyle(echo || shock?0xa68abd:0xc68962,.68).fillRect(xx+1,yy+3,TILE-2,TILE-6);
          mark.lineStyle(1,echo || shock?0xffdffb:0xffe1ad,.85);
          if(shock) mark.strokeCircle(xx+8,yy+8,6);
          else mark.lineBetween(xx+3,yy+8,xx+13,yy+8);
        }
        const impact=event.impactTile;
        fx.play(shock?'shockwave-ring':'ground-slam',tileX(impact.x),feet(impact.y)-3,6,{angle,from:shock?2:6,speed:1.6,scale:.77,aspect:.46});
      }
      for(const outcome of event.outcomes) {
        if(outcome.result==='evaded') continue;
        const contact=event.attackKind==='player_slash'?3:0;
        const xx=tileX(outcome.targetTile.x)-Math.round(Math.cos(angle)*contact);
        const yy=feet(outcome.targetTile.y)-10-Math.round(Math.sin(angle)*contact);
        const blocked=outcome.result==='blocked';
        fx.play(blocked?'metal-clang':'hit-spark',xx,yy,feet(outcome.targetTile.y)+3,{from:blocked?2:1,speed:1.65,scale:.78});
        const mark=this.combatMark();
        mark.lineStyle(1,blocked?0xffd186:outcome.targetId==='player'?0xffa28c:0xffe3ad,.94);
        if(blocked && outcome.targetId==='player') mark.strokePoints([
          {x:xx-5,y:yy-6},{x:xx+5,y:yy-6},{x:xx+4,y:yy+1},{x:xx,y:yy+5},{x:xx-4,y:yy+1},
        ],true);
        else if(blocked) mark.strokeRect(xx-5,yy-6,10,11);
        else mark.lineBetween(xx-7,yy,xx+7,yy).lineBetween(xx,yy-6,xx,yy+6);
        const body=this.whiteFoes.get(outcome.targetId) ?? this.foes.get(outcome.targetId)?.body;
        if(!blocked && outcome.targetId!=='player' && body?.visible) {
          if(outcome.targetId===white.warden) {
            body.setTint(0xffc194);
            this.wardenHurtUntil=this.combatTime+145;
          }
          const motion=this.soldierMotion.get(outcome.targetId);
          if(motion) {
            this.soldierMotion.set(outcome.targetId,{...motion,mode:'hurt',start:this.combatTime});
            body.setTexture(this.soldier('hurt',0,motion.left));
          }
        }
        if(outcome.targetId==='player' && !outcome.rescued && outcome.damage) {
          this.hero.setTint(0xff987f);
          this.hurtUntil=this.combatTime+160;
        }
      }
    }
  }
  private combatMark(depth=915) {
    if(this.combatMarks.length>=18) this.combatMarks.shift()?.object.destroy();
    const object=this.add.graphics().setDepth(depth);
    this.combatMarks.push({object,until:this.combatTime+175});
    return object;
  }
  private whiteAmbient(frame: number) {
    if(!this.shown || !isWhiteMap(this.shown.id)) return;
    const g=this.nature, state=this.world.state, battle=whiteBattle(state);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bird=this.captain,run=state.whitebriar?.bridgeRun;
    if(bird && run && !this.tweens.isTweening(bird)) {
      const cache=caches[run.finds?.length ?? 0];
      const scent=cache && this.shown.id===white.village && distance(state.player,cache)<=4;
      const dx=(scent?tileX(cache.x):this.hero.x)-bird.x,dy=(scent?feet(cache.y):this.hero.y)-bird.y,dist=Math.hypot(dx,dy);
      if(dist>17 || dist<11) {
        const gap=dist?15/dist:0;
        bird.setPosition(Math.round(bird.x+dx*(1-gap))-(dist?0:15),Math.round(bird.y+dy*(1-gap)));
      }
      if(scent) {
        const x=tileX(cache.x),y=feet(cache.y)-10-(reduced?0:frame%3);
        g.fillStyle(0xffec91).fillRect(x-3,y,7,1).fillRect(x,y-3,1,7);
        g.fillStyle(0xffffff).fillRect(x-1,y-1,3,3);
      }
      const hat=!cache,bell=run.bell?.to==='captain',peck=!reduced && frame%(scent?4:10)<2?1:0;
      const sprite=this.texture(['captain',hat,bell,peck].join('-'),()=>{
        const p=new Pixels(18,20);
        p.ctx.drawImage(this.sheet(this.villageSprite('chicken',peck)),0,3);
        if(hat) {
          p.rect(9,peck?9:4,9,2,'#2d3448');p.rect(10,peck?6:1,6,3,'#2d518b');
          p.rect(10,peck?8:3,6,1,'#f7ca59');p.rect(12,peck?6:1,2,2,'#ffe174');
        }
        if(bell) brassBell(p,7,12);
        return p.canvas;
      });
      bird.setDepth(bird.y-.8).setFlipX(dx<0).setTexture(sprite);
    }
    if(this.shown.id==='whitebriar') {
      const alarm = state.whitebriar?.alarm && state.whitebriar.soldiers.some(s=>s.hp>0);
      this.chicks.forEach((baby,i)=>{
        if(!baby.visible) return;
        const supper=run?.bell?.to==='inn',phase=reduced?0:(frame+i*9)%24;
        const x=tileX(supper?7.7+i*.95:18.6+i*.95)+Math.round(Math.min(phase,24-phase)/2);
        const y=feet(supper?11.35:17.65);
        baby.setPosition(Math.round(x),Math.round(y)-(phase%6===3?1:0)).setDepth(y-.5).setFlipX(phase>=12);
      });
      this.chickens.forEach((bird,i)=>{
        const phase = reduced ? 0 : (frame+i*17)%48;
        const offset = Math.round(Math.min(phase,48-phase)/3);
        const x = tileX(alarm?19:18.4+2.1*i) + (alarm?i*5:offset*(i?1:-1));
        const y = feet(alarm?16.9:15.6+.5*i);
        bird.setPosition(Math.round(x),Math.round(y)).setDepth(y-.5)
          .setTexture(this.villageSprite('chicken',phase%8<2?1:0)).setFlipX((phase<24)!==!!i);
      });
    }
    if(this.watchFires.length) {
      const lit=!!battle?.gateOpen;
      this.watchFires.forEach((fire,i)=>fire.setTexture(this.fireSprite(reduced?0:(frame+i*5)%6,lit)));
      if(!reduced)for(let i=0;i<23;i++){
        const y=69+(i*17+frame*7)%242;
        if(y>=131 && y<256)continue;
        const x=(i%4===0?429:414)+i%(i%4===0?5:9);
        g.fillStyle(i%4?0x77b8b3:0x9dd6ce).fillRect(x,y,1,2+i%6);
      }
    }
    if(!reduced) for(const flag of this.whiteFlags) {
      const kind=frame%8<3?'flagWave':'flag';
      flag.setTexture(this.texture('white-'+kind,whiteScenery[kind]));
    }
    const untilTurn=this.enemyAt-this.combatTime;
    const nextSoldier=this.shown.id==='whitebriar' && state.whitebriar?.sword && untilTurn>0 && untilTurn<=Math.max(320,combatInterval(currentPace())/3) ?
      battle?.foes.find(enemy=>!enemy.boss && distance(enemy,state.player)<=6) : undefined;
    const telegraph=nextSoldier && distance(nextSoldier,state.player)===1 ? nextSoldier.id : undefined;
    for(const enemy of battle?.foes ?? []) {
      const body=this.whiteFoes.get(enemy.id);
      if(!body || !enemy.hp) continue;
      if(enemy.boss && state.whitebriar && battle && !reduced) {
        const phase=wardenSecondPhase(state.whitebriar.boss);
        const aimed=battle.danger[0],facing=state.whitebriar.boss.facing ?? (aimed?face(enemy,aimed):'right');
        const breath=frame%13>7?1:0;
        body.setTexture(this.wardenSprite(enemy.pose,phase,facing,breath));
      }
      const motion=this.soldierMotion.get(enemy.id);
      if(motion) {
        const elapsed=this.combatTime-motion.start, duration=motion.mode==='walk'?420:280;
        if(elapsed<duration) {
          const frame=Math.floor(elapsed/(motion.mode==='walk'?65:70));
          body.setTexture(this.soldier(motion.mode,motion.mode==='attack'?Math.min(5,frame+3):frame,motion.left));
        } else if(telegraph===enemy.id) {
          body.setTexture(this.soldier('attack',untilTurn>160?1:2,motion.left));
          const x=state.player.x*TILE,y=state.player.y*TILE;
          g.lineStyle(1,0xffd28b,.95).strokeRect(x+2,y+2,TILE-4,TILE-4);
          g.fillStyle(0x994b37,.3).fillRect(x+3,y+3,TILE-6,TILE-6);
        } else body.setTexture(this.soldier('idle',reduced?0:frame%6,motion.left));
      }
      const x=tileX(enemy.x), bar=feet(enemy.y)-(enemy.boss?body.height+3:24);
      const y=Math.abs(this.hero.x-x)<(enemy.boss?24:14) && this.hero.y>=bar-3 && this.hero.y<=bar+23?
        Math.min(bar,Math.round(this.hero.y)-23):bar;
      const width=enemy.boss?34:13, left=Math.round(x-width/2);
      g.fillStyle(0x232935);g.fillRect(left-1,y-1,width+2,4);
      g.fillStyle(enemy.pose==='stunned'?0xffdf70:0xe49576);g.fillRect(left,y,Math.ceil(width*enemy.hp/enemy.maxHp),2);
      if(enemy.pose==='stunned') {
        g.fillStyle(0xffdc9e).fillRect(x-8,y-6,3,2).fillRect(x+6,y-7,3,2);
      }
    }
  }
  private frameMap() {
    const region = this.shown!;
    const width = (region.grid?.width ?? WIDTH) * TILE, height = (region.grid?.height ?? HEIGHT) * TILE;
    const camera = this.cameras.main;
    if(!camera.width || !camera.height) return;
    const compactPass=region.id===white.pass && camera.height<720;
    const preferredZoom=camera.width>=1700 && camera.height>=900
      ? Math.max(4,Math.floor(Math.min(camera.width/452,camera.height/242)))
      : camera.width<960 || camera.height<620 || compactPass?2:3;
    const state=this.world.state,player=state.player;
    const boss=wardenEngaged(state)?this.whiteFoes.get(white.warden)?.getBounds():undefined;
    const north=passLedges.north*TILE, south=(passLedges.south+1)*TILE;
    // Size the fight for both cliff edges and the way back to the west entrance.
    // Warnings and movement may pan the view, but only the viewport sets its scale.
    const sky=this.constellation && this.projectedStars && starFrame(this.projectedStars,camera.width,camera.height,preferredZoom,this.hero);
    const zoom=boss?Math.max(1,Math.min(preferredZoom,Math.floor(camera.width/((passGateTile.x+1)*TILE)),
      Math.floor(camera.height/(south-north+TILE)))):sky?.zoom ?? preferredZoom;
    const arena=boss && {
      left:Math.max(0,Math.min(boss.left,this.hero.x-TILE,(player.x-2)*TILE,...state.whitebriar!.boss.targets.map(t=>t.x*TILE))),
      right:Math.min(width,Math.max(boss.right,this.hero.x+TILE,(player.x+3)*TILE,...state.whitebriar!.boss.targets.map(t=>(t.x+1)*TILE))),
      top:Math.min(boss.top-6,this.hero.y-25,Math.max(north,(player.y-2)*TILE),...state.whitebriar!.boss.targets.map(t=>t.y*TILE)),
      bottom:Math.max(boss.bottom,this.hero.y+7,Math.min(south,(player.y+3)*TILE),...state.whitebriar!.boss.targets.map(t=>(t.y+1)*TILE)),
    };
    const viewW = camera.width / zoom, viewH = camera.height / zoom;
    const axis=(focus:number,view:number,extent:number)=>Math.round(extent<view?(extent-view)/2:Phaser.Math.Clamp(focus-view/2,0,extent-view));
    const keep=(focus:number,view:number,extent:number,start?:number,end?:number)=>axis(
      start===undefined || end===undefined || end-start>view?focus:Phaser.Math.Clamp(focus,end-view/2,start+view/2),view,extent);
    const x=sky?.x ?? keep(this.hero.x,viewW,width,arena?.left,arena?.right);
    // Let the view rise beyond the cliff when approaching the northern
    // parapet. The projected player, markers and clicks use that same offset.
    const edge=this.ridge && !arena?Math.floor(Math.min(margin.y-5,viewH*.29)):0;
    const y=sky?.y ?? (edge && height+edge>viewH
      ? Math.round(Phaser.Math.Clamp(this.hero.y-viewH*.64,-edge,height-viewH))
      : keep(this.hero.y-8,viewH,height,arena?.top,arena?.bottom));
    // Only bake the outer scenery when it can be seen. An extreme aspect
    // ratio or a translucent legacy surface can still use the tiled backdrop.
    const dx=Math.max(-x,x+viewW-width),dy=Math.max(-y,y+viewH-height);
    if((dx>0 || dy>0) && !this.framed && this.modernArt && region.grid && this.opaqueGround &&
       !(region.episode?.field&&signals(region.episode.field))) {
      const source=this.floor.texture.getSourceImage() as HTMLCanvasElement;
      const light=this.homeLight??this.daylight??settingFor(region).light;
      this.floor.setTexture(this.texture('scene-margin',()=>landscapeEdge(source,region,light)))
        .setPosition(-margin.x,-margin.y);
      this.framed=true;
    }
    const border=!this.opaqueGround || dx>(this.framed?margin.x:0) || dy>(this.framed?margin.y:0);
    this.surroundings.setVisible(border);
    if(border){
      if(this.surroundings.width!==Math.ceil(viewW)+2 || this.surroundings.height!==Math.ceil(viewH)+2)
        this.surroundings.setSize(Math.ceil(viewW)+2,Math.ceil(viewH)+2);
      this.surroundings.setPosition(x-1,y-1).setTilePosition(x-1,y-1);
    }
    if (this.viewLeft === x && this.viewTop === y && this.tileSize === zoom * TILE) return;
    camera.setZoom(zoom).setScroll(x, y);
    this.viewLeft = x;
    this.viewTop = y;
    this.tileSize = zoom * TILE;
    // DOM signposts use the same projection as the tile under the pointer.
    const style = this.game.canvas.parentElement!.parentElement!.style;
    style.setProperty('--tile-size', this.tileSize + 'px');
    style.setProperty('--map-left', -x * zoom + 'px');
    style.setProperty('--map-top', -y * zoom + 'px');
  }
  questEdgeHintEnabled() {
    return this.edgeHint;
  }
  setQuestEdgeHint(enabled:boolean) {
    this.edgeHint=enabled;
    try {localStorage.setItem(questEdgePreference,enabled?'on':'off');}
    catch { /* Keep the setting for this session when browser storage is unavailable. */ }
    if(this.questMarks) this.refreshQuestMarkers();
  }
  private syncSky() {
    const {state,catalog}=this.world,r=this.shown,sky=activeSky(state,catalog);
    this.sparkle=!state.starBook || state.starBook.hidden || sky?0:Math.min(3,skyCollection(state,catalog).length);
    const record=sky?sky.id+':'+sky.stamp+':'+sky.steps.join('.'):'';
    if(sky)this.hero.setDepth(852);
    if(this.skyKey===record)return;
    this.skyKey=record;
    this.projectedStars=sky?.spots;
    this.constellation?.destroy();
    this.nightShade?.destroy();this.nightShade=undefined;
    this.constellation=undefined;
    if(this.textures.exists('field-sky'))this.textures.remove('field-sky');
    if(!sky||!r?.grid||r.id!==sky.id)return;
    const {width,height}=r.grid;
    this.nightShade=this.add.rectangle(width*TILE/2,height*TILE/2,width*TILE+2*margin.x,height*TILE+2*margin.y,0x142533,.36).setDepth(804);
    const key=this.texture('field-sky',()=>projectSky(width*TILE,height*TILE,sky));
    this.constellation=this.add.image(0,0,key).setOrigin(0).setDepth(850);
  }
  private refreshQuestMarkers() {
    const {state,catalog}=this.world;
    this.questMarkers=this.constellation?[]:deriveQuestMarkers(state,catalog).filter(mark=>mark.regionId===state.player.region);
    const groups=new Map<string,QuestMarker[]>();
    for(const mark of this.questMarkers) {
      const {x,y,kind}=mark.marker;
      const key=markerTargetId(mark) ?? kind+':'+x+','+y;
      const group=groups.get(key);
      if(group) group.push(mark);
      else groups.set(key,[mark]);
    }
    const activeLabels=new Set<string>();
    this.questMarks.clear();
    this.trackedTop=undefined;
    this.edgeRoute=undefined;
    for(const [key, group] of groups) {
      const tracked=group.find(mark=>mark.kind==='tracked');
      const open=group.filter(mark=>mark.kind!=='tracked').sort((a,b)=>
        Number(b.kind==='turn_in')-Number(a.kind==='turn_in') || b.priority-a.priority);
      const icon=tracked ?? open[0];
      const {marker}=icon,targetId=markerTargetId(icon);
      // While an encounter is telegraphing, give its countdown the space
      // normally occupied by the quest diamond and name.
      const foe=targetId && state.encounters.members[targetId];
      if(foe && (foe.aim || foe.guard?.recovery))continue;
      const body=targetId && (this.plants.get(targetId) ?? this.whiteFoes.get(targetId) ?? this.foes.get(targetId)?.body);
      const bounds=body ? body.getBounds() : undefined;
      const isArea=marker.kind==='area';
      const shift=this.passing && this.passing.id===targetId?this.passing.offset:0;
      const x=isArea ? (marker.x+(marker.w ?? 1)/2)*TILE : tileX(marker.x)+shift;
      const y=isArea ? marker.y*TILE-7 : (bounds?.top ?? feet(marker.y)-12)-9;
      if(tracked) {
        const g=this.questMarks;
        if(marker.kind==='place') this.trackedTop={x,y:bounds?.top ?? feet(marker.y)-16};
        const x0=marker.x*TILE+shift,y0=marker.y*TILE,w=(marker.w ?? 1)*TILE,h=(marker.h ?? 1)*TILE;
        g.lineStyle(1,0xffe094,.85).strokeRect(x0+1,y0+1,w-2,h-2);
        g.lineStyle(1,0xffe094,1);
        g.fillStyle(0x453326,.95);
        // The screen-edge sign is itself the clickable, tracked label. Keep
        // the tile outline, but don't stack an extra tag on the action prompt.
        if(marker.kind==='exit' && this.shown?.exits.some(e=>same(e,marker))) continue;
        const diamondX=open.length ? x-9 : x;
        const diamond=[{x:diamondX,y:y-4},{x:diamondX+4,y},{x:diamondX,y:y+4},{x:diamondX-4,y}];
        g.fillPoints(diamond,true).strokePoints(diamond,true);
        if(this.edgeHint) {
          const steps=this.pathNear(marker,targetId);
          if(steps?.length) this.edgeRoute={marker,steps};
        }
      }
      if(open.length) {
        const lead=open[0];
        const text=(lead.kind==='turn_in'?'?':'!')+(open.length>1?' '+open.length:'');
        this.questLabel(key+'/badge',x+(tracked?4:0),y,text,activeLabels,true);
      }
      if(tracked && marker.name) this.questLabel(key+'/name',x,y,marker.name,activeLabels);
    }
    for(const [key,label] of this.questLabels) {
      if(!activeLabels.has(key)) {
        label.remove();
        this.questLabels.delete(key);
      }
    }
    const hints:string[]=[];
    for(const mark of this.questMarkers) {
      if(mark.kind==='tracked' || this.introducedMarkers.has(mark.kind)) continue;
      this.introducedMarkers.add(mark.kind);
      hints.push(mark.kind==='turn_in'?'？事情办好了，可以来交差或领取。':'！这里有事可以接。');
    }
    if(hints.length) this.ui.toast(hints.join(' '));
    this.drawQuestEdge();
  }
  private questLabel(key:string,x:number,y:number,text:string,active:Set<string>,badge=false) {
    active.add(key);
    let label=this.questLabels.get(key);
    if(!label) {
      label=document.createElement('span');
      label.className=badge?'quest-badge':'quest-name';
      this.questLayer.append(label);
      this.questLabels.set(key,label);
    }
    placeQuestText(label,x,y,text);
  }
  private edgeDirection() {
    if(this.constellation || !this.edgeRoute || this.ui.paused()) return;
    const {steps,marker}=this.edgeRoute;
    const camera=this.cameras.main;
    const left=this.viewLeft, top=this.viewTop;
    const right=left+camera.width/camera.zoom,bottom=top+camera.height/camera.zoom;
    const inView=(point:Point)=>tileX(point.x)>=left && tileX(point.x)<=right &&
      tileX(point.y)>=top && tileX(point.y)<=bottom;
    if(inView(marker)) return;
    // Point out where the walkable route first leaves the camera view.
    const next=steps.findIndex(step=>!inView(step));
    if(next<0) return;
    const before=steps[next-1] ?? this.world.state.player;
    const step=steps[next];
    const dx=Math.sign(step.x-before.x),dy=Math.sign(step.y-before.y);
    const x=Phaser.Math.Clamp(tileX(step.x),left+17,right-17);
    const y=Phaser.Math.Clamp(tileX(step.y),top+24,bottom-22);
    return {x,y,dx,dy,name:marker.name};
  }
  private drawQuestEdge() {
    this.edgeMark.clear();
    this.clearSightLine();
    const edge=this.edgeDirection();
    for(const label of this.questLabels.values()) {
      if(label.classList.contains('quest-name')) {
        if(label.hidden!==!!edge) label.hidden=!!edge;
        if(!edge) this.protectSign(label);
      }
    }
    if(this.edgeLabel.hidden!==!edge) this.edgeLabel.hidden=!edge;
    if(!edge) return;
    const {x,y,dx,dy,name}=edge;
    const g=this.edgeMark;
    g.lineStyle(1,0xffe094,1).fillStyle(0x382c20,.94);
    g.fillCircle(x,y,7).strokeCircle(x,y,7);
    g.lineBetween(x-dx*4,y-dy*4,x+dx*3,y+dy*3);
    g.lineBetween(x+dx*3,y+dy*3,x-dy*3,y+dx*3);
    g.lineBetween(x+dx*3,y+dy*3,x+dy*3,y-dx*3);
    const side=dx<0?'left':dx>0?'right':dy<0?'up':'down';
    if(this.edgeLabel.dataset.side!==side) this.edgeLabel.dataset.side=side;
    placeQuestText(this.edgeLabel,x,y,name);
    this.protectSign(this.edgeLabel);
  }
  private clearSightLine() {
    const {left,right,leftY,rightY}=this.signExclusions;
    const camera=this.cameras.main,zoom=camera.zoom;
    const target=this.trackedTop;
    const controls=document.getElementById('game')!;
    const under=(side:'left'|'right',x:number,y:number)=>{
      const u=(x-this.viewLeft)*zoom,v=(y-this.viewTop)*zoom;
      return u>=0 && v>=0 && u<camera.width && (side==='left'?u<=left && v<=leftY:u>=camera.width-right && v<=rightY);
    };
    for(const side of ['left','right'] as const) {
      const obscured=under(side,this.hero.x,this.hero.y-12) || !!target && under(side,target.x,target.y);
      controls.toggleAttribute('data-clear-'+side,obscured && !this.ui.paused());
    }
    const {height,width}=this.feedbackBox;
    const nearFoot=(at:Point)=>{
      const x=(at.x-this.viewLeft)*zoom,y=(at.y-this.viewTop)*zoom;
      const half=controls.hasAttribute('data-clear-bottom') ? Math.max(240,width/2) : width/2;
      return Math.abs(x-camera.width/2)<half+10*zoom && y>=camera.height-height-72 && y<=camera.height+18*zoom;
    };
    controls.toggleAttribute('data-clear-bottom',!this.ui.paused() && (nearFoot(this.hero) || !!target && nearFoot(target)));
    this.moveExitSigns();
  }
  private moveExitSigns() {
    const root=document.getElementById('exits');
    if(!root || root.hidden || !root.firstElementChild){this.signPose='';return;}
    const {zoom,width,height}=this.cameras.main;
    const x=Math.round((this.hero.x-this.viewLeft)*zoom),y=Math.round((this.hero.y-this.viewTop)*zoom);
    const pose=[x,y,this.viewLeft,this.viewTop,zoom,width,height,root.childElementCount].join(',');
    if(pose===this.signPose)return;
    this.signPose=pose;
    const player={left:x-10*zoom,right:x+10*zoom,top:y-22*zoom,bottom:y+3*zoom};
    const {left,right,leftY,rightY}=this.signExclusions;
    const bounds=root.getBoundingClientRect();
    for(const sign of root.querySelectorAll<HTMLElement>('.exit')){
      const box=sign.getBoundingClientRect();
      const [dx,dy]=sign.style.translate.split(' ').map(n=>Number.parseFloat(n)||0);
      const u=box.left-bounds.left-(dx||0),v=box.top-bounds.top-(dy||0);
      const onSide=sign.matches('.left,.right');
      const room={left:2,right:width-2,top:3,bottom:height-3};
      if(onSide){
        room.top=sign.matches('.left')?leftY:rightY;
        room.bottom-=30;
      }else if(v<Math.max(leftY,rightY)){
        room.left=left;room.right=width-right;
      }
      const gap=clearExit({left:u,right:u+box.width,top:v,bottom:v+box.height},player,room,onSide);
      const offset=gap.x||gap.y?gap.x+'px '+gap.y+'px':'';
      if(sign.style.translate!==offset)sign.style.translate=offset;
    }
  }
  private protectSign(label:HTMLSpanElement) {
    const {left,right,leftY,rightY}=this.signExclusions;
    const anchor=(Number(label.style.getPropertyValue('--object-y'))-this.viewTop/TILE)*this.tileSize;
    const room=this.cameras.main.width-left-right>136;
    const offsets=[room && anchor<leftY+72?left:4,room && anchor<rightY+72?right:4];
    for(const [i,prop] of ['--safe-left','--safe-right'].entries()) {
      const v=offsets[i]+'px';
      if(label.style.getPropertyValue(prop)!==v) label.style.setProperty(prop,v);
    }
  }
  private syncVale(s:World) {
    const v=s.whitebriar?.vale,player=s.player;
    if(!v) return;
    if(player.region===vale.id) for(const [id,lit] of [[vale.tree,v.call],[vale.north,v.air?.heard],[vale.south,v.brook?.heard]] as const) {
      const body=this.plants.get(id);
      if(body && lit && !body.texture.key.endsWith('/lit'))
        body.setTexture(this.texture('vale/'+id+'/lit',()=>valeProp(id,true)));
    }
    if(!v.call || (!v.bond && player.region!==vale.id)) return;
    const previous=this.lambTrack;
    const foes=localEncounters(s);
    const free=(p:Point)=>this.world.catalog.walkable(player.region,p) &&
      !this.shown?.places.some(o=>same(o,p)) && !foes.some(e=>e.hp && same(p,e));
    const moved=!previous || !same(player,previous) || !this.lambFoot || !free(this.lambFoot);
    const frame=moved?this.stride%4:1;
    const near=(dx:number,dy:number)=>({x:player.x+dx,y:player.y+dy});
    const trailing=previous && distance(player,previous)===1 && free(previous)?previous:undefined;
    // On a north/south trail leave the traveller's head and feet clear. The
    // lamb prefers the near side of the path and never lands on another actor.
    const side=(this.lambFoot?.x ?? player.x)<player.x?-1:1;
    const place=!moved && this.lambFoot?this.lambFoot:
      trailing && trailing.y===player.y?trailing:
      [near(side,0),near(-side,0)].find(free) ?? trailing ?? [near(0,1),near(0,-1)].find(free) ?? player;
    this.lambFoot=place;
    const left=place.x>player.x;
    const key=this.texture(['lamb',v.bell,frame,left].join('/'),()=>lamb(v.bell,frame,left));
    const x=tileX(place.x)+(place.x===player.x?side*8:0),y=feet(place.y)-1;
    if(!this.lamb) this.lamb=this.add.image(x,y,key).setOrigin(.5,1).setDepth(y);
    const sprite=this.lamb;
    if(moved) {
      this.tweens.killTweensOf(sprite);
      sprite.setTexture(key).setDepth(y);
      if(matchMedia('(prefers-reduced-motion: reduce)').matches || !previous || distance(previous,player)>1)
        sprite.setPosition(x,y);
      else this.tweens.addCounter({from:0,to:1,duration:118,
        onUpdate:(()=>{const ox=sprite.x,oy=sprite.y;return (t:Phaser.Tweens.Tween)=>{
          const k=t.getValue() ?? 0;
          sprite.setPosition(Math.round(ox+(x-ox)*k),Math.round(oy+(y-oy)*k-2*Math.sin(k*Math.PI)));
        };})()});
    } else if(sprite.texture.key.split('/')[1]!== (v.bell ?? '')) sprite.setTexture(key);
    this.lambTrack={x:player.x,y:player.y};
  }
  // Guests are walk-through so a reunion never seals a narrow path.
  // Keep both feet in the same tile, and restore the guest on the next step.
  private passVisitor(player:Point){
    const visitor=this.shown?.places.find(o=>o.visitor && same(o,player));
    if(this.passing && this.passing.id!==visitor?.id) {
      const body=this.plants.get(this.passing.id);
      if(body)body.x-=this.passing.offset;
      this.passing=undefined;
    }
    if(visitor && !this.passing) {
      const body=this.plants.get(visitor.id);
      if(body) {
        const side=player.x===(this.shown?.grid?.width ?? WIDTH)-1?-1:1;
        this.passing={id:visitor.id,offset:side*(TILE/2-1)};
        body.x=tileX(visitor.x)+this.passing.offset;
      }
    }
    return this.passing?.offset ?? 0;
  }
  private sync(moving: boolean, cues:readonly CombatPresentationEvent[] = []) {
    const s = this.world.state,
      p = s.player;
    const stay=p.region===white.village?s.whitebriar?.hearth:undefined;
    if (this.world.catalog.get(p.region) !== this.shown || stay?.night!==this.hungNight ||
      (this.daylight && this.trailStep!==(s.decisions?.[p.region]?.length??0) && firstLight(this.shown,s)!==this.daylight)) {
      this.showRegion();
      this.showCombat(cues);
      if(cues.length) this.ambient(Math.max(0,this.lastAmbient));
      return;
    }
    const xx = tileX(p.x)-this.passVisitor(p),
      yy = feet(p.y);
    if(cues.some(cue=>cue.kind==='attack' && cue.outcomes.some(outcome=>outcome.rescued))) {
      this.clearInput();
      this.tweens.killTweensOf(this.hero);
    }
    if (moving && (this.hero.x !== xx || this.hero.y !== yy)) {
      this.tweens.killTweensOf(this.hero);
      this.stride = this.modernArt ? (this.stride+1)%6 : this.stride===1?2:1;
      this.hero.setTexture(this.person(p.facing,this.stride,'walk')).setOrigin(.5,this.modernArt?25/32:1);
      this.tweens.add({
        targets: this.hero,
        x: xx,
        y: yy,
        duration: 112,
        ease: 'Linear',
        onComplete: () => this.hero.setTexture(this.person(this.world.state.player.facing, 0))
      });
    } else if (!this.tweens.isTweening(this.hero)) {
      this.hero.setPosition(xx, yy).setTexture(this.person(p.facing, 0));
    }
    this.hero.setDepth(yy + 0.1);
    this.hero.setAlpha(s.encounters.grace ? .7 : 1);
    this.syncVale(s);
    this.danger.clear();
    this.signals.clear();
    const strike=cues.find(e=>e.kind==='attack' && e.attackKind==='soldier_slash' && e.phase==='resolve');
    this.syncWhiteBattle(strike?.kind==='attack'?strike.sourceId:undefined);
    if(s.abilities?.brace) {
      const d=dirs[s.abilities.brace],guardX=xx+d.x*7,guardY=yy-8+d.y*7;
      this.signals.lineStyle(2,0xffe1a2,1).lineBetween(guardX-d.y*5,guardY-d.x*5,guardX+d.y*5,guardY+d.x*5);
    }
    this.showCombat(cues);
    const silhouettes:Point[]=[{x:xx,y:yy}];
    for(const o of this.shown!.places) {
      if(!this.shown!.episode?.site && distance(p,o)>4 && this.selected!==o.id) continue;
      const body=this.plants.get(o.id);
      if(body?.visible) silhouettes.push({x:body.x,y:body.y});
    }
    for(const e of localEncounters(s)) {
      const sprites=this.foes.get(e.id);
      if(!sprites) continue;
      const {body,drop}=sprites;
      const valley=p.region===vale.id && !e.hp && s.whitebriar?.vale;
      const perch=valley && (e.id===vale.ram && valley.air?.outcome==='quiet'?{x:13,y:4}:
        e.id===vale.moth && valley.brook?.outcome==='quiet'?{x:18,y:17}:undefined);
      if((e.hp || perch) && wildShape(e.behavior,e.name)) body.setTexture(this.wildSprite(e,0));
      const where=perch || e;
      body
        .setVisible(e.hp > 0 || !!perch)
        .setActive(e.hp > 0)
        .setPosition(tileX(where.x)+((perch || e.observation==='friendly') && same(p,where)?9:0), feet(where.y))
        .setDepth(feet(where.y)-Number(!!perch));
      if (body.input) body.input.enabled = e.hp>0;
      if(distance(e,p)<=range(e)+1 && (e.hp || e.observation==='trace' || e.drop)) {
        silhouettes.push({x:body.x,y:body.y});
      }
      drop.setVisible(!!e.drop);
      if(drop.input) drop.input.enabled=!!e.drop;
      if(e.drop) drop.setPosition(tileX(e.drop.x),feet(e.drop.y)).setDepth(feet(e.drop.y)-1);
      const trace=e.observation==='trace';
      if(trace) {
        const u=tileX(e.x),v=feet(e.y)-5;
        for(const j of [-1,1]) {
          const y=v+2*j,x=u+4*j;
          this.danger.fillStyle(0x492655).fillEllipse(x,y,8,6).fillStyle(0xffeda3).fillRect(x-2,y,4,2);
          for(const dx of [-2,0,2])this.danger.fillRect(x+dx,y-2,1,1);
        }
      }
      if(distance(p,e)<=range(e) || e.aim) for(const q of dangerTiles(e)) {
        if(!this.world.catalog.walkable(p.region,q)) continue;
        if(e.aim)silhouettes.push({x:tileX(q.x),y:feet(q.y)});
        const x=q.x*TILE+1,y=q.y*TILE+1,g=this.danger;
        const shock=e.guard?.kind==='shock',wing=e.behavior==='moth' && !trace,prints=e.guard?.kind==='prints';
        g.fillStyle(trace?0x6552c3:prints?0xa33740:wing?0x492655:shock?0x6c385f:0x9c483b,e.aim ? .78 : .23).fillRect(x,y,14,14);
        g.lineStyle(1,0xffe2ab,.9).strokeRect(x+1,y+1,12,12);
        if(e.aim) {
          if(prints) {
            g.fillStyle(0xffda76).fillRect(x+4,y+7,6,4).fillRect(x+5,y+6,4,1);
            for(const dx of [2,6,10])g.fillRect(x+dx,y+(dx===6?2:3),2,3);
          } else if(e.guard?.kind==='rush') {
            const {x:dx,y:dy}=dirs[face(e,e.aim)],cx=x+7,cy=y+7;
            g.lineStyle(2,0xffedbf);
            for(const sign of [-1,1]) g.lineBetween(cx-3*dx+sign*4*dy,cy-3*dy+sign*4*dx,cx+2*dx,cy+2*dy);
          } else if(wing) {
            g.lineStyle(1,0xffdf95).strokePoints([{x:x+7,y:y+2},{x:x+12,y:y+7},{x:x+7,y:y+12},{x:x+2,y:y+7}],true);
            g.fillStyle(0xffda76,1).fillRect(x+6,y+6,3,3);
          } else if(shock) g.strokeCircle(x+7,y+7,4.8).fillStyle(0xffdbf8,1).fillCircle(x+7,y+7,1.4);
          else {g.lineBetween(x+3,y+3,x+11,y+11);g.lineBetween(x+11,y+3,x+3,y+11);}
          const mark=this.signals,ex=tileX(e.x),ey=feet(e.y)-34;
          if(prints) {
            // Repeat the two beats above the fox even when a boot covers the print.
            if(!same(p,q)){
              mark.fillStyle(0x722438,.94).fillRect(x+1,y+1,12,12);
              mark.fillStyle(0xffda76,1).fillRect(x+4,y+7,6,4).fillRect(x+5,y+6,4,1);
              for(const dx of [2,6,10])mark.fillRect(x+dx,y+(dx===6?2:3),2,3);
            }
            mark.fillStyle(0x34232c,1).fillRect(ex-8,ey-4,17,9);
            for(const d of [-4,4]) {
              mark.fillStyle(d<0||e.guard?.ticks===1?0xffda76:0x775140).fillRect(ex+d-2,ey-1,5,4).fillRect(ex+d,ey-3,1,3);
            }
          } else if(trace) {
            // The hero can cover the floor cross. Repeat the blue X just
            // above the shoulder so the mark survives a crowded corner.
            const u=x+12,v=y-8;
            mark.fillStyle(0x331636).fillRect(u-5,v-5,11,11);
            mark.fillStyle(0x6552c3).fillRect(u-4,v-4,9,9);
            mark.lineStyle(2,0xffdf95,1).lineBetween(u-3,v-3,u+3,v+3).lineBetween(u+3,v-3,u-3,v+3);
          } else {
            mark.fillStyle(0x563c30).fillRect(ex-2,ey-2,5,11);
            mark.fillStyle(0xffe5a6).fillRect(ex,ey,1,4).fillRect(ex,ey+6,1,1);
          }
          for(const dx of [0,1]) for(const dy of [0,1]) {
            const cx=x-1+dx*15,cy=y-1+dy*15;
            mark.lineStyle(2,trace?0x492655:0x823b30,1).lineBetween(cx,cy,cx+(dx?-4:4),cy).lineBetween(cx,cy,cx,cy+(dy?-4:4));
            mark.lineStyle(1,trace?0xffeda3:0xffdfa0,1).lineBetween(cx,cy,cx+(dx?-4:4),cy).lineBetween(cx,cy,cx,cy+(dy?-4:4));
          }
        }
      }
      if(e.hp && e.guard?.recovery && e.behavior!=='moth') {
        const x=tileX(e.x),y=feet(e.y)-29;
        this.signals.fillStyle(0x531c37).fillRect(x-8,y-1,17,5);
        for(let k=0;k<e.guard.recovery;k++) this.signals.fillStyle(0xffda76).fillRect(x-7+k*5,y,4,3);
      }
    }
    this.markFooting();
    for(const tree of this.foreground) {
      const bounds=tree.getBounds();
      const covered=silhouettes.filter(at=>tree.depth>at.y && at.x>bounds.left-6 && at.x<bounds.right+6 &&
        at.y>bounds.top && at.y<bounds.bottom+18);
      if(!this.modernArt) {tree.setAlpha(covered.length ? .32 : 1);continue;}
      const old=this.windows.get(tree);
      const source=old && tree.texture.key===old.key ? old.source : tree.texture.key;
      if(!covered.length) {
        if(old && tree.texture.key===old.key) tree.setTexture(source);
        continue;
      }
      const feet=covered.map(at=>({x:Math.round(at.x-bounds.left),y:Math.round(at.y-bounds.top)}));
      const stamp=feet.map(p=>p.x+','+p.y).join('/');
      if(!old || old.source!==source) {
        const key=old?.key ?? 'cutaway/'+this.windows.size;
        if(old) this.textures.remove(old.key);
        const canvas=cutaway(this.sheet(source),tree.width,tree.height,feet);
        this.textures.addCanvas(key,canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
        this.windows.set(tree,{source,key,stamp,canvas});
        tree.setTexture(key);
      }else{
        if(stamp!==old.stamp) {
          cutaway(this.sheet(source),tree.width,tree.height,feet,old.canvas);
          (this.textures.get(old.key) as Phaser.Textures.CanvasTexture).refresh();
          old.stamp=stamp;
        }
        if(tree.texture.key!==old.key) tree.setTexture(old.key);
      }
    }
    if(this.shown?.episode && this.trailStep!==(s.decisions?.[p.region]?.length ?? 0)) {
      const {steps,node:activeNode}=episodeState(this.shown.episode,s.decisions?.[p.region]);
      this.tradeWinds.gardenWeather(this.shown.note,steps);
      this.tidePlayers.follow(steps,activeNode?.at);
      const rack=this.modernArt&&bareHooks(this.shown,steps);
      const hooks=rack&&this.plants.get(rack.id);
      if(hooks)this.toolFrame(hooks,this.texture('worked/bare-hooks',()=>clueArt('cauldron',true)));
      const visitor=trailGuest(this.shown,steps,activeNode?.at);
      if(visitor && this.guest?.target!==visitor.to.id) {
        const {from,to,kind}=visitor;
        const start=this.guest?.route.at(-1) ?? from;
        const path=trailRoute(this.world.catalog,this.shown,start,to);
        const route=path.length && distance(start,path[0])===1 && this.trailStep>=0?[start,...path]:[path.at(-1)??to];
        this.guest?.sprite.destroy();
        const sprite=this.add.image(0,0,this.texture('trail-guest/'+kind+'/0',()=>trailGuestArt(kind,0))).setOrigin(.5,1);
        this.guest={kind,target:to.id,sprite,route,elapsed:0};
        this.updateGuest(0);
      } else if(!visitor && this.guest) {
        this.guest.sprite.destroy();this.guest=undefined;
      }
      this.trailStep=steps.length;
      this.wheelTurning=!this.shown.episode.moments.some(n=>n.trial==='millrace') || steps.some(({node})=>node.trial==='millrace');
      for(const {node,choice} of steps) {
        const kind=fieldTrial(this.shown.episode,node);
        const tool=this.shown.places.find(o=>o.id.endsWith('/'+node.at));
        const sprite=tool && this.plants.get(tool.id);
        if(sprite && tool && kind){
          const skin=marineTrial(kind,tool.name);
          if(skin){
            this.toolFrame(sprite,this.texture('worked/shore/'+skin,()=>shoreProp(skin,true)));
            continue;
          }
        }
        if(!kind){
          if(this.modernArt && choice.label.includes('给窗框贴两道眉毛')){
            const window=this.shown.places.find(o=>shoreSign(o.name)==='screen');
            const frame=window&&this.plants.get(window.id);
            if(frame)this.toolFrame(frame,this.texture('worked/shore/brows',()=>shoreProp('screen',true,'brows')));
          }
          if(sprite && tool?.kind==='sign' && !tool.fixture && this.modernArt){
            if(shoreSign(tool.name)==='paper' && node.id==='lights'){
              const sig=choice.label.includes('掌纹')?'palm':choice.label.includes('画一条鱼')?'fish':'star';
              this.toolFrame(sprite,this.texture('worked/light/'+sig,()=>shoreProp('paper',true,sig)));
            }
            const shape=clueFor(tool.name);
            const changed=touchedClue(shape,{node,choice});
            if(changed)this.toolFrame(sprite,this.texture('worked/tide/'+changed.key,changed.draw));
            if(shape==='bluepot' && /盆盖扣得严严实实|盖住了盆口|(?:盆|盖子).{0,4}盖严/u.test(choice.outcome))
              this.toolFrame(sprite,this.texture('worked/covered-pot',()=>planter(true,true)));
            if(shape==='valve' && /重新闭好管口|阀门.{0,4}关紧|(?:黑布|盆).{0,5}不再添雪/u.test(choice.outcome))
              this.toolFrame(sprite,this.texture('worked/valve-down',()=>pipeValve(true)));
          }
          continue;
        }
        if(sprite && tool && chimes(kind,tool.name)){
          this.toolFrame(sprite,this.texture('worked/bell',()=>bellRack(undefined,true)));
        }else if(sprite && kind==='clockwork' && visitor?.kind==='woodbird') {
          this.worked.delete(sprite);
          this.toolFrame(sprite,this.texture('bench/empty',()=>watchBench(0,false,true)));
        } else if(sprite && !this.worked.has(sprite)) {
          this.worked.set(sprite,kind);
          this.toolFrame(sprite,this.texture('worked/'+kind+'/0',()=>workedTool(kind,0)));
        }
      }
    }
    const board=this.lampBoard;
    if(board && !this.worked.has(board.sprite)){
      const seed=this.shown.seed,moves=this.world.trialProgress(p.region,board.node);
      const {board:state}=beaconState(seed,moves);
      if(state!==board.state){
        this.toolFrame(board.sprite,this.texture('trial/beacon/'+state,()=>trialArt('beacon',seed,moves)));
        board.state=state;
      }
    }
    for (const o of this.world.catalog.get(p.region).places) {
      if (o.kind !== 'grain' && o.kind !== 'herb' && o.kind !== 'chest') continue;
      const spent = o.kind === 'chest' ? s.entities.chestOpened : s.entities.harvested.includes(o.id);
      this.plants
        .get(o.id)!
        .setTexture(this.placeSprite(o.kind, spent));
    }
    this.syncSky();
    this.refreshQuestMarkers();
    if(this.target?.kind==='map') {
      const problem=cues.some(cue=>cue.kind==='bell' || cue.kind==='alarm' || cue.kind==='attack')
        ? '遇到敌人，已停止自动行走。' : this.mapWalkProblem(this.world,this.target);
      if(problem) this.interruptMapWalk(problem);
    }
    const canvas = this.game.canvas;
    if(this.hover) this.hover=fieldTargets(this.world).find(t=>t.id===this.hover!.id);
    this.drawFocus();
    if(cues.length) this.ambient(Math.max(0,this.lastAmbient));
    canvas.setAttribute(
      'aria-label',
      this.world.catalog.get(p.region).name + '游戏地图，旅人位置 ' + p.x + '，' + p.y
    );
  }
  clearInput() {
    this.keys.clear();
    this.buffered=undefined;
    this.inputEpoch++;
    this.hover=undefined;
    const label=document.getElementById('field-label');if(label) label.hidden=true;
    this.interruptMapWalk('已停止自动行走。');
  }
  private cancelPath() {
    this.transit=undefined;
    this.path = [];
    this.target = undefined;
    this.destination?.clear();
  }
  private inputBlocked() {
    return this.ui.paused() || document.hidden || !document.hasFocus();
  }
  down(d: Direction,code:string=d) {
    if (this.inputBlocked() || this.keys.has(code)) return;
    this.selected=undefined;this.hover=undefined;
    this.keys.set(code,d);
    this.buffered=undefined;
    this.interruptMapWalk('已停止自动行走。');
    const now=performance.now();
    if(!this.stepping && now>=this.walkingUntil) this.step(d,now);
    else this.buffered={kind:'step',direction:d,region:this.world.state.player.region,expiresAt:now+inputWindow};
  }
  up(code:string) {
    this.keys.delete(code);
  }
  private step(d: Direction, now: number, expiresAt=Infinity) {
    if (this.stepping) return;
    this.stepping = true;
    this.walkingUntil = now + stepInterval;
    const epoch=this.inputEpoch,region=this.world.state.player.region;
    const mapWalk=this.target?.kind==='map' ? this.target : undefined;
    void this.world.perform(draft => {
      if(this.inputEpoch!==epoch || this.inputBlocked() || draft.state.player.region!==region || performance.now()>expiresAt) return false;
      if(mapWalk) {
        if(this.target!==mapWalk) return false;
        const problem=this.mapWalkProblem(draft,mapWalk);
        if(problem) return problem;
        return draft.stepNear(d);
      }
      return draft.step(d);
    }).then(moved => {
      if(mapWalk) {
        if(this.target===mapWalk && moved!==true) this.interruptMapWalk(
          typeof moved==='string' ? moved : '前面的路被挡住了，已停止自动行走。');
        return;
      }
      if (!moved) {
        const target=this.target;
        if(target?.kind==='enemy' && (closestFoe(this.world.state,target.id) ||
          whiteBattle(this.world.state)?.foes.some(e=>e.id===target.id && e.hp && distance(e,this.world.state.player)===1))) void this.attack(target.id);
        else this.cancelPath();
      }
    }).catch(this.writeError).finally(() => { this.stepping = false; });
  }
  private writeError = () => {
    this.clearInput();
    this.ui.failed();
    this.ui.toast('这次行动未能保存，请重试。');
  };
  private takeDrop(id:string) {
    void this.world.perform(draft => draft.takeDrop(id)).then(r => this.ui.toast(r.text)).catch(this.writeError);
  }
  walkToExit(exit: Exit) {
    this.navigate(exit, { kind: 'tile' });
  }
  walkToPlace(place: Place) {
    this.navigate(place, { kind: 'place', place });
  }
  walkToStar(index:number) {
    const sky=activeSky(this.world.state,this.world.catalog);
    if(sky && !sky.complete && sky.spots[index] && !this.ui.paused())
      this.navigate(sky.spots[index],{kind:'star',index});
  }
  walkToWater() {
    const c=this.world.catalog,pool=shoal(c,c.get(this.world.state.player.region));
    if(pool && !this.ui.paused())this.navigate(pool.at,{kind:'shoal'});
  }
  previewWalkNear(to:WalkDestination,targetId?:string):Point[]|undefined {
    const travel:MapWalk={kind:'map',to,targetId,regionId:this.world.state.player.region};
    if(this.mapWalkProblem(this.world,travel,false)) return;
    return this.pathNear(to,targetId,true);
  }
  walkOldRoad(destination:string) {
    const route=oldRoad(this.world.state,this.world.catalog,destination);
    if(!route){this.ui.toast('这条路已经变了，请重新查看地图。');return;}
    this.walkLeg(route);
  }
  private walkLeg(route:RoadLeg[]) {
    if(this.inputBlocked())return;
    const [leg]=route;
    if(this.world.state.player.region!==leg.from || !this.world.catalog.connections[leg.edge]){
      this.ui.toast('路口已经变了，停下来看看。');return;
    }
    this.walkNear(leg.marker,leg.person,undefined,route);
  }
  private async crossBorder(travel:MapWalk,route:RoadLeg[]) {
    const [leg,...rest]=route;
    this.transit=leg;
    try {
      const moved=await this.world.perform(draft=>{
        if(this.transit!==leg || this.inputBlocked() || this.mapWalkProblem(draft,travel))return false;
        return followBorder(draft,leg);
      });
      if(this.transit!==leg || this.inputBlocked())return;
      if(!moved) this.ui.toast('到了路口，接下来请亲自走。');
      else if(rest.length)this.walkLeg(rest);
      else this.ui.toast('沿旧路回到'+this.world.catalog.get(leg.to).name+'。');
    } catch { this.writeError(); }
    finally {if(this.transit===leg)this.transit=undefined;}
  }
  walkNear(to:WalkDestination,targetId?:string,goalId?:string,route?:RoadLeg[]) {
    const initialAction=goalId ? this.mapGoal(this.world,goalId)?.nextAction : undefined;
    const travel:MapWalk={kind:'map',to,targetId,goalId,initialAction,route,regionId:this.world.state.player.region};
    this.clearInput();
    const problem=this.mapWalkProblem(this.world,travel);
    const path=problem ? undefined : this.pathNear(to,targetId,true);
    if(!path) {
      this.ui.failed();
      this.ui.toast(problem ?? '从这里走不到目标附近。');
      return false;
    }
    this.follow(path,to,travel);
    return true;
  }
  private mapGoal(world:WorldStore,goalId:string) {
    const {state,catalog}=world;
    const goal=goals(state,catalog).find(goal=>goal.id===goalId);
    if(goal) return describeGoal(state,catalog,goal);
  }
  private mapWalkProblem(world:WorldStore,travel:MapWalk,considerCombat=true) {
    const {state,catalog}=world,p=state.player,{to,targetId,goalId,initialAction}=travel;
    if(p.region!==travel.regionId) return '已离开原来的地区，自动行走已停止。';
    if(considerCombat && (localEncounters(state).some(foe=>activeEncounter(foe) && (foe.aim || distance(foe,p)<=range(foe))) ||
      whiteBattle(state)?.foes.some(foe=>foe.hp && (foe.pose!=='idle' || distance(foe,p)<=6)))) {
      return '附近有敌人，已停止自动行走。';
    }
    if(to.kind==='exit') {
      const exit=catalog.get(p.region).exits.find(e=>same(e,to));
      const connection=exit && (catalog.walkedRoad(p.region,exit) ?? Object.values(catalog.connections).find(edge=>
        edge.ends.some((end,i)=>end.region===p.region && same(end.tile,exit) && edge.ends[1-i].region===exit.to)));
      if(!connection) return '这个出口现在走不通。';
      const lock=connectionLock(state,catalog,connection,p.region);
      if(lock) return lock;
    }
    if(targetId && !fieldTargets(world).some(target=>target.id===targetId && same(target.at,to))) {
      return '目标的位置变了，已停止自动行走。';
    }
    if(goalId) {
      const detail=this.mapGoal(world,goalId),marker=detail?.marker,action=detail?.nextAction;
      if(!marker || marker.kind!==to.kind || !same(marker,to) || marker.w!==to.w || marker.h!==to.h ||
        action?.actionKind!==initialAction?.actionKind || action?.state!==initialAction?.state ||
        action?.targetId!==initialAction?.targetId || action?.regionId!==initialAction?.regionId) {
        return '任务的下一步变了，已停止自动行走。';
      }
    }
  }
  private pathNear(to:WalkDestination,targetId?:string,avoidActions=false):Point[]|undefined {
    const {state,catalog}=this.world,p=state.player;
    const region=catalog.get(p.region);
    const place=targetId && catalog.locate(targetId)?.place;
    const avoid=[...region.exits,...[...localEncounters(state).filter(e=>e.observation!=='friendly'),...(whiteBattle(state)?.foes ?? [])].filter(foe=>foe.hp)];
    const nearby=(tile:Point)=>{
      if(region.exits.some(exit=>same(exit,tile))) return false;
      if(to.kind==='area') {
        const dx=Math.max(0,to.x-tile.x,tile.x-(to.x+(to.w ?? 1)-1));
        const dy=Math.max(0,to.y-tile.y,tile.y-(to.y+(to.h ?? 1)-1));
        return dx+dy<=1;
      }
      return place && same(place,to) ? inReach(tile,place) : distance(tile,to)===1;
    };
    const direct=catalog.route(p.region,p,nearby,avoid);
    if(!avoidActions || !direct) return direct ?? undefined;
    const actionTiles:Point[]=[];
    let route=direct;
    for(;;) {
      const trigger=route.find(tile=>!this.world.mapWalkCanPass(tile));
      if(!trigger) return route;
      actionTiles.push(trigger);
      const detour=catalog.route(p.region,p,nearby,[...avoid,...actionTiles]);
      if(!detour) return direct;
      route=detour;
    }
  }
  private interruptMapWalk(message:string) {
    const walking=this.target?.kind==='map';
    this.cancelPath();
    if(walking) this.ui.toast(message);
  }
  private navigate(to: Point, target: Target) {
    const s = this.world.state,
      avoid = [...localEncounters(s).filter(e=>e.observation!=='friendly'), ...(whiteBattle(s)?.foes ?? [])].filter(e=>e.hp>0);
    this.clearInput();
    const path = this.world.catalog.route(
      s.player.region,
      s.player,
      (p) => (target.kind === 'tile' ? same(p,to) : target.kind==='place'?inReach(p,target.place):target.kind==='drop'||target.kind==='star'?distance(p,to)<=1:distance(p,to)===1),
      target.kind==='star'?[...avoid,...this.world.catalog.get(s.player.region).exits]:avoid
    );
    if (!path) {
      this.ui.failed();
      const r=this.world.catalog.get(s.player.region),p=r.props.find(obj=>blocks(obj,to));
      const obstacle=p && (({oak:'树干',pine:'树干',lodge:'屋墙',cottage:'屋墙',rock:'岩石',fence:'篱笆'} as Record<string,string>)[p.kind] ?? '障碍物');
      const outside=to.x<0 || to.y<0 || to.x>=(r.grid?.width ?? WIDTH) || to.y>=(r.grid?.height ?? HEIGHT);
      this.ui.toast(outside?'这里在路界外，沿路口的指向走。':geometry(r,to.x,to.y)==='water'?'那一格是水面。找木桥、浅滩或另一岸的路。':
        obstacle?'这里被'+obstacle+'挡住了。':'从这一侧走不到，试试另一条路。');
      return;
    }
    this.follow(path,to,target);
  }
  private follow(path:Point[],to:Point,target:Target) {
    this.path = path;
    this.target = target;
    this.destination.lineStyle(1, 0xffe3a0, 0.9);
    this.destination.fillStyle(0xffe3a0,.88);
    for(const p of path.filter((_,i)=>i%2===0)) this.destination.fillRect(tileX(p.x)-1,tileX(p.y)-1,2,2);
    const x = tileX(to.x),
      y = feet(to.y) - 6;
    this.destination.strokePoints(
      [
        { x: x - 6, y },
        { x, y: y - 3 },
        { x: x + 6, y },
        { x, y: y + 3 }
      ],
      true
    );
    if (!path.length) this.arrive();
  }
  private arrive() {
    const t = this.target;
    this.cancelPath();
    if(t?.kind==='map') {
      const problem=this.mapWalkProblem(this.world,t);
      if(!problem && t.route?.length) void this.crossBorder(t,t.route);
      else this.ui.toast(problem ?? '已走到目标附近。');
    }
    else if (t?.kind === 'place' && inReach(this.world.state.player,t.place)) this.ui.interact(t.place);
    else if (t?.kind === 'enemy') {
      const s=this.world.state;
      const foe=localEncounters(s).find(e=>e.id===t.id) ?? whiteBattle(s)?.foes.find(e=>e.id===t.id);
      if(foe?.hp) {
        if(distance(s.player,foe)===1) void this.attack(foe.id);
        else this.navigate(foe,t);
      }
    } else if (t?.kind === 'drop') this.takeDrop(t.id);
    else if(t?.kind==='star')this.ui.touchStar(t.index);
    else if(t?.kind==='shoal')this.ui.observeWater();
  }
  gathered() {
    if (this.modernArt) this.gatherPose=this.time.now;
  }
  interact() {
    if (this.ui.paused() || this.field?.manual('help')) return;
    this.cancelPath();
    const target=this.focus().target;
    if(target?.kind==='drop') this.takeDrop(target.enemyId);
    else if(target?.kind==='enemy') void this.attack(target.enemyId,true);
    else if(target?.kind==='place') this.ui.interact(target.place);
    else if(target?.kind==='star')this.ui.touchStar(target.index);
    else if(target?.kind==='shoal')this.ui.observeWater();
    else {this.ui.failed();this.ui.toast('再走近一些，就能与人物或物品交互。');}
  }
  private attackTarget(state:World,id?:string) {
    const battle=whiteBattle(state);
    if(battle) {
      const foe=battle.foes.find(e=>e.hp && distance(e,state.player)===1 && (!id || id===e.id));
      return foe && {...foe,vulnerable:!foe.boss || wardenOpenForCounter(state.whitebriar!.boss)};
    }
    const foe=closestFoe(state,id);
    return foe && {...foe,vulnerable:encounterVulnerable(foe)};
  }
  async attack(id?:string,shortTap=false) {
    if(this.inputBlocked() || this.field?.manual('strike')) return;
    this.buffered=undefined;
    const focus=this.focus().target;
    const aimed=id ?? (focus?.kind==='enemy'?focus.enemyId:undefined);
    const state=this.world.state,p=state.player,target=this.attackTarget(state,aimed);
    const animal=target && state.encounters.members[target.id];
    if(animal?.observation) {
      this.cancelPath();
      if(animal.observation==='friendly') this.affection={id:animal.id,until:this.time.now+1600};
      this.ui.toast(observeAnimal(animal));
      return;
    }
    const now=performance.now();
    if(this.attackPending || now-this.swingAt<attackInterval) {
      if(shortTap && target?.vulnerable && (!state.whitebriar || state.whitebriar.sword))
        this.buffered={kind:'attack',targetId:target.id,at:{x:p.x,y:p.y},region:p.region,
          expiresAt:Math.max(now,this.swingAt+attackInterval)+inputWindow};
      return;
    }
    await this.swing(target?.id ?? aimed,now);
  }
  private validBufferedStrike(state:World,input:Extract<BufferedInput,{kind:'attack'}>,now:number) {
    return now<=input.expiresAt && state.player.region===input.region && same(state.player,input.at) &&
      (!state.whitebriar || state.whitebriar.sword) && this.attackTarget(state,input.targetId)?.vulnerable;
  }
  private async swing(id:string|undefined,now:number,input?:Extract<BufferedInput,{kind:'attack'}>) {
    this.cancelPath();
    this.swingAt=now;
    this.attackPending=true;
    const state=this.world.state,epoch=this.inputEpoch,region=state.player.region;
    const target=this.attackTarget(state,id);
    const closedWarden=target?.id===white.warden && !target.vulnerable;
    if(this.modernArt && (!state.whitebriar || state.whitebriar.sword))
      this.attackPose={direction:target ? face(state.player,target) : state.player.facing};
    const result = await this.world.perform(draft => {
      if(this.inputBlocked() || this.inputEpoch!==epoch || draft.state.player.region!==region) return;
      if(input && !this.validBufferedStrike(draft.state,input,performance.now())) return;
      if(closedWarden && draft.state.whitebriar && wardenOpenForCounter(draft.state.whitebriar.boss)) return;
      return draft.attack(id);
    }).catch(() => { this.writeError(); });
    this.attackPending=false;
    if(this.attackPose && this.attackPose.hitAt===undefined) {
      this.attackPose=undefined;
      this.hero.setTexture(this.person(this.world.state.player.facing,0));
    }
    if(result) this.ui.toast(result.text);
  }
  async useAbility() {
    if(this.ui.paused() || document.hidden || !document.hasFocus()) return;
    this.buffered=undefined;
    this.cancelPath();
    const direction=[...this.keys.values()].at(-1);
    const result=await this.world.perform(draft=>{
      if(!this.ui.paused() && !document.hidden && document.hasFocus()) return draft.useAbility(direction);
    }).catch(this.writeError);
    if(result) this.ui.toast(result.text);
  }
  private advanceInput(now:number) {
    const input=this.buffered;
    if(input && (now>input.expiresAt || this.world.state.player.region!==input.region)) this.buffered=undefined;
    const buffered=this.buffered;
    if(buffered?.kind==='attack' && !this.attackPending && now-this.swingAt>=attackInterval) {
      this.buffered=undefined;
      if(this.validBufferedStrike(this.world.state,buffered,now)) void this.swing(buffered.targetId,now,buffered);
    }
    if(this.stepping || now<this.walkingUntil) return;
    if(buffered?.kind==='step') {
      this.buffered=undefined;
      this.step(buffered.direction,now,buffered.expiresAt);
    } else if(this.keys.size) this.step([...this.keys.values()].at(-1)!,now);
    else if(this.path.length) {
      const next=this.path.shift()!;
      this.step(face(this.world.state.player,next),now);
    } else if(this.target) this.arrive();
  }
  private updateGuest(delta:number) {
    if(!this.guest)return;
    const g=this.guest,{sprite,kind,route}=g;
    const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches;
    g.elapsed+=delta;
    const k=quiet?route.length-1:Math.min(route.length-1,g.elapsed/245);
    const a=route[Math.floor(k)],b=route[Math.ceil(k)],f=k%1;
    const x=tileX(a.x+(b.x-a.x)*f),y=feet(a.y+(b.y-a.y)*f);
    const walking=k<route.length-1;
    if(a.x!==b.x)sprite.setFlipX(a.x>b.x);
    const frame=quiet?0:Math.floor(g.elapsed/(walking?88:286))%8;
    sprite.setTexture(this.texture('trail-guest/'+kind+'/'+frame,()=>trailGuestArt(kind,frame)));
    sprite.setPosition(Math.round(x),Math.round(y)).setDepth(y-.4);
    if(!walking){
      const target=this.plants.get(g.target);
      if(target && target.x!==x)sprite.setFlipX(target.x<x);
    }
  }
  update(now: number, delta: number) {
    if (!this.hero) return;
    this.frameMap();
    this.drawQuestEdge();
    const still=this.inputBlocked();
    this.updateResidents(now,still);
    if(!still)this.updateGuest(delta);
    this.weather.tick(delta,still);
    const lamp=this.world.state.whitebriar?.riverLight;
    if(lamp?.lit&&this.modernArt&&!this.attackPose&&this.gatherPose===undefined){
      const key='pack-light-'+lamp.tone;
      if(this.packLight?.texture.key!==key) {
        this.packLight?.destroy();
        this.packLight=this.add.image(0,0,this.texture(key,()=>beltLight(lamp.tone))).setOrigin(.5,1);
      }
      const side=this.world.state.player.facing==='right'?-1:1;
      this.packLight.setPosition(Math.round(this.hero.x)+side*6,Math.round(this.hero.y)-2)
        .setDepth(this.hero.depth+.05).setVisible(this.hero.visible);
    }else this.packLight?.setVisible(false);
    if(!still && !this.combatPaused) this.combatTime+=delta;
    if(this.combatPaused!==still) {
      this.combatPaused=still;
      if(still) this.tweens.pauseAll(); else this.tweens.resumeAll();
    }
    if(this.gatherPose!==undefined) {
      const frame=Math.floor((now-this.gatherPose)/120);
      if (frame<2) this.hero.setTexture(this.texture(sharedKey('player-actions',this.shown)+'/gather-' + frame, () =>
        adventureGather(this.adventureImage('player-actions'),frame))).setOrigin(.5,33/48);
      else {
        this.gatherPose=undefined;
        this.hero.setTexture(this.person(this.world.state.player.facing,0)).setOrigin(.5,25/32);
      }
    }
    if(!still && this.modernArt && this.attackPose) {
      const frame=this.attackPose.hitAt===undefined?0:1+Math.floor((this.combatTime-this.attackPose.hitAt)/52);
      if(frame<4) this.hero.setTexture(this.person(this.attackPose.direction,Math.max(0,frame),'attack')).setOrigin(.5,25/32);
      else {
        this.attackPose=undefined;
        this.hero.setTexture(this.person(this.world.state.player.facing,0));
      }
    }
    (this.field??=new FieldActivity(this,this.world,this.ui)).tick(delta,!still,now);
    this.ui.played(delta, !still);
    if (!still) {
      this.combatEffects.update(delta);
      while(this.combatMarks[0] && this.combatMarks[0].until<=this.combatTime)
        this.combatMarks.shift()?.object.destroy();
      if(this.hurtUntil && this.hurtUntil<=this.combatTime) {this.hurtUntil=0;this.hero.clearTint();}
      if(this.wardenHurtUntil && this.wardenHurtUntil<=this.combatTime) {
        this.wardenHurtUntil=0;
        this.whiteFoes.get(white.warden)?.clearTint();
      }
      this.advanceInput(performance.now());
      if (!this.enemyPending && this.combatTime >= this.enemyAt) {
        const due=this.enemyAt;
        let advanced=false;
        this.enemyPending=true;
        void this.world.perform(draft => {
          if(this.enemyAt!==due || this.ui.paused() || document.hidden || !document.hasFocus()) return;
          advanced=true;
          draft.enemyTurn();
        }).catch(this.writeError).finally(()=>{
          if(advanced && this.enemyAt===due) {
            this.enteringBattle=false;
            this.enemyAt=this.combatTime+combatInterval(currentPace());
          }
          this.enemyPending=false;
        });
      }
    }
    const frame = Math.floor(now / 160);
    if (frame !== this.lastAmbient && !still) {
      this.ambient(frame);
      this.lastAmbient = frame;
    }
    this.protectSilhouette();
  }
  private ambient(f: number) {
    const g = this.nature;
    g.clear();
    this.whiteAmbient(f);
    const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.tradeWinds.draw(f,motion);
    this.tidePlayers.draw(f,motion);
    if(this.sparkle && !this.attackPose && !this.gatherPose && !wardenEngaged(this.world.state) && this.hero.visible){
      for(let i=0;i<this.sparkle;i++){
        const t=motion?f/5+i*2.2:i*2.2;
        const x=Math.round(this.hero.x+10*Math.cos(t)),y=Math.round(this.hero.y-17+4*Math.sin(t));
        const arm=motion && (f+3*i)%8===0?2:1;
        g.fillStyle(i%2?0xffade0:0xffc45b).fillRect(x-arm,y,arm*2+1,1).fillRect(x,y-arm,1,arm*2+1);
        g.fillStyle(0xfff5da).fillRect(x,y,1,1);
      }
    }
    const light=this.homeLight??this.daylight??settingFor(this.shown!).light;
    const season=seasonHere(this.shown!);
    const stage=this.modernArt && playhouse(this.shown!);
    if(stage && stage.playing){
      for(let i=0;i<5;i++){
        const t=motion?(f+i*7)%19:9;
        if(t>14)continue;
        const x=tileX(stage.x)+(i-2)*19+Math.round(2*Math.sin(t/3+i)),y=feet(stage.y)-19-t;
        g.fillStyle(0x302336).fillRect(x-2,y-1,5,4).fillRect(x+1,y-6,2,6);
        g.fillStyle(i%2?0xffda76:0xc2e4d1).fillRect(x-1,y,3,2).fillRect(x+1,y-5,1,5).fillRect(x+2,y-5,2,2);
      }
    }
    if(motion && this.shown!.grid && this.modernArt && settingFor(this.shown!).kind==='oasis'){
      const {width,height}=this.shown!.grid;
      for(let i=0;i<17;i++){
        const k=(f+i*5)%31;
        if(k>19)continue;
        const x=(i*113+f*4)%(width*TILE),y=(i*89+Math.floor(f/24)*37)%(height*TILE);
        const span=9-Math.abs(k-10);
        if(span>=2){
          g.fillStyle(light==='moon'?0x77b8b3:0xffedbf,.6).fillRect(x,y,span,1);
          if(i%2)g.fillRect(x+5,y+2,2,1);
        }
      }
    }
    if(season && motion && this.shown!.grid && this.modernArt){
      const {width,height}=this.shown!.grid;
      const count=season==='snow'?105:33;
      for(let i=0;i<count;i++) {
        const k=(i*13+f)%(height*TILE),x=(i*171+Math.round(Math.sin(k*.07+i)*5)+9)%(width*TILE);
        const n=(f+i)%9;
        g.fillStyle(driftingColor(season,i),1).fillRect(x,k,season==='snow'||n<2?1:2,1);
        if(season!=='snow' && n>3)g.fillStyle(season==='blossom'?0xb97a88:0xb67257).fillRect(x+(n<6?0:1),k-1,1,1);
      }
    }
    const player=this.world.state.player,spot=findSpot(this.world.state,this.shown!);
    if(spot && distance(spot,player)<=6) {
      const x=tileX(spot.x)+9,y=feet(spot.y)-14-(motion?f%4:0);
      g.fillStyle(0x531c37).fillRect(x-2,y-4,5,9).fillRect(x-4,y-2,9,5);
      g.fillStyle(0xffac43).fillRect(x,y-3,1,7).fillRect(x-3,y,7,1);
      g.fillStyle(0xfff5da).fillRect(x-1,y-1,3,3);
    }
    if(player.region===vale.id) {
      const v=this.world.state.whitebriar!.vale!;
      if(v.air?.outcome==='quiet') for(let i=0;i<8;i++) {
        const drop=motion?(i*13+f)%27:i*3;
        const x=tileX(13)+(i*19)%31-16+Math.round(Math.sin(drop*.29)*4);
        g.fillStyle(i%3?0xffdeba:0xfff5da).fillRect(x,feet(4)-32+drop,2,1);
      }
      for(let i=0;i<34;i++) {
        const t=motion?f:0,x=32+(i*151+Math.round(Math.sin(t/7+i)*4))%527,y=49+(i*73+Math.round(Math.cos(t/8+i)*3))%310;
        if((t+3*i)%20<13) g.fillStyle(i%3?0xffda76:0x9dd6ce).fillRect(x,y,1+i%2,1);
      }
    }
    for(const [sprite,kind] of this.worked) {
      const tick=motion?f%fieldFrames:0;
      this.toolFrame(sprite,this.texture('worked/'+kind+'/'+tick,()=>workedTool(kind,tick)));
    }
    if(this.waterwheel && this.wheelTurning) {
      const {x,y}=this.waterwheel,spin=motion?f%10:0;
      this.waterwheel.setTexture(this.texture('waterwheel-'+spin,()=>wheel(spin)));
      for(let i=0;i<7;i++) {
        const k=((motion?f:0)+i*5)%14,u=x-14+(i*9)%28;
        const v=y-3-Math.round(Math.sin(Math.PI*k/14)*(2+i%4));
        g.fillStyle(i%3===1?0xfff5da:0x9dd6ce).fillRect(u+Math.floor(k/3),v,2,1);
        if(k<6)g.fillStyle(0x69bfc2).fillRect(u-k,y+i%4-1,4+k,1);
      }
    }
    for(const {sprite,berth} of this.skiffs) sprite.y=berth+Number(motion && (f+sprite.x)%13<6);
    for(const [i,lamp] of this.lamplight.entries()) {
      const pulse=motion?(f+3*i)%7:0;
      g.fillStyle(0xffda76).fillRect(lamp.x-1,lamp.y-1,2,3);
      if(motion && pulse<5) g.fillStyle(0xf6b44f).fillRect(lamp.x+4+Math.round(Math.sin(i+f)*2),lamp.y+1-pulse,1,1);
    }
    if(this.modernArt && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const s=this.world.state;
      for(const foe of localEncounters(s)) {
        const body=this.foes.get(foe.id)?.body;
        if(!body?.visible) continue;
        if(!foe.hp && foe.regionId!==vale.id) continue;
        if(wildShape(foe.behavior,foe.name)) {body.setTexture(this.wildSprite(foe,f));continue;}
        const armored=foe.behavior!=='pursue';
        body.setTexture(this.creature(armored,!armored && distance(foe,s.player)<=2,
          armored ? [0,2,4][f%3] : f%8,armored ? face(foe,foe.aim ?? s.player) : 'down'));
      }
    }
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) this.water.forEach((p, i) => {
      const phase = (f + i * 7) % 23;
      if (phase > 10) return;
      g.fillStyle(light==='moon'||light==='grotto'?(phase<3?0x407787:0x59909b):phase < 3 ? 0x69bfc2 : 0x9dd6ce);
      g.fillRect(Math.round(p.x + phase / 3), Math.round(p.y), Math.min(phase + 1, 5), 1);
      if (phase > 5) g.fillRect(Math.round(p.x + 2), Math.round(p.y) + 1, 2, 1);
    });
    const pool=this.shown && this.world.state.whitebriar && shoal(this.world.catalog,this.shown);
    if(pool) {
      const {at}=pool,q=motion?f%18:7,face=motion&&f%36>=18?-1:1;
      const x=tileX(at.x),y=at.y*TILE+9,hop=Math.max(0,6-Math.abs(q-7));
      const u=x+face*Math.round((q-8)/3),v=y-hop;
      g.fillStyle(0x143952).fillRect(x-4,y+1,9,2);
      g.fillStyle(0x88e4dd).fillRect(x-6,y,3,1).fillRect(x+4,y,3,1).fillRect(x-4,y+3,8,1);
      g.fillStyle(0xfffcda).fillRect(x-2,y+4,4,1).fillRect(x-6,y-1,1,1);
      g.fillStyle(0x59333c).fillRect(u-3,v-2,6,4).fillRect(u-4*face,v-2,1,4);
      g.fillStyle(0xffb644).fillRect(u-2,v-2,4,3).fillRect(u-4*face,v-2,1,2);
      g.fillStyle(0xfff8dc).fillRect(u-2,v+1,4,1).fillRect(u+5,v-3,1,1);
      g.fillStyle(0x382536).fillRect(u+face,v-1,1,1);
    }
    if(this.shown?.id==='whitebriar' && motion) {
      const chimney=villageYard.find(item=>item.kind==='inn')!;
      for(let i=0;i<3;i++) {
        const rise=(f+i*9)%27;
        const x=tileX(chimney.x)+16+Math.floor((rise+Math.sin((rise+i)/3)*5)/3),y=feet(chimney.y)-96-rise;
        g.fillStyle(0xffedbf,.46-rise*.014).fillRect(x,y,3+Math.floor(rise/4),2);
        if(rise>3) g.fillStyle(0xffffda,.29-rise*.01).fillRect(x+2,y-2,2+Math.floor(rise/5),2);
      }
    }
    if (this.shown?.id === 'town' && motion) {
      for (const building of this.shown.props.filter(prop => prop.kind === 'lodge')) {
        for (let i = 0; i < 3; i++) {
          const phase = (f + i * 7) % 22,
            xx = tileX(building.x) + 20 + Math.floor(Math.sin((phase + i) / 4) * 2 + phase / 5),
            yy = feet(building.y) - 73 - phase;
          g.fillStyle(0xede5c8, 0.38 - phase * 0.013);
          g.fillRect(xx, yy, 3 + Math.floor(phase / 6), 2);
        }
      }
    }
    for(const e of localEncounters(this.world.state)) {
      const body=this.foes.get(e.id)?.body;
      if(!body?.visible) continue;
      const maxHp=encounterHealth(e);
      if(e.observation==='friendly' && this.affection?.id===e.id && this.affection.until>this.time.now) {
        const x=body.x-3,y=body.y-28-(motion?Math.floor((1600-this.affection.until+this.time.now)/180):0);
        g.fillStyle(0x623445).fillRect(x-1,y,9,4).fillRect(x+1,y+4,5,2).fillRect(x+3,y+6,1,1);
        g.fillStyle(0xff887e).fillRect(x+1,y,2,5).fillRect(x+4,y,2,5).fillRect(x,y+1,7,2).fillRect(x+3,y+3,1,3);
        g.fillStyle(0xffebac).fillRect(x+1,y+1,1,1);
      }
      if (e.hp > 0 && e.hp < maxHp) {
        const x = tileX(e.x) - 6,
          y = feet(e.y) - 24;
        g.fillStyle(0x4b2332);
        g.fillRect(x, y, 12, 2);
        g.fillStyle(0xe7ac68);
        g.fillRect(x, y, Math.ceil(12 * e.hp / maxHp), 2);
      }
    }
  }
}
