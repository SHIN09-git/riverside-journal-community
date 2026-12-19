import type {FieldAt,FieldSpec} from '../contracts/field-activity';
import type {Region} from '../../content/seed/regions';
import type {World} from '../world/store';
import {replayField,type FieldState,type sharedScore} from '../world/field';
import type {Channel,SignalSpec} from '../contracts/signal';
import {answers,audience,echoAfter,measure,readings,rhythm,signals,signalBrief,signalHint,signalNotes,
  symbols,wasHeard,type Code,type SignalState,type Tune} from '../world/signal';
import {btn} from './panels';
import type {Dialogue} from './dialogue';
import {escapeHtml as esc} from './text';
import './signal.css';

type Score=ReturnType<typeof sharedScore>;
export type SignalDial={cmd:string;mode:Tune;code:Code;preview?:Code;score?:Score};
function flip(code:Code,index:number){
  return [...code].map((b,i)=>i===index?b==='s'?'l':'s':b).join('') as Code;
}
export function startDial(cmd:string,mode:Tune,q:FieldState,score?:Score):SignalDial{
  if(mode==='pact'&&score&&!q.signal?.pact)return {cmd,mode,code:score.code,score};
  const pact=q.signal?.pact??'sls';
  return {cmd,mode,code:mode==='lure'?flip(pact,1):pact};
}
export function flipBeat(dial:SignalDial,index:number){
  dial.code=flip(dial.code,index);
  dial.preview=undefined;
}

function transmitHint(r:SignalSpec,s:SignalState,mode:Channel,code:Code){
  if(mode==='lure'&&s.pact===code)return '这正是私约。换一拍再引开它。';
  const echo=echoAfter(r,s.echo,mode,code);
  if(!echo)return '只有'+audience(r,mode)+'会听到。';
  const again=wasHeard(r,s,'watcher',code)?'以前听过这三拍。':'';
  if(mode==='focus')return r.watcher+'这次听不到，仍会模仿 '+rhythm(echo)+'。';
  if(r.copy==='first'&&echo!==code)return r.watcher+'听得见，但只模仿最早的 '+rhythm(echo)+'。';
  if(echo===s.pact)return r.watcher+(again||'也会听到真暗号。')+'同拍时还能'+measure(r).action+'。';
  return r.watcher+again+'会学'+(r.copy==='first'?'第一次':'最近一次')+'听到的 '+rhythm(echo)+'。';
}

export function signalTalk(talk:Dialogue,f:FieldSpec,at:FieldAt,q:FieldState,dial?:SignalDial){
  const r=signals(f),s=q.signal;
  if(!r||!s||q.result||s.retired||q.sent||q.started)return;
  const brief=signalBrief(f,at,q);
  if(!dial){
    if(brief)talk.lines=at==='witness'&&!s.pact&&talk.lines[0]&&talk.lines[0]!==f.goal?[talk.lines[0],brief]:[brief];
    const notes=[];
    if(s.pact)notes.push('私约　'+rhythm(s.pact)+(s.replies?'':'　·　手记可重听'));
    if(s.replies&&readings(r,s))notes.push(readings(r,s));
    else if(s.latest&&!s.replies)notes.push('刚才　'+rhythm(s.latest.code)+' → '+audience(r,s.latest.channel));
    if(s.wrong)notes.push(answers(s));
    if(!talk.replies.length&&!q.received)notes.push(signalHint(f,q)?.text??f.goal);
    if(s.admitted)notes.push(q.text);
    if(q.shield)notes.push('铜铃还可以挡一次。');
    talk.notes=notes;
    return;
  }
  const {mode,code,preview}=dial;
  const privatePact=mode==='pact',lure=mode==='lure',same=s.pact===code;
  const listening=privatePact?r.contact+'和你，尚未发信':audience(r,mode);
  const warning=privatePact&&dial.score?.code===code?'这是交给'+dial.score.helper+'的三拍。可以换拍，约好后再传信。':
    privatePact?'试拍只在这里响。记住三拍，再去'+f.channels[0]+'传信。':
    transmitHint(r,s,mode,code);
  talk.lines=['谁能听见　'+listening];
  talk.notes=[(privatePact?'试拍':('私约 '+rhythm(s.pact)+'　·　这次'))+'　'+rhythm(code),warning];
  talk.replies=[];talk.moreReplies=[];
  const send=privatePact?'就约这三拍':lure?'发出假拍':'确认传信';
  talk.composer='<div class="beat-dial" aria-label="三拍">'+
    '<div class="beat-pads">'+[...code].map((b,i)=>
      '<button class="action" aria-label="第'+(i+1)+'拍，'+(b==='s'?'短':'长')+'，点击切换" data-act="dial:'+i+'" data-beat="'+b+'">'+
      '<kbd aria-hidden="true">'+(i+1)+'</kbd><i aria-hidden="true"></i>'+(b==='s'?'短':'长')+'</button>').join('')+'</div>'+
    '<div class="beat-actions">'+btn('dial:try',preview?'再试一次':'试拍',!preview)+
    btn('dial:commit',send,!!preview,preview!==code||lure&&same)+btn('field-back','返回')+'</div></div>';
}
export function signalJournal(s:World,r?:Region){
  const f=r?.episode?.field,row=r?.contentHash&&s.fields?.[r.contentHash];
  if(!f||!row)return '';
  const profile=signals(f);
  if(!profile)return '';
  const state=replayField(f,row).signal;
  if(!state?.pact)return '';
  const codes=[...new Set([state.pact,...state.heard.map(n=>n.code)])];
  const notes=signalNotes(profile,state);
  if(row.result==='public-call')notes.push(profile.helper+'也知道约定的用处了。');
  if(row.result==='private-call')notes.push('这次的三拍留作私约，不再用它接人。');
  return '<section class="book-signals"><h4>谁听过三拍</h4>'+notes.map(line=>'<p>'+esc(line)+'</p>').join('')+
    '<div class="beat-actions">'+codes.map(c=>btn('rehear:'+c,'重听 '+symbols(c))).join('')+'</div></section>';
}
