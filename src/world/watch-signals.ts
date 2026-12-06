import {white} from '../contracts/whitebriar';
import type {WatchSignal,WatchSignals,WatchSignalsAction} from '../contracts/watch-signals';
import {eventIdAt} from './events';
import type {World} from './store';
import type {WhiteResult} from './whitebriar';

export const watchSignalNames={flag:'旗',lamp:'灯'} satisfies Record<WatchSignal,string>;
export const watchSignalReplies={
  enter:{signals:['lamp','flag'],meaning:'门已开，请进关'},
  followWall:{signals:['flag','lamp'],meaning:'沿墙慢走'},
  unload:{signals:['lamp','lamp'],meaning:'进门卸药'},
  wait:{signals:['flag','flag'],meaning:'原地等候'}
} as const;

export const watchSignalLetters={
  entry:{
    title:'石棚来号',
    introduction:'石棚檐下探出一根旗杆。有人朝关墙连举两次旗。',
    incoming:['flag','flag'],
    question:'关门开了吗？',
    clue:'门闩已经抬起。回个号，让等在石棚的人进关。',
    reply:watchSignalReplies.enter.signals,
    receipt:'石棚那边收起旗。背篓人进关，把后头的药车指给你看。'
  },
  delivery:{
    title:'药车来号',
    introduction:'石棚后传来车轴的吱呀声。赶药车的人扶着灯杆，等你回号。',
    incoming:['flag','lamp','lamp','flag'],
    question:'车该怎么走？药卸在哪儿？',
    clue:'路心还有碎石，沿墙能过。门内墙根有一块空地。先回走法，再回卸药处，两句接着发。',
    reply:[...watchSignalReplies.followWall.signals,...watchSignalReplies.unload.signals],
    receipt:'药车沿墙进门，停在墙根卸货。你从车夫手里收下 1 株草药。'
  }
} as const;

export function nextWatchSignal(watch?:WatchSignals) {
  if(watch?.deliveryEvent) return;
  return watch?.entryEvent ? watchSignalLetters.delivery : watchSignalLetters.entry;
}

export function playWatchSignals(s:World,action:WatchSignalsAction):WhiteResult {
  const w=s.whitebriar;
  if(!w?.victory) return {changed:false,text:'等关门打开，再到旧号台回号。'};
  const letter=nextWatchSignal(w.watchSignals);
  if(!letter) return {changed:false,text:'两封回号都已收到。可以重读回号簿。'};

  const draft=w.watchSignals?.draft ?? [];
  const slots=letter.reply.length;
  if(action==='watch-send') {
    if(draft.length<slots) return {changed:false,text:'这一封要排满 '+slots+' 记才能发出。'};
    if(letter.reply.some((signal,i)=>draft[i]!==signal))
      return {changed:false,text:'远处的号灯连晃三下，请重发。对照关内回号牌，把排错的几记退掉。'};

    const eventId=eventIdAt(s,s.eventSeq+1),entry=w.watchSignals?.entryEvent;
    w.watchSignals=entry?{draft:[],entryEvent:entry,deliveryEvent:eventId}:{draft:[],entryEvent:eventId};
    if(entry) s.player.bag.herb++;
    return {changed:true,text:letter.receipt,category:'quest',detail:{
      kind:'frontier_action',targetIds:[white.watchSignals,entry?white.watchSecondArrival:white.watchFirstArrival],
      causeEventIds:[entry ?? w.victory],payload:{action}
    }};
  }

  if(action==='watch-undo') {
    if(!draft.length) return {changed:false,text:'号台上还没有待发的记号。'};
    draft.pop();
  } else {
    if(draft.length>=slots) return {changed:false,text:'号台已经排满。可以发出回号，也可以退一记重排。'};
    draft.push(action==='watch-flag'?'flag':'lamp');
  }
  w.watchSignals ??= {draft};
  return {changed:true,text:draft.length?'号台上排了「'+draft.map(mark=>watchSignalNames[mark]).join('、')+'」。':'号台上的回号已清空。'};
}
