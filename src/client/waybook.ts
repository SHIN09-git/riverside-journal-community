import type {KeyBindings} from './controls';
import {bearingNote,waySteps,type WayPhase} from './waybook-state';
import './waybook.css';

const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const contrastKey='riverside.waybook.ink.v1';
const stamp=(paths:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+paths+'</svg>';
// Original small stamps. Never put authored text in one of these templates.
const book=stamp('<path d="M2 5q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1zM12 6v15M5 9h3M5 13h3M16 9h3M16 13h3"/>');
const bag=stamp('<path d="M9 6V3h6v3M5 12V9l3-3h8l3 3v3M5 11H3v5h2v5h14v-5h2v-5h-2M5 11l7 3 7-3M10 14v3h4v-3"/>');
const eye=stamp('<path d="M2 12Q12-3 22 12 12 27 2 12Z"/><circle cx="12" cy="12" r="3.5"/>');
const openStamp=stamp('<path d="M2 5h7M5 2v7M17 2v7M14 5h7M4 14v7h7M21 14v7h-7M8 14l4-5 4 5-4 4z"/>');

export class Waybook {
  private wasOpen=false;
  private readonly game=get('game');
  private readonly toggleButton=get<HTMLButtonElement>('way-light');
  private readonly root=document.documentElement;

  constructor(private readonly keys:KeyBindings) {
    get('way-journal').insertAdjacentHTML('afterbegin',book);
    get('way-bag').insertAdjacentHTML('afterbegin',bag);
    this.toggleButton.innerHTML=eye;
    this.toggleButton.onclick=()=>this.toggle();
    this.labels();
    try { this.root.toggleAttribute('data-way-ink',localStorage.getItem(contrastKey)==='1'); }
    catch { /* browser preferences may be disabled */ }
  }

  labels() {
    for(const action of ['pause','journal','bag','map'] as const) {
      const k=get('way-'+action+'-key'), label=this.keys.label(action);
      if(k.textContent!==label) k.textContent=label;
      k.toggleAttribute('data-long',label.length>3);
      k.closest('button')!.title=({pause:'游戏菜单',journal:'河岸行记',bag:'旅行背包',map:'旅行地图'}[action])+' · '+label;
    }
  }

  // Deliberately session-only. A fresh launch must not hide the initial guide.
  toggle() {
    if(this.game.hasAttribute('data-warden-active')) return;
    const light=this.game.toggleAttribute('data-way-light');
    const quest=get<HTMLDetailsElement>('objective');
    if(light) {
      this.wasOpen=quest.open;
      quest.open=false;
      get<HTMLDetailsElement>('journal').open=false;
    } else if(this.wasOpen) quest.open=true;
    this.toggleButton.innerHTML=light?openStamp:eye;
    this.toggleButton.title=(light?'展开界面':'轻装看风景')+' · F2';
    this.toggleButton.setAttribute('aria-pressed',String(light));
  }

  settings() {
    this.labels();
    const sample=get('dialog-body').querySelector('.reading-sample');
    if(!sample) return;
    sample.insertAdjacentHTML('afterend',
      '<div class="sound-setting way-setting"><label><input id="way-ink" type="checkbox"> 加深界面对比度</label>'+
      '<small>走路时按 F2，或点击小地图下的眼睛，可收起或展开行装。</small></div>');
    const input=get<HTMLInputElement>('way-ink');
    input.checked=this.root.hasAttribute('data-way-ink');
    input.onchange=()=>{
      this.root.toggleAttribute('data-way-ink',input.checked);
      try { localStorage.setItem(contrastKey,input.checked?'1':'0'); }
      catch {get('dialog-feedback').textContent='这次设置已生效，浏览器未能保存。';}
    };
  }

  bearing(here:{x:number;y:number},mark?:{x:number;y:number;name:string}) {
    const label=get('way-bearing');
    const note=bearingNote(here,mark);
    if(label.textContent!==note) label.textContent=note;
    const title=note && mark?mark.name+'相对你的方向，不是行走路线。':'';
    if(label.title!==title) label.title=title;
    if(label.hidden===!!note) label.hidden=!note;
  }
}

export function showWaySteps(panel:HTMLElement,phase:WayPhase) {
  let trail=panel.querySelector<HTMLOListElement>('.way-steps');
  const steps=waySteps(phase);
  if(!steps.length) {trail?.remove();return;}
  const name=phase.kind==='initial'?'地图的制作阶段':'下一站的准备阶段';
  if(!trail) {
    trail=document.createElement('ol');
    trail.className='way-steps';
    panel.querySelector('h3')!.after(trail);
  }
  const signature=phase.kind+steps.findIndex(s=>s.state==='current');
  if(trail.dataset.phase===signature)return;
  trail.dataset.phase=signature;
  trail.setAttribute('aria-label',name);
  trail.replaceChildren(...steps.map(({state,label})=>{
    const item=document.createElement('li');
    item.textContent=label;
    item.dataset.state=state;
    if(state==='current') item.setAttribute('aria-current','step');
    else item.setAttribute('aria-label',(state==='done'?'已过阶段：':'后续阶段：')+label);
    return item;
  }));
}

// Called only from GameUI after checking IME, remapping, text input, scripted
// trials and combat. Arrows move focus, never select or submit an answer.
export function wayFocus(e:KeyboardEvent,mode:'pause'|'talk'|'tabs') {
  if(e.defaultPrevented || !e.code.startsWith('Arrow') || e.shiftKey || !(e.target instanceof HTMLElement))return false;
  const target=e.target;
  const vertical=e.code==='ArrowDown' || e.code==='ArrowUp';
  const previous=e.code==='ArrowLeft'||e.code==='ArrowUp';
  let choices:HTMLButtonElement[];
  if(mode==='talk') {
    const inOptions=target.closest('#talk-options');
    if(!inOptions && (!target.closest('.talk-reading') || target.closest('summary,a,button') || !get('read-scroll').hidden))return false;
    choices=[...get('talk-options').querySelectorAll<HTMLButtonElement>('button:enabled')];
  } else {
    const group=target.closest(mode==='pause'?'#dialog-body > .choices':'.book-tabs');
    if(!group || !target.matches('button') || mode==='tabs' && vertical) return false;
    choices=[...group.querySelectorAll<HTMLButtonElement>(':scope > button:enabled')];
  }
  choices=choices.filter(button=>button.getClientRects().length);
  if(choices.length<2)return false;
  const at=choices.findIndex(button=>button===target);
  const delta=previous?-1:1;
  let next=at<0?(previous?choices.length-1:0):(at+delta+choices.length)%choices.length;
  if(vertical && at>=0 && mode!=='tabs') {
    const center=(r:DOMRect)=>r.left+r.width/2;
    const from=target.getBoundingClientRect();
    const adjacent=choices.map((button,index)=>({box:button.getBoundingClientRect(),index}))
      .filter(({box})=>previous?box.bottom<=from.top+1:box.top>=from.bottom-1)
      .sort((a,b)=>Math.abs(a.box.top-from.top)-Math.abs(b.box.top-from.top) ||
        Math.abs(center(a.box)-center(from))-Math.abs(center(b.box)-center(from)));
    if(adjacent.length)next=adjacent[0].index;
  }
  e.preventDefault();
  choices[next].focus({preventScroll:true});
  choices[next].scrollIntoView({block:'nearest',inline:'nearest'});
  return true;
}
