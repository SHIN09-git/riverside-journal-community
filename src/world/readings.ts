import {z} from 'zod';
import {postcard} from '../contracts/postcard';
import {white, type WhiteAction} from '../contracts/whitebriar';
import {isPackSaddleAction,type PackSaddleAction} from '../contracts/pack-saddle';
import {isWatchSignalsAction,type WatchSignalsAction} from '../contracts/watch-signals';
import {isBoatAction,type BoatAction} from '../contracts/bridge-run';
import {whitePlaceNames} from './white-place-names';
import {eventIdAt} from './events';
import type {World} from './store';

export const readingRecord = z.strictObject({
  postcard:postcard.optional(),
  id:z.string().min(1).max(500),
  sourceId:z.string().min(1).max(200),
  eventId:z.string().min(1).max(200).optional(),
  title:z.string().min(1).max(200),
  region:z.string().min(1).max(200),
  category:z.enum(['document','decision','outcome']),
  body:z.array(z.string().min(1).max(2000)).min(1).max(12),
  sequence:z.number().int().nonnegative(),
  page:z.number().int().nonnegative().optional(),finished:z.boolean().optional(),
  contentVersion:z.string().min(1).max(200),
  branchId:z.string().min(1).max(200)
});
export type ReadingRecord = z.infer<typeof readingRecord>;
type ReadingContent = Pick<ReadingRecord,'id'|'sourceId'|'title'|'category'|'body'|'postcard'>;

export const openingLessons={
  alarm:{sourceId:white.mara,title:'村东的警钟',body:[
    '钟响前，伊芙的商车带着旧王的通行印进了村。印章唤醒了守门人，两副残甲闯到了车后。',
    '玛菈把街上的人领进旅店。你可以拿上柜台下的短剑，回车旁护住村口。']},
  danger:{sourceId:white.soldiers[0],title:'看路和看招',body:[
    '沿路走到人物或物件身边，可以交谈、调查。路旁的布袋和石碑都可以回来再看。',
    '残甲兵举剑时，地砖会画出叉。离开那块地砖，等剑落下再靠近还手。']},
  wish:{sourceId:white.ivy,title:'写下第一站',body:[
    '伊芙帮你写路引。你可以告诉她第一站去哪儿，到了想做什么。',
    '定下去处后，可以在村里继续走动。从暂停菜单打开「新地图进度」，可以看准备得怎样，也可以改写路引。']}
} as const;
export type OpeningLesson=keyof typeof openingLessons;
export function pendingLessons(s:World,person?:string):OpeningLesson[] {
  const w=s.whitebriar;
  const ids:OpeningLesson[]=['alarm','danger'];
  if(person!==white.mara || !w?.alarm || w.sword) return [];
  return ids.filter(id=>{
    const record=s.readingRecords?.['lesson:'+id];
    return record && !record.finished;
  });
}

export function rememberOpeningLesson(next:World,id:OpeningLesson,page=openingLessons[id].body.length-1,finished=true) {
  const name='lesson:'+id,old=next.readingRecords?.[name],lesson=openingLessons[id];
  if(old?.finished || old?.page===page && !finished || page<0 || page>=lesson.body.length) return false;
  (next.readingRecords ??= {})[name]=old?{...old,page,finished}:{id:name,sourceId:lesson.sourceId,title:lesson.title,body:[...lesson.body],
    category:'document',region:next.player.region,sequence:next.eventSeq,branchId:next.branchId,contentVersion:next.buildId,page,finished};
  return true;
}

const oldInscriptionBody = [
  '石碑最后一行仍能辨认：“闻停兵钟，即止进击。”',
  '旁边一道深沟在同一条线上留下了两层锤印。'
];
export const inscriptionBody = [
  '你拨开灰土，看清石碑最后一行字：“听见停战的钟声，就停止攻击。”',
  '旁边的深沟里，一道锤印压着另一道。石碑的侧面还刻着一道红斜纹，旁边是个木轮。',
  '碑角有两幅验车刻图。王冠下刻的是一辆车。红斜纹下面，一个守卫正把长矛往回收。'
];
export const inscriptionRecordId = 'white:inscription';
const whiteReadings = {
  read:['document','断旗石碑上的旧军令'],
  sword:['outcome','玛菈交来的短剑和伤药'],
  'bread-find':['document','布袋上的纸条'],
  'bread-shelf':['document','面包架上的红线木签'],
  'bread-ask':['document','玛菈说的第一炉面包'],
  'bread-ask-missing':['document','玛菈说的第一炉面包'],
  'bread-village':['decision','这一炉面包留给'+whitePlaceNames.village],
  'bread-old-post':['decision','这一炉面包送往老驿站'],
  'bread-receipt':['outcome','第一炉面包的去向'],
  'bread-followup':['outcome','问到的旧路线索'],
  'bread-inspect':['document','旧路留下的记号'],
  'bread-rest':null,
  'bread-post-gift':null,
  'pass-stamp':['document','车轮下的验车铜签'],
  'pass-prepare-screen':null,
  'pass-signal-crown':null,
  'pass-prepare-signal':null,
  'ivy-return':null,
  'rope-trace':['document','瞭望楼下的旧绳'],
  'bell-rope':null,
  'rowan-followup':['outcome','洛安留下的笔记'],
  'rowan-note':['document','洛安的巡关笔记'],
  'try-quick-step':null,
  'try-brace':null,
  'learn-quick-step':['outcome','学会快速侧步'],
  'learn-brace':['outcome','学会稳住格挡'],
  give:['decision','为洛安包扎'],
  keep:['decision','留下伤药'],
  seal:['document','断旗下的王冠封蜡'],
  later:['decision','晚些再选第一站'],
  'vale-low':null,'vale-high':null,'vale-clear':null,'vale-rest':null,'vale-seek':null,'vale-shield':null,
  'vale-wind':['outcome','月铃谷 · 北坡的风铃'],'vale-water':['outcome','月铃谷 · 南岸的水铃'],
  'vale-find':['outcome','栗米挖出的纪念物'],
  use:null
} as const satisfies Record<Exclude<WhiteAction,PackSaddleAction|WatchSignalsAction|BoatAction>, readonly [ReadingRecord['category'],string] | null>;

export function rememberReading(next: World, content: ReadingContent, contentVersion=next.buildId) {
  const sequence=next.eventSeq+1;
  const records = next.readingRecords ??= {};
  return records[content.id] ??= {
    ...content, region:next.player.region, contentVersion, branchId:next.branchId,
    sequence, eventId:eventIdAt(next,sequence)
  };
}

export function rememberWhiteReading(next: World, action: WhiteAction, sourceId: string, text: string) {
  if(isPackSaddleAction(action) || isWatchSignalsAction(action) || isBoatAction(action)) return;
  const presentation=whiteReadings[action];
  if (!presentation) return;
  const [category,title]=presentation;
  const name=action==='vale-find'?'vale-find:'+next.player.region:action==='bread-ask-missing'?'bread-ask':action;
  return rememberReading(next,{
    id:action==='read'?inscriptionRecordId:'white:'+name,
    sourceId,category,title,body:action==='read'?[...inscriptionBody]:[text]
  });
}

export function restoreReadings(next: World, originalBuildId: string) {
  if (!next.whitebriar?.inscription || next.readingRecords?.[inscriptionRecordId]) return;
  const old=next.history.find(e=>e.kind==='find' && e.text.includes('闻停兵钟，即止进击'));
  const current=next.history.find(e=>e.kind==='find' && e.text.includes('听见停战的钟声，就停止攻击'));
  const source=old ?? current;
  (next.readingRecords ??= {})[inscriptionRecordId] = {
    id:inscriptionRecordId,sourceId:white.inscription,title:'断旗石碑上的旧军令',region:white.pass,
    category:'document',body:[...(old ? oldInscriptionBody : inscriptionBody)],sequence:source?.seq ?? 0,contentVersion:originalBuildId,
    branchId:source?.eventId?.slice(0,source.eventId.lastIndexOf(':')) || next.branchId,
    ...(source?.eventId && {eventId:source.eventId})
  };
  next.stateRevision++;
}
