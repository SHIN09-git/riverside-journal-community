import {fixtures,near,zone,type Anchor} from '../content/isle.ts';
import {canBerth,canCall,distinct,glyph,last,mirrors,sentTrue,sideName,words,type State} from '../core/model.ts';

export type Go=[string,Anchor];
export function tension(v:boolean|undefined){return v===undefined?'未试':v?'绷紧':'松'}
export const lines=(s:State)=>'左绳 '+tension(s.ropes.left)+' ／ 右绳 '+tension(s.ropes.right);
export const answers=(s:State)=>!s.replies?'还没有揭帘':'左船 '+words(s.replies.left)+'　右船 '+words(s.replies.right);
export const attempts=(s:State)=>s.events.filter(e=>e.type==='SignalSent').length;
export const omen=(s:State)=>s.decision==='shared'?'桥工先敲，船工跟着应。两人合力把湿绳拉上木桥。':
  s.decision==='private'?'桥下传来新约的三拍。船工朝你眨了眨眼，没有再接旧调。':
  '船工把铃绳留在你手里。「不着急，想好了再来。」';
export const extras=(s:State)=>s.proposal?.nodes.find(n=>n.id===s.node);
export const proofLine=(s:State)=>{
  const e=last(s,'ProofStep');
  if(!e)return '';
  return sideName[e.payload.side as 'left'|'right']+' 摆出 '+words(e.payload.known as State['code'])+'。'+
    (s.optional?'那是先前散出去的假拍。':'和手记里的两次传信比一比。');
};
export function direction(s:State):{text:string,options:Go[]}{
  const z=zone(s.position),beside=near(s.position);
  function advice(text:string,...options:Go[]){return {text,options}}
  const b:Go=['去钟楼','bell.wheel'],c:Go=['去河湾','cove.mirror'],d:Go=['去雾闸','gate.entrance'];
  const dock:Go=['去泊位','dock.berth'],confirm:Go=['找船工','dock.cargo'],back:Go=['回村找伊芙','bridge.home'];
  const ropes:Go=['去观测窗','gate.observer'],reply:Go=['看回拍','gate.reply'];
  if(s.home)return advice(omen(s),['和伊芙聊聊','bridge.home'],['重听桥下','bridge.rope']);
  if(s.cargo){
    if(s.decision==='pending'&&beside.includes('dock.cargo')){
      return advice('船工抱稳了货。「这三拍用来公开调度吗？还是咱俩另约一个？」',
        ['商量暗号','dock.cargo'],['暂缓，回村','bridge.home']);
    }
    return advice(s.decision==='shared'?'回桥头看看他们怎样用三拍接船。':s.decision==='private'?'这回的约定只有两个人听见。':'这件事可以留到桥头再说。',back);
  }
  if(s.berth==='wrong')return advice('空船占了泊位！扳绞盘收回浮标，刚才的线索都还在。',['扳绞盘','dock.winch']);
  if(s.berth==='right')return advice('船吃水深，船舱里露出一角熟悉的红布。去把货交给船工。',confirm);
  if(s.entered){
    const extra=extras(s);
    if(s.optional)return advice(proofLine(s),dock,reply);
    if(canBerth(s))return advice(distinct(s)?answers(s)+'。还记得跟船工约好的三拍吗？':lines(s)+'。载着货的船可拉得动绳。',dock,reply,ropes);
    if(extra)return advice(s.node===s.proposal!.start?s.proposal!.cueText:proofLine(s),
      [s.proposal!.label,extra.at as Anchor],reply,ropes);
    if(!s.replies)return advice('雾里两条船都在喊「给我开门！」先让它们各自摆出三拍。',['揭回拍帘','gate.reply'],ropes);
    const hint='两边都对，光听暗号分不出来。'+(s.crew?'桥工已开栈桥。':'沿下方检修道绕过去。');
    if(beside.some(x=>x.startsWith('gate.baffle')||x==='gate.observer')||s.ropes.left===false||s.ropes.right===false){
      return advice(lines(s)+'。拉挡板挡住水，载货的船会把绳拉直。',['试左挡板','gate.baffleLeft'],['试右挡板','gate.baffleRight'],ropes);
    }
    return advice(hint,ropes,[s.crew?'看栈桥':'走检修道',s.crew?'gate.catwalk':'gate.service'],reply);
  }
  if(!s.code)return advice('桥下伸出一只湿漉漉的手。「替我找回雾里的货吧。咱们先约个三拍。」',
    ['敲回声铃','bridge.rope'],['问问伊芙','bridge.home']);
  if(beside.includes('gate.entrance')&&sentTrue(s))return advice('雾里传来回响。过了这道闸，信号就传不回去了。',['察看闸口','gate.entrance'],b,c);
  if(z==='bell'){
    if(s.screen==='closed')return advice('挡板已扣上。再推一枚定向销，把钟声送到水面。',['推定向销','bell.shutter'],c);
    const info=s.screen==='aimed'?'钟口朝向水面，声音避开远处的灯。':'钟声能传很远。旁边的挡板能让声音拐弯。';
    if(sentTrue(s))return advice(canCall(s)?'桥工探出头：「要我帮忙搭桥吗？」':'回敲穿过了雾。你还可以换一条路。',d,['看绳轮','bell.wheel'],c);
    return advice(info,['调三枚销','bell.wheel'],['看挡声板','bell.shutter'],c);
  }
  if(z==='cove'){
    if(sentTrue(s))return advice('船工看见了！光照到的地方，也可能有人记住了那三拍。',d,b,['再转分光镜','cove.mirror']);
    return s.lamp?advice('灯已对准'+mirrors[s.lamp]+'，站到灯台前才能发信。',['去'+mirrors[s.lamp]+'灯台',s.lamp],['转分光镜','cove.mirror'],b):
      advice('漂木挡住了近路。转一转分光镜，看看哪盏灯亮起来。',['转分光镜','cove.mirror'],b);
  }
  if(sentTrue(s))return advice('雾里有回应。继续入闸，也可以再传一封不一样的信。',d,b,c);
  return advice(last(s,'SignalSent')?'雾里没等来约好的回声。再看看谁收到了哪三拍。':'他听对了。怎么把这信送过雾？',b,c,...(attempts(s)?[]:[['重订三拍','bridge.rope'] as Go]));
}
export function headline(s:State){
  return s.home?'桥头余音':s.cargo?'归还了货':s.entered?(s.crew?'栈桥已开':'检修道可走'):
    s.code?'约定　'+glyph(s.code):'谁学会了你的钟声';
}
export const titleOf=(a:Anchor)=>fixtures[a].name;
