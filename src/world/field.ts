import type {World} from './store';
import {inReach,type Region,type RegionCatalog} from '../../content/seed/regions';
import {episodeState} from '../contracts/episode';
import {echoCentre,fieldSeats,fieldDuration,fieldAt,type FieldInput,type FieldAt,type FieldRecord,type FieldSpec} from '../contracts/field-activity';
import {melody} from '../contracts/moon-vale';
import {containsEvent} from './events';
import {applySignal,decodeTune,initialSignal,signalOptions,signals,type Code,type SignalState} from './signal';

export type FieldOption={key:string,label:string,confirm?:string};
export type FieldState={
  lamp:'left'|'right'|'off';reported:boolean;punch:boolean;buffer:boolean;jam:boolean;tested?:number;
  hint:boolean;shield:boolean;used:boolean;help:boolean;started:boolean;sent:boolean;waited:boolean;received:boolean;
  music:number;seated:boolean;pattern:string[];beat:number;held:boolean;show:number;rescued:boolean;origin?:{x:number,y:number};
  result?:string;index?:number;text:string;signal?:SignalState
};
export const fieldSpot=(r:Region,id:string)=>r.places.find(p=>p.id.endsWith('/'+id));
export function fieldOpen(s:World,r:Region){
  const e=r.episode,spec=e?.field;
  if(!e||!spec||!r.contentHash||s.player.region!==r.id||!s.activePackages.some(p=>p.regionId===r.id&&p.contentHash===r.contentHash))return;
  const {node}=episodeState(e,s.decisions?.[r.id]);
  if(node?.id!=='field-'+spec.kind||s.fields?.[r.contentHash]?.eventId)return;
  return spec;
}
const moveText=(high:boolean,held:boolean)=>high&&!held?'高音 · 先留在圆心，听完长音':'横纹亮起 · 离开原来的竖线';
export const nextBeat=(q:FieldState)=>q.show<2?'示范 '+(q.show+1)+'／2 · '+moveText(q.show===1,false):
  q.beat<4?'第 '+(q.beat+1)+' 拍 · '+moveText(q.pattern[q.beat]==='high',q.held):'破绽 · 趁亮圈还在靠近出手';
const nearCentre=(p:{x:number,y:number})=>Math.abs(p.x-echoCentre.x)+Math.abs(p.y-echoCentre.y)<=2;
export function fieldOptions(f:FieldSpec,q:FieldState,at:FieldAt,bell?:FieldInput['bell']):FieldOption[]{
  if(q.result)return [];
  const out:FieldOption[]=[],add=(key:string,label:string,confirm?:string)=>out.push({key,label,confirm});
  const desk=at==='desk',left=at==='left',right=at==='right';
  if(at==='floor'){
    if(q.seated){add('phrase','听完这一节');add('leave','离席');return out;}
    if(q.started){
      if(q.show<2)add('model','看示范');
      else {add('pulse','等一拍');add('strike','攻击');add('help','接住');}
      add('leave','暂停');
    }
    return out;
  }
  if(!q.used&&!q.hint&&!q.shield&&bell&&desk){
    if(bell==='seek')add('seek','摇青铃 · 听一个提示');
    if(bell==='shield'&&['shunt','harbour','echo'].includes(f.kind))add('shield','挂上铜铃 · 保护一次');
  }
  if(f.kind==='relay'){
    if(left||right)add(at,'试接'+f.channels[left?0:1]);
    if(desk&&q.lamp!=='off'){
      const ch=f.channels[q.lamp==='left'?0:1],other=f.channels[q.lamp==='left'?1:0];
      add('lock','落下总闸 · 保留'+ch,'只能留下'+ch+'。'+other+'会熄灭，这趟不能撤回。');
      add('reset','拔掉临时接线');
    }
  }
  if(f.kind==='audit'){
    if(at==='witness'||left)add('number',left?'核对七号旧票':'问乘客还记得几号');
    if(right)add('punch','把旧票举到验孔灯前');
    if(desk){
      for(let i=0;i<3;i++)add('try-'+i,'试一试 '+fieldSeats[(i+f.offset)%3]);
      if(q.tested!==undefined&&q.reported&&q.punch&&(q.tested+f.offset)%3===1)
        add('claim','交还乙柜里的包','票号和孔形都相符，就把包交还给乘客吗？');
    }
  }
  if(f.kind==='shunt'){
    if(at==='witness')add('consult','问司机白框怎么用');
    if(left)add('switch','给道岔通电');
    if(right)add('gate','把电转给接货闸');
    if(desk){add('roll','推行李车');add('reset','把车拉回起点');
      if(q.received)add('freight','领出轨道旁的包','核对司机的签收牌，交还这只包？');}
  }
  if(q.signal)out.push(...signalOptions(f,q,at));
  if(f.kind==='harbour'){
    const usingSignal=q.signal?.pact&&!q.signal.retired;
    if(!usingSignal&&(at==='ticket'||at==='witness'))add('schedule','对照旧船票，找回班次');
    if(!usingSignal&&left)add('send','向对岸送出信号');if(!usingSignal&&right)add('receive','接回对岸的灯号');
    if(!usingSignal&&desk&&!q.received){add('wait','等一拍');add('reset','重新对时');}
    if(desk&&q.received&&(f.challenge==='quiet'||q.rescued)){
      add('letter','把信交还本人','她想自己决定信的去处。把信交还给她？');
      add('lamp','请亲人来灯下相认','请她的亲人到灯下等她？');
    }
  }
  if((f.kind==='echo'||f.kind==='harbour'&&q.received&&f.challenge!=='quiet')&&desk){
    if(q.rescued&&f.kind==='echo')add('close','写下这一程','把刚才的行动记入手记？');
    else if(!q.rescued&&!q.started){add('start','走进水纹 · 先看两次示范');add('easy','从容练习 · 延长反应时间');}
    else if(!q.rescued)add('pause','暂时离开水纹');
  }
  if(f.kind==='recital'&&desk){
    if(q.music===32)add('curtain','向乐手致意','尾音已经落下，向乐手致意？');
    else if(q.seated)add('pause','起身离席，保留听过的段落');
    else add('sit',q.music?'回到座位继续听':'在台前坐下听演出');
  }
  return out;
}
function fresh(f:FieldSpec,row?:FieldRecord):FieldState{
  return {lamp:'off',reported:false,punch:false,buffer:false,jam:false,hint:false,shield:false,used:false,help:false,
    started:false,sent:false,waited:false,received:false,music:0,seated:false,beat:0,held:false,show:0,rescued:false,
    ...(signals(f)&&{signal:initialSignal()}),pattern:row?.tune??['low','high','high','low'],text:f.law};
}
export const fieldWindow=(q:FieldState)=>q.show<2?1900:q.help?4000:2100;
function step(f:FieldSpec,q:FieldState,a:FieldInput,region:string){
  const k=a.key;
  if(k.startsWith('sig-'))return applySignal(f,q,a,region);
  if(q.result||!fieldOptions(f,q,a.at,a.bell).some(o=>o.key===k))throw Error('这一步与当时的现场不符。');
  const say=(t:string)=>{q.text=t;};
  const finish=(result:string,index=0)=>{q.result=result;q.index=index;};
  function mistake(reason:string,recover:()=>void){
    if(q.shield){q.shield=false;q.used=true;return say('铜铃接住了一次失误。'+reason+' 再试一次。');}
    recover();say(reason);
  }
  switch(k){
    case 'seek':q.hint=true;q.used=true;return say(({relay:'两侧都能试接，只有中间的总闸会永久锁定。',audit:'先问乘客，再去右边把票举到灯前。',
      shunt:'先找司机，再给道岔通电。白框里停车后才好转给接货闸。',harbour:'找乘客私下约三拍。回拍一样时，试试缆绳。也可以按旧船票上的班次接船。',
      signal:'约三拍后，在左边传信，右边收回拍。先看清谁能听见。',
      echo:'长音先停一步，再横移。最后回到亮圈旁。',recital:'离席不清空已经听完的乐段。'})[f.kind]);
    case 'shield':q.shield=true;return say('铜铃挂好了。只挡一次失误。');
    case 'left':case 'right':q.lamp=k;return say(f.channels[k==='left'?0:1]+'亮了。另一路没电。可试另一侧，或回到总闸决定。');
    case 'lock':return finish(f.story==='free'?(q.lamp==='left'?'west-on':'east-on'):(q.lamp==='left'?'care':'rail'),q.lamp==='left'?0:1);
    case 'reset':Object.assign(q,{lamp:'off',jam:false,buffer:false,sent:false,waited:false,received:false});return say('复位了。已查到的消息还在。');
    case 'number':q.reported=true;return say('乘客说：“我记得是七号。” 两只七号柜，还要看票孔。');
    case 'punch':q.punch=true;return say('灯光穿过票孔，在墙上投出一个三角。两个柜子的孔形都相同。');
    case 'try-0':case 'try-1':case 'try-2':{
      q.tested=Number(k.slice(-1));const cabinet=(q.tested+f.offset)%3;
      if(!q.reported||!q.punch)return say(q.reported?'还差票孔。':q.punch?'还差原来的号码。':'没有凭据不能开柜。');
      return say(cabinet===0?'圆孔对不上三角。':cabinet===2?'九号和七号不符。':'号码和孔形都对上了。可把包交还。');
    }
    case 'claim':return finish('verified');
    case 'consult':q.reported=true;return say('司机把白框指给你：“左边先给道岔送电，中间推车，停进白框才能转给右闸。”');
    case 'switch':if(q.jam)return say('小车卡住了。回中间拉车复位。');q.lamp='left';q.received=false;return say('道岔通了。到中间推行李车。');
    case 'roll':if(!q.reported)return say('司机还没交给你推车的牌子。');if(q.jam||q.lamp!=='left')return say(q.jam?'先把车拉回来。':'道岔还没接上。');
      q.buffer=true;return say('小车停在白框里。可以给接货闸通电了。');
    case 'gate':if(!q.buffer||q.jam)return mistake('空轨抢电，小车卡住。回中间拉车复位。',()=>{q.jam=true;q.lamp='off';});
      q.lamp='right';q.received=true;return say('车滑进了接货闸。去中间取包。');
    case 'freight':return finish('transferred');
    case 'schedule':q.reported=true;return say('旧船票上写着：送一盏灯，空一拍，再接一盏灯。');
    case 'send':if(!q.reported)return say('还没核过旧船票。');q.sent=true;q.waited=false;return say('灯号出去了。回中间等一拍。');
    case 'wait':if(!q.sent||q.waited)return mistake('错过了船期。重新发一次信。',()=>{q.sent=false;q.waited=false;});
      q.waited=true;return say('水里有了第二盏灯。到右边接信。');
    case 'receive':if(!q.waited)return mistake('太早了，浪花把灯影打散了。先发信，再等一拍。',()=>{q.sent=false;});
      q.received=true;return say(f.challenge==='quiet'?'小船回来了。去栈桥中央，把信交给她。':'船回来了，有人在浪里。到中间看水纹。');
    case 'letter':return finish('returned');case 'lamp':return finish('kin',1);
    case 'sit':q.seated=true;return say('坐好了。尾声之前，随时可以离席。');
    case 'pause':case 'leave':q.seated=false;q.started=false;return say(f.kind==='recital'?'只记住已听完的段落。':'回到岸边，能随时再试。');
    case 'phrase':if((a.duration??0)<fieldDuration/32)throw Error('这一节还没唱完。');q.music++;
      if(q.music===32){q.seated=false;return say('尾音落下，最后一只鸟飞走了。回台前致意。');}return say('已听 '+q.music+'／32 段。');
    case 'curtain':return finish('heard');
    case 'start':case 'easy':q.help=k==='easy';q.started=true;q.beat=q.show=0;q.held=false;q.origin={x:a.x,y:a.y};return say(nextBeat(q));
    case 'close':if(f.kind==='echo')return finish(f.challenge==='boss'?'defeated':'rescued');return say('人已经安全了。把信送到谁手里？');
  }
  const elapsed=a.duration??0;
  if(k==='model'||k==='pulse'){
    if(elapsed<fieldWindow(q))throw Error('还不到下一拍。');
    if(k==='model'){q.show++;q.origin={x:a.x,y:a.y};return say(nextBeat(q));}
  }
  const fail=(t:string)=>mistake(t,()=>{q.started=false;q.held=false;q.beat=0;q.show=0;});
  if(k==='strike'||k==='help'){
    if(q.beat!==4||!nearCentre(a)||elapsed>fieldWindow(q)||k!==(f.challenge==='boss'?'strike':'help'))
      return fail('还没到出手的时候，或离亮圈太远了。回中间再试。');
    q.started=false;q.rescued=true;return say(f.challenge==='boss'?'守卫收起了戟。回台前记下这一程。':'接住他了！回台前记下这一程。');
  }
  if(q.beat===4)return fail('亮圈已经熄灭。回到台前就能重来。');
  if(q.pattern[q.beat]==='high'&&!q.held){
    if(a.x!==q.origin?.x||a.y!==q.origin?.y)return fail('长音没唱完。先停一拍，再横移。');
    q.held=true;return say(nextBeat(q));
  }
  if(q.origin?.x===a.x)return fail('还在原来的竖线上。横走一步就能避开。');
  q.beat++;q.held=false;q.origin={x:a.x,y:a.y};return say(nextBeat(q));
}
export function replayField(f:FieldSpec,row?:FieldRecord){
  const q=fresh(f,row);
  for(const a of row?.inputs??[])step(f,q,a,row!.region??'');
  return q;
}
// A traveller may take the last shared score to a new meeting. It is a
// suggestion in their own notebook, never knowledge given to the next actor.
export function sharedScore(s:World,catalog:RegionCatalog):{code:Code;helper:string}|undefined{
  for(let i=s.activePackages.length-1;i>=0;i--){
    const ref=s.activePackages[i],row=s.fields?.[ref.contentHash];
    if(row?.kind!=='signal'||!row.eventId||ref.regionId===s.player.region)continue;
    if(row.result!=='public-call'||row.region!==ref.regionId||!containsEvent(s,row.eventId))return;
    const r=catalog.get(ref.regionId),f=r.episode?.field;
    if(r.contentHash!==ref.contentHash||!f?.signal)return;
    const q=replayField(f,row),code=q.signal?.pact;
    if(q.result==='public-call'&&code)return {code,helper:f.signal.helper};
    return;
  }
}
function compatible(q:FieldState){
  const {text:_,...state}=q;return JSON.stringify(state);
}
export function addInput(s:World,r:Region,at:FieldAt,key:string,duration?:number){
  const f=fieldOpen(s,r),hash=r.contentHash;if(!f||!hash)return;
  const v=s.whitebriar?.vale;
  const old=s.fields?.[hash],row:FieldRecord=old?structuredClone(old):{version:1,region:r.id,kind:f.kind,count:0,inputs:[],assisted:false,
    ...(v?.call&&{tune:melody(v) as FieldRecord['tune']})};
  const {x,y}=s.player,bell=key==='shield'||key==='seek'?v?.bell:undefined;
  const a:FieldInput={x,y,at:fieldAt.parse(at),key,...(decodeTune(key)&&{serial:row.count+1}),...(duration!==undefined&&{duration:Math.max(0,Math.min(120000,Math.round(duration)))}),...(bell&&{bell})};
  if(at!=='floor'){const p=fieldSpot(r,at);if(!p||!inReach(s.player,p))return;}
  const q=replayField(f,row);step(f,q,a,row.region);row.inputs.push(a);row.count++;if(key==='easy')row.assisted=true;
  // Compact only exact cycles in this deterministic state machine. Never discard a consumed bell.
  if(row.inputs.length>128){
    if(q.signal?.heard.length){
      // Retain first and last receipt of each transmission. Replaying those
      // preserves both imitation rules and the source steps in the journal.
      const first=new Set<string>(),last=new Map<string,number>();
      row.inputs.forEach(({key},i)=>{
        if(decodeTune(key)&&!key.startsWith('sig-pact.'))last.set(key,i);
      });
      const inputs=row.inputs.filter(({key},i)=>{
        if(!last.has(key)||i===last.get(key))return true;
        if(first.has(key))return false;
        first.add(key);return true;
      });
      if(compatible(replayField(f,{...row,inputs}))===compatible(q))row.inputs=inputs;
    }
    const state=fresh(f,row),seen=new Map([[compatible(state),0]]);let longest=0,end=0;
    for(const [i,input] of row.inputs.entries()){
      step(f,state,input,row.region);const id=compatible(state),from=seen.get(id);
      if(from===undefined)seen.set(id,i+1);else if(i+1-from>longest){longest=i+1-from;end=i+1;}
    }
    if(longest)row.inputs.splice(end-longest,longest);
    if(row.inputs.length>160)throw Error('动作太多，先复位再试。');
  }
  return {row,q};
}
export function fieldSourceValid(s:World,f:FieldSpec){
  const {source,kind}=f;
  if(!source)return !['audit','shunt','harbour'].includes(kind);
  const prior=s.fields?.[source.hash];
  return !!prior&&prior.eventId===source.eventId&&containsEvent(s,source.eventId)&&prior.region===source.region&&prior.result===source.result&&
    s.activePackages.some(p=>p.contentHash===source.hash&&p.regionId===source.region)&&
    (kind==='audit'?prior.kind==='relay'&&prior.result==='care':kind==='shunt'?prior.kind==='relay'&&prior.result==='rail':
      kind==='harbour'&&(prior.kind==='audit'&&prior.result==='verified'||prior.kind==='shunt'&&prior.result==='transferred'));
}
export function fieldFinish(s:World,r:Region,index:number){
  const f=r.episode?.field,row=r.contentHash&&s.fields?.[r.contentHash];
  if(!f||!row||!fieldSourceValid(s,f))return false;
  const q=replayField(f,row);
  return !!q.result&&row.result===q.result&&q.index===index;
}
export function validateFields(s:World,catalog:RegionCatalog){
  const bad=()=>{throw Error('现场记录无法与原地图、动作或上游凭据核对。');};
  for(const p of s.activePackages){
    const r=catalog.get(p.regionId),e=r.episode,f=e?.field;
    if(!e||!f)continue;
    if(!fieldSourceValid(s,f))bad();
    const row=s.fields?.[p.contentHash];
    const terminal=episodeState(e,s.decisions?.[r.id]).steps.find(x=>x.node.id==='field-'+f.kind);
    if(!!terminal!==!!row?.eventId)bad();
    if(terminal&&(!fieldFinish(s,r,terminal.node.choices.indexOf(terminal.choice))||!row?.eventId||!containsEvent(s,row.eventId)))bad();
  }
  for(const [hash,row] of Object.entries(s.fields??{})){
    const r=catalog.get(row.region),f=r.episode?.field,v=s.whitebriar?.vale;
    if(r.contentHash!==hash||!f||f.kind!==row.kind||row.count<row.inputs.length||!!row.eventId!==!!row.result||
      row.tune&&(!v?.call||row.tune.join()!==melody(v).join()))return bad();
    // Gaps account for compacted actions. The recorded step must leave room
    // on both sides for every input that was retained.
    let earliest=1;
    for(const [i,a] of row.inputs.entries()){
      if(decodeTune(a.key)){
        if(!a.serial||a.serial<earliest||a.serial>row.count-row.inputs.length+i+1)bad();
        earliest=a.serial!;
      }else if(a.serial!==undefined)bad();
      earliest++;
      const p=fieldSpot(r,a.at);
      if(a.bell&&!v?.bond||(a.at==='floor'?!catalog.walkable(row.region,a):!p||!inReach(a,p)))bad();
    }
    const q=replayField(f,row);if(q.result!==row.result)bad();
  }
}
