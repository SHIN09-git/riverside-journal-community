import type {FieldAt,FieldInput,FieldSpec} from '../contracts/field-activity';
import {receivers,signalPlaces,signalPresets,type SignalSpec,type Audience,type Channel} from '../contracts/signal';
import type {FieldOption,FieldState} from './field';

type Beat='s'|'l';
export type Code=`${Beat}${Beat}${Beat}`;
export type Side='left'|'right';
export type Tune='pact'|Channel;
type Note={channel:Channel;code:Code;serial?:number;again?:number};
export type SignalState={
  pact?:Code;
  mask:boolean;
  // Keep first and last receipt of each (channel, code), even after compaction.
  heard:Note[];
  latest?:Note;
  echo?:Code;
  replies?:Record<Side,Code|null>;
  checks:Partial<Record<Side,boolean>>;
  witness?:'driver'|'mirror'|'helper';
  wrong?:Side;
  admitted?:Side;
  retired?:boolean;
};
export const sides=['left','right'] as const;
export const sideName={left:'左',right:'右'};
export const rhythm=(code?:Code|null)=>code?[...code].map(k=>k==='s'?'短':'长').join('·'):'无回应';
export const symbols=(code?:Code|null)=>code?[...code].map(k=>k==='s'?'●':'━').join(' '):'○ ○ ○';
export const initialSignal=():SignalState=>({mask:false,heard:[],checks:{}});
export function signals(f:FieldSpec):SignalSpec|undefined {
  // Keep the original 0.13 harbour package and already-prepared variants intact.
  if(f.kind==='harbour')return f.source?.result==='transferred'
    ?{...signalPresets.harbour,helper:'末班车司机'}:signalPresets.harbour;
  if(f.kind==='signal')return f.signal;
}
export const audienceName=(r:SignalSpec,k:Audience)=>k==='target'?r.unit:k==='helper'?r.helper:r.watcher;
export const audience=(r:SignalSpec,m:Channel)=>receivers(r,m).map(k=>audienceName(r,k)).join('、');
export const routeNames=(r:SignalSpec)=>({open:signalPlaces[r.stage].public,
  focus:signalPlaces[r.stage].mask,lure:'远端诱信'});
export const wasHeard=(r:SignalSpec,s:SignalState,who:Audience,code?:Code)=>s.heard.some(n=>
  receivers(r,n.channel).includes(who)&&(!code||code===n.code));
export const canRead=(r:SignalSpec,s:SignalState)=>!!s.pact&&wasHeard(r,s,'target',s.pact);
export const tied=(s:SignalState)=>!!s.replies&&s.replies.left===s.replies.right;
export const canChoose=(s:SignalState)=>!!s.replies&&(!tied(s)||s.checks.left!==undefined||s.checks.right!==undefined);
export const answers=(s:SignalState)=>s.replies?sides.map(k=>sideName[k]+'边 '+rhythm(s.replies![k])).join('　'):'';

// The echo has no access to the private agreement, seed, vessel or other receivers.
export function repeatHeard(rule:SignalSpec['copy'],prior:Code|undefined,heard:Code):Code {
  return rule==='first'&&prior?prior:heard;
}
export function echoAfter(r:SignalSpec,prior:Code|undefined,channel:Channel,code:Code){
  return receivers(r,channel).includes('watcher')?repeatHeard(r.copy,prior,code):prior;
}
const targetSide=(region:string):Side=>{
  let value=0;
  for(const ch of region)value=(Math.imul(value,31)+ch.charCodeAt(0))>>>0;
  return (value>>>5)&1?'left':'right';
};
const measures={
  load:{action:'试拉缆绳',positive:'绳子绷紧，吃水深',negative:'松绳垂下，船身很轻',rule:'载着人的船会绷紧缆绳'},
  thermal:{action:'扫热源',positive:'有稳定的体温',negative:'只照出冷外壳',rule:'只有载人的一边有持续热源'},
  resonance:{action:'敲响探铃',positive:'一声低沉的实响',negative:'空壳里响了两次',rule:'载人的一边只响一声，空壳会回响'}
} as const;
export const measure=(r:SignalSpec)=>measures[r.test];
export function readings(r:SignalSpec,s:SignalState){
  const m=measure(r);
  return sides.filter(k=>s.checks[k]!==undefined)
    .map(k=>sideName[k]+'边'+(s.checks[k]?m.positive:m.negative)).join('。');
}
export function heardBy(r:SignalSpec,s:SignalState,who:Audience){
  return s.heard.filter(n=>receivers(r,n.channel).includes(who))
    .map(n=>({code:n.code,via:routeNames(r)[n.channel],serial:n.serial,again:n.again}));
}
export function signalNotes(r:SignalSpec,s:SignalState){
  const notes:string[]=[];
  if(s.pact)notes.push('私约　'+r.contact+' · '+r.unit+'　'+rhythm(s.pact));
  for(const who of ['target','helper','watcher'] as const){
    const history=heardBy(r,s,who);
    notes.push(audienceName(r,who)+'　'+(history.map(n=>rhythm(n.code)+'（'+n.via+(n.serial?' · 第'+n.serial+'步':'')+(n.again?'，末次第'+n.again+'步':'')+'）').join('、')||'没听见传信'));
  }
  if(s.echo)notes.push(r.watcher+'只模仿'+(r.copy==='first'?'第一次':'最近一次')+'听到的三拍，当前为 '+rhythm(s.echo)+'。');
  if(s.replies)notes.push('回拍　'+answers(s));
  if(s.witness)notes.push('查证　'+(s.witness==='mirror'?'票孔里的水线':r.helper+'帮忙'));
  if(readings(r,s))notes.push(readings(r,s));
  if(s.wrong&&!s.retired)notes.push('误放了'+sideName[s.wrong]+'边，先收回。');
  if(s.admitted)notes.push('已接回'+sideName[s.admitted]+'边的'+r.unit+'。');
  if(s.retired)notes.push('改走船票上的旧班次。');
  return notes;
}

export function tuneFromKey(key:string):Tune|undefined {
  return /^sig-(pact|open|focus|lure)$/.exec(key)?.[1] as Tune|undefined;
}
export function decodeTune(key:string):{key:string;code:Code}|undefined {
  const m=/^(sig-(?:pact|open|focus|lure))\.([sl]{3})$/.exec(key);
  if(m)return {key:m[1],code:m[2] as Code};
}
export function signalOptions(f:FieldSpec,q:FieldState,at:FieldAt):FieldOption[] {
  const r=signals(f),s=q.signal;
  if(!r||!s||q.result||s.retired||q.sent||q.started)return [];
  const p=signalPlaces[r.stage],rows:FieldOption[]=[];
  const add=(key:string,label:string,confirm?:string)=>rows.push({key:'sig-'+key,label,confirm});
  if(s.admitted){
    if(at==='desk'&&f.kind==='signal'){
      add('private','只留给接头人','保留两人之间的约定，送他们离开？');
      add('share','把三拍交给'+r.helper,'让'+r.helper+'也知道三拍的用途，今后用它接人？');
    }
    return rows;
  }
  if(q.received)return [];
  if(at==='ticket'&&f.kind==='harbour'&&s.pact)
    add('retire','改走旧班次','本次停止辨船。船票仍然有效，已发出的信号会留在手记里。');
  if(s.wrong){
    if(at===(r.recovery==='transmitter'?'left':'desk'))add('undo',p.reset);
    return rows;
  }
  if(!s.replies){
    if(at==='witness'&&!s.heard.length)add('pact',s.pact?'换个约定':'私下约好三拍');
    if(at==='ticket'&&!s.mask&&f.source?.result!=='transferred')
      add('mask',f.kind==='harbour'?'用三角票孔裁遮片':'取下'+p.mask);
    if(s.pact&&at==='left'){
      if(s.mask)add('focus','定向传给'+audience(r,'focus'));
      add('open','用'+p.public+'传信');
      add('lure','向'+r.watcher+'发假拍');
    }
    if(at==='right'&&canRead(r,s))add('reveal','同时看两边回拍');
  }else{
    if(at==='left'||at==='right'){
      if(s.checks[at]===undefined)add('probe',sideName[at]+'侧 · '+measure(r).action);
    }
    if(tied(s)&&!s.witness){
      if(at==='ticket'&&f.source?.result==='verified')add('mirror','借三角票孔比水线');
      if(at==='witness'&&wasHeard(r,s,'helper'))add('ask','请'+r.helper+'一起查验');
    }
    if(at==='desk'&&canChoose(s))for(const k of sides)
      add('admit-'+k,'放行'+sideName[k]+'边','向'+sideName[k]+'边开放通路？放错了还可以收回，查过的证据不会丢。');
  }
  return rows;
}

// Called only after the same checks for position, active package and revision as
// every other field input. Only reveal, physical tests and admission use a side.
export function applySignal(f:FieldSpec,q:FieldState,a:FieldInput,region:string){
  const r=signals(f),s=q.signal,tune=decodeTune(a.key),key=tune?.key??a.key;
  if(!r||!s||!signalOptions(f,q,a.at).some(o=>o.key===key))throw Error('信号与当前现场不符。');
  const say=(t:string)=>{q.text=t;};
  const p=signalPlaces[r.stage],mode=tuneFromKey(key);
  if(mode){
    if(!tune)throw Error('还没有约好三拍。');
    if(mode==='pact'){
      s.pact=tune.code;
      return say('约好 '+rhythm(s.pact)+'。去'+f.channels[0]+'传信。');
    }
    if(mode==='lure'&&tune.code===s.pact)throw Error('这是真暗号，换一拍再引开对方。');
    const note={channel:mode,code:tune.code,serial:a.serial};
    const prior=s.heard.find(n=>n.channel===mode&&n.code===note.code);
    if(prior)prior.again=a.serial;
    else s.heard.push(note);
    s.latest=note;
    const echo=echoAfter(r,s.echo,mode,tune.code);
    if(echo)s.echo=echo;
    return say(rhythm(tune.code)+' 传给了'+audience(r,mode)+'。'+
      (canRead(r,s)?'去'+f.channels[1]+'看回拍。':'约定的三拍还没送到。'));
  }
  switch(key){
    case 'sig-mask':s.mask=true;return say(p.mask+'已装好。定向传给'+audience(r,'focus')+'。');
    case 'sig-retire':s.retired=true;q.reported=true;return say('旧船票上写着：左边发信，中间等一拍，右边收信。');
    case 'sig-reveal':{
      const k=targetSide(region);
      s.replies=k==='left'?{left:s.pact!,right:s.echo??null}:{left:s.echo??null,right:s.pact!};
      return say(answers(s)+'。'+(tied(s)?'两边都对。'+measure(r).rule+'。':'回到'+p.desk+'决定放谁。'));
    }
    case 'sig-probe':{
      const side=a.at as Side;
      s.checks[side]=side===targetSide(region);
      return say(readings(r,s)+'。回'+p.desk+'放行。');
    }
    case 'sig-ask':
    case 'sig-mirror':{
      s.witness=key==='sig-mirror'?'mirror':f.source?.result==='transferred'?'driver':'helper';
      for(const side of sides)s.checks[side]=side===targetSide(region);
      return say(s.witness==='mirror'?'两道水线一高一低，'+sideName[targetSide(region)]+'边吃水更深。':readings(r,s)+'。');
    }
    case 'sig-admit-left':
    case 'sig-admit-right':{
      const side=key==='sig-admit-left'?'left':'right';
      if(side!==targetSide(region)){
        s.wrong=side;
        return say('里面空无一人！在'+(r.recovery==='transmitter'?f.channels[0]:p.desk)+p.reset+'，线索还在。');
      }
      s.admitted=side;q.received=true;
      return say(r.unit+'靠近，里面的人向你招手。'+(f.challenge==='adventure'?'浪里还有人！':'回到'+p.desk+'见面。'));
    }
    case 'sig-undo':delete s.wrong;return say(p.back+'。刚才查到的线索都还在。');
    case 'sig-private':case 'sig-share':
      q.result=key==='sig-share'?'public-call':'private-call';q.index=key==='sig-share'?1:0;
      return;
  }
  throw Error('未知的传信动作。');
}

export type SignalHint={at:Exclude<FieldAt,'floor'>;text:string};
export function signalHint(f:FieldSpec,q:FieldState):SignalHint|undefined {
  const r=signals(f),s=q.signal;
  if(!r||!s||q.result)return;
  const harbour=f.kind==='harbour',p=signalPlaces[r.stage];
  const hint=(at:SignalHint['at'],text:string)=>({at,text});
  if(q.received)return hint('desk',f.challenge==='adventure'&&!q.rescued?'到旧栈桥救人。':
    harbour?'到旧栈桥，把信交还或点灯相认。':'在'+p.desk+'商量暗号的去留。');
  if(!s.pact||s.retired){
    if(q.sent)return q.waited?hint('right','去收信台接回灯号。'):hint('desk','在旧栈桥等一拍。');
    if(q.reported)return hint('left','去发信台送信。'+(s.retired?'':'也可找乘客另约暗号。'));
    return hint('witness','找'+r.contact+'私下约三拍。'+(harbour?'也可去左下看旧船票。':''));
  }
  if(s.wrong)return r.recovery==='transmitter'?hint('left','到'+f.channels[0]+p.reset+'。'):hint('desk',p.reset+'，再试一次。');
  if(canChoose(s))return hint('desk','对照线索，到'+p.desk+'放行。');
  if(s.replies){
    if(f.source?.result==='transferred'&&wasHeard(r,s,'helper'))return hint('witness','两边都答对了。请乘客叫司机，或在两侧试绳。');
    if(f.source?.result==='verified')return hint('ticket','两边都答对了。用旧船票看水线，或在两侧试绳。');
    return hint('left','两边都答对了。在任一侧'+measure(r).action+'。');
  }
  if(canRead(r,s))return hint('right','去'+f.channels[1]+'看回拍。'+
    (s.echo===s.pact&&r.copy==='latest'?'也可先发假拍引开它。':''));
  return hint('left','到'+f.channels[0]+'传信。'+(!s.mask&&f.source?.result!=='transferred'?'左下可取'+p.mask+'。':''));
}

export function signalBrief(f:FieldSpec,at:FieldAt,q:FieldState){
  const r=signals(f),s=q.signal;
  if(!r||!s||s.retired||q.result||q.received)return '';
  const p=signalPlaces[r.stage],harbour=f.kind==='harbour';
  if(s.wrong)return '放错了。'+signalHint(f,q)?.text;
  if(s.replies){
    if(at==='ticket'&&f.source?.result==='verified'&&tied(s))
      return '行李房的三角票孔刚好能框住两条水线。载人的那条吃水更深。';
    if(at==='witness'&&tied(s)&&f.source?.result==='transferred')
      return '行李车旁那位司机还在。他听见了港灯的呼叫，能帮忙试绳。';
    if(at==='witness'&&tied(s)){
      const heard=heardBy(r,s,'helper');
      const recent=heard.sort((a,b)=>(b.again??b.serial??0)-(a.again??a.serial??0))[0];
      return recent?r.helper+'最后听到的是 '+rhythm(recent.code)+'，还不知道你要接谁。要请人帮忙吗？':
        r.helper+'没听见传信。去两边亲手查验吧。';
    }
    return answers(s)+'。'+(tied(s)?measure(r).rule+'。':'哪一边对上了你们的约定？');
  }
  if(at==='witness')return s.pact?
    (canRead(r,s)?'对上了。去'+f.channels[1]+'看看谁回了话。':'别忘了把约好的三拍传给'+r.unit+'。'):
    '咱们私下约三拍。'+r.unit+'一听到这三拍就会回话。';
  if(at==='desk')return harbour?'雾里有两艘一模一样的船。找乘客约三拍，或拿旧船票按班次接船。':f.law;
  if(at==='ticket'&&!harbour)return p.mask+'能把信号收窄，只有'+audience(r,'focus')+'听得见。';
  if(at==='ticket'&&harbour)return f.source?.result==='verified'?
    '那张七号票的三角孔正好可以遮灯，只照向渡船。也可以按船票上的旧班次接船。':
    '司机还在岸边。两船若都学会了暗号，来找乘客，请司机帮忙。也可以按旧班次接船。';
  if(at==='left')return r.watcher+'只会复述'+(r.copy==='first'?'第一次':'最后一次')+'听见的三拍。'+
    (s.mask?'用'+p.mask+'就能避开它。':r.copy==='first'?'先发假拍可以引开它。':'发完真信号，再用假拍引开它。');
  if(at==='right')return canRead(r,s)?'回信到了。揭开以后就不能再改信了。':'还没收到约好的三拍。';
  return '';
}
