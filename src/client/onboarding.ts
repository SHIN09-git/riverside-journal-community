import {inReach,type RegionCatalog} from '../../content/seed/regions';
import type {PlayerEventV2} from '../contracts/observation';
import {white} from '../contracts/whitebriar';
import type {World} from '../world/store';
import {villageClear} from '../world/whitebriar';

export const hintModes={guided:'完整',minimal:'只在需要时',off:'关闭'} as const;
export type HintMode=keyof typeof hintModes;
export const carriageGoal='seed/white/chapter';
const modeKey='riverside.opening-hints.v1';
type RouteTarget={goalId:string; targetId:string; regionId:string; x:number; y:number};
export type RouteSelection={goalId?:string; targetId?:string; step:{x:number;y:number}};
type Receipt=RouteTarget & {
  locatedAt:number;
  route?:{action:'display'|'walk'; sequence:number; alreadyNearby:boolean};
  arrival?:{action:'move'|'fight'; sequence:number};
};
type NavigationProgress={hintShown?:boolean; dismissed?:boolean; receipt?:Receipt};

function carriageTarget(s:World,c:RegionCatalog,finishedCombat=false):RouteTarget|undefined {
  const w=s.whitebriar,at=c.locate(white.wagon);
  if(!w?.sword || !at || !finishedCombat && villageClear(w)) return;
  return {goalId:carriageGoal,targetId:at.place.id,regionId:at.region.id,x:at.place.x,y:at.place.y};
}
function matches(target:RouteTarget,selection?:RouteSelection) {
  return selection?.goalId===target.goalId && selection.targetId===target.targetId &&
    selection.step.x===target.x && selection.step.y===target.y;
}

export class OpeningNavigation {
  private key='';
  private progress:NavigationProgress={};
  private showJournal=false;
  mode:HintMode='guided';
  constructor() {
    try {
      const saved=localStorage.getItem(modeKey);
      if(saved && Object.hasOwn(hintModes,saved)) this.mode=saved as HintMode;
    } catch { /* Hints remain available in the current tab. */ }
  }
  setMode(mode:string) {
    if(!Object.hasOwn(hintModes,mode)) return;
    this.mode=mode as HintMode;
    try {localStorage.setItem(modeKey,this.mode);} catch { /* Keep the in-memory preference. */ }
  }
  private restore(s:World) {
    const key='riverside.opening-navigation.v1.'+s.worldId+'.'+s.branchId;
    if(key===this.key) return;
    this.key=key;
    this.showJournal=false;
    this.progress={};
    try {this.progress=JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};} catch { /* Resume without UI evidence. */ }
  }
  private save() {
    try {localStorage.setItem(this.key,JSON.stringify(this.progress));} catch { /* World saves are independent. */ }
  }
  accepted(s:World) {
    this.restore(s);
    this.showJournal=!this.progress.hintShown && !this.progress.dismissed;
  }
  dismiss(s:World) {
    this.restore(s);
    this.showJournal=false;
    this.progress.dismissed=true;
    this.save();
  }
  journalHint(s:World,c:RegionCatalog,safe:boolean) {
    this.restore(s);
    if(!safe || this.mode!=='guided' || !this.showJournal || !carriageTarget(s,c) || this.progress.receipt) return false;
    if(!this.progress.hintShown){this.progress.hintShown=true;this.save();}
    return true;
  }
  tracked(s:World,c:RegionCatalog,id:string|null|undefined) {
    this.restore(s);
    const target=carriageTarget(s,c);
    if(!target || id!==target.goalId || s.pinnedGoal!==id || this.progress.receipt?.arrival) return;
    this.progress.receipt={...target,locatedAt:s.eventSeq};
    this.save();
  }
  private pending(s:World,c:RegionCatalog,finishedCombat=false) {
    this.restore(s);
    const receipt=this.progress.receipt;
    if(!receipt || receipt.arrival) return;
    const target=carriageTarget(s,c,finishedCombat);
    if(!target || s.pinnedGoal!==receipt.goalId || s.eventSeq<receipt.locatedAt || s.player.region!==receipt.regionId ||
      receipt.regionId!==target.regionId || receipt.goalId!==target.goalId || receipt.targetId!==target.targetId ||
      receipt.x!==target.x || receipt.y!==target.y) {
      delete this.progress.receipt;
      this.save();
      return;
    }
    return receipt;
  }
  mapHint(s:World,c:RegionCatalog,selection?:RouteSelection) {
    const pending=this.pending(s,c);
    return this.mode!=='off' && !this.progress.dismissed && !!pending && !pending.route && matches(pending,selection);
  }
  selected(s:World,c:RegionCatalog,selection?:RouteSelection) {
    const pending=this.pending(s,c);
    if(!pending?.route || matches(pending,selection)) return;
    delete pending.route;
    this.save();
  }
  routed(s:World,c:RegionCatalog,action:'display'|'walk',selection:RouteSelection) {
    const pending=this.pending(s,c),at=c.locate(white.wagon);
    if(!pending || !at || !matches(pending,selection)) return;
    pending.route={action,sequence:s.eventSeq,alreadyNearby:inReach(s.player,at.place)};
    this.save();
  }
  observe(s:World,c:RegionCatalog,events?:readonly PlayerEventV2[]) {
    this.restore(s);
    const route=this.progress.receipt?.route;
    const hit=!!route && !!events?.some(e=>e.actorId==='player' && e.kind==='combat_resolved' &&
      e.eventSeq>route.sequence && white.soldiers.some(id=>e.targetIds.includes(id)));
    const pending=this.pending(s,c,hit);
    const at=c.locate(white.wagon);
    if(!pending?.route || pending.arrival || !at) return;
    const nearby=inReach(s.player,at.place);
    if(hit || nearby && !pending.route.alreadyNearby) {
      pending.arrival={action:hit?'fight':'move',sequence:s.eventSeq};
      this.save();
    } else if(!nearby && pending.route.alreadyNearby) {
      pending.route.alreadyNearby=false;
      this.save();
    }
  }
}
