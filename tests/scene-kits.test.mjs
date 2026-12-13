import {coastDraft} from '../src/server/coast.mjs';
import {handwork as registeredGesture} from '../src/contracts/handwork.ts';
import {playhouse,localTrade} from '../src/contracts/venue.ts';
import {coastGoals} from '../src/contracts/coast.ts';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {z} from 'zod';
import {distance,same,RegionCatalog} from '../content/seed/regions.ts';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {sampleRuinedPost} from '../content/authoring/sample-ruined-post.mjs';
import {checkPayload,describe,manifestSchema} from '../src/contracts/content.ts';
import {sceneKitVariants,earlyChoice} from '../src/contracts/scene-authoring.ts';
import {maxEpisodeMoments} from '../src/contracts/episode.ts';
import {gameplaySignature} from '../src/contracts/candidate.ts';
import {settlementTargets} from '../src/contracts/play-contract.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {episodePrompt,writeEpisode} from '../src/server/episode-author.mjs';
import {checkExperiencePlan} from '../src/server/experience-plan.mjs';
import {applyDraftPatch,assertBoundedRevision,canRecheckGameplay,chapterEndPatchFromRevision,digest,draftDiagnostics,episodeDiagnostic,oversizeSubmission,repairablePaths} from '../src/server/generation-recovery.mjs';
import {destinationPrompt,destinationSchema,parseDestinationDraft} from '../src/server/journey-agent.mjs';
import {dangerTiles,localEncounters} from '../src/world/encounters.ts';
import {authorWorld,siteGame,siteInteraction} from '../src/world/episodes.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';
import {topicsAt} from '../src/world/topics.ts';
import {resolveActiveGoal} from '../src/world/goals.ts';
import {oldRoad,followBorder} from '../src/world/familiar-road.ts';
import {songLetters} from '../src/client/box-letters.ts';
import {siteScore} from '../src/client/opening-soundscape.ts';
import {trailGuest} from '../src/client/trail-guest.ts';
import {fieldTrial} from '../src/contracts/field-trial.ts';
import {kitPreview} from './fixtures/scene-kit-preview.mjs';
import {patrol,patrolLayouts} from '../src/contracts/patrol.ts';
import {foxTrip} from '../src/contracts/encounter.ts';
import {trialDrafts,trialTrips,lanternFoxDraft} from '../content/authoring/sample-playbooks.mjs';
import {acceptsTrial,compactTrial,fieldJobs,maxTrialMoves,nextTrialSeed,previewTrial,trialInputs,trialKinds} from '../src/contracts/field-trial.ts';

test('木鸟的四只轴与传动带相互约束，16 张图的每个局面都能按提示收束',()=>{
  const diagrams=new Set();
  for(let seed=1;seed<5000 && diagrams.size<16;seed+=77) {
    const start=previewTrial('clockwork',seed,[]);
    const diagram=start.wheels.map(w=>Number(w.goal)).join('');
    if(diagrams.has(diagram))continue;
    diagrams.add(diagram);
    let complete=0;
    for(let mask=0;mask<16;mask++) {
      const moves=[0,1,2,3].filter(i=>mask&(1<<i));
      const s=previewTrial('clockwork',seed,moves);
      assert.equal(s.crossed,start.crossed^mask);
      let direction=false;
      for(const [i,w] of s.wheels.entries()) {
        if(s.crossed&(1<<i))direction=!direction;
        assert.equal(w.reverse,direction);
        assert.equal(w.correct,direction===w.goal);
      }
      assert.equal(s.done,s.wheels.every(w=>w.correct));
      if(s.done){complete++;assert.ok(moves.length>=2);assert.equal(s.hint,-1);}
      const seen=new Set();
      for(let p=s;!p.done;p=previewTrial('clockwork',seed,moves)) {
        assert.equal(p.hint,p.wheels.findIndex(w=>!w.correct));
        assert.ok(!seen.has(p.hint));seen.add(p.hint);
        moves.push(p.hint);
      }
      assert.ok(acceptsTrial('clockwork',seed,moves));
      assert.ok(!acceptsTrial('clockwork',seed,[4,4,...moves]));
    }
    assert.equal(complete,1);
  }
  assert.equal(diagrams.size,16);
});

test('自由稿的试车只在单一、免费、明确的修复动作出现。动物只跟随玩家走过的分支',()=>{
  const c={label:'拔出木销，把皮带理顺后套回两轮',action:{kind:'decision'},outcome:'木鸟往前踏了一步。'};
  const node={id:'mend',at:'table',on:'choice',text:'木鸟的皮带绞成了一个结。',choices:[c]};
  const actor={id:'table',role:'sign'},site={people:[actor],soundscape:'deep-wood'};
  const e={site,choiceContract:'choice-actions/v1',moments:[node]},name='一排歪着的窗子';
  assert.equal(fieldTrial(e,node),'clockwork');
  assert.equal(siteScore({episode:e,name}),'clock');
  for(const extra of [{soundscape:'intentionally-quiet'},{music:'harp'},{people:[{fixture:{kind:'music-stage'}}]}])
    assert.equal(siteScore({name:'雪松林的发条工坊',episode:{...e,site:{...site,...extra}}}),undefined);
  for(const alt of [{...actor,fixture:{}},{...actor,role:'speaker'},{id:'elsewhere',role:'sign'}])
    assert.equal(fieldTrial({...e,site:{people:[alt]}},node),undefined);
  for(const change of [{pay:{}},{gain:{}},{action:{kind:'observe'}},{label:'先不修理传动带'},
    {label:'不修木鸟的皮带，直接拆开窗子'},{label:'走开，让人去修好木鸟'},{label:'观察皮带原来的绕法'}])
    assert.equal(fieldTrial(e,{...node,choices:[{...c,...change}]}),undefined);
  assert.equal(fieldTrial(e,{...node,choices:[c,c]}),undefined);
  assert.equal(fieldTrial(e,{...node,on:'reach'}),undefined);
  assert.equal(fieldTrial(e,{...node,trial:'echo'}),'echo');
  assert.equal(fieldTrial(e,{...node,text:'拉动水车的皮带掉了。'}),undefined);
  const places=['table','sill','basket'].map((id,i)=>({id:'map/'+id,kind:'sign',name:['修理台','蓝窗','果篮'][i]}));
  const region={name,places,episode:e};
  assert.equal(trailGuest(region,[],'sill'),undefined);
  const step={node,choice:c};
  assert.deepEqual(trailGuest(region,[step],'sill'),{kind:'woodbird',from:places[0],to:places[1]});
  const hedgehog={outcome:'小刺猬在篮边停了下来。'},basket={...node,at:'basket',choices:[c,hedgehog]};
  assert.equal(trailGuest(region,[{node:basket,choice:c}]),undefined);
  assert.equal(trailGuest(region,[{node:basket,choice:hedgehog}]).kind,'hedgehog');
  assert.equal(trailGuest({...region,places:places.slice(0,2)},[{node:basket,choice:hedgehog}]),undefined);
});

test('盘面允许反复试错，归档操作仍然有界，提示、已配对和最后一拍不变',()=>{
  let entropy=13;
  for(const kind of trialKinds.filter(k=>k!=='echo')) {
    for(let i=1;i<=24;i++) {
      const seed=i*377371;
      const raw=[];
      let proof=[];
      for(let n=0;n<135;n++) {
        entropy=(Math.imul(entropy,1664525)+1013904223)>>>0;
        const move=Math.floor(entropy/(2**32)*trialInputs[kind]);
        raw.push(move);proof.push(move);
        if(proof.length<=maxTrialMoves)continue;
        proof=compactTrial(kind,seed,proof);
        assert.ok(proof.length<=maxTrialMoves,kind+' 长度 '+proof.length);
        assert.deepEqual(previewTrial(kind,seed,proof),previewTrial(kind,seed,raw));
      }
      for(let t=0;t<34;t++) {
        const p=previewTrial(kind,seed,proof);
        if(p.done)break;
        proof=compactTrial(kind,seed,[...proof,p.hint]);
      }
      assert.ok(acceptsTrial(kind,seed,proof),kind+' 第 '+i+' 盘在长时间试错后仍可解');
    }
  }
});
import {availablePlaybooks,expandPlaybook,revisePlaybookBrief,repriseDevice} from '../src/server/playbooks.mjs';
import {bookOffers} from '../src/client/invitation.ts';
import {chapterInvitation,chapterEarlyLead,seenInvitations} from '../src/world/chapters.ts';
import {checkPlaybookRetry,playbookRetryCandidate} from '../src/server/generation-recovery.mjs';
import {vale,melody} from '../src/contracts/moon-vale.ts';
import {findSpot} from '../src/world/moon-vale.ts';

const intention='去桦林旧哨所，救出被困的送信人。';
const prefix='river/event-a09601';
const placeId=id=>prefix+'/'+id;
const delivered=prefix+'/scene';

test('作者可以只给行动图。合流后每条成功路径仍须独立兑现后果，时长保持为估计',()=>{
  const plan={scope:'complete_scene',routes:null,optionalExits:[],earlyLead:{after:{nodeId:'n0',choiceIndex:0},anchorId:'local/keeper'}};
  const moments=Array.from({length:12},(_,i)=>({id:'n'+i,on:'choice',at:'keeper',text:'看一眼纸条。',
    choices:Array.from({length:4},(_,j)=>({label:'翻到第'+j+'页',outcome:'他点点头。'.repeat(j+1),
      next:i===11?null:'n'+(i+1),open:false}))}));
  const chapterEnds=moments.at(-1).choices.map((_,choiceIndex)=>({nodeId:'n11',choiceIndex}));
  const episode={site:{people:[{id:'keeper',role:'resident'}]},moments,playContract:{chapterEnds}};
  const run=()=>checkExperiencePlan(episode,plan,plan.scope,{places:[]});
  assert.throws(run,/每条成功路线/);
  const payment={item:'gold',count:1};
  moments[0].choices[0].pay=payment;
  assert.throws(run,/每条成功路线/,'合流不能让一条有后果的路径替相邻三条空路线过关');
  for(const c of moments[8].choices)c.pay=payment;
  const report=run();
  assert.equal(report.pathCount,4**12);
  assert.equal(report.routes.length,4);
  assert.equal(report.humanObservedSeconds,null);
  for(const r of report.routes) {
    assert.equal(r.count,4**11);assert.equal(r.stepCount,12);
    assert.ok(r.estimateSeconds[1]>r.estimateSeconds[0] && r.estimateSeconds[0]>0);
  }
  moments[0].choices[3].next='n8';
  assert.equal(run().routes.length,8,'同一结果的长短路线各自估算');
  delete moments[8].choices[3].pay;
  assert.throws(run,/每条成功路线/);
  moments[10].trial='millrace';
  assert.ok(run().pathCount>1000000,'实际操作器具可以兑现后果');
});

test('只在未完成的支线提前约路，不能当作成功路线的下一站',()=>{
  const plan={scope:'complete_scene',routes:null,optionalExits:[{nodeId:'exit',choiceIndex:0,state:'abandoned'}],
    earlyLead:{after:{nodeId:'ask',choiceIndex:1},anchorId:'local/keeper'}};
  const pick=(next,open=false)=>({label:'问路',outcome:'翻下一页。',next,open});
  const node=(id,...choices)=>({id,on:'choice',at:'keeper',text:'路过驿站。',choices});
  const episode={site:{people:[{id:'keeper',role:'resident'}]},
    moments:[node('ask',pick('end'),pick('exit')),node('exit',pick(null)),node('end',pick(null,true))],
    playContract:{chapterEnds:[{nodeId:'end',choiceIndex:0}]}};
  const run=()=>checkExperiencePlan(episode,plan,plan.scope,{places:[]});
  assert.throws(run,/可以完成的路线/);
  plan.earlyLead.after.choiceIndex=0;
  assert.equal(run().pathCount,1);
});

for(const [stop,facts] of [['oven'],['reef'],['ice'],['ice',{public:true}],['sail'],['sail',{troupe:true}],
  ['stage'],['stage',{row:'front'}],['stage',{row:'back'}]])test('沿海剧目交付 · '+stop+' '+JSON.stringify(facts??{}),async t=>{
  const {request,game}=setup(coastGoals[stop]);
  Object.assign(request,{planningFacts:{},deliveryScope:'complete_scene',coastFacts:facts});
  const draft=coastDraft(request);
  const {pack,play}=await compile(t,request,draft);
  assert.ok(play.delivery.pathCount>1);
  await enter(game,pack);
  const region=game.catalog.get(delivered);
  assert.equal(region.name,draft.name);
  if(['ice','reef','oven'].includes(stop))assert.equal(localTrade(region),({ice:'rink',reef:'reef',oven:'bakery'})[stop]);
  if(['sail','stage'].includes(stop))assert.ok(playhouse(region)?.quay);
  const gestures=region.episode.moments.flatMap(n=>n.choices.map((_,index)=>registeredGesture(region.episode,n,index)));
  const parts=new Set(gestures.filter(g=>g?.kind==='shore').map(g=>g.task));
  const expected={oven:['ship'],reef:['gauge'],ice:['inner','outer'],sail:[],
    stage:[facts?.row==='front'?'net':facts?.row==='back'?'shoal':'surf']};
  assert.deepEqual(parts,new Set(expected[stop]));
  const device=region.episode.moments.find(n=>n.trial==='clockwork');
  if(device)assert.equal(trailGuest(region,[{node:device,choice:device.choices[0]}],'dock'),undefined);
});

function setup(words=intention) {
  const state=newAdventure('riverside-scene-kit-test'),eventId=state.branchId+':1';
  state.whitebriar.alarm=state.whitebriar.sword=true;
  state.whitebriar.soldiers.forEach(foe=>foe.hp=0);
  state.whitebriar.victory=eventId;
  state.whitebriar.destination={words,eventId};
  state.player.region=white.pass;
  state.facts.visited.push(white.pass);
  state.chapters=[{rootEventId:eventId,intentEventId:eventId,goal:words,kind:'opening',
    anchorId:white.gate,sourceRegion:white.pass}];
  const events=[],game=new WorldStore(state,undefined,async(_before,_after,batch)=>events.push(...batch));
  const anchor=game.catalog.locate(white.gate).place;
  const foot=game.catalog.route(white.pass,anchor,p=>distance(p,anchor)===1)?.at(-1);
  assert.ok(foot);
  Object.assign(state.player,foot);
  const request={target:{worldId:state.worldId,branchId:state.branchId},authorConfig:{preference:'fast'},
    journey:{...state.chapters[0],depth:1},story:{origin:white.village,detail:words},
    activity:{world:authorWorld(state,game.catalog),clues:[{kind:'quest',text:words,eventId}],
      causalEvents:[{eventId,kind:'intent_expressed',text:words}]},writingScope:{compact:true}};
  return {game,events,request,eventId};
}

async function compile(t,request,draft) {
  const folder=await mkdtemp(path.join(tmpdir(),'riverside-kit-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const play=await writeEpisode(folder,draft,request,prefix);
  const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(folder,'manifest.json'),'utf8')));
  const files=new Map(await Promise.all(manifest.files.map(async file=>[file,await readFile(path.join(folder,file))])));
  const pack=await checkPayload(await describe(manifest,files,'riverside-scene-kit-test'),files);
  return {pack,play,files};
}

async function walk(game,goal) {
  const p=game.state.player;
  const route=game.catalog.route(p.region,p,goal,localEncounters(game.state).filter(e=>e.hp));
  assert.ok(route,'当前位置应能走到目标');
  for(const q of route) assert.ok(await game.perform(w=>w.step(face(w.state.player,q))));
  return route.length;
}

async function adoptLamb(game,bell) {
  const near=async id=>walk(game,p=>distance(p,game.catalog.locate(id).place)===1);
  const run=async (act,id)=>{const r=await game.perform(w=>w.whiteAction(act,id));assert.ok(r.ok,r.message);};
  const travel=async (id,dest)=>{await near(id);assert.ok((await game.perform(w=>w.takePassage(dest))).ok);};
  const to=(x,y)=>walk(game,q=>same(q,{x,y}));
  const advance=async n=>{for(let i=0;i<n;i++)await game.perform(w=>w.enemyTurn());};
  const v=()=>game.state.whitebriar.vale;
  await travel(vale.trail,vale.id);
  await to(12,6);await advance(1);await to(12,7);await advance(5);
  await near(vale.north);await run('vale-wind',vale.north);
  await to(15,18);await advance(3);await to(14,18);await advance(2);
  await near(vale.south);await run('vale-water',vale.south);
  await near(vale.tree);
  for(const n of melody(v())) await run('vale-'+n,vale.tree);
  await near(vale.camp);await run('vale-'+bell,vale.camp);
  await to(0,12);
  return {near,run,travel,to,advance,v};
}

async function enter(game,pack) {
  assert.equal((await game.activate(pack,async()=>{})).phase,'active');
  const result=await game.perform(w=>w.takePassage(delivered));
  assert.ok(result.ok,result.message);
  assert.equal(game.state.player.region,delivered);
}

async function choose(game,id,option=0,moves=undefined) {
  const node=game.catalog.get(delivered).episode.moments.find(node=>node.id===id);
  const target=game.catalog.locate(placeId(node.at)).place;
  await walk(game,q=>distance(q,target)===1);
  if(node.reading) {
    const topic=topicsAt(game.state,game.catalog,target).find(topic=>topic.episode?.region.id===delivered && topic.node?.id===id);
    assert.ok(topic);
    await game.perform(w=>w.hearTopic(target.id,topic.topicId));
    assert.ok(Object.values(game.state.readingRecords).some(entry=>entry.title===node.reading.title));
  }
  const result=await game.perform(w=>w.decide(delivered,id,option,undefined,moves));
  assert.ok(result.ok,result.message);
}

function solve(kind,seed) {
  const moves=[];
  while(!previewTrial(kind,seed,moves).done) {
    assert.ok(moves.length<(kind==='patrol'?20:10));
    moves.push(previewTrial(kind,seed,moves).hint);
  }
  assert.ok(acceptsTrial(kind,seed,moves));
  assert.ok(!acceptsTrial(kind,seed,[...moves,-1]));
  return moves;
}

test('现场玩法按地图出题，提示可解，越界操作和空记录无效',()=>{
  for(const kind of trialKinds) {
    const answers=new Set();
    for(let i=0;i<256;i++) {
      const seed=Math.imul(i,16777619);
      answers.add(solve(kind,seed).join(','));
      const replay=nextTrialSeed(kind,seed);
      assert.notDeepEqual(previewTrial(kind,seed,[]),previewTrial(kind,replay,[]));
      solve(kind,replay);
      assert.ok(!acceptsTrial(kind,seed,[]));
    }
    assert.ok(answers.size>=4);
  }
});
test('巡灯阵逐格核对预告、墙壁、等待、钥匙和可达状态，进门以后不得再走',t=>{
  let states=0,lit=0,waits=0,exits=0;
  for(let id=0;id<patrolLayouts;id++) {
    const key=s=>[s.at,s.beat,s.held].join('-');
    const queue=[[]],seen=new Set();
    for(const log of queue) {
      const p=patrol(()=>id,log,true);
      if(seen.has(key(p)))continue;
      seen.add(key(p));states++;
      assert.ok(p.route.length<=maxTrialMoves-8);
      assert.equal(key(patrol(()=>id,p.route)),key(p));
      if(p.done) {
        exits++;assert.ok(p.held);assert.equal(p.at,p.exit);
        assert.equal(key(patrol(()=>id,[...log,0])),key(p));continue;
      }
      for(let n=0;n<5;n++){
        const input=[...log,n],q=patrol(()=>id,input);
        if(q.error){
          assert.equal(key(q),key(p));
          if(q.error==='light')lit++;
          assert.notEqual(n,p.hint);continue;
        }
        assert.equal(q.beat,(p.beat+1)%4);
        assert.equal(p.light.includes(q.at)||p.walls.includes(q.at)||p.owls.includes(q.at),false);
        if(q.at===p.at){assert.equal(n,4);waits++;}
        assert.equal(q.held,p.held||q.at===p.key);
        if(!seen.has(key(q)))queue.push(input);
      }
    }
    assert.ok(seen.size>130);
  }
  assert.ok(exits>=patrolLayouts&&lit>100&&waits>100);
  t.diagnostic(JSON.stringify({layouts:patrolLayouts,states,lit,waits,exits}));
});
test('分支占用的事件数不等于单程长度，十三个以上事件可打包、游玩和读档',async t=>{
  const {game,request,eventId}=setup('去萤石矿坑查每一盏标灯。');
  request.deliveryScope='complete_scene';
  request.planningFacts={capabilities:['choice-actions/v1','site-fixtures/v2'],intents:{},choices:{}};
  const d=expandPlaybook(request,trialDrafts.quarry);
  d.experiencePlan.routes=null;
  const nodes=d.episode.moments,tool=nodes.find(m=>m.id==='device');
  const lamps=Array.from({length:maxEpisodeMoments-nodes.length},(_,i)=>({
    id:'lamp-'+i,on:'choice',at:tool.at,tile:null,reading:null,text:'第 '+(i+1)+' 盏灯下有一行字。',
    choices:[{action:{kind:'observe'},label:'核对第 '+(i+1)+' 盏标灯',outcome:'记下灯座的编号。',next:i?'lamp-'+(i-1):'fork'}]
  }));
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:d}};
  nodes.push(...lamps);
  tool.choices[0].next=lamps.at(-1).id;
  const full=parseDestinationDraft(request,raw);
  assert.equal(full.episode.moments.length,maxEpisodeMoments);
  const {pack,play}=await compile(t,request,full);
  assert.equal(gameplaySignature.parse(play.novelty).experience.actions.length,nodes.length,'接入检查和之后的实玩回报须能保留每个动作');
  await enter(game,pack);
  await choose(game,'start');
  await choose(game,'device',0,solve('quarry',game.catalog.get(delivered).seed));
  for(const step of lamps.reverse())await choose(game,step.id);
  await choose(game,'fork',0);await choose(game,'public');
  assert.ok(game.state.decisions[delivered].length>12);
  const loaded=await restoreWorld(structuredClone(game.state),game.state.buildId,async()=>pack);
  assert.deepEqual(loaded.state.decisions,game.state.decisions);
  const pointer='/proposal/content/episode/moments';
  const oldError={code:'too_big',pointer,received:{type:'array',length:13}};
  const artifact={kind:'draft',sha256:'a'.repeat(64),complete:true,internal:false,draftRevision:1};
  const c={artifact,dependencies:{validatorVersion:'old'},pendingRepair:{kind:'full',baseDraftHash:artifact.sha256,errors:[oldError]}};
  assert.ok(canRecheckGameplay(c),'更新检查器时重查原文，不能套用未获接受的改稿');
  assert.ok(!canRecheckGameplay({...c,pendingRepair:{...c.pendingRepair,errors:[{...oldError,pointer:pointer+'/0/choices'}]}}));
  const oversized=structuredClone(raw);
  oversized.proposal.content.episode.moments.push({...lamps[0],id:'extra'});
  const errors=draftDiagnostics(destinationSchema(request),oversized,request.activity.world);
  assert.deepEqual(errors.map(x=>x.code),['too_big']);
  assert.equal(oversizeSubmission(artifact,oversized,errors)?.kind,'regenerate');
  assert.equal(oversizeSubmission({...artifact,draftRevision:2},oversized,errors),undefined);
  assert.equal(oversizeSubmission({...artifact,parentArtifactHash:'b'.repeat(64)},oversized,errors),undefined);
  assert.equal(oversizeSubmission(artifact,oversized,[oldError]),undefined);
  assert.equal(oversizeSubmission(artifact,raw,errors),undefined);
  assert.equal(canRecheckGameplay({...c,pendingRepair:{...c.pendingRepair,errors}}),false);
  assert.throws(()=>assertBoundedRevision(oversized,raw),/事件或选项数量/);
});
test('完整自由稿可以借用矿车并自定后果，验收不会替玩家操作',async t=>{
  const {game,request,eventId}=setup('去萤石矿坑开一趟矿车，替找不到路的人留个记号。');
  request.deliveryScope='complete_scene';
  request.planningFacts={capabilities:['choice-actions/v1','site-fixtures/v2'],intents:{},choices:{}};
  const d=expandPlaybook(request,trialDrafts.quarry);
  d.name='萤石坑道';
  const spare={...d.episode.site.people[1],name:'内道牵引环',slot:'rest',id:'ring'};
  d.episode.site.people.push(spare,{...spare,id:'hoist',name:'绞盘'});
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:d}};
  const draft=parseDestinationDraft(request,raw);
  const {pack}=await compile(t,request,draft);
  await enter(game,pack);
  await choose(game,'start');
  const r=game.catalog.get(delivered);
  assert.equal(r.episode.moments[1].trial,'quarry');
  await choose(game,'device',0,solve('quarry',r.seed));
  await choose(game,'fork',0);await choose(game,'public');
  assert.equal(game.state.chapters[0].result.state,'completed');
  d.episode.moments[1].choices[0].pay={item:'gold',amount:2};
  assert.throws(()=>parseDestinationDraft(request,raw));
});
test('简稿 next 是问路原话。允许改写，锁定人物、机制与因果。完整故事的 next 仍是剧情连边',()=>{
  const {request,eventId}=setup('去水磨引水，听花儿的口信。');
  request.deliveryScope='complete_scene';
  request.planningFacts={capabilities:['choice-actions/v1'],intents:{},choices:{}};
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:trialDrafts.millrace}};
  const copy=structuredClone(raw);
  copy.proposal.content.next='回到旧关口，打听这支曲子的来历。';
  copy.proposal.content.privateReply='粗面装在袋子里了。花儿还在唱呢。';
  assertBoundedRevision(raw,copy);
  const shape=destinationSchema(request,'millrace');
  const prompt=revisePlaybookBrief(request,'millrace',{draft:raw,scopeReason:'下一程提前说出了信的内容。'});
  assert.match(prompt,/粗面/);
  assert.ok(prompt.includes(raw.proposal.content.next));
  assert.ok(prompt.length<destinationPrompt(request).length/3);
  assert.ok(!JSON.stringify(z.toJSONSchema(shape)).includes('sceneKitPlan'));
  assert.deepEqual(shape.parse(copy),copy);
  const base={kind:'draft',complete:true,sha256:'a'.repeat(64)},child={...base,sha256:'b'.repeat(64),parentArtifactHash:base.sha256};
  const last={kind:'repair',error:'完整修订改动了原稿中的剧情连边。',artifact:child};
  const checkpoint={artifact:base,pendingRepair:{kind:'full',baseDraftHash:base.sha256,errors:[{code:'knowledge'}]},dependencies:{validatorVersion:'old'}};
  assert.equal(playbookRetryCandidate(checkpoint,last),child);
  for(const change of [{internal:true},{complete:false},{parentArtifactHash:'other'},{kind:'merged'}])
    assert.equal(playbookRetryCandidate(checkpoint,{...last,artifact:{...child,...change}}),undefined);
  assert.equal(playbookRetryCandidate({...checkpoint,recoveredOutput:child},last),undefined);
  assert.equal(playbookRetryCandidate(checkpoint,{...last,error:'未提交'}),undefined);
  checkPlaybookRetry(raw,copy,shape);
  for(const change of [
    r=>r.content.playbook='boatman',r=>r.content.keeper='新看磨人',r=>r.content.name='新的水磨',
    r=>r.reads.push({kind:'intent',actorId:'another',eventId}),r=>r.causes[0]='unrelated',
    r=>r.content.next=null,r=>r.content.gain=1,r=>delete r.content.discovery
  ]){
    const bad=structuredClone(copy);change(bad.proposal);
    assert.throws(()=>assertBoundedRevision(raw,bad),/简稿/);
    assert.throws(()=>checkPlaybookRetry(raw,bad,shape));
  }
  const full=expandPlaybook(request,copy.proposal.content);
  const altered=structuredClone(full);altered.episode.moments[0].choices[0].next='public';
  assert.throws(()=>assertBoundedRevision(full,altered),/剧情连边/);
  assert.throws(()=>checkPlaybookRetry(full,altered,z.any()),/简稿/);
});

test('巡灯蛾只在同一轮先留在圆心、再退开后停翅。挨打、隔轮拼接和读档都不能跳拍',async t=>{
  const {game,request,eventId}=setup(foxTrip);
  request.deliveryScope='complete_scene';
  request.planningFacts={capabilities:['choice-actions/v1','site-fixtures/v2'],intents:{},choices:{}};
  const draft=parseDestinationDraft(request,{proposal:{kind:'episode',causes:[eventId],reads:[],content:lanternFoxDraft}});
  const animal=draft.episode.site.encounters[0];
  animal.behavior='moth';animal.name='巡灯蛾';
  const {pack}=await compile(t,request,draft);
  await enter(game,pack);
  await choose(game,'start');await choose(game,'device');
  assert.match(resolveActiveGoal(game.state,game.catalog).action,/圆心/);
  const to=(g,y)=>walk(g,q=>same(q,{x:15,y}));
  const moth=g=>g.state.encounters.members[placeId(animal.id)];
  const advance=async(g,n)=>{for(let i=0;i<n;i++)await g.perform(w=>w.enemyTurn());};
  const load=async g=>{
    const data=await restoreWorld(structuredClone(g.state),g.state.buildId,async()=>pack);
    return new WorldStore(data.state,data.catalog);
  };
  await to(game,6);await advance(game,3);
  assert.equal(moth(game).guard.heldCenter,true);
  assert.equal(moth(game).observation,'evade');
  const missed=await load(game);
  await advance(missed,2);
  assert.equal(missed.state.player.hp,5);
  assert.equal(moth(missed).observation,'evade');
  await advance(missed,3);
  assert.equal(moth(missed).guard.kind,'ring');
  await to(missed,5);await advance(missed,4);
  assert.equal(moth(missed).guard.kind,'bloom');
  assert.equal(moth(missed).guard.ticks,0);
  assert.equal(moth(missed).observation,'evade');
  await to(missed,6);await advance(missed,5);
  for(const g of [await load(game),missed]) {
    await advance(g,1);
    assert.equal(moth(g).guard.kind,'bloom');
    const resumed=await load(g);
    await to(resumed,5);await advance(resumed,1);
    assert.equal(moth(resumed).observation,'friendly');
    assert.equal(moth(resumed).guard,undefined);
    assert.equal(moth(await load(resumed)).observation,'friendly');
  }
});

for(const option of [0,1]) test('秋灯岭的两处爪印只能靠人走出来，守灯人记得最后一盏灯 / '+option,async t=>{
  const {game,request,eventId}=setup(foxTrip);
  request.deliveryScope='complete_scene';
  request.planningFacts={capabilities:['choice-actions/v1','site-fixtures/v2'],intents:{},choices:{}};
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:lanternFoxDraft}};
  assert.deepEqual(availablePlaybooks(request),['foxfire']);
  assert.match(destinationPrompt(request),/foxfire=/);
  const {pack,play}=await compile(t,request,parseDestinationDraft(request,raw));
  assert.ok(play.novelty.experience.actions.includes('evade'));
  assert.ok(!availablePlaybooks({...request,recentPlay:[play]}).includes('foxfire'));
  await enter(game,pack);
  const fox=()=>game.state.encounters.members[placeId('lantern-fox')];
  const tick=()=>game.perform(w=>w.enemyTurn());
  assert.equal(fox().observation,'waiting');
  await choose(game,'start');
  assert.equal(chapterEarlyLead(game.state,game.catalog),undefined);
  await choose(game,'device');
  assert.equal(fox().observation,'evade');
  assert.equal(chapterEarlyLead(game.state,game.catalog).words,lanternFoxDraft.next);
  assert.match(resolveActiveGoal(game.state,game.catalog).action,/第二声/);
  assert.equal((await game.perform(w=>w.decide(delivered,'play',0))).ok,false);
  await walk(game,q=>same(q,{x:15,y:6}));await tick();await tick();
  assert.equal(fox().guard.ticks,1);
  await walk(game,q=>same(q,{x:15,y:5}));await tick();
  assert.equal(game.state.player.hp,6);assert.equal(fox().observation,'friendly');
  assert.equal(fox().hp,3);assert.equal(fox().dodges,1);
  assert.ok(!(await game.perform(w=>w.attack(fox().id))).ok);
  await choose(game,'fork',option);
  const before=game.state.player.bag.herb;
  await choose(game,option?'private':'public');
  assert.equal(game.state.player.bag.herb,before+option);
  const keeper=game.catalog.locate(placeId('keeper')).place;
  const testimony=topicsAt(game.state,game.catalog,keeper).find(t=>t.condition==='witness');
  assert.equal(testimony?.text,option?lanternFoxDraft.privateReply:lanternFoxDraft.publicReply);
  assert.ok(game.state.chapters.at(-1).result);
  await leave(game);
});

for(const kind of trialKinds) for(const option of [0,1]) test('简写试玩 '+kind+' / '+option,async t=>{
  const {game,request,eventId}=setup(trialTrips[kind]);
  request.deliveryScope='complete_scene';
  request.planningFacts={capabilities:['choice-actions/v1','site-fixtures/v2'],intents:{},choices:{}};
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:trialDrafts[kind]}};
  const schema=JSON.stringify(z.toJSONSchema(destinationSchema(request)));
  assert.ok(schema.includes('playbook')&&!schema.includes('sceneKitPlan'));
  assert.ok(destinationPrompt(request).includes(kind+'='));
  const free={...request,journey:{...request.journey,goal:'去关外看看这几天出了什么新鲜事。'}};
  assert.match(destinationPrompt(free),/简写可选/);
  assert.ok(schema.length<JSON.stringify(z.toJSONSchema(destinationSchema(free))).length);
  assert.equal(parseDestinationDraft(free,raw).name,trialDrafts[kind].name);
  assert.equal(availablePlaybooks({...free,journey:{...free.journey,kind:'continuation'}}).length,0);
  assert.equal(availablePlaybooks({...free,continuationBudget:{due:[{}]}}).length,0);
  const draft=parseDestinationDraft(request,raw);
  const {pack,play}=await compile(t,request,draft);
  assert.ok(play.novelty.experience.actions.includes(kind));
  assert.equal(play.delivery.routes.length,2);
  assert.ok(!availablePlaybooks({...request,recentPlay:[play]}).includes(kind));
  assert.equal(availablePlaybooks({...request,deliveryScope:'entry_fragment'}).length,0);
  if(kind==='millrace'&&!option) {
    const {near}=await adoptLamb(game,'seek');
    await near(white.gate);
    game.state.player.hp=3;
    assert.ok((await game.perform(d=>d.wearPin('lamp'))).ok);
  }
  await enter(game,pack);
  if(kind==='millrace'&&!option) assert.equal(game.state.player.hp,5);
  await choose(game,'start');
  assert.equal(chapterEarlyLead(game.state,game.catalog),undefined,'在实际解谜前不能从下一站读到答案');
  const region=game.catalog.get(delivered),target=game.catalog.locate(placeId('tool')).place;
  assert.equal(siteGame(game.state,game.catalog,target)?.active,kind);
  assert.equal(siteInteraction(game.state,game.catalog,target)?.verb,fieldJobs[kind][0]);
  assert.ok(resolveActiveGoal(game.state,game.catalog).action.includes(fieldJobs[kind][1]));
  await walk(game,q=>distance(q,target)===1);
  const before=structuredClone(game.state);
  const failed=await game.perform(w=>w.decide(delivered,'device',0,region.contentHash,[0]));
  assert.equal(failed.ok,false);
  assert.deepEqual(game.state,before);
  const solution=solve(kind,region.seed),half=solution.slice(0,2);
  const note=(hash,log)=>game.perform(w=>w.noteTrial(delivered,'device',hash,log));
  assert.equal(await note('a'.repeat(64),half),false);
  assert.equal(await note(region.contentHash,[9]),false);
  assert.equal(await note(region.contentHash,Array(37).fill(0)),false);
  assert.deepEqual(game.state,before);
  assert.ok(await note(region.contentHash,half));
  assert.deepEqual(game.state.decisions,before.decisions);
  assert.equal(game.state.eventSeq,before.eventSeq,'未解开的机关不生成游玩事件');
  assert.deepEqual(game.state.player,before.player);
  const partial=await restoreWorld(structuredClone(game.state),game.state.buildId,async()=>pack);
  const reloaded=new WorldStore(partial.state,partial.catalog);
  assert.deepEqual(reloaded.trialProgress(delivered,'device'),half);
  assert.equal(reloaded.trialProgress(delivered,'fork'),undefined);
  reloaded.state.trialNotes[delivered].hash='b'.repeat(64);
  assert.equal(reloaded.trialProgress(delivered,'device'),undefined,'换掉机关后不套用旧盘');
  assert.ok(await note(region.contentHash,[]));
  assert.equal(game.trialProgress(delivered,'device'),undefined);
  assert.ok(await note(region.contentHash,solution));
  assert.equal((await game.perform(w=>w.decide(delivered,'device',0,region.contentHash))).ok,false,'解出的存档不能代替操作证明');
  await choose(game,'device',0,solution);
  assert.ok(!game.state.trialNotes?.[delivered]);
  assert.equal(await note(region.contentHash,half),false,'结算后不能写回旧进度');
  const lead=chapterEarlyLead(game.state,game.catalog);
  assert.equal(lead.words,trialDrafts[kind].next);
  assert.ok(lead.label.includes(trialDrafts[kind].keeper));
  assert.equal((await game.perform(w=>w.decide(delivered,'device',0,region.contentHash,solution))).ok,false);
  await choose(game,'fork',option);
  if(kind==='beacon'&&!option) {
    const tile=region.episode.moments[1].choices[0].land;
    assert.equal(game.catalog.get(delivered).grid.terrain[tile.y][tile.x],'b');
    await walk(game,p=>p.y===tile.y&&p.x===tile.x);
  }
  const last=option?'private':'public';
  const award=region.episode.moments.find(n=>n.id===last).choices[0].gain?.item;
  const bag=()=>award==='gold'?game.state.player.gold:game.state.player.bag[award];
  const prior=bag();
  await choose(game,last);
  assert.equal(siteGame(game.state,game.catalog,target)?.practice,kind);
  if(option) assert.equal(bag(),prior+1);
  const keeper=game.catalog.locate(placeId('keeper')).place;
  const testimony=topicsAt(game.state,game.catalog,keeper).find(t=>t.condition==='witness');
  assert.equal(testimony?.text,trialDrafts[kind][last+'Reply']);
  assert.ok(JSON.stringify(game.state).includes(trialDrafts[kind].discovery));
  await leave(game);
  if(kind==='millrace'&&!option) {
    const anchor=game.catalog.locate(white.gate).place;
    await walk(game,p=>distance(p,anchor)===1);
    assert.ok((await game.perform(w=>w.takePassage(delivered))).ok);
    assert.equal(game.state.player.hp,5,'重返旧地不能再靠萤灯补血');
  }
});

const meeting={visitor:'缇音',greeting:'那枚绣针是我的，娘教我用它挑开唱片的蜡封。',fork:'要请绣工来听亲人的口信，还是替她把旧事保密？',
  call:'请缇音来听',quiet:'把秘密收好',publicOutcome:'你托人送出一枝小白花。',privateOutcome:'你将蜡封轻轻压回原处。'};
for(const kind of trialKinds) for(const option of [0,1]) test('自由心愿保留 '+kind+' 的操作，另写故事和来客 / '+option,async t=>{
  const {game,request,eventId}=setup('想让埋在河岸边的旧唱片重新唱歌。');
  request.deliveryScope='complete_scene';
  request.planningFacts={capabilities:['choice-actions/v1'],intents:{},choices:{}};
  const old={request:{journey:{...request.journey,intentEventId:'old'}},stage:'failed',
    attempts:[{storyReview:{started:123,issues:[{kind:'knowledge'}]}}],play:{novelty:{experience:{actions:['enter',kind]}}}};
  assert.equal(repriseDevice({...request,continuationBudget:{due:[{}]}},old),undefined);
  assert.equal(repriseDevice(request,{...old,hash:'published'}),undefined);
  assert.equal(repriseDevice(request,{...old,attempts:[{storyReview:{started:123,issues:[{kind:'intent'}]}}]}),undefined);
  assert.equal(repriseDevice({...request,journey:{...request.journey,goal:'改去找龙。'}},old),undefined);
  request.repriseTrial=repriseDevice(request,old);
  assert.equal(request.repriseTrial,kind);
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:{...trialDrafts[kind],aftermath:meeting,
    discovery:'一张旧唱片托着朵白花，唱的是缇音小时候听过的摇篮曲。',next:'到城南的绣坊问问这首曲子。'}}};
  assert.match(destinationPrompt(request),/自定结局/);
  assert.throws(()=>parseDestinationDraft(request,{proposal:{...raw.proposal,content:trialDrafts[kind]}}));
  const {pack}=await compile(t,request,parseDestinationDraft(request,raw));
  await enter(game,pack);
  assert.ok(!game.catalog.locate(placeId('guest')));
  await choose(game,'start');
  assert.equal(chapterEarlyLead(game.state,game.catalog),undefined);
  await choose(game,'device',0,solve(kind,game.catalog.get(delivered).seed));
  assert.equal(chapterEarlyLead(game.state,game.catalog).words,raw.proposal.content.next);
  assert.ok(!songLetters(game.state,game.catalog).some(l=>l.region.id===delivered),'中途不能展示结果');
  await choose(game,'fork',option);
  if(!option && kind==='beacon') {
    const tile=game.catalog.get(delivered).episode.moments[1].choices[0].land;
    await walk(game,p=>p.x===tile.x && p.y===tile.y);
  }
  assert.ok(!game.catalog.locate(placeId('guest')));
  await choose(game,option?'private':'public');
  const visitor=game.catalog.locate(placeId('guest'));
  if(option) assert.ok(!visitor);
  else {
    assert.equal(visitor.place.name,meeting.visitor);
    assert.equal(resolveActiveGoal(game.state,game.catalog).marker?.name,meeting.visitor);
    if(kind==='millrace') {
      const first=songLetters(game.state,game.catalog)[0];
      assert.equal(first.region.id,delivered);assert.equal(first.theme,'mill');
      assert.ok(!first.line.includes(meeting.greeting),'尚未相认');
      for(const tamper of [s=>s.facts.visited=[],s=>Object.values(s.experienceLedger).forEach(e=>e.evidence='testimony'),
          s=>Object.values(s.experienceLedger).forEach(e=>e.contentHash='0'.repeat(64))]){
        const copy=structuredClone(game.state);tamper(copy);
        assert.ok(!songLetters(copy,game.catalog).some(l=>l.region.id===delivered));
      }
      assert.ok((await game.perform(w=>w.trackGoal(visitor.place.id))).ok);
      const home=oldRoad(game.state,game.catalog,white.village);
      assert.deepEqual(home.map(leg=>leg.to),[white.pass,white.village]);
      const travel=async leg=>{
        const at=leg.marker,seq=game.state.eventSeq;
        await walk(game,p=>distance(p,at)===1);
        assert.equal(await game.perform(w=>followBorder(w,leg)),true);
        assert.equal(game.state.player.region,leg.to);
        assert.equal(game.state.eventSeq,seq+1);
      };
      assert.equal(await game.perform(w=>followBorder(w,home[0])),false);
      const choices=structuredClone(game.state.decisions);
      for(const leg of home) await travel(leg);
      assert.equal(resolveActiveGoal(game.state,game.catalog).detail?.nextAction.targetId,visitor.place.id);
      for(const leg of oldRoad(game.state,game.catalog,delivered)) await travel(leg);
      assert.deepEqual(game.state.decisions,choices);
      await game.perform(w=>w.trackGoal(undefined));
    }
    await walk(game,p=>distance(p,visitor.place)===1);
    const hello=topicsAt(game.state,game.catalog,visitor.place).find(t=>t.condition==='arrival');
    assert.equal(hello?.text,meeting.greeting);
    const signals=[],off=game.subscribe((_s,kind)=>signals.push(kind)),seq=game.state.eventSeq;
    await game.perform(w=>w.hearTopic(visitor.place.id,hello.topicId));
    off();
    assert.deepEqual(signals,['action'],'首次交谈要刷新左侧目标');
    if(kind==='millrace') assert.ok(songLetters(game.state,game.catalog)[0].line.includes(meeting.greeting));
    assert.equal(game.state.eventSeq,seq);
    assert.notEqual(resolveActiveGoal(game.state,game.catalog).marker?.name,meeting.visitor);
    assert.ok(!topicsAt(game.state,game.catalog,visitor.place).some(t=>t.condition==='arrival'));
  }
  await leave(game);
});

async function leave(game) {
  const exit=game.catalog.get(delivered).exits.find(e=>e.to===white.pass);
  assert.ok(exit);
  await walk(game,p=>distance(p,exit)===1);
  assert.ok(await game.perform(w=>w.step(face(w.state.player,exit))));
  assert.equal(game.state.player.region,white.pass);
}

test('全部场景构图用共享素材编译，站点、入口、出口、舞台及旧稿走正常内容包校验',async t=>{
  for(const [kitId,variants] of Object.entries(sceneKitVariants)) for(const variant of variants) {
    const {game,request,events}=setup();
    const ruin=kitId.includes('ruined'),kind=ruin?'complete_scene':'entry_fragment';
    const draft=ruin?sampleRuinedPost(request):kitPreview(request,kitId,variant);
    draft.sceneKitPlan.variant=variant;
    // The second layout reflects the ruin. Move only the registered bridge action.
    if(variant==='western-ford') draft.episode.moments.find(n=>n.id==='side-bridge').choices[0].land.x=3;
    const {pack,play}=await compile(t,{...request,deliveryScope:kind},draft);
    assert.equal(play.sceneKit.variant,variant);
    assert.equal(play.sceneKit.authoredProps,0);
    assert.ok(play.sceneKit.compiledProps>=12);
    assert.equal(pack.region.deliveryScope,kind);
    assert.equal(pack.region.episode.site.soundscape,
      ({'tide-lanterns':'tidal-quay','mill-island':'working-mill','lantern-ridge':'deep-wood','fern-gully':'deep-wood','quarry-pool':'hollow-quarry','star-oasis':'desert-wind'})[variant] ??
        (ruin?'ruined-post':kitId.includes('inn')?'roadside-inn':'quiet-field'));
    assert.ok(pack.descriptor.manifest.presentationDependencies.assets.some(asset=>asset.id==='opening-props' || asset.id==='fences'));
    if(ruin) {
      for(const [slot,view] of [['side-lever','crank'],['letter','letter']]) {
        const actor=draft.episode.site.people.find(person=>person.slot===slot);
        assert.equal(pack.region.places.find(place=>place.id===placeId(actor.id)).propView,view);
      }
    }
    await enter(game,pack);
    await choose(game,ruin?'intro':'first');
    if(kitId.includes('inn')) {
      assert.equal(pack.region.episode.site.music,'market-reel');
      assert.equal(game.catalog.locate(placeId('stage')).place.fixture.state,'resting');
      assert.equal(events.find(e=>e.kind==='choice_committed').payload.fixtureReceipt.operation,'rest-stage');
    }
    assert.equal(game.state.chapters.at(-1).result,undefined);
    await leave(game);
  }
  const {request}=setup(firstStops[2]);
  const legacy=sampleFrontier(request);
  assert.ok(legacy.episode.site.props.length>0);
  const {pack,play}=await compile(t,request,legacy);
  assert.equal(pack.region.name,legacy.name);
  assert.equal(pack.region.deliveryScope,undefined);
  assert.equal(play.delivery,undefined);
});

test('门口出发与水磨接手是两次选择，自动进场不抢问路时机。只归并确实经过的本地行动',()=>{
  const step=(id,on,at,next)=>({id,on,at,choices:[{next}]});
  const moments=[step('leave','choice','gate','arrive'),step('arrive','enter','site','hear'),
    step('hear','choice','miller','align'),step('align','choice','sluice','listen'),
    step('listen','choice','flower','tell'),step('tell','choice','miller',null)];
  const early=nodeId=>earlyChoice(moments,{nodeId,choiceIndex:0});
  assert.ok(early('leave') && early('hear'));
  assert.ok(!early('arrive') && !early('align') && !early('tell'));
  const e={moments,site:{people:['miller','sluice','flower','bystander'].map(id=>({id}))}};
  const p={targetRefs:['sluice','flower','miller'],completionNodeIds:['tell'],acceptedBy:{nodeId:'hear',choiceIndex:0}};
  assert.deepEqual(settlementTargets(e,p),['miller']);
  for(const patch of [{defer:{}},{allowPriorEvidence:true},{completionNodeIds:['listen','tell']},
    {targetRefs:['sluice','flower']},{targetRefs:['miller','bystander']},{targetRefs:['miller','rat']}]) {
    const bad={...p,...patch};
    assert.deepEqual(settlementTargets(e,bad),bad.targetRefs);
  }
  moments[3].choices.push({next:'tell'});
  assert.deepEqual(settlementTargets(e,p),p.targetRefs);
  moments[3].choices=[{next:'align'}];
  assert.deepEqual(settlementTargets(e,p),p.targetRefs);
  moments[1].choices=[{next:'arrive'}];
  assert.equal(early('hear'),false);
});

test('同一作者合同选材，拒绝越槽、漏算路线、倒置估时、假兑现和误报入口片段',async t=>{
  const {request,eventId}=setup();
  request.planningFacts={capabilities:['choice-actions/v1','site-fixtures/v2','interaction/v1'],intents:{},choices:{}};
  request.deliveryScope='complete_scene';
  const draft=sampleRuinedPost(request);
  const shape=destinationSchema(request);
  assert.doesNotThrow(()=>z.toJSONSchema(shape));
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:structuredClone(draft)}};
  const before=parseDestinationDraft(request,raw);
  const entrance=structuredClone(raw);
  entrance.proposal.content.episode.moments[0]={id:'arrival',on:'enter',at:'site',tile:null,text:'水声从桥下传来。',
    choices:[{label:'进水磨',outcome:'人在磨坊前等。',next:null}]};
  const arrived=parseDestinationDraft(request,entrance);
  const entry=entrance.proposal.content.episode.moments[0];
  entry.reading=null;
  assert.deepEqual(parseDestinationDraft(request,entrance),arrived);
  entry.reading={title:'给你的信',paragraphs:['不能悄悄丢掉这封信。']};
  assert.throws(()=>parseDestinationDraft(request,entrance),z.ZodError);
  const effects=['pay','gain','open','visitor','land','witness'];
  const abridged=raw.proposal.content.episode.moments.flatMap(n=>n.choices)
    .filter(c=>c.action?.kind!=='fixture' && effects.every(k=>!c[k]));
  assert.ok(abridged.length>=2);
  for(const c of abridged)for(const k of effects)delete c[k];
  assert.deepEqual(parseDestinationDraft(request,raw),before);
  assert.ok(!('open' in abridged[0]),'原稿保持原样，方便故障恢复');
  for(const [key,value] of [['pay',{item:'gold',amount:2}],['gain',null],['open',true],['visitor',{}],['land',{}],['bogus',null]]) {
    abridged[0][key]=value;
    assert.throws(()=>parseDestinationDraft(request,raw),z.ZodError);
    delete abridged[0][key];
  }
  assert.deepEqual(parseDestinationDraft(request,{proposal:{kind:'episode',causes:[eventId],reads:[],content:draft}}).sceneKitPlan,draft.sceneKitPlan);
  assert.match(episodePrompt(request),/同一次写作选 sceneKitPlan/);
  assert.doesNotMatch(episodePrompt(request),/第一站可以很小|先交一处可抵达的现场|小场景/);
  const bad=async(change,message)=>{
    const edited=structuredClone(draft);change(edited);
    await assert.rejects(writeEpisode(undefined,edited,request,prefix),message);
  };
  await bad(d=>{delete d.experiencePlan;},/交付范围/);
  await bad(d=>{d.sceneKitPlan.overrides=[{slot:'sealed-gate',position:'alternate'}];},/无可用替代位置/);
  await bad(d=>{d.episode.site.people[1].slot='__proto__';},/invalid_format/);
  await bad(d=>{d.episode.moments.find(n=>n.id==='side-bridge').choices[0].land.x=1;},/超出组合/);
  await bad(d=>{d.experiencePlan.routes.pop();},/未被逐条纳入/);
  await bad(d=>{d.experiencePlan.routes[1].segments[3].estimateSeconds=[10,1];},/上下限颠倒/);
  const short=structuredClone(draft);
  for(const part of short.experiencePlan.routes[1].segments) part.estimateSeconds=[4,12];
  const {play:brief}=await compile(t,request,short);
  assert.ok(brief.delivery.routes[1].estimateSeconds[1]<300);
  assert.equal(brief.delivery.humanObservedSeconds,null);
  const concise=structuredClone(draft);
  concise.experiencePlan.routes=null;
  const inferred=(await compile(t,request,concise)).play.delivery;
  assert.equal(inferred.pathCount,2);
  assert.equal(inferred.routeSource,'graph');
  assert.equal(inferred.humanObservedSeconds,null);
  assert.ok(inferred.routes.every(b=>b.estimateSeconds[0]>0 && b.estimateSeconds[0]<=b.estimateSeconds[1]));
  await bad(d=>{d.experiencePlan.routes=null;d.experiencePlan.optionalExits=[];},/未说明结尾/);
  await bad(d=>{d.experiencePlan.routes[0].payoff.effect='resource';},/可核验/);
  await bad(d=>{d.experiencePlan.earlyLead.after.nodeId='compare-letter';},/前两项/);
  const preview=kitPreview(request,'kit/roadside-station/v1','oak-crossroads');
  await assert.rejects(writeEpisode(undefined,preview,request,prefix),/交付范围/);
  preview.episode.playContract={...draft.episode.playContract,chapterEnds:[{nodeId:'first',choiceIndex:0,state:'completed'}]};
  await assert.rejects(writeEpisode(undefined,preview,{...request,deliveryScope:'entry_fragment'},prefix),/保留完整目标待办/);

  const previousSetup=setup(firstStops[2]),legacy=sampleFrontier(previousSetup.request);
  await assert.rejects(writeEpisode(undefined,legacy,{...previousSetup.request,deliveryScope:'entry_fragment'},prefix),/customScene/);
  const custom=kitPreview(request,'kit/roadside-station/v1','oak-crossroads');
  delete custom.sceneKitPlan;
  custom.customScene={reason:'different-terrain',explanation:'玩家沿河找露出来的水位刻痕，需要在水口旁安排近岸路线。'};
  const {slot,...person}=custom.episode.site.people[0];
  custom.episode.site={width:18,height:12,ground:'g',open:true,passage:'沿河岸去驿站',patches:[],props:[],people:[{...person,x:8,y:5}]};
  const controlled=await compile(t,{...request,deliveryScope:'entry_fragment'},custom);
  assert.equal(controlled.play.delivery.status,'partial');
});

test('把栗米带进实际安装的哨所，铜铃只挡一次，回谷改系青铃能寻宝，重读无法重复领取', async t=>{
  const {game,request}=setup();
  const {pack}=await compile(t,{...request,deliveryScope:'complete_scene'},sampleFrontier(request));
  const s=game.state;
  s.whitebriar.sword=true;s.whitebriar.alarm=true;
  for(const f of s.whitebriar.soldiers) f.hp=0;
  Object.assign(s.whitebriar.boss,{hp:0,pose:'kneel'});
  const {near,run,travel,to,advance,v}=await adoptLamb(game,'shield');
  await near(white.gate);await enter(game,pack);
  assert.equal(findSpot(game.state,game.catalog.get(delivered)),undefined);
  const guard=game.state.encounters.members[placeId('guard')];
  await to(guard.x,guard.y+2);
  for(let i=0;i<16 && !v().wards?.length;i++)await advance(1);
  assert.deepEqual(v().wards,[delivered]);
  assert.equal(game.state.player.hp,5);
  const restored=async state=>restoreWorld(structuredClone(state),state.buildId,async()=>pack);
  const reloaded=await restored(game.state);
  const copy=new WorldStore(reloaded.state,reloaded.catalog);
  for(let i=0;i<16 && copy.state.player.hp===5;i++)copy.enemyTurn();
  assert.equal(copy.state.player.hp,3);
  assert.deepEqual(copy.state.whitebriar.vale.wards,[delivered]);
  await leave(game);
  await travel(vale.trail,vale.id);await near(vale.camp);await run('vale-seek',vale.camp);await to(0,12);
  await travel(white.gate,delivered);
  const find=findSpot(game.state,game.catalog.get(delivered)),gold=game.state.player.gold;
  assert.ok(find);
  await near(find.id);await run('vale-find',find.id);
  const reopened=await restored(game.state),again=new WorldStore(reopened.state,reopened.catalog);
  assert.ok(!again.whiteAction('vale-find',find.id).ok);
  assert.equal(again.state.player.gold,gold+1);
  assert.equal(again.state.whitebriar.vale.finds.length,1);
  assert.deepEqual(again.state.whitebriar.vale.wards,[delivered]);
  for(const bad of [{wards:[white.pass]},{finds:[{region:vale.id,event:'fake'}]}]){
    const invalid=structuredClone(again.state);Object.assign(invalid.whitebriar.vale,bad);
    await assert.rejects(restored(invalid),/月铃谷/);
  }
});

async function fight(game,events) {
  const foe=()=>game.state.encounters.members[placeId('guard')];
  await walk(game,p=>p.x===foe().x && p.y===foe().y+2);
  for(let turn=0;turn<40 && foe().hp;turn++) {
    if(foe().guard?.recovery) {
      await walk(game,p=>distance(p,foe())===1);
      assert.ok((await game.perform(w=>w.attack(foe().id))).ok);
    } else if(dangerTiles(foe()).some(tile=>same(tile,game.state.player)))
      await walk(game,p=>!dangerTiles(foe()).some(tile=>same(tile,p)));
    await game.perform(w=>w.enemyTurn());
  }
  assert.equal(foe().hp,0);
  assert.ok(events.some(e=>e.kind==='combat_evaded' && e.targetIds.includes(foe().id)));
}

async function crossSideBridge(game) {
  assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'w');
  await choose(game,'check-ropes');await choose(game,'side-bridge');
  await walk(game,p=>p.y===9 && p.x===20);
  assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'b');
  assert.equal(game.state.encounters.members[placeId('guard')].hp,5);
}

for(const answer of ['now','later','refused','seen','unseen','failed','abandoned']) test('途中邀约与结章 · '+answer,async t=>{
  const {game,request,events}=setup(),draft=sampleFrontier(request);
  const lead=draft.experiencePlan.earlyLead;
  lead.anchorId=white.ivy;
  const normal=draft.episode.playContract.chapterEnds[0].nextGoals[0];
  draft.episode.playContract.chapterEnds[0].nextGoals.push({words:lead.words,anchorId:lead.anchorId});
  const {pack}=await compile(t,{...request,deliveryScope:'complete_scene'},draft);
  await enter(game,pack);
  assert.equal(chapterInvitation(game.state,game.catalog),undefined);
  await choose(game,'intro');
  const {link,spot,speaker}=chapterInvitation(game.state,game.catalog);
  assert.equal(spot.place.id,white.ivy);assert.equal(speaker.region.id,delivered);
  assert.equal(game.state.upcomingPlan,undefined);
  assert.equal((await game.perform(w=>w.acceptInvitation(link.triggerEventId))).ok,false);
  const note=state=>game.perform(w=>w.noteInvitation(link.triggerEventId,state));
  if(answer!=='unseen') {
    assert.ok((await note('seen')).ok);
    assert.ok((await note('seen')).ok);
    assert.equal(events.filter(e=>e.kind==='invitation_changed').length,1);
    assert.equal(events.at(-1).origin,'world');
  }
  const accept=()=>game.perform(w=>w.acceptInvitation(link.triggerEventId));
  if(answer==='now'){
    const [a,b]=await Promise.all([accept(),accept()]);
    assert.ok(a.ok && b.ok);
    assert.equal(game.state.upcomingPlan.status,'queued');
    assert.equal(game.state.upcomingPlan.anchorId,white.ivy);
    assert.equal(events.filter(e=>e.kind==='upcoming_plan_selected').length,1);
    assert.equal(game.state.player.region,delivered);
    assert.equal(game.state.chapters.at(-1).result,undefined);
    await choose(game,'stone');return;
  }
  if(answer==='refused'||answer==='later')assert.ok((await note(answer)).ok);
  if(answer==='abandoned') assert.ok((await game.perform(w=>w.chapterDecision('abandon'))).ok);
  else {
    await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',1);
    await crossSideBridge(game);await choose(game,'release');await choose(game,'testimony');
    await choose(game,'compare-letter',answer==='failed'?1:0);
    if(answer!=='failed')await choose(game,'settle');
  }
  assert.equal(game.state.upcomingPlan,undefined);
  const chapter=game.state.chapters.at(-1),okay=['seen','later'].includes(answer);
  assert.ok(chapter.result);
  assert.equal(chapterEarlyLead(game.state,game.catalog),undefined);
  if(chapter.result.state==='completed')assert.deepEqual(chapter.result.nextGoals.map(g=>g.words),[normal.words]);
  else assert.equal(game.state.invitations[0].state,'expired');
  assert.equal(seenInvitations(game.state,game.catalog).length,okay?1:0);
  assert.equal(bookOffers(game.state,game.catalog).includes(lead.words),okay);
  assert.equal((await accept()).ok,okay);
  assert.equal(game.state.upcomingPlan,undefined);
  if(okay){
    assert.equal(game.state.chapters.at(-1).goal,lead.words);assert.equal(game.state.chapters.at(-1).anchorId,white.ivy);
    assert.equal(events.at(-1).kind,'intent_expressed');assert.ok(events.at(-1).causeEventIds.includes(chapter.result.eventId));
    assert.equal((await accept()).ok,false);
  }
});

for(const name of ['front-guard','side-bridge']) test('桦林旧哨所完整走完 '+name+'，独立兑现且能返回',async t=>{
  const {game,request,events}=setup(), side=name==='side-bridge';
  const {pack,play}=await compile(t,{...request,deliveryScope:'complete_scene'},sampleFrontier(request));
  await enter(game,pack);
  assert.ok(!(await game.perform(w=>w.decide(delivered,'release',0))).ok,'尚未解决障碍，无法直接救人');
  assert.equal(game.catalog.locate(placeId('door')).place.fixture.state,'closed');
  assert.equal(game.catalog.locate(placeId('courier')),undefined);
  await choose(game,'intro');
  assert.ok(!(await game.perform(w=>w.decide(delivered,'settle',0))).ok,'不能在刚听到求救时直接认定公主去向');
  const lead=pack.region.earlyLead,section=structuredClone(game.state.chapters);
  assert.equal(lead.after.nodeId,'intro');
  assert.ok((await game.perform(w=>w.reserveUpcomingPlan(lead.words,lead.anchorId,'accepted-early-lead'))).ok);
  assert.deepEqual(game.state.chapters,section);
  await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',side?1:0);
  if(side) await crossSideBridge(game);
  else {
    await fight(game,events);
    assert.equal(game.catalog.get(delivered).grid.terrain[9][20],'w');
  }
  assert.equal(game.state.chapters.at(-1).result,undefined);
  await choose(game,'release');
  const latch=events.find(e=>e.kind==='choice_committed' && e.payload.nodeId==='release');
  assert.deepEqual(latch.payload.fixtureReceipt.transitions,[{fixtureId:placeId('door'),before:'closed',after:'open'}]);
  assert.equal(game.catalog.locate(placeId('courier')).region.id,delivered);
  assert.equal(game.state.chapters.at(-1).result,undefined);
  await choose(game,'testimony');await choose(game,'compare-letter');await choose(game,'settle');
  assert.equal(game.state.chapters.at(-1).result.state,'completed');
  assert.equal(game.state.upcomingPlan.status,'binding');
  const steps=events.filter(e=>['choice_committed','world_reacted'].includes(e.kind)).map(e=>e.payload.nodeId);
  const plan=play.delivery.routes.find(route=>route.id===name);
  assert.equal(steps.length,plan.stepCount);
  assert.equal(play.delivery.humanObservedSeconds,null);
  assert.equal(play.delivery.durationSource,'design_estimate');
  assert.ok(Object.values(game.state.edits.evidence).some(record=>record.text.includes('外码头')));
  await leave(game);
  const saved=await restoreWorld(game.state,game.state.buildId,async()=>pack);
  assert.equal(saved.catalog.locate(placeId('door')).place.fixture.state,'open');
  assert.equal(saved.catalog.get(delivered).places.filter(p=>p.id===placeId('courier')).length,1);
  t.diagnostic(JSON.stringify({route:name,operator:'world_store_automation',steps,estimateSeconds:plan.estimateSeconds,
    humanObservedSeconds:null,guardHp:game.state.encounters.members[placeId('guard')].hp,
    sideBridge:game.catalog.get(delivered).grid.terrain[9][20]==='b',
    readingCount:Object.values(game.state.readingRecords).filter(item=>item.category==='document').length,
    doorway:game.catalog.locate(placeId('door')).place.fixture.state,courierCopies:1,returnedTo:game.state.player.region}));
});

test('来访者避开河边被围住的孤格，旧位置不可达时也能在原地图遇见',()=>{
  const id='grove',entry={x:5,y:4},island={x:2,y:2};
  const area={...setup().game.catalog.get(white.pass),id,episodeSpawn:entry,props:[],exits:[],
    places:[{id:'courier',x:2,y:1,kind:'speaker',name:'阿梅'}],surfaces:[],
    grid:{width:7,height:6,terrain:Array(6).fill('ggggggg'),
      blocked:['1111111','1110001','1101001','1110001','1000001','1111111']}};
  const catalog=new RegionCatalog({[id]:area},{});
  assert.equal(catalog.route(id,entry,q=>same(q,island)),null);
  for(const recorded of [undefined,island]) {
    const guest=catalog.introduce('visitor',{near:'courier',role:'resident',name:'芦婆婆',text:'你找到我了。'},recorded).locate('visitor');
    assert.ok(catalog.route(id,entry,q=>distance(q,guest.place)===1));
    assert.equal(distance(area.places[0],guest.place),1);
  }
});

test('刚获救的人避开玩家和游荡动物，读档仍以首次落脚点为准',()=>{
  const {game}=setup();
  const who={near:white.gate,role:'worker',name:'阿荻',text:'你听见了那两声。'};
  const id=placeId('rescued');
  const spawn=(tiles=[],recorded)=>game.catalog.introduce(id,who,recorded,undefined,
    {region:white.pass,tiles}).locate(id).place;
  const a=spawn(),b=spawn([a]),c=spawn([a,b]);
  assert.ok(!same(a,b)&&!same(c,b)&&!same(c,a));
  assert.ok(same(spawn([c],{x:c.x,y:c.y,region:white.pass}),c));
});

test('送信人获救后可以暂不确认邮路，主目标按失败记录，保留人物和回程',async t=>{
  const {game,request}=setup();
  const {pack}=await compile(t,request,sampleRuinedPost(request));
  await enter(game,pack);
  await choose(game,'intro');await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',1);
  await crossSideBridge(game);await choose(game,'release');await choose(game,'testimony');await choose(game,'compare-letter',1);
  assert.equal(game.state.chapters.at(-1).result.state,'failed');
  assert.equal(game.catalog.locate(placeId('door')).place.fixture.state,'open');
  assert.equal(game.catalog.locate(placeId('courier')).region.id,delivered);
  assert.ok(!Object.keys(game.state.edits.evidence).some(key=>key.endsWith('/birch-post-north-route')));
  await leave(game);
});

test('自愿离开的冲突只允许局部清除失败登记，保留选择本身和成功结尾',async t=>{
  const {game,request,eventId}=setup();
  request.deliveryScope='complete_scene';
  const draft=sampleRuinedPost(request);
  const raw={proposal:{kind:'episode',causes:[eventId],reads:[],content:draft}};
  draft.experiencePlan.optionalExits[0].state='abandoned';
  const base={sha256:digest(JSON.stringify(raw))};
  let issue;
  await assert.rejects(writeEpisode(undefined,draft,request,prefix),error=>{
    issue=episodeDiagnostic(error,raw);
    return issue?.code==='voluntary_exit_failure_conflict';
  });
  assert.equal(issue.pointer,'/proposal/content/episode/playContract/chapterEnds/1');
  assert.match(issue.message,/compare-letter\/1.*remove/);
  const paths=repairablePaths([issue],raw);
  assert.deepEqual(paths,[issue.pointer]);
  const operation={op:'remove',path:issue.pointer,oldValue:issue.oldValue};
  const patch={baseDraftHash:base.sha256,operations:[operation]};
  const revised=applyDraftPatch(base,raw,patch,paths,[issue]);
  const expected=structuredClone(raw);
  expected.proposal.content.episode.playContract.chapterEnds.pop();
  assert.deepEqual(revised,expected);
  assert.equal(draft.episode.playContract.chapterEnds[1].state,'failed');
  assert.deepEqual(chapterEndPatchFromRevision(base,raw,revised).patch,patch);
  const altered=structuredClone(revised);
  altered.proposal.content.episode.moments[0].choices[0].pay={item:'gold',amount:1};
  assert.equal(chapterEndPatchFromRevision(base,raw,altered),undefined);
  assert.throws(()=>assertBoundedRevision(raw,altered));
  assert.throws(()=>applyDraftPatch(base,raw,patch,paths,[]));
  assert.throws(()=>applyDraftPatch(base,raw,{...patch,operations:[{...operation,oldValue:{}}]},paths,[issue]));

  const actualFailure=structuredClone(raw);
  actualFailure.proposal.content.experiencePlan.optionalExits[0].state='failed';
  assert.deepEqual(repairablePaths([issue],actualFailure),[]);
  assert.throws(()=>applyDraftPatch(base,actualFailure,patch,paths,[issue]));
  assert.equal(chapterEndPatchFromRevision(base,actualFailure,revised),undefined);
  const hasNextGoal=structuredClone(raw);
  const endings=hasNextGoal.proposal.content.episode.playContract.chapterEnds;
  endings[1].nextGoals=structuredClone(endings[0].nextGoals);
  assert.deepEqual(repairablePaths([issue],hasNextGoal),[]);

  const {pack}=await compile(t,request,revised.proposal.content);
  await enter(game,pack);
  await choose(game,'intro');await choose(game,'stone');await choose(game,'witness');await choose(game,'choose-method',1);
  await crossSideBridge(game);await choose(game,'release');await choose(game,'testimony');await choose(game,'compare-letter',1);
  assert.equal(game.state.chapters.at(-1).result,undefined);
  await leave(game);
});

test('开场可以拒绝和回程，可合法放下目标，门和送信人没有提前改变',async t=>{
  const {game,request,events}=setup();
  const {pack}=await compile(t,request,sampleRuinedPost(request));
  await enter(game,pack);
  await walk(game,p=>distance(p,game.catalog.locate(placeId('distress')).place)===1);
  assert.ok((await game.perform(w=>w.refuseOpportunity(delivered,'intro',placeId('distress')))).ok);
  assert.equal(events.findLast(e=>e.kind==='opportunity_declined').payload.nodeId,'intro');
  assert.ok(Object.values(game.state.experienceLedger).some(record=>record.regionId===delivered && record.state==='declined'));
  await leave(game);
  assert.ok((await game.perform(w=>w.chapterDecision('abandon'))).ok);
  assert.equal(game.state.chapters.at(-1).result.state,'abandoned');
  assert.equal(game.catalog.locate(placeId('door')).place.fixture.state,'closed');
  assert.equal(game.catalog.locate(placeId('courier')),undefined);
});
