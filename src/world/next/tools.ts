import {z} from 'zod';
import {body,enabled,key,proposal,role,short,tag,verbs,type Body,type Node,type Screen,type Site,type Step,type Stop,type Switches} from './contract';
import {check,composeStop,current,express,last,patch,proposeWorld,readBrief,retainGap,reviewBrief,submit,type Book} from './book';
import {details,partPreview,searchAssets,searchPlay} from './catalog';
import {collision,findNode,pathTo} from './engine';

const option=z.strictObject({label:tag,benefit:short,price:short,fact:key,role,property:tag});
const quick=z.strictObject({format:z.literal('pair/v1'),proposal,id:key,title:tag,goal:short,district:key,speaker:tag,
  line:short,verb:z.enum(verbs),control:role,cost:z.enum(['power','water','grain','testimony','time','risk']),options:z.tuple([option,option])});
export function view(changes:Partial<Screen>={}):Screen{
  return {on:[],open:[],people:3,traffic:'none',level:0,cue:'quiet',proof:[],...changes};
}
export function fixture(id:string,role:Site['role'],x:number,y:number,name:string,speaker?:string,line?:string):Site {
  return {id,role,at:[x,y],name,...(speaker && {speaker,line})};
}
export function movement(id:string,at:string,verb:Step['verb'],label:string,preview:string,to:string,rule:string,
  cost:Step['cost']='none',mode:Step['mode']='step',requires?:string[]):Step {
  return {id,at,verb,label,preview,to,rule,cost,mode,...(requires && {requires})};
}
export function state(id:string,line:string,v:Partial<Screen>,actions:Step[]=[],result?:Node['result']):Node{
  return {id,line,view:view(v),actions,...(result&&{result})};
}
export const map=(fixtures:Site[],overrides:Partial<Stop['map']>={}):Stop['map']=>({
  entry:[11,8],returnAt:[1,7],exit:[22,7],walls:[],fixtures,parts:[],...overrides
});
export function expand(raw:unknown):Body {
  if(!raw || typeof raw!=='object' || !('format' in raw))return body.parse(raw);
  const a=quick.parse(raw),p=a.proposal,w=p.world;
  const rule=w.rules[0].id,optionIds=['left','right'],controls=a.options.map((o,i)=>movement('give-'+i,'work',a.verb,
    o.label,o.price,'outcome-'+i,rule,a.cost,'commit'));
  const initial=state('start',a.line,{},controls);
  const endings=a.options.map((o,i)=>state('outcome-'+i,o.benefit,
    {on:[optionIds[i]],people:i?2:5,level:i?1:2,cue:i?'high':'low'},[],
    {fact:o.fact,description:o.benefit,witnesses:['work']}));
  const fixtures=[fixture('work',a.control,11,5,'操作台',a.speaker,a.line),
    ...a.options.map((o,i)=>fixture(optionIds[i],o.role,i?18:5,3,o.property))];
  if(p.transport && !fixtures.some(f=>f.id===p.transport))fixtures.push(fixture(p.transport,'boat',2,2,'渡船'));
  return body.parse({proposal:p,stop:{schema:1,id:a.id,title:a.title,district:a.district,goal:a.goal,world:w.id,
    type:'decision',map:map(fixtures),start:'start',states:[initial,...endings],references:p.basis,ruleIds:[rule]}});
}
export function preview(b:Book,id?:string) {
  const s=b.pending?.draft?.stop??current(b)?.draft.stop;
  if(!s)throw Error('请先交一站');
  const n=findNode(s,id??s.start);
  return {id:n.id,view:n.view,blocked:[...collision(s,n)],path:pathTo(s,n,s.map.entry,s.map.exit),
    title:s.title,fixtures:s.map.fixtures,frames:s.map.parts.map(partPreview),actions:n.actions};
}
export function prepare(b:Book,stats:{play:number[];queue:number[];writing:number[];busy?:boolean;enough?:boolean;paused?:boolean;offline?:boolean}){
  if(stats.busy || stats.enough || stats.paused || stats.offline || b.pending)return null;
  const recent=b.events.filter(e=>e.type==='result').at(-1);
  if(!recent && !b.promised.length)return null;
  const mean=(xs:number[])=>xs.length?xs.slice(-4).reduce((a,x)=>a+x,0)/Math.min(xs.length,4):null;
  const play=mean(stats.play),queue=mean(stats.queue),write=mean(stats.writing);
  return {type:'discardable-local',basis:recent?.id??b.promised[0],order:b.order?.id??null,
    suggested:b.promised[0]??recent?.what,scope:play==null||queue==null||write==null||play<queue+write?'one-loop':'one-loop-and-scenery',
    candidates:searchPlay({words:[recent?.what,recent&&b.locations[recent.place]?.draft.stop.goal].filter(Boolean).join(' ').slice(0,120),limit:2,recent:b.events.slice(-3).flatMap(e=>e.action?b.locations[e.place].draft.stop.states.flatMap(n=>n.actions.filter(a=>a.id===e.action).map(a=>'verb/'+a.verb)):[])}).matches.map(m=>m.id)};
}
// Adapter for one-shot JSON or incremental local calls. Never accepts code,
// URLs, paths or credentials. No model is contacted by this adapter.
export async function tool(b:Book,operation:string,value:unknown={},flags:Switches=enabled):Promise<unknown>{
  switch(operation){
    case 'readBrief':return readBrief(b,undefined,z.array(z.string()).max(8).parse(value instanceof Array?value:[]));
    case 'proposeWorld':return proposeWorld(b,value);
    case 'searchAssets':return searchAssets(value);
    case 'searchPlay':return searchPlay(value);
    case 'details':return details(z.string().parse(value));
    case 'partPreview':return partPreview(value);
    case 'composeStop':return composeStop(b,expand(value),b.order,flags);
    case 'preview':return preview(b,typeof value==='string'?value:undefined);
    case 'review':if(!b.pending?.draft)throw Error('没有原稿');return reviewBrief(b.pending.draft);
    case 'check':return check(b,b.pending?.draft,flags);
    case 'patch':{
      const q=z.strictObject({base:z.string(),change:z.unknown()}).parse(value);
      return patch(b,q.base,q.change,flags);
    }
    case 'submit':return submit(b,b.pending?.draft,flags);
    case 'gap':return retainGap(b,short.parse(value));
    default:throw Error('未授权的操作：'+operation);
  }
}
