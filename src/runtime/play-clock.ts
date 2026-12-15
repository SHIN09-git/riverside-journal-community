import {scoped} from './install';
import type {ScreenTotals} from '../contracts/continuity';
import {playReading,type PlayReading} from '../contracts/observation';
import type {PackTarget} from '../contracts/content';

export type PlayScreen=keyof ScreenTotals|'away';

// This clock measures visible, focused screens. Enjoyment and attention cannot be inferred from it.
export class PlayClock {
  private screen:PlayScreen='away';
  private since=performance.now();
  private readonly startedAt=Date.now();
  private totals:ScreenTotals={field:0,dialogue:0,instrument:0,menu:0,tutorial:0,readback:0,wait:0};
  private savedTotal=-1;
  private sequence=0;
  private closed=false;
  private readonly prefix:string;
  private pending=new Map<string,PlayReading>();
  constructor(target:PackTarget,private pageId:string) {
    this.prefix=scoped('riverside.playtime.'+target.worldId+'.'+target.branchId)+'.';
    try {
      for(const key of Object.keys(localStorage)) if(key.startsWith(this.prefix)) {
        const parsed=playReading.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
        if(parsed.success && key===this.prefix+parsed.data.pageId) this.pending.set(parsed.data.pageId,parsed.data);
      }
    } catch { /* A visit can still be measured without persistent browser storage. */ }
  }
  show(screen:PlayScreen) {
    const now=performance.now();
    if(!this.closed && this.screen!=='away') this.totals[this.screen]+=Math.max(0,now-this.since);
    this.screen=screen;
    this.since=now;
  }
  sample():ScreenTotals {
    this.show(this.screen);
    const t=this.totals;
    return {field:Math.round(t.field),dialogue:Math.round(t.dialogue),instrument:Math.round(t.instrument),
      menu:Math.round(t.menu),tutorial:Math.round(t.tutorial),readback:Math.round(t.readback),wait:Math.round(t.wait)};
  }
  checkpoint(force=false,closing=false) {
    if(this.closed) return;
    this.show(this.screen);
    const total=Object.values(this.totals).reduce((sum,n)=>sum+n,0);
    if(!closing && (total===this.savedTotal || !force && total-this.savedTotal<6000)) return;
    this.closed=closing;
    const reading={pageId:this.pageId,sequence:++this.sequence,startedAt:this.startedAt,sampledAt:Date.now(),
      fieldMs:Math.round(this.totals.field),dialogueMs:Math.round(this.totals.dialogue+this.totals.instrument+this.totals.tutorial+this.totals.readback+this.totals.wait),
      menuMs:Math.round(this.totals.menu),tutorialMs:Math.round(this.totals.tutorial),
      readbackMs:Math.round(this.totals.readback),waitMs:Math.round(this.totals.wait),closed:closing};
    this.savedTotal=total;
    this.pending.set(this.pageId,reading);
    try {localStorage.setItem(this.prefix+this.pageId,JSON.stringify(reading));} catch { /* Retain in memory. */ }
  }
  readings() {return [...this.pending.values()].slice(0,8);}
  acknowledge(confirmed:{pageId:string;sequence:number}[]) {
    for(const {pageId,sequence} of confirmed) {
      const entry=this.pending.get(pageId);
      if(!entry || entry.sequence>sequence) continue;
      this.pending.delete(pageId);
      try {
        const key=this.prefix+pageId;
        const saved=JSON.parse(localStorage.getItem(key) ?? 'null');
        if(saved && saved.sequence<=sequence) localStorage.removeItem(key);
      } catch { /* Duplicate receipts are idempotent. */ }
    }
  }
}
