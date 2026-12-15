import {scoped} from './install';
import type {Mark,ReadingMark,ScreenTotals} from '../contracts/continuity';
import type {PlayerEventV2} from '../contracts/observation';
import type {JourneyChapter,UpcomingPlan} from '../contracts/chapter';
import type {World,WorldStore} from '../world/store';
import {chapterRegions,currentChapter} from '../world/chapters';
import {white} from '../contracts/whitebriar';
import {routeTo} from '../world/navigation';

const chapterKeys=(c:JourneyChapter)=>({chapter:c.rootEventId,order:c.orderedBy??c.intentEventId});
const planKeys=(p:UpcomingPlan)=>({planId:p.planId,revision:p.revision,chapter:p.parentChapterRoot,order:p.selectedAtEventId});
const pending=(p?:UpcomingPlan)=>p && (p.status==='queued'||p.status==='binding') ? p:undefined;

// Diagnostic only. Never consult this queue to decide what exists in the world.
export class JourneyTrace {
  private seq=0;
  private outbox:ReadingMark[]=[];
  private sending=false;
  private once=new Set<string>();
  private previous:World;
  private storage:string;
  constructor(private world:WorldStore,private run=crypto.randomUUID(),private sample?:()=>ScreenTotals) {
    this.previous=world.state;
    this.storage=scoped('riverside.measure.v1.'+world.state.worldId+'.'+world.state.branchId);
    try {
      const saved=JSON.parse(localStorage.getItem(this.storage)??'[]');
      if(Array.isArray(saved))this.outbox=saved.filter(e=>e?.worldId===world.state.worldId && e?.branchId===world.state.branchId);
    } catch {/* Retry in memory when storage is unavailable. */}
  }
  private save() {
    try{
      if(this.outbox.length)localStorage.setItem(this.storage,JSON.stringify(this.outbox));
      else localStorage.removeItem(this.storage);
    }catch{/* Gameplay stays independent of diagnostic storage. */}
  }
  async flush() {
    if(this.sending||!this.outbox.length)return;
    this.sending=true;
    try{
      while(this.outbox.length){
        const r=await fetch('/api/journey/measure',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},
          body:JSON.stringify(this.outbox[0]),signal:AbortSignal.timeout(7000)});
        if(!r.ok && r.status!==400 && r.status!==422)return;
        this.outbox.shift();this.save();
      }
    } catch{/* Network loss is retried after the next heartbeat or page load. */}
    finally{this.sending=false;}
  }
  mark(data:Mark,one=false) {
    if(one) {
      const key=data.kind+':'+(data.order??data.hash??data.eventId);
      if(this.once.has(key))return;
      this.once.add(key);
    }
    const {worldId,branchId}=this.world.state;
    this.outbox.push({version:1,worldId,branchId,run:this.run,seq:++this.seq,at:Date.now(),tick:performance.now(),
      origin:performance.timeOrigin,screens:this.sample?.(),...data});
    this.save();
    void this.flush();
  }
  private waitingForControl?:Mark;
  controllable(){
    const pending=this.waitingForControl;if(!pending)return;
    this.waitingForControl=undefined;
    if(pending.region===this.world.state.player.region)this.mark(pending,true);
  }
  demand(reason:string,region?:string) {
    const {state:s,catalog}=this.world,c=currentChapter(s),plan=pending(s.upcomingPlan);
    if(!c)return;
    if(region && (s.facts.visited.includes(region)|| !chapterRegions(s,catalog,c).some(r=>r.id===region)))return;
    const id=!region && plan ? planKeys(plan):chapterKeys(c);
    this.mark({...id,kind:'departureDemand',reason,region,hash:region?catalog.all[region]?.contentHash:undefined},true);
  }
  availability() {
    const {state:s,catalog}=this.world,c=currentChapter(s);
    if(!c || c.result)return;
    for(const ref of chapterRegions(s,catalog,c)){
      const r=catalog.get(ref.id);
      if(!r.contentHash||!r.episode?.site||s.facts.visited.includes(r.id))continue;
      if(routeTo(s,catalog,r.id).path.length)
        this.mark({kind:'playable',...chapterKeys(c),region:r.id,hash:r.contentHash},true);
    }
  }
  changed(s:World,change:string,batch?:readonly PlayerEventV2[]) {
    const previous=this.previous;
    this.previous=s;
    if(change==='move'||change==='enemy')return;
    const c=currentChapter(s),parent=currentChapter(previous),previousOrder=pending(previous.upcomingPlan);
    if(!c)return;
    const keys=chapterKeys(c);
    const p=s.upcomingPlan;
    if(s.directorPaused!==previous.directorPaused && !!s.directorPaused!==!!previous.directorPaused)
      this.mark({kind:s.directorPaused?'interrupted':'resumed',reason:'pause',...(pending(p)?planKeys(p!):keys)});
    if(previousOrder && p && p.selectedAtEventId!==previousOrder.selectedAtEventId && c.orderedBy!==previousOrder.selectedAtEventId)
      this.mark({kind:'superseded',...planKeys(previousOrder),reason:'direction'});
    if(parent && parent.intentEventId!==c.intentEventId && !parent.result && parent.rootEventId===c.rootEventId)
      this.mark({kind:'superseded',...chapterKeys(parent),reason:'rewrite'});
    if(change==='activation')for(const ref of s.activePackages.slice(previous.activePackages.length)){
      this.mark({kind:'activated',...keys,hash:ref.contentHash,region:ref.regionId});
    }
    if(s.caravanEvent&&!previous.caravanEvent)this.mark({kind:'gateOpen',...keys,eventId:s.caravanEvent});
    if(s.whitebriar?.victory && !previous.whitebriar?.victory)this.mark({kind:'gateOpen',...keys,eventId:s.whitebriar.victory});
    let here=previous.player.region;
    for(const e of batch??[]){
      const eventId=e.eventId;
      if(e.kind==='invitation_changed'){
        const {state,triggerEventId:trigger}=e.payload;
        if(state!=='accepted')this.mark({kind:state==='seen'?'leadShown':state,trigger,eventId,...keys});
      }else if(e.kind==='intent_expressed' && c.intentEventId===eventId){
        this.mark({kind:e.payload.triggerEventId?'offerAccepted':'intentExpressed',...keys,eventId,trigger:e.payload.triggerEventId,
          reason:e.payload.inputSource??'unknown'});
        if(e.payload.consent)this.mark({kind:'arcAccepted',...keys,eventId,trigger:e.payload.triggerEventId});
      }else if(e.kind==='upcoming_plan_selected' && p){
        const order={...planKeys(p),eventId,trigger:e.payload.triggerEventId};
        this.mark({kind:e.payload.source==='explicit-player'?'intentExpressed':'offerAccepted',...order});
        if(e.payload.consent)this.mark({kind:'arcAccepted',...order});
      }else if(e.kind==='upcoming_plan_derived' && p){
        this.mark({kind:'derived',...planKeys(p),eventId,reason:'trip'});
      }else if(e.kind==='trip_ended' && e.payload.reason!=='arrived' && previousOrder){
        this.mark({kind:'withdrawn',...planKeys(previousOrder),eventId,reason:e.payload.reason},true);
      }else if(e.kind==='upcoming_plan_binding' && p) {
        this.mark({kind:'bindingReady',eventId,...planKeys(p)});
      }else if(e.kind==='chapter_transition' && e.payload.state!=='goal_declined') {
        this.mark({kind:'resolved',...keys,eventId,reason:e.payload.state});
        if(p && p.parentChapterRoot===e.payload.rootEventId)
          this.mark({kind:'parentResult',...planKeys(p),eventId,reason:e.payload.state});
      }else if(e.kind==='news_inquired' && e.targetIds.includes(white.gate) && c.kind==='opening' &&
        !c.result && e.payload.subjectEventId===c.intentEventId && !s.facts.visited.some(id=>chapterRegions(s,this.world.catalog,c).some(r=>r.id===id))){
        this.mark({...keys,kind:'departureDemand',eventId,reason:'gate'},true);
      }else if(e.kind==='news_wait_started' && e.targetIds.includes(white.gate) && c.kind==='opening' && !c.result){
        this.mark({...keys,kind:'departureDemand',eventId,reason:'gate-wait'},true);
      }else if(e.kind==='upcoming_plan_departure_requested' && p)this.demand('book');
      else if(e.kind==='upcoming_plan_cancelled' && previousOrder)
        this.mark({kind:'withdrawn',...planKeys(previousOrder),eventId,reason:'cancel'});
      else if(e.kind==='region_entered') {
        here=e.payload.to;
        if(!previous.facts.visited.includes(here)&&chapterRegions(s,this.world.catalog,c).some(r=>r.id===here)){
          const info={...keys,eventId,region:here,hash:this.world.catalog.all[here]?.contentHash};
          this.mark({kind:'entered',...info},true);this.waitingForControl={kind:'controllable',...info};
        }
      }else if(e.origin==='player' && ['choice_committed','postcard_printed','combat_evaded','mechanism_adjusted','mechanism_crossed','combat_hit','goods_traded','work_completed'].includes(e.kind)) {
        if(!chapterRegions(s,this.world.catalog,c).some(r=>r.id===here)) continue;
        if(e.kind==='choice_committed'&&e.payload.opportunityId!==here)continue;
        const info={...keys,eventId,region:here,hash:this.world.catalog.all[here]?.contentHash,reason:e.kind};
        this.mark({kind:'firstAction',...info},true);
        if(e.kind==='choice_committed'||e.kind==='postcard_printed')this.mark({kind:'operation',...info,activity:e.payload.practice});
      }
    }
    this.availability();
  }
}
