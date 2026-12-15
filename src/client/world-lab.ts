import {scoped} from '../runtime/install';
import type {WorldStore} from '../world/store';
import {act,check,composeStop,current,deliver,express,fork,last,migrate,readBrief,restore,revisit,submit,travel,withdraw,enter,rebind,
  type Book} from '../world/next/book';
import {type Order,type Pos,type Site,type Switches,type Step} from '../world/next/contract';
import {findNode,findSite,near,pathTo,previewStep} from '../world/next/engine';
import {expand,prepare} from '../world/next/tools';
import {bakery,refuge,relay,simpleAuthor,testimony,watch,waterworks} from '../world/next/samples';
import {paintWorld,pixel,tile} from './world-pixels';
import {worldStyle,WorldSound} from './world-presentation';
import {escapeHtml as esc} from './text';

type Persist=(next:Book)=>Promise<void>;
type Sound={muted:boolean;volume:number};
type Offer={id:string;label:string;words:string;requires:Order['requires'];make:(b:Book)=>unknown};
const offers:Offer[]=[
  {id:'junction',label:'乘跨海列车 · 去记忆供电的城市',words:'去靠记忆供电的城市，看看末班车。',requires:['power','transport','health'],make:relay},
  {id:'lost',label:'沿高架桥，去下一条街找人',words:'我想顺着刚才的线索找失踪乘客。',requires:['proof'],make:testimony},
  {id:'canal',label:'坐船去水镇 · 放闸',words:'到水镇分一股潮水。',requires:['current'],make:waterworks},
  {id:'concert',label:'去风栖台 · 听风琴',words:'找个能安静听风弦的地方。',requires:['performance'],make:refuge},
  {id:'tower',label:'登风塔 · 躲巡灯',words:'去风塔敲铃，躲开巡灯。',requires:['hazard'],make:watch},
  {id:'salt',label:'去盐田 · 两难一选',words:'看盐田和船怎样用水。',requires:['current'],make:simpleAuthor}
];
const flagsFor=(params:URLSearchParams,active:boolean):Switches=>({
  author:active&&params.get('author')!=='off',parts:active&&params.get('parts')!=='off',
  extensions:active&&params.get('extensions')!=='off'
});
const key=scoped('riverside.worlds.preview.v1');
function download(name:string,value:unknown) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=document.createElement('a');
  a.href=url;a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function blocked(raw:string,error:unknown) {
  const d=document.createElement('dialog'),note=document.createElement('p'),save=document.createElement('button'),leave=document.createElement('button');
  d.setAttribute('aria-label','保留路书');
  note.textContent='新地点未能载入。原有旅程不受影响。'+String(error).slice(0,155);
  save.textContent='导出原路书';save.onclick=()=>download('跨海路书-保留副本',raw);
  leave.textContent='返回';leave.onclick=()=>{d.close();d.remove();};
  d.append(note,save,leave);document.body.append(d);d.showModal();
}
export async function openDemo() {
  let raw=localStorage.getItem(key);
  let b:Book;
  try {b=raw?await restore(JSON.parse(raw)):migrate({worldId:'preview',branchId:crypto.randomUUID()});}
  catch(error){blocked(raw??'',error);return;}
  return show(b,async next=>{
    // A stale tab must not silently replace a newer choice, even across reloads.
    const write=()=>{
      if(localStorage.getItem(key)!==raw)throw Error('另一页已更新。请刷新后再继续，未覆盖新进度。');
      const encoded=JSON.stringify(next);
      localStorage.setItem(key,encoded);
      raw=encoded;
    };
    if(navigator.locks)await navigator.locks.request(key,write);else write();
  },{volume:45,muted:true},true);
}
export async function openJourney(store:WorldStore,sound:Sound) {
  const original=store.state;
  let expected=original.expedition;
  const {worldId,branchId}=original;
  let b:Book;
  try {
    b=expected?await restore(JSON.parse(expected)):migrate({...original,promises:original.promiseLedger});
    if(b.target.worldId!==worldId)throw Error('世界不匹配。');
    if(b.target.branchId!==branchId){
      if(!original.ancestry.some(a=>a.branchId===b.target.branchId))throw Error('存档不是从该分支读取的。');
      b=fork(b,branchId);
    }
  } catch(error){blocked(expected??'',error);return;}
  const persist:Persist=async next=>{
    const bytes=JSON.stringify(next);
    if(bytes.length>2_000_000)throw Error('路书已满，请先导出副本。');
    await store.perform(draft=>{
      if(draft.state.worldId!==worldId || draft.state.branchId!==branchId || draft.state.expedition!==expected)
        throw Error('主存档已更换，没有写入这份草稿。');
      draft.state={...draft.state,expedition:bytes,stateRevision:draft.state.stateRevision+1};
    });
    expected=bytes;
  };
  return show(b,persist,sound,false);
}
async function show(initial:Book,persist:Persist,sound:Sound,demo:boolean){
  if(document.getElementById('expedition'))return;
  const params=new URLSearchParams(location.search);
  const flags=flagsFor(params,demo||params.get('worlds')==='1');
  const audio=new WorldSound(sound.muted,sound.volume);
  let b=structuredClone(initial);
  if(!current(b) && flags.author) {
    await express(b,'到海堤边的面包房去。',{requires:['provision']});
    await submit(b,await composeStop(b,bakery(b),b.order,flags),flags);
    await enter(b,flags);
    await persist(b);
  }
  const style=document.createElement('style');
  style.textContent=worldStyle;document.head.append(style);
  const dialog=document.createElement('dialog');
  dialog.id='expedition';dialog.setAttribute('aria-label','跨海路书');
  dialog.innerHTML=`<div class="wj-paper"><header class="wj-header">
    <div class="wj-title"><i></i><b></b></div><button data-w="mute"></button>
    <button data-w="journal" aria-keyshortcuts="J">手记</button><button data-w="return"></button>
    </header><div class="wj-map"><canvas width="480" height="270" tabindex="0" aria-label="方向键走动，空格交谈，点设施可走过去"></canvas>
    <div class="wj-tip"></div></div><article class="wj-panel">
    <div class="wj-name"><span></span><em>点击走近 · 空格交谈 · J 手记 · H 看景</em></div>
    <p class="wj-line" aria-live="polite"></p><nav class="wj-actions"></nav></article>
    <section class="wj-book" hidden></section></div><p class="wj-error" role="alert" hidden></p>`;
  document.body.append(dialog);
  const find=<T extends HTMLElement=HTMLElement>(q:string)=>dialog.querySelector<T>(q)!;
  const canvas=find<HTMLCanvasElement>('canvas'),journal=find('.wj-book'),panel=find('.wj-panel'),error=find('.wj-error');
  const loc=()=>current(b)!,stop=()=>loc().draft.stop,state=()=>findNode(stop(),loc().node);
  const art=()=>loc().draft.proposal.world;
  let importingBackup=false;
  let busy=false,open=false,hidden=false,focus:string|undefined,confirming:string|undefined,note='',flash=0;
  let trail:Pos[]=[],cursor:Pos|undefined,raf=0,frame=0,walkTicket=0;
  const btn=(id:string,label:string,primary=false)=>'<button type="button" data-w="'+esc(id)+'"'+(primary?' data-primary':'')+'>'+esc(label)+'</button>';
  const actions=()=>state().actions.filter(a=>a.at===focus);
  const setError=(m='')=>{error.textContent=m;error.hidden=!m;};
  const request=async(fn:()=>void|Promise<void>)=>{
    if(busy)return;
    busy=true;dialog.setAttribute('aria-busy','true');
    const snapshot=structuredClone(b);
    try{setError();await fn();if(JSON.stringify(snapshot)!==JSON.stringify(b))await persist(b);}
    catch(e){
      b=snapshot;focus=confirming=cursor=undefined;trail=[];
      setError(e instanceof Error?e.message.slice(0,210):'未能完成这一步，进度已还原。');
    }finally{busy=false;dialog.removeAttribute('aria-busy');render();}
  };
  function direction(){
    const chosen=state().actions[0];
    return chosen?findSite(stop(),chosen.at):undefined;
  }
  let wishDraft='';
  function book(){
    const here=current(b),allowed=offers.filter(o=>!b.locations[o.id] &&
      (o.make!==testimony||!!here && !!state().result?.follow));
    const places=Object.values(b.locations).map(l=>l.draft.stop).filter(place=>place.id!==b.current);
    const jobs=prepare(b,{play:[],queue:[],writing:[],enough:allowed.length>2});
    journal.innerHTML='<h3>下一站想去哪儿？</h3>'+
      (!flags.author?'<p>新创作已关闭。已有地图、游玩结果和导出仍可用。</p>':'')+
      (b.order?'<p>路引第 '+b.order.revision+' 版 · '+esc(b.order.words)+'</p><nav>'+
        (b.pending?.kind==='dirty'?btn('renew','按沿途经历重核'):
          b.pending?.kind==='installed'?btn('enter','现在出发'):btn('brief','导出作者简报')+btn('import','读入该版交稿'))+
        btn('withdraw','撤回这份路引')+'</nav>':'')+
      (flags.author && allowed.length?'<fieldset><legend>沿路听到的邀约 · 本地样稿</legend><nav>'+
        allowed.map(o=>btn('take:'+o.id,o.label,o.make===testimony || o.make===relay)).join('')+'</nav></fieldset>':'')+
      (flags.author?'<fieldset><legend>也可以自己写下想去的地方</legend><input id="wj-wish" maxlength="105" placeholder="我想去…" aria-label="自写下一站">'+
        btn('wish',b.order?'改道':'记下路引')+'</fieldset><small>自写路引不按关键词套用样稿。请把简报交给你选的作者，再读入它的 JSON 稿。</small>':'')+
      (places.length?'<fieldset><legend>回到去过的地方，不重画</legend><nav>'+places.map(x=>btn('visit:'+x.id,x.title)).join('')+'</nav></fieldset>':'')+
      (jobs?'<small>已经收好线索：'+esc(jobs.suggested??'')+'。还没替你答应任何人。</small>':'')+
      '<details><summary>已经发生的事 · '+b.events.length+'</summary><div class="wj-logs">'+
        b.events.slice(-12).reverse().map(e=>'<p>'+esc(e.what)+'</p>').join('')+'</div></details>'+
      '<nav>'+btn('export','导出路书')+(!b.order && !b.events.some(e=>['result','action','revisit','delivery'].includes(e.type))?btn('recover-book','从备份恢复路书'):'')+(demo?btn('copy','另存一份')+btn('restore','读取副本'):'')+btn('journal','合上手记',true)+'</nav>'+
      '<input type="file" hidden accept="application/json,.json" id="wj-upload">';
    const wish=journal.querySelector<HTMLInputElement>('#wj-wish');
    if(wish){wish.value=wishDraft;wish.oninput=()=>{wishDraft=wish.value;};}
    const input=find<HTMLInputElement>('#wj-upload');
    input.onchange=()=>void request(async()=>{
      const file=input.files?.[0];if(!file)return;
      if(file.size>(importingBackup?10_000_000:1_200_000))throw Error('文件过大，请分站提交。');
      const packet=JSON.parse(await file.text());
      if(importingBackup){
        if(b.order || b.events.some(e=>['result','action','revisit','delivery'].includes(e.type)))throw Error('当前路书已有新进度，不能覆盖。');
        const archived=await restore(packet,demo?undefined:b.target);
        if(archived.target.worldId!==b.target.worldId || !current(archived))throw Error('备份属于另一份存档，或尚无地点。');
        // Map history is portable. A backup never revives an outstanding publishing right.
        if(demo)b=fork(archived);
        else {withdraw(archived);b=archived;}
        settlePlace();return;
      }
      if(!b.order || packet.orderId!==b.order.id || packet.basis!==b.order.basis)throw Error('作者稿对应的是另一版路引。');
      const draft=await composeStop(b,expand(packet.body),b.order,flags);
      await check(b,draft,flags);await submit(b,draft,flags);
      note='地图已经准备好，请在手记里决定何时出发。';
    });
  }
  function render(){
    dialog.dataset.book=String(open);dialog.dataset.hide=String(hidden);
    dialog.dataset.place=b.current??'';dialog.dataset.state=current(b)?.node??'';
    find('[data-w="mute"]').textContent=audio.muted?'开声音':'静音';
    find('[data-w="return"]').textContent=demo?'存档':'返回主旅程';
    find('[data-w="journal"]').textContent=open?'合上':'手记';
    find('.wj-title i').textContent=current(b)?String(Object.keys(b.locations).indexOf(b.current!)+1).padStart(2,'0')+' / '+art().title:'跨海路书';
    find('.wj-title b').textContent=current(b)?stop().title:'没有新地点';
    if(!current(b)){open=true;dialog.dataset.book='true';}
    journal.hidden=!open;panel.hidden=open;
    if(open){book();return;}
    const hint=direction(),n=state(),f=stop().map.fixtures.find(q=>q.id===focus);
    const next=confirming?previewStep(stop(),n,confirming):undefined;
    find('.wj-tip').textContent=n.result?'已记下 · 可回访或在手记中改道':stop().goal;
    find('.wj-name span').textContent=next?'先看后果 · 尚未执行':f?.speaker??f?.name??(n.result?'手记 · 此处已结算':'沿途所见');
    const news=f?.speaker?b.events.filter(e=>e.place===b.current && e.type==='delivery' && e.witnesses.includes(f.id)).at(-1):undefined;
    const memory=news?' 你捎来的消息，我也记下了：“'+news.what+'”':'';
    find('.wj-line').textContent=next?next.action.preview:note||(f?.line && n.id===stop().start?f.line:n.line)+memory;
    let buttons='';
    if(next){
      buttons=btn('choose','确定 · '+next.action.label,true)+btn('back','先不动')+btn('close','结束交谈');
    }else if(f){
      buttons=actions().map((a,i)=>btn('try:'+a.id,a.label,i===0)).join('');
      const foreign=[...b.events].reverse().find(e=>e.type==='result'&&e.world!==stop().world && !b.events.some(m=>
        m.type==='delivery' && m.place===b.current && m.source===e.id && m.witnesses.includes(f.id)));
      if(foreign && f.speaker)buttons+=btn('tell:'+foreign.id,'把外地消息告诉他');
      if(actions().some(a=>['commit','refuse'].includes(a.mode)))buttons+=btn('later','稍后再来');
      const other=n.actions.find(a=>a.at!==focus);
      if(other)buttons+=btn('other','去'+findSite(stop(),other.at).name);
      buttons+=btn('close','结束交谈');
    }else{
      if(hint)buttons=btn('approach','去'+hint.name,true);
      else buttons=btn('journal','翻开手记 · 去下一站',true);
      if(loc().returnTo)buttons+=btn('visit:'+loc().returnTo,'回到'+b.locations[loc().returnTo!].draft.stop.title);
      buttons+=btn('photo','看风景');
    }
    find('.wj-actions').innerHTML=buttons;
  }
  function settlePlace(){
    open=hidden=false;focus=confirming=cursor=undefined;note='';trail=[];walkTicket++;
    audio.update(art(),state().view);canvas.focus({preventScroll:true});
  }
  function closeTalk(){focus=confirming=undefined;note='';}
  async function walkTo(to:Pos,site?:Site){
    const id=++walkTicket;
    const path=pathTo(stop(),state(),loc().position,to,!!site);
    if(!path)throw Error('这里走不过去，换一条路试试。');
    closeTalk();trail=path.slice(1);
    const instant=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!instant && site)while(trail.length && id===walkTicket){
      cursor=trail.shift();await new Promise<void>(r=>setTimeout(r,58));
    }
    if(id!==walkTicket)return;
    trail=[];cursor=undefined;
    travel(b,path.at(-1)!);focus=site?.id;
  }
  async function take(offer:Offer){
    await express(b,offer.words,{requires:offer.requires});
    const d=await composeStop(b,expand(offer.make(b)),b.order,flags);
    await check(b,d,flags);await submit(b,d,flags);await enter(b,flags);settlePlace();
  }
  const copyKey=scoped('wj-checkpoint:'+b.target.worldId);
  const close=()=>{window.removeEventListener('keydown',keyboard,true);cancelAnimationFrame(raf);audio.close();dialog.close();dialog.remove();style.remove();};
  const command=async (id:string)=>{
    audio.arm();
    if(id==='return'){
      if(demo){await persist(b);open=false;closeTalk();note='已保存到这个浏览器。';}
      else close();
    }else if(id==='mute'){audio.muted=!audio.muted;if(!audio.muted)audio.arm();if(current(b))audio.update(art(),state().view);}
    else if(id==='journal'){open=!open;closeTalk();if(!open)canvas.focus({preventScroll:true});}
    else if(id==='copy'){localStorage.setItem(copyKey,JSON.stringify(b));open=false;note='已另存此刻的路书。读取时不会继承之后的选择。';}
    else if(id==='restore'){
      const raw=localStorage.getItem(copyKey);if(!raw)throw Error('还没有另存过这本路书。');
      const saved=await restore(JSON.parse(raw));
      if(saved.target.worldId!==b.target.worldId)throw Error('副本属于另一世界。');
      if(!demo)throw Error('主旅程请用原来的读档按钮，副本不会覆盖主档。');
      b=fork(saved);settlePlace();
    }else if(id==='photo'){hidden=!hidden;canvas.focus({preventScroll:true});}
    else if(id==='brief')download('跨海路书-作者简报',readBrief(b));
    else if(id==='export')download('跨海路书-备份',b);
    else if(id==='wish'){
      const input=find<HTMLInputElement>('#wj-wish');if(!input.value.trim())throw Error('写下这次想去的地方。');
      await express(b,input.value);
      wishDraft='';
    }else if(id==='renew')await rebind(b);
    else if(id==='enter'){await enter(b,flags);settlePlace();}
    else if(id==='withdraw')withdraw(b);
    else if(id.startsWith('take:'))await take(offers.find(o=>o.id===id.slice(5))!);
    else if(id.startsWith('visit:')){revisit(b,id.slice(6));settlePlace();}
    else if(id==='other'){const action=state().actions.find(a=>a.at!==focus);if(action){const q=findSite(stop(),action.at);await walkTo(q.at,q);}}
    else if(id==='approach'){const q=direction();if(q)await walkTo(q.at,q);}
    else if(id==='close'||id==='later'){closeTalk();if(id==='later')note='先去走走吧。原来的路引没变。';}
    else if(id==='back')confirming=undefined;
    else if(id.startsWith('tell:')&&focus){deliver(b,id.slice(5),focus);}
    else if(id.startsWith('try:')&&focus){
      const value=id.slice(4);if(actions().some(a=>a.id===value))confirming=value;
    }else if(id==='choose'&&confirming){
      const previous=loc().node;
      act(b,previous,confirming);confirming=undefined;note='';flash=performance.now()+480;
      if(!actions().length)focus=undefined;
      audio.update(art(),state().view);
    }
  };
  function keyboard(e:KeyboardEvent){
    if(!dialog.open)return;
    e.stopImmediatePropagation();
    if(e.isComposing||e.keyCode===229)return;
    const t=e.target as HTMLElement;
    if(e.key==='Escape'){
      e.preventDefault();if(busy)return;
      if(hidden)hidden=false;
      else if(open)open=false;
      else if(focus)closeTalk();else if(!demo){close();return;}else open=true;
      render();return;
    }
    if(t instanceof HTMLInputElement)return;
    const key=e.key.toLowerCase();
    if(['h','j','arrowleft','arrowup','arrowright','arrowdown','w','a','s','d',' ','enter'].includes(key))e.preventDefault();
    if(busy)return;
    if(key==='h'){if(!open){hidden=!hidden;render();}return;}
    if(hidden){hidden=false;render();return;}
    if(key==='j'){if(!e.repeat)void request(()=>command('journal'));return;}
    if((key==='enter'||key===' ')&&t instanceof HTMLButtonElement){if(!e.repeat)t.click();return;}
    if(open)return;
    if(key==='enter'||key===' '){
      if(e.repeat)return;
      if(focus){
        // Never choose a consequence through fast-forward.
        find<HTMLButtonElement>('.wj-actions button')?.focus();
      }else{
        const nearby=stop().map.fixtures.find(q=>near(q.at,loc().position));
        if(nearby){focus=nearby.id;render();}else void request(()=>command(direction()?'approach':'journal'));
      }return;
    }
    const directions:Record<string,Pos>={arrowleft:[-1,0],a:[-1,0],arrowright:[1,0],d:[1,0],arrowup:[0,-1],w:[0,-1],arrowdown:[0,1],s:[0,1]};
    const delta=directions[key];
    if(delta){const [x,y]=loc().position;closeTalk();
      if(x+delta[0]>=0&&x+delta[0]<24&&y+delta[1]>=0&&y+delta[1]<10)void request(()=>walkTo([x+delta[0],y+delta[1]]));
      else render();
    }
  }
  dialog.onclick=e=>{
    if(hidden){hidden=false;render();return;}
    const id=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-w]')?.dataset.w;
    if(id==='import'||id==='recover-book'){
      importingBackup=id==='recover-book';find<HTMLInputElement>('#wj-upload').click();return;
    }
    if(id)void request(()=>command(id));
  };
  canvas.onclick=e=>{
    if(hidden || open || busy)return;
    const r=canvas.getBoundingClientRect(),x=(e.clientX-r.x)*480/r.width,y=(e.clientY-r.y)*270/r.height;
    const q=stop().map.fixtures.find(f=>{
      const [fx,fy]=pixel(f.at);
      return Math.abs(x-fx)<=16 && y>=fy-32 && y<=fy+6;
    });
    void request(()=>walkTo(q?.at??tile(x,y),q));
  };
  dialog.oncancel=e=>e.preventDefault();
  const paint=(ms:number)=>{
    if(!open && current(b) && ms-frame>54 && !document.hidden){
      frame=ms;
      const displayed=confirming?previewStep(stop(),state(),confirming).next:state();
      paintWorld(canvas,art(),stop(),displayed,cursor??loc().position,ms,
        {anonymous:hidden,focus,trail,flash});
    }
    raf=requestAnimationFrame(paint);
  };
  window.addEventListener('keydown',keyboard,true);
  dialog.showModal();render();canvas.focus({preventScroll:true});raf=requestAnimationFrame(paint);
  if(!demo)await new Promise<void>(resolve=>dialog.addEventListener('close',()=>resolve(),{once:true}));
}
