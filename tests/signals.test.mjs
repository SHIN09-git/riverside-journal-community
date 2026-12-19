import assert from 'node:assert/strict';
import {test} from 'node:test';
import {z} from 'zod';
import {describeEpisode} from '../src/server/gameplay.mjs';
import {fieldSpec,fieldRecord} from '../src/contracts/field-activity.ts';
import {roadGoals,signalTrips} from '../src/contracts/living-road.ts';
import {signalPresets,signalSpec,receivers} from '../src/contracts/signal.ts';
import {assertFieldEnvelope,fieldDraft,fieldRequest,fieldSchema} from '../src/server/field-author.mjs';
import {destinationSchema,parseDestinationDraft,destinationPrompt} from '../src/server/journey-agent.mjs';
import {sampleSignal,signalIntent} from '../src/server/signal-author.mjs';
import {addInput,fieldOptions,replayField,sharedScore,validateFields} from '../src/world/field.ts';
import {answers,echoAfter,heardBy,signals,signalHint,signalNotes,tied} from '../src/world/signal.ts';
import {searchPlay} from '../src/world/next/catalog.ts';
import {ropePoints,paintSignals} from '../src/client/signal-art.ts';

const codes=Array.from({length:8},(_,i)=>[1,2,4].map(bit=>i&bit?'l':'s').join(''));
const request=goal=>({journey:{kind:'chapter',goal,intentEventId:'evt:1'},
  activity:{world:{places:[],regions:[],people:[],fixtures:[]},clues:[{eventId:'evt:1'}],causalEvents:[{eventId:'evt:1'}]},
  planningFacts:{capabilities:['choice-actions/v1']}});
const proposal=content=>({proposal:{kind:'field-v1',content}});
const dock=(result='verified',rain=false)=>fieldDraft({...request(rain?roadGoals.storm:roadGoals.harbour),
  fieldSource:{region:'last',hash:'proof',eventId:'origin:2',result}}).episode.field;
const create=(name='skyline',change={})=>{
  const req=request(signalTrips[name]);
  const raw=sampleSignal(req);
  raw.signal={...signalPresets[raw.signal],...change};
  return parseDestinationDraft(req,proposal(raw)).episode;
};
const play=(f,steps,region='east')=>replayField(f,{region,inputs:steps.map(([at,key],i)=>({at,key,serial:i+1}))});
const act=(at,key)=>[at,'sig-'+key];
const pact=c=>act('witness','pact.'+c),send=(way,c)=>act('left',way+'.'+c);
const mask=act('ticket','mask'),reveal=act('right','reveal'),ask=act('witness','ask');
const options=(f,q,at)=>fieldOptions(f,q,at).map(x=>x.key);
const admits=(f,q)=>options(f,q,'desk').filter(k=>k.startsWith('sig-admit'));
const other=k=>k==='left'?'right':'left';

test('224 paired secrets:  an imitator with identical observations never learns a private agreement',()=>{
  let count=0;
  for(const region of ['a','A'])for(const rule of ['first','latest']){
    const f=create('skyline',{copy:rule}).field;
    for(const a of codes)for(const b of codes)if(a!==b){
      // Both versions broadcast the same two audible notes. Only the pact differs.
      const hear=c=>play(f,[pact(c),send('open',a),send('open',b),reveal],region).signal;
      const one=hear(a),two=hear(b);
      assert.deepEqual(heardBy(f.signal,one,'watcher'),heardBy(f.signal,two,'watcher'));
      assert.equal(one.echo,two.echo);assert.equal(one.echo,rule==='first'?a:b);
      assert.notEqual(tied(one),tied(two));
      count++;
    }
  }
  assert.equal(count,224);
});

test('a preview predicts the actual imitation for every channel without revealing the side',()=>{
  for(const copy of ['latest','first']){
    const f=create('skyline',{copy}).field;
    for(const prior of [undefined,...codes])for(const mode of ['open','lure','focus'])for(const code of codes){
      const secret=code==='sss'?'lll':'sss';
      const setup=[pact(secret),mask,...(prior?[send('open',prior)]:[])];
      const preview=echoAfter(f.signal,prior,mode,code);
      const next=play(f,[...setup,send(mode,code)]).signal;
      assert.equal(next.echo,preview);
      assert.equal(next.replies,undefined);
      assert.deepEqual(next.checks,{});
    }
  }
});

test('448 decoy paths: private route, public correction, early imitation and late imitation',()=>{
  let paths=0;
  for(const region of ['a','A'])for(const secret of codes)for(const decoy of codes)if(secret!==decoy){
    for(const [f,actions] of [
      [dock(),[send('lure',decoy),mask,send('focus',secret)]],
      [dock('transferred'),[send('open',secret),send('lure',decoy)]],
      [create().field,[send('lure',decoy),send('open',secret)]],
      [create('spire').field,[send('open',secret),send('lure',decoy)]]
    ]){
      const steps=[pact(secret),...actions,reveal],q=play(f,steps,region),s=q.signal;
      assert.equal(s.echo,decoy);
      assert.deepEqual(Object.values(s.replies).sort(),[secret,decoy].sort());
      assert.equal(admits(f,q).length,2);
      const correct=s.replies.left===secret?'left':'right';
      assert.ok(play(f,[...steps,act('desk','admit-'+correct)],region).received);
      paths++;
    }
  }
  assert.equal(paths,448);
});

test('tied replies require independent evidence. No colour, private hint or stale click leaks a side',()=>{
  for(const source of ['verified','transferred']){
    const f=dock(source),steps=[pact('lls'),send('open','lls'),reveal];
    const a=play(f,steps,'a'),b=play(f,steps,'A');
    assert.ok(tied(a.signal));assert.deepEqual(a,b);assert.deepEqual(signalHint(f,a),signalHint(f,b));
    const strokes=q=>{const marks=[];paintSignals((...mark)=>marks.push(mark),signals(f),q,1);return marks;};
    assert.deepEqual(strokes(a),strokes(b));
    assert.deepEqual(admits(f,a),[]);
    assert.throws(()=>play(f,[...steps,act('desk','admit-right')]));
    const alt=source==='verified'?act('ticket','mirror'):ask;
    const one=play(f,[...steps,alt],'a'),two=play(f,[...steps,alt],'A');
    assert.notEqual(one.signal.checks.left,two.signal.checks.left);
    assert.notDeepEqual(strokes(one),strokes(two));
    assert.equal(one.signal.witness,source==='verified'?'mirror':'driver');
    if(source==='transferred')assert.throws(()=>play(f,[...steps,act('ticket','mirror')]));
    for(const side of ['left','right']){
      const trial=[...steps,act(side,'probe')],q=play(f,trial);
      assert.equal(admits(f,q).length,2);assert.equal(q.signal.witness,undefined);
      const correct=q.signal.checks[side]?side:other(side);
      const mistake=[...trial,act('desk','admit-'+other(correct))];
      const wrong=play(f,mistake);
      assert.equal(wrong.received,false);assert.deepEqual(admits(f,wrong),[]);
      assert.throws(()=>play(f,[...mistake,['desk','letter']]));
      const undone=[...mistake,act('desk','undo')];
      assert.deepEqual(play(f,undone).signal,q.signal);
      const win=[...undone,act('desk','admit-'+correct)];
      assert.equal(play(f,[...win,['desk','letter']]).result,'returned');
      assert.equal(play(f,[...win,['desk','lamp']]).result,'kin');
      assert.throws(()=>play(f,[...win,act('desk','undo')]));
      assert.equal(play(dock(source,true),win).rescued,false);
      assert.throws(()=>play(dock(source,true),[...win,['desk','letter']]));
    }
  }
  const flat=ropePoints(168,51,195,60,false),loose=ropePoints(168,51,195,60,true);
  assert.deepEqual(flat[0],loose[0]);assert.deepEqual(flat.at(-1),loose.at(-1));
  assert.ok(Math.max(...loose.map((p,i)=>p.y-flat[i].y))>=13);
});

test('hearing, use and permission are distinct. Actor routes depend on the registered profile',()=>{
  const f=dock(),steps=[pact('lll'),mask,send('focus','lll'),reveal],q=play(f,steps);
  assert.deepEqual(heardBy(signals(f),q.signal,'watcher'),[]);
  assert.equal(q.signal.echo,undefined);assert.match(answers(q.signal),/无回应/);
  assert.throws(()=>play(f,[...steps,ask]));
  assert.throws(()=>play(f,[pact('lll'),send('lure','lll')]));
  assert.throws(()=>play(f,[pact('lll'),send('lure','sss'),reveal]));
  assert.throws(()=>play(f,[pact('lll'),send('open','lll'),pact('ssl')]));
  assert.throws(()=>play(f,[act('desk','pact.sls')]));
  for(const key of ['pact','pact.sl','pact.sls.extra','pact.sLs','open','undo','share'])assert.throws(()=>play(f,[act('witness',key)]));
  for(const [line,open,focus,lure] of [['near',true,true,false],['far',true,false,true],['public',true,false,false],['isolated',false,false,false]]){
    const f=create('skyline',{helperLine:line}).field;
    for(const [key,seen] of [['open',open],['focus',focus],['lure',lure]]){
      const c=key==='lure'?'sll':'lsl';
      const s=play(f,[pact('lsl'),mask,send(key,c)]).signal;
      assert.equal(!!heardBy(f.signal,s,'helper').length,seen);
      assert.equal(receivers(f.signal,key).includes('helper'),seen);
      assert.equal(!!s.echo,key!=='focus');
    }
    const steps=[pact('sls'),send('open','sls'),reveal];
    assert.equal(options(f,play(f,steps),'witness').includes('sig-ask'),open);
    const independent=[...steps,act('left','probe')],ready=play(f,independent);
    const k=ready.signal.checks.left?'left':'right';
    const wrong=[...independent,act('desk','admit-'+other(k))];
    assert.equal(signalHint(f,play(f,wrong)).at,'left');
    assert.throws(()=>play(f,[...wrong,act('desk','undo')]));
    const picked=[...wrong,act('left','undo'),act('desk','admit-'+k)];
    assert.equal(play(f,[...picked,act('desk','private')]).result,'private-call');
    assert.equal(play(f,[...picked,act('desk','share')]).result,'public-call');
  }
});

test('first and last deliveries have verifiable sources, including a repeat before a private transmission',()=>{
  const r=signalPresets.neon,f=create().field;
  const state=play(f,[pact('lll'),mask,send('lure','sls'),send('open','lsl'),send('lure','sls'),send('focus','lll')]).signal;
  const watcher=heardBy(r,state,'watcher');
  assert.equal(state.echo,'sls');
  assert.deepEqual(watcher.map(n=>[n.code,n.serial,n.again]),[['sls',3,5],['lsl',4,undefined]]);
  assert.deepEqual(heardBy(r,state,'helper').map(n=>n.serial),[4,6]);
  assert.match(signalNotes(r,state).join(' '),/远端诱信 · 第3步，末次第5步/);
});

test('only a completed shared score from this branch can be offered, never disclosed to the next watcher',()=>{
  const episode=create(),f=episode.field,region='east';
  const steps=[pact('lsl'),mask,send('focus','lsl'),reveal];
  const answer=play(f,steps).signal.replies.left?'left':'right';
  const finish=share=>[...steps,act('desk','admit-'+answer),act('desk',share)].map(([at,key])=>({at,key}));
  const row={kind:'signal',region,inputs:finish('share'),eventId:'branch:4',result:'public-call'};
  const world={player:{region:'spire'},eventSeq:5,branchId:'branch',ancestry:[],activePackages:[{regionId:region,contentHash:'hash'}],fields:{hash:row}};
  const catalog={get:()=>({episode,contentHash:'hash'})};
  assert.deepEqual(sharedScore(world,catalog),{code:'lsl',helper:'调度员'});
  assert.equal(sharedScore({...world,eventSeq:3},catalog),undefined);
  assert.equal(sharedScore({...world,player:{region}},catalog),undefined);
  assert.equal(sharedScore(world,{get:()=>({episode,contentHash:'changed'})}),undefined);
  const next=create('spire').field;
  assert.deepEqual(play(next,[pact('lsl')]).signal.heard,[]);
  row.inputs=finish('private');
  assert.equal(sharedScore(world,catalog),undefined);
  row.result='private-call';
  assert.equal(sharedScore(world,catalog),undefined);
});

test('all 144 rule combinations can recover from a tied answer and a wrong release without another author call',()=>{
  const base=create().field;
  let count=0;
  for(const spec of Object.values(signalPresets)){
    for(const copy of ['first','latest'])for(const helperLine of ['near','far','public','isolated'])
      for(const recovery of ['desk','transmitter'])for(const test of ['load','thermal','resonance']){
        if(test==='load'&&spec.stage!=='harbour')continue;
        const field=fieldSpec.parse({...base,signal:{...spec,copy,helperLine,recovery,test}});
        for(const place of ['a','A'])for(const code of codes){
          const actions=[pact(code),send('open',code),reveal,act('right','probe')];
          const measured=play(field,actions,place);
          assert.ok(tied(measured.signal));
          const good=measured.signal.checks.right?'right':'left';
          actions.push(act('desk','admit-'+other(good)));
          const undo=signalHint(field,play(field,actions,place));
          actions.push(act(undo.at,'undo'),act('desk','admit-'+good),act('desk','private'));
          assert.equal(play(field,actions,place).result,'private-call');
          count++;
        }
      }
  }
  assert.equal(count,144*2*8);
});

test('old harbour ticket still works before, during and after the new puzzle',()=>{
  const f=dock('transferred');
  const old=[['ticket','schedule'],['left','send'],['desk','wait'],['right','receive'],['desk','lamp']];
  for(let i=0;i<old.length;i++){
    const q=play(f,old.slice(0,i));
    assert.ok(options(f,q,old[i][0]).includes(old[i][1]));
  }
  assert.equal(play(f,old).result,'kin');
  assert.equal(play(f,[pact('lll'),send('open','lll'),reveal,act('ticket','retire'),...old.slice(1)]).result,'kin');
  assert.throws(()=>play(f,[...old.slice(0,2),pact('lll')]));
  assert.throws(()=>play(f,[pact('lll'),['desk','wait']]));
});

test('author entry, compact and custom specs, original words, world-index lookup and rejected forgery',()=>{
  const requests=[['skyline','neon'],['spire','aerie'],['relayRing','orbit']];
  for(const [key,profile] of requests){
    const req=request(signalTrips[key]);
    assert.equal(fieldRequest(req),'signal');
    assert.match(destinationPrompt(req),/field-v1/);
    assert.ok(z.toJSONSchema(destinationSchema(req)).properties.proposal);
    const draft=parseDestinationDraft(req,proposal(sampleSignal(req)));
    const field=fieldSpec.parse(draft.episode.field);
    assert.deepEqual(field.signal,signalPresets[profile]);
    assertFieldEnvelope(req,draft);
    assert.equal(draft.episode.site.people.find(p=>p.id==='witness').name,field.signal.contact);
    assert.equal(draft.episode.playContract.chapterEnds.length,2);
    const top=searchPlay({words:signalTrips[key],kind:'activity'}).matches;
    assert.equal(top[0].id,'activity/signal/'+profile);
    const fake=structuredClone(draft);
    fake.episode.moments.at(-1).choices[1].outcome='你早已替他们办妥了。';
    assert.throws(()=>assertFieldEnvelope(req,fake));
    assert.throws(()=>fieldSpec.parse({...field,source:{hash:'fake',eventId:'other',region:'fake',result:'verified'}}));
  }
  const req=request('到蒸汽集市，用暗号认出真正的汽艇，不要战斗');
  const signal={stage:'harbour',test:'resonance',copy:'first',contact:'煤炉女工',unit:'橡木汽艇',watcher:'窃音管',helper:'煤仓看守',
    helperLine:'isolated',recovery:'transmitter'};
  const content={...sampleSignal(req),signal,name:'黄铜集市',arrival:'浓雾里浮着两顶黄铜烟囱。',voice:'城里每段管道都长着耳朵。',channels:['锅炉汽笛','传声管']};
  const draft=parseDestinationDraft(req,proposal(content));
  assertFieldEnvelope(req,draft);
  assert.deepEqual(draft.episode.field.signal,signal);
  for(const addition of [{side:'right'},{heard:['sls']},{result:'win'},{helper:'橡木汽艇'},{contact:'左边正确'},{test:'free'}]){
    assert.throws(()=>signalSpec.parse({...signal,...addition}));
  }
  for(const override of [{arrival:'右边那条才载了人。'},{challenge:'boss'},{side:'left'},
    {channels:['旋钮','旋钮']},{claims:[{action:'signal',quote:'不要战斗'}]},
    {claims:[{action:'signal',quote:'没说过暗号'}]},{signal:{...signal,stage:'neon',test:'load'}}])
    assert.throws(()=>parseDestinationDraft(req,proposal({...content,...override})));
  const without={...content};delete without.signal;
  assert.throws(()=>fieldSchema(req).parse(proposal(without)));
  assert.throws(()=>parseDestinationDraft(request(signalTrips.skyline),proposal({...sampleSignal(request(signalTrips.skyline)),signal:'orbit'})));
  const ordinary=request('去夜市看看');
  assert.equal(signalIntent(ordinary),undefined);
  assert.throws(()=>assertFieldEnvelope(ordinary,draft));
  for(const goal of ['去酒馆，不要玩三拍','去看戏，别发暗号','别对口令，识别真假','请让我打败守卫，再对暗号']){
    assert.equal(signalIntent(request(goal)),undefined,goal);
  }
  const listen=request('不去太空，去霓虹城听暗号分辨巡航车');
  assert.equal(fieldRequest(listen),'signal');
  assert.equal(sampleSignal(listen).signal,'neon');
  assert.equal(signalIntent(request('去听演出，再用暗号接人')),undefined);
  assert.throws(()=>parseDestinationDraft(listen,proposal({...sampleSignal(listen),voice:'Choose the right one.'})));
  const long=request('去霓虹城'+'寻找丢失的旧唱片'.repeat(9)+'用三拍找出失踪的车');
  assertFieldEnvelope(long,parseDestinationDraft(long,proposal(sampleSignal(long))));
  const optional=request('去盐港辨认冒牌商船');
  assert.equal(signalIntent(optional),'optional');
  const candidate={...content,claims:[{action:'signal',quote:'辨认冒牌商船'}]};
  assertFieldEnvelope(optional,parseDestinationDraft(optional,proposal(candidate)));
  assert.equal(signalIntent({...req,continuationBudget:{due:['one']}}),undefined);
  assert.equal(signalIntent({...req,deliveryScope:'entry_fragment'}),undefined);
});

test('consecutive signal worlds compare actual behaviour and reject superficial differences',()=>{
  const score=episode=>describeEpisode({name:'临时名字',episode},{places:[],areas:[]});
  const first=score(create()),core=first.novelty.experience.core;
  for(const changes of [{unit:'货运车',watcher:'转发站'},{recovery:'desk'},{helperLine:'public'}]){
    assert.equal(score(create('skyline',changes)).novelty.experience.core,core);
  }
  for(const changes of [{copy:'latest'},{test:'resonance'},{helperLine:'isolated'}]){
    const other=score(create('skyline',changes));
    assert.notEqual(other.novelty.experience.core,core);
    assert.notEqual(other.pattern,first.pattern);
  }
  const newRule=score(create('spire'));
  assert.notEqual(newRule.pattern,score(create('relayRing')).pattern);
  const again={...request(signalTrips.skyline),recentPlay:[first]};
  assert.match(destinationPrompt(again),/first\/thermal\/assisted/);
  const next=parseDestinationDraft(again,proposal(sampleSignal(again)));
  assert.notEqual(score(next.episode).novelty.experience.core,core);
});

test('4,000 inputs stay bounded and replayable, including changed pacts, mixed routes and repeated wrong releases',()=>{
  const episode=create(),f=episode.field,hash='local',id='east';
  const region={id,episode,contentHash:hash,places:episode.site.people.map(p=>({...p,id:id+'/'+p.id}))};
  const state={player:{region:id,x:0,y:0},fields:{},activePackages:[{contentHash:hash,regionId:id}],decisions:{[id]:[0,0]}};
  const catalog={get:()=>region,walkable:()=>true};
  const step=([at,key])=>{
    const pos=region.places.find(p=>p.id.endsWith('/'+at));
    state.player.x=pos.x;state.player.y=pos.y+1;
    const {row,q}=addInput(state,region,at,key);
    assert.ok(row.inputs.length<=160);state.fields[hash]=row;return q;
  };
  assert.equal(addInput(state,region,'witness','sig-pact.sll'),undefined);
  for(let i=0;i<384;i++)step(pact(codes[i%8]));
  step(pact('lls'));step(mask);
  for(let i=0;i<3200;i++){
    const c=codes[i%8],mode=['open','focus','lure'][i%3];
    step(send(mode,c==='lls'&&mode==='lure'?'sss':c));
  }
  step(send('open','lls'));step(reveal);
  const q=step(act('left','probe')),wrong=q.signal.checks.left?'right':'left';
  for(let i=0;i<240;i++){step(act('desk','admit-'+wrong));step(act('left','undo'));}
  const row=fieldRecord.parse(state.fields[hash]);
  assert.ok(row.count>4000);
  assert.ok(row.inputs.length<=130);assert.ok(JSON.stringify(row).length<18000);
  assert.deepEqual(replayField(f,row).signal,q.signal);
  assert.ok(q.signal.heard.length<=23);
  assert.equal(q.signal.echo,'sss');
  const open=heardBy(f.signal,q.signal,'watcher').find(n=>n.code==='lls'&&n.via==='全城广播');
  assert.equal(open.again,3587);
  assert.match(signalNotes(f.signal,q.signal).join(' '),/第\d+步/);
  assert.doesNotThrow(()=>validateFields(state,catalog));
  const corrupt=structuredClone(state);
  corrupt.fields[hash].inputs.find(a=>a.serial).serial=9999;
  assert.throws(()=>validateFields(corrupt,catalog));
  assert.ok(step(act('desk','admit-'+other(wrong))).received);
  assert.equal(step(act('desk','share')).result,'public-call');
});
