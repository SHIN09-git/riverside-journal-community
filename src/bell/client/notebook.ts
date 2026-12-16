import {fixtures,anchors,route,floor,W,H,open,point,tile,names,zone,type Anchor} from '../content/isle.ts';
import {words,who,mirrors,type State,type Code,type Person,type Kind} from '../core/model.ts';
import {answers,direction,lines,omen,proofLine} from './guide.ts';
import {ask,button,el,field,hot,mark,note,p,row,stack,staff,type Harbor,type Item} from './sheet.ts';

const instructions='方向键或 WASD 移动，E 和身边的物件互动，Q 换一件。点地面也能走。行路找人和设施，手记回看线索。Esc 返回。';
const visible=(s:State,id:Anchor)=>s.entered||!id.startsWith('dock.')&&(!id.startsWith('gate.')||id==='gate.entrance');
const go=(h:Harbor,id:Anchor,name=fixtures[id].name as string)=>button(name,()=>h.walk(id));
function mapCanvas(h:Harbor){
  const c=el('canvas','chart');c.width=W*5;c.height=H*5;
  const a=c.getContext('2d')!;
  a.fillStyle='#102c37';a.fillRect(0,0,c.width,c.height);
  for(let x=0;x<W;x++)for(let y=0;y<H;y++){
    const u=point(x,y);
    if(floor[tile(u)]===0)continue;
    const dim=!h.state.entered&&x>=47;
    a.fillStyle=dim?'#375264':open(u,h.state)?'#a3845a':'#3c3033';
    a.fillRect(5*x,5*y,5,5);
  }
  for(const k of anchors){
    if(!visible(h.state,k))continue;
    const q=fixtures[k];a.fillStyle='#abefdc';a.fillRect(5*q.x,5*q.y,5,5);
  }
  const x=5*h.state.position.x+2.5,y=5*h.state.position.y+2.5;
  a.beginPath();a.arc(x,y,6,0,Math.PI*2);a.fillStyle='#ffcc6c';a.fill();a.strokeStyle='#121f29';a.lineWidth=2;a.stroke();
  a.fillStyle='#ffe7b4';a.font='bold 13px sans-serif';
  for(const [text,x,y] of [['木桥村',14,79],['暮钟楼',130,24],['萤火湾',126,225],['雾闸',250,68],['浮灯泊',337,96]] as const)
    a.fillText(text,x,y);
  c.setAttribute('role','img');c.setAttribute('aria-label','港湾略图。黄圆点是你，发亮方块是设施。');
  return c;
}
export function atlas(h:Harbor){
  const s=h.state;
  const items:Item[]=[mapCanvas(h),note('你在'+names[zone(s.position)]+'。黄圆点是你，方块是可以靠近的物件。沿路可停。')];
  for(const z of ['bridge','bell','cove','gate','dock'] as const){
    const reachable=anchors.filter(k=>k.startsWith(z+'.')&&visible(s,k)&&route(s.position,k,s));
    if(!reachable.length)continue;
    items.push(el('b','',names[z]),row(...reachable.map(k=>go(h,k))));
  }
  h.pages.show('行路',items,[button('合上地图',()=>h.pages.close())]);
}
const descriptions:Partial<Record<Kind,string>>={CodeAgreed:'和船工说好',SignalSent:'传出',CrewOpened:'桥工解开栈桥',
  CodeRotated:'换成新拍',CodeShared:'约作公开调度',WinchReset:'收回浮标',HomeRevisited:'回到木桥村',
  RopeVerified:'试过拖绳',CargoReturned:'把货交还给船工',ReplyRevealed:'一起揭了帘',PatchLocked:'另添一法'};
const categories=['我做了什么','谁能知道','事情现在在哪儿'] as const;
export function notebook(h:Harbor,n=0){
  const s=h.state,items:Item[]=[row(...categories.map((v,i)=>button(v,()=>notebook(h,i),i===n?'primary':'')))];
  if(s.code){
    items.push(el('b','','现在的约定　'+words(s.code)),staff(s.code),
      button('听约好的三拍',()=>{h.sound.play(s.code!);h.view.pulse(s.code!)}));
  }
  if(n===0){
    const records=s.events.filter(e=>descriptions[e.type]).reverse();
    if(!records.length)items.push(p('这里还空着。试音不算传信，先去见见桥下的人吧。'));
    for(const e of records){
      const location=e.fixtureId!;
      const code=e.payload.code as Code|undefined;
      items.push(mark(descriptions[e.type]!+(code?'　'+words(code):''),
        row(go(h,location,'找'+fixtures[location].name),...(code?[button('再听',()=>h.sound.play(code))]:[]))));
    }
  }else if(n===1){
    if(!s.observations.length)items.push(p('还没听见谁回应。'));
    for(const o of [...s.observations].reverse()){
      const k=o.receiver as Person,at=o.station;
      items.push(mark(who[k]+' · '+(o.channel==='面授'?'当面':o.channel)+'　'+words(o.code),
        note(k==='lookout'?'那里回了光。不知道灯后是谁。':'从'+fixtures[at].name+'传去，有回应。'),row(go(h,at),button('重听',()=>h.sound.play(o.code,true)))));
    }
    items.push(note('看见或听过一组拍子，不代表知道你拿它做什么。后来另约，也不会抹掉旧回声。'));
  }else{
    const d=direction(s);items.push(p(d.text),stack(...d.options.map(([text,k])=>go(h,k,text))));
    if(s.lamp)items.push(note('镜子现在对着'+mirrors[s.lamp]+'。'));
    if(s.entered)items.push(mark(answers(s),p(lines(s)),...(s.proposal?[p(proofLine(s))]:[])));
    if(s.home)items.push(mark(omen(s)));
    if(s.wish)items.push(mark('下回想去：'+s.wish));
    const reason=s.stopReason==='invalid'?'缺少两路独立的见闻，或提案与现场不符。':
      s.stopReason==='unknown'?'上一笔回执未知，不再提交。':s.stopReason==='expired'?'草稿已过时。':
      s.stopReason==='withdrawn'?'草稿已撤回。':s.stopReason?'已停笔：'+s.stopReason:'';
    items.push(note('本地模拟 '+(s.orderSpent?'1':'0')+'/1 · 未接真实作者 · 无外部请求。'+
      (s.proposal?'已接入「'+s.proposal.label+'」。':s.request?'仍在备路，可照常走。':reason)));
  }
  h.pages.show('旅人手记',items,[button('收起手记',()=>h.pages.close())]);
}
function freshPage(h:Harbor){
  const input=field('航次号','留空随机');
  input.maxLength=10;input.inputMode='numeric';input.pattern='[0-9]*';
  const hint=note('可以用同一航次号重访，也可留空随机。');
  const create=()=>{
    if(input.value&&(!/^\d{1,10}$/.test(input.value)||Number(input.value)>4294967295)){
      hint.textContent='请填 0 至 4294967295 的整数，或留空。';return;
    }
    void h.newRun(input.value?Number(input.value):randomSeed());
  };
  h.pages.show('另启一程？',[p('从木桥重新出发。自动续玩将转到新旅程；要再回这里，请先留下手动书签。'),
    el('label','','航次号',input),hint],[hot('新旅程',create),button('取消',()=>rest(h))]);
}
export const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
export function rest(h:Harbor){
  const saved=h.vault.hasBookmark();
  const markIt=()=>saved?ask(h,'覆盖手动书签？','自动续玩不受影响。手动书签只有一个。','确认覆盖',()=>h.bookmark(),()=>rest(h)):h.bookmark();
  const load=button('从书签分叉',()=>ask(h,'从书签再走一次？','新分支继承书签之前的经历。现在这一页会留在原分支，不会被改写。','开启分支',()=>h.bookmark(true),()=>rest(h)));
  load.disabled=!saved;
  h.pages.show('歇脚 · 已暂停',[
    note(instructions),row(hot('声音与显示',()=>settings(h)),button('另启一程',()=>freshPage(h))),
    row(button('留个书签',markIt),load),
    mark('每步自动保存在这个浏览器。现在可以关掉页面，下次从同一地址回来。',note('航次 '+h.state.seed+'　·　分支 '+h.state.branchId.slice(0,6)+'　·　第 '+h.state.seq+' 笔')),
    note('无名旅人拒绝终章　/　谁学会了你的钟声　·　本地独立篇')
  ],[hot('继续走',()=>h.pages.close())]);
}
export function settings(h:Harbor){
  const prefs=h.prefs;
  const switches=(['mute','quiet','big','contrast'] as const).map((k,i)=>{
    const label=['静音','减少动态','大字号','高对比'][i];
    const draw=(b:HTMLButtonElement)=>{b.textContent=label+'　'+(prefs[k]?'开':'关');b.setAttribute('aria-pressed',String(prefs[k]))};
    const b=button(label,()=>{prefs[k]=!prefs[k];h.savePrefs();draw(b);
      if(k==='mute'){if(prefs.mute)void h.sound.context?.suspend();else h.sound.unlock()}
    });
    draw(b);return b;
  });
  const input=el('input');input.type='range';input.min='0';input.max='100';input.value=String(prefs.volume);
  const text=el('span','','音量　'+input.value+'%');
  input.oninput=()=>{text.textContent='音量　'+input.value+'%';prefs.volume=Number(input.value);h.savePrefs()};
  h.pages.show('声音与显示',[row(...switches),el('label','',text,input),
    row(button('听一声短拍',()=>h.sound.single('s')),button('听一声长拍',()=>h.sound.single('l'))),
    note('所有拍子都能看形状和文字。静音不会失去信息。减少动态会略过行走动画；路线和碰撞照旧。')],
    [hot('完成',()=>rest(h))]);
}
