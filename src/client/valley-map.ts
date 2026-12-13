import {HEIGHT,WIDTH,type Point,type RegionCatalog} from '../../content/seed/regions';
import {connectionLock,knownGeography,routeTo} from '../world/navigation';
import {oldRoad} from '../world/familiar-road';
import {extendChart} from './road-chart';
import {chartPaper,chartSymbol,stampArt} from './atlas-art';
import {resolveActiveGoal,goals,describeGoal} from '../world/goals';
import type {World} from '../world/store';
import {bearing,localPins,questLegend,type LocalPin} from './map-pins';
import {whitePlaceNames} from '../world/white-place-names';
import {white} from '../contracts/whitebriar';
import type {MapMarker} from '../world/navigation';
import {drawMinimap} from './minimap';
import {escapeHtml as esc} from './text';
import type {RouteSelection} from './onboarding';

const button=(cmd:string,label:string)=>'<button class="action" data-act="'+esc(cmd)+'">'+esc(label)+'</button>';
const ns='http://www.w3.org/2000/svg';
type Camera={x:number;y:number;scale:number};
type Layout={points:Map<string,Point>;camera:Camera;selected?:string;markedPerson?:string;adjusted?:boolean};
function cardContext(d:ReturnType<typeof describeGoal>) {
  if(d.goal.id==='seed/white/chapter' && d.nextAction.targetId===white.wagon)return '';
  if(d.goal.id==='seed/white/bread' && d.state==='ready_to_turn_in')return '村里分到了面包。玛菈给你也留了一份。';
  const prefix=d.location+'。';
  const text=d.goal.text.startsWith(prefix)?d.goal.text.slice(prefix.length):d.goal.text;
  return text===d.action?'':text;
}
export class ValleyMap {
  private key='';
  private layout:Layout={points:new Map(),camera:{x:0,y:0,scale:1}};
  private tab:'world'|'local'='local';
  private selectedPin?:string;
  private shownRoute=false;
  private showAll=false;
  private detailsOpen=false;
  private pending?:{region?:string;goal?:string};
  private regionId='';
  private pins:LocalPin[]=[];
  private showMarkedPerson=false;
  private personLocation='';
  constructor(private preview:(step:MapMarker,targetId?:string)=>Point[]|undefined,
    private observe?:(action:'select'|'display',selection?:RouteSelection)=>void,
    private offerHint?:(selection?:RouteSelection)=>boolean) {}
  open() {
    this.tab='local';this.selectedPin=undefined;this.shownRoute=false;this.detailsOpen=false;this.pending=undefined;
    this.showMarkedPerson=true;this.personLocation='';
  }
  locateGoal(id:string) {this.pending={goal:id};}
  locateRegion(region:string) {this.pending={region};}
  private root?:HTMLElement;
  private world!:World;
  private catalog!:RegionCatalog;
  private geo!:ReturnType<typeof knownGeography>;
  private active!:ReturnType<typeof resolveActiveGoal>;
  private nodes=new Map<string,HTMLButtonElement>();
  private edges=new Map<string,SVGPathElement>();
  private drag?:{x:number;y:number;start:Camera};
  private localRegion?:object;
  private localSigns='';
  private get<T extends HTMLElement=HTMLElement>(q:string) {return this.root!.querySelector<T>(q)!;}
  private store() {
    try{localStorage.setItem(this.key,JSON.stringify({...this.layout,chart:2,points:[...this.layout.points]}));}catch{/* browser storage unavailable */}
  }
  private restore(s:World) {
    const key='riverside.atlas.v1.'+s.worldId+'.'+s.branchId;
    if(key===this.key) return;
    this.key=key;this.root=undefined;
    this.layout={points:new Map(),camera:{x:0,y:0,scale:1}};
    try {
      const data=JSON.parse(localStorage.getItem(key) ?? '{}');
      if(data.chart===2) {
        for(const [id,p] of data.points ?? []) if(typeof id==='string' && Number.isFinite(p?.x) && Number.isFinite(p?.y)) this.layout.points.set(id,p);
        if(Number.isFinite(data.camera?.x) && Number.isFinite(data.camera?.y) && data.camera.scale>=.15 && data.camera.scale<=3) this.layout.camera=data.camera;
        this.layout.adjusted=data.adjusted===true;
      }
      if(typeof data.selected==='string') this.layout.selected=data.selected;
      if(typeof data.markedPerson==='string') this.layout.markedPerson=data.markedPerson;
    }catch{/* start at the player */}
  }
  private mount(body:HTMLElement) {
    body.innerHTML='<section class="atlas"><nav class="book-tabs" aria-label="地图页"><button data-atlas="local">这里的地图</button><button data-atlas="world">地区路线</button><button class="atlas-switch" data-atlas="detail">看详情</button></nav>'+
      '<div class="atlas-world"><div class="atlas-main"><div class="atlas-viewport" tabindex="0" aria-label="地点连接图，可拖动，也可用方向键平移"><div class="atlas-plane"><svg class="atlas-lines" aria-hidden="true"><defs><marker id="atlas-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs></svg></div></div>'+
      '<div class="atlas-tools"><button data-atlas="out" aria-label="缩小">−</button><output class="atlas-scale"></output><button data-atlas="in" aria-label="放大">＋</button><button data-atlas="fit">适配全部</button><button data-atlas="player">回到玩家</button></div>'+
      '<p class="atlas-legend">● 你在这里　◆ 来过　┄ 暂时不通　→ 单向</p><p class="atlas-goal"></p></div>'+
      '<aside class="atlas-index"><div class="atlas-detail"></div><label>查找地区<input type="search" placeholder="输入已知地名" aria-label="搜索已知地区"></label><div class="atlas-results"></div></aside></div>'+
      '<div class="atlas-local"><div class="local-sheet"><div class="atlas-terrain" tabindex="-1" aria-label="当前地区地图"><canvas></canvas><svg class="local-path" aria-hidden="true"></svg><div class="atlas-signs"></div></div><p class="atlas-route-status" role="status"></p><p class="atlas-legend">▲ 你在这里　↗ 出口<br>'+questLegend+'</p></div><aside class="local-detail"></aside></div></section>';
    this.root=body.firstElementChild as HTMLElement;this.nodes.clear();this.edges.clear();this.localRegion=undefined;this.localSigns='';
    const view=this.get('.atlas-viewport'),search=this.get<HTMLInputElement>('[type=search]');
    search.oninput=()=>this.search();
    search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.get<HTMLButtonElement>('.atlas-results button')?.click();}};
    this.root.onclick=e=>{
      const b=(e.target as Element).closest<HTMLButtonElement>('button');
      if(!b) return;
      if(b.dataset.pin){
        this.showMarkedPerson=b.dataset.pin===this.layout.markedPerson;
        this.selectedPin=b.dataset.pin;this.shownRoute=false;this.detailsOpen=true;
        this.observe?.('select',this.destination());
        this.setTab();
        const detail=this.get<HTMLElement>('.local-detail h3');detail.tabIndex=-1;detail.focus({preventScroll:true});return;
      }
      if(b.dataset.select) {this.select(b.dataset.select,true);return;}
      if(b.dataset.atlas) this.control(b.dataset.atlas);
    };
    const paper=chartPaper();paper.className='chart-paper-map';paper.setAttribute('aria-hidden','true');view.prepend(paper);
    view.onkeydown=e=>{
      const delta=({ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]})[e.key];
      if(!delta) return;e.preventDefault();this.layout.adjusted=true;this.layout.camera.x+=delta[0];this.layout.camera.y+=delta[1];this.camera();this.store();
    };
    view.onpointerdown=e=>{if(e.button!==0 || (e.target as Element).closest('button'))return;
      this.drag={x:e.clientX,y:e.clientY,start:{...this.layout.camera}};view.setPointerCapture(e.pointerId);};
    view.onpointermove=e=>{if(!this.drag)return;const {x,y,start}=this.drag;
      this.layout.adjusted=true;
      Object.assign(this.layout.camera,{x:start.x+e.clientX-x,y:start.y+e.clientY-y});this.camera();};
    view.onpointerup=view.onpointercancel=()=>{if(this.drag){this.drag=undefined;this.store();}};
    view.addEventListener('wheel',e=>{e.preventDefault();this.zoom(e.deltaY<0?1.15:1/1.15);},{passive:false});
  }
  private camera() {
    const c=this.layout.camera;this.get('.atlas-plane').style.transform='translate('+c.x+'px,'+c.y+'px) scale('+c.scale+')';
    this.get('output').textContent=Math.round(c.scale*100)+'%';
    this.get('.atlas-plane').classList.toggle('sparse',c.scale<.58);
  }
  private zoom(factor:number) {
    this.layout.adjusted=true;
    const c=this.layout.camera,old=c.scale;c.scale=Math.min(3,Math.max(.15,old*factor));
    c.x*=c.scale/old;c.y*=c.scale/old;this.camera();this.store();
  }
  private control(cmd:string) {
    if(cmd==='world'||cmd==='local') {this.showMarkedPerson=false;this.tab=cmd;this.detailsOpen=false;this.shownRoute=false;this.setTab();return;}
    if(cmd==='detail'){this.detailsOpen=!this.detailsOpen;this.setTab();return;}
    if(cmd==='filter'){this.showAll=!this.showAll;this.local();this.get('[data-atlas=filter]').focus({preventScroll:true});return;}
    if(cmd==='mark-person'){
      this.layout.markedPerson=this.selectedPerson()?.place.id;
      this.showMarkedPerson=!!this.layout.markedPerson;
      this.personLocation='';this.store();this.setTab();
      this.get('[data-atlas=unmark-person]').focus({preventScroll:true});return;
    }
    if(cmd==='unmark-person'){
      this.layout.markedPerson=undefined;this.showMarkedPerson=false;
      this.personLocation='';this.store();this.setTab();
      this.root!.querySelector<HTMLElement>('[data-atlas=mark-person]')?.focus({preventScroll:true});return;
    }
    if(cmd==='route'){
      const dest=this.destination();
      if(dest && (this.tab==='world' || this.preview(dest.step,dest.targetId)!==undefined)) this.observe?.('display',dest);
      const oldFocus=document.activeElement;
      this.shownRoute=true;this.detailsOpen=false;this.setTab();
      const map=this.get(this.tab==='local'?'.atlas-terrain':'.atlas-viewport');
      if(!(oldFocus instanceof HTMLElement) || !oldFocus.getClientRects().length) map.focus({preventScroll:true});
      return;
    }
    if(cmd==='in'||cmd==='out'){this.zoom(cmd==='in'?1.25:.8);return;}
    if(cmd==='player'){this.select(this.world.player.region,true);return;}
    if(cmd==='fit') {
      this.layout.adjusted=false;
      this.fit();
    }
  }
  private fit() {
      const pts=[...this.geo.known].map(id=>this.layout.points.get(id)!);
      const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
      const rect=this.get('.atlas-viewport').getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      const scale=Math.max(.15,Math.min(1,rect.width/(r-l+200),rect.height/(b-t+136)));
      this.layout.camera={x:Math.round(-(l+r)/2*scale),y:Math.round(-(t+b)/2*scale),scale};this.camera();this.store();
  }
  select(id:string,center=false) {
    this.showMarkedPerson=false;
    this.selectRegion(id,center);
    this.observe?.('select',this.destination());
  }
  private selectRegion(id:string,center=false) {
    if(!this.geo.known.has(id)) return;
    this.layout.selected=id;this.shownRoute=false;this.detailsOpen=true;
    if(center && (this.layout.adjusted || this.geo.known.size>6)) {
      const p=this.layout.points.get(id)!,c=this.layout.camera;
      c.scale=Math.max(1,c.scale);c.x=Math.round(-p.x*c.scale);c.y=Math.round(-p.y*c.scale);
      this.layout.adjusted=true;this.camera();
    }
    for(const [key,node] of this.nodes) node.setAttribute('aria-pressed',String(key===id));
    this.setTab();this.store();
  }
  private selectedPerson() {
    const id=this.tab==='local'?this.selectedPin:this.showMarkedPerson?this.layout.markedPerson:undefined;
    const at=id && this.catalog.locate(id);
    if(at && ['speaker','elder','merchant','ferryman'].includes(at.place.kind)) return at;
  }
  private syncMarkedPerson() {
    const id=this.layout.markedPerson,at=id && this.catalog.locate(id);
    if(!this.showMarkedPerson || !at || !this.geo.known.has(at.region.id)) return;
    const key=[at.region.id,at.place.x,at.place.y].join(':');
    if(key===this.personLocation)return;
    this.personLocation=key;
    this.tab=at.region.id===this.world.player.region?'local':'world';
    this.selectedPin=at.place.id;this.shownRoute=false;
    if(this.tab==='world') this.selectRegion(at.region.id,true);
    this.detailsOpen=true;
  }
  private search() {
    const term=this.get<HTMLInputElement>('[type=search]').value.trim();
    const list=this.get('.atlas-results'), html=[...this.geo.known].filter(id=>this.catalog.get(id).name.includes(term) ||
      id===white.village && whitePlaceNames.villageAliases.some(alias=>alias.includes(term))).map(id=>'<button data-select="'+esc(id)+'">'+esc(this.catalog.get(id).name)+'</button>').join('');
    const content=html || '<small>没有找到已知地区。</small>';
    if(list.innerHTML!==content) list.innerHTML=content;
  }
  private detail() {
    const s=this.world,c=this.catalog,id=this.layout.selected!,r=c.get(id),here=s.player.region;
    const route=routeTo(s,c,id,this.geo);
    const state=here===id?'当前位置':s.facts.visited.includes(id)?'已到访':'已知未到访';
    const routeNames=[c.get(here).name];
    let from=here;
    for(const edge of route.path){
      const dest=edge.ends.find(end=>end.region!==from)!;
      routeNames.push(c.get(dest.region).name);from=dest.region;
    }
    const person=this.selectedPerson();
    const tracked=this.active.detail,related=!person && tracked?.area===id;
    const neighbors=this.geo.edges.filter(edge=>edge.ends.some(p=>p.region===id));
    const links=neighbors.map(edge=>{
      const to=edge.ends.find(p=>p.region!==id)!.region;
      const lock=connectionLock(s,c,edge,id);
      const fork=neighbors.some(other=>other!==edge && other.ends.some(end=>end.region===to));
      return '<li>'+esc(c.get(to).name)+(fork && edge.name?' · '+esc(edge.name):'')+(lock?' · '+esc(lock):fork?' · 可通行':'')+'</li>';
    }).join('');
    const content='<h3>'+esc(person?.place.name ?? (related?tracked.action:r.name))+'</h3><small>'+esc(r.name)+' · '+state+'</small>'+
      (person?'<p>现在在'+esc(r.name)+'。</p>':'')+
      (related && cardContext(tracked)?'<p>'+esc(cardContext(tracked))+'</p>':'')+
      '<p>'+esc(route.path.length?routeNames.join(' → '):route.reason)+'</p>'+
      (route.marker?'<p>第一步，'+esc(route.marker.kind==='exit'?'走到'+route.marker.name:route.marker.action==='map-person:'+white.gate?'去断旗关的关门':'找到'+route.marker.name)+'。</p>'+this.buttons(true,!!related):'')+
      (oldRoad(s,c,id,route)?'<div class="book-actions">'+button('atlas-old-road','沿旧路走到这里')+
        '</div><small>沿途遇敌或有事要处理时停步。手动移动可随时接管。</small>':'')+
      (related && !route.marker?button('atlas-task','查看任务'):'')+this.personButton()+
      '<details><summary>相邻地区</summary><ul>'+links+'</ul></details>';
    const pane=this.get('.atlas-detail');
    if(pane.dataset.region!==id || pane.dataset.copy!==content) {
      const keep=pane.dataset.region===id && pane.querySelector('details')?.open;
      pane.innerHTML=content;pane.dataset.region=id;pane.dataset.copy=content;
      if(keep)pane.querySelector('details')!.open=true;
    }
    for(const [key,line] of this.edges)line.classList.toggle('goal-edge',this.shownRoute && route.path.some(e=>e.id===key));
    for(const [key,node] of this.nodes)node.classList.toggle('route-node',this.shownRoute && route.path.some(e=>e.ends.some(p=>p.region===key)));
  }
  private buttons(walk:boolean,task:boolean) {
    return '<div class="book-actions">'+(walk?'<button class="action" data-atlas="route">显示路线</button>'+button('atlas-near','走到附近'):'')+
      (task?button('atlas-task','查看任务'):'')+'</div>';
  }
  private personButton() {
    const person=this.selectedPerson();
    if(!person)return '';
    const marked=person.place.id===this.layout.markedPerson;
    return '<button class="action" data-atlas="'+(marked?'unmark-person':'mark-person')+'">'+
      (marked?'取消人物标记':'标记此人')+'</button>';
  }
  oldDestination() {
    if(this.tab==='world')return this.layout.selected;
  }
  destination() {
    if(this.tab==='world'){
      const id=this.layout.selected;if(!id)return;
      const step=routeTo(this.world,this.catalog,id,this.geo).marker;
      if(step)return {step,goalId:!this.selectedPerson() && this.active.detail?.area===id?this.active.detail.goal.id:undefined,
        targetId:step.action?.startsWith('map-person:')?step.action.slice(11):undefined};
      return;
    }
    const pin=this.pins.find(p=>p.id===this.selectedPin);
    if(pin?.step)return {step:pin.step,targetId:pin.targetId,goalId:pin.entries.find(e=>e.kind==='tracked')?.goalId ?? pin.entries[0]?.goalId};
  }
  selectedGoalId() {
    const p=this.pins.find(p=>p.id===this.selectedPin);
    return this.tab==='world'?(this.active.detail?.area===this.layout.selected?this.active.detail?.goal.id:undefined):
      p?.entries.find(e=>e.kind==='tracked')?.goalId ?? p?.entries[0]?.goalId;
  }
  private local() {
    const s=this.world,r=this.catalog.get(s.player.region),w=r.grid?.width ?? WIDTH,h=r.grid?.height ?? HEIGHT;
    if(this.localRegion!==r){drawMinimap(this.get<HTMLCanvasElement>('.atlas-terrain canvas'),r,true);this.localRegion=r;}
    this.pins=localPins(s,this.catalog,this.geo,this.layout.markedPerson);
    const tracked=this.pins.find(p=>p.entries.some(e=>e.kind==='tracked'));
    const pin=this.pins.find(p=>p.id===this.selectedPin) ?? tracked;
    if(pin)this.selectedPin=pin.id;else this.selectedPin=undefined;
    const relevant=this.pins.filter(p=>this.showAll || p===pin || p.landmark || p===tracked ||
      p.entries.length>0 && Math.abs(p.x-s.player.x)+Math.abs(p.y-s.player.y)<=8);
    const position=(p:Point)=>'left:'+((p.x+.5)*100/w)+'%;top:'+((p.y+.5)*100/h)+'%';
    const active=this.active.detail,entry=pin?.entries.find(e=>e.kind==='tracked') ?? pin?.entries[0];
    const key=pin?.id;
    const labelPriority=(p:LocalPin)=>p===pin?3:p===tracked?2:p.symbol==='↗'?1:0;
    const points=relevant.slice().sort((a,b)=>labelPriority(b)-labelPriority(a));
    const occupied=[{x:s.player.x,y:s.player.y}];
    const signs=points.map(p=>{
      const isTracked=p===tracked,showLabel=!occupied.some(q=>Math.abs(q.x-p.x)<4 && Math.abs(q.y-p.y)<1.6);
      if(showLabel)occupied.push(p);
      const count=new Set(p.entries.filter(e=>e.kind!=='tracked').map(e=>e.goalId)).size;
      const label=p.short.length<=7?p.short:isTracked?'当前目标':p.symbol==='？'?'可交差':p.symbol==='！'?'可接委托':'地标';
      const bounds=p.step?.w && p.step.h && entry && p===pin?'<i class="local-range" style="left:'+p.step.x*100/w+'%;top:'+p.step.y*100/h+'%;width:'+p.step.w*100/w+'%;height:'+p.step.h*100/h+'%"></i>':'';
      return bounds+'<button class="atlas-pin '+(isTracked?'local-goal ':'')+(p===pin?'selected':'')+'" data-pin="'+esc(p.id)+'" style="'+position(p)+
        '" aria-label="'+esc(p.name)+'" title="'+esc(p.name)+'"><b>'+esc(p.symbol)+'</b>'+(count>1?'<sup>'+count+'</sup>':'')+
        (showLabel?'<span>'+esc(label)+'</span>':'')+'</button>';
    }).join('')+'<span class="map-player" style="'+position(s.player)+'"><b style="transform:rotate('+bearing[s.player.facing]+'deg)">▲</b><span>你在这里</span></span>';
    if(signs!==this.localSigns){this.get('.atlas-signs').innerHTML=signs;this.localSigns=signs;}
    const pathSvg=this.root!.querySelector<SVGSVGElement>('.local-path')!;
    const path=this.shownRoute && pin?.step?this.preview(pin.step,pin.targetId):undefined;
    pathSvg.setAttribute('viewBox','0 0 '+w+' '+h);
    const line=path?.length?'<polyline points="'+[s.player,...path].map(p=>(p.x+.5)+','+(p.y+.5)).join(' ')+'"/>':'';
    if(pathSvg.innerHTML!==line)pathSvg.innerHTML=line;
    const routeText=this.shownRoute?(path===undefined?'从这里走不到目标附近。':path.length?'沿金色路线走到标记附近。':'你已经在附近了。'):'';
    const status=this.get('.atlas-route-status');if(status.textContent!==routeText)status.textContent=routeText;
    const d=entry && (entry.goalId===active?.goal.id?active:this.detailsFor(entry.goalId));
    const title=d?.action ?? pin?.name ?? this.active.action;
    const where=pin?.name ?? r.name;
    const entities=relevant.map(p=>'<button data-pin="'+esc(p.id)+'" aria-pressed="'+(p.id===key)+'">'+esc(p.symbol+' '+p.name)+'</button>').join('');
    const html='<small>'+esc(r.name)+'</small><h3>'+esc(title)+'</h3>'+
      (d && cardContext(d)?'<p>'+esc(cardContext(d))+'</p>':'')+
      (pin?'<p class="selected-name">地点 · '+esc(where)+'</p>':'')+
      (d?.nextAction.requirementText?'<p>'+esc(d.nextAction.requirementText)+'</p>':'')+
      (pin?.reason?'<p>'+esc(pin.reason)+'</p>':'')+
      (this.offerHint?.(this.destination())?'<div class="atlas-help"><p>选「显示路线」，就能看到怎样走到马车旁。</p>'+button('navigation-skip','跳过提示')+'</div>':'')+
      this.buttons(!!pin?.step,!!entry)+this.personButton()+'<hr><button class="atlas-filter" data-atlas="filter" aria-pressed="'+this.showAll+'">'+
      (this.showAll?'只看附近与目标':'显示全部已知事项')+'</button><div class="atlas-places">'+entities+'</div>';
    const pane=this.get('.local-detail');if(pane.innerHTML!==html)pane.innerHTML=html;
  }
  private detailsFor(id:string) {
    const g=goals(this.world,this.catalog).find(e=>e.id===id);
    return g && describeGoal(this.world,this.catalog,g,this.geo);
  }
  private setTab() {
    this.get('.atlas-world').hidden=this.tab!=='world';this.get('.atlas-local').hidden=this.tab!=='local';
    this.root!.classList.toggle('show-details',this.detailsOpen);
    this.get('[data-atlas=detail]').textContent=this.detailsOpen?'看地图':'看详情';
    for(const b of this.root!.querySelectorAll<HTMLButtonElement>('[data-atlas=world],[data-atlas=local]'))b.setAttribute('aria-pressed',String(b.dataset.atlas===this.tab));
    if(this.tab==='local')this.local();
    else {
      this.detail();
      if(!this.layout.adjusted)requestAnimationFrame(()=>{
        if(this.root?.isConnected && this.tab==='world' && !this.layout.adjusted)this.fit();
      });
    }
  }
  update(body:HTMLElement,s:World,catalog:RegionCatalog,active=resolveActiveGoal(s,catalog)) {
    this.restore(s);this.world=s;this.catalog=catalog;this.geo=knownGeography(s,catalog);this.active=active;
    if(this.root?.parentElement!==body)this.mount(body);
    const plane=this.get('.atlas-plane'),lines=plane.querySelector('svg')!;
    const added=extendChart(this.layout.points,this.geo);
    for(const [id,btn] of this.nodes)if(!this.geo.known.has(id)){btn.remove();this.nodes.delete(id);}
    for(const id of this.geo.known){
      const pos=this.layout.points.get(id)!;
      let node=this.nodes.get(id);
      if(!node){node=document.createElement('button');node.className='valley-node';node.dataset.act='map-node:'+id;
        node.style.left=pos.x+'px';node.style.top=pos.y+'px';plane.append(node);this.nodes.set(id,node);}
      const label=(id===s.player.region?'● ':s.facts.visited.includes(id)?'◆ ':'◇ ')+catalog.get(id).name;
      const symbol=chartSymbol(catalog.get(id));
      if(node.dataset.symbol!==symbol) {
        const icon=stampArt(symbol);
        icon.setAttribute('aria-hidden','true');
        node.replaceChildren(icon,document.createElement('span'));
        node.dataset.symbol=symbol;
      }
      node.classList.toggle('is-here',id===s.player.region);
      if(node.textContent!==label) node.lastElementChild!.textContent=label;
      node.title=catalog.get(id).name;node.classList.toggle('goal-node',active.detail?.area===id);
    }
    const ids=new Set(this.geo.edges.map(e=>e.id)),pairs=new Map<string,number>();
    for(const [id,p] of this.edges)if(!ids.has(id)){p.remove();this.edges.delete(id);}
    for(const edge of this.geo.edges){
      const pair=edge.ends.map(p=>p.region).sort().join('|'),index=pairs.get(pair) ?? 0;pairs.set(pair,index+1);
      let line=this.edges.get(edge.id);
      if(!line){
        line=document.createElementNS(ns,'path');lines.append(line);this.edges.set(edge.id,line);
        const [a,b]=edge.ends.map(p=>this.layout.points.get(p.region)!);
        const mid={x:(a.x+b.x)/2+(b.y-a.y)*.16*index,y:(a.y+b.y)/2-(b.x-a.x)*.16*index};
        line.setAttribute('d','M'+a.x+' '+a.y+' Q'+mid.x+' '+mid.y+' '+mid.x+' '+mid.y+' T'+b.x+' '+b.y);
      }
      line.classList.toggle('locked',!!connectionLock(s,catalog,edge,edge.ends[0].region));
      if(!edge.bidirectional)line.setAttribute('marker-mid','url(#atlas-arrow)');else line.removeAttribute('marker-mid');
    }
    if(!this.layout.selected || !this.geo.known.has(this.layout.selected)) this.layout.selected=s.player.region;
    for(const [id,node] of this.nodes)node.setAttribute('aria-pressed',String(id===this.layout.selected));
    const summary=this.get('.atlas-goal'),detail=active.detail;
    const text=detail?'追踪中 · '+active.title+'　'+active.location+(active.marker && active.marker.kind==='exit'?'　下一步走向'+active.marker.name:''):active.title+'　'+active.action;
    if(summary.textContent!==text)summary.textContent=text;
    if(this.regionId!==s.player.region){this.selectedPin=undefined;this.shownRoute=false;this.regionId=s.player.region;this.personLocation='';}
    if(this.pending){
      const request=this.pending;this.pending=undefined;
      this.showMarkedPerson=false;
      const d=request.goal?this.detailsFor(request.goal):undefined;
      const id=d?.area ?? request.region;
      this.tab=id && id!==s.player.region && this.geo.known.has(id)?'world':'local';
      this.selectedPin=d?.nextAction.targetId;this.detailsOpen=!!d && this.tab==='local';
      if(this.tab==='world' && id){this.selectRegion(id,true);this.shownRoute=true;this.detailsOpen=false;}
    }
    this.syncMarkedPerson();
    this.camera();this.search();this.setTab();if(added)this.store();
  }
}
