import {exists,near,route,zone,type Anchor,type Point} from '../content/isle.ts';
import {aware,canBerth,canCall,heard,isCode,isEmitter,isLamp,last,other,sentTrue,vessel,
  type Action,type Event,type Kind,type Observation,type Side,type State,type Verb} from './model.ts';
import {visibility} from './sight.ts';
import {brief,evidence,validate} from '../author/validate.ts';

export const assert=(ok:unknown,msg:string):void=>{if(!ok)throw Error(msg)};
const exact=(o:unknown,k:string[])=>!!o&&typeof o==='object'&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const textOk=(v:unknown)=>typeof v==='string'&&v.length<=96&&!/[\x00-\x1f]/.test(v);
const simpleId=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v);
export const isStanding=(s:State,id:Anchor)=>near(s.position).includes(id);
export function legalActions(s:State,f:Anchor|null,atDistance=false):Verb[]{
  if(f===null)return ['walk','fork',...(s.request?['accept','cancelDraft'] as Verb[]:[])];
  if(!atDistance&&!isStanding(s,f))return [];
  const allowed:Verb[]=[];
  if(s.trial?.station===f)allowed.push('cancel');
  if(f==='bridge.rope'&&!s.entered&&!last(s,'SignalSent'))allowed.push('trial',...(s.trial?.station===f?['agree' as const]:[]));
  if(s.code&&!s.entered){
    if(f==='bell.shutter')allowed.push('shield',...(s.screen==='closed'?['aim' as const]:[]));
    if(f==='cove.mirror')allowed.push('turn');
    if(isEmitter(f)&&(f==='bell.wheel'?s.screen!=='closed':s.lamp===f)){
      allowed.push('trial');
      if(s.trial?.station===f)allowed.push('signal');
    }
    if((f==='bell.wheel'||f==='gate.entrance')&&canCall(s))allowed.push('help');
    if(f==='gate.entrance'&&sentTrue(s)){
      allowed.push('enter');
      if(!s.orderSpent)allowed.push('invite');
    }
  }
  if(s.entered&&!s.cargo){
    if(f==='gate.reply'&&!s.replies)allowed.push('reveal');
    const n=s.proposal?.nodes.find(n=>n.id===s.node);
    if(n&&n.at===f)allowed.push('proof');
    if(f==='gate.baffleLeft'||f==='gate.baffleRight'||(s.crew&&f==='gate.observer'))allowed.push('pull','reset');
    if(f==='dock.berth'&&canBerth(s)&&s.berth==='empty')allowed.push('open');
    if(f==='dock.winch'&&s.berth==='wrong')allowed.push('winch');
    if(f==='dock.cargo'&&s.berth==='right')allowed.push('cargo');
  }
  if(s.cargo){
    if((f==='dock.cargo'||f==='bridge.home')&&s.decision==='pending'){
      allowed.push('share','trial');
      if(s.trial?.station===f&&s.trial.code!==s.code)allowed.push('rotate');
    }
    if(f==='bridge.home')allowed.push(s.home?'intent':'home');
  }
  return allowed;
}
export type Transition={state:State,events:Event[]};
export function reduce(prev:State,a:Action):Transition{
  assert(exact(a,['verb','fixtureId','actionId','worldId','branchId','sceneId','expectedSeq','args'])&&
    simpleId(a.actionId)&&a.worldId===prev.worldId&&a.branchId===prev.branchId,'WRONG_BRANCH');
  assert(a.expectedSeq===prev.seq&&a.sceneId===zone(prev.position),'STALE_ACTION');
  assert(!prev.events.some(e=>e.actionId===a.actionId),'USED_ID');
  const f=a.fixtureId, arg=a.args;
  assert((f===null||exists(f))&&legalActions(prev,f).includes(a.verb),'UNAVAILABLE');
  const keys=(...k:string[])=>assert(exact(arg,k),'ARGUMENTS');
  const s:State={...prev,events:prev.events.slice(),observations:prev.observations.slice(),ropes:{...prev.ropes}};
  const emit=(type:Kind,payload:Record<string,unknown>={},causeIds:string[]=[]):Event=>{
    const seq=++s.seq;
    const e={type,id:s.branchId+':'+seq,seq,worldId:s.worldId,branchId:s.branchId,sceneId:zone(s.position),
      fixtureId:f,actionId:a.actionId,causeIds,payload};
    s.events.push(e);
    return e;
  };
  const causes=(...kinds:Kind[])=>kinds.map(k=>last(s,k)?.id).filter((x):x is string=>!!x);
  const stop=(reason:string)=>{
    if(s.request||s.proposal&&!s.entered){
      s.stopReason=reason;s.request=null;s.proposal=null;s.node=null;
      emit('RequestStopped',{reason},causes('RequestIssued'));
    }
  };
  function revise(){s.orderRev++;stop('信号或路程已更改')}
  function observe(source:Event,code:Observation['code'],channel:Observation['channel'],receiver:Observation['receiver']){
    const read={receiver,sourceId:source.id,channel,code,version:s.authVersion,station:f!};
    s.observations.push(read);emit('SignalObserved',read,[source.id]);
  }
  const side=():Side=>{keys('side');if(arg.side!=='left'&&arg.side!=='right')throw Error('SIDE');return arg.side};
  switch(a.verb){
    case 'walk':{
      keys('x','y');
      const to={x:arg.x,y:arg.y} as Point;
      const path=route(s.position,to,s);
      assert(path&&path.length,'BLOCKED');
      const changed=zone(to)!==zone(s.position);
      s.position=to;s.trial=null;
      if(changed&&!s.entered&&['cove','bell'].includes(zone(to))){
        revise();emit('Diverted',{zone:zone(to)});
      }
      emit('Walked',to);break;
    }
    case 'trial':{
      keys('code');if(!isCode(arg.code))throw Error('CODE');
      const tried=emit('Tried',{code:arg.code,audience:isEmitter(f)?visibility(s,f):['pilot']});
      s.trial={station:f!,code:arg.code,id:tried.id};break;
    }
    case 'cancel':
      keys();s.trial=null;emit('Cancelled',{},causes('Tried'));break;
    case 'agree':
    case 'rotate':{
      keys();const t=s.trial!;
      s.code=t.code;s.authVersion++;s.trial=null;
      if(a.verb==='rotate')s.decision='private';
      const e=emit(a.verb==='agree'?'CodeAgreed':'CodeRotated',{code:t.code,version:s.authVersion},[t.id,...causes('CargoReturned')]);
      observe(e,t.code,'面授','pilot');break;
    }
    case 'shield':
      keys();s.screen=s.screen==='open'?'closed':'open';s.trial=null;
      emit('ScreenClosed',{mode:s.screen});break;
    case 'aim':
      keys();s.screen='aimed';emit('SoundAimed',{},causes('ScreenClosed'));break;
    case 'turn':
      keys('lamp');if(!isLamp(arg.lamp))throw Error('MIRROR');
      s.lamp=arg.lamp;s.trial=null;emit('MirrorTurned',{lamp:arg.lamp});break;
    case 'signal':{
      if(!isEmitter(f))throw Error('STATION');
      keys();const list=visibility(s,f);assert(list.length,'NO_BEAM');
      const t=s.trial!;s.trial=null;revise();
      const e=emit('SignalSent',{code:t.code,audience:list,version:s.authVersion},[t.id,...causes('CodeAgreed')]);
      for(const p of list)observe(e,t.code,isLamp(f)?'灯':'钟',p);
      break;
    }
    case 'help':{
      keys();revise();
      const from=heard(s,'crew').at(-1)!;
      const e=emit('HelpAsked',{who:'crew'},[from.sourceId]);s.crew=true;emit('CrewOpened',{who:'crew'},[e.id]);break;
    }
    case 'invite':{
      keys('text');assert(textOk(arg.text),'TEXT');s.orderSpent=true;s.provider='mock';
      s.request=brief(s,a.actionId,arg.text as string);emit('RequestIssued',{requestId:a.actionId,basis:s.request.basisHash},causes('SignalSent','CrewOpened'));break;
    }
    case 'cancelDraft':{
      keys('reason');assert(['withdrawn','expired','unknown','invalid','offline'].includes(String(arg.reason)),'REASON');
      stop(String(arg.reason));s.orderRev++;break;
    }
    case 'accept':{
      keys('patch');
      const p=validate(s,arg.patch);s.proposal=p;s.node=p.start;s.request=null;
      emit('PatchLocked',{requestId:p.requestId,basis:p.basisHash},causes('RequestIssued'));break;
    }
    case 'enter':
      keys();if(s.request)stop('已入闸');s.entered=true;
      emit('Arrived',{via:'gate.entrance'},[...causes('SignalSent','CrewOpened','PatchLocked'),
        ...heard(s,'pilot').filter(o=>o.code===s.code&&isEmitter(o.station)).map(o=>o.sourceId)].filter((v,i,a)=>a.indexOf(v)===i));
      break;
    case 'reveal':{
      keys();
      const cargo=vessel(s),witness=heard(s,'lookout');
      const known=aware(s,'lookout')?witness.find(o=>o.code===s.code):witness.at(-1);
      const replies={left:null,right:null} as State['replies'] & {};
      replies[cargo]=s.code;replies[other(cargo)]=known?.code??null;s.replies=replies;
      emit('ReplyRevealed',replies,[...causes('CodeAgreed','Arrived'),...(known?[known.sourceId]:[])]);break;
    }
    case 'proof':{
      keys('index');const p=s.proposal!,n=p.nodes.find(n=>n.id===s.node)!;
      if(!Number.isInteger(arg.index)||!n.actions[arg.index as number])throw Error('INDEX');
      const step=n.actions[arg.index as number],seen=evidence(s);
      assert(seen.secret&&seen.decoy,'FALSE_FACT');
      s.node=step.next;if(step.effect==='addLocalEvidence')s.optional=true;
      emit('ProofStep',{verb:step.verb,effect:step.effect,known:seen.decoy!.code,side:other(vessel(s))},
        [...p.reads,...causes('PatchLocked','ProofStep')]);break;
    }
    case 'pull':
    case 'reset':{
      const k=side();
      assert(f==='gate.observer'||(f==='gate.baffleLeft')===(k==='left'),'PANEL');
      const felt=k===vessel(s);
      if(a.verb==='pull')s.ropes[k]=felt;
      else delete s.ropes[k];
      emit(a.verb==='pull'?'RopeVerified':'BaffleReset',{side:k,tension:a.verb==='pull'?felt:null,assisted:f==='gate.observer'},
        causes('Arrived','CrewOpened'));break;
    }
    case 'open':{
      const k=side();
      s.berth=k===vessel(s)?'right':'wrong';
      emit('BerthChosen',{side:k,result:s.berth},causes('ReplyRevealed','RopeVerified','ProofStep','WinchReset'));break;
    }
    case 'winch':
      keys();s.berth='empty';emit('WinchReset',{},causes('BerthChosen'));break;
    case 'cargo':
      keys();s.cargo=true;emit('CargoReturned',{count:1},causes('BerthChosen'));break;
    case 'share':{
      keys();s.decision='shared';s.trial=null;
      const e=emit('CodeShared',{code:s.code},causes('CargoReturned'));observe(e,s.code!,'面授','crew');break;
    }
    case 'home':
      keys();s.home=true;emit('HomeRevisited',{decision:s.decision},causes('CargoReturned','CodeShared','CodeRotated'));break;
    case 'intent':
      keys('text');assert(textOk(arg.text),'TEXT');
      s.wish=arg.text as string;emit('IntentNoted',{text:s.wish},causes('HomeRevisited'));break;
    case 'fork':{
      keys('branchId');const ancestor=s.branchId;
      assert(simpleId(arg.branchId)&&arg.branchId!==ancestor&&!prev.events.some(e=>e.branchId===arg.branchId),'BRANCH');
      s.branchId=arg.branchId as string;s.orderRev++;stop('分支已更改');
      emit('Forked',{ancestor,at:prev.seq});break;
    }
  }
  return {state:s,events:s.events.slice(prev.events.length)};
}
