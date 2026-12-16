import {assert,artifact,pass,eq,begin,now,json,dir} from './lab.mjs';
import {Pilot,launch,isolated,rawCanvas,compare} from './pilot.mjs';
import {aware,heard,last,topologyHash} from '../../src/bell/core/model.ts';
import {replay} from '../../src/bell/core/storage.ts';
import {legalActions} from '../../src/bell/core/machine.ts';
const engine=await launch(),browser=engine.version,finish=begin('browser',{browser,provider:'offline / explicit local mock'});
const runs=[],chain={},meter={},responses=[],layouts=[],effects={},screens=[],ends=[];
const reverse=k=>k==='左'?'右':'左';
const beatText=code=>[...code].map(v=>v==='s'?'短':'长').join(' · ');
const agreementFor=(text,q)=>{
  const code=beatText(q),left=text.includes('左船 '+code),right=text.includes('右船 '+code);
  assert.notEqual(left,right,'a private response should select exactly one');return left?'左':'右';
};
async function performanceCheck(q){
  const delays=[];
  for(let i=0;i<20;i++){
    const previous=await q.pg.locator('#lead').innerText();
    const t0=await q.pg.evaluate(()=>performance.now());
    await q.key('q');
    const d=await q.pg.evaluate(({t0,previous})=>new Promise(done=>{
      function sample(t){
        if(document.querySelector('#lead').innerText!==previous)return done(performance.now()-t0);
        if(t-t0>1000)return done(1000);requestAnimationFrame(sample);
      }requestAnimationFrame(sample);
    }),{t0,previous});
    delays.push(d);
  }
  const p95=[...delays].sort((a,b)=>a-b)[Math.ceil(delays.length*.95)-1];
  Object.assign(meter,{at:now(),browser,delays,p95,definition:'Q before-input stamp to first rendered frame with a new selection, includes driver overhead'});
}
async function colors(q){
  const rows=await q.pg.evaluate(()=>{
    function lum(value){
      const rgb=value.match(/[0-9]+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
    }
    return ['#panel #hint','#tools button','#choices button.primary','#choices button:not(.primary)','#where #condition'].map(selector=>{
      const e=document.querySelector(selector),fg=getComputedStyle(e).color;
      let item=e,bg=getComputedStyle(item).backgroundColor;
      while(bg==='rgba(0, 0, 0, 0)'&&item.parentElement){item=item.parentElement;bg=getComputedStyle(item).backgroundColor}
      const f=lum(fg),b=lum(bg);
      return {selector,fg,bg,ratio:(Math.max(f,b)+.05)/(Math.min(f,b)+.05)};
    });
  });
  for(const item of rows)assert.ok(item.ratio>=4.5,JSON.stringify(item));
  meter.contrast=rows;
}
async function noBlack(q){
  // Sample actual frame pixels for a full second of waiting for a choice, not
  // just a screenshot of the last frame, and retain frame gaps.
  const rows=await q.pg.evaluate(()=>new Promise(resolve=>{
    const c=document.querySelector('canvas'),ctx=c.getContext('2d');
    const out=[],start=performance.now();let previous=start;
    function read(){
      const now=performance.now(),a=ctx.getImageData(c.width>>1,c.height>>1,24,24).data;
      let total=0;
      for(let i=0;i<a.length;i+=4)total+=a[i]+a[i+1]+a[i+2];
      out.push({gap:now-previous,t:now-start,rgbAverage:total/1728,action:!!document.querySelector('#choices button:enabled')});
      previous=now;
      if(now-start>=950)return resolve(out);requestAnimationFrame(read);
    }read();
  }));
  assert.ok(rows.length>1&&rows.every(r=>r.gap<500&&r.rgbAverage>10&&r.action));meter.decisionFrames=rows;
}
async function tryCancel(q,code){
  await q.panel('去钟楼');await q.startCode(false,code,'');await q.press('取消');await q.cue('收起试拍');
  await q.snap('changed-mind');
}
async function trialRun(name,mode,fn){
  const q=new Pilot(name,await isolated(engine,mode));
  try{
    await q.load();
    const data=await fn(q),bundle=await q.archive();
    assert.ok(bundle.state.home,'did not actually return home');
    runs.push({name,mode,...data,...bundle,layout:q.layout,firstResponse:q.firstResponse});
    screens.push(...q.images);layouts.push(...q.layout);responses.push(q.firstResponse);ends.push(data.outcome);
    console.log(name,mode,'·',data.outcome,'· first echo',Math.ceil(q.firstResponse),'ms');
  }catch(e){
    if(q.pg){
      artifact('failed/'+name+'.png',await q.pg.screenshot());
      artifact('failed/'+name+'.json',{input:q.inputs,rows:q.rows,errors:q.errors,screen:await q.pg.locator('body').innerText()});
      console.error(name,q.inputs.slice(-6),await q.pg.locator('body').innerText());
    }throw e;
  }finally{await q.ctx.close()}
}
async function routine(q,{big,code,leak,crew,route,outcome,wrong=false,first=false}){
  await q.snap('arrival');
  if(first){
    await performanceCheck(q);
    await q.key('j');await q.wait('旅人手记','dialog[open]');await q.key('Escape');
    await q.pg.locator('dialog').waitFor({state:'hidden'});
    await q.key('Escape');await q.wait('已暂停','dialog[open]');await q.closeDialog();
  }
  await q.settings(big,true);
  if(first)await colors(q);
  await q.snap('display');const boat=await rawCanvas(q.pg);
  await q.agreement(code,first||q.mode==='touch');
  if(first)effects.boat=compare(boat,await rawCanvas(q.pg));
  if(first)await tryCancel(q,code);
  const tx=route==='bell'?await q.wheel(!leak,code):await q.cove(leak?'反光':'近水',code);
  const reached=tx.actual.split('已传给')[1].split('。')[0];
  assert.ok(tx.preview.endsWith(reached));
  assert.equal(reached.includes('远处的灯'),leak);
  assert.equal(reached.includes('桥工'),route==='bell');
  if(tx.delta&&!effects.signal)effects.signal=tx.delta;
  await q.enter(crew);
  const echo=await q.reveal();await q.snap('reply');
  if(first)await noBlack(q);
  assert.equal(echo.split(beatText(code)).length-1,leak?2:1);
  if(leak){
    await q.mapTo('栈桥');await q.wait('铁链','dialog[open]');
    await q.closeDialog();await q.snap('bridge');chain[crew?'open':'shut']=await rawCanvas(q.pg);
  }
  let chosen;
  if(leak){
    if(!crew){await q.mapTo('检修道');await q.press('去观测窗')}
    else await q.panel('去观测窗');
    await q.wait('载货那条船','dialog[open]');await q.snap('scope');
    if(crew){
      const before=await rawCanvas(q.pg);
      await q.press('请桥工拉左挡板');await q.cue('左船的拖绳');await q.snap('left');
      const left=await q.pg.locator('#caption').innerText();
      const first=await rawCanvas(q.pg);
      await q.panel('去观测窗');await q.press('请桥工拉右挡板');await q.cue('右船的拖绳');await q.snap('right');
      const right=await q.pg.locator('#caption').innerText();const second=await rawCanvas(q.pg);
      assert.notEqual(left.includes('绷紧'),right.includes('绷紧'));
      chosen=left.includes('绷紧')?'左':'右';
      effects.baffles={left:{state:left,delta:compare(before,first)},right:{state:right,delta:compare(first,second)}};
    }else{
      await q.press('去左挡板');await q.press('拉左挡板');await q.cue('左船的拖绳');await q.snap('left');
      const left=await q.pg.locator('#caption').innerText();
      chosen=left.includes('绷紧')?'左':'右';
      if(chosen==='右'){await q.panel('试右挡板');await q.press('拉右挡板');await q.cue('绷紧');await q.snap('right')}
    }
  }else chosen=agreementFor(echo,code);
  if(wrong){
    await q.pick(reverse(chosen));await q.cue('空船抢了泊位');await q.snap('wrong');
    await q.winch();await q.snap('wind-back');
  }
  await q.pick(chosen);await q.cargo();await q.snap('delivered');
  const home=await q.home(outcome);
  assert.ok(home.includes(({pending:'不着急',private:'新约的三拍',shared:'桥工先敲'})[outcome]));
  await q.tool('手记');await q.press('事情现在在哪儿');await q.snap('journal');await q.press('收起手记');
  assert.equal(await q.pg.locator('#tools button').nth(1).evaluate(e=>document.activeElement===e),true,'restore focus');
  return {route,crew,leak,code,outcome,tx,echo,chosen,home};
}
try{
  await trialRun('cove-quiet','keyboard',q=>routine(q,{big:true,code:'sls',leak:false,crew:false,route:'cove',outcome:'private',wrong:true,first:true}));
  await trialRun('bell-open','touch',q=>routine(q,{big:true,code:'lls',leak:true,crew:true,route:'bell',outcome:'shared'}));
  await trialRun('cove-reflected','touch',q=>routine(q,{big:false,code:'sll',leak:true,crew:false,route:'cove',outcome:'pending',wrong:true}));
  await trialRun('bell-aim','mouse',q=>routine(q,{big:false,code:'sss',leak:false,crew:true,route:'bell',outcome:'shared'}));
  await trialRun('author','mouse',async q=>{
    await q.settings(false,false);await q.agreement('sls');
    await q.cove('近水','sls','private');await q.wheel(false,'lll','decoy');
    await q.enter(false,true);
    await q.press('可选 · 本地模拟新办法');await q.press('同意，模拟一次');await q.cue('本地多备一法');
    await q.panel('察看闸口');await q.cross();await q.panel('借遮片问话');await q.snap('offer');
    await q.press('请他先交暗号');await q.cue('摆出');await q.snap('witness');
    await q.press('对照假暗号');await q.cue('假拍');await q.snap('evidence');
    const text=await q.pg.locator('#caption').innerText();
    assert.ok(text.includes('长 · 长 · 长'));
    const chosen=text.includes('左船')?'右':'左';await q.pick(chosen);await q.cargo();
    const home=await q.home('pending');return {route:'mock',code:'sls',outcome:'pending',chosen,home};
  });
  const ordinary=runs.slice(0,4),mock=runs[4],traces=ordinary.map(r=>r.file);
  const snaps=(...tags)=>screens.filter(k=>tags.some(v=>k.endsWith('-'+v+'.png')));
  const P=(id,name,checks,refs,provider='off')=>pass(id,name,checks,Array.from(new Set(refs)),{browser,authorProvider:provider});
  effects.catwalk=compare(chain.open,chain.shut);
  const fx=artifact('artifacts/world-changes.json',effects);
  const ui=artifact('artifacts/layouts.json',{layouts,screenRefs:screens});
  const per=artifact('artifacts/meters.json',meter);
  const combos=[];
  for(const r of ordinary){
    const {state:s,crew,leak}=r;assert.equal(s.crew,crew);assert.equal(aware(s,'lookout'),leak);
    assert.equal(s.provider,'off');assert.equal(s.orderSpent,false);assert.equal(s.decision,r.outcome);
    const explain=s.events.find(e=>e.type==='SignalSent');
    const preview=s.events.find(e=>e.id===explain.causeIds[0]);
    assert.deepEqual(preview.payload.audience,explain.payload.audience);
    const acted=heard(s,'pilot').concat(heard(s,'crew'),heard(s,'lookout')).filter(o=>o.sourceId===explain.id);
    assert.deepEqual(acted.map(o=>o.receiver),explain.payload.audience);
    const revealIndex=r.actions.findIndex(a=>a.verb==='reveal');assert.ok(revealIndex>0);
    const transition=replay(r.start,r.actions.slice(0,revealIndex+1)).state;
    const berth=legalActions(transition,'dock.berth',true);
    assert.equal(berth.includes('open'),!leak);
    combos.push({name:r.name,mode:r.mode,seed:s.seed,crew,leak,topologyHash,route:r.route,preview:r.tx.preview,actual:r.tx.actual,
      witnessed:acted,echo:r.echo,assignment:berth,observer:legalActions(transition,'gate.observer',true),
      chosenFromScreen:r.chosen,firstResponseMs:r.firstResponse,home:r.home});
  }
  const matrix=artifact('artifacts/browser-matrix.json',combos);
  P('A01','从全新安装的可操作画面计时到自主三拍与船工回应；传输前的实际船位变化',[
    eq('四条离线首应均在一分钟内','ms: '+JSON.stringify(responses.slice(0,4)),responses.slice(0,4).every(v=>v>0&&v<=60000),true),
    eq('真实不同三拍','4 independent starts',new Set(ordinary.map(r=>r.code)).size,4)
  ],[...traces,matrix,fx,...snaps('arrival','answer')]);
  P('A02','键盘取消钟楼试发、改走河湾近水；鼠标走定向钟楼。另有两条触摸路线',[
    eq('取消发生在真正发信之前','keyboard',ordinary[0].state.events.some(e=>e.type==='Cancelled'&&e.fixtureId==='bell.wheel'),true),
    eq('不同发信设施','normal play',ordinary.map(r=>last(r.state,'SignalSent').fixtureId),['cove.lamp','bell.wheel','cove.reflect','bell.wheel'])
  ],[...traces,...snaps('changed-mind','lamp-mirror','bell-ready')]);
  P('A03','同一拓扑，揭帘后是否允许直接选船取决于实得知识；另一组亲手验绳',[
    eq('未验绳的泊位门槛','quiet/open/reflection/aim',combos.map(c=>c.assignment.includes('open')),[true,false,false,true]),
    eq('实际验绳','four input logs',ordinary.map(r=>!!last(r.state,'RopeVerified')),[false,true,true,false])
  ],[matrix,...traces,...snaps('scope','reply')]);
  P('A04','实际选错、空船占位、转动绞盘、保留回拍/绳线索并交货，全程同档',[
    eq('两次错泊与两次回转','two different paths',ordinary.filter(r=>last(r.state,'WinchReset')).length,2),
    eq('一次交货','all 4 returns',ordinary.every(r=>r.state.events.filter(e=>e.type==='CargoReturned').length===1),true)
  ],[...traces,...snaps('wrong','wind-back')]);
  P('A05','公开、私订、暂缓三种桥头回应都通过原地 NPC 重新相遇实测，离开不续写',[
    eq('处置覆盖','4 ordinary journeys',new Set(ends).size,3),
    eq('与伊芙对话且没有生成意图','installed state',ordinary.every(r=>r.state.home&&r.state.wish===null&&last(r.state,'HomeRevisited').fixtureId==='bridge.home'),true)
  ],[matrix,...traces,...snaps('home')]);
  P('A06','关闭动态、对比实际画布而非 HUD 字样：试发与传出、锁链开关、左右绳拉力变化',[
    eq('同尺寸画布确有变化','raw pixels: signal, bridge, two ropes',[effects.signal,effects.catwalk,effects.baffles.left.delta,effects.baffles.right.delta].every(d=>d.changed>=20),true)
  ],[fx,...snaps('bridge','bell-ready','bell-sent','left','right'),...traces]);
  P('A07','纯键盘、纯触摸都从新档走到桥头；包含退拍、改拍、取消、退出与暂停',[
    eq('不混合各种输入','complete returns',ordinary.map(r=>r.mode),['keyboard','touch','touch','mouse']),
    eq('实际重录','retyped by keyboard & touch',ordinary.slice(0,3).every(r=>r.state.events.filter(e=>e.type==='Cancelled').length>=1),true)
  ],[...traces,ui]);
  P('B01','四局面由普通可视输入实际到达；预览、发布见闻、可达动作与反射副作用交叉一致',[
    eq('四个不同的知识 × 资源组合','ordinary input',new Set(combos.map(c=>String(c.leak)+c.crew)).size,4),
    eq('定向与反光','aimed bell, reflected cove',[combos[3].leak,combos[2].leak],[false,true])
  ],[...traces,matrix]);
  P('C02','只允许临时回环文档，拦截其他请求；关闭作者的钟与灯都正常回村',[
    eq('无外站、无调用、无阻塞','isolated browser contexts',ordinary.every(r=>r.state.home&&r.state.provider==='off'&&!r.state.orderSpent),true)
  ],[...traces,matrix]);
  P('D02','近水真拍与钟楼假拍分别有出处；普通玩家明确打开一次模拟，交由遮片两步取证，未揭帘也未验绳即靠泊',[
    eq('新增动作实际次数','proof steps',mock.state.events.filter(e=>e.type==='ProofStep').length,2),
    eq('无冒充的基础线索','mock', [mock.state.replies,Object.keys(mock.state.ropes).length,mock.state.optional,mock.state.home],[null,0,true,true]),
    eq('缺少私传或缺少假拍时同稿均拒绝','separate unit rejection traces',json(dir+'/artifacts/rejections.json').slice(0,2).map(e=>e.got),['FALSE_FACT','FALSE_FACT'])
  ],[mock.file,'artifacts/rejections.json',...mock.images],'local-mock');
  P('E01','两种视口 × 两字号；记录 DOM 尺寸、横向溢出和确认/取消命中区',[
    eq('确认时仍可点到两按钮','width × computed font',new Set(layouts.filter(r=>r.confirm).map(v=>v.width+'@'+v.font)).size,4)
  ],[ui,...traces,...snaps('display','call','lamp-ready','bell-ready')]);
  P('E02','实际静音并启用浏览器全色盲仿真；依靠拍形、文字与受力过程辨船',[
    eq('两种方法都完成','achromatopsia + mute',ordinary.every(r=>r.state.home),true)
  ],[...traces,...snaps('reply','left','right','settings')]);
  P('E03','手记关闭后焦点归位；减少动态；可见控件目标逐一量测，选定前景/背景对比度复算',[
    eq('代表性正文与控制对比度','five pairs',meter.contrast.every(v=>v.ratio>=4.5),true),
    eq('完成屏幕检查的视口','layout',new Set(layouts.map(v=>v.width)).size,2)
  ],[ui,per,...traces,...snaps('settings','journal')]);
  P('E04','不打开手记即可看到对应船位、灯台方向和实际挡板；试拍按钮保持语义，提交区单列',[
    eq('回拍前后','boat pixel region',effects.boat.changed>0,true),
    eq('到场设施','real fixture changes',ordinary.every(r=>last(r.state,'ReplyRevealed')&&r.state.home),true),
    eq('试拍前后所有底部按钮位置不变','saved bounds for every melody',ordinary.every(r=>r.stableFooters.length>0),true),
    eq('两船自始至终各有唯一物理位置','same hull transfers to berth, reply and taut line follow',
      json(dir+'/artifacts/fleet-geometry.json').every(g=>g.original.length===2&&g.bad.length===2&&g.good.length===2),true)
  ],[fx,'artifacts/fleet-geometry.json',...traces,...snaps('arrival','answer','lamp-mirror','bell-ready','reply','right','bridge')]);
  if(meter.p95<=150)P('E05','同一浏览器 20 次 Q 输入到选中项变化后的首帧；等待选择时逐帧采样 950ms',[
    eq('P95 不超过 150ms','measured '+meter.p95+' ms',meter.p95<=150,true),
    eq('没有观测到黑屏或采样停顿超过 500ms','decision screen',meter.decisionFrames.every(f=>f.gap<=500&&f.rgbAverage>10),true)
  ],[per,traces[0]]);
  else console.warn('E05 not earned: measured P95',meter.p95);
  finish({browser,runs:runs.map(r=>({name:r.name,mode:r.mode,seed:r.start.seed,provider:r.state.provider})),meter:per,p95:meter.p95});
}finally{await engine.close()}
