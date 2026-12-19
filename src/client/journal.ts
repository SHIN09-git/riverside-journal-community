import type {RegionCatalog} from '../../content/seed/regions';
import {describeGoal,goals,goalStates,resolveActiveGoal} from '../world/goals';
import {questLegend} from './map-pins';
import type {World} from '../world/store';
import {escapeHtml as esc} from './text';
import {chapterRegions,currentChapter} from '../world/chapters';
import type {KeyBindings} from './controls';
import {carriageGoal} from './onboarding';
import {chapterChoices,nextStopPage,tripNotice} from './upcoming-plan';
import {skyPage} from './star-book';
import {fishAlbum} from './river-sketch';
import {signalJournal} from './signal-dialogue';

const tabs={active:'进行中',waiting:'等待结果',leads:'线索与委托',done:'已结束',reading:'阅读记录',cards:'海边小笺',chapters:'旅程目标',upcoming:'下一站',fish:'鱼影簿',sky:'星图',help:'操作帮助'};
type Tab=keyof typeof tabs;
const button=(action:string,label:string)=>'<button class="action" data-act="'+esc(action)+'">'+esc(label)+'</button>';
export class Journal {
  private tab:Tab='active';
  private selected='';
  private smallDetail=false;
  private branch='';
  allowTrips=true;
  nextStopOrigin?:string;
  private draft?:{field:string;words:string;chapter?:string};
  finishVisit(){this.nextStopOrigin=undefined;this.draft=undefined;}
  remember(s:World,field:string,words:string){
    this.draft=words?{field,words,chapter:currentChapter(s)?.rootEventId}:undefined;
  }
  draftFor(s:World,field:string){
    return this.draft?.field===field && this.draft.chapter===currentChapter(s)?.rootEventId?this.draft.words:'';
  }
  showNextStop(s:World,origin?:string) {
    this.finishVisit();this.branch=s.branchId;this.tab='upcoming';this.nextStopOrigin=origin;
  }
  showChapters(s:World) {this.branch=s.branchId;this.tab='chapters';}
  showSky(s:World) {this.branch=s.branchId;this.tab='sky';}
  showFish(s:World) {this.branch=s.branchId;this.tab='fish';}
  showGoal(s:World,c:RegionCatalog) {
    const active=resolveActiveGoal(s,c);
    this.branch=s.branchId;this.selected=active.detail?.goal.id ?? active.finished?.id ?? '';
    this.tab='active';this.smallDetail=!!this.selected;
    if(this.selected){const g=goals(s,c).find(e=>e.id===this.selected);if(g)this.tab=this.group(describeGoal(s,c,g).state);}
  }
  command(cmd:string) {
    if(cmd.startsWith('book-group:')) {this.tab=cmd.slice(11) as Tab;this.selected='';this.smallDetail=false;}
    if(cmd.startsWith('book-entry:')) {this.selected=cmd.slice(11);this.smallDetail=true;}
    if(cmd==='book-list')this.smallDetail=false;
  }
  selectGoal(id:string,s:World,c:RegionCatalog) {
    const g=goals(s,c).find(e=>e.id===id);if(!g)return;
    this.branch=s.branchId;this.selected=id;this.smallDetail=true;this.tab=this.group(describeGoal(s,c,g).state);
  }
  private group(state:string):Tab {return state==='waiting'?'waiting':['active','ready_to_turn_in'].includes(state)?'active':['done','declined','ended'].includes(state)?'done':'leads';}
  html(s:World,c:RegionCatalog,keys:KeyBindings,planProgress?:Parameters<typeof nextStopPage>[2]) {
    if(this.branch!==s.branchId){this.finishVisit();this.showGoal(s,c);}
    const entries=goals(s,c),active=resolveActiveGoal(s,c,entries),details=entries.map(g=>describeGoal(s,c,g));
    const following=(id:string)=>active.combat?s.pinnedGoal===id:active.detail?.goal.id===id;
    const records=Object.values(s.readingRecords ?? {}).sort((a,b)=>b.sequence-a.sequence);
    const tabsHtml=Object.entries(tabs).filter(([id])=>id==='cards'?records.some(r=>r.postcard):id==='fish'||id==='sky'?s.whitebriar:!['chapters','upcoming'].includes(id) || currentChapter(s))
      .map(([id,name])=>'<button data-act="book-group:'+id+'" aria-pressed="'+(id===this.tab)+'">'+name+'</button>').join('');
    const nav='<nav class="book-tabs" aria-label="日志分组">'+tabsHtml+'</nav>';
    if(this.tab==='sky' && s.whitebriar)return nav+skyPage(s,c,keys.label('interact'));
    if(this.tab==='fish' && s.whitebriar)return nav+fishAlbum(s,c);
    if(this.tab==='upcoming') return nav+nextStopPage(s,c,planProgress,this.nextStopOrigin,this.allowTrips);
    if(this.tab==='chapters') return nav+this.chapters(s,c);
    if(this.tab==='help') return nav+this.help(keys);
    const album=this.tab==='cards';
    const list=this.tab==='reading'||album?records.filter(r=>!album || r.postcard).map(r=>({id:r.id,title:r.title,sub:({document:'文书',decision:'决定',outcome:'结果'})[r.category]})):
      details.filter(d=>this.group(d.state)===this.tab).map(d=>({id:d.goal.id,title:d.goal.title,
        sub:(active.combat && active.detail?.goal.id===d.goal.id?'交战中 · ':following(d.goal.id)?'◇ 追踪中 · ':'')+
          (({offer:'！',ready_to_turn_in:'？',waiting:'◷ ',done:'✓ '} as Record<string,string>)[d.state] ?? '')+goalStates[d.state]}));
    const selected=list.find(e=>e.id===this.selected) ?? list[0];this.selected=selected?.id ?? '';
    const rows=list.map(e=>'<button class="book-row" data-act="book-entry:'+esc(e.id)+'" aria-pressed="'+(e.id===this.selected)+'"><small>'+esc(e.sub)+'</small><b>'+esc(e.title)+'</b></button>').join('');
    let detail='';
    if(selected && (album || this.tab==='reading')){
      const record=records.find(r=>r.id===selected.id)!;
      detail='<small>'+esc(c.all[record.region]?.name ?? '沿途')+'</small><h3>'+esc(record.title)+'</h3><p>'+esc(record.body[0])+'</p>'+button('reading-record:'+record.id,record.postcard?'展开小笺':'重读全文');
    } else if(selected){
      const d=details.find(d=>d.goal.id===selected.id)!,g=d.goal;
      detail='<small>'+esc(goalStates[d.state]+' · '+d.source)+'</small><h3 tabindex="-1">'+esc(g.title)+'</h3>'+
        '<section class="book-step"><h4>'+(d.ended?'结果':d.waiting?'还在等什么':'下一步')+'</h4><p>'+esc(d.action)+'</p>'+
        (d.location?'<p class="book-place">'+esc(d.location)+'</p>':'')+
        (d.nextAction.requirementText?'<p>'+esc(d.nextAction.requirementText)+'</p>':'')+'</section>'+
        '<div class="book-actions">'+(!d.ended?button('book-track:'+(following(g.id)?'':g.id),following(g.id)?'停止追踪':'追踪'):'')+
        (d.area && !d.ended && !d.waiting?button('book-map:'+g.id,'追踪并定位'):'')+'</div>'+
        (g.id===carriageGoal && d.state==='offer'?'<p class="book-place">接下委托可领短剑和伤药。</p>':'')+
        (d.action!==g.text?'<p>'+esc(g.text)+'</p>':'')+
        signalJournal(s,c.all[g.id])+
        (d.evidence.length?'<details class="book-evidence"><summary>行动记录</summary><p>'+esc(d.result)+'</p>'+d.evidence.slice(1).map(t=>'<p>'+esc(t)+'</p>').join('')+'</details>':'')+
        '<div class="book-actions">'+d.readings.map(r=>button('reading-record:'+r.id,'查看记录 · '+r.title)).join('')+'</div>';
    }
    return nav+'<div class="journal-book '+(this.smallDetail?'detail-mode':'')+'"><div class="book-list">'+(rows || '<p>此页暂无条目。</p>')+
      '</div><article class="book-detail">'+button('book-list','返回目录')+(detail || '<p>有了新的见闻，就会记在这里。</p>')+'</article></div>'+
      '<footer><small>'+questLegend+'</small>'+(s.pinnedGoal!==undefined?button('book-auto','恢复自动追踪'):'')+'</footer>';
  }
  private help(keys:KeyBindings) {
    const key=(action:Parameters<KeyBindings['label']>[0])=>'<kbd>'+esc(keys.label(action))+'</kbd>';
    return '<article class="book-help"><h3 tabindex="-1">用地图找路</h3><ol>'+
      '<li>按 '+key('journal')+' 翻开《河岸行记》，选一件事，再选「追踪并定位」。</li>'+
      '<li>按 '+key('map')+' 也可以直接打开地图。选一个标记，再选「显示路线」或「走到附近」。</li>'+
      '<li>走到要找的人或物件旁边，按 '+key('interact')+' 交互。</li></ol>'+
      '<p>「这里的地图」能看见附近的人和路口。「地区路线」能看见村镇之间怎么走。打开断旗关后，选一个到过的地方，可以沿旧路走回去。手动移动即可停下。</p><p>'+questLegend+'</p></article>';
  }
  private chapters(s:World,c:RegionCatalog) {
    const chapter=currentChapter(s);
    if(!chapter) return '';
    const prior=s.chapters?.slice(0,-1).reverse() ?? [];
    const result=chapter.result,anchor=c.locate(chapter.anchorId);
    const status=result?{completed:'已完成',failed:'没办成',abandoned:'已放下'}[result.state]:s.directorPaused?'已暂缓':'进行中';
    const running=chapterRegions(s,c,chapter).map(r=>r.id);
    const outstanding=Object.values(s.promiseLedger ?? {}).filter(p=>['progress','deferred'].includes(p.state));
    const form=result?chapterChoices(s,c,this.nextStopOrigin,this.allowTrips):'';
    const progress=!result?'<p>'+esc(anchor?'出发处　'+anchor.region.name+' · '+anchor.place.name:'')+'</p>'+
      '<p id="chapter-notice" aria-live="polite"></p>'+
      (running.length?'<div class="book-actions">'+button('chapter-local','查看现场线索')+'</div>':'')+
      '<div class="book-actions">'+button(s.directorPaused?'chapter-resume':'chapter-pause',s.directorPaused?'恢复推进':'暂缓推进')+
      button('chapter-abandon','放下这个目标')+'</div>':'';
    return '<article class="book-detail chapter-detail"><small>'+status+'</small><h3>'+esc(chapter.goal)+'</h3>'+
      tripNotice(s)+(result?'<p>'+esc(result.text)+'</p>':progress)+
      (outstanding.length?'<h4>还没办完的约定</h4>'+outstanding.slice(-4).map(p=>'<p>'+esc(p.state==='deferred'?p.defer?.remaining ?? '' :
        p.nextStep ?? c.all[p.regionId]?.name ?? '回现场看看。')+'</p>').join(''):'')+
      form+(prior.length?'<h4>走过的旅程</h4>'+prior.map(c=>'<p><strong>'+esc(c.goal)+'</strong>　'+esc(c.result?.text ?? '')+'</p>').join(''):'')+
      '</article>';
  }
}
