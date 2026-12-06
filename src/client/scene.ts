import {CombatEffects} from './combat-effects';
import {combatBeatId,wardenSecondPhase,white,type CombatPresentationEvent} from '../contracts/whitebriar';
import Phaser from 'phaser';
import { blocks,dirs,distance, geometry, HEIGHT, inReach, same, TILE, WIDTH } from '../../content/seed/regions';
import type { Direction, Exit, Place, Point, Region } from '../../content/seed/regions';
import { textureKey } from '../contracts/content';
import { face, WorldStore, type World } from '../world/store';
import {closestFoe,dangerTiles,encounterHealth,encounterVulnerable,localEncounters,range} from '../world/encounters';
import {deriveQuestMarkers, describeGoal, goals, type NextActionView, type QuestMarker} from '../world/goals';
import {connectionLock, type MapMarker} from '../world/navigation';
import { creatureArt, placeArt } from './characters';
import {personSkin} from '../../content/seed/people';
import { riverArt } from './river-art';
import { propArt } from './scenery';
import { terrainArt } from './terrain-art';
import { Pixels, random } from './pixels';
import {breadPlacement,canDiscussBread,canPullWardenBell,villageClear,wardenEngaged,wardenOpenForCounter,whiteBattle} from '../world/whitebriar';
import {breadAtInn,breadDisplay,gateArt, guardian, isWhiteMap, isWhitePerson, loadedBreadCrate, packDonkey, whitePlace, whiteScenery, whiteTerrain} from './white-art';
import {packSaddleLoads} from '../world/pack-saddle';
import {fieldTargets,nearbyTargets,type FieldTarget} from './targets';
import {siteInteraction} from '../world/episodes';
import {passGateTile,passLedges,villageYard} from '../../content/seed/white-maps';
import {peopleSheetUrl, propsSheetUrl, villageFrame, villagePerson, villagePlace, villageProp, villageSheetUrl, type VillagePerson, type VillageSprite} from './village-sprites';
import {legacyVillageGround, legacyVillageGroundKey, villageGround} from './village-ground';
import {sharedKey} from './presentation';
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
};
type Target = { kind: 'place'; place: Place } | { kind: 'enemy' | 'drop'; id:string } | { kind: 'tile' } | MapWalk;
type BufferedInput = {region:string;expiresAt:number} & (
  {kind:'step';direction:Direction} | {kind:'attack';at:Point;targetId:string}
);
type FeaturedActor = {
  place:Place; skin:Exclude<VillagePerson,'hero'>; body:Phaser.GameObjects.Image;
  sheet:string; bundle:CharacterBundle; gestureAt?:number;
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
  played: (delta: number, playing: boolean) => void;
  interact: (o: Place) => void;
  toast: (text: string) => void;
  failed:()=>void;
  entered: () => void;
};
export const tileX = (x: number) => (x + 0.5) * TILE;
export const feet = (y: number) => (y + 0.5) * TILE + 8;

export class WorldScene extends Phaser.Scene {
  private shown?: Region;
  private hero!: Phaser.GameObjects.Image;
  private foes=new Map<string,{body:Phaser.GameObjects.Image;drop:Phaser.GameObjects.Image}>();
  private whiteFoes=new Map<string,Phaser.GameObjects.Image>();
  private whiteFlags: Phaser.GameObjects.Image[] = [];
  private chickens: Phaser.GameObjects.Image[] = [];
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
  private foreground:Phaser.GameObjects.Image[]=[];
  private questMarks!:Phaser.GameObjects.Graphics;
  private questLayer!:HTMLDivElement;
  private questLabels=new Map<string,HTMLSpanElement>();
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
  private readonly keys = new Map<string,Direction>();
  private buffered?: BufferedInput;
  private inputEpoch=0;
  private path: Point[] = [];
  private target?: Target;
  private walkingUntil = 0;
  private stepping = false;
  private swingAt = -1000;
  private attackPending=false;
  private enemyAt = 0;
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
    const key=source+'/'+skin+'/'+expression;
    let url=this.portraitCache.get(key);
    if (!url) {
      const image=this.sheet(source);
      url=(skin==='hero' ? cut(image,[8,5,16,16]) : adventurePortrait(image,skin,bundle,expression)).toDataURL();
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
        // These atlas cells have one pose. Move the drawing one pixel without moving its interaction tile.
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
    if (!this.textures.exists(key))
      this.textures.addCanvas(key, draw())!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    return key;
  }
  private person(direction: Direction, frame: number, action: 'idle' | 'walk' | 'attack' = frame ? 'walk' : 'idle') {
    if (this.modernArt) return this.texture(sharedKey('player',this.shown) + '/hero-' + action + direction + frame, () =>
      adventurePlayer(this.adventureImage('player'), direction, action, frame));
    return this.texture('hero-' + direction + frame, () => villagePerson(this.sheet('village-people'), 'hero', direction, frame));
  }
  preload() {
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
    this.questLayer=document.createElement('div');
    this.questLayer.id='quest-labels';
    this.game.canvas.parentElement!.append(this.questLayer);
    this.edgeLabel=document.createElement('span');
    this.edgeLabel.className='quest-edge-label';
    this.edgeLabel.hidden=true;
    this.questLayer.append(this.edgeLabel);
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
    // A sprite can cover neighboring tiles. During the fight keep clear ground clickable.
    if(exact || wardenEngaged(state) && this.world.catalog.walkable(state.player.region,p)) return exact;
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
    const x=target.at.x*TILE+1,y=target.at.y*TILE+2;
    this.focusMark.lineStyle(1,0xffdd88,.95);
    for(const dx of [0,1]) for(const dy of [0,1]) {
      const cx=x+dx*13,cy=y+dy*12;
      this.focusMark.lineBetween(cx,cy,cx+(dx?-4:4),cy).lineBetween(cx,cy,cx,cy+(dy?-3:3));
    }
    if(!label.hidden) {
      const action=target.kind==='place' && siteInteraction(this.world.state,this.world.catalog,target.place);
      label.textContent=action ? action.verb+' · '+target.name : target.name;
      label.style.setProperty('--object-x',String(target.at.x+.5));label.style.setProperty('--object-y',String(target.at.y-.65));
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
    if (crossing) this.clearInput();
    this.tweens.killAll();
    this.combatEffects.clear();
    this.combatMarks=[];
    this.hurtUntil=0;
    this.wardenHurtUntil=0;
    this.children.removeAll(true);
    if(this.shown?.contentHash && this.shown.contentHash!==r.contentHash) {
      const prior=textureKey(this.shown.contentHash,'terrain');
      if(this.textures.exists(prior)) this.textures.remove(prior);
    }
    if (this.changedSurface) {
      this.textures.remove(this.changedSurface);
      this.changedSurface = undefined;
    }
    this.plants.clear();
    this.featured.clear();
    this.foes.clear();
    this.whiteFoes.clear();
    this.soldierMotion.clear();
    this.attackPose=undefined;
    this.gatherPose=undefined;
    this.whiteFlags=[];
    this.chickens=[];
    this.breadBasket=undefined;
    this.breadCrate=undefined;
    this.whiteGate=undefined;
    this.foreground=[];
    this.shown = r;
    const width = r.grid?.width ?? WIDTH,
      height = r.grid?.height ?? HEIGHT;
    this.cameras.main.setOrigin(0, 0);
    const pass=r.id===white.pass;
    this.surroundings=this.add.tileSprite(0,0,1,1,this.texture(pass?'banner-stone-edge':'woodland-edge',()=>{
      const pixels=new Pixels(96,80),rng=random(119);
      pixels.rect(0,0,96,80,pass?'#3b4b52':'#428047');
      for(let i=0;i<115;i++) {
        const x=Math.floor(rng()*96),y=Math.floor(rng()*80);
        pixels.oval(x,y,3,2,pass?'#45555c':'#516e52');
        pixels.rect(x-1,y-1,2,1,pass?'#566669':i%3?'#648163':'#75916c');
      }
      return pixels.canvas;
    })).setOrigin(0).setDepth(-1100);
    const landscape = () => r.grid ? (this.modernArt ? villageGround(r, this.sheet(sharedKey('ground', r))) :
      legacyVillageGround(r, this.sheet(legacyVillageGroundKey))) : terrainArt(r);
    this.add
      .image(
        0,
        0,
        r.id === 'whitebriar'
          ? this.texture('white-village-meadow', landscape)
          : isWhiteMap(r.id)
          ? this.texture('white-land-' + r.id, () => this.modernArt ? passCliffs(landscape(), this.adventureImage, r) : whiteTerrain(r))
          : r.terrainRevision
          ? this.texture(this.changedSurface = 'changed-' + r.id, landscape)
          : r.contentHash
          ? this.texture(textureKey(r.contentHash, 'terrain'), landscape)
          : this.texture('land-' + (r.surfaceKey ?? r.id), landscape)
      )
      .setOrigin(0)
      .setDepth(-1000);
    if (isWhiteMap(r.id)) this.paintWhiteScenery(r.id);
    for (const item of r.decorations ?? []) {
      this.add
        .image(tileX(item.x), feet(item.y), textureKey(r.contentHash!, item.asset))
        .setOrigin(0.5, 1)
        .setDepth(feet(item.y) - 0.5);
    }
    for (const prop of r.props) {
      const variant = this.modernArt ? prop.variant % adventureVariants(prop.kind) : prop.variant;
      const images = propImageIds(prop.kind, variant);
      const scope = !this.modernArt ? '' : (images.length ? images.map(id=>sharedKey(id,r)).join('/') : 'adventure')+'/';
      const key = this.texture(scope + 'prop-' + prop.kind + variant, () =>
        this.modernArt ? adventureProp(this.adventureImage, prop.kind, variant) :
        villageProp(this.sheet('village-sheet'), this.sheet('village-props'), prop.kind, variant) ?? propArt(prop.kind, variant));
      const floor = ['garden', 'dock', 'boat', 'verge'].includes(prop.kind);
      const painted=this.add
        .image(tileX(prop.x), feet(prop.y), key)
        .setOrigin(0.5, 1)
        .setDepth(floor ? -100 : feet(prop.y) - 1);
      if(!floor && painted.height>TILE) this.foreground.push(painted);
    }
    for (const o of r.places) {
      const flow=s.waterDay?.allocation ?? 'undecided';
      const white = isWhiteMap(r.id) && o.id.startsWith('seed/white/') ? o.id.split('/').at(-1) : undefined;
      const whitePerson = white && isWhitePerson(white) ? white : undefined;
      const skin = whitePerson ?? (!o.sprite ? personSkin(o) : undefined);
      const bundle=skin && this.residentBundle(skin,o);
      const sheet=bundle && this.residentSheet(bundle,o);
      const fixture=o.fixture;
      const texture = fixture ? this.texture(sharedKey(fixtureSheet,r)+'/'+fixture.kind+'/'+fixture.state,
        ()=>cut(this.adventureImage(fixtureSheet),fixtureFrame(fixture))) :
        o.propView ? this.objectTexture(o.propView) :
        white === 'bread-sack' ? this.villageSprite('empty-sack') :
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
      if(skin && sheet && bundle)
        this.featured.set(o.id,{place:o,skin,body:sprite,sheet,bundle});
    }
    this.danger=this.add.graphics().setDepth(5);
    this.signals=this.add.graphics().setDepth(870);
    this.focusMark=this.add.graphics().setDepth(869);
    for(const foe of localEncounters(s)) {
      const armored=foe.behavior!=='pursue';
      const body = this.add
        .image(0, 0, this.modernArt ? this.creature(armored, false, 0) :
          this.texture('foe-'+foe.behavior,()=>creatureArt(armored)))
        .setOrigin(0.5, this.modernArt && armored ? 25 / 32 : 1)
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
      if (geometry(r, x - 0.5, y - 0.5) === 'water') this.water.push({ x: x * TILE, y: y * TILE });
    }
    if(crossing) this.enemyAt = this.combatTime + 1400;
    this.lastAmbient = -1;
    this.sync(false);
    this.frameMap();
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
        const piece = place(this.villageSprite(kind), x, y);
        if (kind === 'beds') piece.setDepth(-1);
        else if (piece.height > TILE) this.foreground.push(piece);
      }
      this.chickens = [place(this.villageSprite('chicken'),18.4,15.6), place(this.villageSprite('chicken'),20.5,16.1)];
      this.breadBasket = place(this.texture('white-bread-inn',()=>breadAtInn(false)),5.6,10.3).setVisible(false);
      const wagon = this.shown!.places.find(p=>p.id==='seed/white/wagon')!;
      this.breadCrate = this.add.image(tileX(wagon.x)-12, feet(wagon.y)-11, this.texture('white-freight-crate',loadedBreadCrate))
        .setOrigin(.5,1).setDepth(feet(wagon.y)+.1).setVisible(false);
      return;
    }
    for (const [x,y] of [[9,9.8],[21,6.8],[21.2,16.2]])
      this.whiteFlags.push(this.add.image(tileX(x),feet(y),this.texture('white-flag',whiteScenery.flag))
        .setOrigin(.5,1).setDepth(feet(y)-1));
    this.whiteGate=this.add.image(tileX(23),feet(12)+12,this.texture('white-gate-closed',()=>gateArt(false)))
      .setOrigin(.5,1).setDepth(feet(12)+11);
    this.foreground.push(this.whiteGate);
  }
  private syncWhiteBattle(strikingSoldier?: string) {
    const state=this.world.state, battle=whiteBattle(state);
    if(!battle) return;
    if(this.whiteGate) this.whiteGate.setTexture(this.texture('white-gate-'+battle.gateOpen,()=>gateArt(battle.gateOpen)));
    this.plants.get('seed/white/gate')?.setVisible(battle.gateOpen);
    const intro=state.whitebriar;
    if(intro) {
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
      const key=enemy.boss ? this.texture(['white-armor',enemy.boss,enemy.pose,phase,facing].join('-'),
        ()=>guardian(true,enemy.pose,phase,0,facing)) : hit ? this.soldier('attack',3,left) : this.soldier('idle',0,left);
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
      this.signals.lineStyle(1,edge,.97).strokeRect(x+.5,y+.5,TILE-1,TILE-1);
      if(shock) this.signals.strokeCircle(x+8,y+8,5).fillStyle(0xffdbf8,1).fillCircle(x+8,y+8,1.5);
      else this.signals.lineBetween(x+4,y+4,x+12,y+12).lineBetween(x+12,y+4,x+4,y+12);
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
        if(event.attackKind==='landing_shock' && event.impactTile) {
          fx.play('arcane-cast',tileX(event.impactTile.x),feet(event.impactTile.y)-3,870,{speed:.75,scale:.65});
        } else if(event.attackKind==='soldier_slash') {
          fx.play('attack-glint',x,y-23,y+1,{speed:.75,scale:.55});
        } else fx.play('attack-glint',x+(event.facing==='left'?-18:18),y-55,y+1,{speed:.75,scale:.75});
        continue;
      }
      if(event.attackKind==='player_slash') {
        this.attackPose={direction:event.facing,hitAt:this.combatTime};
        if(this.modernArt) this.hero.setTexture(this.person(event.facing,1,'attack')).setOrigin(.5,25/32);
        fx.play('dagger-slash',x,y-10,y+2,{angle,from:2,speed:1.75,scale:.8});
        const trail=[-.62,0,.62].map(offset=>({x:x+Math.round(Math.cos(angle+offset)*14),
          y:y-9+Math.round(Math.sin(angle+offset)*14)}));
        this.combatMark().lineStyle(1,0xe8dcc4,.9).strokePoints(trail);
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
    if(this.shown.id==='whitebriar') {
      const alarm = state.whitebriar?.alarm && state.whitebriar.soldiers.some(s=>s.hp>0);
      this.chickens.forEach((bird,i)=>{
        const phase = reduced ? 0 : (frame+i*17)%48;
        const offset = Math.round(Math.min(phase,48-phase)/3);
        const x = tileX(alarm?19:18.4+2.1*i) + (alarm?i*5:offset*(i?1:-1));
        const y = feet(alarm?16.9:15.6+.5*i);
        bird.setPosition(Math.round(x),Math.round(y)).setDepth(y-.5)
          .setTexture(this.villageSprite('chicken',phase%8<2?1:0)).setFlipX((phase<24)!==!!i);
      });
      if (!reduced) {
        const age=frame%16;
        g.fillStyle(0xf3e5c6,.48*(1-age/16)).fillRect(150+Math.round(age/4),81-age,2+Math.floor(age/6),2);
      }
    }
    if(!reduced) for(const flag of this.whiteFlags) {
      const kind=frame%8<3?'flagWave':'flag';
      flag.setTexture(this.texture('white-'+kind,whiteScenery[kind]));
    }
    const untilTurn=this.enemyAt-this.combatTime;
    const nextSoldier=this.shown.id==='whitebriar' && state.whitebriar?.sword && untilTurn>0 && untilTurn<=320 ?
      battle?.foes.find(enemy=>!enemy.boss && distance(enemy,state.player)<=6) : undefined;
    const telegraph=nextSoldier && distance(nextSoldier,state.player)===1 ? nextSoldier.id : undefined;
    for(const enemy of battle?.foes ?? []) {
      const body=this.whiteFoes.get(enemy.id);
      if(!body || !enemy.hp) continue;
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
      const x=tileX(enemy.x), y=feet(enemy.y)-(enemy.boss?body.height+3:24);
      const width=enemy.boss?34:13, left=Math.round(x-width/2);
      g.fillStyle(0x232935);g.fillRect(left-1,y-1,width+2,4);
      g.fillStyle(enemy.pose==='stunned'?0xbad4b4:0xe49576);g.fillRect(left,y,Math.ceil(width*enemy.hp/enemy.maxHp),2);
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
    const preferredZoom=camera.width>=1700 && camera.height>=900?4:camera.width<960 || camera.height<620 || compactPass?2:3;
    const state=this.world.state,player=state.player;
    const boss=wardenEngaged(state)?this.whiteFoes.get(white.warden)?.getBounds():undefined;
    const north=passLedges.north*TILE, south=(passLedges.south+1)*TILE;
    // Size the fight for both cliff edges and the way back to the west entrance.
    // Warnings and movement may pan the view, but only the viewport sets its scale.
    const zoom=boss?Math.max(1,Math.min(preferredZoom,Math.floor(camera.width/((passGateTile.x+1)*TILE)),
      Math.floor(camera.height/(south-north+TILE)))):preferredZoom;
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
    const x=keep(this.hero.x,viewW,width,arena?.left,arena?.right),y=keep(this.hero.y-8,viewH,height,arena?.top,arena?.bottom);
    if(this.surroundings.width!==Math.ceil(viewW)+2 || this.surroundings.height!==Math.ceil(viewH)+2)
      this.surroundings.setSize(Math.ceil(viewW)+2,Math.ceil(viewH)+2);
    this.surroundings.setPosition(x-1,y-1).setTilePosition(x-1,y-1);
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
  private refreshQuestMarkers() {
    const {state,catalog}=this.world;
    this.questMarkers=deriveQuestMarkers(state,catalog).filter(mark=>mark.regionId===state.player.region);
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
    this.edgeRoute=undefined;
    for(const [key, group] of groups) {
      const tracked=group.find(mark=>mark.kind==='tracked');
      const open=group.filter(mark=>mark.kind!=='tracked').sort((a,b)=>
        Number(b.kind==='turn_in')-Number(a.kind==='turn_in') || b.priority-a.priority);
      const icon=tracked ?? open[0];
      const {marker}=icon,targetId=markerTargetId(icon);
      const body=targetId && (this.plants.get(targetId) ?? this.whiteFoes.get(targetId) ?? this.foes.get(targetId)?.body);
      const bounds=body ? body.getBounds() : undefined;
      const isArea=marker.kind==='area';
      const x=isArea ? (marker.x+(marker.w ?? 1)/2)*TILE : tileX(marker.x);
      const y=isArea ? marker.y*TILE-7 : (bounds?.top ?? feet(marker.y)-12)-9;
      if(tracked) {
        const g=this.questMarks;
        const x0=marker.x*TILE,y0=marker.y*TILE,w=(marker.w ?? 1)*TILE,h=(marker.h ?? 1)*TILE;
        g.lineStyle(1,0xffe094,.85).strokeRect(x0+1,y0+1,w-2,h-2);
        g.lineStyle(1,0xffe094,1);
        g.fillStyle(0x453326,.95);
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
    if(!this.edgeRoute || this.ui.paused()) return;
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
    const edge=this.edgeDirection();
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
  }
  private sync(moving: boolean, cues:readonly CombatPresentationEvent[] = []) {
    const s = this.world.state,
      p = s.player;
    if (this.world.catalog.get(p.region) !== this.shown) {
      const crossing = this.shown?.id !== p.region;
      this.showRegion();
      this.showCombat(cues);
      if(cues.length) this.ambient(Math.max(0,this.lastAmbient));
      if (crossing) this.cameras.main.flash(180, 215, 211, 165, false);
      return;
    }
    const xx = tileX(p.x),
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
      if(distance(p,o)>4 && this.selected!==o.id) continue;
      const body=this.plants.get(o.id);
      if(body) silhouettes.push({x:body.x,y:body.y});
    }
    for(const e of localEncounters(s)) {
      const sprites=this.foes.get(e.id);
      if(!sprites) continue;
      const {body,drop}=sprites;
      body
        .setVisible(e.hp > 0)
        .setActive(e.hp > 0)
        .setPosition(tileX(e.x), feet(e.y))
        .setDepth(feet(e.y));
      if (body.input) body.input.enabled = e.hp>0;
      if(e.hp && distance(e,p)<=range(e)+1) silhouettes.push({x:body.x,y:body.y});
      drop.setVisible(!!e.drop);
      if(drop.input) drop.input.enabled=!!e.drop;
      if(e.drop) drop.setPosition(tileX(e.drop.x),feet(e.drop.y)).setDepth(feet(e.drop.y)-1);
      if(distance(p,e)<=range(e) || e.aim) for(const q of dangerTiles(e)) {
        if(!this.world.catalog.walkable(p.region,q)) continue;
        const x=q.x*TILE+1,y=q.y*TILE+1,g=this.danger;
        const shock=e.guard?.kind==='shock';
        g.fillStyle(shock?0x6c385f:0x9c483b,e.aim ? .65 : .23).fillRect(x,y,14,14);
        g.lineStyle(1,0xffe2ab,.9).strokeRect(x+1,y+1,12,12);
        if(e.aim) {
          if(shock) g.strokeCircle(x+7,y+7,4.8).fillStyle(0xffdbf8,1).fillCircle(x+7,y+7,1.4);
          else {g.lineBetween(x+3,y+3,x+11,y+11);g.lineBetween(x+11,y+3,x+3,y+11);}
          const mark=this.signals,ex=tileX(e.x),ey=feet(e.y)-25;
          mark.fillStyle(0x563c30).fillRect(ex-2,ey-2,5,11);
          mark.fillStyle(0xffe5a6).fillRect(ex,ey,1,4).fillRect(ex,ey+6,1,1);
          for(const dx of [0,1]) for(const dy of [0,1]) {
            const cx=x-1+dx*15,cy=y-1+dy*15;
            mark.lineStyle(2,0x823b30,1).lineBetween(cx,cy,cx+(dx?-4:4),cy).lineBetween(cx,cy,cx,cy+(dy?-4:4));
            mark.lineStyle(1,0xffdfa0,1).lineBetween(cx,cy,cx+(dx?-4:4),cy).lineBetween(cx,cy,cx,cy+(dy?-4:4));
          }
        }
      }
    }
    for(const tree of this.foreground) {
      const bounds=tree.getBounds();
      const covers=silhouettes.some(at=>tree.depth>at.y && (bounds.contains(at.x,at.y-5) || bounds.contains(at.x,at.y-15)));
      tree.setAlpha(covers ? .32 : 1);
    }
    for (const o of this.world.catalog.get(p.region).places) {
      if (o.kind !== 'grain' && o.kind !== 'herb' && o.kind !== 'chest') continue;
      const spent = o.kind === 'chest' ? s.entities.chestOpened : s.entities.harvested.includes(o.id);
      this.plants
        .get(o.id)!
        .setTexture(this.placeSprite(o.kind, spent));
    }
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
  previewWalkNear(to:WalkDestination,targetId?:string):Point[]|undefined {
    const travel:MapWalk={kind:'map',to,targetId,regionId:this.world.state.player.region};
    if(this.mapWalkProblem(this.world,travel,false)) return;
    return this.pathNear(to,targetId,true);
  }
  walkNear(to:WalkDestination,targetId?:string,goalId?:string) {
    const initialAction=goalId ? this.mapGoal(this.world,goalId)?.nextAction : undefined;
    const travel:MapWalk={kind:'map',to,targetId,goalId,initialAction,regionId:this.world.state.player.region};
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
    if(considerCombat && (localEncounters(state).some(foe=>foe.hp && (foe.aim || distance(foe,p)<=range(foe))) ||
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
    const avoid=[...region.exits,...[...localEncounters(state),...(whiteBattle(state)?.foes ?? [])].filter(foe=>foe.hp)];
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
      avoid = [...localEncounters(s), ...(whiteBattle(s)?.foes ?? [])].filter(e=>e.hp>0);
    this.clearInput();
    const path = this.world.catalog.route(
      s.player.region,
      s.player,
      (p) => (target.kind === 'tile' ? same(p,to) : target.kind==='place'?inReach(p,target.place):target.kind==='drop'?distance(p,to)<=1:distance(p,to)===1),
      avoid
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
    if(t?.kind==='map') this.ui.toast(this.mapWalkProblem(this.world,t) ?? '已走到目标附近。');
    else if (t?.kind === 'place' && inReach(this.world.state.player,t.place)) this.ui.interact(t.place);
    else if (t?.kind === 'enemy') {
      const s=this.world.state;
      const foe=localEncounters(s).find(e=>e.id===t.id) ?? whiteBattle(s)?.foes.find(e=>e.id===t.id);
      if(foe?.hp) {
        if(distance(s.player,foe)===1) void this.attack(foe.id);
        else this.navigate(foe,t);
      }
    } else if (t?.kind === 'drop') this.takeDrop(t.id);
  }
  gathered() {
    if (this.modernArt) this.gatherPose=this.time.now;
  }
  interact() {
    if (this.ui.paused()) return;
    this.cancelPath();
    const target=this.focus().target;
    if(target?.kind==='drop') this.takeDrop(target.enemyId);
    else if(target?.kind==='enemy') void this.attack(target.enemyId,true);
    else if(target?.kind==='place') this.ui.interact(target.place);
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
    if(this.inputBlocked()) return;
    this.buffered=undefined;
    const focus=this.focus().target;
    const aimed=id ?? (focus?.kind==='enemy'?focus.enemyId:undefined);
    const state=this.world.state,p=state.player,target=this.attackTarget(state,aimed);
    const now=performance.now();
    if(this.attackPending || now-this.swingAt<attackInterval) {
      if(shortTap && target?.vulnerable && (!state.whitebriar || state.whitebriar.sword))
        this.buffered={kind:'attack',targetId:target.id,at:{x:p.x,y:p.y},region:p.region,expiresAt:now+inputWindow};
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
  update(now: number, delta: number) {
    if (!this.hero) return;
    this.frameMap();
    this.drawQuestEdge();
    const still=this.inputBlocked();
    this.updateResidents(now,still);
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
          if(advanced && this.enemyAt===due) this.enemyAt=this.combatTime+980;
          this.enemyPending=false;
        });
      }
    }
    const frame = Math.floor(now / 160);
    if (frame !== this.lastAmbient && !still) {
      this.ambient(frame);
      this.lastAmbient = frame;
    }
  }
  private ambient(f: number) {
    const g = this.nature;
    g.clear();
    this.whiteAmbient(f);
    if(this.modernArt && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const s=this.world.state;
      for(const foe of localEncounters(s)) {
        const body=this.foes.get(foe.id)?.body;
        if(!body || !foe.hp) continue;
        const armored=foe.behavior!=='pursue',guard=foe.behavior==='guard';
        body.setTexture(this.creature(armored,guard?!!foe.aim:!armored && distance(foe,s.player)<=2,
          armored ? [0,2,4][f%3] : f%8,armored ? face(foe,foe.aim ?? s.player) : 'down'));
        if(guard && foe.guard?.recovery) body.setTint(0xc9b3a1);
        else if(guard) body.clearTint();
      }
    }
    this.water.forEach((p, i) => {
      const phase = (f + i * 7) % 23;
      if (phase > 10) return;
      g.fillStyle(0xc2e4d1, phase < 3 ? 0.45 : 0.75);
      g.fillRect(Math.round(p.x + phase / 3), Math.round(p.y), Math.min(phase + 1, 5), 1);
      if (phase > 5) g.fillRect(Math.round(p.x + 2), Math.round(p.y) + 1, 2, 1);
    });
    if (this.shown?.id === 'town') {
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
      const squeeze=e.aim ? .14 : f%8<2 ? .04 : 0;
      body.setScale(1+squeeze,1-squeeze);
      const maxHp=encounterHealth(e);
      if (e.hp < maxHp) {
        const x = tileX(e.x) - 6,
          y = feet(e.y) - 24;
        g.fillStyle(0x4b5140);
        g.fillRect(x, y, 12, 2);
        g.fillStyle(0xe7ac68);
        g.fillRect(x, y, 12 * e.hp / maxHp, 2);
      }
    }
  }
}
