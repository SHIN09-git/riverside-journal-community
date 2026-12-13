import type {WatchSignal} from '../contracts/watch-signals';
import {nextWatchSignal,watchSignalLetters,watchSignalNames,watchSignalReplies} from '../world/watch-signals';
import type {World} from '../world/store';
import type {Dialogue} from './dialogue';
import {btn} from './panels';
import {escapeHtml} from './text';

const marks={flag:'⚑',lamp:'◇'} satisfies Record<WatchSignal,string>;

function signalPairs(signals:readonly (WatchSignal|undefined)[]) {
  const pairs=signals.length>2?[signals.slice(0,2),signals.slice(2)]:[signals];
  return '<span class="watch-signal-pairs">'+pairs.map(pair=>'<span class="watch-signal-pair">'+pair.map(mark=>mark ?
    '<span class="watch-signal-token" data-signal="'+mark+'"><span aria-hidden="true">'+marks[mark]+'</span> '+watchSignalNames[mark]+'</span>' :
    '<span class="watch-signal-slot"><span aria-hidden="true">·</span> 空</span>').join('')+'</span>').join('')+'</span>';
}

function signalRow(label:string,signals:readonly (WatchSignal|undefined)[],note:string) {
  return '<div class="watch-signal-row"><strong>'+escapeHtml(label)+'</strong>'+signalPairs(signals)+
    '<span>'+escapeHtml(note)+'</span></div>';
}

const signalKey='<strong>关内回号牌</strong><ul class="watch-signal-key" aria-label="关内回号牌">'+Object.values(watchSignalReplies).map(code=>
  '<li>'+signalPairs(code.signals)+'<span>'+escapeHtml(code.meaning)+'</span></li>').join('')+'</ul>';

export function watchSignalsDialogue(talk:Dialogue,s:World) {
  const w=s.whitebriar;
  if(!w?.victory) return;

  const watch=w.watchSignals,letter=nextWatchSignal(watch);
  const received=[watch?.entryEvent && watchSignalLetters.entry,watch?.deliveryEvent && watchSignalLetters.delivery];
  const archive=received.filter(item=>!!item).map(item=>
    signalRow(item.title,item.incoming,item.question)+signalRow('已发回号',item.reply,item.receipt)).join('');
  const reread=archive?'<details class="watch-signal-archive"><summary>重读回号簿</summary>'+archive+'</details>':'';
  if(!letter) {
    talk.lines.push('药车已经在墙根卸了货。两封回号都写在簿上。');
    talk.composer='<div class="watch-signal-board">'+reread+'</div>';
    if(w.victory)talk.replies.push(btn('sky:page','看看回号簿背面的星图'));
    talk.replies.push(btn('close','离开旧号台'));
    return;
  }

  const draft=watch?.draft ?? [],slots=letter.reply.length,full=draft.length===slots;
  talk.lines.push(letter.introduction);
  talk.notes.push(letter.clue,'照关内回号牌排好顺序，再发出回号。');
  talk.composer='<div class="watch-signal-board">'+signalRow(letter.title,letter.incoming,letter.question)+
    signalRow('待发回号',Array.from({length:slots},(_,i)=>draft[i]),draft.length+' / '+slots+' 记')+signalKey+reread+'</div>';
  talk.replies.push(btn('white:watch-flag','扬旗',false,full),btn('white:watch-lamp','提灯',false,full),
    btn('white:watch-undo','退一记',false,!draft.length),btn('white:watch-send','发出回号',true,!full),
    btn('close','离开旧号台'));
}
