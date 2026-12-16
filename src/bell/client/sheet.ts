import type {Anchor,Point} from '../content/isle.ts';
import type {State,Verb} from '../core/model.ts';
import type {Vault} from '../core/storage.ts';
import type {EvidenceMethod} from '../author/protocol.ts';
import type {Sound,View,Preferences} from './display.ts';
export const by=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
export type Fn=()=>unknown;
export type Item=Node|string;
export function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',...items:Item[]){
  const element=document.createElement(tag);
  element.className=cls;
  element.append(...items);return element;
}
export const p=(msg:string,cls='')=>el('p',cls,msg);
export const row=(...items:Item[])=>el('div','group',...items);
export const stack=(...items:Item[])=>el('div','stack',...items);
export const mark=(...items:Item[])=>el('div','mark',...items);
export const note=(msg:string)=>p(msg,'small');
export function button(name:string,run:Fn,style=''){
  const b=el('button',style,name);b.type='button';
  b.addEventListener('click',()=>void run());return b;
}
export const hot=(name:string,run:Fn)=>button(name,run,'primary');
export function field(label:string,hint:string,current=''){
  const input=el('input');input.setAttribute('aria-label',label);input.placeholder=hint;
  input.autocomplete='off';input.maxLength=96;input.value=current;return input;
}
export function staff(q:string){
  const a=el('div','staff');
  for(let i=0;i<3;i++){
    const k=q[i],b=el('div','beat'+(k?' active '+(k==='s'?'short':'long'):''),
      el('i'),el('b','',k?(k==='s'?'短':'长'):'第'+(i+1)+'拍'));
    a.append(b);
  }
  a.setAttribute('aria-live','polite');return a;
}
export class Pages{
  box=by<HTMLDialogElement>('modal');
  origin?:HTMLElement;
  dismiss:Fn=()=>this.close();
  constructor(){
    this.box.addEventListener('cancel',e=>{e.preventDefault();this.dismiss()});
    this.box.addEventListener('keydown',e=>{
      if(e.key==='Tab'){
        const opts=Array.from(this.box.querySelectorAll<HTMLElement>('button:enabled, input, select'));
        const i=opts.indexOf(document.activeElement as HTMLElement);
        if(!e.shiftKey&&i===opts.length-1){e.preventDefault();opts[0]?.focus()}
        if(e.shiftKey&&i===0){e.preventDefault();opts.at(-1)?.focus()}
      }
    });
  }
  show(title:string,content:Item[],actions:HTMLElement[]=[],exit?:Fn,focus?:HTMLElement,variant=''){
    const h=el('h2','',title);h.id='title';
    this.dismiss=exit??(()=>this.close());
    const back=button('返回',this.dismiss,'flat');
    const header=el('div','top',h,back),body=el('div','body',...content);
    const foot=el('div','foot bar',...actions);
    if(!this.box.open)this.origin=document.activeElement as HTMLElement;
    this.box.className=variant;
    this.box.replaceChildren(header,body,foot);
    if(!this.box.open)this.box.showModal();
    (focus??body.querySelector<HTMLElement>('button:enabled, input, select')??actions[0]??back)
      .focus({preventScroll:true});
    body.scrollTop=0;
  }
  close(){
    if(!this.box.open)return;
    this.box.close();
    const target=this.origin?.isConnected&&this.origin!==document.body?this.origin:by('panel').querySelector('button');
    target?.focus({preventScroll:true});
    this.origin=undefined;
  }
}
export interface Harbor{
  state:State; pages:Pages; sound:Sound; prefs:Preferences; view:View; vault:Vault;
  savePrefs():void; note(message:string):void; walk(to:Anchor|Point,show?:boolean):void; refresh():void;
  act(verb:Verb,f:Anchor|null,args?:Record<string,unknown>):Promise<boolean>;
  request(text:string,method:EvidenceMethod):Promise<void>;
  newRun(seed:number):Promise<void>; bookmark(load?:boolean):Promise<void>;
}
export function ask(h:Harbor,title:string,description:string,yes:string,run:Fn,back?:Fn){
  const no=back??(()=>h.pages.close());
  const cancel=button('取消',no);
  h.pages.show(title,[p(description)],[hot(yes,run),cancel],no,cancel);
}
