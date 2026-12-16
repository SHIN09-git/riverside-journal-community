import {safeRequest} from '../author/validate.ts';
import {fixtures,type Anchor} from '../content/isle.ts';
import {aware,canBerth,distinct,isEmitter,isLamp,mirrors,sentTrue,sideName,who,words,
  type Beat,type Code,type Lamp,type Side,type Verb} from '../core/model.ts';
import {legalActions} from '../core/machine.ts';
import {visibility} from '../core/sight.ts';
import {answers,extras,lines,omen,proofLine,tension} from './guide.ts';
import {ask,button,el,field,hot,mark,note,p,row,stack,staff,type Harbor,type Item} from './sheet.ts';

const again='改拍';
const sides=['left','right'] as const;
const places=Object.keys(mirrors) as Lamp[];
export const audience=(h:Harbor,f:Anchor)=>isEmitter(f)?visibility(h.state,f).map(k=>who[k]).join('、'):'只有桥下的船工';

function compose(h:Harbor,f:Anchor,initial='',practice=false){
  const s=h.state,call=isEmitter(f),change=s.cargo;
  let ready=s.trial?.station===f,q=ready?s.trial!.code:initial;
  const title=practice?'试音木 · 随便敲敲':change?'轻声另约三拍':f==='bell.wheel'?'大钟 · 调三枚销':isLamp(f)?mirrors[f]+'灯台 · 亮三拍':'回声铃 · 约定三拍';
  const hold=el('div','stack',staff(q));
  const preview=async()=>{
    if(ready||q.length!==3)return;
    if(practice){
      h.sound.play(q as Code);h.view.pulse(q as Code);h.note('练习 · '+words(q as Code)+'。没有传给旁人。');return;
    }
    if(!await h.act('trial',f,{code:q}))return;
    ready=true;h.sound.play(q as Code);h.view.pulse(q as Code);
    h.note('试拍 · '+words(q as Code)+'，还没传出。');
    draw();
    // Focus does not jump straight onto commitment while a key is held.
    no.focus({preventScroll:true});
  };
  const publish=async()=>{
    if(!ready||q.length!==3)return;
    const kind=call?'signal':change?'rotate':'agree';
    if(!await h.act(kind,f))return;
    h.pages.close();h.sound.play(q as Code,!call);h.view.pulse(q as Code);
    if(call)h.note(words(q as Code)+'　已传给'+audience(h,f)+'。'+(s.code!==q?'这不是约好的三拍。':''));
    else h.note(change?'船工回敲新拍：'+words(q as Code)+'。旧拍不再算数。':'船工回敲　'+words(q as Code)+'。船靠近了。');
  };
  const cancel=async(reset=false)=>{
    if(ready&&!await h.act('cancel',f))return;
    if(reset){ready=false;q='';draw();short.focus();return}
    h.pages.close();
    if(ready)h.note('收起试拍，没有传信。');
  };
  const meaning=call?'确认发送':change?'确认重订':'呼叫船工';
  const yes=hot(practice?'试听':'试拍',preview);
  const confirm=hot(meaning,publish);
  const no=button('取消',()=>cancel());
  const short=button('●　短',()=>add('s'),'tone');
  const long=button('━　长',()=>add('l'),'tone');
  const undo=button('退一拍',()=>{q=q.slice(0,-1);draw()});
  const redo=button('从头敲',()=>{q='';draw()});
  const replay=button('再听一遍',()=>{h.sound.play(q as Code);h.view.pulse(q as Code)});
  const revise=button(again,()=>cancel(true));
  const resetLine=row(undo,redo),reviewLine=row(replay,revise);
  const hint=p('','pale');
  function draw(){
    hold.replaceChildren(staff(q));
    const wrong=change&&!practice&&q===s.code;
    hint.textContent=wrong?'这是旧暗号。换一拍才算重订。':q.length===3?
      (ready?'试拍结束。'+(call?'只有确认发送，别人才能收到。':change?'送出后，旧拍不再作准。':'现在点「呼叫船工」，这三拍才算约定。'):'先点「试拍」，不会自动传出。'):
      '还差 '+(3-q.length)+' 拍。轻点即可，不必按住。';
    if(ready&&change&&s.observations.some(o=>o.receiver!=='pilot'&&o.code===q))
      hint.textContent='旁人以前听过这段调子。虽然不知道新约定，仍有可能跟着敲。可以改拍。';
    yes.disabled=ready||q.length!==3||wrong;confirm.disabled=!ready||wrong;
    yes.classList.toggle('primary',!ready);confirm.classList.toggle('primary',ready);
    undo.disabled=redo.disabled=!q;
    short.disabled=long.disabled=ready||q.length===3;
    resetLine.hidden=ready;reviewLine.hidden=!ready;
  }
  function add(k:Beat){
    if(ready||q.length===3)return;
    q+=k;h.sound.single(k);draw();
    if(q.length===3)h.view.pulse(q as Code);
    if(q.length===3&&!yes.disabled)yes.focus();
    else if(q.length===3)undo.focus();
  }
  const body:Item[]=[];
  if(s.code)body.push(p((change?'旧约':'与船工约好')+'　'+words(s.code),'warm'));
  body.push(hold,hint,row(short,long),resetLine,reviewLine);
  if(!practice)body.push(mark(call?'照这样发，能收到的有：'+audience(h,f):change?'只给船工听。别人仍然记得旧调。':'贴着湿绳传下去，只有船工听得到。'));
  if(call)body.push(note('可以发不同的三拍。先前听过的人，不会因此忘掉。'));
  draw();
  // Stable geometry and identity all the way from editing to preview. The
  // separate commitment button stays disabled until a recorded trial exists.
  h.pages.show(title,body,practice?[yes,no]:[yes,confirm,no],()=>cancel(),ready?no:short,practice?'compose practice':'compose');
}
function next(h:Harbor,f:Anchor,label?:string){
  return button(label??'去'+fixtures[f].name,()=>h.walk(f));
}
function aid(h:Harbor,f:Anchor){
  return button('请桥工开栈桥',()=>ask(h,'解开栈桥的锁？','桥工已经听见钟声。他能帮你拉挡板；下边的检修道也仍然能走。','确认请他帮忙',async()=>{
    if(await h.act('help',f)){h.pages.close();h.sound.chime(392);h.note('哗啦。桥工去解锁，栈桥通了。')}
  },()=>visit(h,f)));
}
function invite(h:Harbor){
  const input=field('想多试什么办法','可以留空。不写私人信息。');
  const picker=el('select');
  picker.setAttribute('aria-label','模拟方法');
  const a=el('option','','遮片'),b=el('option','','水镜');a.value='witness';b.value='reflection';picker.append(a,b);
  const run=()=>{
    if(!safeRequest(input.value)){input.setCustomValidity('只留一句想法。请删掉网址或疑似凭据。');input.reportValidity();return}
    void h.request(input.value,picker.value==='reflection'?'reflection':'witness');
  };
  input.oninput=()=>input.setCustomValidity('');
  h.pages.show('给雾闸添个办法？',[
    p('本地模拟一次，不联网。未接真实作者。只有路上留下了足够的见闻，才添得出新办法。'),
    note('只读本次传播里可用的两段见闻和这句话，不交出整份存档。模拟器按所选方法组合，不会读懂自由文字。'),
    el('label','','想多试什么办法',input),el('label','','模拟方法',picker),
    note('撤回也用去这一次。进闸、发新信或改道就封笔，不会自动再问。')],[hot('同意，模拟一次',run),button('取消',()=>visit(h,'gate.entrance'))]);
}
function optional(h:Harbor,f:Anchor){
  const s=h.state,n=extras(s);
  if(!n||n.at!==f)return [];
  return [mark(s.proposal!.cueText),...n.actions.map((a,index)=>button(a.label,async()=>{
    if(!await h.act('proof',f,{index}))return;
    h.note(proofLine(h.state));
    if(h.state.optional)h.pages.close();else visit(h,f);
  },'secondary'))];
}
function ropeButton(h:Harbor,f:Anchor,side:Side){
  const felt=h.state.ropes[side],canReset=felt!==undefined;
  const tag=side==='left'?'左挡板':'右挡板';
  return button((canReset?'复位':f==='gate.observer'?'请桥工拉':'拉')+tag,async()=>{
    if(!await h.act(canReset?'reset':'pull',f,{side}))return;
    h.pages.close();h.sound.chime(canReset?260:h.state.ropes[side]?330:174,0,.7,'triangle');
    h.note(canReset?tag+'浮回原处。':sideName[side]+'的拖绳'+tension(h.state.ropes[side])+'。'+(h.state.ropes[side]?'船吃水沉。':'船轻轻飘开了。'));
  });
}
function cargoOptions(h:Harbor,f:Anchor){
  return [
    button('定为调度暗号',()=>ask(h,'公开用作调度暗号？',aware(h.state,'crew')?
      '桥工已经听过 '+words(h.state.code)+'，但还没约定怎么用。现在把它定为公开的调度信号，回村后他就能用三拍接船。':
      '当面告诉桥工 '+words(h.state.code)+'，再定为公开的调度信号。回村后他就能用三拍接船。','确认公开',async()=>{
      if(!await h.act('share',f))return;h.pages.close();h.sound.play(h.state.code!);h.view.pulse(h.state.code!);
      h.note('桥工应下了：「以后用这三拍叫船。」');
    },()=>visit(h,f))),
    button('另约私拍',()=>compose(h,f)),
  ];
}
function wish(h:Harbor){
  const input=field('下一站的念头','想去哪儿？',h.state.wish??'');
  h.pages.show('下一站',[
    p('伊芙：「想走了就给我留句话。今天就待在这里也好。」'),
    input,note('只记在本机手记里。不会发出第二份请求。')
  ],[hot('记进手记',async()=>{
    if(await h.act('intent','bridge.home',{text:input.value})){h.pages.close();h.note('伊芙压好手记，没有催你出发。')}
  }),button('先留在这里',()=>h.pages.close())]);
}

export function visit(h:Harbor,f:Anchor):void{
  const s=h.state,ok=(v:Verb)=>legalActions(s,f).includes(v);
  const close=()=>h.pages.close();
  const show=(body:Item[],actions:HTMLElement[]=[],title?:string)=>h.pages.show(title??fixtures[f].name,body,actions);
  const see=(message:string,...targets:Anchor[])=>show([p(message),stack(...targets.map(k=>next(h,k)))],[button('留在这里',close)]);
  const undo=()=>visit(h,f);
  if(s.trial?.station===f)return compose(h,f);
  if(f==='bridge.practice')return compose(h,f,'',true);
  if(f==='bridge.rope'){
    if(ok('trial'))return compose(h,f);
    return show([p(s.cargo?omen(s):'回声把你的三拍送回来，雾还没有散。'),staff(s.code??'')],[
      hot('重听',()=>{h.sound.play(s.code!,true);h.view.pulse(s.code!);close();h.note(words(s.code))}),
      next(h,'bridge.home')
    ]);
  }
  if(f==='bridge.home'){
    if(!s.cargo)return see('伊芙：「听，桥下有人！先靠近那只湿铃。雾里看不见脸，你们得有自己的招呼。」',
      !s.code?'bridge.rope':'bell.wheel',s.code?'cove.mirror':'bridge.practice');
    if(!s.home){
      void h.act('home',f).then(done=>{
        if(!done)return;
        h.sound.play(h.state.code!,true);h.view.pulse(h.state.code!);h.note(omen(h.state));
        visit(h,f);
      });return;
    }
    return show([p(omen(s)),staff(s.code!),
      p('伊芙：「你把货带回来了。坐一会儿？灯还亮着呢。」','warm'),
      ...(s.decision==='pending'?[row(...cargoOptions(h,f))]:[]),
      ...(s.wish?[mark('你留的话：'+s.wish)]:[])],
      [hot('先留在这里',close),button('谈谈下一站',()=>wish(h))],'桥头 · 伊芙');
  }
  if(f==='dock.cargo'&&s.cargo){
    if(s.decision!=='pending')return see(omen(s),'bridge.home');
    return show([p('「手借我一下。」船工接过货袋，把小铃递还给你。'),
      staff(s.code!),p('「以后拉货要是多双手就好了。这三拍要公开用来调度吗？还是咱俩另约一个？」'),
      row(...cargoOptions(h,f))],[button('暂缓，回村',()=>h.walk('bridge.home')),button('再想想',close)]);
  }
  if(s.cargo)return see('雾退了，桥头的灯还亮着。','bridge.home','dock.cargo');
  if(!s.code)return see('还没有约定。先跟木桥下的人说好怎样打招呼。','bridge.rope');
  if(f==='gate.entrance'&&s.entered)return see('闸门已经打开。信传不回去了，人却随时可以回村。','gate.reply','bridge.home');
  if(s.entered&&(f.startsWith('bell')||f.startsWith('cove')))return see('水位已落。信传不出去了，还能回雾闸继续找货。','gate.reply');
  if(f==='bell.shutter'){
    const title=s.screen==='open'?'两边的风都吹得进来，岸上有人也能听见。':s.screen==='closed'?'板挡住了钟口。推定向销，把声音送向水面。':'定向销已卡紧。钟声只向船工和桥工传去。';
    const adjust=async(verb:'shield'|'aim')=>{
      if(!await h.act(verb,f))return;
      h.sound.chime(verb==='shield'?263:392,0,.34,'triangle');
      h.note(verb==='aim'?'销已对齐，声音沿水面走。':h.state.screen==='closed'?'咔哒，扣上了。':'两侧敞开。');
      visit(h,f);
    };
    return show([p(title),row(...(ok('aim')?[hot('推定向销',()=>adjust('aim'))]:[]),
      button(s.screen==='open'?'扣上挡声板':'掀开挡声板',()=>adjust('shield')))],[next(h,'bell.wheel'),button('留在这里',close)]);
  }
  if(f==='cove.mirror'){
    return show([p('转动镜面，把光引向一个灯台。镜面只管照亮，真要传信，还得走过去。'),
      stack(...places.map((k,i)=>button(mirrors[k]+'　'+['贴着水面，止于船边','斜坡折回一道光','照向远处的灯'][i],async()=>{
        if(!await h.act('turn',f,{lamp:k}))return;
        close();h.sound.chime(990,0,.2);h.note('镜片轻响。已对准'+mirrors[k]+'。');
      },s.lamp===k?'secondary':'')))],
      [...(s.lamp?[next(h,s.lamp)]:[]),button('取消',close)]);
  }
  if(isEmitter(f)){
    if(!ok('trial'))return see(f==='bell.wheel'?'挡声板正封着钟口，声音出不去。':'灯芯是暗的，要先照亮这盏灯。',isLamp(f)?'cove.mirror':'bell.shutter');
    return show([mark('现在传信，能收到的有：'+audience(h,f)),
      p(f==='bell.wheel'?'把三枚销排好，钟声就沿着水面传出去。挡声板能改声音的去向。':'遮一下、放一下，灯光就和钟声一样，也有长短。'),
      ...(ok('help')?[aid(h,f)]:[]),...(sentTrue(s)?[next(h,'gate.entrance')]:[])],
      [hot(isLamp(f)?'试亮三拍':'调三枚销',()=>compose(h,f)),next(h,isLamp(f)?'cove.mirror':'bell.shutter')]);
  }
  if(f==='gate.entrance'){
    if(!ok('enter'))return see('雾里没有约好的回应。把那三拍传给船工，再回来。','bell.wheel','cove.mirror');
    return show([p('雾里两道船影，同时喊着「给我开门！」'),
      mark(s.crew?'上边的栈桥已开。':ok('help')?'有人在岸边等你招呼。':'栈桥链条锁着。下边的检修道还能通行。'),
      ...(ok('help')?[aid(h,f)]:[]),
      ...(ok('invite')?[button('可选 · 本地模拟新办法',()=>invite(h),'flat')]:[]),
      ...(s.request?[button('撤回草稿',async()=>{
        if(await h.act('cancelDraft',null,{reason:'withdrawn'}))visit(h,f);
      })]:[]),
      ...(s.proposal?[mark('另添一法：'+s.proposal.label)]:[]),
      ...(s.stopReason?[note('没有接入新办法。原来的路都能走。')]:[]),
      note('入闸后不再收新信或草稿，可以原路回村。')],
      [hot('确认入闸',async()=>{
        if(!await h.act('enter',f))return;close();h.sound.chime(220,0,.6);h.note('「给我开门！」两条船同时喊起来。');
      }),button('先不进',close)]);
  }
  if(f==='gate.reply'){
    return show([p('木帘把两条船隔开。它们各自摆好三拍，等你一齐揭开。'),
      ...(s.replies?[mark('约定　'+words(s.code)),...sides.map(k=>stack(p(sideName[k]+'　'+words(s.replies![k]),'warm'),staff(s.replies![k]??''))),
        p(distinct(s)?'哪一条船认得你们的约定？':'两边都对！有人学会了三拍。这办法现在分不出来。')]:[]),
      ...optional(h,f)],
      [...(ok('reveal')?[hot('同时揭帘',async()=>{
        if(!await h.act('reveal',f))return;close();h.sound.chime(493);h.note(answers(h.state));
      })]:[next(h,canBerth(s)?'dock.berth':'gate.observer')]),button('收起',close)]);
  }
  if(f==='gate.catwalk'||f==='gate.service'){
    return see(f==='gate.catwalk'?s.crew?'桥工：「我已经解开铁链了。在窗边喊我。」':'铁链挂着，桥上过不去。下边有条检修道。':
      '脚下的木板吱呀作响，路从水面贴着绞盘绕到对岸。','gate.observer','gate.reply');
  }
  if(f==='gate.observer'||f==='gate.baffleLeft'||f==='gate.baffleRight'){
    const center=f==='gate.observer';
    const order:Side[]=center?['left','right']:[f==='gate.baffleLeft'?'left':'right'];
    return show([p('挡板截住水流，空船会被水推近，拖绳就松了。载货那条船沉，反倒会把绳绷直。'),
      mark(lines(s)),...optional(h,f),
      ...(ok('pull')?[row(...order.map(k=>ropeButton(h,f,k)))]:[]),
      ...(center?[row(next(h,'gate.baffleLeft'),next(h,'gate.baffleRight'))]:[row(next(h,order[0]==='left'?'gate.baffleRight':'gate.baffleLeft'),next(h,'gate.observer'))])],
      [...(canBerth(s)?[next(h,'dock.berth')]:[]),button('收起',close)]);
  }
  if(f==='dock.berth'){
    if(!ok('open'))return s.berth==='wrong'?see('空船堵住泊位。绞盘在南边。','dock.winch'):s.berth==='right'?
      see('货船已经靠岸。','dock.cargo'):see('先找一条能辨船的线索。两船都能答对时，想想绳子。','gate.reply','gate.observer');
    const choose=(side:Side)=>ask(h,'放行'+sideName[side]+'？','一回只能停一条船。放错了，扳绞盘就能挪开。','开给'+sideName[side],async()=>{
      if(!await h.act('open',f,{side}))return;close();
      const right=h.state.berth==='right';
      h.sound.chime(right?622:160,0,.65,'triangle');h.note(right?'船舱里有货！':'空船抢了泊位，浮标被拖进水里。');
    },undo);
    return show([mark('约定　'+words(s.code)),...(s.replies?[p(answers(s))]:[]),p(lines(s)),
      ...(s.optional?[mark(proofLine(s))]:[]),p('把浮标让给哪一条船？')],[...sides.map(k=>button('选'+sideName[k],()=>choose(k))),button('再看看',close)]);
  }
  if(f==='dock.winch'){
    if(!ok('winch'))return see('浮标拴得好好的。','dock.berth');
    return show([p('绞盘卡住一段湿绳。收回浮标，就能放走空船。')],[hot('转动绞盘',async()=>{
      if(!await h.act('winch',f))return;close();h.sound.chime(285);h.note('空船退开了。刚才的线索都还在。');
    }),button('取消',close)]);
  }
  if(f==='dock.cargo'){
    if(!ok('cargo'))return see('码头上还没有货船。','dock.berth');
    return show([p('船工指指红布包：「就是它！劳驾搭把手。」')],
      [hot('亲手交还货袋',async()=>{
        if(!await h.act('cargo',f))return;close();h.sound.chime(392);h.sound.chime(587,.18);h.note('船工接住了红布包。「还好，没湿透。」');
      }),button('先缓缓',close)]);
  }
  see('先看看四周。','bridge.home');
}
