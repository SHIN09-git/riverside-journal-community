import {anchors,fixtures,names,near,open,point,route,zone,type Anchor,type Point} from '../content/isle.ts';
import {command,type State,type Verb} from '../core/model.ts';
import {Vault,VaultError,type Data} from '../core/storage.ts';
import {validate} from '../author/validate.ts';
import {Ticket,localAuthor,type Reply} from '../author/scheduler.ts';
import type {EvidenceMethod} from '../author/protocol.ts';
import {Sound,View,type Preferences} from './display.ts';
import {Pages,by,el,button,hot,note,p,type Harbor,type Fn} from './sheet.ts';
import {atlas,notebook,randomSeed,rest} from './notebook.ts';
import {direction,headline} from './guide.ts';
import {visit} from './actions.ts';
declare const __BELL_BUILD__:string;
const digest=typeof __BELL_BUILD__==='string'?__BELL_BUILD__:'local-development';
const pins=by('pins'),canvas=by<HTMLCanvasElement>('sea'),panel=by('panel'),tide=by('tide');
const prefsKey='rj-bell/v1/prefs';
const defaults:Preferences={quiet:matchMedia('(prefers-reduced-motion: reduce)').matches,mute:false,big:false,contrast:false,volume:60};
function preference(){
  try{
    const x=JSON.parse(localStorage.getItem(prefsKey)??'{}');
    return {...defaults,quiet:typeof x.quiet==='boolean'?x.quiet:defaults.quiet,
      mute:x.mute===true,big:x.big===true,contrast:x.contrast===true,
      volume:Number.isFinite(x.volume)?Math.max(0,Math.min(100,x.volume)):60};
  }catch{return defaults}
}
type Walk={path:Point[],from:Point,target:Anchor|null,started:number,duration:number,show:boolean};
const keys:Record<string,Point>={ArrowLeft:point(-1,0),ArrowUp:point(0,-1),ArrowRight:point(1,0),ArrowDown:point(0,1)};
Object.assign(keys,{w:keys.ArrowUp,a:keys.ArrowLeft,s:keys.ArrowDown,d:keys.ArrowRight});
function saveText(raw:string){
  const a=el('a');a.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));a.download='bell-recovery.json';a.click();
  const url=a.href;setTimeout(()=>URL.revokeObjectURL(url),1000);
}
class Pier implements Harbor{
  state!:State;
  pages=new Pages();prefs=preference();sound=new Sound(this.prefs);view=new View(canvas,this.prefs);
  vault=new Vault(digest);
  travel:Walk|null=null;
  busy=false;position=point(0,0);
  held='';focused=0; ticket?:Ticket;
  badges=new Map<Anchor,HTMLButtonElement>();
  lastFrame=0;
  start(){
    this.style();
    for(const k of anchors){
      const b=button('',()=>this.walk(k),'marker');
      b.append(el('span','',fixtures[k].name));
      b.tabIndex=-1;b.hidden=true;this.badges.set(k,b);pins.append(b);
    }
    const openTool=(run:Fn)=>{if(this.busy)return;if(this.travel)this.halt(run);else run()};
    by('tools').append(
      button('行路',()=>openTool(()=>atlas(this))),
      button('手记',()=>openTool(()=>notebook(this))),
      button('歇脚',()=>openTool(()=>rest(this))));
    document.addEventListener('keydown',e=>{this.sound.unlock();this.press(e)});
    document.addEventListener('pointerdown',()=>this.sound.unlock(),{passive:true});
    document.addEventListener('keyup',e=>{if(e.key===this.held)this.held=''});
    window.addEventListener('blur',()=>{this.held=''});
    canvas.addEventListener('click',e=>{
      if(this.busy||this.pages.box.open)return;
      const to=this.view.tileAt(e.clientX,e.clientY);
      const k=anchors.find(k=>fixtures[k].x===to.x&&fixtures[k].y===to.y);
      if(this.travel)this.halt(()=>this.walk(k??to));
      else this.walk(k??to);
    });
    void this.load();
  }
  async load(){
    try{
      const d=await this.vault.start(randomSeed());
      this.apply(d);requestAnimationFrame(t=>this.frame(t));
      if(this.state.request){
        if(await this.act('cancelDraft',null,{reason:'unknown'}))this.note('上一笔回执未知。没再问，仍可继续走。');
      }
      if(this.state.trial)visit(this,this.state.trial.station);
    }catch(e){this.fail(e)}
  }
  style(){
    document.documentElement.classList.toggle('big',this.prefs.big);
    document.documentElement.classList.toggle('contrast',this.prefs.contrast);
  }
  savePrefs(){
    this.style();try{localStorage.setItem(prefsKey,JSON.stringify(this.prefs))}
    catch{this.note('显示设置只在这次打开时有效。')}
  }
  note(message:string){by('caption').textContent=message}
  apply(d:Data){
    this.state=d.state;this.position=this.state.position;this.focused=0;this.view.path=[];this.view.target=null;
    this.refresh();
    // Commit the camera before a newly reached interaction can open a sheet,
    // including reduced-motion travel. Never leave the old dock behind a new NPC.
    this.view.draw(this.state,this.position,performance.now(),false);this.badgesAt();
  }
  fail(e:unknown){
    this.travel=null;this.view.path=[];this.view.target=null;this.held='';
    if(this.state){this.position=this.state.position;this.refresh()}
    const fault=e instanceof VaultError?e:new VaultError('CHANGED'),r=fault.rescue;
    const msg={UNKNOWN:'这是其他版本的记录。只提供原文备份，不会覆盖。',
      DAMAGED:'这一笔记录读不通。原文会留在这里。',NO_LOCK:'当前浏览器不支持本机写入保护。请在新版浏览器用回环地址打开。',
      QUOTA:'写入失败。上一笔仍在，请先为浏览器腾出空间。',CHANGED:'画面与记录不同步。没有自动重做刚才的动作。',
      BRANCH:'没有找到匹配的分支。',ID_COLLISION:'动作编号冲突。这一步没有重复写入。'}[fault.kind];
    const actions=[button('重新读取',()=>location.reload())];
    if(fault.raw)actions.push(button('导出原文',()=>saveText(fault.raw)));
    if(r)actions.push(hot('从上一笔恢复',async()=>{
      try{
        const d=await this.vault.fork(r);this.pages.close();this.apply(d);
        if(!this.lastFrame)requestAnimationFrame(t=>this.frame(t));
        this.note('另开了一个分支。损坏的原文仍留在旧页。');
      }catch(e){this.fail(e)}
    }));
    if(fault.kind==='UNKNOWN'||fault.kind==='DAMAGED')actions.push(button('另开新档',()=>this.newRun(randomSeed())));
    this.pages.show('手记没能合上',[p(msg),note('仅影响本篇；其他游戏存档没有改动。')],actions,()=>{if(this.state)this.pages.close()});
  }
  async act(verb:Verb,f:Anchor|null,args:Record<string,unknown>={}){
    if(this.busy||!this.state)return false;
    this.busy=true;
    try{
      const a=command(this.state,verb,f,args);
      const result=await this.vault.commit(a);this.apply(result.data);
      return !result.repeated;
    }catch(e){this.fail(e);return false}
    finally{this.busy=false}
  }
  async request(text:string,mode:EvidenceMethod){
    if(!await this.act('invite','gate.entrance',{text}))return;
    this.pages.close();this.note('本地备路中，可照常入闸。');
    const brief=this.state.request!,job=this.ticket=new Ticket(brief,performance.now());
    const handle=async(r:Reply)=>{
      if(r.type==='soft'){by('announce').textContent='仍在备路，可照常走';return}
      if(this.state.request?.requestId!==job.requestId||this.state.entered)return;
      if(r.type==='ready'){
        try{
          validate(this.state,r.patch);
        }catch{await handle({type:'stop',reason:'invalid'});return}
        if(await this.act('accept',null,{patch:r.patch}))this.note('本地多备一法：'+r.patch.label+'。不用也能走。');
      }else if(r.type==='stop'&&await this.act('cancelDraft',null,{reason:r.reason})){
        this.note('没能添新办法，原来的路都能走。');
      }
    };
    void job.run(localAuthor(mode),brief,()=>this.state,r=>void handle(r));
  }
  async newRun(seed:number){
    try{
      const d=await this.vault.start(seed,true);this.pages.close();this.apply(d);this.view.wave=null;
      if(!this.lastFrame)requestAnimationFrame(t=>this.frame(t));this.note('');
    }catch(e){this.fail(e)}
  }
  async bookmark(load=false){
    try{
      if(load){this.apply(await this.vault.fork());this.note('从书签另开了一条路。')}
      else{await this.vault.mark(this.state.seq);this.note('书签夹好了。')}
      this.pages.close();
    }catch(e){this.fail(e)}
  }
  refresh(){
    const s=this.state;if(!s)return;
    const adjacent=near(s.position),chosen=adjacent[this.focused%Math.max(1,adjacent.length)];
    const d=direction(s);
    this.view.selected=chosen??null;
    const region=zone(s.position);by('isle').dataset.zone=region;
    by('place').textContent=names[region];by('condition').textContent=headline(s);
    const lead=el('div','',el('span','',chosen?'身边 · '+fixtures[chosen].name:'沿路看一看'),
      el('span','',adjacent.length>1?'Q 切换　E 互动':chosen?'E 互动':'点击地面移动'));
    lead.id='lead';
    const hint=p(d.text);hint.id='hint';
    const choices=el('div');choices.id='choices';
    if(this.travel){
      const w=this.travel;hint.textContent=w.target?'正往'+fixtures[w.target].name+'走。':'沿着木板往前。';
      lead.replaceChildren(el('span','','行路中'),el('span','','Esc 停下'));
      choices.append(button('停下',()=>this.halt()));
    }else{
      for(const [name,k] of d.options)choices.append(button(name,()=>this.walk(k),choices.childElementCount?'':'primary'));
      if(chosen&&!d.options.some(pair=>pair[1]===chosen)&&innerWidth>=650)
        choices.append(button('看'+fixtures[chosen].name,()=>visit(this,chosen),'flat'));
    }
    panel.replaceChildren(lead,hint,choices);
    tide.replaceChildren();
    if(s.request&&!this.travel)tide.append(button('撤回草稿',async()=>{
      if(await this.act('cancelDraft',null,{reason:'withdrawn'}))this.note('已撤回。下边的路照常走。');
    }));
    if(!this.travel&&chosen&&!d.options.some(pair=>pair[1]===chosen)&&innerWidth<650)
      tide.append(button('看'+fixtures[chosen].name,()=>visit(this,chosen)));
  }
  press(e:KeyboardEvent){
    if(!this.state||this.pages.box.open||e.metaKey||e.ctrlKey||e.altKey||this.busy)return;
    if(e.key==='Escape'){e.preventDefault();this.travel?this.halt():rest(this);return}
    if(Object.hasOwn(keys,e.key)){
      e.preventDefault();this.held=e.key;
      if(!this.travel)this.step(keys[e.key]);
      return;
    }
    if(e.repeat||this.travel)return;
    const list=near(this.state.position),key=e.key.toLowerCase();
    if(key==='q'){this.focused=(this.focused+1)%Math.max(1,list.length);this.refresh()}
    if(key==='e'){
      const k=list[this.focused];if(k)visit(this,k);else by('choices').querySelector('button')?.click();
    }
    if(key==='m')atlas(this);
    if(key==='j')notebook(this);
  }
  step(v:Point){
    const q=point(this.position.x+v.x,this.position.y+v.y);
    if(v.x)this.view.face=v.x;
    if(open(q,this.state))this.walk(q,false);
    else{
      const a=near(this.state.position).findIndex(k=>fixtures[k].x===q.x&&fixtures[k].y===q.y);
      if(a>=0){this.focused=a;this.refresh();this.note('就在身边，按 E 或点物件。')}
      else this.note('前面走不通。打开行路，看看别的方向。');
    }
  }
  walk(to:Point|Anchor,show=true){
    if(!this.state||this.busy||this.travel)return;
    this.pages.close();
    const target=typeof to==='string'?to:null,path=route(this.state.position,to,this.state);
    if(!path){this.note(this.state.entered?'水面不好走，试试检修道。':'前方不通，看看入闸处。');return}
    if(!path.length){
      if(target&&show)visit(this,target);
      return;
    }
    this.note('');this.view.wave=null;
    const duration=this.prefs.quiet?0:path.length===1?115:Math.max(250,Math.min(3600,path.length*86));
    this.view.target=target;this.view.path=path;
    this.travel={path,from:this.state.position,target,started:performance.now(),duration,show};this.refresh();
  }
  halt(after?:Fn){
    const job=this.travel;
    if(!job||this.busy)return;
    this.held='';
    const n=job.duration?Math.floor((performance.now()-job.started)/job.duration*job.path.length):job.path.length;
    void this.stop(job,Math.max(0,Math.min(n,job.path.length)),false,after);
  }
  async stop(job:Walk,n:number,arrived:boolean,after?:Fn){
    if(this.travel!==job)return;
    this.travel=null;this.view.path=[];this.view.target=null;
    this.position=job.path[n-1]??job.from;
    if(n&&!await this.act('walk',null,{...this.position}))return;
    if(!n)this.refresh();
    if(arrived&&job.show&&job.target)visit(this,job.target);
    else if(after)after();
    else if(this.held&&!this.pages.box.open&&Object.hasOwn(keys,this.held))this.step(keys[this.held]);
  }
  move(t:number){
    const job=this.travel;
    if(!job)return;
    const n=job.path.length,u=job.duration?Math.max(0,(t-job.started)*n/job.duration):n;
    if(u>=n){void this.stop(job,n,true);return}
    const i=Math.floor(u),p=job.path[i-1]??job.from,q=job.path[i];
    if(q.x!==p.x)this.view.face=q.x>p.x?1:-1;
    this.position=point(p.x+(q.x-p.x)*(u-i),p.y+(q.y-p.y)*(u-i));
    this.view.path=job.path.slice(i);
  }
  badgesAt(){
    const limit=panel.getBoundingClientRect().top;
    const boxes:{left:number,right:number,top:number,bottom:number}[]=[];
    const hero=this.view.surface(this.position);
    boxes.push({left:hero.x-13*this.view.scale,right:hero.x+13*this.view.scale,top:hero.y-23*this.view.scale,bottom:hero.y+6*this.view.scale});
    const cap=by('caption').getBoundingClientRect();const floating=tide.getBoundingClientRect();
    if(cap.width)boxes.push(cap);if(floating.width)boxes.push(floating);
    const entries=[...this.badges.entries()].sort(([a],[b])=>Number(this.view.selected===b)-Number(this.view.selected===a));
    for(const [k,b] of entries){
      const pt=this.view.surface(fixtures[k]);
      const x=Math.round(pt.x);
      let y=Math.round(pt.y+15*this.view.scale);
      if(Math.abs(x-hero.x)<32&&pt.y<hero.y&&hero.y-pt.y<28*this.view.scale)y=Math.round(pt.y-44-(k==='bell.wheel'?108:32)*this.view.scale);
      const half=Math.max(27,Math.ceil((fixtures[k].name.length*(this.prefs.big?15:12)+21)/2));
      const lo=x-half,hi=x+half;
      const blocked=this.travel||y<92||lo<5||hi>innerWidth-5||y+44>limit-5||boxes.some(r=>hi+4>r.left&&lo-4<r.right&&y+44>r.top&&y<r.bottom);
      if(blocked){if(!b.hidden)b.hidden=true;continue}
      boxes.push({left:lo,right:hi,top:y,bottom:y+44});
      b.hidden=false;b.style.left=x+'px';b.style.top=y+'px';b.classList.toggle('hot',this.view.selected===k);
    }
  }
  frame(t:number){
    if(!this.pages.box.open)this.move(t);
    if(t-this.lastFrame>=(this.travel?0:this.prefs.quiet?100:32)||!this.lastFrame||this.view.start>=this.lastFrame){
      this.lastFrame=t;
      this.view.draw(this.state,this.position,t,!!this.travel);this.badgesAt();
    }
    requestAnimationFrame(now=>this.frame(now));
  }
}
try{new Pier().start()}
catch{by('caption').textContent='本机存储没有启用。请用本地回环地址打开，并允许这个站点使用存储。'}
