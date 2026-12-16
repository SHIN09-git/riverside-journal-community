// Hostile *synthetic* inputs, in-memory storage faults and disposable browser
// profiles only. No tests query the player's usual browser or saved sessions.
import {assert,begin,artifact,eq,manifest,pass,sha} from './lab.mjs';
import {Pilot,isolated,launch,ledger} from './pilot.mjs';
import {Story} from './scenarios.mjs';
import {Vault,unpack} from '../../src/bell/core/storage.ts';
import {command,other,vessel} from '../../src/bell/core/model.ts';
import {hash,canonical} from '../../src/bell/core/hash.ts';
import {legalActions,reduce} from '../../src/bell/core/machine.ts';
import {Ticket} from '../../src/bell/author/scheduler.ts';
import {propose,basis,validate} from '../../src/bell/author/validate.ts';
const build=manifest.buildHash;
const engine=await launch(),browser=engine.version;
const finish=begin('faults',{browser,provider:'offline / mock'});
class Memory{
  map=new Map();ops=[];next=Promise.resolve();fault=null;
  lock=callback=>{const r=this.next.then(callback);this.next=r.catch(()=>{});return r};
  getItem(k){this.ops.push(['read',k]);return this.map.get(k)??null}
  setItem(k,value){
    this.ops.push(['write',k]);
    if(this.fault==='before')throw Error('quota');
    this.map.set(k,value);
    if(this.fault==='after'&&!k.endsWith('/prior'))throw Error('ack lost');
  }
  vault(){return new Vault(build,this,this.lock)}
}
const no=async(fn,reason)=>{
  let actual='not rejected';try{await fn()}catch(e){actual=e.message}
  assert.equal(actual,reason);return actual;
};
const seed=12,scenario=()=>new Story(seed,build).agree().lamp().send('bell.wheel','lll');
const make=async(q,port=new Memory())=>{
  const v=port.vault();let d=await v.start(q.s.seed);
  for(const a of q.actions){
    const commandHere=command(d.state,a.verb,a.fixtureId,a.args,a.actionId);
    d=(await v.commit(commandHere)).data;
  }
  return {v,port,d};
};
async function concurrency(){
  const q=new Story(seed,build).agree().lamp().gate().curtain().choose('right').go('dock.cargo');
  const results=[];
  for(const mode of ['double click','refresh','two tabs','unknown write']){
    const {v,port,d}=await make(q),tab=port.vault();await tab.start(seed);
    const a=command(d.state,'cargo','dock.cargo'),b=command(d.state,'cargo','dock.cargo');
    const attempts=[];
    if(mode==='two tabs'||mode==='double click'){
      const joined=await Promise.allSettled([v.commit(a),(mode==='two tabs'?tab:v).commit(mode==='two tabs'?b:a)]);
      for(const r of joined)attempts.push(r.status==='rejected'?r.reason.message:r.value.repeated?'replayed':'written');
    }else if(mode==='refresh'){
      await v.commit(a);const next=port.vault();await next.start(seed);
      attempts.push('written',(await next.commit(a)).repeated?'replayed':'written');
    }else{
      port.fault='after';attempts.push(await no(()=>v.commit(a),'QUOTA'));port.fault=null;
      attempts.push((await tab.commit(a)).repeated?'replayed':'written');
    }
    const saved=await v.resume(),receipts=saved.state.events.filter(e=>e.type==='CargoReturned');
    assert.equal(receipts.length,1);assert.equal(receipts[0].payload.count,1);
    assert.equal(saved.state.seq,d.state.seq+1);
    assert.deepEqual((await v.commit(a)).events,receipts);
    await no(()=>v.commit({...a,verb:'home'}),'ID_COLLISION');
    await no(()=>tab.commit(b),'CHANGED');
    results.push({mode,attempts,actionId:a.actionId,sequence:[d.state.seq,saved.state.seq],receipts});
  }
  const {v,port,d}=await make(q);
  const original=port.getItem(v.slot);port.fault='before';
  await no(()=>v.commit(command(d.state,'cargo','dock.cargo')),'QUOTA');port.fault=null;
  assert.equal(port.getItem(v.slot),original);assert.equal((await v.resume()).state.cargo,false);
  return {results,quota:{preserved:sha(original),failedBefore:true}};
}
async function forks(){
  const first=scenario().go('gate.entrance'),{v,port,d}=await make(first),old=port.vault();
  await old.start(seed);await v.mark(d.state.seq);
  const path=d.state,oldID=path.branchId;
  const order=command(path,'invite','gate.entrance',{text:'同名路引'});
  const waiting=(await old.commit(order)).data;
  const letter=propose(waiting.state.request,'witness'),t=new Ticket(waiting.state.request,0);
  const fork=await v.fork();
  assert.equal(fork.state.worldId,path.worldId);assert.notEqual(fork.state.branchId,oldID);
  assert.deepEqual(fork.state.events.slice(0,path.seq),path.events);assert.equal(fork.state.request,null);
  const second=(await v.commit(command(fork.state,'invite','gate.entrance',{text:'同名路引'}))).data;
  assert.notEqual(basis(second.state),basis(waiting.state));
  const rejected=await no(()=>validate(second.state,letter),'ENVELOPE');
  assert.equal(t.poll(second.state,1,letter).type,'stale');
  const next=propose(second.state.request,'reflection');
  const accepted=(await v.commit(command(second.state,'accept',null,{patch:next}))).data;
  const original=(await old.commit(command(waiting.state,'accept',null,{patch:letter}))).data;
  assert.equal(original.state.proposal.reason,'witness');assert.equal(accepted.state.proposal.reason,'reflection');
  assert.deepEqual((await old.resume()).state,original.state);
  assert.deepEqual((await v.resume()).state,accepted.state);
  // A genuinely different history begins *before* any signal.
  const x=await make(new Story(15,build).agree());await x.v.mark(x.d.state.seq);
  const originalTab=x.port.vault();await originalTab.start(15);
  async function continueAt(v,d,story){
    for(const a of story.actions.slice(d.actions.filter(a=>a.verb!=='fork').length)){
      d=(await v.commit(command(d.state,a.verb,a.fixtureId,a.args))).data;
    }return d;
  }
  const publicStory=new Story(15,build).agree().send('bell.wheel').help().gate().curtain();
  const oldPublic=await continueAt(originalTab,x.d,publicStory);
  const nextPrivate=await continueAt(x.v,await x.v.fork(),new Story(15,build).agree().lamp().gate().curtain());
  assert.equal(oldPublic.state.crew,true);assert.equal(nextPrivate.state.crew,false);
  assert.equal(oldPublic.state.replies.right,'sls');assert.equal(nextPrivate.state.replies.right,null);
  assert.deepEqual((await originalTab.resume()).state,oldPublic.state);
  return {old:original.state,second:accepted.state,stale:rejected,public:oldPublic.state,private:nextPrivate.state};
}
async function timing(){
  const q=scenario().invite(),b=q.s.request,mail=propose(b,'witness');
  const t=new Ticket(b,0);
  const clock=[0,14999,15000,15100,29999,30000,30001].map(ms=>({ms,r:t.poll(q.s,ms,ms>=30000?mail:undefined)}));
  assert.deepEqual(clock.map(x=>x.r.type),['wait','wait','soft','wait','wait','stop','stale']);
  assert.equal(clock[5].r.reason,'expired');
  const trips=[];
  for(const kind of ['divert','enter','withdraw','unknown','change propagation','assist']){
    const p=q.copy(),ticket=new Ticket(b,0);
    if(kind==='divert')p.go('cove.mirror').go('gate.entrance');
    if(kind==='enter')p.gate();
    if(kind==='withdraw'||kind==='unknown')p.do('cancelDraft',null,{reason:kind==='unknown'?'unknown':'withdrawn'});
    if(kind==='change propagation')p.send('cove.reflect').go('gate.entrance');
    if(kind==='assist')p.help();
    assert.equal(p.s.request,null);
    assert.equal(ticket.poll(p.s,31,mail).type,'stale');
    assert.ok(!legalActions(p.s,'gate.entrance',true).includes('invite'));
    assert.notEqual(basis(p.s),b.basisHash);
    assert.equal(await no(()=>validate(p.s,mail),'STALE'),'STALE');
    p.recover();assert.equal(p.s.home,true);trips.push({kind,record:p.record()});
  }
  const unknown=new Ticket(b,0),record=[];let calls=0;
  const request=async()=>{calls++;throw Error('unknown response')};
  for(let k=0;k<3;k++)await unknown.run(request,b,()=>q.s,r=>record.push(r),()=>10);
  assert.equal(calls,1);assert.deepEqual(record,[{type:'stop',reason:'unknown'}]);
  let resolve;
  const promise=new Promise(ok=>resolve=ok),off=q.copy(),trail=[],late=new Ticket(b,0);
  const work=late.run(()=>promise,b,()=>off.s,r=>trail.push(r),()=>100);
  off.gate();resolve(mail);await work;
  assert.equal(late.calls,1);assert.deepEqual(trail,[{type:'stale'}]);assert.equal(off.s.proposal,null);
  const stale=new Ticket(b,0).poll(q.s,100,{...mail,basisHash:'old'});
  assert.deepEqual(stale,{type:'stop',reason:'invalid'});
  const before=q.copy().do('accept',null,{patch:mail}).go('bell.wheel').go('gate.entrance');
  assert.equal(before.s.proposal,null);assert.equal(before.s.orderSpent,true);
  const envelope=canonical(b);
  assert.ok(!/actions|apiKey|password|authToken|saveData|dialogue|email|rawHistory/.test(envelope));
  assert.equal(b.allowedFacts.length,2);assert.ok(Buffer.byteLength(envelope)<=3072);
  assert.equal(await no(()=>scenario().invite('api_key: protected'),'PRIVATE'),'PRIVATE');
  const shared=await make(scenario().go('gate.entrance')),tab=shared.port.vault();
  const two=await tab.start(seed);
  const double=await Promise.allSettled([shared.v,tab].map(v=>v.commit(command(two.state,'invite','gate.entrance',{text:'复核'}))));
  assert.equal(double.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(double.filter(r=>r.status==='rejected'&&r.reason.message==='CHANGED').length,1);
  return {clock,trips,unknown:{calls,record},late:{calls:late.calls,trail},stale,brief:b,bytes:Buffer.byteLength(envelope),
    overwritten:before.s.proposal!==null,concurrentOrders:double.map(r=>r.status)};
}
async function readback(){
  const profile=await isolated(engine),q=new Pilot('recovery',profile);
  const points=[];
  await q.load();await q.settings(false);
  const reload=async(kind,reopen=false)=>{
    const before=await ledger(q.pg),expected=hash(before.state);
    if(reopen){await q.pg.close();q.pg=await q.ctx.newPage();await q.pg.goto(engine.url)}
    else await q.pg.reload();
    await q.pg.locator('#hint').waitFor();
    const after=await ledger(q.pg);
    assert.equal(after.key,before.key);assert.equal(hash(after.state),expected);
    const view=await q.record('reloaded-'+kind);
    points.push({kind,reopen,expected,actual:hash(after.state),seq:after.state.seq,screen:view.hint});
  };
  await q.panel('敲回声铃');await q.code('sls');await reload('trial');
  await q.press('呼叫船工');await q.cue('船工回敲');await q.cove('近水','sls','');await reload('sent',true);
  await q.enter();const text=await q.reveal(),right=text.includes('左船 短')?'左':'右';
  await q.pick(right==='左'?'右':'左');await q.cue('空船抢了');await reload('wrong');
  await q.winch();await q.pick(right);await q.cue('船舱里有货');
  // Two live pages race on the same selected cargo. Both must be in range
  // before sending their ordinary input, not after a pre-seeded reward.
  await q.panel('找船工');await q.wait('亲手交还货袋','dialog[open]');
  const twin=new Pilot('second-tab',profile);await twin.load();await twin.panel('找船工');
  await twin.wait('亲手交还货袋','dialog[open]');
  const aa=q.pg.locator('dialog[open]').getByRole('button',{name:'亲手交还货袋'});
  const bb=twin.pg.locator('dialog[open]').getByRole('button',{name:'亲手交还货袋'});
  await Promise.all([aa.dblclick(),bb.click()]);
  await q.pg.waitForFunction(()=>/接住了|不同步/.test(document.body.innerText));
  await twin.pg.waitForFunction(()=>/接住了|不同步/.test(document.body.innerText));
  const conflict=await Promise.all([q.record('after-race'),twin.record('after-race')]);
  await twin.pg.close();await reload('cargo',true);await q.home('pending');await reload('returned');
  const done=await q.archive();
  assert.equal(done.state.events.filter(e=>e.type==='CargoReturned').length,1);
  const origin=await ledger(q.pg),original=JSON.parse(origin.raw),key=origin.key;
  const breakStorage=async value=>{
    await q.pg.evaluate(({key,value})=>localStorage.setItem(key,value),{key,value});
    await q.pg.reload();await q.wait('手记没能合上','dialog[open]');
    assert.equal(await q.pg.evaluate(key=>localStorage.getItem(key),key),value);
  };
  await breakStorage(JSON.stringify({...original,schemaVersion:99}));
  assert.equal(await q.pg.getByRole('button',{name:'从上一笔恢复'}).count(),0);
  await q.snap('unknown');
  const corrupt=origin.raw.slice(0,21);await breakStorage(corrupt);await q.snap('damaged');
  const download=q.pg.waitForEvent('download');await q.press('导出原文');
  const file=await download,raw=await file.createReadStream();const chunks=[];for await(const part of raw)chunks.push(part);
  assert.equal(Buffer.concat(chunks).toString(),corrupt);
  await q.press('从上一笔恢复');await q.cue('另开了一个分支');
  const recovered=await ledger(q.pg);
  assert.notEqual(recovered.key,key);
  assert.equal(await q.pg.evaluate(k=>localStorage.getItem(k),key),corrupt);
  assert.equal(recovered.state.events.at(-1).type,'Forked');assert.equal(recovered.state.events.at(-1).payload.at,original.previous.seq);
  await q.snap('recovered');
  assert.deepEqual(q.errors,[]);assert.deepEqual(q.outside,[]);await q.ctx.close();
  return {points,conflict,trace:done.file,images:q.images,prior:original.previous.seq,restored:recovered.state.seq,
    preservedOriginal:true,downloadVerified:true,unknownReadOnly:true,oneCargo:done.state.events.filter(e=>e.type==='CargoReturned').length};
}
async function isolation(){
  const profile=await isolated(engine),q=new Pilot('isolated',profile);
  await q.load();
  // A synthetic 0.13 IndexedDB and setting are created in a throw-away process,
  // never a real account. Record accesses rather than just comparing final bytes.
  const old='riverside.reading-scale.v1';
  await q.pg.evaluate(async old=>{
    localStorage.setItem(old,'130');
    await new Promise((done,bad)=>{
      const req=indexedDB.open('riverside-journal',2);
      req.onupgradeneeded=()=>req.result.createObjectStore('sentinel').put('synthetic-013','test');
      req.onsuccess=()=>{req.result.close();done()};req.onerror=bad;
    });
  },old);
  await q.pg.addInitScript(()=>{
    window.fixtureAccess=[];
    for(const [object,list,kind] of [[Storage.prototype,['getItem','setItem','removeItem','clear','key'],'store'],
      [IDBFactory.prototype,['open','deleteDatabase','databases'],'idb']]){
      for(const method of list){
        const f=object[method];
        if(!f)continue;
        object[method]=function(...args){window.fixtureAccess.push([kind,method,args[0]]);return f.apply(this,args)};
      }
    }
  });
  await q.pg.reload();await q.pg.locator('#hint').waitFor();await q.agreement();
  const seen=await q.pg.evaluate(()=>window.fixtureAccess);
  assert.ok(seen.every(([kind,,key])=>kind==='store'&&String(key).startsWith('rj-bell/v1/')));
  const check=await q.pg.evaluate(async old=>{
    const saved=await new Promise((done,bad)=>{
      const b=indexedDB.open('riverside-journal',2);b.onerror=bad;
      b.onsuccess=()=>{
        const request=b.result.transaction('sentinel').objectStore('sentinel').get('test');
        request.onsuccess=()=>{b.result.close();done(request.result)};request.onerror=bad;
      };
    });
    return [localStorage.getItem(old),saved];
  },old);
  assert.deepEqual(check,['130','synthetic-013']);
  const second=new Pilot('different-install',await isolated(engine));await second.load();
  const [one,two]=await Promise.all([ledger(q.pg),ledger(second.pg)]);
  assert.notEqual(one.installation,two.installation);assert.equal(one.state.code,'sls');assert.equal(two.state.code,null);
  const u=await fetch(engine.url+'index.html');assert.equal(u.status,404);
  const header=await fetch(engine.url);const doc=await header.text();
  assert.equal(sha(doc),manifest.packageSha256);
  assert.ok(doc.includes("connect-src 'none'")&&!doc.includes('indexedDB')&&!doc.includes('riverside-journal'));
  assert.deepEqual(q.errors,[]);assert.deepEqual(second.errors,[]);await q.ctx.close();await second.ctx.close();
  return {oldReads:seen,untouched:check,installations:[one.installation,two.installation],codes:[one.state.code,two.state.code],otherEntry:u.status};
}
try{
  const parallel=await concurrency(),forked=await forks(),drafts=await timing();
  const reboot=await readback(),scoped=await isolation();
  const rc=artifact('artifacts/competing-commits.json',parallel),fork=artifact('artifacts/branches-fault.json',forked),
    tk=artifact('artifacts/clock-faults.json',drafts),rb=artifact('artifacts/reopen.json',reboot),old=artifact('artifacts/old-isolation.json',scoped);
  pass('B05','双击、刷新、不同标签和写入成功但回执丢失下严格一次；追加两页真实同时交货与刷新',[
    eq('交货记录次数','four races',parallel.results.map(e=>e.receipts.length),[1,1,1,1]),
    eq('真实共享浏览器页面竞态','click and double click',reboot.oneCargo,1)
  ],[rc,rb,reboot.trace],{browser});
  pass('B06','同一手动书签分叉：同名派工旧稿拒绝，原档单独重放；钟和灯两条真实传播记录不串',[
    eq('知识不同','shared prefix',[forked.public.replies.right,forked.private.replies.right],['sls',null]),
    eq('两分支同名不同办法','two requests',[forked.old.proposal.reason,forked.second.proposal.reason],['witness','reflection'])
  ],[fork],{authorProvider:'local-mock'});
  pass('C03','可控单调时钟重放软、硬截止，改道回来、封口、撤销、未知回执、重传、应援变更及真实异步迟到',[
    eq('15/30 秒','clock',drafts.clock.map(v=>v.r.type),['wait','wait','soft','wait','wait','stop','stale']),
    eq('六次失效场景仍完成默认路线','invalidations',drafts.trips.filter(t=>t.record.final.home).length,6)
  ],[tk],{authorProvider:'local-mock'});
  pass('C04','五处刷新或关闭标签重开保持摘要；截断原文、导出原文、自动回退分叉，未知版拒绝恢复；配额失败不改上笔',[
    eq('刷新与重开','trial/sent/wrong/cargo/home',reboot.points.filter(p=>p.expected===p.actual).length,5),
    eq('恢复为新分支，导出一致','whole-value damage',[reboot.downloadVerified,reboot.preservedOriginal,reboot.restored===reboot.prior+1],[true,true,true])
  ],[rb,rc,reboot.trace,...reboot.images],{browser});
  pass('C05','两独立安装，旧命名空间读写探针及合成 0.13 档，正式入口外路径不可服务',[
    eq('旧数据仍相同','synthetic 013',scoped.untouched,['130','synthetic-013']),
    eq('隔离安装','two browser profiles',scoped.codes,['sls',null]),eq('不发布主入口','index.html',scoped.otherEntry,404)
  ],[old,fork,'artifacts/build-manifest.json'],{browser});
  pass('D04','本地模拟需手动下单，站外连接禁止，预算与回执未知时绝不追加；仅传白名单见闻，疑似凭据被拒绝',[
    eq('三次请求尝试只允许一次','unknown ack',drafts.unknown.calls,1),
    eq('两标签只能有一笔委托','simultaneous ordering',drafts.concurrentOrders.filter(v=>v==='fulfilled').length,1),
    eq('只含两段见闻','brief',drafts.brief.allowedFacts.length,2)
  ],[tk,old],{browser,authorProvider:'local-mock'});
  finish({browser,points:reboot.points.map(p=>p.kind),faults:drafts.trips.length,installations:2});
}finally{await engine.close()}
