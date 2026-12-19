import {possibleRoads} from '../world/possible-roads';
import {fieldOpen,fieldOptions,nextBeat,replayField,sharedScore} from '../world/field';
import {tuneFromKey} from '../world/signal';
import {flipBeat,signalTalk,startDial,type SignalDial} from './signal-dialogue';
import {fieldAt,type FieldAt} from '../contracts/field-activity';
import {keChoices,type LetterKey} from '../world/night-letter';
import {stageStatus,stageWords} from '../world/stage';
import {marineTrial} from '../contracts/field-trial';
import {voiceFor,type Recording} from './recordings';
import {clickFeedback,setCombatEffects} from './combat-effects';
import {
  distance,inReach,items,
  WIDTH,
  HEIGHT,
  same,
  NORTH_GATE,
  FERRY_DOCK,

  type Item,
  type Place,
  type Region
} from '../../content/seed/regions';
import {elderDetail,elderRoutes} from '../contracts/story';
import {cargoKind,consignments,type CargoKind} from '../contracts/water-day';
import {cargoBalance,deliveredCargo} from '../world/freight';
import { exportSave, verifyTransfer, type Checkpoint, type Slot, type SaveCoordinator, type SaveStatus } from '../world/save';
import { MAX_HP, sceneText, type Result,type World, type WorldStore } from '../world/store';
import {GameAudio,soundGroups,type SoundGroup} from './audio';
import {songLetters} from './box-letters';
import {MusicBox} from './music-box';
import {innTales} from '../world/hearth';
import {Fireside} from './hearth';
import {RiverLights} from './river-lights';
import {lightStories} from '../world/river-lights';
import {starHud,skyHint} from './star-book';
import {activeSky,nightSky,skyCollection,type StarMove} from '../world/stargazing';
import {RiverSketch} from './river-sketch';
import {WindowMusic} from './window-music';
import {StringWalk} from './string-walk';
import {windowRhythm,stringCoda} from '../contracts/window-rhythm';
import {handwork} from '../contracts/handwork';
import {Handwork} from './handwork';
import {atStudio} from '../world/postcards';
import {followReadingScroll} from './dialogue';
import {PostcardPlay,addStudio,CardAlbum} from './postcards';
import {displayedClue} from '../world/displayed-clue';
import {besideWater,shoal} from '../world/waterside';
import {travelBag,showPin} from './travel-bag';
import { episodeChoiceProblem, siteInteraction,siteGame,gateDeparture } from '../world/episodes';
import {beaconReading,beaconState,chimes,instrumentJob,fieldTrial,nextTrialSeed,type TrialKind} from '../contracts/field-trial';
import {InvitationView} from './invitation';
import {chapterEarlyLead,chapterPlace,chapterRegions,chapterStartPlace,currentChapter} from '../world/chapters';
import {displayedPlan,nextStopLabel,nextStopStatus,departureNote,directDeparture} from './upcoming-plan';
import {fixtureActionAt,type Moment} from '../contracts/episode';
import {openingTopic,topicsAt} from '../world/topics';
import {answerFor,questionsFor,type Inquiry} from '../world/news';
import type {WaitEnd} from '../contracts/observation';
import {activeEncounter,localEncounters,range} from '../world/encounters';
import {nearbyTargets} from './targets';
import { waterActionsAt, waterLabel, waterStatus } from '../world/water-day';
import {river} from '../../content/seed/water-day';
import {evidenceNotes,serviceOpen} from '../world/patches';
import { availableActivities, describeGoal, goals, goalStates, resolveActiveGoal, type Goal } from '../world/goals';
import { PackageManager, restoreWorld } from '../runtime/packages';
import { Journey } from '../runtime/journey';
import { Director } from '../runtime/director';
import type { PlayScreen } from '../runtime/play-clock';
import type { MarketDesk, Quote } from '../runtime/market';
import type { MechanismDesk } from '../runtime/mechanisms';
import { MechanicConflict, type CalculatedTurn } from '../world/mechanisms';
import type { MechanicResult } from '../contracts/interaction';
import { escapeHtml } from './text';
import { icon, iconUrl } from './icons';
import { backupPreview, btn, panelContent, quantityPicker, shopGoods, settingsPanel, saveSlots, titles, type Panel } from './panels';
import { controls, KeyBindings, readingKey, type Control } from './controls';
import { applyReadingSize, readingSize, applyUiScale, readUiScale, rememberUiScale, uiScales } from './ui-scale';
import { composeReply, DialoguePages, dialogue, elderDialogue, freightBook, inlineDialogue, renderDialogue, speakerSkin, type Dialogue } from './dialogue';
import {FieldTrial} from './field-trial';
import {ValleyMap} from './valley-map';
import {Journal} from './journal';
import {carriageGoal,OpeningNavigation} from './onboarding';
import './travel-book.css';
import {bearing,groupedQuestPins} from './map-pins';
import { drawMinimap } from './minimap';
import { expectedOrigin, storyDialog, type FerryRoute } from './story-dialog';
import type { WorldScene } from './scene';
import shell from './shell.html?raw';
import {openingActivityId,wardenRule,wardenSecondPhase,white,type WhiteAction} from '../contracts/whitebriar';
import {isPackSaddleAction} from '../contracts/pack-saddle';
import {isWatchSignalsAction} from '../contracts/watch-signals';
import {caches,channels,isBoatAction,moored,newRun,voyage} from '../contracts/bridge-run';
import {riverHint} from '../world/bridge-run';
import {canGuideOpeningActivity,firstStopSite,hasOpeningInterview,ivyGreeting} from '../world/opening-interview';
import {abilities} from '../contracts/abilities';
import {availableAbility} from '../world/abilities';
import {whiteDialogue} from './white-dialogue';
import {findSpot} from '../world/moon-vale';
import {melody,vale,valeAction} from '../contracts/moon-vale';
import {combatWarning} from './combat-warning';
import {firstStopProgress,generationProgress,hostProgress,productionReadout} from './generation';
import {mountAuthorSettings} from './author-settings';
import {generationFailure} from '../contracts/generation-feedback';
import './generation.css';
import './reading.css';
import './bridge-run.css';
import { Waybook, showWaySteps, wayFocus } from './waybook';
import {openingLessons,pendingLessons,type OpeningLesson,type ReadingRecord} from '../world/readings';
import {canPullWardenBell,villageClear,wardenEngaged,whiteBattle} from '../world/whitebriar';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const key = (s: string) => '<kbd>' + s + '</kbd>';
const menuRoot = (panel?: Panel) => panel === 'pause' || panel === 'settings' || panel === 'generation' || panel === 'saves' || panel === 'new-game';
const historyIcons = {
  change: 'book',
  travel: 'pin',
  quest: 'flag',
  gather: 'grain',
  trade: 'coin',
  battle: 'sword',
  rest: 'fire',
  find: 'leaf'
};
export class GameUI {
  scene?: WorldScene;
  packages?: PackageManager;
  readonly journey: Journey;
  readonly director: Director;
  desk?: MarketDesk;
  mechanisms?: MechanismDesk;
  private gatePreview?: CalculatedTurn;
  private gateReading?: MechanicResult['ui'];
  private gateBusy = false;
  private gateValues = new Map<string,string>();
  private quote?: Quote;
  private quoting = false;
  private sending = false;
  private tradeVisit = 0;
  private letterVersion = '';
  private routesVersion = '';
  private heardLetter = false;
  private askingForNews = false;
  private inquiry?:Inquiry;
  private heardInquiry?:string;
  private newsWait?:{inquiry:Inquiry;start:number;record:Promise<string|undefined>};
  canActivate = (pack: import('../contracts/content').PreparedMap) =>
    !pack.descriptor.manifest.packageId.startsWith('river/letter-') ||
    this.heardLetter ||
    this.world.state.player.region === 'road';
  private backupRegion = '';
  private currentPanel?: Panel;
  private invitations:InvitationView;
  private settlingPanel = false;
  private submittingReading = false;
  private readingResult?: ReadingRecord;
  private readingFromLog = false;
  private lessons:OpeningLesson[]=[];
  private resumeLessonAt?:number;
  private readingPages = new DialoguePages();
  private shownTalk?: Dialogue;
  private currentVoice?: Recording;
  private talking?: Place;
  private trial?:FieldTrial;
  private windowMusic?:WindowMusic|StringWalk|Handwork|PostcardPlay;
  private readonly album:CardAlbum;
  private practiceSeeds=new Map<string,number>();
  private musicBox?:MusicBox;
  private fireside?:Fireside;
  private lights?:RiverLights;
  private sketch?:RiverSketch;
  private currentTopic?: string;
  private writing=false;
  private fieldConfirm?:string;
  private signalDial?:SignalDial;
  private cargoPage?:'list'|CargoKind;
  private revising = false;
  private reported?: string;
  private passage?: string;
  private side: 'buy' | 'sell' = 'buy';
  private quantity=1;
  private message = '';
  private toastTimer = 0;
  private notice = '';
  private paintedRegion?: Region;
  private onboarding=new OpeningNavigation();
  private atlas=new ValleyMap((step,id)=>this.scene?.previewWalkNear(step,id),(action,target)=>{
    const {state,catalog}=this.world;
    if(action==='select') this.onboarding.selected(state,catalog,target);
    else if(target) this.onboarding.routed(state,catalog,action,target);
  },target=>this.onboarding.mapHint(this.world.state,this.world.catalog,target));
  private acceptedGoal?:string;
  private legendSeen=new Set<string>();
  private mapFromJournal=false;
  private book=new Journal();
  private activeGoal?:ReturnType<typeof resolveActiveGoal>;
  private journalPage='changes';
  private tracked?: Goal;
  private ready = false;
  private backup?: World;
  private restoring = false;
  private opening = true;
  private openingTimer = 0;
  private readonly keys = new KeyBindings();
  private readonly waybook: Waybook;
  readonly audio:GameAudio;
  private uiScale = readUiScale();
  private capture?: Control;
  private changingGeneration=false;
  private generationFrom:'settings'|'pause'='pause';
  private reloadingMap=false;
  private returnToMenu = false;
  private slots?: Partial<Record<Slot, Checkpoint>>;
  constructor(
    private world: WorldStore,
    private saves: SaveCoordinator
  ) {
    this.audio=new GameAudio(world);
    this.album=new CardAlbum(this.audio);
    this.invitations=new InvitationView(world);
    this.book.allowTrips=world.allowTrips;
    applyUiScale(this.uiScale);
    applyReadingSize(readingSize());
    el('app').innerHTML = shell;
    this.waybook = new Waybook(this.keys);
    this.journey = new Journey(world, () => this.journeyChanged());
    this.director = new Director(
      world,
      saves,
      () => document.hasFocus() && this.ready && !this.opening && !this.restoring && !menuRoot(this.currentPanel) && !this.returnToMenu,
      () => {
        this.updateDelivery();
        this.updateWaybill();
        const notice=document.getElementById('chapter-notice');
        if(notice) notice.textContent=this.chapterNotice();
        if(this.currentPanel==='journal' && document.querySelector('.next-stop')) this.paintDialog();
        if(this.inquiry && this.newsWait && !this.director.expectingNews(this.inquiry.subjectEventId)) {
          this.finishNewsWait(answerFor(this.world.state,this.world.catalog,this.inquiry.subjectEventId)?'answer':'unavailable');
          this.paintDialog();
        }
      },
      () => this.playScreen(), () => this.inquiry?.subjectEventId
    );
    document.querySelectorAll<HTMLImageElement>('img[data-art]').forEach((img) => {
      img.src = iconUrl(img.dataset.art!, img.hasAttribute('data-light'));
    });
    this.bind();
    el('dialog-body').addEventListener('compositionstart',()=>this.writing=true);
    el('dialog-body').addEventListener('compositionend',()=>this.writing=false);
    el('dialog-body').addEventListener('focusout',()=>this.writing=false);
    el('dialog-body').addEventListener('input', event => {
      const input=event.target;
      if(input instanceof HTMLSelectElement && input.id==='journey-scope') {
        const profile=input.value==='large'?'large':'standard';
        void this.world.perform(draft=>draft.setProductionProfile(profile)).catch(this.actionError);
      }
      if(input instanceof HTMLInputElement && (input.id==='chapter-intent'||input.id==='upcoming-intent')){
        this.book.remember(this.world.state,input.id,input.value);
        if(input.id==='chapter-intent') this.updateChapterStart(input.value);
      }
      if(input instanceof HTMLInputElement && input.id==='opening-intent' && this.talking) {
        const at=this.talking.id,value=input.value;
        void this.world.perform(draft=>draft.saveOpeningWords(at,value)).catch(this.actionError);
      }
      if (input instanceof HTMLInputElement && input.dataset.gate) this.gateValues.set(input.dataset.gate,input.value);
      if(input instanceof HTMLInputElement && input.id==='sound-volume') {
        this.audio.set({...this.audio.settings,volume:input.valueAsNumber});
        el('sound-percent').textContent=this.audio.settings.volume+'%';
      }
      if(input instanceof HTMLInputElement && input.dataset.soundGroup && Object.hasOwn(soundGroups,input.dataset.soundGroup)) {
        this.audio.setGroup(input.dataset.soundGroup as SoundGroup,input.valueAsNumber);
        el(input.id+'-percent').textContent=input.value+'%';
      }
    });
    this.render();
  }
  isPaused = () => !this.ready || this.opening || !!this.currentPanel || this.world.activating;
  audioMode() {
    if(!this.ready || this.opening || this.restoring) return 'away' as const;
    if(this.windowMusic || this.trial?.kind==='echo' || this.talking?.id===vale.tree && !this.world.state.whitebriar?.vale?.call) return 'instrument' as const;
    if(this.sketch || this.talking || this.currentPanel==='journal' || this.currentPanel==='map') return 'conversation' as const;
    return this.currentPanel?'menu' as const:'field' as const;
  }
  private playScreen():PlayScreen {
    if (!this.ready || this.opening || this.restoring || document.hidden || !document.hasFocus()) return 'away';
    if(this.newsWait) return 'wait';
    if(this.readingFromLog) return 'readback';
    if(this.lessons.length && !this.inquiry && this.readingPages.page<this.lessons.reduce((n,id)=>n+openingLessons[id].body.length,0)) return 'tutorial';
    if(this.trial || this.windowMusic || this.sketch)return 'instrument';
    if(this.talking || this.readingResult)return 'dialogue';
    return menuRoot(this.currentPanel) || this.currentPanel==='map' || this.currentPanel==='bag' || this.currentPanel==='journal' ? 'menu' : 'field';
  }
  isSafeForEpisode = () => !!this.newsWait && !this.settlingPanel && !this.restoring && !this.world.activating && !document.hidden;
  isSafe = () => {
    const s=this.world.state;
    return (
      !this.isPaused() &&
      !document.hidden &&
      !wardenEngaged(s) &&
      !whiteBattle(s)?.foes.some(f=>f.hp && distance(s.player,f)<=6) &&
      !localEncounters(s).some(e=>activeEncounter(e) && (e.aim || distance(s.player,e)<=range(e)))
    );
  };
  updateDelivery = () => {
    const readingArrival=document.getElementById('talk-update');
    if(readingArrival) {
      const staged=[...(this.packages?.entries.values() ?? [])].some(entry=>entry.stage==='staged');
      const first=this.world.state.whitebriar?.destination?.eventId;
      const hash=staged && first && this.jobForIntent(first)?.hash;
      const ready=hash && this.packages?.entries.get(hash)?.stage==='staged';
      const text=ready?'第一站已备好。合上面板后可接入。':staged?'新的旅途消息已备好。合上面板后可接入。':'';
      readingArrival.toggleAttribute('data-first',!!ready);
      if(readingArrival.textContent!==text) readingArrival.textContent=text;
    }
    if (this.currentPanel==='generation') this.updateGeneration();
    const node = el('delivery-status'),
      manager = this.packages;
    if (!node || !manager) return;
    const reload=el('reload-map');
    reload.hidden=!(this.currentPanel==='generation'||this.currentPanel==='pause'&&!this.backup) ||
      (!this.reloadingMap&&!manager.canReload);
    const retry=reload.querySelector('button')!;
    retry.disabled=this.reloadingMap;
    retry.textContent=this.reloadingMap?'正在核对地图…':'重新载入地图';
    const entries = [...manager.entries.values()];
    node.dataset.stage = entries.map((e) => e.stage).join(' ') || 'idle';
    node.textContent =
      [...entries.map((e) => e.offer.packageId + ' · ' + e.detail), manager.lastError]
        .filter(Boolean)
        .join('\n') || '当前世界尚无地图投递。';
    el('delivery-target').textContent =
      '当前世界 ' + this.world.state.worldId + ' / 分支 ' + this.world.state.branchId;
    for (const send of el('delivery').querySelectorAll<HTMLButtonElement>('[data-act^="deliver-"]'))
      send.disabled =
        this.world.state.activePackages.some((p) => p.anchorId === NORTH_GATE) ||
        (!!this.journey.job && !['failed', 'interrupted', 'cancelled'].includes(this.journey.job.stage));
    this.updateRoutes();
  };
  entered = () => {
    const playerPortrait=this.scene?.portrait('hero');
    if(playerPortrait) document.querySelector<HTMLImageElement>('img[data-art="portrait"]')!.src=playerPortrait;
    this.ready = true;
    this.render();
    const opening = el('opening');
    opening.classList.add('playing');
    el<HTMLButtonElement>('skip-opening').disabled = false;
    this.openingTimer = window.setTimeout(() => this.dismissOpening(),
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2600);
  };
  private dismissOpening() {
    if (!this.ready || !this.opening) return;
    this.opening = false;
    clearTimeout(this.openingTimer);
    el('opening').hidden = true;
    el('app').inert = false;
    el('field').focus({ preventScroll: true });
    this.director.clock.show(this.playScreen());
    void this.world.perform(draft=>draft.greetOpeningTraveler()).then(greeted=>{
      if(greeted && !this.currentPanel && !this.world.state.whitebriar?.alarm) this.toast(ivyGreeting);
    }).catch(this.actionError);
  }
  saveStatus = (status: SaveStatus) => {
    const node = el('save-status');
    if (!node) return;
    const label = { pending: '正在保存', saved: '已自动保存', error: '存档写入失败' }[status];
    if (node.dataset.status !== status) {
      node.dataset.status = status;
      node.innerHTML = icon('save') + '<span>' + label + '</span>';
    }
  };
  private bind() {
    window.addEventListener('pointerdown',e=>{
      if(e.button===0 && e.target instanceof Element && e.target.closest('#app,#opening')) this.audio.unlock();
    },{capture:true});
    document
      .querySelectorAll<HTMLElement>('[data-panel],[data-combat-panel]')
      .forEach((b) => (b.onclick = () => this.open((b.dataset.panel ?? b.dataset.combatPanel) as Panel)));
    const showNext=()=>{this.book.showNextStop(this.world.state);this.open('journal');};
    el('quest').onclick=()=>{
      if(!el('quest-next').hidden) return showNext();
      this.book.showGoal(this.world.state,this.world.catalog);this.open('journal');
    };
    el('quest-next').onclick=()=>{
      const note=this.departure();
      if(note?.pastime?.act==='sketch:find') return this.scene?.walkToWater();
      if(note?.pastime?.act==='sky:page') return void this.skyAction('page');
      if(!note?.canAsk) return showNext();
      void this.world.perform(d=>d.requestUpcomingDeparture()).then(result=>this.toast(result.text)).catch(this.actionError);
    };
    el('quest-locate').onclick=()=>{
      const id=this.tracked?.id;
      if(id) void this.trackAndLocate(id,!openingActivityId.safeParse(id).success).catch(this.actionError);
    };
    el('navigation-open-log').onclick=()=>{
      this.book.selectGoal(carriageGoal,this.world.state,this.world.catalog);
      this.open('journal');
    };
    el('navigation-dismiss').onclick=()=>{
      this.onboarding.dismiss(this.world.state);this.renderContext();el('field').focus({preventScroll:true});
    };
    el('chapter-summary').onclick=()=>{this.book.showChapters(this.world.state);this.open('journal');};
    el('quest').onkeydown=e=>{if(e.key==='Enter' || e.key===' '){e.preventDefault();el('quest').click();}};
    el('skip-opening').onclick = () => this.dismissOpening();
    el('x-close').onclick = () => this.back();
    followReadingScroll(el<HTMLDialogElement>('dialog'));
    el('journal').addEventListener('click', e=>{
      const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.page) { this.journalPage=b.dataset.page; this.render(); }
      else if(b.dataset.track!==undefined) void this.track(b.dataset.track || null).catch(this.actionError);
      else if(b.dataset.goal) void this.trackAndLocate(b.dataset.goal).catch(this.actionError);
      else if(b.dataset.locate) {this.open('map');this.atlas.locateRegion(b.dataset.locate);}
    });
    const fileInput = el<HTMLInputElement>('backup-file');
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (file) await this.previewSave(async () => JSON.parse(await file.text()));
    };
    const dialog = el<HTMLDialogElement>('dialog');
    dialog.addEventListener('change', (event) => {
      const select = event.target;
      if(select instanceof HTMLSelectElement && select.id==='market-count') {
        this.quantity=Number(select.value);
        this.message='';
        if(this.ruleMerchant()) {this.tradeVisit++;void this.askPrice();}
        else this.paintDialog();
        return;
      }
      if(select instanceof HTMLInputElement && select.id==='sound-auto-voice') {
        this.audio.set({...this.audio.settings,autoVoice:select.checked});
        if(!select.checked) this.audio.stopVoice();
        return;
      }
      if(select instanceof HTMLInputElement && select.id==='quest-edge'){this.scene?.setQuestEdgeHint(select.checked);return;}
      if(select instanceof HTMLSelectElement && select.id==='opening-hints'){this.onboarding.setMode(select.value);return;}
      if(select instanceof HTMLSelectElement && select.id==='combat-pace'){this.scene?.setCombatPace(select.value);return;}
      if(select instanceof HTMLInputElement && select.id==='combat-fx') {
        setCombatEffects(select.checked);
        return;
      }
      if(select instanceof HTMLInputElement && select.id==='sound-muted') {
        this.audio.set({...this.audio.settings,muted:select.checked});
        if(!select.checked) this.audio.play('confirm');
        return;
      }
      if(select instanceof HTMLInputElement && select.id==='sound-volume') {this.audio.play('confirm');return;}
      if (select instanceof HTMLSelectElement && select.id==='reading-size') {
        this.message=applyReadingSize(Number(select.value),true);
        el('dialog-feedback').textContent=this.message;
        return;
      }
      if (!(select instanceof HTMLSelectElement) || select.id !== 'ui-scale') return;
      const value = Number(select.value);
      if (!uiScales.includes(value)) return;
      this.uiScale = value;
      applyUiScale(value);
      this.message = rememberUiScale(value);
      if (this.capture) {
        this.capture = undefined;
        this.paintDialog();
        el('ui-scale').focus({ preventScroll: true });
      } else el('dialog-feedback').textContent = this.message;
    });
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.back();
    });
    dialog.addEventListener('click', (e) => {
      if (this.settlingPanel || this.submittingReading) return;
      const action = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (action) {
        if(this.scene && e.detail>0) clickFeedback(this.scene,dialog,e.clientX,e.clientY);
        void this.action(action).catch(this.actionError);
      }
      else if (e.target === dialog) {
        const b = dialog.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
          this.back();
      }
    });
    const typing = (target:EventTarget|null) => target instanceof Element &&
      !!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
    document.addEventListener('focusin',e=>{if(typing(e.target)) this.scene?.clearInput();});
    window.addEventListener('keydown', (e) => {
      if (!this.ready || this.world.activating || this.writing || e.isComposing || e.keyCode===229 || e.ctrlKey || e.metaKey || e.altKey) return;
      if(this.keys.action(e.code) || ['Enter','Space'].includes(e.code)) this.audio.unlock();
      if (this.opening) {
        if (e.key === 'Tab') return;
        this.dismissOpening();
        if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); return; }
      }
      if (this.capture && !(e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        if (e.repeat) return;
        const control = this.capture;
        if (e.code === 'Escape') {
          this.capture = undefined;
          this.message = '';
        } else {
          this.message = this.keys.set(control, e.code);
          if (this.keys.action(e.code) === control) this.capture = undefined;
        }
        this.paintDialog();
        this.focusBinding(control);
        this.renderContext();
        return;
      }
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement &&
          ['elder-intent','letter-intent','generation-intent','chapter-intent','opening-intent','upcoming-intent'].includes(e.target.id)) {
        e.preventDefault();
        if (!e.repeat) void this.action(e.target.id==='upcoming-intent'?'upcoming-save':e.target.id==='chapter-intent'?'chapter-custom':e.target.id==='generation-intent'?'generation-change':
          e.target.id==='opening-intent'?'opening:answer':e.target.id==='elder-intent'?'lead-custom':'send-letter').catch(this.actionError);
        return;
      }
      if (typing(e.target) && e.code !== 'Escape') return;
      const action = this.keys.action(e.code);
      if(!action && !this.isPaused() && /^(Digit|Numpad)[1-9]$/.test(e.code) &&
        !e.altKey && !e.ctrlKey && !e.metaKey && activeSky(this.world.state,this.world.catalog)) {
        const index=Number(e.code.slice(-1))-1;
        const target=el('star-route').querySelector<HTMLButtonElement>('[data-sky="to:'+index+'"]');
        if(target) {
          e.preventDefault();
          if(!e.repeat) {this.audio.unlock();target.click();}
          return;
        }
      }
      if(this.currentPanel && (this.settlingPanel || this.submittingReading)) {
        if(!['Tab','ShiftLeft','ShiftRight'].includes(e.code)) e.preventDefault();
        return;
      }
      if(this.sketch && (action==='left'||action==='right')){
        e.preventDefault();this.sketch.steer(e.code,action==='left'?-1:1);return;
      }
      if(this.lights && /^(Digit|Numpad)[1-3]$/.test(e.code)){
        e.preventDefault();
        if(!e.repeat)void this.action('lights:pick-'+(Number(e.code.slice(-1))-1)).catch(this.actionError);
        return;
      }
      if(this.fireside && /^(Digit|Numpad)[1-9]$/.test(e.code)){
        e.preventDefault();
        if(!e.repeat)this.fireside.input('tale-'+(Number(e.code.slice(-1))-1));
        return;
      }
      if(this.musicBox && /^(Digit|Numpad)[1-5]$/.test(e.code)){
        e.preventDefault();
        if(!e.repeat)this.musicBox.input(String(Number(e.code.slice(-1))-1));
        return;
      }
      if(this.shownTalk && this.currentPanel) {
        if(this.signalDial && this.readingPages.last && /^(Digit|Numpad)[1-3]$/.test(e.code) &&
          !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          if(!e.repeat)el('talk-compose').querySelector<HTMLButtonElement>('[data-act="dial:'+(Number(e.code.slice(-1))-1)+'"]')?.click();
          return;
        }
        if(this.windowMusic instanceof PostcardPlay){
          const direction=['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].indexOf(e.code);
          const digit=/^(Digit|Numpad)[1-6]$/.test(e.code)?Number(e.code.slice(-1))-1:-1;
          const key=digit>=0?digit:this.windowMusic.site.stop==='ice'?direction:-1;
          if(key>=0){
            e.preventDefault();
            if(!e.repeat)el('dialog-body').querySelector<HTMLButtonElement>('[data-act="card:pick-'+key+'"]:not([hidden])')?.click();
            return;
          }
        }
        if(this.windowMusic instanceof Handwork && /^(Digit|Numpad)[1-9]$/.test(e.code)){
          e.preventDefault();
          if(!e.repeat)this.windowMusic.input('pick-'+(Number(e.code.slice(-1))-1));
          return;
        }
        if(this.windowMusic instanceof StringWalk && /^(Digit|Numpad)[1-5]$/.test(e.code)){
          e.preventDefault();
          if(!e.repeat)this.windowMusic.input(String(Number(e.code.slice(-1))-1));
          return;
        }
        if(this.windowMusic instanceof WindowMusic && e.code==='Space' && !(e.target as HTMLElement).closest('button:not([data-act="beats:tap"]),summary')) {
          e.preventDefault();
          if(!e.repeat)void this.action('beats:tap').catch(this.actionError);
          return;
        }
        if(this.trial && this.readingPages.last && /^(Digit|Numpad)[1-9]$/.test(e.code)) {
          e.preventDefault();
          const n=Number(e.code.slice(-1))-1;
          if(!e.repeat)el('dialog-body').querySelector<HTMLButtonElement>('[data-act="trial:'+n+'"]')?.click();
          return;
        }
        if((this.trial?.kind==='quarry'||this.trial?.kind==='patrol') && this.readingPages.last && action && ['left','up','down','right'].includes(action)) {
          e.preventDefault();
          const n=['left','up','down','right'].indexOf(action);
          if(!e.repeat) el('dialog-body').querySelector<HTMLButtonElement>('[data-act="trial:'+n+'"]')?.click();
          return;
        }
        if(this.talking?.id===white.boat && this.readingPages.last &&
          (action==='up' || action==='right' || action==='down' || action==='left')) {
          e.preventDefault();
          if(!e.repeat) el('dialog-body').querySelector<HTMLButtonElement>('[data-act="white:boat-'+action+'"]')?.click();
          return;
        }
        const key=readingKey(e.code,action), target=e.target as HTMLElement;
        const button=target.closest('button,summary');
        if((key || e.code==='Space') && e.repeat) {e.preventDefault();return;}
        if(key && (key==='interact' || e.code.startsWith('Page') || !button)) {
          if(this.advanceReading(key==='previous'?-1:1)) {e.preventDefault();return;}
          if(this.readingResult && !button && ['Enter','Space'].includes(e.code)) {
            e.preventDefault();
            void this.action(this.readingFromLog?'reading-back':'close').catch(this.actionError);
            return;
          }
        }
      }
      const digit=/^Digit([1-9])$/.exec(e.code);
      if(!action && digit && this.currentPanel && el('dialog').dataset.layout==='conversation') {
        const button=el('talk-options').querySelector<HTMLButtonElement>('[data-shortcut="'+digit[1]+'"]');
        if(button && !button.disabled && this.readingPages.last && !e.repeat) {e.preventDefault();button.click();}
        return;
      }
      if(!this.isPaused() && e.code==='F2' && !e.shiftKey) {
        e.preventDefault();
        if(!e.repeat)this.waybook.toggle();
        return;
      }
      if(this.currentPanel==='pause' && wayFocus(e,'pause'))return;
      if((this.currentPanel==='map'||this.currentPanel==='journal') && wayFocus(e,'tabs'))return;
      if(this.currentPanel && this.shownTalk && el('dialog-body').hasAttribute('data-way-answers') && wayFocus(e,'talk'))return;
      if (!action) return;
      if (action === 'pause' || action === 'map' || action === 'bag' || action === 'journal') {
        if (this.currentPanel && this.currentPanel !== action && action !== 'pause') return;
        e.preventDefault();
        if (e.repeat) return;
        if (this.currentPanel) this.back();
        else this.open(action);
        return;
      }
      if (this.currentPanel) return;
      if (e.code === 'Space' && (e.target as HTMLElement)?.closest('button,summary')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (action === 'interact') this.scene?.interact();
      else if (action === 'attack') this.scene?.attack(undefined,true);
      else if (action === 'ability') this.scene?.useAbility();
      else if (action === 'target') {this.scene?.cycleFocus();this.renderContext();}
      else this.scene?.down(action,e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.sketch?.up(e.code);
      const direction = this.keys.action(e.code);
      if (direction === 'up' || direction === 'down' || direction === 'left' || direction === 'right')
        this.scene?.up(e.code);
    });
    window.addEventListener('blur', () => {
      this.scene?.clearInput();
      this.director.clock.show('away');
      this.director.clock.checkpoint(true);
      this.finishNewsWait('hidden');
    });
    window.addEventListener('offline',()=>{this.updateWaybill();if(this.currentPanel==='generation') this.updateGeneration();});
    window.addEventListener('pagehide',()=>this.finishNewsWait('pagehide'),{once:true});
    document.addEventListener('visibilitychange', () => {
      if(!document.hidden && this.currentPanel)this.invitations.observe(el('dialog-body'));
      this.scene?.clearInput();
      if(document.hidden) this.finishNewsWait('hidden');
      if (this.currentPanel === 'merchant' && this.ruleMerchant()) {
        if (document.hidden) {
          this.tradeVisit++;
          this.desk?.leave();
          this.quote = undefined;
          this.quoting = false;
        } else void this.askPrice();
      }
    });
    this.world.subscribe((_s, change, events, cues) => {
      this.onboarding.observe(this.world.state,this.world.catalog,events);
      const moment=events?.find(e=>e.kind==='frontier_action' && ['alarm','bell','bell-retry'].includes(e.payload.action) ||
        e.kind==='combat_resolved' && (e.actorId===white.warden || e.targetIds.includes(white.warden) &&
          (e.payload.hpAfter===0 || cues?.some(cue=>cue.kind==='phase'))));
      if (change === 'activation') {
        const waiting=!!this.newsWait && this.inquiry && answerFor(this.world.state,this.world.catalog,this.inquiry.subjectEventId);
        if(waiting) this.finishNewsWait('answer');
        this.paintedRegion = undefined;
        this.render();
        if(waiting) this.paintDialog();
      } else if (change === 'action' || change === 'transaction' || change === 'ambient') this.render();
      else this.renderContext();
      if(moment) this.toast(moment.text);
    });
    el('star-route').addEventListener('click',e=>{
      const cmd=e.target instanceof Element && e.target.closest<HTMLButtonElement>('[data-sky]')?.dataset.sky;
      if(cmd&&!this.isPaused())void this.action('sky:'+cmd).catch(this.actionError);
    });
    el('exits').addEventListener('click', (e) => {
      const button=(e.target as HTMLElement).closest<HTMLElement>('[data-exit]');
      const exit = this.world.catalog.get(this.world.state.player.region).exits.find(x=>x.to===button?.dataset.exit && x.x+','+x.y===button.dataset.tile);
      if (exit && !this.isPaused()) this.scene?.walkToExit(exit);
    });
  }
  private render() {
    const s = this.world.state,
      p = s.player,
      r = this.world.catalog.get(p.region);
    if (this.paintedRegion !== r) {
      this.paintedRegion = r;
      this.notice = '';
      window.clearTimeout(this.toastTimer);
      el('float-note').classList.remove('visible');
      el('region-name').textContent = r.name;
      drawMinimap(el<HTMLCanvasElement>('mini-terrain'), r);
      const arrows = { up: '↑ ', right: ' →', down: ' ↓', left: '← ' };
      el('exits').innerHTML = r.exits.map((e) => {
        const vertical = e.direction === 'up' || e.direction === 'down';
        const before = e.direction === 'left' || e.direction === 'up';
        const axis = vertical ? 'left' : 'top';
        const at = (vertical ? e.x : e.y) + 0.5;
        const pos = '--sign-position:calc(var(--map-' + axis + ') + var(--tile-size) * ' + at + ')';
        const dest = escapeHtml(this.world.catalog.get(e.to).name);
        const connection = e.connectionId ? this.world.catalog.connections[e.connectionId] : undefined;
        if(connection?.mode==='passage' && e.x>0 && e.y>0 && e.x!==(r.grid?.width ?? WIDTH)-1 && e.y!==(r.grid?.height ?? HEIGHT)-1) {
          const style='--sign-left:calc(var(--map-left) + var(--tile-size) * '+(e.x+.5)+');'+
            '--sign-top:calc(var(--map-top) + var(--tile-size) * '+(e.y+.5)+')';
          return '<button class="exit local-passage" style="'+style+'" data-tile="'+e.x+','+e.y+'" data-exit="'+escapeHtml(e.to)+
            '" aria-label="走向'+dest+'入口">去'+dest+'</button>';
        }
        const path = connection?.name;
        const name = path ? escapeHtml(path)+' · '+dest : dest;
        const entry = path && r.exits.some(other=>other!==e && other.to===e.to)?'经'+escapeHtml(path):'';
        return '<button class="exit ' + e.direction + '" style="' + pos + '" data-tile="'+e.x+','+e.y+'" data-exit="' + escapeHtml(e.to) +
          '" aria-label="'+entry+'走向' + dest + '入口">' + (before ? arrows[e.direction] : '') + name +
          (before ? '' : arrows[e.direction]) + '</button>';
      }).join('');
    }
    el('exits').hidden=!!s.whitebriar && p.region===white.village && !villageClear(s.whitebriar);
    const hearts = Array.from(
      { length: MAX_HP },
      (_, i) => '<i class="' + (i >= p.hp ? 'empty' : '') + '">' + icon('heart') + '</i>'
    ).join('');
    el('vitals').innerHTML = '<span class="heart-row" aria-hidden="true">' + hearts + '</span>' +
      '<small aria-label="体力 ' + p.hp + ' / ' + MAX_HP + '">' + p.hp + ' / ' + MAX_HP + '</small>';
    el('gold').innerHTML = icon('coin') + '<b aria-label="' + p.gold + ' 金币">' + p.gold + '</b>';
    showPin(el('worn-pin'),s);
    const available=goals(s,this.world.catalog);
    const goal=this.activeGoal=resolveActiveGoal(s,this.world.catalog,available);
    const route=goal.detail?.nextAction.nextExit;
    for(const sign of el('exits').querySelectorAll<HTMLElement>('.exit'))
      sign.toggleAttribute('data-tracked',route?.kind==='exit' && sign.dataset.tile===route.x+','+route.y);
    this.tracked=goal.detail?.goal;
    const tag=goal.detail?goalStates[goal.detail.state]:'';
    const symbol=goal.detail?.state==='offer'?'！':goal.detail?.state==='ready_to_turn_in'?'？':'';
    el('quest-tag').textContent=symbol+tag;el('quest-tag').className='quest-tag';
    el('quest').innerHTML='<h2>'+escapeHtml(goal.title)+'</h2><p>'+escapeHtml(goal.action)+'</p><small>'+escapeHtml(goal.location)+'</small>';
    el('quest-locate').hidden=!goal.detail?.area || goal.detail.waiting || goal.detail.ended;
    const chapter=currentChapter(s),summary=el('chapter-summary');
    summary.hidden=!chapter;
    summary.textContent=chapter?.result?'旅程结果与下一站':'旅程目标';
    if(this.currentPanel==='map' || this.currentPanel==='journal') this.paintDialog();
    const miniPins=[...groupedQuestPins(s,this.world.catalog).values()].filter(pin=>pin.symbol!=='◇');
    el('mini-quests').innerHTML=miniPins.map(pin=>{
      const count=pin.entries.filter(e=>e.kind!=='tracked').length;
      return '<i style="left:'+((pin.x+.5)*100/(r.grid?.width ?? WIDTH))+'%;top:'+((pin.y+.5)*100/(r.grid?.height ?? HEIGHT))+'%" title="'+
        escapeHtml(pin.name+' · '+(pin.symbol==='？'?'可交差或领取':'有事可以接'))+'">'+pin.symbol+(count>1?'<sup>'+count+'</sup>':'')+'</i>';
    }).join('');
    const fresh=miniPins.find(pin=>!this.legendSeen.has(pin.symbol));
    if(fresh && !this.opening && !this.currentPanel){this.legendSeen.add(fresh.symbol);this.toast(fresh.symbol==='！'?'！ 这里有人想请你帮忙。':'？ 事情办好了，可以来交差。');}
    this.renderJournal(available);
    this.updateWaybill();
    this.renderContext();
  }
  private renderJournal(entries:Goal[]) {
    const s=this.world.state;
    for(const b of el('journal').querySelectorAll<HTMLElement>('[data-page]')) b.setAttribute('aria-pressed',String(b.dataset.page===this.journalPage));
    const row=(g:Goal)=>'<li><div><b>'+escapeHtml(g.title)+'</b><p>'+escapeHtml(g.text)+'</p>'+(g.done?'':'<button data-goal="'+escapeHtml(g.id)+'">追踪并定位</button>')+' <button data-track="'+(g.id===s.pinnedGoal?'':escapeHtml(g.id))+'">'+
      (g.id===s.pinnedGoal?'取消追踪':'钉住')+'</button></div></li>';
    let html='';
    if(this.journalPage==='goals') {
      if(this.tracked) html+='<li class="journal-section">正在追踪</li>'+row(this.tracked);
      html+='<li class="journal-section">其他线索</li>'+entries.filter(g=>!g.done && g.id!==this.tracked?.id).map(row).join('');
      const done=entries.filter(g=>g.done && g.id!==this.tracked?.id);
      if (done.length) html+='<li><details><summary>已了结的事（'+done.length+'）</summary><ol>'+done.map(row).join('')+'</ol></details></li>';
    } else if(this.journalPage==='evidence') {
      const freight=s.waterDay?deliveredCargo(s.waterDay).reverse().map(({kind})=>'<li><div><b>'+consignments[kind].name+'</b><p>'+
        escapeHtml(consignments[kind].origin+cargoBalance(s.waterDay!,kind))+'</p><button data-locate="road">北驿货台</button></div></li>').join(''):'';
      html=Object.values(s.edits?.evidence ?? {}).reverse().map(k=>'<li><div><b>现场记录</b><p>'+escapeHtml(k.text)+'</p></div></li>').join('')+freight+
        Object.values(s.waterDay?.clues ?? {}).reverse().map(k=>'<li><div><b>'+({testimony:'听人说',observation:'亲眼所见',inference:'对照所得'}[k!.kind])+
        '</b><p>'+escapeHtml(k!.note)+'</p><button data-locate="'+escapeHtml(k!.region)+'">'+escapeHtml(this.world.catalog.get(k!.region).name)+'</button></div></li>').join('') || '<li>在井渠看水痕、向磨工或苗师打听后，可以在这里对照记录。</li>';
    } else html=s.history.slice(-12).reverse().map(e=>'<li>'+icon(historyIcons[e.kind])+'<span>'+escapeHtml(e.text)+'</span></li>').join('');
    el('history').innerHTML=html;
  }
  private renderContext() {
    const s=this.world.state,p=s.player;
    starHud(el('game'),s,this.world.catalog);
    const boss=wardenEngaged(s)?s.whitebriar?.boss:undefined;
    if(!!this.activeGoal?.combat!==!!boss) {this.render();return;}
    const hint=el('navigation-hint');
    hint.hidden=!this.onboarding.journalHint(s,this.world.catalog,this.isSafe());
    if(!hint.hidden) {
      const label=this.keys.label('journal');
      if(el('navigation-key').textContent!==label) el('navigation-key').textContent=label;
    }
    el('opening-generation').hidden=this.isPaused() || !!boss || !this.showWaybill;
    const focus=this.scene?.focus(),available=focus?.available ?? nearbyTargets(this.world),chosen=focus?.target ?? available[0];
    const near=chosen?.kind==='place'?chosen.place:undefined,foe=chosen?.kind==='enemy'?chosen:undefined;
    let verb = '',
      subject = '';
    if(chosen?.kind==='star'){
      verb='点亮';subject=chosen.name;
    } else if(chosen?.kind==='shoal'){
      verb='写生';subject='水里的鱼影';
    } else if (chosen?.kind==='drop') {
      verb = '拾取';
      subject = chosen.name;
    } else if (foe && s.encounters.members[foe.id]?.observation) {
      verb=s.encounters.members[foe.id].observation==='friendly'?'亲近':'观察';
      subject=foe.name;
    } else if (near) {
      verb = {
        elder: '交谈',
        merchant: '交易',
        ferryman: '交谈',
        grain: '采集',
        herb: '采集',
        rest: '休息',
        chest: '打开',
        anchor: '查看',
        overlook: '眺望',
        speaker: '交谈',
        sign: '阅读'
      }[near.kind];
      verb = siteInteraction(s,this.world.catalog,near)?.verb ?? verb;
      subject = displayedClue(this.world.catalog.get(s.player.region),near,s.decisions).name;
      if(near.id===white.bellRope || near.id===white.ropeTrace || near.id===white.breadShelf || near.id===white.breadSack) verb='查看';
      if(near.id===white.bellRope && s.whitebriar && canPullWardenBell(s.whitebriar)) subject='军钟可拉 · '+near.name;
      if(near.id===white.boat) verb='划船';
      if(near.id===white.wagon)verb=s.whitebriar?.victory?'补给':'查看';
      if(caches.some(c=>c.id===near.id)) verb='挖开';
      if(near.sprite) verb={sluice:'分水',timber:'推木',millwheel:'磨面',seedbed:'照看',watermark:'查看',crate:'验货','high-ruts':'辨辙','tow-marks':'察看'}[near.sprite];
      if (near.kind === 'anchor' && this.world.catalog.get(p.region).exits.some((exit) => same(exit, near)))
        verb = '进门';
      if (s.entities.harvested.includes(near.id)) {
        verb = '查看';
        subject = near.name + ' · 已采集';
      }
    }
    const region = this.world.catalog.get(p.region);
    const mechanism = region.mechanic && s.mechanisms?.[region.mechanic.moduleId];
    if (region.mechanic && near?.id === region.mechanic.objectId) verb = '调闸';
    const marker = el('mini-you');
    marker.style.setProperty('--bearing',bearing[p.facing]+'deg');
    marker.style.left = (p.x + 0.5) / (region.grid?.width ?? WIDTH) * 100 + '%';
    marker.style.top = (p.y + 0.5) / (region.grid?.height ?? HEIGHT) * 100 + '%';
    const target=this.activeGoal?.marker,pin=el('mini-target');
    this.waybook.bearing(p,!boss && this.scene?.questEdgeHintEnabled() && el('quest-next').hidden ? target : undefined);
    pin.hidden=!target;
    if(target) {
      pin.style.left=(target.x+.5)/(region.grid?.width ?? WIDTH)*100+'%';
      pin.style.top=(target.y+.5)/(region.grid?.height ?? HEIGHT)*100+'%';
      pin.title=target.name;
    }
    let html = verb
      ? '<button data-context>' + key(escapeHtml(this.keys.label('interact'))) + '<b>' + verb +
        '</b><span class="context-divider"></span>' + escapeHtml(subject) + '</button>'
      : foe && !boss ? '<button data-combat>' + key(escapeHtml(this.keys.label('attack'))) +
        '<b>挥剑</b><span class="context-divider"></span>'+escapeHtml(foe.name)+'</button>' : '';
    if(boss) html+='<button data-combat>'+key(escapeHtml(this.keys.label('attack')))+'<b>挥剑</b></button>';
    if(available.length>1 && !boss) html+='<button data-cycle aria-label="切换附近目标">'+key(escapeHtml(this.keys.label('target'))) +
      '切换 '+(available.indexOf(chosen)+1)+'/'+available.length+'</button>';
    const ability=availableAbility(s);
    // Leave the extra action on screen while it is useful. The hotkey
    // remains available for positioning on an otherwise quiet map.
    if(ability && (ability!=='ability/brace' || boss || foe || s.abilities?.brace || s.abilities?.cooldown ||
      localEncounters(s).some(activeEncounter) || region.id===white.pass && !s.whitebriar?.victory)) {
      const cooldown=s.abilities?.cooldown;
      const braced=ability==='ability/brace' && !!s.abilities?.brace;
      const status=braced?'格挡中':cooldown?'恢复中 '+cooldown:'';
      html+='<button data-ability'+(cooldown?' disabled':'')+'>'+key(escapeHtml(this.keys.label('ability')))+
        '<b>'+abilities[ability].name+'</b>'+(status?'<span class="context-divider"></span>'+status:'')+'</button>';
    }
    const run=s.whitebriar?.bridgeRun,cache=caches[run?.finds?.length ?? 0];
    if(p.region===white.village && run?.landings[0] && cache) {
      const meters=distance(p,cache);
      if(meters<=6 && meters>1) html+='<div class="combat-warning">'+
        (meters>4?'船长竖起了尾巴。':'咯咯咯！船长在啄地上的亮点。')+'</div>';
    }
    const warning=combatWarning(s,this.keys.label('attack'),this.world);
    el('game').toggleAttribute('data-warden-active',!!boss);
    el('warden-status').hidden=!boss;
    if(boss) {
      el('warden-objective').textContent=this.activeGoal?.title ?? '';
      el('warden-phase').textContent=boss.rulesVersion===2?(wardenSecondPhase(boss)?'第二阶段':'第一阶段'):'';
      const meter=(id:string,hp:number,limit:number)=>{
        const b=el(id),value=hp+' / '+limit;
        if(b.textContent===value) return;
        b.textContent=value;
        b.parentElement!.style.setProperty('--health',100*hp/limit+'%');
        b.parentElement!.style.setProperty('--unit',100/limit+'%');
      };
      meter('warden-player-vitals',p.hp,MAX_HP);
      meter('warden-vitals',boss.hp,wardenRule(boss).maxHp);
      const hint=el('warden-warning');
      if(hint.textContent!==warning) hint.textContent=warning;
      hint.hidden=!warning;
    } else if(warning) html+='<div class="combat-warning" role="status">'+escapeHtml(warning)+'</div>';
    if (mechanism?.suspended) html += '<div class="canal-reading">' + escapeHtml(mechanism.suspended) + '</div>';
    else if (mechanism?.ui) {
      const water = mechanism.ui;
      html += '<div class="canal-reading" aria-label="现场水尺"><strong>' +
        water.meters.map(m => escapeHtml(m.label) + ' ' + m.value).join('　') + '</strong><span>' +
        escapeHtml(water.trend) + ' · ' + escapeHtml(water.risk) + '</span></div>';
    }
    const here=this.world.catalog.get(s.player.region),field=fieldOpen(s,here);
    if(field&&here.contentHash){
      const activity=replayField(field,s.fields?.[here.contentHash]);
      if(activity.seated){
        html='<button data-context>'+key(escapeHtml(this.keys.label('interact')))+
          '<b>离席</b>　'+stageWords[Math.floor(activity.music/4)]+' · '+activity.music+'／32</button>';
      }else if(activity.started){
        const attack=field.challenge==='boss';
        html='<button '+(attack?'data-combat':'data-context')+'>'+key(escapeHtml(this.keys.label(attack?'attack':'interact')))+
          '<b>'+(attack?'攻击':'接住')+'</b>　'+escapeHtml(nextBeat(activity))+'</button>';
      }
    }
    if (el('context').dataset.content !== html) {
      el('context').dataset.content = html;
      el('context').innerHTML = html;
      const interact=el('context').querySelector<HTMLButtonElement>('[data-context]');
      if(interact) interact.onclick=()=>this.scene?.interact();
      const strike=el('context').querySelector<HTMLButtonElement>('[data-combat]');
      if(strike) strike.onclick=()=>{void this.scene?.attack(undefined,true);};
      const move=el('context').querySelector<HTMLButtonElement>('[data-ability]');
      if(move) move.onclick=()=>{void this.scene?.useAbility();};
      const cycle=el('context').querySelector<HTMLButtonElement>('[data-cycle]');
      if(cycle) cycle.onclick=()=>{this.scene?.cycleFocus();this.renderContext();};
    }
  }
  toast = (s: string) => {
    this.notice = s;
    const n = el('float-note');
    n.textContent = s;
    n.classList.add('visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      if (this.notice === s) n.classList.remove('visible');
    }, 2700);
  };
  private actionError = () => {
    this.audio.play('fail');
    const text = '这次行动未能保存，请重试。';
    if (this.currentPanel) {
      this.message = text;
      el('dialog-feedback').textContent = text;
    } else this.toast(text);
  };
  private async trackAndLocate(id:string,pin=true) {
    const g=goals(this.world.state,this.world.catalog).find(item=>item.id===id);
    if(!g)return;
    const detail=describeGoal(this.world.state,this.world.catalog,g);
    if(detail.ended || detail.waiting || !detail.area){this.book.selectGoal(id,this.world.state,this.world.catalog);this.open('journal');return;}
    if(pin) {
      const branch=this.world.state.branchId;
      await this.track(id);
      if(this.world.state.branchId!==branch || this.world.state.pinnedGoal!==id)return;
    }
    this.open('map');this.atlas.locateGoal(id);
  }
  private async track(id:string|null|undefined) {
    const result=await this.world.perform(draft=>draft.trackGoal(id));
    if(result.ok) this.onboarding.tracked(this.world.state,this.world.catalog,id);
    return result;
  }
  private async performAction(action:(w:WorldStore)=>Result) {
    const person=this.talking;
    const offers=person && person.id!==white.boat?[...groupedQuestPins(this.world.state,this.world.catalog).values()].flatMap(p=>p.entries)
      .filter(e=>e.kind==='offer' && e.targetId===person.id):[];
    const result=await this.world.perform(action);
    if(result.ok && offers.length) {
      const s=this.world.state,c=this.world.catalog;
      const g=goals(s,c).find(g=>offers.some(e=>e.goalId===g.id) && ['active','waiting','ready_to_turn_in'].includes(describeGoal(s,c,g).state));
      if(g){
        this.acceptedGoal=g.id;
        if(g.id===carriageGoal) this.onboarding.accepted(s);
        this.toast('已答应。'+describeGoal(s,c,g).action);
      }
    }
    if(!result.ok) this.audio.play('fail');
    return result;
  }
  interact = (o: Place) => { void this.visit(o).catch(this.actionError); };
  private async visit(o: Place) {
    if (this.world.activating) return;
    const exit =
      o.kind === 'anchor' &&
      this.world.catalog.get(this.world.state.player.region).exits.find((e) => same(e, o));
    if (exit) {
      this.scene?.walkToExit(exit);
      return;
    }
    if(this.isPaused()) return;
    switch (o.kind) {
      case 'elder':
      case 'merchant':
      case 'ferryman':
      case 'rest':
        if (o.kind === 'merchant') void this.performAction(draft => draft.interact(o.id)).catch(this.actionError);
        this.open(o.kind, o);
        break;
      case 'grain':
      case 'herb':
      case 'chest': {
        const result=await this.performAction(draft => draft.interact(o.id));
        if (result.ok && o.kind!=='chest' && this.world.state.entities.harvested.includes(o.id)) this.scene?.gathered();
        this.toast(result.text);
        break;
      }
      default:
        void this.performAction(draft => draft.interact(o.id)).catch(this.actionError);
        this.scene?.showNpcGesture(o.id);
        this.open('look', o);
    }
  }
  private starSong?:number;
  private singStar(n:number) {this.audio.note(n%5,n<5?65:77);}
  private singSky(line:readonly number[]) {
    window.clearInterval(this.starSong);
    let i=0;
    this.singStar(line[i++]);
    this.starSong=window.setInterval(()=>{
      if(i>=line.length || document.hidden){window.clearInterval(this.starSong);return;}
      this.singStar(line[i++]);
    },240);
  }
  touchStar=(index:number)=>{
    if(!this.isPaused())void this.traceSky(index).catch(this.actionError);
  };
  private async traceSky(move:StarMove) {
    const id=this.world.state.player.region;
    this.scene?.clearInput();
    const result=await this.world.perform(d=>d.stargaze(id,move));
    if(this.world.state.player.region!==id)return;
    if(result.ok && typeof move==='number'){
      const sky=activeSky(this.world.state,this.world.catalog);
      if(sky?.complete)this.singSky(sky.steps);
      else {
        this.singStar(move);
        el('float-note').classList.remove('visible');
        return;
      }
    }
    if(result.ok && move==='open' && this.currentPanel==='journal')await this.close();
    if(this.currentPanel){
      this.message=result.text;
      this.paintDialog();
    }else this.toast(result.text);
  }
  private async skyAction(cmd:string) {
    if(cmd==='page'){this.book.showSky(this.world.state);this.open('journal');return;}
    const {state,catalog}=this.world;
    if(cmd.startsWith('to:')) {this.scene?.walkToStar(Number(cmd.slice(3)));return;}
    if(cmd.startsWith('play:')){
      const song=skyCollection(state,catalog)[Number(cmd.slice(5))];
      if(song)this.singSky(song.page.steps);
      return;
    }
    if(cmd==='hint'){
      const sky=activeSky(state,catalog);
      if(!sky)return;
      const text=skyHint(sky);
      if(this.currentPanel){this.message=text;el('dialog-feedback').textContent=text;}
      else this.toast(text);
      return;
    }
    if(cmd==='open'||cmd==='close'||cmd==='back'||cmd==='show'||cmd==='hide')await this.traceSky(cmd);
  }
  observeWater=()=>{
    if(this.currentPanel)return;
    const here=besideWater(this.world.state,this.world.catalog);
    if(here)this.open('look',undefined,new RiverSketch(this.world,here.water,this.audio));
  };
  private open(panel: Panel, o?: Place, sketch?:RiverSketch) {
    if (!this.ready || this.opening || this.restoring || this.world.activating) return;
    if(panel==='generation') this.generationFrom=this.currentPanel==='settings'?'settings':'pause';
    if(panel==='map')this.atlas.open();
    this.acceptedGoal=undefined;
    const fromJournal=panel==='map' && this.currentPanel==='journal';
    const returningToJournal=panel==='journal' && this.currentPanel==='map' && this.mapFromJournal;
    if(panel!=='journal'&&!fromJournal)this.book.finishVisit();
    this.mapFromJournal=fromJournal;
    this.finishNewsWait('left');
    this.inquiry=undefined;
    this.returnToMenu = this.currentPanel === 'pause' && (panel === 'map' || panel === 'bag' || panel==='journal') ||
      this.returnToMenu && (fromJournal || returningToJournal);
    this.capture = undefined;
    if (panel === 'saves') {
      this.slots = undefined;
      void this.saves.checkpoints().then((slots) => {
        if (this.currentPanel !== 'saves' || this.backup) return;
        this.slots = slots;
        this.paintDialog();
      }).catch(() => {
        if (this.currentPanel === 'saves') el('dialog-feedback').textContent = '未能读取本地存档。';
      });
    }
    if (panel === 'pause') this.director.schedule();
    if (panel === 'generation') void this.director.poll();
    this.journey.leave();
    this.desk?.leave();
    this.tradeVisit++;
    this.quote = undefined;
    this.quoting = false;
    this.backup = undefined;
    this.scene?.clearInput();
    this.settlingPanel = true;
    this.resetReading();
    this.sketch=sketch;
    this.currentPanel = panel;
    delete el('dialog-body').dataset.riverChannel;
    delete el('dialog-body').dataset.riverLog;
    this.gatePreview = undefined;
    this.gateReading = undefined;
    this.gateBusy = false;
    this.gateValues.clear();
    this.currentTopic = undefined;
    this.cargoPage=undefined;
    this.revising = false;
    this.reported = undefined;
    this.talking = o ?? (panel === 'letter' || panel === 'routes' ? this.talking : undefined);
    this.director.clock.show(this.playScreen());
    el('dialog-body').replaceChildren();
    this.message = '';
    this.side = 'buy';
    this.quantity=1;
    this.askingForNews =
      !!this.journey.job && (panel === 'ferryman' || panel === 'letter' || o?.id === 'seed/north-road/exit');
    if (o && !this.world.state.intentEvents?.[river.elder] &&
      (o.id === this.world.ferryCrew()?.id ||
        (this.world.state.player.region === 'town' && ['elder', 'merchant', 'speaker'].includes(o.kind)))) {
      const origin = expectedOrigin(this.world, this.ferryRoutes());
      if (origin && (origin === 'town'
        ? this.world.state.quest.stage === 'complete'
        : this.world.state.errands?.[origin] === 'done'))
        this.director.markTiming(origin, 'demand', '向' + o.name + '打听下一站');
    }
    if (this.askingForNews)
      this.journey.hear(
        panel === 'letter' ? '查看北岸的口信' : panel === 'ferryman' ? '向阿芦打听回信' : '北路旧驿门'
      );
    const visit=this.tradeVisit;
    void this.world.exclusive(() => {
      if(visit!==this.tradeVisit) return;
      this.settlingPanel=false;
      if(o) {
        const at=this.world.catalog.locate(o.id),player=this.world.state.player;
        if(!at || player.region!==at.region.id || !inReach(player,at.place)) {
          void this.close();
          return;
        }
        this.talking=at.place;
        this.lessons=pendingLessons(this.world.state,o.id);
        if(this.lessons.length) {
          const first=this.lessons[0];
          this.resumeLessonAt=this.world.state.readingRecords?.['lesson:'+first]?.page ?? 0;
          const page=this.resumeLessonAt;
          void this.world.perform(draft=>draft.readOpeningLesson(first,page)).catch(this.actionError);
        }
      }
      this.showPanel(panel,o);
      this.renderContext();
      this.director.clock.show(this.playScreen());
    }).catch(this.actionError);
  }
  private showPanel(panel: Panel, o?: Place) {
    if (panel === 'merchant' && this.ruleMerchant()) {
      this.journey.meet();
      void this.askPrice();
    }
    this.paintDialog();
    const d = el<HTMLDialogElement>('dialog');
    if (!d.open) d.showModal();
    if(panel==='journal' || panel==='map') this.audio.play('book-open');
    else if(o) this.audio.play('confirm');
    const body=el('dialog-body');
    const route=panel==='map' && this.mapFromJournal && body.querySelector<HTMLElement>('.atlas-local:not([hidden]) [data-atlas="route"]');
    const first=route && route.getClientRects().length?route:body.querySelector<HTMLElement>(
      this.shownTalk ? '.talk-reading' : 'select,button.primary:not(:disabled),button:not(:disabled)');
    (first ?? el('x-close')).focus({preventScroll:true});
    this.playReadingVoice();
    const region = this.world.catalog.get(this.world.state.player.region);
    if (panel === 'look' && region.mechanic && region.mechanic.objectId === o?.id &&
        !this.world.state.mechanisms?.[region.mechanic.moduleId]?.ui &&
        !this.world.state.mechanisms?.[region.mechanic.moduleId]?.suspended && this.mechanisms) {
      const visit = this.tradeVisit;
      void this.mechanisms.observe(region.id).then(turn => {
        if (visit !== this.tradeVisit || this.gatePreview || this.gateBusy) return;
        this.gateReading = turn.steps.at(-1)!.result.ui;
        const slot=el('gate-reading');
        if (slot) slot.innerHTML=this.gateWaterline(this.gateReading);
      }).catch(error => {
        if (visit === this.tradeVisit) { this.message = error.message; this.paintDialog(); }
      });
    }
  }
  private focusBinding(control: Control) {
    el('dialog-body').querySelector<HTMLButtonElement>('[data-act="bind-' + control + '"]')?.focus({ preventScroll: true });
  }
  private back() {
    if (this.restoring || this.settlingPanel || this.submittingReading) return;
    if(this.musicBox || this.fireside || this.lights){
      this.resetReading();this.paintDialog();this.audio.play('book-close');
      el('dialog-body').querySelector<HTMLElement>('.talk-reading')?.focus({preventScroll:true});
      return;
    }
    if(this.readingFromLog) {this.returnToReadingLog();return;}
    if(this.currentPanel==='map' && this.mapFromJournal){this.open('journal');return;}
    const book=this.currentPanel==='journal' || this.currentPanel==='map';
    if(book && this.returnToMenu) this.audio.play('book-close');
    else if(!book && !this.readingResult) this.audio.play('cancel');
    if (this.capture) {
      const control = this.capture;
      this.capture = undefined;
      this.message = '';
      this.paintDialog();
      this.focusBinding(control);
    } else if (this.currentPanel==='generation') this.open(this.generationFrom);
    else if (this.backup) this.open('saves');
    else if ((menuRoot(this.currentPanel) && this.currentPanel !== 'pause') || this.returnToMenu) this.open('pause');
    else void this.close().catch(this.actionError);
  }
  private async previewSave(read: () => Promise<unknown>) {
    const visit = this.tradeVisit;
    try {
      const candidate = await restoreWorld(await read(), this.world.state.buildId);
      await verifyTransfer(candidate.state);
      if (this.currentPanel !== 'saves' || visit !== this.tradeVisit) return;
      await this.prepareBackup?.(candidate.packs);
      if (this.currentPanel !== 'saves' || visit !== this.tradeVisit) return;
      this.backup = candidate.state;
      this.backupRegion = candidate.catalog.get(candidate.state.player.region).name;
      this.message = '';
    } catch (error) {
      if (this.currentPanel !== 'saves' || visit !== this.tradeVisit) return;
      this.message = '无法载入这份存档。' + (error instanceof Error ? error.message : '请检查存档文件。');
    }
    this.paintDialog();
  }
  private async close(preferHash?: string) {
    if (this.restoring) return;
    const at=this.talking?.id,w=this.world.state.whitebriar;
    if(at && w?.interview?.farewell && hasOpeningInterview(w,at,this.world.state.activePackages)) {
      const result=await this.submitReading(draft=>draft.finishOpeningConversation(at,!w.destination));
      if(!result.ok) {el('dialog-feedback').textContent=result.text;return;}
    }
    this.fieldConfirm=undefined;
    this.signalDial=undefined;
    this.audio.stopBeats();
    this.invitations.disconnect();
    this.finishNewsWait('left');
    this.inquiry=undefined;
    if (this.askingForNews && this.journey.job?.times.ready) this.heardLetter = true;
    this.askingForNews = false;
    this.journey.leave();
    this.desk?.leave();
    this.tradeVisit++;
    this.quote = undefined;
    this.quoting = false;
    this.backup = undefined;
    const closingBook=this.currentPanel==='journal' || this.currentPanel==='map' || !!this.readingResult;
    this.book.finishVisit();
    this.currentPanel = undefined;
    this.scene?.clearInput();
    if(closingBook) this.audio.play('book-close');
    this.settlingPanel=false;
    this.resetReading();
    this.returnToMenu = false;
    this.capture = undefined;
    this.message = '';
    this.talking = undefined;
    this.director.clock.show(this.playScreen());
    const dismiss = () => {
      if (this.currentPanel) return;
      el<HTMLDialogElement>('dialog').close();
      el('field').focus({ preventScroll: true });
      // Quiet saves (lanterns, sketches, unfinished puzzles) have no world
      // event. Update the objective once, after the last panel has closed.
      this.render();
    };
    const commit = this.packages?.safePoint(preferHash);
    if (commit) return commit.finally(dismiss);
    dismiss();
  }
  private paintDialog() {
    const panel = this.currentPanel;
    if (!panel || this.settlingPanel) return;
    this.director.clock.show(this.playScreen());
    const glyph = {
      elder: 'flag',
      merchant: 'coin',
      ferryman: 'leaf',
      rest: 'fire',
      look: 'pin',
      bag: 'bag',
      map: 'map',
      journal:'book',
      pause: 'pause',
      settings: 'book',
      generation: 'map',
      saves: 'save',
      'new-game': 'flag',
      letter: 'leaf',
      routes: 'map'
    }[panel];
    const modal = el('dialog'), body = el('dialog-body');
    const person=this.talking && displayedClue(this.world.catalog.get(this.world.state.player.region),this.talking,this.world.state.decisions);
    modal.dataset.view = panel;
    let talk: Dialogue | undefined;
    if(this.sketch) {
      modal.dataset.view='sketch';
      this.sketch.mount(body);
    } else if(this.lights){
      modal.dataset.view='river-lights';
      this.lights.mount(body);
    } else if(this.fireside) {
      modal.dataset.view='fireside';
      this.fireside.mount(body);
    } else if(this.musicBox) {
      modal.dataset.view='music-box';
      this.musicBox.mount(body);
    } else if(this.readingResult) {
      talk=dialogue();
      talk.lines.push(...this.readingResult.body);
      // Existing pier packages and archived readings keep their signed text.
      const field=this.world.catalog.get(this.world.state.player.region).episode?.field;
      if(!this.readingFromLog && field?.kind==='harbour' && person?.id.endsWith('/desk') &&
        this.readingResult.id.startsWith('episode:outcome:') && talk.lines[0]===field.law){
        talk.lines[0]='找右下的乘客约三拍，辨认雾里的两条船。也能按左下的旧船票发信，等一拍再收信。'+
          (field.challenge==='adventure'?'浪里还有人要救。':'');
      }
      talk.waybill=!this.readingFromLog && this.readingResult.id.startsWith('white:destination:');
      if(!this.readingFromLog && this.readingResult.id==='white:bread-ask' && person?.id===white.mara)
        talk.replies.push(btn('reading-resume','继续和玛菈商量',true),btn('close','稍后再来'));
      else talk.replies.push(this.readingFromLog ? btn('reading-back','返回《河岸行记》',true) : btn('close','读完了',true));
      if(talk.waybill) talk.replies.push(btn('menu-generation','查看新地图进度'));
      if(!this.readingFromLog && this.readingResult.id.startsWith('episode:') && this.talking)
        talk.replies.push(btn('reading-resume','继续交谈'));
    } else if (panel === 'elder' || panel === 'merchant' || panel === 'ferryman' || panel === 'look' ||
        panel === 'letter' || panel === 'routes') {
      if(this.inquiry && this.inquiry.personId===person?.id) {
        talk=this.newsDialogue(this.inquiry);
      } else if(person?.id===river.freight && this.cargoPage) {
        talk=freightBook(this.world.state,this.cargoPage);
      } else {
        talk = this.interactionDialogue(panel, person);
        if(this.lessons.length) {
          talk.lines.unshift(...this.lessons.flatMap(id=>[...openingLessons[id].body]));
        }
        const opening=this.world.state.whitebriar;
        if (person && panel !== 'letter' && panel !== 'routes' && !(opening && hasOpeningInterview(opening,person.id,this.world.state.activePackages))) {
          this.addWorldEvents(talk, person);
          const choosingField=this.signalDial || this.fieldConfirm;
          const chapter=choosingField?undefined:currentChapter(this.world.state);
          if(chapter && !chapter.result && chapterPlace(this.world.state,this.world.catalog,person.id)) {
            const lead=chapterEarlyLead(this.world.state,this.world.catalog);
            const waiting=directDeparture(this.world.state,this.world.catalog);
            if(waiting?.anchorId===person.id) {
              if(waiting.pastime && !this.revising) talk.replies.push(btn(waiting.pastime.act,waiting.pastime.name));
            } else if(speakerSkin(person) || lead?.anchorId===person.id)
              talk.replies.push(btn('upcoming-open',lead?.anchorId===person.id?lead.label:'问问下一程的路'));
          }
          if(chapter?.result) {
            const departure=departureNote(this.world.state,this.world.catalog,this.director.status?.upcomingPlan);
            const offer=chapter.result.nextGoals?.some((goal,index)=>goal.anchorId===person.id && !chapter.refusedGoals?.includes(index));
            if(departure?.anchorId===person.id) {
              talk.replies.push(btn('upcoming-open','问问托你备的路'));
              if(departure.pastime && speakerSkin(person) && !this.revising)
                talk.replies.push(btn(departure.pastime.act,departure.pastime.name));
            }
            if(offer) talk.replies.push(btn('chapter-open','看看接下来能做什么'));
            else if(!departure && opening?.victory && !this.revising && speakerSkin(person) &&
              chapterPlace(this.world.state,this.world.catalog,person.id)) talk.replies.push(btn('upcoming-open','问问下一程的路'));
          }
          if(!choosingField && !this.revising && (speakerSkin(person) || person.id===white.gate || chapter?.anchorId===person.id)) for(const q of questionsFor(this.world.state,this.world.catalog,person.id))
            talk.replies.push(btn('news-ask:'+q.subjectEventId,q.label));
        }
      }
    } else if(panel==='map') {
      this.atlas.update(body,this.world.state,this.world.catalog,this.activeGoal);
    } else if(panel==='journal') {
      const html=this.book.html(this.world.state,this.world.catalog,this.keys,this.director.status?.upcomingPlan ?? undefined)+
        (new URLSearchParams(location.search).get('worlds')==='1' || this.world.state.expedition ?
          '<button class="action" data-act="world-trip">跨海路书 · '+(this.world.state.expedition?'重返旧地':'去面包房')+'</button>':'');
      // Replacing the input during composition loses both the IME candidate and caret.
      const editingIntent=this.writing||document.activeElement?.matches('#chapter-intent,#upcoming-intent');
      if(!editingIntent&&
          (body.dataset.journalHtml!==html || !body.querySelector('.journal-book,.chapter-detail,.book-help'))) {
        const active=document.activeElement;
        const focus=active instanceof HTMLElement && body.contains(active)?active:undefined;
        const editing=body.querySelector<HTMLDetailsElement>('.next-stop-editor')?.open;
        body.innerHTML=html;
        body.dataset.journalHtml=html;
        const editor=body.querySelector<HTMLDetailsElement>('.next-stop-editor');
        if(editor && editing) editor.open=true;
        const input=body.querySelector<HTMLInputElement>('#chapter-intent,#upcoming-intent');
        const value=input && this.book.draftFor(this.world.state,input.id);
        if(input && value) {input.value=value;if(input.id==='chapter-intent') this.updateChapterStart(value);}
        if(focus) {
          const action=focus.dataset.act;
          const replacement=action?body.querySelector<HTMLElement>('[data-act="'+CSS.escape(action)+'"]'):focus.id?document.getElementById(focus.id):undefined;
          (replacement?.getClientRects().length?replacement:body.querySelector<HTMLElement>('.book-detail h3, .book-help h3, .book-tabs [aria-pressed=true]'))?.focus();
        }
      }
      const notice=document.getElementById('chapter-notice');
      if(notice) notice.textContent=this.chapterNotice();
    } else {
      body.innerHTML = panel==='bag' && this.world.state.whitebriar ? travelBag(this.world.state,this.scene?.portrait('hero'))
        : panel === 'settings' ? settingsPanel(this.uiScale, this.keys, this.audio.settings,this.capture,this.scene?.questEdgeHintEnabled() ?? true,this.onboarding.mode)
        : panel === 'generation' ? this.generationPanel()
        : panel === 'saves' ? this.backup ? backupPreview(this.backup, this.backupRegion) : saveSlots(this.slots)
        : panelContent(panel, this.world.state, this.world.catalog);
      if(panel==='settings')this.waybook.settings();
      if (person && panel === 'rest') {
        const local = dialogue();
        this.addWorldEvents(local, person);
        body.insertAdjacentHTML('beforeend', inlineDialogue(local));
      }
    }
    if(talk) {
      if(this.acceptedGoal && this.world.state.pinnedGoal!==this.acceptedGoal && this.world.state.pinnedGoal!==undefined)
        talk.replies.unshift(btn('pin-accepted','改为追踪这件事'));
      if(!this.readingFromLog && !this.inquiry && person && !this.revising && !this.trial){
        const studio=atStudio(this.world.state,this.world.catalog,person.id);
        if(studio)addStudio(talk,studio,this.readingResult?.id);
      }
      if(this.readingResult?.postcard?.stop==='stage')talk.replies.push(btn('card:again','听听纸灯'));
      this.showDialogue(talk,person);
      if((el<HTMLDialogElement>('dialog')).open) this.playReadingVoice();
    }
    else {
      this.shownTalk=undefined;
      if(this.currentVoice) {this.currentVoice=undefined;this.audio.stopVoice();}
      delete modal.dataset.layout;
      modal.setAttribute('aria-labelledby', 'dialog-title');
      const title = this.lights?'木桥夜话 · 三盏归灯':this.fireside?'木桥旅店 · 围炉夜话':this.sketch?'河岸行记 · 鱼影簿':this.musicBox?'玛菈的回声匣':this.cargoPage==='list'?'北驿到货簿':this.cargoPage?consignments[this.cargoPage].name:
        panel === 'look' && person ? person.name : titles[panel];
      el('dialog-title').innerHTML = icon(glyph) + '<h2>' + escapeHtml(title) + '</h2>';
    }
    el('delivery').hidden = panel !== 'pause' || !!this.backup;
    this.updateDelivery();
    this.updateWaybill();
    el('dialog-feedback').textContent = this.message;
    this.invitations.observe(body);
  }
  private resetReading() {
    window.clearInterval(this.starSong);
    this.sketch?.close();this.sketch=undefined;
    this.lights?.close();this.lights=undefined;
    this.fireside?.close();this.fireside=undefined;
    this.musicBox?.close();this.musicBox=undefined;
    this.album.stop();
    this.windowMusic?.stop();this.windowMusic=undefined;
    this.trial?.stop();
    this.trial=undefined;
    this.audio.stopVoice();
    this.currentVoice=undefined;
    this.readingPages=new DialoguePages();
    this.lessons=[];this.resumeLessonAt=undefined;
    this.readingResult=undefined;
    this.readingFromLog=false;
    this.shownTalk=undefined;
  }
  private showDialogue(talk: Dialogue, person?: Place) {
    const modal=el('dialog'),body=el('dialog-body');
    if(this.windowMusic){
      if([...talk.replies,...talk.moreReplies].some(r=>r.includes('"'+this.windowMusic!.command+'"')))
        talk=this.windowMusic.view();
      else {this.windowMusic.stop();this.windowMusic=undefined;}
    }
    if(this.trial) {
      if([...talk.replies,...talk.moreReplies].some(line=>line.includes('"'+this.trial!.command+'"')))
        talk=this.trial.view();
      else {this.trial.stop();this.trial=undefined;}
    }
    if(!this.trial && !this.windowMusic && !this.readingResult && !this.inquiry && person &&
       findSpot(this.world.state,this.world.catalog.get(this.world.state.player.region))?.id===person.id &&
       !talk.replies.some(r=>r.includes('white:vale-find'))) {
      talk.replies.push(btn('white:vale-find','听见青铃，看看栗米挖出了什么'));
    }
    this.shownTalk=talk;
    modal.dataset.layout='conversation';
    modal.setAttribute('aria-labelledby','talk-speaker');
    el('dialog-title').replaceChildren();
    if(this.currentPanel==='letter' || this.currentPanel==='routes') talk.context=titles[this.currentPanel];
    const skin=talk.retelling||this.readingResult?.category==='document'?undefined:speakerSkin(person);
    const heading=this.windowMusic instanceof PostcardPlay?this.windowMusic.title:talk.retelling ?? this.readingResult?.title ?? (this.cargoPage==='list'?'北驿到货簿':this.cargoPage?consignments[this.cargoPage].name:
      person?.name ?? (this.currentPanel && titles[this.currentPanel]) ?? '见闻');
    if(this.resumeLessonAt!==undefined) {
      this.readingPages.update(talk);this.readingPages.page=this.resumeLessonAt;this.resumeLessonAt=undefined;
    }
    const portrait=talk.retelling?this.scene?.portrait('hero'):skin && person?this.scene?.portrait(skin,person):undefined;
    renderDialogue(body,heading,skin,talk,this.readingPages,portrait);
    body.toggleAttribute('data-way-answers',this.readingPages.last && !this.trial && !this.windowMusic &&
      !this.lights && !this.musicBox && !this.fireside && !this.sketch && person?.id!==white.boat &&
      body.querySelectorAll('#talk-options button:enabled').length>1);
    this.invitations.inline(el('talk-invitation'),this.readingPages.last && !this.trial && !this.windowMusic &&
      !this.signalDial && !this.fieldConfirm && !this.readingFromLog && !this.inquiry && !this.revising,person?.id,this.readingResult?.id);
    if(person?.id===white.boat) this.scene?.paintRiver(body);
    this.trial?.paint(body);
    this.windowMusic?.mount(body);
    this.album.draw(body,this.readingResult?.postcard);
    body.querySelectorAll<HTMLButtonElement>('#talk-options button').forEach((button,index)=>{
      if(this.trial||this.windowMusic)return;
      const digit=String(index+1);
      const shortcutCount=button.dataset.act?.startsWith('opening:interest:')?9:3;
      if(index<shortcutCount && !this.keys.action('Digit'+digit)) {
        button.dataset.shortcut=digit;
        button.setAttribute('aria-keyshortcuts',digit);
        button.setAttribute('aria-label',button.textContent ?? '');
      }
    });
  }
  private voiceButton=(failed=false)=>{
    const listen=document.querySelector<HTMLButtonElement>('#listen-line');
    if(!listen)return;
    listen.hidden=!this.currentVoice;
    listen.disabled=!this.audio.voiceEnabled;
    listen.setAttribute('aria-pressed',String(this.audio.speaking));
    listen.textContent=listen.disabled?'语音已关':this.audio.speaking?'停一下':failed?'再试一次':'听这句';
  };
  private playReadingVoice() {
    const voice=this.readingResult || this.inquiry ? undefined :
      voiceFor(this.talking?.id,this.shownTalk?.lines[this.readingPages.page]);
    if(voice!==this.currentVoice) {
      this.currentVoice=voice;
      this.audio.stopVoice();
      if(voice && this.audio.settings.autoVoice && this.audio.voiceEnabled)this.audio.speak(voice,this.voiceButton);
    }
    this.voiceButton();
  }
  private advanceReading(step: number) {
    if(!this.shownTalk || !this.readingPages.move(step)) return false;
    if(this.lessons.length && !this.inquiry) {
      const page=this.readingPages.page,lessons=[...this.lessons];
      void this.world.perform(draft=>{
        let start=0;
        for(const id of lessons) {
          const count=openingLessons[id].body.length;
          if(page>=start) draft.readOpeningLesson(id,Math.min(count-1,page-start),page>=start+count);
          start+=count;
        }
      }).catch(this.actionError);
    }
    this.audio.play('page-turn');
    this.showDialogue(this.shownTalk,this.talking);
    this.director.clock.show(this.playScreen());
    el('dialog-body').querySelector<HTMLElement>('.talk-reading')?.focus({preventScroll:true});
    el('dialog-body').scrollTop=0;
    this.updateDelivery();
    this.updateWaybill();
    this.playReadingVoice();
    return true;
  }
  private openReading(record: ReadingRecord, fromLog=false) {
    this.resetReading();
    this.readingResult=record;
    this.readingFromLog=fromLog;
    this.director.clock.show(this.playScreen());
    el('dialog-body').replaceChildren();
    this.message='';
    this.paintDialog();
    this.audio.play('book-open');
    el('dialog-body').querySelector<HTMLElement>('.talk-reading')?.focus({preventScroll:true});
    this.playReadingVoice();
  }
  private returnToReadingLog() {
    const id=this.readingResult?.id;
    this.audio.play('book-close');
    this.resetReading();
    this.paintDialog();
    el('dialog-body').querySelector<HTMLElement>('[data-act="'+CSS.escape('reading-record:'+id)+'"]')?.focus();
  }
  private async submitReading(action: (world: WorldStore) => Result) {
    this.submittingReading=true;
    const body=el('dialog-body');
    const focus=document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    body.inert=true;
    el('x-close').setAttribute('aria-disabled','true');
    el('dialog-feedback').textContent='正在完成…';
    try { return await this.performAction(action); }
    finally {
      this.submittingReading=false;
      const feedback=el('dialog-feedback');
      if(feedback.textContent==='正在完成…')feedback.textContent=this.message;
      body.inert=false;
      el('x-close').removeAttribute('aria-disabled');
      if(focus?.isConnected) focus.focus({preventScroll:true});
    }
  }
  private newsDialogue(inquiry:Inquiry) {
    const talk=dialogue(),answer=answerFor(this.world.state,this.world.catalog,inquiry.subjectEventId,inquiry.personId);
    if(answer) {
      const here=this.talking && !answer.goal?.done && !answer.recall
        ? topicsAt(this.world.state,this.world.catalog,this.talking).find(t=>t.episode?.region.id===answer.regionId &&
          (t.condition==='entrance' || t.condition==='choice' && answer.goal?.target===inquiry.personId))
        : undefined;
      if(here?.condition==='choice' && here.node) {
        talk.lines.push(here.text,...(here.node.reading?.paragraphs ?? []));
        if(here.node.reading && !here.read) queueMicrotask(()=>{
          if(this.inquiry===inquiry && el<HTMLDialogElement>('dialog').open)
            void this.world.perform(draft=>draft.hearTopic(inquiry.personId,here.topicId)).catch(this.actionError);
        });
        talk.replies.push(...this.choiceReplies(answer.regionId,here.node,talk.notes),btn('refuse:'+answer.regionId+':'+here.node.id,'这件事我不参与'));
      } else {
        const passage=here?.passage && here.episode?.episode.site;
        if(answer.account) {
          talk.context='翻开《河岸行记》，讲给'+(this.talking?.name??'老朋友')+'听';
          talk.retelling=answer.title;
          talk.lines.push(answer.account);
        }else talk.lines.push(passage?here.text:answer.reply);
        if(answer.detail && !passage) talk.notes.push(answer.detail);
        if(answer.recall && this.director.syncProblem)talk.notes.push(this.director.syncProblem);
        if(passage) talk.replies.push(btn('passage:'+answer.regionId,passage.passage));
        if(answer.goal && !answer.goal.done && !answer.recall) talk.replies.push(btn('news-track','在手记里记下去处'));
        if(here?.node) talk.moreReplies.push(btn('refuse:'+answer.regionId+':'+here.node.id,'这件事我不参与'));
      }
      const key=inquiry.id+'|'+answer.hash;
      if(this.heardInquiry!==key) queueMicrotask(()=>{
        if(this.inquiry!==inquiry || this.heardInquiry===key || document.hidden || !document.hasFocus() || !el<HTMLDialogElement>('dialog').open) return;
        this.heardInquiry=key;
        void this.world.perform(draft=>draft.hearNews(inquiry,answer.hash)).catch(()=>{
          if(this.heardInquiry===key) this.heardInquiry=undefined;
          this.actionError();
        });
      });
    } else {
      const state=this.world.state;
      const chapter=currentChapter(state);
      const asked=inquiry.personId===river.elder && state.intentEvents?.[river.elder]===inquiry.subjectEventId ? state.elderLead : undefined;
      const closure=this.director.status?.continuationNotice;
      const failed=this.director.status?.recent?.slice().reverse().find(j=>
        (j.triggerEventId===inquiry.subjectEventId || j.topicEventIds?.includes(inquiry.subjectEventId)) &&
        ['failed','timed_out','interrupted','asset_gap','capability_gap'].includes(j.stage));
      const localGap=this.director.status?.mode==='mock' && this.director.status.recent?.find(j=>
        j.stage==='capability_gap' && j.triggerEventId===inquiry.subjectEventId);
      if(closure?.eventId===inquiry.subjectEventId) talk.lines.push(closure.text);
      else if(localGap && state.whitebriar?.destination?.eventId===inquiry.subjectEventId)
        talk.lines.push('这张路引还画不出你说的地方。公会的悬赏厅和旧王道的商队已有消息，可以在这里改写第一站。');
      else if(failed) talk.lines.push(generationFailure(failed.stage,failed.checkpoint?.errors,failed) ?? '这段路还没有接通。');
      else if(this.director.syncProblem) talk.lines.push(this.director.syncProblem);
      else if(chapter?.kind==='chapter' && chapter.intentEventId===inquiry.subjectEventId) {
        talk.lines.push('这趟路还没有回信。等一等，或过会儿再来看看。');
        talk.notes.push(chapter.goal);
      }
      else if(inquiry.personId===white.gate) talk.lines.push('关门已经打开。路引上的下一处还没接入。');
      else if(this.newsWait) talk.lines.push('有回音我就招呼你。');
      else if(asked) {
        talk.lines.push((typeof asked==='string'?elderRoutes[asked].subject:'你托我打听的那件事')+'还没有回信。');
        if(typeof asked!=='string') talk.notes.push(asked.words);
      } else {
        talk.lines.push('我这里还没听到新消息。');
        const lead=goals(state,this.world.catalog).find(g=>!g.done && g.area===state.player.region && g.target && g.target!==inquiry.personId);
        if(lead) talk.notes.push(lead.text);
      }
      if(failed && !this.director.expectingNews(inquiry.subjectEventId)) {
        if(failed.draftExhausted) talk.replies.push(btn('menu-generation','重新委托作者'));
        else if(failed.canResume && failed.checkpoint?.draftHash) talk.replies.push(btn('menu-generation','查看保留的草稿'));
        else if(this.director.canRetry(failed)) talk.replies.push(btn('generation-retry','重试当前路引'));
        else talk.replies.push(btn('menu-generation','看看眼下能做什么'));
      }
      const activities=availableActivities(state,this.world.catalog,inquiry.personId).filter(item=>{
        const id=openingActivityId.safeParse(item.id);
        return !id.success || canGuideOpeningActivity(state,this.world.catalog,id.data);
      });
      const nearby=inquiry.personId===white.gate?white.watchSignals:inquiry.personId===white.ivy?white.saddle:undefined;
      const activity=activities.find(a=>a.id===nearby) ?? activities[0];
      if(activity) {
        talk.notes.push(activity.action);
        talk.replies.push(btn('news-activity:'+activity.id,'先去办「'+activity.title+'」'));
      } else if(!failed) talk.notes.push('眼下没有可直接去做的事。你可以在这里等回信，也可以保存后再来。');
      if(!talk.replies.some(reply=>reply.includes('menu-generation'))) talk.moreReplies.push(btn('menu-generation','查看新地图进度'));
      if(!this.newsWait && !this.director.syncProblem && closure?.eventId!==inquiry.subjectEventId && this.director.expectingNews(inquiry.subjectEventId))
        talk.replies.push(btn('news-wait',inquiry.personId===white.gate?'在关门旁等路引':'我在这里听回信'));
    }
    talk.replies.push(btn('close','我先去别处看看'),btn('news-back','聊点别的'));
    return talk;
  }
  private finishNewsWait(reason:WaitEnd) {
    const wait=this.newsWait;
    if(!wait) return;
    this.newsWait=undefined;
    if(reason==='hidden' && this.inquiry===wait.inquiry)this.paintDialog();
    const endedAt=Date.now(),ms=Math.max(0,Math.round(performance.now()-wait.start));
    void wait.record.then(id=>{
      if(id) return this.world.perform(draft=>draft.endNewsWait(wait.inquiry,id,ms,endedAt,reason));
    }).catch(this.actionError);
  }
  private choiceReplies(regionId:string,node:Moment,notes:string[]) {
    const region=this.world.catalog.get(regionId);
    const depart=gateDeparture(this.world.state,region);
    return node.choices.map((c,i)=>{
      const cost=c.pay?' · '+c.pay.amount+' '+{herb:'草药',grain:'粮食',gold:'金币'}[c.pay.item]:'';
      const problem=episodeChoiceProblem(this.world.state,this.world.catalog,region,node,i);
      if(problem) notes.push(c.label+'。'+problem);
      if(depart?.node===node.id && depart.index===i) return btn('passage:'+regionId,c.label,false,!!problem);
      const command=['event',regionId,node.id,i];
      if(region.episode?.choiceContract && region.contentHash) command.push(region.contentHash);
      const resting=region.episode&&fixtureActionAt(region.episode,node.id,i)?.kind==='rest-stage';
      if(resting)
        notes.push(stageStatus(this.audio.stageElapsed)+' · 已在现场 '+Math.floor(this.audio.stageElapsed/1000)+' 秒。');
      const resume=fieldTrial(region.episode,node) && !!this.world.trialProgress(regionId,node.id);
      return btn(command.join(':'),c.label+cost,resume,!!problem);
    });
  }
  private addWorldEvents(talk: Dialogue, person: Place) {
    const state=this.world.state, catalog=this.world.catalog;
    if(person.id===white.gate && !state.whitebriar?.victory) return;
    const here=catalog.get(state.player.region),field=fieldOpen(state,here),hash=here.contentHash;
    const location=fieldAt.safeParse(person.id.split('/').at(-1));
    if(hash&&field&&location.success){
      const row=state.fields?.[hash],activity=replayField(field,row);
      const choices=fieldOptions(field,activity,location.data,state.whitebriar?.vale?.bell);
      const options=choices.map(option=>({
        o:option,cmd:['field',hash,row?.count??0,location.data,option.key].join(':')
      }));
      const selected=options.find(item=>item.cmd===this.fieldConfirm);
      if(selected?.o.confirm){
        talk.lines=[selected.o.confirm];
        talk.notes=[];
        talk.replies=[btn('settle:'+selected.cmd,'确定 · '+selected.o.label,true),btn('field-back','先不决定')];
        talk.moreReplies=[];
        return;
      }
      talk.lines=[person.text??field.goal];
      talk.notes=[activity.text];
      if(activity.lamp!=='off')talk.notes.push('通电 · '+field.channels[activity.lamp==='left'?0:1]);
      if(field.kind==='audit')talk.notes.push((activity.reported?'七号':'号码未知')+'　'+(activity.punch?'三角孔':'孔形未知'));
      if(activity.shield)talk.notes.push('铜铃还可以挡一次。');
      talk.replies=options.map(({o:option,cmd},index)=>btn(cmd,option.label,!index));
      talk.moreReplies=[];
      if(!options.length)talk.notes.push('回到中间的操作台，看看下一步。');
      if(activity.signal)signalTalk(talk,field,location.data,activity,
        options.some(o=>o.cmd===this.signalDial?.cmd)?this.signalDial:undefined);
      return;
    }
    if(person.id.endsWith('/ke')){
      const letter=keChoices(state,here);
      if(letter&&letter.proof.ke===person.id){
        talk.notes.push(letter.message);
        for(const option of letter.options)talk.replies.push(btn('letter-ke:'+option.key,option.label));
        if(state.nightLetter?.status==='ask'&&!letter.end)talk.replies.push(btn('upcoming-open','看看去记忆城的路'));
      }
    }
    talk.notes.unshift(...evidenceNotes(state,person.id));
    if(this.revising) return;
    for(const promise of Object.values(state.promiseLedger ?? {})) {
      if(promise.state!=='deferred' || !promise.defer || !promise.revisitRefs.includes(person.id)) continue;
      talk.notes.push('尚未兑现的约定 · '+promise.defer.remaining);
      talk.moreReplies.push(btn(['refuse',promise.regionId,promise.defer.nextStepNodeId].join(':'),'放弃这项约定'));
    }
    const ranked=[...groupedQuestPins(state,catalog).values()].find(p=>p.targetId===person.id)?.entries ?? [];
    const priority=(id?:string)=>ranked.reduce((rank,e)=>e.goalId===id?Math.min(rank,e.kind==='tracked'?0:e.kind==='turn_in'?1:2):rank,3);
    const rank=(t:ReturnType<typeof topicsAt>[number])=>{
      // A new consequence at a shared sign or resident deserves one reading.
      // The active choice stays on the first set of replies and leads on return.
      if(t.condition==='witness' && !t.read && !t.episode?.node) return -1;
      return t.condition==='choice'?priority(t.episode?.region.id):3;
    };
    const topics=topicsAt(state,catalog,person).sort((a,b)=>rank(a)-rank(b));
    const chosen=openingTopic(topics,this.currentTopic);
    const game=siteGame(state,catalog,person);
    // A witness may own the first line just as the next road opens at the same
    // place. Keep their outcome visible and surface the actual, open passage.
    const chapter=currentChapter(state);
    const departures=chapter&&!chapter.result&&chosen?.condition==='witness'
      ?chapterRegions(state,catalog,chapter):[];
    for(const t of topics) if(t!==chosen) {
      const e=t.episode;
      if(t.condition==='entrance'&&t.passage&&e?.episode.site&&t.node&&
        departures.some(r=>r.id===e.region.id)&&!gateDeparture(state,e.region)){
        talk.replies.unshift(btn('passage:'+e.region.id,e.episode.site.passage,true));
      }
      const link=btn('topic:'+t.topicId,t.title);
      if(t.repeat==='recall' && t.read) talk.memories.push(link);
      else if(t.condition==='choice' && priority(t.episode?.region.id)<3)talk.replies.push(link);
      else talk.moreReplies.push(link);
    }
    if(!chosen) {
      if(game?.practice && game.text) {
        talk.lines=[game.text];
        talk.replies.unshift(btn('practice',instrumentJob(game.practice,this.talking?.name??'')[2],true));
        if(game.practice==='echo' && !chimes(game.practice,this.talking?.name??'') && !marineTrial(game.practice,this.talking?.name??''))talk.replies.push(btn('strings-free','让木鸟走弦'));
      }
      // An installed witness remembers the outcome on later visits too.
      const reply=topics.find(t=>t.condition==='witness' && t.read && t.episode?.region.id===state.player.region);
      if(reply && talk.lines.length===1 && talk.lines[0]===person.text) talk.lines=[reply.text];
      if(person.id===river.miller && topics.some(t=>t.condition==='shipment' && t.read)) talk.lines[0]='“来啦。你今天想打听磨坊，还是看看北驿的货？”';
      return;
    }
    this.currentTopic=chosen.topicId;
    // The static introduction is only a fallback. Do not read it a second
    // time or replay yesterday's request after a witness reports the result.
    if(talk.lines.length===1 && (talk.lines[0]===chosen.text ||
        (chosen.passage && person.kind==='sign' || (chosen.condition==='witness'||game) && chosen.episode?.region.id===state.player.region) &&
        talk.lines[0]===person.text && !person.fixture)) talk.lines.length=0;
    const paragraphs=chosen.condition==='choice' ? chosen.node?.reading?.paragraphs ?? [] : [];
    const e=chosen.episode,n=chosen.node;
    if(e && n?.trial==='beacon' && chosen.condition==='choice'){
      const {lights}=beaconState(e.region.seed,this.world.trialProgress(e.region.id,n.id));
      talk.lines.unshift(...[chosen.text,...paragraphs].map(text=>beaconReading(text,lights)));
      talk.notes.unshift('灯盘 · 已亮 '+lights+' / 9');
    }else talk.lines.unshift(chosen.text,...paragraphs);
    if(e) {
      const primary:string[]=[];
      if(chosen.condition==='choice' && n) primary.push(...this.choiceReplies(e.region.id,n,talk.notes));
      if(chosen.passage && e.episode.site && !gateDeparture(state,e.region)) {
        const separate=chosen.condition==='choice' && !e.past.length;
        if(separate) talk.moreReplies.push(btn('passage:'+e.region.id,'只去「'+e.region.name+'」看看，先不接这件事'));
        else primary.push(btn('passage:'+e.region.id,e.episode.site.passage));
      }
      if(game?.practice)primary.push(btn('practice',instrumentJob(game.practice,this.talking?.name??'')[2]));
      if(game?.practice==='echo' && !chimes(game.practice,this.talking?.name??'') && !marineTrial(game.practice,this.talking?.name??''))primary.push(btn('strings-free','让木鸟走弦'));
      if(n && (chosen.condition==='choice' || chosen.condition==='entrance')) {
        const refuse=btn(['refuse',e.region.id,n.id].join(':'),'这件事我不参与');
        // At a working site, leave the actual tools ahead of the option to walk away.
        if(chosen.condition==='entrance'&&chosen.passage&&e.episode.field)talk.moreReplies.push(refuse);
        else if(n.on==='work' && !primary.length) talk.replies.push(refuse);
        else if(n.on==='choice' && n.choices.some(c=>!c.next) && n.choices.some(c=>c.next))
          talk.moreReplies.push(refuse);
        else primary.push(refuse);
      }
      if(chosen.condition==='entrance' && e.episode.route && e.open) {
        const edges=Object.values(catalog.connections).filter(c=>c.id.startsWith(e.region.id+'/road-') && c.open);
        const names=[...new Set(edges.flatMap(c=>c.ends.filter(p=>p.region!==e.region.id).map(p=>catalog.get(p.region).name)))];
        if(names.length) talk.notes.unshift(e.episode.route.label+'已经通行，可以从'+names.join('或')+'的路口步行过去。');
      }
      talk.replies.unshift(...primary);
    }
    if(!chosen.read) queueMicrotask(()=>{
      if(!document.hidden && el<HTMLDialogElement>('dialog').open && this.talking?.id===person.id && this.currentTopic===chosen.topicId)
        void this.world.perform(draft=>draft.hearTopic(person.id,chosen.topicId)).catch(this.actionError);
    });
  }
  private interactionDialogue(panel: 'elder' | 'merchant' | 'ferryman' | 'look' | 'letter' | 'routes', person?: Place) {
    const world = this.world, state = world.state, routes = this.ferryRoutes();
    if(panel==='merchant' && person?.id===white.wagon && state.whitebriar?.victory) {
      const stock=dialogue();
      stock.lines.push('车轮装稳了，今天这一车随你挑。路上采的草药也收。');
      stock.shop={title:'马车上的补给',goods:shopGoods(state,this.side,person.id,this.quantity)};
      return stock;
    }
    const frontier=person && whiteDialogue(state,person.id,this.world.catalog);
    if(frontier && state.whitebriar?.destination) {
      if(person?.id===white.gate || person?.id===white.ivy) {
        const first=firstStopSite(state,this.world.catalog);
        frontier.waybill=!first || !state.facts.visited.includes(first.id);
      }
      if(person?.id===white.saddle || person?.id===white.watchSignals || person?.id===white.boat) {
        const first=firstStopSite(state,this.world.catalog);
        frontier.waybill=!first || !state.facts.visited.includes(first.id);
      }
    }
    if(frontier) return frontier;
    const region = world.catalog.get(state.player.region);
    if (panel === 'look' && region.mechanic && person?.id === region.mechanic.objectId)
      return this.gateDialogue(region, person);
    if(panel==='elder' && this.revising) {
      const talk=dialogue();
      elderDialogue(talk,state,true);return talk;
    }
    const talk = person && panel !== 'letter' && panel !== 'routes'
      ? storyDialog(world, person, routes, this.reported, this.passage) : dialogue();
    switch (panel) {
      case 'elder':
        elderDialogue(talk, state, this.revising);
        break;
      case 'merchant':
        if (!talk.lines.length) talk.lines.push(person?.text ? sceneText(person, state)
          : state.activePackages.some(ref => ref.anchorId === NORTH_GATE)
            ? '“北路通了。粮食和草药，我照旧按牌价收。”'
            : '“米斗在这头，草药在那头。你是来添口粮，还是来卖东西？”');
        talk.shop = { title: person?.text && person.id!==river.merchant ? person.name + '的货摊' : titles.merchant,
          goods: this.ruleMerchant() ? this.pricePanel() : shopGoods(state, this.side, person?.id,this.quantity) };
        break;
      case 'ferryman':
        if (this.journey.job) this.addLetter(talk, true);
        else {
          if (!talk.lines.length) talk.lines.push('“我叫阿芦，在这儿摆渡好多年了。野麦长在镇东，草药多在水边。林子深处有苔团，等它蹦到跟前再挥剑。”');
          talk.notes.push('渡口营火能恢复全部体力，也会让采过的植物重新长出。');
          talk.replies.push(btn('close', '记下了'));
        }
        if ((!this.journey.job || ['failed', 'cancelled', 'interrupted'].includes(this.journey.job.stage)) &&
            !state.activePackages.some(ref => ref.anchorId === NORTH_GATE))
          talk.replies.push(btn('open-letter', '托阿芦给北岸捎句话'));
        this.addWaterErrand(talk);
        break;
      case 'look':
        if (person?.id === 'seed/north-road/exit' && this.journey.job) this.addLetter(talk, true);
        else if (person?.kind === 'overlook' && state.ferryErrand === 'seen') {
          talk.lines.push('石柱上的第二道刻痕刚刚露出来，水线已落到刻痕下方。可以回渡口告诉阿芦了。');
          talk.replies.push(btn('close', '记下水痕'));
        } else {
          if (person && world.catalog.get(state.player.region).story?.giverId !== person.id) {
            const current=displayedClue(world.catalog.get(state.player.region),world.catalog.locate(person.id)?.place ?? person,state.decisions);
            const fixture=current.fixture && siteInteraction(state,world.catalog,current);
            talk.lines.push(...(fixture?.text?[fixture.text,sceneText(current,state)]:[sceneText(current,state)]));
          }
          talk.replies.push(btn('close', '继续探索'));
        }
        break;
      case 'letter': this.addLetter(talk); break;
      case 'routes': this.addRoutes(talk, routes); break;
    }
    if ((panel === 'ferryman' || (panel === 'look' && person && person.id === world.ferryCrew()?.id)) && routes.length)
      talk.replies.push(btn('show-routes', '查看渡口航线', true));
    if (state.waterDay && person && (panel === 'look' || panel==='elder' || (panel === 'merchant' && state.player.region === 'road'))) {
      const d=state.waterDay,actions=waterActionsAt(person.id,d), status=waterStatus(person.id,state);
      if(status) talk.notes.push(status);
      if(person.id===river.elder && !state.elderLead && !this.revising && state.quest.stage==='available')
        talk.notes.push('井西水尺上有一道新泥印。谷生在磨轮旁，苗师何青在镇东林地。');
      talk.replies.unshift(...actions.map(a=>{
        const missing=a==='bake'?!serviceOpen(state,river.mill) || !state.player.bag.grain:a==='make-balm'?!serviceOpen(state,river.bed) || !state.player.bag.herb:
          a==='barter-grain'?!state.player.bag.herb || d.stock.northGrain<2:a==='barter-herb'?!state.player.bag.grain || !d.stock.northHerb:
          a==='sell-herb'?!state.player.bag.herb || d.stock.northGold<3:a==='aid-mill'?!state.player.bag.grain:a==='aid-nursery'?!state.player.bag.herb:false;
        const closed=(a.startsWith('barter-') || a==='sell-herb') && !serviceOpen(state,river.freight);
        return btn('water:'+a,waterLabel(a,person.id),false,missing || closed);
      }));
      if(person.id===river.freight && deliveredCargo(d).length) talk.replies.unshift(btn('cargo:list','翻开到货簿'));
    }
    return talk;
  }
  private gateWaterline(reading?: MechanicResult['ui']) {
    if (!reading) return '';
    return '<p>'+escapeHtml(reading.status)+'</p><p><b>'+
      escapeHtml(reading.meters.map(v=>v.label+' '+v.value).join('　'))+'</b><br>'+
      escapeHtml(reading.trend)+'　'+escapeHtml(reading.risk)+'</p>';
  }
  private gateDialogue(region: Region, person: Place) {
    const talk = dialogue(), rule = region.mechanic!, m = this.world.state.mechanisms![rule.moduleId];
    if (m.suspended) {
      talk.lines.push(m.suspended);
      talk.replies.push(btn('close', '离开机关'));
      return talk;
    }
    const preview = this.gatePreview, reading = preview?.steps.at(-1)?.result.ui ?? this.gateReading ?? m.ui;
    talk.lines.push(person.text ?? person.name);
    if (preview && preview.action.kind === 'interact') {
      const control = rule.controls.find(c => c.key === preview.action.targetId)!;
      talk.notes.push('将把' + control.label + '调至 ' + preview.action.value + ' 档。');
      talk.replies.push(btn('gate-confirm', '扳到这个开度', true, this.gateBusy),
        btn('gate-back', '重新选档', false, this.gateBusy));
    } else {
      talk.composer = '<div class="gate-controls">' + rule.controls.map(c => {
        const last = Object.values(m.receipts).reverse().find(r => r.action.targetId === c.key)?.action;
        const value = last?.kind === 'interact' ? last.value : m.state[c.key] ?? c.min;
        const draft = this.gateValues.get(c.key) ?? String(Math.max(c.min, Math.min(c.max, value)));
        return '<div><label for="gate-' + c.key + '">' + escapeHtml(c.label) + '</label>' +
          '<input type="number" data-gate="' + c.key + '" id="gate-' + c.key + '" min="' + c.min + '" max="' + c.max +
          '" step="1" value="' + escapeHtml(draft) + '"><span>档</span>' +
          btn('gate-preview:' + c.key, '预看' + c.label, false, this.gateBusy) + '</div>';
      }).join('') + '</div>';
    }
    talk.composer='<section id="gate-reading" aria-label="机关水尺">'+this.gateWaterline(reading)+'</section>'+(talk.composer ?? '');
    talk.replies.push(btn('close', '回到渠边看水势'));
    return talk;
  }
  private async operateGate(command: string) {
    const region = this.world.catalog.get(this.world.state.player.region);
    if (!this.mechanisms || !region.mechanic || this.talking?.id !== region.mechanic.objectId || this.gateBusy) return;
    if (command === 'gate-back') { this.gatePreview = undefined; this.message = ''; this.paintDialog(); return; }
    const visit = this.tradeVisit;
    this.gateBusy = true;
    try {
      if (command.startsWith('gate-preview:')) {
        const key = command.slice('gate-preview:'.length), input = el<HTMLInputElement>('gate-' + key);
        if (!input?.checkValidity() || !Number.isSafeInteger(input.valueAsNumber)) throw Error('请选择牌上范围内的整数档位。');
        const turn = await this.mechanisms.preview(region.id, key, input.valueAsNumber);
        if (visit === this.tradeVisit) { this.gatePreview = turn; this.message = ''; }
      } else if (command === 'gate-confirm' && this.gatePreview) {
        const result = await this.mechanisms.confirm(this.gatePreview);
        if (visit !== this.tradeVisit) return;
        if (result.ok) { await this.close(); this.toast(result.text); }
        else { this.audio.play('fail');this.gatePreview = undefined; this.message = result.text; }
      }
    } catch (error) {
      if (visit === this.tradeVisit) {
        this.audio.play('fail');
        this.message = error instanceof Error ? error.message : '这次操作未能保存。';
        if (error instanceof MechanicConflict) this.gatePreview = undefined;
      }
    } finally {
      if (visit === this.tradeVisit) { this.gateBusy = false; this.paintDialog(); }
    }
  }
  private startStringWalk(command:string){
    this.windowMusic?.stop();
    this.windowMusic=new StringWalk(command,(n,root)=>this.audio.note(n,root));
    this.message='';this.paintDialog();
  }
  private startTrial(command:string,kind:TrialKind,seed:number,optional=false) {
    this.trial?.stop();
    const [,id,node,,hash]=command.split(':');
    const moves=hash?this.world.trialProgress(id,node):undefined;
    const keep=hash?(log:number[])=>{
      void this.world.perform(w=>w.noteTrial(id,node,hash,log)).catch(this.actionError);
    }:undefined;
    const bells=chimes(kind,this.talking?.name??'');
    this.trial=new FieldTrial(command,kind,seed,()=>this.paintDialog(),n=>bells?this.audio.chime(n):this.audio.note(n),moves,keep,optional,bells,marineTrial(kind,this.talking?.name??''));
    this.message=moves?.length?'接着上回的进度。':'';this.paintDialog();
    if(kind==='echo' && !moves?.length) this.trial?.input('play');
  }
  private async action(command: string) {
    if(command==='world-trip' && this.currentPanel==='journal'){
      const {openJourney}=await import('./world-lab');
      await openJourney(this.world,this.audio.settings);
      if(this.currentPanel==='journal')this.paintDialog();
      return;
    }
    if (this.restoring || this.world.activating || this.settlingPanel || this.submittingReading) return;
    if(command.startsWith('sky:'))return this.skyAction(command.slice(4));
    if(command.startsWith('book-group:'))window.clearInterval(this.starSong);
    if(command==='sketch:find' && (this.currentPanel==='journal'||this.talking)){
      const {state,catalog}=this.world;
      const pool=state.whitebriar && shoal(catalog,catalog.get(state.player.region));
      if(pool){
        await this.close();
        this.scene?.walkToWater();
      }
      return;
    }
    if(this.sketch){
      if(command==='sketch:leave')await this.close();
      else if(command==='sketch:album'){this.book.showFish(this.world.state);this.open('journal');}
      else if(command.startsWith('sketch:'))this.sketch.input(command.slice(7));
      return;
    }
    if(command==='listen-line') {
      if(this.currentVoice && this.audio.voiceEnabled) {
        if(this.audio.speaking)this.audio.stopVoice();
        else this.audio.speak(this.currentVoice,this.voiceButton);
        this.voiceButton();
      }
      return;
    }
    if(command==='supply-cart'){
      const s=this.world.state;
      if(s.whitebriar?.victory && s.player.region===white.village && this.talking?.id===white.wagon && inReach(s.player,this.talking))
        this.open('merchant',this.talking);
      return;
    }
    if(this.lights){
      if(command==='lights:back')this.back();
      else if(command.startsWith('lights:'))await this.lights.input(command.slice(7));
      return;
    }
    if(command==='lights:enter'){
      const {state,catalog}=this.world;
      if(this.talking?.id!==white.mara || state.player.region!==white.village || !inReach(state.player,this.talking))return;
      const rows=lightStories(state,catalog);
      if(rows.length<3)return;
      this.resetReading();this.message='';
      this.lights=new RiverLights(rows,this.audio,(slips,answers,keep)=>
        this.submitReading(draft=>draft.launchLights(slips,answers,keep)));
      this.paintDialog();this.audio.play('book-open');return;
    }
    if(this.fireside){
      const active=this.fireside,tale=active.choice;
      if(command==='inn:back')this.back();
      else if(command==='inn:rest' && tale){
        const result=await this.submitReading(draft=>draft.stayAtInn(tale.id,active.nights));
        if(result.ok){await this.close();this.toast(result.text);}
        else {this.message=result.text;this.paintDialog();}
      }
      else if(command.startsWith('inn:'))active.input(command.slice(4));
      return;
    }
    if(command==='inn:enter'){
      const {state,catalog}=this.world;
      if(this.talking?.id!==white.mara || state.player.region!==white.village || !inReach(state.player,this.talking))return;
      const tales=innTales(state,catalog);
      if(!tales.length)return;
      this.resetReading();this.message='';
      this.fireside=new Fireside(tales,state.facts.rests,!!state.whitebriar?.vale?.bond,this.audio);
      this.paintDialog();this.audio.play('book-open');return;
    }
    if(this.musicBox){
      if(command==='box:back')this.back();
      else if(command.startsWith('box:')) this.musicBox.input(command.slice(4));
      return;
    }
    if(command==='box:open') {
      const {state,catalog}=this.world;
      if(this.talking?.id!==white.mara || state.player.region!==white.village || !inReach(state.player,this.talking))return;
      const letters=songLetters(state,catalog);
      if(!letters.length)return;
      this.resetReading();this.message='';
      this.musicBox=new MusicBox(letters,this.audio);
      this.paintDialog();this.audio.play('book-open');return;
    }
    let moves:number[]|undefined,followPlan=false;
    let played=false,practice:import('../contracts/continuity').Practice|undefined;
    if(command==='card:again'){
      this.album.listen(el('dialog-body'),this.readingResult?.postcard);return;
    }
    if(command==='card:open'){
      const studio=this.talking&&atStudio(this.world.state,this.world.catalog,this.talking.id);
      if(!studio || this.windowMusic || this.trial || this.readingFromLog || this.inquiry ||
        !this.shownTalk?.replies.some(r=>r.includes('"card:open"')))return;
      this.windowMusic=new PostcardPlay(studio,this.audio);
      this.message='';this.paintDialog();
      el('dialog-body').querySelector<HTMLButtonElement>('.postcard button:enabled')?.focus({preventScroll:true});
      return;
    }
    if(this.windowMusic instanceof PostcardPlay){
      const play=this.windowMusic;
      if(command==='card:back'||command==='card:keep'&&play.site.previous){
        play.stop();this.windowMusic=undefined;this.paintDialog();return;
      }
      if(command==='card:keep'&&play.finished){
        const result=await this.submitReading(draft=>draft.leavePostcard(play.site.placeId,play.site.hash,
          play.moves,play.practice.finish('card-'+play.site.stop,false)));
        if(result.reading)this.openReading(result.reading);
        else {this.message=result.text;this.paintDialog();}
        return;
      }
      if(command.startsWith('card:')){play.input(command.slice(5));return;}
    }
    if(command.startsWith('beats:')){
      if(!this.windowMusic)return;
      if(command==='beats:back'){
        this.windowMusic.stop();this.windowMusic=undefined;this.paintDialog();return;
      }
      const event=this.windowMusic.input(command.slice(6));
      if(!event)return;
      const g=this.windowMusic instanceof Handwork?this.windowMusic.job:undefined;
      practice=this.windowMusic.practice.finish(g?(g.kind==='routine'||g.kind==='shore'?g.task:g.kind):
        this.windowMusic instanceof StringWalk?'strings':'rhythm',command==='beats:auto');
      this.windowMusic.stop();this.windowMusic=undefined;
      played=true;command=event;
    }
    if(command==='practice'||command==='strings-free') {
      const {state,catalog}=this.world,at=this.talking && catalog.locate(this.talking.id);
      if(!at || state.player.region!==at.region.id || !inReach(state.player,at.place))return;
      const game=siteGame(state,catalog,at.place);
      if(!game?.practice)return;
      if(command==='strings-free'){
        if(game.practice==='echo' && !chimes(game.practice,this.talking?.name??'') && !marineTrial(game.practice,this.talking?.name??''))this.startStringWalk(command);
        return;
      }
      const seed=nextTrialSeed(game.practice,this.practiceSeeds.get(at.place.id) ?? at.region.seed);
      this.practiceSeeds.set(at.place.id,seed);
      this.startTrial(command,game.practice,seed);
      return;
    }
    if(command.startsWith('trial:')) {
      const trial=this.trial;
      if(!trial) return;
      if(command==='trial:back') {
        trial.stop();this.trial=undefined;this.paintDialog();return;
      }
      followPlan=trial.optional && command==='trial:diagram';
      if(!followPlan) moves=trial.input(command.slice(6));
      if(!moves && !followPlan) return;
      command=trial.command;
      practice=trial.practice.finish(trial.kind,followPlan);
      trial.stop();this.trial=undefined;
      if(command==='practice') {
        this.message='又解开了一盘，用了 '+trial.turns+' 步。';
        this.paintDialog();
        return;
      }
    }
    if(command==='direct-depart' && this.currentPanel==='journal'){
      const note=directDeparture(this.world.state,this.world.catalog);
      if(!note)return;
      this.director.trace.demand('direct');
      this.message=note.action;this.paintDialog();return;
    }
    if(command==='trip-leave' && this.currentPanel==='journal') {
      const result=await this.world.perform(d=>d.leaveTrip());
      this.message=result.text;this.paintDialog();return;
    }
    if(command.startsWith('offer-')) {
      const key=command.slice(6,command.indexOf(':')),trigger=command.slice(command.indexOf(':')+1);
      if(!['now','follow','later','refused'].includes(key))return;
      const card=[...el('dialog-body').querySelectorAll<HTMLElement>('[data-offer]')].find(e=>e.dataset.offer===trigger);
      if(!card?.getClientRects().length)return;
      const result=await this.director.answerInvitation(trigger,key==='now'||key==='follow'?key:key==='later'?'later':'refused');
      this.invitations.disconnect();
      this.message=result.text;
      this.paintDialog();
      return;
    }
    if(command.startsWith('consider:')){
      const road=possibleRoads(this.world.state,this.world.catalog).find(item=>item.id===command.slice(9));
      const input=el<HTMLInputElement>('upcoming-intent');
      if(road&&input&&!this.writing){
        input.value=road.words;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.focus();
      }
      return;
    }
    if(command.startsWith('letter-ke:')){
      const result=await this.performAction(draft=>draft.nightLetter(command.slice(10) as LetterKey));
      await this.close();
      this.toast(result.text);
      return;
    }
    if(command==='field-back'){
      this.fieldConfirm=undefined;
      this.signalDial=undefined;
      this.audio.stopBeats();
      this.paintDialog();
      return;
    }
    if(/^rehear:[sl]{3}$/.test(command)&&this.currentPanel==='journal'){
      this.audio.threeBeats(command.slice(7));
      return;
    }
    if(command.startsWith('dial:')){
      const dial=this.signalDial;
      if(!dial)return;
      if(command==='dial:try'){
        dial.preview=dial.code;
        this.audio.threeBeats(dial.code);
        this.paintDialog();
        el('talk-compose').querySelector<HTMLButtonElement>('[data-act="dial:commit"]:enabled')?.focus();
        const pads=el('talk-compose').querySelector<HTMLElement>('.beat-pads');
        if(pads){
          pads.classList.remove('playing');
          void pads.offsetWidth;
          pads.classList.add('playing');
        }
        return;
      }
      if(/^dial:[012]$/.test(command)){
        this.audio.stopBeats();
        flipBeat(dial,Number(command.slice(-1)));
        this.paintDialog();
        el('talk-compose').querySelector<HTMLButtonElement>('[data-act="dial:try"]')?.focus();
        return;
      }
      if(command!=='dial:commit'||dial.preview!==dial.code)return;
      command='settle:'+dial.cmd;
    }
    if(command.startsWith('field:')||command.startsWith('settle:field:')){
      // Never confirm a command rendered for an earlier revision, device or map.
      const settling=command.startsWith('settle:'),raw=settling?command.slice(7):command;
      const [,hash,count,at,key]=raw.split(':');
      const state=this.world.state,region=this.world.catalog.get(state.player.region);
      const spec=fieldOpen(state,region),row=state.fields?.[hash];
      if(!spec||hash!==region.contentHash||(row?.count??0)!==Number(count)||!this.talking?.id.endsWith('/'+at)){
        await this.close();
        return;
      }
      const activity=replayField(spec,row);
      const option=fieldOptions(spec,activity,at as FieldAt,state.whitebriar?.vale?.bell).find(item=>item.key===key);
      if(!option)return;
      const mode=tuneFromKey(key),dial=this.signalDial;
      if(mode&&(!settling||dial?.cmd!==raw||dial.preview!==dial.code)){
        const score=mode==='pact'?sharedScore(state,this.world.catalog):undefined;
        this.signalDial=startDial(raw,mode,activity,score);
        this.paintDialog();
        el('talk-compose').querySelector<HTMLButtonElement>('[data-act="dial:try"]')?.focus();
        return;
      }
      if(option.confirm&&(!settling||this.fieldConfirm!==raw)){
        this.fieldConfirm=raw;
        this.paintDialog();
        return;
      }
      const input=mode&&dial?key+'.'+dial.code:key;
      const result=await this.performAction(draft=>draft.fieldAction(at as FieldAt,input,hash,Number(count)));
      await this.close();
      if(result.ok&&mode&&dial)this.audio.threeBeats(dial.code);
      if(result.ok&&key==='sig-reveal'){
        const replies=replayField(spec,this.world.state.fields?.[hash]).signal?.replies;
        if(replies)this.audio.answerBeats(replies);
      }
      this.toast(result.text);
      return;
    }
    if(command==='upcoming-open') {
      this.book.showNextStop(this.world.state,this.talking?.id);
      this.open('journal');
      return;
    }
    if(command.startsWith('upcoming-')) {
      if(this.currentPanel!=='journal') return;
      if(command==='upcoming-retry' || command==='upcoming-extend') {
        const s=this.world.state,live=this.director.status?.upcomingPlan,job=live?.generation,plan=displayedPlan(s,this.world.catalog);
        if(!plan || !live || live.planId!==plan.planId || live.revision!==plan.revision ||
            nextStopStatus(s,live)!=='failed' || !job?.canResume) return;
        const extend=command==='upcoming-extend';
        if(extend!==((job.budget?.remainingProductionMs===0 || !!job.budget?.reserveForReviewMs)) || extend && !job.budget?.initialLimitMs) return;
        await this.director.controlDraft('resume',job,extend?Math.min(120000,job.budget!.initialLimitMs):undefined,true);
        if(this.currentPanel==='journal') {this.message='已请求从保留的草稿继续。';this.paintDialog();}
        return;
      }
      const input=document.getElementById('upcoming-intent') as HTMLInputElement|null;
      let result:Result;
      if(command==='upcoming-cancel') result=await this.world.perform(d=>d.cancelUpcomingPlan());
      else if(command==='upcoming-depart') result=await this.world.perform(d=>d.requestUpcomingDeparture());
      else if(command==='upcoming-save' && input?.reportValidity()) {
        result=await this.world.perform(d=>d.reserveUpcomingPlan(input.value,this.book.nextStopOrigin));
      } else return;
      if(result.ok && input){input.value='';this.book.remember(this.world.state,input.id,'');}
      this.message=result.text;this.paintDialog();return;
    }
    if(command.startsWith('chapter-')) {
      if(command==='chapter-open') {
        this.book.showChapters(this.world.state);
        this.open('journal');
        return;
      }
      if(this.currentPanel!=='journal') return;
      const chapter=currentChapter(this.world.state);
      if(!chapter) return;
      if(command==='chapter-local') {
        const ids=chapterRegions(this.world.state,this.world.catalog,chapter).map(r=>r.id);
        const goal=goals(this.world.state,this.world.catalog).find(g=>ids.includes(g.id) && !g.done);
        if(goal) this.book.selectGoal(goal.id,this.world.state,this.world.catalog);
        else this.book.command('book-group:leads');
        this.paintDialog();
        return;
      }
      if(command==='chapter-pause' || command==='chapter-resume') {
        await this.director.setChapterPaused(command==='chapter-pause');
        this.paintDialog();
        return;
      }
      const [action,rawIndex]=command.split(':');
      const index=Number(rawIndex),input=document.getElementById('chapter-intent') as HTMLInputElement|null;
      if(action==='chapter-custom' && (!input || !input.reportValidity())) return;
      if((action==='chapter-decline' || action==='chapter-accept') && ![0,1].includes(index)) return;
      let result:Result;
      if(action==='chapter-accept' || action==='chapter-custom') {
        result=await this.director.beginChapter(input?.value ?? '',action==='chapter-accept'?index:undefined,input?.dataset.origin);
        if(result.ok) {this.book.finishVisit();this.book.showChapters(this.world.state);}
      }
      else if(action==='chapter-decline' || action==='chapter-abandon')
        result=await this.world.perform(draft=>draft.chapterDecision(action==='chapter-abandon'?'abandon':'decline',index));
      else return;
      if(this.currentPanel==='journal') {this.message=result.text;this.paintDialog();}
      return;
    }
    if(command==='reading-next' || command==='reading-prev') {
      this.advanceReading(command==='reading-next'?1:-1);return;
    }
    if(command.startsWith('reading-record:')) {
      const id=command.slice('reading-record:'.length),records=this.world.state.readingRecords;
      if(records && Object.hasOwn(records,id)) this.openReading(records[id],true);
      return;
    }
    if(command==='reading-refresh') {
      this.paintDialog();
      el('dialog-body').querySelector<HTMLElement>('.talk-reading')?.focus({preventScroll:true});
      return;
    }
    if(command==='reading-back') {this.returnToReadingLog();return;}
    if(command==='reading-resume') {
      this.resetReading();this.currentTopic=undefined;this.paintDialog();
      el('dialog-body').querySelector<HTMLElement>('.talk-reading')?.focus({preventScroll:true});
      return;
    }
    if(command==='generation-retry' && this.director.needsRetry) {
      await this.director.resume();
      await this.close();
      this.toast('已请作者再试一次。');
      return;
    }
    if(command==='generation-alternative') {
      const field=el<HTMLInputElement>('generation-intent');
      if(field) {field.value=this.alternativeWish();field.focus();field.select();}
      return;
    }
    if (['generation-stop','generation-change','generation-pause','generation-resume','generation-extend','generation-switch',
      'generation-query','generation-retry-stop'].includes(command)) {
      if(this.currentPanel!=='generation' || this.changingGeneration) return;
      const event=this.generationWish?.eventId;
      const job=event?this.jobForIntent(event):this.director.activeGeneration ?? this.director.status?.latest;
      const input=el<HTMLInputElement>('generation-intent');
      if(command==='generation-change' && (!input || !input.reportValidity())) return;
      const visit=this.tradeVisit;
      this.changingGeneration=true;
      this.updateGeneration();
      try {
        if(command!=='generation-stop'&&command!=='generation-change') {
          if(!job) return;
          const action=command==='generation-pause'?'pause':command==='generation-query'?'query':command==='generation-retry-stop'?'retry-stop':'resume';
          await this.director.controlDraft(action,job,command==='generation-extend'?Math.min(120000,job.budget!.initialLimitMs):undefined,
            command==='generation-switch' || action==='resume' && job.authorChanged?true:undefined);
          if(visit===this.tradeVisit) this.message='已提交请求。作者的回执会显示在上方。';
        } else if(command==='generation-stop') {
          await this.director.stopGeneration();
          if(visit===this.tradeVisit) this.message='这份路引已撤回。可以写下新的去处。';
        } else {
          const result=await this.director.changeDestination(input.value.trim());
          if(visit===this.tradeVisit) this.message=result.ok?
            currentChapter(this.world.state)?.kind==='chapter'?'旅程目标已保存。':'新路引已保存。':result.text;
        }
      } catch(error) {
        if(visit===this.tradeVisit) this.message='作者暂时没能完成这项操作。'+(error instanceof Error?error.message:'请稍后再看进度。');
      } finally {
        this.changingGeneration=false;
        if(visit===this.tradeVisit) {this.updateGeneration();el('dialog-feedback').textContent=this.message;}
      }
      return;
    }
    if(command.startsWith('news-ask:') && this.talking) {
      const visit=this.tradeVisit,person=this.talking.id,subject=command.slice('news-ask:'.length);
      const inquiry=await this.world.perform(draft=>draft.askForNews(person,subject));
      if(visit===this.tradeVisit && inquiry) {this.inquiry=inquiry;this.message='';this.paintDialog();void this.director.poll();}
      return;
    }
    if(command.startsWith('news-activity:') && this.talking) {
      const id=command.slice('news-activity:'.length),s=this.world.state,g=goals(s,this.world.catalog).find(g=>g.id===id);
      if(!g || g.done || g.declined) return;
      const view=describeGoal(s,this.world.catalog,g);
      if(!view.reachable || view.waiting || view.ended) return;
      const activity=openingActivityId.safeParse(id);
      const result=await this.world.perform(draft=>activity.success?draft.guideOpeningActivity(activity.data):draft.trackGoal(id));
      if(!result.ok) {el('dialog-feedback').textContent=result.text;return;}
      await this.close();this.toast(view.action);return;
    }
    if(this.inquiry && command.startsWith('news-')) {
      const inquiry=this.inquiry;
      if(command==='news-wait' && !this.newsWait && !document.hidden && document.hasFocus() &&
        this.director.expectingNews(inquiry.subjectEventId)) {
        const beganAt=Date.now(), start=performance.now();
        const record=this.world.perform(draft=>draft.beginNewsWait(inquiry,beganAt));
        const wait=this.newsWait={inquiry,start,record};
        try {if(!await record && this.newsWait===wait) this.newsWait=undefined;}
        catch(error) {if(this.newsWait===wait) this.newsWait=undefined;throw error;}
      } else if(command==='news-back') {
        this.finishNewsWait('left');
        this.inquiry=undefined;
      } else if(command==='news-track') {
        const goal=answerFor(this.world.state,this.world.catalog,inquiry.subjectEventId)?.goal;
        if(goal && !goal.done) await this.world.perform(draft=>draft.trackGoal(goal.id));
        await this.close();
        return;
      }
      this.paintDialog();
      return;
    }
    if (command.startsWith('gate-')) return this.operateGate(command);
    const s = this.world.state,
      p = s.player;
    if(command.startsWith('cargo:') && this.talking?.id===river.freight && s.waterDay) {
      const page=command.slice(6);
      if(page==='back') this.cargoPage=undefined;
      else if(page==='list') this.cargoPage=page;
      else {
        const kind=cargoKind.safeParse(page);
        if(!kind.success || !s.waterDay.shipments[kind.data]?.deliveredBy) return;
        this.cargoPage=kind.data;
      }
      this.message='';this.paintDialog();return;
    }
    if(command==='pin-accepted' && this.acceptedGoal){
      const id=this.acceptedGoal;
      await this.track(id);this.paintDialog();return;
    }
    if(command==='atlas-old-road') {
      const id=this.atlas.oldDestination(),region=p.region;
      if(id) {
        await this.close();
        if(this.world.state.player.region===region)this.scene?.walkOldRoad(id);
      }
      return;
    }
    if(command==='atlas-near'){
      const dest=this.atlas.destination(),region=p.region;
      if(dest){
        await this.close();
        const {state,catalog}=this.world;
        if(state.player.region===region && this.scene?.walkNear(dest.step,dest.targetId,dest.goalId))
          this.onboarding.routed(state,catalog,'walk',dest);
      }
      return;
    }
    if(command==='atlas-task'){
      const id=this.atlas.selectedGoalId();
      if(id){this.book.selectGoal(id,this.world.state,this.world.catalog);this.open('journal');}
      return;
    }
    if(command==='navigation-skip'){
      this.onboarding.dismiss(s);this.paintDialog();
      el('dialog-body').querySelector<HTMLElement>('.atlas-local [data-atlas="route"]')?.focus();
      return;
    }
    if(command.startsWith('map-node:')) {this.atlas.select(command.slice(9));return;}
    if(command.startsWith('book-')){
      if(command.startsWith('book-map:')){await this.trackAndLocate(command.slice(9));return;}
      if(command.startsWith('book-track:') || command==='book-auto') {
        await this.track(command==='book-auto'?undefined:command.slice(11) || null);
      } else this.book.command(command);
      this.paintDialog();return;
    }
    if(command.startsWith('map-person:')) {
      const target=this.world.catalog.locate(command.slice(11));
      if(target?.region.id===p.region) {await this.close();this.scene?.walkNear({...target.place,kind:'place'},target.place.id);}
      return;
    }
    if(command.startsWith('walk-exit:')) {
      const exit=this.world.catalog.get(p.region).exits.find(e=>e.x+','+e.y===command.slice(10));
      if(exit) {await this.close();this.scene?.walkNear({...exit,kind:'exit'});}
      return;
    }
    if (command.startsWith('water:') && this.talking) {
      const id = this.talking.id;
      const visit=this.tradeVisit;
      const [,action,load]=command.split(':');
      const result = await this.performAction(draft => draft.workAtWater(id,action,load));
      if(visit!==this.tradeVisit || this.talking?.id!==id) return;
      const at = this.world.catalog.locate(id);
      if (!at || at.region.id !== this.world.state.player.region || !inReach(this.world.state.player,at.place)) {
        await this.close();
        this.toast(result.text);
      } else {
        this.talking = at.place;
        this.message = result.text;
        this.paintDialog();
      }
      return;
    }
    if (command.startsWith('event:')) {
      const [,id,node,index,hash] = command.split(':');
      const visit=this.tradeVisit, person=this.talking?.id;
      const region=this.world.catalog.get(id);
      const moment=region.episode?.moments.find(m=>m.id===node);
      const kind=fieldTrial(region.episode,moment);
      const rhythm=windowRhythm(region.episode,moment,Number(index));
      const gesture=!played && !kind && !rhythm && handwork(region.episode,moment,Number(index));
      if(gesture){
        this.windowMusic?.stop();
        this.windowMusic=new Handwork(command,gesture,region.seed,this.audio);
        this.message='';this.paintDialog();
        el('dialog-body').querySelector<HTMLButtonElement>('[data-act="beats:pick-0"]')?.focus({preventScroll:true});
        return;
      }
      if(!played&&!kind&&stringCoda(region.episode,moment,Number(index))){this.startStringWalk(command);return;}
      if(rhythm&&!played&&!kind){
        this.windowMusic?.stop();
        this.windowMusic=new WindowMusic(command,rhythm,(note,echo)=>this.audio.knock(note,echo,rhythm.well?'stone':rhythm.rail?'rail':'wood'));
        this.message='';this.paintDialog();
        el('dialog-body').querySelector<HTMLButtonElement>('[data-act="beats:tap"]')?.focus({preventScroll:true});
        return;
      }
      if(kind&&!moves&&!followPlan) {
        this.startTrial(command,kind,region.seed,!moment?.trial);
        return;
      }
      if(region.episode&&fixtureActionAt(region.episode,node,Number(index))?.kind==='rest-stage'){
        const elapsedMs=Math.round(this.audio.stageElapsed);
        practice={kind:elapsedMs>=60160?'performance-full':'performance-early',mode:'manual',handsOn:false,steps:1,elapsedMs};
      }
      practice??={kind:'reply',mode:'manual',handsOn:false,steps:0,elapsedMs:0};
      const result = await this.submitReading(draft => draft.decide(id,node,Number(index),hash,moves,practice));
      this.paintedRegion = undefined;
      this.render();
      if(visit!==this.tradeVisit || this.talking?.id!==person) return;
      if(this.talking) {
        const at=this.world.catalog.locate(this.talking.id), player=this.world.state.player;
        this.talking=at?.region.id===player.region && inReach(player,at.place) ? at.place : undefined;
      }
      if(result.reading) this.openReading(result.reading);
      else if(!this.talking) { await this.close(); this.toast(result.text); }
      else { this.message=result.text; this.paintDialog(); }
      return;
    }
    if(command==='caravan:join'||command==='caravan:defend'){
      const result=await this.performAction(draft=>draft.caravan(command==='caravan:join'?'join':'defend'));
      if(result.ok)await this.close();
      this.toast(result.text);
      return;
    }
    if (command.startsWith('passage:')) {
      const id = command.slice(8);
      await this.close();
      this.toast((await this.performAction(draft => draft.takePassage(id))).text);
      return;
    }
    if (command.startsWith('menu-')) {
      this.open(command.slice(5) as Panel);
      return;
    }
    if (command === 'back') { this.back(); return; }
    if (command.startsWith('bind-')) {
      this.capture = controls.find((control) => 'bind-' + control === command);
      this.message = '按 Esc 取消更改。';
      this.paintDialog();
      if (this.capture) this.focusBinding(this.capture);
      return;
    }
    if (command === 'reset-keys') {
      this.capture = undefined;
      this.message = this.keys.reset() || '已恢复默认按键。';
      this.paintDialog();
      this.renderContext();
      return;
    }
    if (command === 'load-manual' || command === 'load-previous') {
      const slot = this.slots?.[command === 'load-manual' ? 'manual' : 'previous'];
      if (slot) await this.previewSave(async () => slot.world);
      return;
    }
    if (command === 'start-new') {
      this.restoring = true;
      this.director.clock.show('away');
      try {
        await this.world.exclusive(() => this.saves.startNew(this.world.state, this.world.catalog.get(this.world.state.player.region).name));
        location.reload();
      } catch {
        this.restoring = false;
        this.director.clock.show(this.playScreen());
        el('dialog-feedback').textContent = '未能保存当前旅程。请重试或先导出存档。';
      }
      return;
    }
    if (command === 'reconsider') {
      this.revising = true;
      this.paintDialog();
      return;
    }
    if (command.startsWith('topic:')) {
      this.currentTopic = command.slice(6);
      this.paintDialog();
      return;
    }
    if (command.startsWith('refuse:') && this.talking) {
      const [,region,node] = command.split(':'), person = this.talking;
      const result = await this.performAction(draft => draft.refuseOpportunity(region,node,person.id));
      await this.close();
      this.toast(result.text);
      return;
    }
    if(command.startsWith('opening:') && this.talking) {
      const at=this.talking.id,reply=command.slice('opening:'.length),words=el<HTMLInputElement>('opening-intent')?.value;
      const result=await this.submitReading(draft=>draft.answerOpening(at,reply,words));
      if(!result.ok) {el('dialog-feedback').textContent=result.text;return;}
      if(reply==='confirm') this.scene?.showNpcGesture(at);
      const body=el('dialog-body');
      this.message='';
      body.replaceChildren();
      this.paintDialog();
      (el('opening-intent') ?? body.querySelector<HTMLElement>('.talk-reading'))?.focus({preventScroll:true});
      return;
    }
    if(command==='opening-progress') {
      await this.close();
      if(!this.currentPanel) this.open('generation');
      return;
    }
    if(command==='boat-hint' && this.talking?.id===white.boat) {
      const run=this.world.state.whitebriar?.bridgeRun ?? newRun(),c=channels[run.channel];
      el('dialog-feedback').textContent=riverHint(c,voyage(c,run.log));
      return;
    }
    if(command.startsWith('white:')) {
      const action=command.slice(6) as WhiteAction,at=this.talking?.id;
      const result=await this.submitReading(draft=>draft.whiteAction(action,at));
      if(result.ok && valeAction.safeParse(action).success) {
        const v=this.world.state.whitebriar!.vale!;
        if(action==='vale-wind' || action==='vale-water') {
          const start=action==='vale-wind'?0:2;
          melody(v).slice(start,start+2).forEach((n,i)=>setTimeout(()=>this.audio.note(n==='low'?0:4),i*330));
        } else if(at===vale.tree && (action==='vale-low'||action==='vale-high'||action==='vale-clear')) {
          if(action!=='vale-clear') this.audio.note(action==='vale-low'?0:4);
          if(v.call) this.audio.play('world-ready');
          this.message=result.text;this.paintDialog();return;
        } else if(action==='vale-find') this.audio.play('inventory');
        else if(action!=='vale-rest') this.audio.play('seal-break');
      }
      if(result.ok && at && ['bread-village','bread-old-post','bread-receipt','ivy-return','give','keep','try-quick-step','learn-quick-step','learn-brace'].includes(action))
        this.scene?.showNpcGesture(at);
      if(isBoatAction(action) && at===white.boat) {
        const run=this.world.state.whitebriar!.bridgeRun ?? newRun(),c=channels[run.channel];
        const landed=result.ok && moored(c,voyage(c,run.log));
        if(result.ok) this.audio.play(landed?'seal-break':'wood');
        this.message=landed?'':result.text;this.paintDialog();return;
      }
      if(isWatchSignalsAction(action) || isPackSaddleAction(action)) {
        this.message=result.text;this.paintDialog();return;
      }
      if(result.reading) this.openReading(result.reading);
      else if(result.ok) {await this.close();this.toast(result.text);}
      else el('dialog-feedback').textContent=result.text;
      return;
    }
    if (command === 'lead-reeds' || command === 'lead-terraces' || command === 'lead-custom') {
      const choice = command === 'lead-custom'
        ? { words: el<HTMLInputElement>('elder-intent').value }
        : command === 'lead-reeds' ? 'reeds' : 'terraces';
      const result = await this.performAction(draft => draft.chooseElder(choice, this.revising));
      if (!result.ok) {
        el('dialog-feedback').textContent = result.text;
        return;
      }
      await this.close();
      this.toast(
        '“我记住了。你先去忙，有了消息我告诉你。”'
      );
      return;
    }
    if (command === 'take-errand' || command.startsWith('take-errand:')) {
      const id=command.startsWith('take-errand:')?command.slice(12):undefined;
      const result = await this.performAction(draft => draft.takeErrand(id));
      this.message = result.text;
      this.paintDialog();
      return;
    }
    if (command.startsWith('report-') && this.talking) {
      const region = command.slice(7);
      const person = this.talking;
      const result = await this.performAction(draft => draft.reportErrand(region, person.id));
      if (result.ok) {
        this.reported = region;
        this.director.markTiming(region, 'demand', '向' + this.talking.name + '交差，听下一站的消息');
      }
      this.message = result.ok ? '' : result.text;
      this.paintDialog();
      return;
    }
    if (command === 'open-letter') {
      this.open('letter');
      return;
    }
    if (command === 'show-routes') {
      this.open('routes');
      return;
    }
    if (command === 'toggle-director') {
      if (s.directorPaused || this.director.needsRetry) await this.director.resume();
      else {
        await this.world.perform(draft => draft.setDirectorPaused(true));
      }
      this.updateDelivery();
      return;
    }
    if (command.startsWith('sail-')) {
      const route = this.ferryRoutes().find((r) => r.hash === command.slice(5));
      if (!route) return;
      if (route.origin) this.director.markTiming(route.origin, 'demand', '登船去' + route.name);
      await this.close(route.hash);
      const sailed = await this.performAction(draft => draft.boardFerry(route.id));
      if (sailed.ok) this.passage = undefined;
      this.toast(sailed.text);
      return;
    }
    if (command === 'find-ferry' || command.startsWith('meet-ferry-')) {
      const crew = this.world.ferryCrew();
      const exits = this.world.catalog.get(p.region).exits;
      const route = this.ferryRoutes().find((r) => command === 'meet-ferry-' + r.hash);
      await this.close(route?.hash);
      if (route && this.world.state.activePackages.some((p) => p.regionId === route.id))
        this.passage = route.id;
      if (crew) this.scene?.walkToPlace(crew);
      else {
        const exit = exits.find((e) => e.to === 'town') ?? exits.find((e) => e.to === 'road');
        if (exit) this.scene?.walkToExit(exit);
      }
      return;
    }
    if (command.startsWith('choose-letter-')) {
      const field = el<HTMLInputElement>('letter-intent');
      field.value = command.endsWith('reeds')
        ? '我想在芦苇荡找一个点着渔灯的水上市集'
        : '我想去山脚的梯田，找春天晒谷的粮栈';
      field.focus();
      return;
    }
    if (command === 'send-letter') {
      if (this.sending) return;
      const input = el<HTMLInputElement>('letter-intent'),
        intent = input?.value.trim();
      if (!intent || intent.length < 2) {
        this.message = '写两三个字也行，或者选一个去处。';
        el('dialog-feedback').textContent = this.message;
        return;
      }
      this.sending = true;
      try {
        await this.journey.send(intent, !!this.journey.job);
        this.close();
        this.toast('信船离岸了。井边的桑婆婆还在等你。');
      } catch {
        this.message = '这封信还没送出，可以再试一次。';
        el('dialog-feedback').textContent = this.message;
      } finally {
        this.sending = false;
      }
      return;
    }
    if (command === 'cancel-letter') {
      try {
        await this.journey.cancel();
      } catch {
        this.message = '未能联系信使。';
      }
      this.paintDialog();
      return;
    }
    if (command === 'water-errand') {
      const answer = await this.performAction(draft => draft.soundRiver());
      this.close();
      this.toast(answer.text);
      this.journeyChanged();
      return;
    }
    if (command === 'follow-letter') {
      await this.close();
      const now = this.world.state,
        r = this.world.catalog.get(now.player.region),
        exit = r.exits.find((e) =>
          now.player.region === 'road'
            ? e.to === now.activePackages.find((p) => p.anchorId === NORTH_GATE)?.regionId
            : e.to === 'road' || (now.player.region === 'woods' && e.to === 'town')
        );
      if (exit) this.scene?.walkToExit(exit);
      return;
    }
    if (command === 'ask-price') {
      if (!this.quoting) await this.askPrice();
      return;
    }
    if (command === 'buy-quote' && this.quote && this.desk && !this.quoting) {
      const visit = this.tradeVisit;
      this.quoting = true;
      this.paintDialog();
      try {
        const result = await this.desk.buy(this.quote.actionId);
        if (visit !== this.tradeVisit) return;
        if(result.kind!=='purchase') this.audio.play('fail');
        this.message = result.text;
        await this.askPrice();
      } catch (e) {
        if (visit === this.tradeVisit) {
          this.audio.play('fail');
          this.quote = undefined;
          this.quoting = false;
          this.message = e instanceof Error ? e.message : '交易未能提交。';
          this.paintDialog();
        }
      }
      return;
    }
    if (command === 'close' || command === 'resume') {
      await this.close();
      return;
    }
    if (command.startsWith('walk-')) {
      const exit = this.world.catalog.get(p.region).exits.find((e) => e.to === command.slice(5));
      if (exit) {
        await this.close();
        this.scene?.walkNear({...exit,kind:'exit'});
      }
      return;
    }
    if (command === 'import') {
      el<HTMLInputElement>('backup-file').click();
      return;
    }
    if (command==='reload-map') {
      const manager=this.packages;
      if(!manager?.canReload || this.reloadingMap || el('reload-map').hidden) return;
      this.reloadingMap=true;
      this.updateDelivery();
      try { await manager.check('failed'); }
      finally {
        this.reloadingMap=false;
        this.updateDelivery();
        this.updateWaybill();
      }
      if(manager.canReload) this.toast('仍未载入。请检查本机游戏是否在运行，稍后可再试。');
      else if([...manager.entries.values()].some(e=>e.stage==='staged')) this.toast('地图已核对。回到游戏继续走动即可接入。');
      return;
    }
    if (command === 'check-deliveries') {
      await this.packages?.check(true);
      return;
    }
    if (command === 'deliver-market' || command === 'deliver-granary') {
      await this.deliverMarket(command === 'deliver-market' ? 'north-fair' : 'tide-granary');
      return;
    }
    if (command === 'confirm-import' && this.backup) {
      this.restoring = true;
      this.director.clock.show('away');
      try {
        const backup = this.backup;
        await this.world.exclusive(() => this.saves.loadBackup(backup));
        location.reload();
        return;
      } catch {
        this.message = '载入失败，当前存档已保留。';
      } finally {
        this.restoring = false;
        this.director.clock.show(this.playScreen());
      }
    } else if (command === 'cancel-import') {
      this.backup = undefined;
      this.message = '';
    } else if (command === 'export') {
      await this.world.exclusive(() => exportSave(this.world.state));
      this.message = '已导出当前世界存档。';
    } else if (command === 'save') {
      try {
        await this.world.exclusive(() => this.saves.saveGame(this.world.state, this.world.catalog.get(this.world.state.player.region).name));
        this.audio.play('confirm');
        this.message = '游戏已保存。可以在「读取游戏」中找回这一刻。';
      } catch {
        this.audio.play('fail');
        this.message = '未能写入存档。可以先导出 JSON 保留进度。';
      }
    } else if (command.startsWith('side-')) {
      this.side = command === 'side-sell' ? 'sell' : 'buy';
      this.message = '';
    } else if (command.startsWith('trade-'))
      this.message = (await this.performAction(draft => draft.trade(this.side, command.slice(6) as Item,this.talking?.id,this.quantity))).text;
    else if ((command.startsWith('wear:') || command==='belt-light') && this.currentPanel==='bag') {
      const answer=await this.performAction(draft=>command==='belt-light'?draft.turnLight():draft.wearPin(command.slice(5)));
      if(answer.ok){
        showPin(el('worn-pin'),this.world.state);
        this.audio.play('inventory');
      }
      this.message=answer.text;
      this.paintDialog();
      if(this.currentPanel==='bag') el('dialog-body').querySelector<HTMLButtonElement>('[data-act="'+command+'"]')?.focus({preventScroll:true});
      return;
    }
    else if (command.startsWith('use-')) this.message = (await this.performAction(draft => draft.use(command.slice(4) as Item))).text;
    else if (command.startsWith('provision-')) this.message = (await this.performAction(draft => draft.usePrepared(command.slice(10)))).text;
    else if (command === 'donate') this.message = (await this.performAction(draft => draft.donate())).text;
    else if (command === 'accept' || command==='decline-supplies') {
      const r = await this.performAction(draft => command==='accept'?draft.accept():draft.declineSupplies());
      if(r.ok && command==='accept' && this.world.state.pinnedGoal!==undefined && this.world.state.pinnedGoal!==this.acceptedGoal){
        this.message=r.text;this.paintDialog();return;
      }
      this.close();
      this.toast(r.text);
      return;
    } else if (command === 'donated' || command === 'sold' || command === 'kept') {
      const r = await this.performAction(draft => draft.resolveQuest(command));
      if (r.ok) {
        this.close();
        this.toast(r.text);
        return;
      }
      this.message = r.text;
    } else if (command === 'sleep' && this.talking) {
      const person = this.talking;
      const r = await this.performAction(draft => draft.interact(person.id));
      this.close();
      this.toast(r.text);
      return;
    }
    this.paintDialog();
  }
  prepareBackup?: (packs: Awaited<ReturnType<typeof restoreWorld>>['packs']) => Promise<void>;
  private ruleMerchant() {
    const binding = this.world.catalog.get(this.world.state.player.region).market;
    return binding && binding.merchantId === this.talking?.id ? binding : undefined;
  }
  private async askPrice() {
    if (!this.desk || !this.talking) return;
    const visit = this.tradeVisit;
    this.quoting = true;
    this.quote = undefined;
    this.paintDialog();
    try {
      const q = await this.desk.quote(this.talking.id,this.quantity);
      if (visit === this.tradeVisit) this.quote = q;
    } catch (e) {
      if (visit === this.tradeVisit) this.message = e instanceof Error ? e.message : '未取得报价。';
    } finally {
      if (visit === this.tradeVisit) {
        this.quoting = false;
        this.paintDialog();
      }
    }
  }
  private pricePanel() {
    const s = this.world.state,
      r = this.ruleMerchant()!,
      m = s.moduleStates[r.moduleId],
      bag = s.entities.merchants![r.merchantId],
      q = this.quote;
    return (
      '<div class="price-ticket"><strong>' +
      icon('grain') +
      ' 粮食</strong><span>架上 ' +
      bag.grain +
      ' 份 · 行囊 ' +
      s.player.gold +
      ' 金币</span><b id="grain-price">' +
      (m.suspended ? '暂停报价' : q ? q.unitPrice + ' 金币 / 份' : '正在问价…') +
      '</b></div>' +quantityPicker(this.quantity,this.quoting || !!m.suspended)+'<div class="choices">' +
      (m.suspended
        ? '<p>' + escapeHtml(m.suspended) + '</p>'
        : q
          ? '<button class="action primary" data-act="buy-quote" ' +
            (this.quoting ? 'disabled' : '') +
            '>买 '+q.quantity+' 份 · ' +
            q.total +
            ' 金币</button>'
          : '<button class="action" data-act="ask-price" ' +
            (this.quoting ? 'disabled' : '') +
            '>重新询价</button>') +
      '<button class="action" data-act="close">离开货摊</button></div>'
    );
  }
  private ferryRoutes(): FerryRoute[] {
    const routeFor = (region: Region, hash: string): FerryRoute => ({
      id: region.id, hash, name: region.name, origin: region.story?.origin,
      landmark: region.places.find((place) => place.id.endsWith('/landmark'))?.name
    });
    const routes = this.world.state.activePackages
      .filter((p) => p.anchorId === FERRY_DOCK && this.world.catalog.get(p.regionId).ferrySpawn)
      .map((p) => routeFor(this.world.catalog.get(p.regionId), p.contentHash));
    return routes;
  }
  private addRoutes(talk: Dialogue, routes: FerryRoute[]) {
    const crew = this.world.ferryCrew(), player = this.world.state.player;
    const aboard = crew && distance(player, crew) === 1;
    if (routes.length && aboard) talk.lines.push('“船在这儿。你打算在哪一站下？”');
    else talk.notes.push(routes.length ? '船工记下了这些泊口，去找他就能上船。' : '船工正在探路。通船的泊口会记在这里。');
    for (const route of routes) {
      if (player.region === route.id) talk.notes.push(route.name + ' · 你在这里');
      else if (aboard) talk.replies.push(btn('sail-' + route.hash, '乘船去' + route.name));
      else talk.notes.push(route.name);
    }
    if (routes.length && !aboard) {
      const find = crew ? '去找' + crew.name : this.world.catalog.get(player.region).exits.some(e => e.to === 'town') ? '先回河岸镇' : '先回北路';
      talk.replies.push(btn('find-ferry', find, true));
    }
    talk.replies.push(btn('close', '继续赶路'));
  }
  private get generationWish() {
    const s=this.world.state;
    const chapter=currentChapter(s);
    return (chapter && {words:chapter.goal,eventId:chapter.intentEventId}) ?? s.whitebriar?.destination ?? (s.elderLead ?
      {words:elderDetail(s.elderLead),eventId:s.intentEvents?.[river.elder]} : undefined);
  }
  private chapterNotice() {
    const chapter=currentChapter(this.world.state),status=this.director.status;
    if(!chapter || chapter.result || !status) return '';
    if(status.budget?.exhausted) return '本次旅程的创作额度已用完。已经接入的地点还可以走访。';
    const job=[...(status.recent ?? [])].reverse().find(j=>j.chapterId===chapter.rootEventId);
    const issue=job && generationFailure(job.stage,job.checkpoint?.errors,job);
    return status.continuationNotice?.text ?? issue ?? '';
  }
  private updateChapterStart(words:string) {
    const label=document.getElementById('chapter-start');
    const spot=chapterStartPlace(this.world.state,this.world.catalog,words,document.getElementById('chapter-intent')?.dataset.origin);
    if(label && spot) label.textContent='出发处　'+spot.region.name+' · '+spot.place.name;
  }
  private generationPanel() {
    const plan=displayedPlan(this.world.state,this.world.catalog);
    if(plan && plan.status!=='cancelled')
      return '<section class="generation-now"><small>下一站路引</small><h3 id="upcoming-progress" aria-live="polite"></h3><p>'+
        escapeHtml(plan.words)+'</p><p id="upcoming-production"></p></section>'+btn('upcoming-open','回到下一站手记');
    const state=this.world.state,chapter=currentChapter(state),opening=state.whitebriar;
    const label=chapter?.kind==='chapter' || chapter?.result?'下一段旅程想做什么？':'第一站想去哪儿？';
    return '<section class="generation-now"><small id="generation-author"></small><h3 id="generation-status" aria-live="polite"></h3>'+
      '<p id="generation-subject"></p><span id="generation-percent"></span><progress id="generation-meter" max="100" aria-label="已检查的制作进度"></progress>'+
      '<p id="generation-scope"></p><p id="generation-artifact"></p><p id="generation-time" class="detail"></p><p id="generation-entry"></p></section>'+
      '<div class="generation-controls">'+btn('generation-stop','停止当前生成')+btn('generation-retry','重试当前路引')+
        btn('generation-pause','保留草稿并停工')+btn('generation-resume','从这份草稿继续')+btn('generation-extend','再给两分钟，从草稿继续')+
        btn('generation-query','重新查询作者')+btn('generation-retry-stop','请作者停下这轮制作')+
        btn('generation-alternative','先拟一份可行的路引')+'</div><p class="detail" id="generation-local"></p>'+
      '<details class="author-details"><summary>制作详情</summary><pre id="generation-details"></pre>'+
        btn('generation-switch','用刚保存的作者设置续写此稿')+'</details>'+
      '<details class="author-details" id="author-settings"><summary>以后制作地图用哪位作者</summary><div></div></details>'+
      '<label class="generation-choice" for="journey-scope">下份路引的制作时间</label><select id="journey-scope">'+
        '<option value="standard">普通地点（最多制作 10 分钟）</option><option value="large"'+(this.world.state.productionProfile==='large'?' selected':'')+'>复杂地点（最多制作 20 分钟）</option></select>'+
      (this.director.canChangeDestination && (!opening || opening.destination)?
        '<label class="generation-choice" for="generation-intent">'+label+'</label>'+
        '<input id="generation-intent" type="text" required minlength="2" maxlength="100" value="" placeholder="写下地点，以及你想在那里做什么">'+
        btn('generation-change','按这份路引生成',true):
        '<p class="detail">'+(opening?.victory?'先到关门处写下第一站。':opening?'先去找伊芙，告诉她第一站想去哪儿。':'这份河谷存档可以在井边向桑婆婆打听去处。')+'</p>')+
      '<div class="choices">'+btn('close','回到游戏')+btn('back',this.generationFrom==='settings'?'返回设置':'返回暂停菜单')+'</div>';
  }
  private alternativeWish() {
    const state=this.world.state,w=state.whitebriar, original=this.generationWish?.words;
    const chapter=currentChapter(state);
    if(chapter?.kind==='chapter' || chapter?.result) {
      for(const c of [...(state.chapters ?? [])].reverse()) {
        const offer=c.result?.nextGoals?.find((goal,i)=>!c.refusedGoals?.includes(i) && goal.words!==original &&
          this.world.catalog.locate(goal.anchorId));
        if(offer) return offer.words;
      }
      return '';
    }
    if(w && this.world.catalog.locate(white.ivy) && /商队|旧王道|失踪/.test(original ?? ''))
      return '去旧王道，从可以当面询问的商队成员那里查一条线索。';
    return w?'去边境城的冒险者公会，向管事问一份能当面接下的委托。':'向井边的桑婆婆打听河岸附近能实地查看的一条线索。';
  }
  private departure() {
    if(this.activeGoal?.detail || this.activeGoal?.mode!=='auto') return;
    const s=this.world.state,c=this.world.catalog,status=this.director.status;
    const plan=departureNote(s,c,status?.upcomingPlan);
    if(plan)return plan;
    const chapter=currentChapter(s);
    if(chapter?.kind!=='chapter' || chapter.result)return;
    const job=this.jobForIntent(chapter.intentEventId);
    const blocked=!navigator.onLine || !this.director.isConnected || status?.enabled===false ||
      (!job?!!status?.budget?.exhausted:!!job.authorChanged || !!job.retryReading ||
        ['failed','suspended','interrupted','budget_exhausted','timed_out','cancelled','superseded'].includes(job.stage));
    return directDeparture(s,c,blocked);
  }
  private upcomingHudStatus() {
    const s=this.world.state,plan=displayedPlan(s,this.world.catalog),chapter=currentChapter(s);
    if(!chapter) return;
    if(!plan || plan.status==='cancelled') {
      if(chapter.kind!=='chapter' || chapter.result) return;
      const sites=chapterRegions(s,this.world.catalog,chapter);
      if(sites.some(site=>s.facts.visited.includes(site.id))) return;
      if(sites.length) return '下一站可以出发';
      if(s.directorPaused) return '旅程已暂缓';
      const status=this.director.status,job=this.jobForIntent(chapter.intentEventId);
      if(!navigator.onLine || !this.director.isConnected) return '暂时连不上作者';
      if(status?.enabled===false) return '地图制作未开启';
      if(!job) return status?.budget?.exhausted?'创作额度已用完':'已记下新去处';
      const delivery=job.hash?this.packages?.entries.get(job.hash)?.stage:undefined;
      return generationProgress(job,status?.timing,delivery,false,true,false).title;
    }
    const status=nextStopStatus(s,this.director.status?.upcomingPlan);
    if(!status || status==='cancelled') return;
    if(status==='promoted') return '下一站可以出发';
    if(status==='prepared') return chapter.result?'下一站备好，可请求出发':'下一站备好，办完眼前的事再出发';
    const live=this.director.status?.upcomingPlan;
    const label=nextStopLabel(status,live?.planId===plan.planId && live.revision===plan.revision?live.generation:undefined);
    return status==='preparing'?label:'下一站 · '+label;
  }
  private showWaybill=false;
  private updateWaybill() {
    const note=this.departure(),next=el('quest-next');
    if(note){
      const html='<h2>'+escapeHtml(note.title)+'</h2><p>'+escapeHtml(note.action)+'</p><small>'+escapeHtml(note.location)+'</small>';
      if(el('quest').innerHTML!==html) el('quest').innerHTML=html;
      const caption=note.pastime?.act==='sky:page'?'翻开星图':note.pastime?.name??(note.canAsk?'我现在想出发':'查看下一站');
      if(next.textContent!==caption) next.textContent=caption;
    }
    next.hidden=!note;
    const detail=note?'查看下一站路引':'查看追踪目标的日志详情';
    if(el('quest').getAttribute('aria-label')!==detail) el('quest').setAttribute('aria-label',detail);
    const s=this.world.state,chapter=currentChapter(s);
    const label=document.getElementById('waybill-progress'),button=el('opening-generation');
    const first=chapter?.kind==='opening' && !chapter.result;
    const site=first && firstStopSite(s,this.world.catalog);
    const view=(label || first && (!site || !s.facts.visited.includes(site.id)))?this.firstStopStatus():undefined;
    const upcoming=this.upcomingHudStatus();
    this.showWaybill=!!upcoming || !!view && first && (!site || !s.facts.visited.includes(site.id));
    if(!view && !upcoming) {
      if(button.textContent) button.textContent=button.title='';
      return;
    }
    if(view && label) {
      const note=view.title+'。'+view.detail;
      if(label.textContent!==note) label.textContent=note;
    }
    const heading=!upcoming && view?.title==='生成失败'?'第一站已停工 · 查看路引':(upcoming ?? view!.title)+' · 看进度';
    if(button.textContent!==heading) button.textContent=heading;
    const hint=upcoming ?? view?.detail ?? '';
    if(button.title!==hint) button.title=hint;
  }
  private jobForIntent(event:string) {
    const status=this.director.status;
    return [status?.upcomingPlan?.generation,status?.latest,status?.activeGeneration,...(status?.recent ?? []).slice().reverse()]
      .find(job=>job?.triggerEventId===event || job && !job.triggerEventId && job.topicEventIds?.includes(event)) ?? undefined;
  }
  private firstStopStatus() {
    const {state,catalog}=this.world,w=state.whitebriar,event=w?.destination?.eventId;
    if(!w || !event) return;
    const status=this.director.status,job=this.jobForIntent(event),delivery=job?.hash && this.packages?.entries.get(job.hash)?.stage;
    return firstStopProgress({job,delivery,place:firstStopSite(state,catalog)?.name,
      waitingForAuthorSlot:status?.waitingForAuthorEventId===event,budgetExhausted:status?.budget?.exhausted,
      connected:navigator.onLine && this.director.isConnected,enabled:status?.enabled,gateOpen:!!w.victory||state.caravan==='join',paused:!!state.directorPaused});
  }
  private updateGeneration() {
    const upcomingHeading=document.getElementById('upcoming-progress');
    if(upcomingHeading) {
      const s=this.world.state,live=this.director.status?.upcomingPlan,phase=nextStopStatus(s,live);
      if(!phase) return;
      const job=live?.planId===s.upcomingPlan?.planId && live?.revision===s.upcomingPlan?.revision ? live?.generation : undefined;
      const budget=job?.budget;
      upcomingHeading.textContent=nextStopLabel(phase,job);
      showWaySteps(upcomingHeading.parentElement!,{kind:'upcoming',phase});
      const note=departureNote(s,this.world.catalog,live);
      const detail=phase==='prepared'?(note?.action ?? '当前章结束后会核对这里发生的事，再接入下一站。'):
        phase==='preparing' && budget?'作者已工作约 '+Math.floor(budget.productionBudgetUsedMs/1000)+' 秒。'+(note?.action ?? '你可以继续办理眼前的事。'):
        phase==='promoted'?'路已经接通。按 M 打开地图，可查看前往下一站的入口。':phase==='binding'?'正在用当前旅程的结果核对这份路引。':phase==='queued'?'已记下你的打算，正在等作者开工。':
        phase==='budget_exhausted'?'这份路引不会丢失。补充作者额度并重启游戏后，在手记中查看可继续的内容。':
        phase==='failed' && job?.authorChanged?'作者连接有变化。可以在手记中确认由当前作者接手续稿。':
        phase==='failed' && job?.retryReading?'上次审读没有回信。可以在手记中确认，用一次创作额度重审原稿。':
        phase==='failed' && job?.finalReview?'作者已给出文字修正。继续会再请作者审读一次。':
        phase==='failed' && job?.canRecheck?'原稿还在。新版可以重新检查原稿，合格后仍要审读。':
        phase==='failed' && job?.canResume?'原稿已保留。可以回到手记继续，也能改道。':
        phase==='failed' || phase==='stale'?'这份打算保留在手记里，可以撤回或另选去处。':'';
      el('upcoming-production').textContent=detail;
      return;
    }
    const heading=document.getElementById('generation-status');
    if (!heading) return;
    const state=this.world.state,status=this.director.status,wish=this.generationWish;
    const connected=navigator.onLine && this.director.isConnected, openingWish=wish?.eventId===state.whitebriar?.destination?.eventId && !!wish?.eventId;
    const currentJob=this.director.activeGeneration;
    const job=wish?.eventId ? this.jobForIntent(wish.eventId) : currentJob ?? status?.latest;
    const current=job && currentJob?.id===job.id ? currentJob:undefined;
    const old=job && job.id===state.generationControl?.jobId;
    const entry=job?.hash ? this.packages?.entries.get(job.hash) : undefined;
    const active=job?.hash && state.activePackages.some(p=>p.contentHash===job.hash);
    const delayed=wish?.eventId && !job &&
      !state.activePackages.some(p=>this.world.catalog.all[p.regionId]?.causeEventIds?.includes(wish.eventId!));
    let view=generationProgress(job,status?.timing,active?'active':entry?.stage,!!state.directorPaused,connected,
      !!job?.story && job.journeyKind!=='chapter' && !!state.whitebriar && state.caravan!=='join' && !state.whitebriar.victory);
    if(connected && (delayed || old && !active)) view=state.directorPaused?
      {title:'本次生成已停止',detail:'已接入的地图仍可回访。',step:undefined}:
      {title:'新路引已登记',detail:'正在把目的地交给本机作者。',step:0};
    if(old && (job?.cancelState==='unknown' || job?.cancelState==='requested')) view={
      title:'路引已撤回，正在核对作者是否停工',detail:'这份路引的旧稿不会再接入世界。',step:undefined};
    if(old && job?.cancelState==='local_delivery_revoked') view={
      title:'本次交付已撤回',detail:'这次内容已取消，之后交回的稿不会接进游戏。',step:undefined};
    if(status?.enabled===false && connected) view={title:'主动开发未启用',detail:'本机服务未启用世界续写。',step:undefined};
    const gateLocked=!!state.whitebriar && state.caravan!=='join' && !state.whitebriar.victory && job?.journeyKind!=='chapter';
    const deliveryFailed=job?.stage==='published' && view.step===undefined;
    const production=!old && !delayed && connected && status?.enabled!==false && !deliveryFailed && job?.productionStatus &&
      !['capability_gap','asset_gap','superseded','budget_exhausted'].includes(job.stage)?productionReadout(job,gateLocked,!!active,status?.timing):undefined;
    const opening=openingWish && !old && this.firstStopStatus();
    const openingTitle=opening && (opening.title==='正在准备第一站'?'正在写作':opening.title);
    const title=openingTitle || production?.title || view.title;
    if (heading.textContent!==title) heading.textContent=title;
    showWaySteps(heading.parentElement!,{kind:'initial',step:view.step});
    const author=job?.authorConfig, identity=job?.runIdentity;
    const authorName=author?.route==='host' ? author.providerId : author?.route ?? job?.source ?? status?.mode;
    const model=identity?.modelReported ?? author?.model, effort=identity?.effortConfirmed ?? author?.explicitEffort;
    el('generation-author').textContent=job?.authorChanged?'待接手 · '+job.nextAuthor:authorName==='mock'?'本地模拟作者':
      ['本次作者',authorName,model,effort].filter(Boolean).join(' · ')+(job?.authorConfig?.route==='host'?'。'+hostProgress(job):'');
    el('generation-subject').textContent=wish?.words || job?.story?.detail || job?.intent || job?.basis?.text || '';
    el('generation-time').textContent=(opening && opening.title!=='正在准备第一站' && opening.detail) || production?.detail || view.detail;
    el('generation-scope').textContent=job && !old && !delayed?'先交付一处能进入的地点，在现场完成与你的目标有关的活动。'+
      (job.scope?.plannedUnits && job.scope.plannedUnits>1?'本次约定分 '+job.scope.plannedUnits+' 段。':''):'';
    el('generation-artifact').textContent=production?'最近成果　'+production.artifact+(job?.lastMilestone?.at?' · '+new Date(job.lastMilestone.at).toLocaleTimeString():''):'';
    el('generation-entry').textContent=production?.entry ?? '';
    el('generation-details').textContent=job?JSON.stringify({制作任务:job.requestId ?? job.id,地图:job.unitId,状态:job.productionStatus ?? job.stage,
      模型:job.model,作者配置:job.authorConfig,本次运行:job.runIdentity,预算:job.budget,草稿:job.checkpoint,上次连接:job.lastTransportEventAt,
      上次作者活动:job.lastAuthorActivityAt,上次检查成果:job.lastVerifiedArtifactAt,停止回执:job.cancelState,远端任务:job.remoteRun},null,2):'还没有制作记录。';
    mountAuthorSettings(el<HTMLDetailsElement>('author-settings'));
    const meter=el<HTMLProgressElement>('generation-meter');
    meter.hidden=!job || !!old || !connected || deliveryFailed;
    if(production?.percent!==undefined) meter.value=production.percent; else meter.removeAttribute('value');
    el('generation-percent').textContent=production?.percent!==undefined?'已检查 '+production.percent+'%':'';
    meter.setAttribute('aria-valuetext',title);
    for(const [action,available] of [['pause',job?.canPause],['resume',job?.canResume && job.budget?.remainingProductionMs!==0 && !job.budget?.reserveForReviewMs],
      ['switch',job?.canResume && !job.authorChanged && job.budget?.remainingProductionMs!==0 && !job.budget?.reserveForReviewMs],
      ['extend',job?.canResume && (job.budget?.remainingProductionMs===0 || !!job.budget?.reserveForReviewMs)]] as const) {
      const button=el('dialog-body').querySelector<HTMLButtonElement>('[data-act="generation-'+action+'"]')!;
      button.hidden=!available || !!old || !!delayed;button.disabled=this.changingGeneration || !this.director.isConnected;
      if(action==='resume') button.textContent=job?.authorChanged?'确认由当前作者续稿':job?.retryReading?'只重试审读':job?.finalReview?'修正文字，再审一次':job?.canRecheck?'用新版重新检查草稿':
        job?.hostHandedOff?'由当前作者接手续稿':'从这份草稿继续';
      if(action==='extend' && available && job?.budget) button.textContent='追加 '+Math.min(120,job.budget.initialLimitMs/1000)+
        (job.authorChanged?' 秒，确认由当前作者续稿':job.retryReading?' 秒，只重试审读':job.hostHandedOff?' 秒，由当前作者接手续稿':' 秒制作时间并续稿');
    }
    for (const [action,available] of [['query',job?.canReconcile],['retry-stop',job?.canRetryStop]] as const) {
      const button=el('dialog-body').querySelector<HTMLButtonElement>('[data-act="generation-'+action+'"]')!;
      button.hidden=!available;
      button.disabled=this.changingGeneration || !this.director.isConnected;
    }
    const stop=el('dialog-body').querySelector<HTMLButtonElement>('[data-act="generation-stop"]')!;
    stop.hidden=!current || current.stage==='failed';
    const retry=el('dialog-body').querySelector<HTMLButtonElement>('[data-act="generation-retry"]')!;
    retry.hidden=!connected || !!(job?.canResume && job.checkpoint?.draftHash) || !this.director.canRetry(job);
    const gap=job && !old && ['capability_gap','asset_gap'].includes(job.stage);
    const alternative=el('dialog-body').querySelector<HTMLButtonElement>('[data-act="generation-alternative"]')!;
    alternative.hidden=!gap || !this.director.canChangeDestination || !this.director.isConnected || !this.alternativeWish();
    const note=el('generation-local');
    let next='';
    if(gap || this.director.needsRetry || !this.director.isConnected || job && !active) {
      const catalog=this.world.catalog,here=catalog.get(state.player.region);
      const local=availableActivities(state,catalog)[0];
      const near=local && goals(state,catalog).some(g=>g.id===local.id && g.area===here.id);
      const sky=!near && here.episode?.site && nightSky(state,catalog);
      const pastime=sky && !sky.complete?'在《河岸行记》里翻到「星图」，把「'+sky.f.name+'」一笔连起来。':
        !near && here.episode?.site && state.whitebriar && shoal(catalog,here)?'找找水里的鱼影，靠近后就能写生。':'';
      next=pastime || local?'现在可做：'+(pastime || local.action):'眼下没有可直接去做的事。可以在入口等回信，也可以保存游戏，稍后再来。';
    }
    if(note.textContent!==next) note.textContent=next;
    stop.disabled=this.changingGeneration || !this.director.isConnected;
    const change=el('dialog-body').querySelector<HTMLButtonElement>('[data-act="generation-change"]');
    if(change) {
      const restart=job?.draftExhausted && !old && !delayed && wish?.words;
      const field=el<HTMLInputElement>('generation-intent');
      if(restart && field.dataset.prefill!==job.id) {
        if(!field.value && document.activeElement!==field) field.value=restart;
        field.dataset.prefill=job.id;
      }
      change.disabled=this.changingGeneration || !this.director.isConnected || status?.enabled===false || !!status?.budget?.exhausted;
      change.textContent=status?.budget?.exhausted?'作者额度不足，暂不能生成':restart?'重新委托作者写这一站':
        current && current.stage!=='failed'?'停止当前生成并改去这里':'按这份路引生成';
    }
  }
  private updateRoutes() {
    const routes = this.ferryRoutes();
    const state = this.director.status,
      job = state?.latest,
      paused = this.world.state.directorPaused;
    const stage: Record<string, string> = {
      queued: '等待信使',
      running: '探路中',
      validating: '核对地图',
      publishing: '正在接入',
      published: '已送达',
      superseded: '玩家已改向',
      capability_gap:'当前旅程缺少所需玩法',asset_gap:'当前旅程缺少所需素材',
      budget_exhausted:'创作额度已用完',
      failed: '探路失败',
      interrupted: '探路中断'
    };
    const note = state?.budget?.exhausted ? '本次旅程的创作额度已用完。已经出现的地点仍可游玩。' :
      state?.mode === 'mock' ? '模拟作者试玩' : '';
    el('author-note').hidden = !note;
    el('author-note').textContent = note;
    const status = job
      ? '第 ' + job.number + ' 趟 · ' + (stage[job.stage] ?? job.stage) + (job.name ? ' · ' + job.name : '')
      : '等待玩家行动';
    el('director-status').textContent =
      (this.director.syncProblem ? this.director.syncProblem+' ' : '')+'主动开发 · ' +
      (paused ? '已暂停新增任务。' : '') +
      status +
      (job?.basis ? '。依据「' + job.basis.text + '」' : '') +
      (job?.possibility ? '。推想：' + job.possibility : '') +
      (job?.error ? '。' + (generationFailure(job.stage,job.checkpoint?.errors,job) ?? '现在还没有新消息。') : '');
    el('toggle-director').textContent = paused
      ? '恢复主动开发'
      : this.director.needsRetry
        ? '重试主动开发'
        : '暂停主动开发';
    const version = routes.map((r) => r.hash).join('/');
    if (version !== this.routesVersion) {
      this.routesVersion = version;
      if (
        this.currentPanel === 'routes' ||
        (this.talking &&
          this.currentPanel &&
          ['elder', 'merchant', 'ferryman', 'look'].includes(this.currentPanel))
      )
        this.paintDialog();
    }
  }
  private addWaterErrand(talk: Dialogue) {
    const errand = this.world.state.ferryErrand;
    if (errand === 'paid') return;
    if (errand === 'seen') {
      talk.lines.push('“石柱露了几道刻痕？”');
      talk.replies.push(btn('water-errand', '报水痕，领 3 金币'));
    } else if (errand === 'requested') talk.notes.push('北路东边有座望台，从台上能看见石柱的水痕。');
    else {
      talk.lines.push('“往北路去的话，替我看眼东望台下面的水痕。回来给你三枚船脚钱。”');
      talk.replies.push(btn('water-errand', '去望台看水痕'));
    }
  }
  private addLetter(talk: Dialogue, inPerson = false) {
    const j = this.journey.job, ended = j && ['failed', 'interrupted', 'cancelled'].includes(j.stage);
    if ((!j || ended) && !inPerson && !this.world.state.activePackages.some(p => p.anchorId === NORTH_GATE)) {
      if (ended) talk.notes.push('阿芦把信筒放回井沿。');
      talk.lines.push(ended ? '“要再捎一趟吗？”' : '“我这就要开船了。你想去什么地方？告诉我一句，我托北岸的人替你探路。”');
      talk.replies.push(btn('choose-letter-reeds', '去芦苇荡赶集'), btn('choose-letter-terraces', '去梯田找粮栈'), btn('close', '先逛逛'));
      talk.composer = composeReply('letter-intent', '我想去的地方', '也可以写下自己的想法', 140, btn('send-letter', '托阿芦带话', true), ended ? j.intent : '');
      return;
    }
    const arrived = this.journey.active || !!j?.times.ready;
    if (!j) talk.lines.push('“北路已接通，沿旧驿门过去就到。”');
    else if (arrived) {
      const direction = j.name ? '从河岸镇向北，穿过旧驿门就到' + j.name + '。' : '北路的旧驿门开了。';
      talk.lines.push('“北岸的船已经靠了。' + direction + '”');
      if (j.arrival) talk.notes.push(j.arrival);
    } else if (j.stage === 'published') talk.lines.push('“北岸已有回信。收好口信，走几步就能看见驿门的路标。”');
    else if (ended) talk.lines.push('“这趟信船没带回新路。你要是还有事，托我再捎一封。”');
    else talk.lines.push('“捎信的船还在北岸。井边在收粮，林地还有青叶草可采。你先去忙，船一靠岸，我就托人把信给你。”');
    if (j) talk.notes.push('你的口信 · ' + j.intent);
    if (arrived && ['town', 'woods', 'road'].includes(this.world.state.player.region))
      talk.replies.push(btn('follow-letter', '循着回信赶路', true));
    talk.replies.push(btn('close', '继续赶路'));
  }
  private journeyChanged() {
    const j = this.journey.job,
      active = this.journey.active;
    const secs = (n: number | null) => (n === null ? '待记录' : (n / 1000).toFixed(1) + ' 秒');
    el('journey-timing').textContent = j
      ? '信使 ' +
        j.source +
        ' · ' +
        j.stage +
        ' · 尝试 ' +
        j.attempt +
        '｜从寄信到就绪 ' +
        secs(j.readyMs) +
        '｜首次问路 ' +
        secs(j.bufferMs) +
        '｜到早了 ' +
        secs(j.gapMs) +
        '｜在问船对话等候 ' +
        secs(j.waitMs) +
        (j.error ? '。' + (generationFailure(j.stage) ?? '现在还没有新消息。') : '')
      : '';
    el('cancel-letter').hidden = !j || !['queued', 'running', 'validating'].includes(j.stage);
    const version = [j?.id, j?.stage, j?.name, j?.times.ready, active].join('/');
    if (this.letterVersion !== version) {
      this.letterVersion = version;
      if(j?.times.ready && this.shownTalk &&
        (this.currentPanel==='letter' || this.currentPanel==='ferryman' || this.talking?.id==='seed/north-road/exit')) {
        const feedback=el('dialog-feedback');
        feedback.replaceChildren();
        const view=document.createElement('button');
        view.className='action';
        view.dataset.act='reading-refresh';
        view.textContent='查看新回信';
        feedback.append(view);
      }
    }
    this.updateDelivery();
  }
  async deliverMarket(destination: 'north-fair' | 'tide-granary' = 'north-fair') {
    if (!this.packages) return;
    const node = el('delivery-status');
    node.textContent = '正在核验并投递手工地图……';
    try {
      await this.packages.deliverMarket(destination);
      this.updateDelivery();
    } catch (error) {
      node.textContent = error instanceof Error ? error.message : String(error);
      this.toast('地图投递失败，可在暂停菜单重试。');
    }
  }
}
