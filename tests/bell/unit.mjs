import {assert,manifest,sha,eq,pass,begin,artifact} from './lab.mjs';
import {Story,distinctPhotos,assertReply} from './scenarios.mjs';
import {verifyReachability} from './reachability.mjs';
import {legalActions,reduce} from '../../src/bell/core/machine.ts';
import {replay} from '../../src/bell/core/storage.ts';
import {aware,command,canBerth,canCall,heard,last,other,rulesHash,topologyHash,vessel} from '../../src/bell/core/model.ts';
import {canonical,hash,hashText} from '../../src/bell/core/hash.ts';
import {fleet} from '../../src/bell/client/fleet.ts';
import {fixtures,T} from '../../src/bell/content/isle.ts';
import {propose,validate,basis} from '../../src/bell/author/validate.ts';
const finish=begin('unit',{rulesHash,topologyHash});
const build=manifest.buildHash,start=(seed=9)=>new Story(seed,build);
for(const str of ['','🙂钟',...([31,55,56,57,64,99,512,4096,90000].map(n=>'x'.repeat(n)))])
  assert.equal(hashText(str),sha(str));
assert.equal(canonical({b:'x',a:{z:null,w:1}}),'{"a":{"w":1,"z":null},"b":"x"}');
function expectError(f,code){
  let actual='accepted';try{f()}catch(e){actual=e.message}
  assert.equal(actual,code);return actual;
}
function verified(q){
  const state=replay(q.start,q.actions).state;assert.deepEqual(state,q.s);
  const ids=new Set();
  for(const e of q.s.events){
    assert.ok(q.actions.some(a=>a.actionId===e.actionId));
    for(const parent of e.causeIds)assert.ok(ids.has(parent),'dangling cause: '+parent);
    ids.add(e.id);
    if(e.type==='SignalObserved')assert.ok(e.causeIds.includes(e.payload.sourceId));
  }
  return q.record();
}
const fleetChecks=[];
assert.equal(fleet(start().s).length,0);
for(const seed of [17,18]){
  const q=distinctPhotos(seed,true,true,build);
  const original=fleet(q.s);
  const expectMoorings=routes=>{
    assert.deepEqual(routes.map(a=>a.side),['left','right']);
    assert.notDeepEqual(routes[0].hull,routes[1].hull);
    for(const boat of routes){
      const stand=fixtures[boat.side==='left'?'gate.baffleLeft':'gate.baffleRight'];
      assert.equal(boat.flag.x,boat.hull.x);
      assert.equal(boat.flag.y,boat.hull.y-54);
      assert.equal(boat.reply,q.s.replies[boat.side]);
      assert.deepEqual(boat.bent[0],{x:(stand.x+.5)*T,y:(stand.y+.5)*T-5});
      assert.deepEqual(boat.bent.at(-1),boat.eye);
    }
  };
  expectMoorings(original);
  const wrong=other(vessel(q.s));
  q.rope(wrong).rope();
  const verified=fleet(q.s);expectMoorings(verified);
  const straight=verified.find(x=>x.side===vessel(q.s)),slack=verified.find(x=>x.side===wrong);
  assert.equal(straight.bent.length,2);assert.equal(slack.bent.length,3);
  q.choose(wrong);
  const bad=fleet(q.s);
  const middle=fleet(q.s,0,.4);
  assert.equal(bad.filter(b=>b.berthed).length,1);
  assert.notDeepEqual(middle.find(b=>b.side===wrong).hull,slack.hull);
  assert.deepEqual(bad.find(b=>b.side===vessel(q.s)),straight);
  assert.equal(bad.find(b=>b.berthed).side,wrong);
  assert.deepEqual(bad.find(b=>b.berthed).bent,[]);
  q.use('dock.winch','winch');
  const restored=fleet(q.s);assert.deepEqual(restored,verified);
  q.choose(vessel(q.s));
  const good=fleet(q.s);
  assert.equal(good.filter(b=>b.berthed&&b.cargoVisible).length,1);
  assert.equal(good.find(b=>b.berthed).side,vessel(q.s));
  q.home();
  const home=fleet(q.s);
  assert.equal(home.filter(b=>b.returned).length,1);
  fleetChecks.push({seed,original,verified,bad,middle,restored,good,home});
}
artifact('artifacts/fleet-geometry.json',fleetChecks);
const instrument=['sss','ssl','sls','sll','lss','lsl','lls','lll'];
const truth=[];
for(const code of instrument)for(const seen of instrument){
  const q=start().agree(code).lamp().send('bell.wheel',seen).gate().curtain();
  assertReply(q.s);assert.equal(q.s.replies[other(vessel(q.s))],seen);
  const copied=structuredClone(q.s.observations);
  assert.equal(aware({...q.s,observations:copied},'lookout'),seen===code);
  truth.push({code,seen,replies:q.s.replies,canBerth:canBerth(q.s),seenSource:heard(q.s,'lookout')[0].sourceId});
}
const privateTrip=start().agree().lamp().gate().curtain();
const decoyTrip=start().agree().lamp().send('bell.wheel','lll').gate().curtain();
const again=start().agree().send('bell.wheel').lamp().send('bell.wheel','lll').gate().curtain();
const chosen=vessel(privateTrip.s),copycat=other(chosen);
assert.equal(privateTrip.s.replies[copycat],null);
assert.equal(decoyTrip.s.replies[copycat],'lll');
assert.equal(again.s.replies[copycat],'sls');
const old=start().agree('sls').send('bell.wheel').gate().curtain().recover('private');
assert.equal(old.s.code,'lll');assert.equal(aware(old.s,'lookout'),false);
assert.equal(heard(old.s,'lookout')[0].code,'sls');
const forged=start().agree().use('bell.wheel','trial',{code:'sls'});
const denied=expectError(()=>forged.do('signal','bell.wheel',{receiver:'nobody'}),'ARGUMENTS');
const truthPath=artifact('artifacts/symbols.json',{truth,denied,trips:[privateTrip,decoyTrip,again,old].map(verified)});
pass('B02','符号相等而非对象身份：8×8 全部真拍与目击拍，同航次私传、假拍、先泄露后改发、重订和伪观察者',[
  eq('能直接辨船的配对数','64 pairs',truth.filter(v=>v.canBerth).length,56),
  eq('未见、只见假拍、见过真拍、新拍失效','same seed / same role',
    [privateTrip.s.replies[copycat],decoyTrip.s.replies[copycat],again.s.replies[copycat],aware(old.s,'lookout')],[null,'lll','sls',false]),
  eq('禁止注入观察者','receiver:nobody',denied,'ARGUMENTS')
],[truthPath]);
const controls=[];
for(const seed of [9,10])for(const crew of [false,true]){
  // Hold all inputs AFTER the one physical intervention fixed. The actual
  // intervention is closing and aiming the shutter before the same transmission.
  const pair=[false,true].map(leak=>{
    const q=start(seed).agree().go('bell.shutter');
    if(!leak)q.do('shield','bell.shutter').do('aim','bell.shutter');
    q.send('bell.wheel');if(crew)q.help();q.gate().curtain().go('dock.berth');
    const available=legalActions(q.s,'dock.berth'),prev=q.actions.map(a=>[a.verb,a.fixtureId,a.args])
      .filter(([v])=>v!=='aim'&&v!=='shield');
    const view={seed,crew,leak,topologyHash,chosen:vessel(q.s),available,prev,
      replies:q.s.replies,observations:q.s.observations,visible:q.views[0]};
    assert.equal(available.includes('open'),!leak);
    if(leak){expectError(()=>q.do('open','dock.berth',{side:vessel(q.s)}),'UNAVAILABLE');q.rope()}
    q.choose(vessel(q.s)).home();return {...view,cost:q.actions.filter(a=>a.verb==='pull').length,trace:verified(q)};
  });
  assert.deepEqual(pair[0].prev,pair[1].prev);
  assert.equal(pair[0].chosen,pair[1].chosen);assert.deepEqual(pair.map(k=>k.cost),[0,1]);controls.push(pair);
}
// The same event partition is the only input the core reply routine needs;
// a narrower paired test varies just the single exposure at the bell.
const src=start().agree().go('bell.shutter').direct().send('bell.wheel');
const exposed=start().agree().go('bell.shutter').send('bell.wheel');
const direct=src.actions.filter(a=>a.verb!=='walk').map(a=>a.verb);
const broadcast=exposed.actions.filter(a=>a.verb!=='walk').map(a=>a.verb);
const pairPath=artifact('artifacts/counterfactual.json',{controls,direct,broadcast});
pass('B03','两航次 × 有无工人，固定地形、动作轨迹和同一钟轮；仅干预上游遮声传播，再用相同动作重算揭帘与泊位门槛',[
  eq('可放行／须先验绳','paired physical shutter',controls.map(p=>p.map(t=>t.available.includes('open'))),Array(4).fill([true,false])),
  eq('最低额外有效拉板动作','after reveal',controls.map(p=>p.map(t=>t.cost)),Array(4).fill([0,1]))
],[pairPath]);
pass('B07','同一航次无遮、定向和近水路线的有效代价；行走和预览不作额外代价',[
  eq('物理干预','same wheel',direct.filter(k=>!broadcast.includes(k)),['shield','aim']),
  eq('近水不产生应援','lamp',[privateTrip.s.crew,canCall(privateTrip.s)],[false,false])
],[pairPath,truthPath]);
const branches=[];
for(const seed of [9,10])for(const leak of [false,true])for(const crew of [false,true])
  for(const decision of ['pending','private','shared']){
    const q=distinctPhotos(seed,leak,crew,build);assertReply(q.s);
    assert.equal(aware(q.s,'lookout'),leak);assert.equal(q.s.crew,crew);
    if(leak)q.rope();
    q.choose(other(vessel(q.s)));const evidence=hash([q.s.replies,q.s.ropes,q.s.observations,q.s.crew]);
    q.use('dock.winch','winch');assert.equal(hash([q.s.replies,q.s.ropes,q.s.observations,q.s.crew]),evidence);
    q.choose(vessel(q.s)).home(decision);
    assert.equal(q.s.decision,decision);assert.equal(q.s.home,true);
    assert.equal(last(q.s,'HomeRevisited').fixtureId,'bridge.home');assert.equal(last(q.s,'CargoReturned').fixtureId,'dock.cargo');
    assert.equal(vessel(q.s),seed%2?'left':'right');assert.equal(q.s.events.filter(e=>e.type==='CargoReturned').length,1);
    branches.push(verified(q));
  }
const b=start();
const rejects=[
  expectError(()=>b.do('agree','bridge.rope'),'UNAVAILABLE'),
  expectError(()=>b.do('walk',null,b.s.position),'BLOCKED'),
  expectError(()=>b.do('cargo','dock.cargo'),'UNAVAILABLE'),
  expectError(()=>b.do('trial','bridge.rope',{code:'sss;'}),'CODE')
];
b.do('trial','bridge.rope',{code:'sss'}).do('cancel','bridge.rope');
assert.equal(b.s.observations.length,0);assert.equal(b.s.code,null);
b.agree().go('bell.wheel');rejects.push(expectError(()=>b.do('signal','bell.wheel'),'UNAVAILABLE'));
b.do('trial','bell.wheel',{code:b.s.code}).do('cancel','bell.wheel');assert.equal(last(b.s,'SignalSent'),undefined);
b.go('gate.entrance');rejects.push(expectError(()=>b.do('enter','gate.entrance'),'UNAVAILABLE'));
const postHelp=start().agree().direct().send('bell.wheel').help().send('cove.reflect').gate().curtain();
assert.equal(postHelp.s.crew,true);assert.equal(canBerth(postHelp.s),false);
const branchPath=artifact('artifacts/branches.json',{branches,rejects,cancel:verified(b),laterLeak:verified(postHelp)});
pass('B04','全程动作重放、顺序与来源核验，2 航次 × 4 局面 × 3 回访均含错泊与复位；撤销与越权拒绝',[
  eq('成功回访','2×4×3',branches.filter(t=>t.final.home).length,24),
  eq('越权与空动作拒绝','missing preview / wrong stage / invalid input',rejects.length,6),
  eq('先应援后在另一处泄露','crew on, then cove.reflect',[postHelp.s.crew,canBerth(postHelp.s)],[true,false])
],[branchPath]);
const graph=verifyReachability(),gPath=artifact('artifacts/return-graph.json',graph);
pass('C01','真实规约的有限机制商图反向搜索 × 四种通行图逐瓦片原路回岸；按等符号类折叠，不枚举无穷历史',[
  eq('每个可达商状态都可回村','two seeds',graph.graphs.map(g=>g.unreachable),[0,0]),
  eq('每航次覆盖帮手、三种见闻与泊位态组合','2 × 3 × 3',graph.graphs.map(g=>g.matrix.length),[18,18]),
  eq('所有可通行图都有回岸路径','four access graphs',graph.tiles.every(t=>t.visited.length>0&&t.stands['bridge.home']!==undefined),true)
],[gPath]);
const eligible=()=>start().agree().lamp().send('bell.wheel','lll').invite();
const x=eligible(),patch=propose(x.s.request,'witness'),p=x.s.request;
assert.equal(basis(x.s),p.basisHash);assert.deepEqual(validate(x.s,patch),patch);
assert.ok(Buffer.byteLength(canonical(p))<=3072&&Buffer.byteLength(canonical(patch))<=5120);
const bad=[];
const deny=(label,code,modify,run=eligible())=>{
  const s=structuredClone(run.s),copy=propose(s.request,'witness');modify(copy,s);
  const got=expectError(()=>validate(s,copy),code);
  // The original local scene, not an unrelated fixture, remains usable after
  // every rejection. Cancel the draft, enter, recover and replay.
  run.do('cancelDraft',null,{reason:'invalid'}).recover();
  assert.equal(run.s.home,true);bad.push({label,code,got,input:copy,basis:s.request,trace:verified(run)});
};
deny('no witnessed public decoy','FALSE_FACT',()=>{},start().agree().lamp().invite());
deny('no near private truth','FALSE_FACT',()=>{},start().agree().send('cove.reflect').invite());
deny('unseen echo','FALSE_FACT',p=>p.reads[0]='made-up');
deny('direct prize','VOCABULARY',p=>p.nodes[0].actions[0].effect='giveCargo');
deny('trap with no exit','CYCLE',p=>p.nodes[0].actions[0].next=p.start);
deny('cross branch','STALE',(_,s)=>s.branchId='two');
deny('unknown verb','VOCABULARY',p=>p.nodes[0].actions[0].verb='execute');
deny('only a label','NO_PROOF',p=>p.nodes[1].actions[0].effect='giveHint');
deny('replace map','SCHEMA',p=>p.map='new');
deny('IO handle','SCHEMA',p=>p.requestUrl='not-allowed');
deny('foreign fixture','ANCHOR',p=>p.nodes[0].at='dock.cargo');
deny('out of scope build','STALE',(_,s)=>s.buildHash='previous');
deny('expired draft','STALE',(_,s)=>s.orderRev++);
deny('gate already entered','STALE',(_,s)=>s.entered=true);
deny('wrong request','ENVELOPE',p=>p.requestId='yesterday');
deny('wrong basis','ENVELOPE',p=>p.basisHash='yesterday');
deny('outside label library','UNVERIFIED_CUE',p=>p.cueText='已经知道哪艘船了');
deny('markup','TEXT',p=>p.cueText='<svg>');
deny('no cue material','NO_OBSERVATION',p=>p.nodes[0].actions[0].effect='giveHint');
deny('unreachable node','DEAD_NODE',p=>p.nodes.push({...structuredClone(p.nodes[0]),id:'other'}));
deny('oversize','SIZE',p=>p.cueText='雾'.repeat(2000));
const invalidPath=artifact('artifacts/rejections.json',bad);
const mock={authorProvider:'local-mock'};
pass('D01','严格验证信封、绑定、尺寸、动作词、可达退出、见闻来源与效果白名单',[
  eq('拒绝并返回默认解法','all injected cases',bad.every(r=>r.got===r.code&&r.trace.final.home),true),
  eq('简报和提案体积','canonical bytes',[Buffer.byteLength(canonical(p))<=3072,Buffer.byteLength(canonical(patch))<=5120],[true,true])
],[invalidPath],mock);
pass('D03','无见闻、越权发奖、无退路、串档、未知动词、只换字等负例均有独立回退轨迹',[
  eq('至少六类负例','see label / input / code / trace',bad.length>=6,true),
  eq('每次都从原稿退出继续结算','reject then recover',bad.every(r=>r.trace.final.home),true)
],[invalidPath],mock);
const courses=[];
for(const text of ['海鸥给云写了张明信片','随手一笔，不问方向。'])for(const method of ['witness','reflection']){
  const q=start().agree().lamp().send('bell.wheel','lll').invite(text).adopt(method).gate();
  const site=q.s.proposal.nodes[0].at;
  assert.ok(q.actionsHere(site).includes('proof'));assert.equal(canBerth(q.s),false);
  q.execute();assert.equal(q.s.replies,null);assert.deepEqual(q.s.ropes,{});
  assert.equal(canBerth(q.s),true);assert.equal(q.s.optional,true);
  assert.equal(last(q.s,'ProofStep').payload.known,'lll');assert.equal(aware(q.s,'crew'),false);
  q.choose(vessel(q.s)).home();
  courses.push({text,method,site,trace:verified(q)});
}
const coursePath=artifact('artifacts/author-courses.json',courses);
pass('D05','任意两句相同输入逐次走两种模拟图，实际站位、首个动词和取证效果可核对；不推断模型泛化',[
  eq('相同文字可用两处不同设施','2 inputs × 2 methods',courses.map(v=>v.site),['gate.reply','gate.observer','gate.reply','gate.observer']),
  eq('没有用默认绳或回拍替代取证','all mock journeys',courses.every(c=>!c.trace.final.reply&&c.trace.final.home),true)
],[coursePath],mock);
finish({cases:{symbolPairs:truth.length,recoveries:branches.length,negative:bad.length,optional:courses.length,
  states:graph.graphs.map(g=>g.states),tileProducts:graph.graphs.map(g=>g.positionsTimesStates)}});
