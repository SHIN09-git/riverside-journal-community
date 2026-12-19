import {z} from 'zod';
import path from 'node:path';
import {checkSignal,sampleSignal,signalBrief,signalIntent,signalShape} from './signal-author.mjs';
import {signalPlaces} from '../contracts/signal.ts';
import {white} from '../contracts/whitebriar.ts';
import {roadName,roadGoals,wishes} from '../contracts/living-road.ts';
import {coastStop,coastGoals} from '../contracts/coast.ts';
import {searchAssets,searchPlay} from '../world/next/catalog.ts';
import {eventFor,observedFacts} from './candidates.mjs';
import {hashJSON} from './generation-recovery.mjs';
import {collectPlayerText,assertPlayerText} from './player-text.mjs';

const line=z.string().trim().min(5).max(62),name=z.string().trim().min(2).max(14);
export const fieldShape=z.strictObject({proposal:z.strictObject({kind:z.literal('field-v1'),content:z.strictObject({
  name,arrival:line,voice:line,kind:z.enum(['relay','echo','recital']),challenge:z.enum(['quiet','boss','adventure']),
  channels:z.tuple([name,name]),claims:z.array(z.strictObject({quote:z.string().min(1).max(64),action:z.enum(['power','listening','rescue','boss','quiet'])})).min(1).max(6)
})})});
const storyShape=z.strictObject({proposal:z.strictObject({kind:z.literal('field-v1'),content:z.strictObject({arrival:line,voice:line})})});
const route=req=>roadName(req.journey?.goal);
const supplied=req=>!!(req.activity?.world&&req.planningFacts&&['opening','chapter'].includes(req.journey?.kind));
export function fieldRequest(req){
  if(!supplied(req)||coastStop(req.journey.goal))return;
  if(route(req))return 'story';
  if(signalIntent(req)==='requested')return 'signal';
  const w=wishes(req.journey.goal),explicit=w.positives.some(a=>['power','rescue','boss','listening'].includes(a));
  return explicit&&/供电|送电|通电|电力|接线|转电|配电|试电|电路|电闸|发电|电源|井壁|水纹|回声|波纹|潮纹|守卫|旁听|静听|听完|安静听|静静听|听整|听一整|看完整|听全|不战斗.*演出|琴手|听奏|安静.*听|避开.*救|躲开.*救/.test(req.journey.goal)?'free':undefined;
}
export const fieldSchema=req=>fieldRequest(req)==='story'?storyShape:fieldRequest(req)==='signal'?signalShape:fieldShape;
const templates={
  relay:['记忆城 · 末班车','一列火车停在钟楼下。车头的汽笛只剩半口气。','我想把信寄出去。可要到哪一站，我快忘了。','诊所','列车'],
  luggage:['记忆城 · 行李房','寄存牌在风口打着转，一只旧旅行包还在等人。','这只包有很长时间没出来晒太阳了。','旧票','验孔灯'],
  harbour:['回潮码头','一排船灯沿着旧堤往回走，像是有人把夜色倒了过来。','浮标下面，偶尔能听见一声船哨。','发信台','收信台'],
  storm:['回潮码头 · 风浪','浪从堤角卷上来，港里只剩一只没有系紧的小船。','先找信号，别让归船错过最后一盏灯。','发信台','收信台'],
  echo:['回声井','井口的水朝天上流，井沿传来断续的呼救。','低音的水纹会追着你走，长音要等一下。','听风筒','水纹尺'],
  boss:['回声井 · 井底','四面井壁都在唱歌，只有守卫的影子一动不动。','水纹有长有短，最后才会露出破绽。','听风筒','水纹尺'],
  recital:['檐下露天乐台','雨停了。台上有人在调弦，水滴替他数着拍子。','请在台前坐一会儿。你离开时，我会把唱到的地方记下来。','低音弦','高音弦']
};
const dependent={luggage:['care','rail'],harbour:['verified','transferred'],storm:['verified','transferred']};
function method(words,art){
  const w=wishes(words);
  const expected=art.kind==='relay'?'power':art.kind==='recital'?'listening':art.challenge==='boss'?'boss':'rescue';
  if(w.conflict||w.quiet&&art.challenge!=='quiet'||(art.kind==='echo')===(art.challenge==='quiet')||
      w.positives.some(p=>p!=='quiet'&&p!==expected)||!art.claims.some(c=>c.action===expected)||
      art.claims.some(c=>!w.verify(c.quote,c.action))||art.channels[0]===art.channels[1])
    throw Error('原话、不能做的事与实际操作不一致。请逐字引用玩家要求的动作。');
}
export function fieldResources(words){
  const query={words:words.slice(0,110),limit:4};
  return {capabilities:searchPlay(query).matches,assets:searchAssets(query).matches};
}
export function fieldPrompt(req,feedback){
  const words=req.journey.goal,w=wishes(words);
  if(fieldRequest(req)==='signal')return [signalBrief(req),'原话：'+words,feedback].filter(Boolean).join('\n');
  return ['根据原话写一处能亲手操作的新地点，返回 field-v1。'+(route(req)?
    '系统已有地点和物理规则。只写到站时眼前所见 arrival 与路人的闲话 voice，不虚构前史、承诺或结局。场景：'+templates[route(req)][0]:
    '写出地点、到站所见、旁人的闲话与左右两处设施。relay 只能给两路中的一路永久送电，quiet；recital 是完整的安静旁听，quiet；echo 是按水纹走位救人 adventure 或击败守卫 boss。每个 claim 的 quote 须逐字摘自肯定句的操作而不是地名，action 是 power、listening、rescue、boss 或 quiet。不得写玩家已作决定，不能假装拥有未登记玩法。'),
    '原话：'+words+'。明确排除：'+w.no.join('、'),JSON.stringify(fieldResources(words)).slice(0,3000),feedback].filter(Boolean).join('\n');
}
export function addFieldFacts(branch,req,context){
  const rule=dependent[route(req)];
  if(!rule)return req;
  const entry=context?.selection??eventFor(branch,req.journey.intentEventId);
  const end=context?.result??entry?.causeEventIds.map(id=>eventFor(branch,id)).find(e=>e?.kind==='chapter_transition');
  if(!end||end.kind!=='chapter_transition'||end.payload.state!=='completed'||end.origin!=='world')return req;
  const region=end.targetIds[0],hash=observedFacts(branch).packages[region],act=end.causeEventIds.map(id=>eventFor(branch,id)).find(e=>e?.payload?.field);
  if(!act||!hash||act.kind!=='choice_committed'||act.origin!=='player'||!act.payload.terminal||act.payload.opportunityId!==region||
      !act.targetIds.includes(region)||act.payload.field.hash!==hash||!rule.includes(act.payload.field.result)||
      act.payload.nodeId!=='field-'+act.payload.field.kind||act.eventSeq>=end.eventSeq||act.worldId!==end.worldId)return req;
  req.fieldSource={region,hash,eventId:act.eventId,result:act.payload.field.result};
  if(!req.activity.causalEvents.some(a=>a.eventId===act.eventId))req.activity.causalEvents.push(act);
  return req;
}
const local=k=>'local/'+k;
const prop=(id,x,y,name,text,role='sign')=>({id,x,y,name,text,role,persona:null,fixture:null});
const choice=(label,outcome,next=null,at=null,kind='decision')=>({label,outcome,next,open:false,pay:null,gain:null,land:null,visitor:null,
  witness:at?{at:local(at),text:outcome}:null,action:{kind}});
const option=(id,at,text,choices)=>({id,at:local(at),on:'choice',tile:null,text,choices});
function pattern(req,raw,alternative){
  const routeId=route(req),t=templates[routeId],source=req.fieldSource;
  if(!t&&!raw)raw=sampleSignal(req);
  if(!t&&!raw)throw Error('自写愿望需要作者先交一份现场短稿。');
  const [name,arrival,voice,left,right]=t??[raw.name,raw.arrival,raw.voice,...raw.channels];
  if(raw&&/你曾|上次|原来你|先前|已答应|你已经|收下|说好了|给你|同意|许诺|托付|密码|谜底|柜里|三角孔|七号|乙柜|[<>]/.test(raw.arrival+raw.voice+(raw.name??'')+(raw.channels?.join()??'')))
    throw Error('到站正文只能写当前场景，不能泄露答案、伪造往事或状态。');
  const signal=!t&&raw.kind==='signal'?checkSignal(req,signalShape.parse({proposal:{kind:'field-v1',content:raw}}).proposal.content):undefined;
  if(!t&&!signal)method(req.journey.goal,raw);
  if(dependent[routeId]&&!source&&!req.upcoming)throw Error('先亲自在前一站做出选择，还没有可以沿用的结算凭据。');
  const basis=source?.result??alternative??dependent[routeId]?.[0];
  const kind=routeId==='luggage'?basis==='care'?'audit':'shunt':routeId==='storm'?'harbour':routeId==='boss'?'echo':routeId??raw.kind;
  const challenge=t?(routeId==='boss'?'boss':['storm','echo'].includes(routeId)?'adventure':'quiet'):raw.challenge;
  const channels=kind==='shunt'?['道岔','接货闸']:[left,right];
  const story=!t?'free':routeId==='echo'||routeId==='boss'||routeId==='recital'?'free':'last-train';
  const law=({signal:'和'+signal?.contact+'私下约三拍。向'+signal?.unit+'传信时，提防'+signal?.watcher+'模仿'+(signal?.copy==='first'?'第一组':'最近一组')+'听到的信号。',
    relay:'一路电只能点亮一处。两边都能试。回总闸再决定，落闸后不能撤回。',
    audit:'两只柜子有同样的号码，两只柜子有同样的孔形。去听证词，再查右边的票孔，也可以反过来。',
    shunt:'只剩一路电。先问司机，再把行李车从道岔送到接货闸。卡住可以拉回来。',
    harbour:'先去左下角核对旧船票。左发、等一拍、右收，船能回到栈桥。'+(challenge==='adventure'?'浪里还有人要救。':''),
    echo:'先看两次示范。短音横走一步，长音原地等一拍再横走。四拍后回到亮圈旁'+(challenge==='boss'?'攻击守卫。':'接住落水的人。'),
    recital:'在台前坐下，听完八句。离席时不会偷偷替你听。'})[kind];
  const goal=({signal:'辨认两边的回拍，让载人的'+signal?.unit+'安全通过。',
    relay:story==='free'?'在'+channels.join('与')+'之间分配唯一一路电。':'在诊所和列车之间分配最后一路电，找到未寄出的信。',
    audit:'找两份凭据，替乘客取回她的旅行包。',shunt:'找到司机，把行李车送入接货闸。',harbour:'让末船进港，陪她走完最后一程。',
    echo:challenge==='boss'?'抓住水纹的破绽，亲手击败守卫。':'躲开水纹，接住呼救的人。',recital:'在台前听完这一场演出。'})[kind];
  const field={version:1,kind,story,challenge,goal,law,channels,offset:0,...(signal&&{signal}),...(raw?.claims&&{claims:raw.claims}),...(source&&{source})};
  const picks=({signal:[choice('只留给接头人',signal?.contact+'把三拍藏在心里，约好只在相逢时再用。',null,'witness'),
      choice('交给'+signal?.helper,signal?.helper+'记下了暗号的用处。以后可以凭它接人。',null,'desk')],
    relay:story==='free'?channels.map((c,i)=>choice('保留'+c,c+'亮到天明，另一侧的影子落回地上。',null,i?'right':'left')):
      [choice('保留诊所','诊所的灯稳住了。乘客还记得寄存牌上的号数，空车消失在夜色里。',null,'witness'),
       choice('保留列车','末班车留在站台，司机在尾厢等人。乘客再也认不清牌上的字了。',null,'right')],
    audit:[choice('核验取包','她抱着找回的包。夹层里露出半张去回潮码头的旧船票。',null,'witness')],
    shunt:[choice('接回行李','司机把旅行包推过来。票夹里还放着回潮码头的末班票。',null,'witness')],
    harbour:[choice('交还信件','她收好信，亲手把回程地址写在了背面。',null,'witness'),choice('点灯相认','她的亲人沿着灯走来，两个人并肩坐在栈桥边。',null,'ticket')],
    echo:[choice(challenge==='boss'?'收势':'拉上岸',challenge==='boss'?'守卫放下了长戟。井水落回旧石阶。':'落水的人坐在井沿，慢慢地拧着衣角。',null,'witness')],
    recital:[choice('向乐手致意','乐手把琴弓搭在肩上。最后一点回声留在檐下。',null,'witness')]})[kind];
  return {field,picks,name,arrival:raw?.arrival??arrival,voice:raw?.voice??voice};
}
export function fieldDraft(req,raw,alternative){
  const {field,picks,name,arrival,voice}=pattern(req,raw,alternative),{kind,goal,law,channels}=field;
  const place=field.signal&&signalPlaces[field.signal.stage];
  const desk=({signal:place?.desk,relay:'总闸',audit:'寄存柜',shunt:'行李车',harbour:'旧栈桥',echo:'井沿',recital:'台前座位'})[kind];
  const who=({signal:field.signal?.contact,audit:'等包的乘客',shunt:'末班车司机',recital:'拨弦的乐手',harbour:'等船的乘客',relay:'等车的旅人',echo:'守井人'})[kind];
  const people=[prop('desk',13,9,desk,law),prop('left',7,7,channels[0],'左侧有淡淡的光。'),prop('right',19,7,channels[1],'右侧传来一阵低响。'),
    prop('ticket',7,12,place?.ticket??(kind==='harbour'?'旧船票':'沿路告示'),place?place.mask+'可以收窄传信范围。':'夜路还长，回程的路口一直开着。'),prop('witness',18,12,who,voice,'worker'),
    prop('dock',10,13,'下一班路牌','想走时再来。路书里可以提前选好下一站。')];
  if(field.signal){
    const {stage,unit}=field.signal;
    const uniforms={harbour:['ferryman','海港引水员'],neon:['red-satchel','高架通讯员'],
      aerie:['braid','风铃塔敲钟人'],orbit:['headcloth','轨道领航员']};
    const [appearanceId,occupation]=uniforms[stage];
    people.find(p=>p.id==='witness').persona={appearanceId,occupation,want:'把载人的'+unit+'接回来。',
      knowledge:'传信会引来模仿者。',voice,relationships:[]};
  }
  const anchor=req.journey.anchorId??white.gate,seed=req.upcoming?.selectedAtEventId??req.journey.intentEventId;
  const i=req.activity.clues.findIndex(c=>c.eventId===seed),basisIndex=i<0?req.activity.clues.length-1:i,refs=[req.activity.clues[basisIndex].eventId];
  const next=kind==='relay'&&field.story==='last-train'?roadGoals.luggage:kind==='audit'||kind==='shunt'?roadGoals.harbour:kind==='recital'?coastGoals.oven:roadGoals.recital;
  const earlyLead={after:{nodeId:'inspect',choiceIndex:0},anchorId:local('dock'),words:next,label:next.slice(0,14)};
  const nodeId='field-'+kind,site={width:26,height:17,ground:'c',open:true,passage:'前往'+name,people,encounters:[],
    patches:[{x:0,y:0,w:26,h:4,tile:'w'},{x:6,y:6,w:15,h:3,tile:'p'},{x:12,y:8,w:3,h:9,tile:'p'},{x:6,y:11,w:15,h:3,tile:'s'}],
    props:[{kind:'lantern',x:4,y:7,variant:0},{kind:'lantern',x:22,y:7,variant:0},{kind:'bench',x:4,y:12,variant:0},{kind:'bench',x:22,y:12,variant:0}]};
  if(place&&field.signal.stage!=='harbour'){
    site.props=[];
    site.ground=field.signal.stage==='aerie'?'s':'c';
    // Preserve a blocked edge at the skyline; the stage paints over the water.
  }
  const first=choice('环顾四周',goal,'inspect');delete first.action;
  const moments=[{id:'arrive',at:'site',on:'enter',tile:null,text:arrival,choices:[first]},option('inspect','desk',goal,[choice('读一读'+desk+'旁的告示',law,nodeId,null,'observe')]),option(nodeId,'desk',law,picks)];
  return {name,english:'The Last Lantern',arrival,possibility:goal,basisIndex,
    customScene:{reason:'different-terrain',explanation:'操作台和两边的设施需要独立站位，中央为可以走动的空地。'},
    experiencePlan:{scope:'complete_scene',goal,connection:next,earlyLead,routes:null,optionalExits:[]},
    episode:{anchor,choiceContract:'choice-actions/v1',route:null,site,moments,changes:[],field,
      playContract:{purpose:'objective',localGoal:goal,intentEventRefs:refs,factsUsed:field.source?[field.source.eventId]:[],promises:[],settlements:[],
        chapterEnds:picks.map((_,choiceIndex)=>({nodeId,choiceIndex,state:'completed',nextGoals:[]}))}},
    authorBasis:{causes:refs,reads:[]}};
}
function artOf(req,draft){
  const f=draft.episode.field,voice=draft.episode.site.people.find(p=>p.id==='witness').text;
  return route(req)?{arrival:draft.arrival,voice}:{name:draft.name,arrival:draft.arrival,voice,kind:f.kind,challenge:f.challenge,channels:f.channels,...(f.signal&&{signal:f.signal}),claims:f.claims};
}
export function assertFieldEnvelope(req,draft){
  const f=draft.episode?.field;
  if(!f&&!fieldRequest(req))return;
  const optional=f?.kind==='signal'&&!fieldRequest(req)&&signalIntent(req)==='optional'&&!coastStop(req.journey.goal);
  if(!f||!fieldRequest(req)&&!optional)throw Error('需要与本次愿望对应的现场规则。');
  const raw=(optional?signalShape:fieldSchema(req)).parse({proposal:{kind:'field-v1',content:artOf(req,draft)}}).proposal.content;
  const expected=fieldDraft(req,raw,req.fieldVariant);
  if(hashJSON(f)!==hashJSON(expected.episode.field)||hashJSON(draft.episode.site)!==hashJSON(expected.episode.site)||
    hashJSON(draft.episode.moments)!==hashJSON(expected.episode.moments)||hashJSON(draft.episode.playContract)!==hashJSON(expected.episode.playContract))
    throw Error('现场规则或操作凭据不属于这份愿望。');
}
export function fieldReviewVariants(req,draft){
  return !req.fieldSource&&dependent[route(req)]&&draft.episode?.field?
    dependent[route(req)].map(k=>{const {episode}=fieldDraft(req,artOf(req,draft),k);return {when:k,rule:episode.field.law,choices:episode.moments.at(-1).choices};}):undefined;
}
export async function verifyFieldOptions(req,draft,dir,packageId,signal){
  if(req.fieldSource||!dependent[route(req)])return;
  const {writeEpisode}=await import('./episode-author.mjs'),alternatives={};
  for(const k of dependent[route(req)]){
    signal.throwIfAborted();
    const other=fieldDraft(req,artOf(req,draft),k);assertPlayerText(collectPlayerText(other));
    const play=await writeEpisode(path.join(dir,'option-'+k),other,{...req,fieldVariant:k},packageId);
    alternatives[k]={hash:hashJSON(other),paths:play.delivery.pathCount};
  }
  return alternatives;
}
export function bindField(initial,req,draft,alternatives){
  if(initial.journey.goal!==req.journey.goal)throw Error('预约内容变了。');
  if(!dependent[route(req)])return {draft};
  const source=req.fieldSource,k=source?.result;
  if(!source||!dependent[route(req)].includes(k))throw Error('等待实际结算凭据。');
  const art=artOf(initial,draft),checked=fieldDraft(initial,art,k);
  if(alternatives?.[k]?.hash!==hashJSON(checked))throw Error('这个分支未经预检。');
  const next=fieldDraft(req,art,k);assertPlayerText(collectPlayerText(next));
  return {draft:next,variant:{choice:k,changed:next.episode.field.kind!==draft.episode.field.kind,sources:[source.eventId],checkedHash:alternatives[k].hash}};
}
