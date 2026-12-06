import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {face, newAdventure, newWorld, WorldStore} from '../src/world/store.ts';
import {distance, seedCatalog} from '../content/seed/regions.ts';
import {river} from '../content/seed/water-day.ts';
import {authorWorld, factsForCandidate} from '../src/world/episodes.ts';
import {firstStops, white} from '../src/contracts/whitebriar.ts';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {assetVersions} from '../src/contracts/assets.ts';
import {whiteBattle} from '../src/world/whitebriar.ts';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {productionReadout} from '../src/client/generation.ts';
import {scenarios,destinationSchema,launchAuthor} from './fixtures/generation-production-author.mjs';
import {generationClock,newProductionBudget,nextUnitBudget,productionLeft,productionUsed,stageUnit,startProduction} from '../src/server/generation-budget.mjs';

const json=async file=>JSON.parse(await readFile(file,'utf8'));
const ferry=new URL('../content/authoring/ferry-sample.json',import.meta.url);
const terminal=new Set(['published','failed','timed_out','interrupted','asset_gap','capability_gap','cancelled','suspended']);

function virtualClock(t) {
  const began=Date.now();
  let now=0,id=0;
  const timers=new Map();
  t.mock.method(generationClock,'now',()=>began+now);
  t.mock.method(generationClock,'monotonic',()=>now);
  t.mock.method(generationClock,'schedule',(callback,ms)=>{timers.set(++id,{at:now+ms,callback});return id;});
  t.mock.method(generationClock,'clear',timer=>timers.delete(timer));
  t.mock.method(Date,'now',()=>generationClock.now());
  return ms=>{
    now+=ms;
    for(const [timer,{callback}] of [...timers].filter(([,value])=>value.at<=now).sort((a,b)=>a[1].at-b[1].at))
      if(timers.delete(timer)) callback();
  };
}

async function waitFor(read,predicate) {
  let last;
  const deadline=performance.now()+45_000;
  while(performance.now()<deadline) {
    last=await read();
    if(last && predicate(last)) return last;
    await delay(10);
  }
  assert.fail('任务没有达到预期状态 '+JSON.stringify(last));
}

function setScenario(target,write,options={}) {
  const scenario={turns:0,write,...options};
  scenarios.set(target.worldId,scenario);
  return scenario;
}

function worldFixture(api,initial=newAdventure('test')) {
  const events=[];
  if (initial.whitebriar) {
    initial.whitebriar.alarm=true;
    initial.whitebriar.soldiers.forEach(foe=>{foe.hp=0;});
  }
  const persist=async(_before,_after,batch)=>events.push(...batch.map(event=>({...event,recordedAt:Date.now()})));
  const game=new WorldStore(initial,seedCatalog,persist);
  const target={worldId:initial.worldId,branchId:initial.branchId};
  const pulse=async (server=api,{retryId,buildId='test',separateActions=false,known=[]}={})=>{
    const s=game.state;
    const pending=events.splice(0);
    if(separateActions && pending.length) {
      const {receiveActions}=await import('../src/server/observations.mjs');
      const receipt=await receiveActions({target,events:pending,afterEventSeq:0,throughEventSeq:s.eventSeq});
      assert.deepEqual(receipt.acceptedEventIds,pending.map(event=>event.eventId));
    }
    return server.playerActivity({schemaVersion:2,target,events:separateActions?[]:pending,observedAt:Date.now(),playing:true,retryId,
      snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,worldSummary:{world:authorWorld(s,game.catalog),
        candidateFacts:factsForCandidate(s,game.catalog),region:game.catalog.get(s.player.region).name,
        position:{x:s.player.x,y:s.player.y},quest:s.quest.stage,donated:s.facts.donated,known,
        leads:game.storyLeads(),gameTick:s.gameTick}},buildId);
  };
  const ask=async()=>{
    assert.ok((await game.perform(d=>d.changeDestination(firstStops[0]))).ok);
    await pulse();
  };
  return {game,target,pulse,ask,persist,latest:()=>api.directorFor(target).latest};
}

function openingDraft(request,proposalEnvelope=false) {
  const draft=sampleFrontier(request);
  assert.ok(draft.episode);
  const local=new Set(draft.episode.site.people.map(person=>person.id));
  const scoped=id=>local.has(id)?'local/'+id:id;
  for(const moment of draft.episode.moments) {
    if(moment.on==='choice') moment.at=scoped(moment.at);
    moment.tile ??= null;
    for(const choice of moment.choices) {
      if(choice.witness) choice.witness.at=scoped(choice.witness.at);
      if(choice.visitor) choice.visitor.near=scoped(choice.visitor.near);
      else choice.visitor=null;
    }
  }
  const raw=proposalEnvelope?{proposal:{kind:'episode',causes:[request.triggerEventId],reads:[],content:draft}}:draft;
  const result=destinationSchema(request).safeParse(raw);
  assert.equal(result.success,true,result.error?.message);
  return raw;
}

function wellBountyDraft(request) {
  const raw=openingDraft(request,true), {episode}=raw.proposal.content;
  const clerk='local/clerk', gain={item:'gold',amount:4};
  const pick=(label,outcome,next,effects={})=>({label,outcome,next,pay:null,gain:null,open:false,land:null,witness:null,visitor:null,...effects});
  episode.site.encounters[0].id='well-slime';
  episode.changes=[];
  episode.moments=[
    {id:'offer',at:clerk,on:'choice',tile:null,text:'井边有只史莱姆。管事请旅人把它赶走，再回柜台领四枚金币。',choices:[
      pick('接下悬赏','管事在悬赏簿上写下旅人的名字。','clear-well'),
      pick('谢绝悬赏','管事合上悬赏簿。',null)
    ]},
    {id:'clear-well',at:'site',on:'victory',tile:null,text:'赶走井边的史莱姆。',choices:[
      pick('清出井口','史莱姆从井边退走。可以回柜台领赏。','claim')
    ]},
    {id:'claim',at:clerk,on:'choice',tile:null,text:'管事把四枚金币放到柜台上。',choices:[
      pick('领四枚金币','管事付清赏钱，把到账记录写进簿子。',null,{gain,witness:{at:clerk,text:'井口已经清开，四枚金币已付。'}})
    ]}
  ];
  episode.playContract.localGoal='赶走井边的史莱姆并回柜台领赏';
  episode.playContract.promises=[{id:'well-bounty',acceptedBy:{nodeId:'offer',choiceIndex:0},completionNodeIds:['claim'],
    targetRefs:[clerk],payoffRefs:[{nodeId:'claim',choiceIndex:0,expectedEffect:{kind:'gain',...gain}}],
    revisitRefs:[clerk],allowPriorEvidence:false,defer:null}];
  episode.playContract.chapterEnds=[{nodeId:'claim',choiceIndex:0,state:'completed',nextGoals:[]}];
  return raw;
}

function nextRepairFixture(request,{proposalEnvelope=false,ledger=false,choiceIndex=0,badValue=17,missing=false}={}) {
  const good=JSON.parse(JSON.stringify(openingDraft(request,proposalEnvelope)));
  const prefix=proposalEnvelope?'/proposal/content':'';
  const episode=raw=>(proposalEnvelope?raw.proposal.content:raw).episode;
  const moments=episode(good).moments;
  const node=ledger?1:0;
  if (ledger) {
    moments[1].choices[0].next='ledger';
    moments.push({id:'ledger',at:'local/clerk',on:'choice',tile:null,text:'泰丝把北仓的账页翻到收工那一栏。',choices:[{
      label:'在柜台核对收工记录',outcome:'泰丝记下北仓复工的日期。',next:null,pay:null,gain:null,open:false,land:null,
      witness:{at:'local/clerk',text:'北仓复工的日期已经登记。'},visitor:null}]});
  }
  const path=prefix+'/episode/moments/'+node+'/choices/'+choiceIndex+'/next';
  const choice=raw=>episode(raw).moments[node].choices[choiceIndex];
  const bad=structuredClone(good), newValue=choice(good).next;
  if (missing) delete choice(bad).next;
  else choice(bad).next=badValue;
  return {good,bad,path,node,episode,choice,newValue};
}

function earlyFollowup(request,anchor,title,arrival,consequence) {
  const trigger=request.activity.trigger;
  return {name:title,english:'A Local Follow-up',arrival,basisIndex:request.activity.clues.findIndex(clue=>clue.eventId===trigger.eventId),
    possibility:'顺着刚才发生的事核对眼前的一条线索。',episode:{anchor,site:null,
      playContract:{purpose:'reaction',localGoal:title,intentEventRefs:[],factsUsed:[trigger.eventId],promises:[]},
      moments:[{id:'check',at:anchor,on:'choice',tile:null,text:arrival,choices:[{
        label:'核对并留下记录',outcome:consequence,next:null,pay:null,gain:null,open:false,land:null,
        witness:{at:anchor,text:consequence},visitor:null}]}]}};
}

async function packageAt(root,hash) {
  const file=name=>readFile(path.join(root,'packages',hash,name));
  const descriptor=await checkDescriptor(JSON.parse(await file('descriptor.json')),hash);
  return checkPayload(descriptor,new Map(await Promise.all(descriptor.payloadFiles.map(async entry=>[entry.path,await file(entry.path)]))));
}

test('本地制作流程故障回放',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'river-production-'));
  process.env.RIVERSIDE_RUNTIME_DIR=root;
  process.env.RIVERSIDE_AUTONOMY='on';
  register('./fixtures/recovery-loader.mjs',import.meta.url,{data:'./generation-production-author.mjs'});
  const api=await import('../src/server/journeys.mjs');
  const {readPlayReport}=await import('../scripts/play-report.mjs');
  const {offersFor}=await import('../src/server/packages.mjs');
  const {applyDraftPatch,digest,momentTargetPatch}=await import('../src/server/generation-recovery.mjs');
  const evidenceDir=process.env.RIVERSIDE_PRODUCTION_EVIDENCE_DIR;
  const evidence=async (filename,value)=>{
    if (!evidenceDir) return;
    await mkdir(evidenceDir,{recursive:true});
    await writeFile(path.join(evidenceDir,filename),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n');
  };
  const dir=id=>path.join(root,'journeys',id);
  const artifact=(job,record)=>json(path.join(dir(job.id),record.path));
  const events=async id=>(await readFile(path.join(dir(id),'events.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
  const state=id=>json(path.join(dir(id),'state.json'));
  const settled=(read)=>waitFor(read,j=>terminal.has(j.stage) && !['suspend_requested'].includes(j.productionStatus));
  const recorded=async id=>{
    for(let attempt=0;attempt<100;attempt++) {
      try { return await json(path.join(dir(id),'package-receipt.json')); }
      catch(error) {if(error.code!=='ENOENT') throw error;await delay(10);}
    }
    assert.fail('缺少地图发布回执');
  };
  try {
    await api.restoreJobs();
    await t.test('同一安装的另一局占用作者时，新路引显示排队，轮到该局再显示写作',async()=>{
      const one=worldFixture(api), two=worldFixture(api), hold=Promise.withResolvers();
      setScenario(one.target,async ({request})=>{await hold.promise;return openingDraft(request,true);});
      setScenario(two.target,({request})=>openingDraft(request,true));
      await one.ask();
      try {
        await waitFor(one.latest,j=>j.stage==='running');
        await two.ask();
        const pending=api.directorFor(two.target);
        assert.equal(pending.latest,null);
        assert.equal(pending.waitingForAuthorEventId,two.game.state.whitebriar.destination.eventId);
      } finally {hold.resolve();}
      await settled(one.latest);
      await settled(two.latest);
      assert.equal(api.directorFor(two.target).waitingForAuthorEventId,undefined);
    });
    await t.test('A08 王宫索引 8→0 最小变体沿同一请求完成本地补丁与后续校验',async t=>{
      const advance=virtualClock(t), w=worldFixture(api), pointer='/proposal/content/basisIndex';
      let original, clueId;
      const scenario=setScenario(w.target,({request,recovery})=>{
        assert.equal(recovery.repair,undefined);
        assert.equal(request.activity.clues.length,1);
        assert.deepEqual(request.previous,['关外驿亭','白垣城南门']);
        clueId=request.activity.clues[0].eventId;
        original=JSON.parse(JSON.stringify(openingDraft(request,true)));
        Object.assign(original.proposal.content,{basisIndex:8,name:'白垣城·王宫侧门'});
        advance(800);
        return original;
      },{proposalEnvelope:true});
      assert.ok((await w.game.perform(draft=>draft.changeDestination(firstStops[0]))).ok);
      await w.pulse(api,{known:['关外驿亭','白垣城南门']});
      const done=await settled(w.latest);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      await recorded(done.id);
      const saved=await state(done.id), [first,local]=saved.attempts;
      const firstCheck=await artifact(done,first.validation), finalCheck=await artifact(done,local.validation);
      const patch=await artifact(done,local.patch), merged=await artifact(done,local.artifact);
      assert.deepEqual(firstCheck.errors.map(issue=>[issue.code,issue.pointer]),[['invalid_basis_index',pointer]]);
      assert.equal(firstCheck.errors[0].repair.candidateReferences[0].eventId,clueId);
      assert.deepEqual(finalCheck.errors,[]);
      assert.equal(local.kind,'local_basis');
      assert.equal(local.parentAttemptId,first.token);
      assert.equal(local.artifact.parentArtifactHash,first.artifact.sha256);
      assert.deepEqual(patch,{baseDraftHash:first.artifact.sha256,operations:[{op:'replace',path:pointer,oldValue:8,value:0}]});
      assert.deepEqual(await artifact(done,first.artifact),original);
      original.proposal.content.basisIndex=0;
      assert.deepEqual(merged,original);
      assert.equal(scenario.turns,1);
      assert.deepEqual(local.providerCalls.map(call=>call.phase),['reviewing']);
      assert.equal(done.requestId,done.id);
      assert.equal(done.budget.productionBudgetUsedMs,800);
      assert.equal(local.basisRepair.productionBudgetUsedMs,800);
      assert.ok(done.deliveredCauseIds.includes(clueId));
      const [offer]=await offersFor(w.target,true);
      assert.equal(offer.contentHash,done.hash);

      const clientTimingId=crypto.randomUUID();
      for (const [kind,duration] of [['received',0],['ready',20],['safeToActivate',25]]) {
        advance(25);
        await api.journeyEvent({target:w.target,kind,detail:done.hash,eventId:crypto.randomUUID(),at:Date.now(),clientTimingId,duration});
      }
      assert.equal((await w.game.activate(await packageAt(root,done.hash),w.persist,offer)).phase,'active');
      await api.confirmOffer(w.game.state.offerDecisions[done.hash]);
      await w.pulse(api,{separateActions:true});
      const reported=(await readPlayReport(root,w.target)).jobs.find(job=>job.jobId===done.id);
      const client=reported.timing.spans.find(span=>span.stage==='client_ready');
      assert.equal(client.durationMs,25);
      assert.ok(client.points.some(point=>point.name==='activated' && point.source==='world_event'));
      assert.ok(reported.timing.spans.some(span=>span.stage==='write_episode' && span.details.draftHash===local.artifact.sha256));
      const trace=(await events(done.id)).map(row=>row.event).find(event=>event.kind==='local_repair');
      assert.equal(trace.normalization,'basis_index');
      assert.equal(trace.attemptId,local.token);
      assert.deepEqual(trace.allowedPatchPaths,[pointer]);
      await evidence('A08-8到0.json',{mode:'controlled_reconstruction',sourceJobId:'02a613b8-2fd9-4d76-ae48-2dec29d86556',
        sourceArtifactHashes:['f15a71d82dfe548cbf78dc26183328d6c6e397b6ebe381dcf691fc26f900b10e',
          '4c3ca673f43f258c371659bc154c8e3c805fed5bc6c355ac6e1815481e4aba2a'],realModelCalls:0,
        firstCheck,patch,finalCheck,trace,replay:{jobId:done.id,requestId:done.requestId,unitId:done.unitId,intentRevision:done.intentRevision,
          publicationHash:done.hash,writerTurns:scenario.turns,spentMs:done.budget.productionBudgetUsedMs},timing:reported.timing});
    });

    await t.test('A08 多项候选由作者选择；线索顺序发生变化时拒绝原授权',async()=>{
      const readings=[];
      for (const stale of [false,true]) {
        const w=worldFixture(api,newWorld('test')), pointer='/proposal/content/basisIndex';
        const elder=w.game.catalog.locate(river.elder);
        const chest=Object.values(w.game.catalog.all).flatMap(region=>region.places.map(place=>({region,place})))
          .find(entry=>entry.place.kind==='chest');
        function placeAt({region,place}) {
          Object.assign(w.game.state.player,{region:region.id,x:place.x-1,y:place.y});
        }
        placeAt(elder);
        assert.ok((await w.game.perform(draft=>draft.accept())).ok);
        placeAt(chest);
        assert.ok((await w.game.perform(draft=>draft.interact(chest.place.id))).ok);
        placeAt(elder);
        let choices;
        const scenario=setScenario(w.target,({request,recovery})=>{
          if (!recovery.repair) {
            const draft=earlyFollowup(request,elder.place.id,'存粮与木箱的记录','桑婆婆想清点已存的粮，并核对林里的木箱。',
              '桑婆婆记下木箱的位置和今日存粮。');
            const second=request.activity.causalEvents.find(event=>event.kind==='clue_found' && event.eventId!==request.activity.clues[0].eventId);
            assert.ok(second);
            // The normal planner prioritizes one action. Supply two real, visible actions here to exercise ambiguous repair.
            request.activity.clues.push({eventId:second.eventId,kind:second.category,action:second.kind,text:second.text});
            request.consideredEventIds=[...new Set([...request.consideredEventIds,second.eventId])];
            draft.basisIndex=8;
            return {proposal:{kind:'episode',causes:request.activity.clues.map(clue=>clue.eventId),reads:[],content:draft}};
          }
          const {baseDraftHash,allowedPatchPaths,errors}=recovery.repair;
          assert.deepEqual(allowedPatchPaths,[pointer]);
          choices=errors[0].repair.candidateReferences;
          assert.deepEqual(choices.map(ref=>ref.value),[0,1]);
          if (stale) request.activity.clues.reverse();
          return {baseDraftHash,operations:[{op:'replace',path:pointer,oldValue:8,value:1}]};
        },{proposalEnvelope:true});
        await w.pulse();
        const done=await settled(w.latest);
        assert.equal(done.stage,stale?'failed':'published',JSON.stringify(done.attempts));
        const [first,second]=done.attempts;
        assert.equal(scenario.turns,2);
        assert.equal(second.kind,'repair');
        assert.equal(second.parentAttemptId,first.token);
        const checked=await artifact(done,second.validation);
        if (stale) {
          assert.deepEqual(checked.errors.map(issue=>[issue.code,issue.pointer]),[['stale_basis_repair',pointer]]);
          assert.equal((await offersFor(w.target,true)).length,0);
        } else {
          assert.equal(second.basisRepair.value,1);
          assert.equal(second.basisRepair.eventId,choices[1].eventId);
          assert.deepEqual(checked.errors,[]);
          assert.ok(done.deliveredCauseIds.includes(choices[1].eventId));
          await recorded(done.id);
        }
        readings.push({stale,choices,jobId:done.id,requestId:done.requestId,baseArtifactHash:first.artifact.sha256,
          stage:done.stage,patchHash:second.patch.sha256,validation:checked,basisRepair:second.basisRepair ?? null});
      }
      await evidence('A08-多候选与旧授权.json',{mode:'controlled_replay',externalModelCalls:0,readings});
    });

    for (const [caseId,badAt] of [['错类型',17],['错引用','local/board-typo']]) {
      await t.test('E03 首稿'+caseId+'按允许路径修好并发布',async ()=>{
        const w=worldFixture(api);
        let wanted,pointer,oldDraft;
        const scenario=setScenario(w.target,async ({request,recovery})=>{
          if (!oldDraft) {
            wanted=JSON.parse(JSON.stringify(openingDraft(request)));
            const index=wanted.episode.moments.findIndex(moment=>moment.on==='choice' && moment.at.startsWith('local/'));
            assert.notEqual(index,-1);
            pointer='/episode/moments/'+index+'/at';
            oldDraft=structuredClone(wanted);
            oldDraft.episode.moments[index].at=badAt;
            return oldDraft;
          }
          const {baseDraftHash,allowedPatchPaths,errors,dependencies}=recovery.repair;
          assert.deepEqual(allowedPatchPaths,[pointer]);
          const issue=errors.find(issue=>issue.pointer===pointer);
          assert.deepEqual(issue.oldValue,badAt);
          assert.deepEqual(issue.repair.operations,['replace']);
          const good=wanted.episode.moments[Number(pointer.split('/')[3])].at;
          assert.ok(issue.repair.candidateReferences.some(reference=>reference.value===good && reference.source==='episode.site.people'));
          assert.ok(dependencies.factsHash && dependencies.validatorVersion && dependencies.schemaHash);
          return {baseDraftHash,operations:[{op:'replace',path:pointer,oldValue:badAt,value:good}]};
        });
        await w.ask();
        const done=await settled(w.latest);
        assert.equal(done.stage,'published',JSON.stringify(done.attempts));
        await recorded(done.id);
        assert.equal(scenario.turns,2);
        const saved=await state(done.id), [first,repaired]=saved.attempts;
        const original=await artifact(done,first.artifact), patch=await artifact(done,repaired.patch),
          merged=await artifact(done,repaired.artifact);
        assert.deepEqual(original,oldDraft);
        assert.deepEqual(merged,wanted);
        assert.equal(repaired.artifact.parentArtifactHash,first.artifact.sha256);
        assert.equal(patch.baseDraftHash,first.artifact.sha256);
        const firstCheck=await artifact(done,first.validation), finalCheck=await artifact(done,repaired.validation);
        assert.equal(firstCheck.errors[0].pointer,pointer);
        assert.equal(finalCheck.errors.length,0);
        assert.equal((await offersFor(w.target,true))[0].contentHash,done.hash);
        await evidence('E03-'+caseId+'.json',{mode:'local_job_replay',realModelCalls:0,target:w.target,requestId:done.requestId,
          artifacts:{original:first.artifact,patch:repaired.patch,merged:repaired.artifact},original,firstCheck,patch,merged,finalCheck,
          receipt:await recorded(done.id),events:await events(done.id)});
      });
    }

    await t.test('已声明锚点补齐 local/ 后保留首稿并审读合并稿',async ()=>{
      const w=worldFixture(api), finishReview=Promise.withResolvers();
      const momentsPath='/proposal/content/episode/moments';
      const operations=['/0/at','/2/at','/2/choices/0/witness/at'].map(path=>
        ({op:'replace',path:momentsPath+path,oldValue:'clerk',value:'local/clerk'}));
      const episode=raw=>raw.proposal.content.episode;
      let original, expected, reviewed;
      const scenario=setScenario(w.target,({request,recovery})=>{
        assert.equal(recovery.repair,undefined);
        expected=wellBountyDraft(request);
        original=structuredClone(expected);
        const [offer,,claim]=episode(original).moments;
        offer.at=claim.at=claim.choices[0].witness.at='clerk';
        const world=request.activity.world;
        const normalize=(raw,context=request)=>momentTargetPatch({sha256:digest(JSON.stringify(raw))},raw,
          destinationSchema(context),context.activity.world);
        const mixed=structuredClone(original), existing=world.places[0].id;
        episode(mixed).moments[0].choices[1].witness={at:existing,text:'此处可查看记录。'};
        const normalized=normalize(mixed);
        assert.deepEqual(normalized.patch.operations,operations);
        assert.equal(episode(normalized.merged).moments[0].choices[1].witness.at,existing);
        for (const [label,alter] of [
          ['未声明的短 ID',e=>{e.moments[0].at='unknown-clerk';}],
          ['遭遇 ID',e=>{e.moments[0].at='well-slime';}],
          ['重复的短 ID',e=>{e.site.people.push(e.site.people.find(person=>person.id==='clerk'));}],
          ['自动触发节点',e=>{e.moments[1].at='clerk';}],
          ['断开的后继节点',e=>{e.moments[0].choices[0].next='missing-node';}]
        ]) {
          const rejected=structuredClone(original);
          alter(episode(rejected));
          assert.equal(normalize(rejected),undefined,label);
        }
        const collision={...world,places:[...world.places,{...world.places[0],id:'seed/other/clerk'}]};
        assert.equal(normalize(original,{...request,activity:{...request.activity,world:collision}}),undefined);
        return original;
      },{proposalEnvelope:true,async review(_signal,{prompt}) {
        reviewed=JSON.parse(prompt.split('\n\n').at(-1)).candidate;
        await finishReview.promise;
        return {issues:[]};
      }});
      try {
        await w.ask();
        const reading=await waitFor(w.latest,j=>j.productionStatus==='reviewing' && reviewed);
        assert.deepEqual(await offersFor(w.target,true),[]);
        assert.deepEqual(reviewed.episode,episode(expected));
        finishReview.resolve();
        const done=await settled(w.latest);
        assert.equal(done.stage,'published',JSON.stringify(done.attempts));
        await recorded(done.id);
        assert.equal(scenario.turns,1);
        const saved=await state(done.id), [attempt]=saved.attempts;
        assert.deepEqual(saved.attempts.map(value=>value.kind),['author']);
        assert.deepEqual(attempt.storyReview.issues,[]);
        const originalText=await readFile(path.join(dir(done.id),'attempt-'+attempt.token,'draft-1.json'),'utf8');
        assert.deepEqual(JSON.parse(originalText),original);
        assert.equal(attempt.artifact.parentArtifactHash,digest(originalText));
        assert.deepEqual(await artifact(done,attempt.patch),{baseDraftHash:digest(originalText),operations});
        assert.deepEqual(await artifact(done,attempt.artifact),expected);
        assert.equal(reading.checkpoint.draftHash,attempt.artifact.sha256);
      } finally {finishReview.resolve();}
    });

    await t.test('E03 补丁不能换掉首稿的有效目标或造出新目标',async ()=>{
      for (const mode of ['改有效目标','造不存在目标']) {
        const w=worldFixture(api);
        let oldDraft,chosen,atPath;
        setScenario(w.target,({request,recovery})=>{
          if (!oldDraft) {
            oldDraft=JSON.parse(JSON.stringify(openingDraft(request)));
            const index=oldDraft.episode.moments.findIndex(moment=>moment.on==='choice' && moment.at.startsWith('local/'));
            chosen=oldDraft.episode.moments[index];
            atPath='/episode/moments/'+index+'/at';
            if (mode==='改有效目标') oldDraft.arrival=17;
            else chosen.at='local/board-typo';
            return oldDraft;
          }
          const {baseDraftHash,allowedPatchPaths}=recovery.repair;
          assert.equal(allowedPatchPaths.includes(atPath),mode==='造不存在目标');
          return {baseDraftHash,operations:[{op:'replace',path:atPath,oldValue:chosen.at,
            value:mode==='改有效目标'?white.ivy:'local/made-up-in-patch'}]};
        });
        await w.ask();
        const done=await settled(w.latest);
        assert.equal(done.stage,'failed');
        assert.equal((await offersFor(w.target,true)).length,0);
        const saved=await state(done.id), [original,rejected]=saved.attempts;
        assert.equal(saved.production.checkpoint.artifact.sha256,original.artifact.sha256);
        assert.match(rejected.error,mode==='改有效目标'?/允许范围/:/已列出的有效目标/);
        assert.deepEqual(await artifact(done,original.artifact),oldDraft);
        await evidence('E03-'+mode+'.json',{mode:'local_job_replay',realModelCalls:0,oldDraft,
          oldArtifact:original.artifact,patch:await artifact(done,rejected.patch),validation:await artifact(done,rejected.validation),
          producedPackages:0,budget:done.budget,events:await events(done.id)});
      }
    });

    for (const [name,options,code] of [
      ['错类型',{},'invalid_type'],
      ['错引用',{badValue:'missing-shield'},'invalid_reference'],
      ['缺失',{missing:true,choiceIndex:1,proposalEnvelope:true},'missing_field'],
      ['承诺后的尾声',{ledger:true},'invalid_type']
    ]) {
      await t.test('N01 next '+name+'仅按诊断路径修复并发布一次',async t=>{
        const advance=virtualClock(t), w=worldFixture(api);
        let fixture,requested;
        const scenario=setScenario(w.target,async ({request,recovery})=>{
          if (!fixture) {
            fixture=nextRepairFixture(request,options);
            assert.equal(destinationSchema(request).safeParse(fixture.good).success,true);
            advance(2_100);
            return fixture.bad;
          }
          requested=recovery.repair;
          assert.ok(requested);
          assert.equal(recovery.fullRevision,undefined);
          const {baseDraftHash,allowedPatchPaths,errors,remainingProductionMs}=requested;
          assert.deepEqual(allowedPatchPaths,[fixture.path]);
          assert.equal(remainingProductionMs,597_900);
          const [issue]=errors;
          assert.equal(issue.code,code);
          assert.equal(issue.pointer,fixture.path);
          const oldValue=fixture.choice(fixture.bad).next;
          assert.equal(issue.oldValue,oldValue);
          assert.equal(issue.received.type,options.missing?'missing':typeof oldValue);
          const op=options.missing?'add':'replace';
          assert.deepEqual(issue.repair.operations,[op]);
          assert.deepEqual(issue.repair.candidateReferences,fixture.episode(fixture.bad).moments
            .filter((_,i)=>i!==fixture.node).map(({id})=>({value:id,source:'episode.moments'})));
          const patch={baseDraftHash,operations:[{op,path:fixture.path,value:fixture.newValue,...(!options.missing && {oldValue})}]};
          if (options.missing) {
            const transport={kind:'patch',text:JSON.stringify(patch),complete:true};
            await recovery.capture(transport);
            await recovery.capture(transport);
          }
          advance(400);
          return patch;
        },{proposalEnvelope:options.proposalEnvelope});
        await w.ask();
        const done=await settled(w.latest);
        assert.equal(done.stage,'published',JSON.stringify(done.attempts));
        const receipt=await recorded(done.id), saved=await state(done.id), [first,repaired]=saved.attempts;
        const original=await artifact(done,first.artifact), firstCheck=await artifact(done,first.validation);
        const patch=await artifact(done,repaired.patch), merged=await artifact(done,repaired.artifact);
        const finalCheck=await artifact(done,repaired.validation), lineage=await events(done.id);
        assert.equal(scenario.turns,2);
        assert.equal(repaired.kind,'repair');
        assert.equal(repaired.parentAttemptId,first.token);
        assert.equal(firstCheck.baseArtifactHash,first.artifact.sha256);
        assert.equal(patch.baseDraftHash,first.artifact.sha256);
        assert.equal(repaired.artifact.parentArtifactHash,first.artifact.sha256);
        assert.equal(finalCheck.baseArtifactHash,repaired.artifact.sha256);
        assert.equal(saved.production.checkpoint.artifact.sha256,repaired.artifact.sha256);
        assert.deepEqual(original,fixture.bad);
        assert.deepEqual(merged,fixture.good);
        assert.deepEqual(finalCheck.errors,[]);
        assert.equal(done.budget.productionBudgetUsedMs,2_500);
        assert.equal(done.budget.remainingProductionMs,597_500);
        assert.equal(receipt.contentHash,done.hash);
        assert.equal(receipt.requestId,done.requestId);
        assert.equal(receipt.unitId,done.unitId);
        assert.equal(lineage.filter(({event})=>event.kind==='staged').length,1);
        assert.ok(lineage.every(({event})=>event.requestId===done.requestId && event.unitId===done.unitId));
        const offers=await offersFor(w.target,true);
        assert.deepEqual(offers.map(offer=>offer.contentHash),[done.hash]);
        let replay;
        if (options.missing) {
          assert.equal(lineage.filter(({event})=>event.kind==='patch_saved').length,2);
          const pack=await packageAt(root,done.hash), g=w.game;
          const firstActivation=await g.activate(pack,w.persist,offers[0]);
          assert.equal(firstActivation.phase,'active');
          const {regionId,activationId}=firstActivation.ref;
          const board=g.catalog.locate(regionId.replace(/\/scene$/u,'/board')).place;
          Object.assign(g.state.player,{region:regionId,x:board.x-1,y:board.y});
          const grain=g.state.player.bag.grain;
          assert.equal((await g.perform(draft=>draft.decide(regionId,'bounty',1))).ok,true);
          const route=g.catalog.route(regionId,g.state.player,tile=>tile.x===15 && tile.y===8);
          assert.ok(route?.length>1);
          for(const tile of route) assert.ok(await g.perform(draft=>draft.step(face(draft.state.player,tile))));
          assert.equal(g.state.player.bag.grain,grain+2);
          const decision=g.state.offerDecisions[done.hash], firstReceipt=await api.confirmOffer(decision);
          const replayed=await g.activate(pack,w.persist,offers[0]);
          assert.equal(replayed.ref.activationId,activationId);
          assert.deepEqual(await api.confirmOffer(decision),firstReceipt);
          for(const tile of [route.at(-2),route.at(-1)]) assert.ok(await g.perform(draft=>draft.step(face(draft.state.player,tile))));
          assert.equal(g.state.player.bag.grain,grain+2);
          assert.equal(g.state.activePackages.filter(item=>item.contentHash===done.hash).length,1);
          assert.deepEqual(g.state.decisions[regionId],[1,0]);
          replay={activationId,grainBefore:grain,grainAfter:g.state.player.bag.grain,decision,receipt:firstReceipt};
        }
        await evidence('N01-'+name+'.json',{mode:'local_job_replay',realModelCalls:0,target:w.target,requestId:done.requestId,
          unitId:done.unitId,turns:scenario.turns,repairOfferedMs:requested.remainingProductionMs,budget:done.budget,
          artifacts:{original:first.artifact,diagnostic:first.validation,patch:repaired.patch,merged:repaired.artifact,validation:repaired.validation},
          original,firstCheck,patch,merged,finalCheck,
          publishedPackageCount:offers.length,receipt,replay,events:lineage});
      });
    }

    await t.test('S-02 返工指出多个成环选项，保留无关连边并复验整稿',async ()=>{
      const w=worldFixture(api);
      const base='/proposal/content/episode/moments';
      const returnToBoard=base+'/3/choices/0/next';
      const repeatCrossing=base+'/2/choices/0/next';
      const openBridge=base+'/0/choices/1/next';
      let original,expected;
      const scenario=setScenario(w.target,({request,recovery})=>{
        if (!original) {
          expected=nextRepairFixture(request,{proposalEnvelope:true,ledger:true}).good;
          original=structuredClone(expected);
          original.proposal.content.episode.moments[3].choices[0].next='bounty';
          original.proposal.content.episode.moments[2].choices[0].next='walk-bridge';
          return original;
        }
        const {baseDraftHash,allowedPatchPaths,errors}=recovery.repair;
        assert.equal(baseDraftHash,digest(JSON.stringify(original)));
        assert.deepEqual(errors.find(issue=>issue.pointer===returnToBoard).cycle,['ledger','bounty','shield','ledger']);
        assert.deepEqual(errors.find(issue=>issue.pointer===repeatCrossing).cycle,['walk-bridge','walk-bridge']);
        assert.ok(errors.every(issue=>issue.code==='cyclic_next'));
        assert.ok(allowedPatchPaths.includes(returnToBoard) && allowedPatchPaths.includes(repeatCrossing));
        assert.ok(!allowedPatchPaths.includes(openBridge));
        assert.throws(()=>applyDraftPatch({sha256:baseDraftHash},original,{baseDraftHash,operations:[
          {op:'replace',path:openBridge,oldValue:'walk-bridge',value:null}
        ]},[...allowedPatchPaths,openBridge],errors),/没有获得修稿许可/);
        return {baseDraftHash,operations:[
          {op:'replace',path:returnToBoard,oldValue:'bounty',value:null},
          {op:'replace',path:repeatCrossing,oldValue:'walk-bridge',value:null}
        ]};
      },{proposalEnvelope:true});
      await w.ask();
      const done=await settled(w.latest);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      await recorded(done.id);
      assert.equal(scenario.turns,2);
      const saved=await state(done.id), [first,repaired]=saved.attempts;
      assert.deepEqual(await artifact(done,first.artifact),original);
      assert.deepEqual(await artifact(done,repaired.artifact),expected);
      assert.deepEqual((await offersFor(w.target,true)).map(offer=>offer.contentHash),[done.hash]);
    });

    for (const [name,options,change,reason,graphRejected=false] of [
      ['偷换有效连边',{},(patch,op)=>patch.operations.push({...op,path:'/episode/moments/0/choices/1/next',oldValue:'walk-bridge'}),/允许范围/u],
      ['引入未声明节点',{},(_patch,op)=>{op.value='not-declared';},/已列出的有效目标/u],
      ['形成环',{ledger:true},(_patch,op)=>{op.value='bounty';},/选择不能循环结算/u,true],
      ['必要节点不可达',{ledger:true},(_patch,op)=>{op.value='walk-bridge';},/从开头走不到 ledger/u,true],
      ['用空值跳过承诺',{},(_patch,op)=>{op.value=null;},/已列出的有效目标/u],
      ['直接删承诺结尾',{},(patch,op,fixture)=>patch.operations.push({op:'remove',path:'/episode/moments/1/choices/0/next',
        oldValue:fixture.episode(fixture.bad).moments[1].choices[0].next}),/允许范围/u],
      ['旧值不符',{},(_patch,op)=>{op.oldValue=18;},/旧值与原稿不符/u],
      ['缺失状态不符',{missing:true},(_patch,op)=>{op.oldValue=null;},/原稿的缺失状态/u],
      ['哈希不符',{},patch=>{patch.baseDraftHash='0'.repeat(64);},/对应另一份原稿/u]
    ]) {
      await t.test('N02 拒绝'+name+'并保留原稿',async ()=>{
        const w=worldFixture(api);
        let fixture,offered;
        const scenario=setScenario(w.target,({request,recovery})=>{
          if (!fixture) {
            fixture=nextRepairFixture(request,options);
            return fixture.bad;
          }
          offered=recovery.repair;
          assert.ok(offered);
          assert.deepEqual(offered.allowedPatchPaths,[fixture.path]);
          const operation={op:options.missing?'add':'replace',path:fixture.path,value:fixture.newValue,
            ...(!options.missing && {oldValue:fixture.choice(fixture.bad).next})};
          const patch={baseDraftHash:offered.baseDraftHash,operations:[operation]};
          change(patch,operation,fixture);
          return patch;
        });
        await w.ask();
        const done=await settled(w.latest);
        assert.equal(done.stage,'failed',JSON.stringify(done.attempts));
        assert.equal(scenario.turns,2);
        const saved=await state(done.id), [first,rejected]=saved.attempts;
        assert.equal(rejected.kind,'repair');
        assert.match(rejected.error,reason);
        const original=await artifact(done,first.artifact), patch=await artifact(done,rejected.patch);
        const firstCheck=await artifact(done,first.validation), validation=await artifact(done,rejected.validation);
        assert.deepEqual(original,fixture.bad);
        assert.equal(saved.production.checkpoint.artifact.sha256,first.artifact.sha256);
        assert.equal(validation.baseArtifactHash,first.artifact.sha256);
        assert.equal(validation.repairRejected,true);
        assert.equal(validation.errors.length,1);
        assert.equal(validation.errors[0].pointer,name==='必要节点不可达'?'/episode/moments/3':patch.operations.at(-1).path);
        assert.match(validation.errors[0].message,reason);
        let merged;
        if (graphRejected) {
          assert.equal(validation.mergedArtifactHash,rejected.artifact.sha256);
          merged=await artifact(done,rejected.artifact);
          assert.equal(fixture.choice(merged).next,patch.operations[0].value);
          assert.deepEqual(fixture.episode(merged).playContract,fixture.episode(original).playContract);
          assert.equal(saved.production.checkpoint.pendingRepair.mergedArtifact,undefined);
        } else assert.equal(rejected.artifact,undefined);
        const offers=await offersFor(w.target,true), lineage=await events(done.id);
        assert.deepEqual(offers,[]);
        assert.ok(lineage.some(({event})=>event.kind==='patch_saved' && event.artifactHash===rejected.patch.sha256));
        assert.equal(lineage.some(({event})=>event.kind==='staged'),false);
        await assert.rejects(json(path.join(dir(done.id),'package-receipt.json')),{code:'ENOENT'});
        await evidence('N02-'+name+'.json',{mode:'local_job_replay',realModelCalls:0,target:w.target,requestId:done.requestId,
          unitId:done.unitId,turns:scenario.turns,allowedPatchPaths:offered.allowedPatchPaths,budget:done.budget,
          artifacts:{original:first.artifact,diagnostic:first.validation,patch:rejected.patch,merged:rejected.artifact,validation:rejected.validation},
          original,firstCheck,patch,merged,validation,
          publishedPackageCount:offers.length,events:lineage});
      });
    }

    await t.test('N02 完整修订不能借清理多余字段偷换有效 next',async ()=>{
      const w=worldFixture(api);
      let original,attempted;
      const scenario=setScenario(w.target,({request,recovery})=>{
        if (!original) {
          original={...openingDraft(request),extra:{note:'多余的字段'}};
          return original;
        }
        assert.ok(recovery.fullRevision);
        assert.deepEqual(recovery.fullRevision.allowedPatchPaths,[]);
        attempted=structuredClone(original);
        delete attempted.extra;
        attempted.episode.moments[0].choices[0].next='walk-bridge';
        assert.equal(destinationSchema(request).safeParse(attempted).success,true);
        return attempted;
      });
      await w.ask();
      const done=await settled(w.latest);
      assert.equal(done.stage,'failed',JSON.stringify(done.attempts));
      assert.equal(scenario.turns,2);
      const saved=await state(done.id), [first,rejected]=saved.attempts;
      const validation=await artifact(done,rejected.validation), firstCheck=await artifact(done,first.validation);
      assert.equal(firstCheck.errors[0].pointer,'/extra');
      assert.equal(validation.errors[0].pointer,'/episode/moments/0/choices/0/next');
      assert.match(validation.errors[0].message,/完整修订改动了原稿中的剧情连边/u);
      assert.equal(saved.production.checkpoint.artifact.sha256,first.artifact.sha256);
      assert.deepEqual(await artifact(done,rejected.artifact),JSON.parse(JSON.stringify(attempted)));
      const offers=await offersFor(w.target,true), lineage=await events(done.id);
      assert.deepEqual(offers,[]);
      assert.equal(lineage.some(({event})=>event.kind==='staged'),false);
      await assert.rejects(json(path.join(dir(done.id),'package-receipt.json')),{code:'ENOENT'});
      await evidence('N02-完整修订偷换连边.json',{mode:'local_job_replay',realModelCalls:0,target:w.target,requestId:done.requestId,
        unitId:done.unitId,turns:scenario.turns,budget:done.budget,
        artifacts:{original:first.artifact,diagnostic:first.validation,revision:rejected.artifact,validation:rejected.validation},
        original,firstCheck,attempted,validation,publishedPackageCount:offers.length,events:lineage});
    });

    await t.test('玩家重试可沿用原稿与剩余调用修补被拒的连边',async ()=>{
      const w=worldFixture(api);
      let fixture;
      const scenario=setScenario(w.target,({request,recovery})=>{
        if (!fixture) {
          fixture=nextRepairFixture(request);
          return fixture.bad;
        }
        const {baseDraftHash,allowedPatchPaths}=recovery.repair;
        assert.equal(baseDraftHash,digest(JSON.stringify(fixture.bad)));
        assert.deepEqual(allowedPatchPaths,[fixture.path]);
        return {baseDraftHash,operations:[{op:'replace',path:fixture.path,oldValue:17,
          value:scenario.turns===2?'unknown':fixture.newValue}]};
      });
      await w.ask();
      const failed=await settled(w.latest);
      assert.equal(failed.stage,'failed');
      assert.equal(scenario.turns,2);
      assert.deepEqual(await offersFor(w.target,true),[]);
      await w.pulse(api,{retryId:failed.id,buildId:'updated-test-build'});
      const done=await waitFor(w.latest,job=>job.id!==failed.id && terminal.has(job.stage));
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      assert.equal(scenario.turns,3);
      assert.equal(done.requestId,failed.requestId);
      assert.equal(done.unitId,failed.unitId);
      assert.equal(done.budget.approvedProductionLimitMs,failed.budget.approvedProductionLimitMs);
      assert.equal(done.attempts.at(-1).repairAllowance,'player_retry');
      assert.deepEqual(done.attempts.at(-1).providerCalls.map(call=>call.phase),['repairing','reviewing']);
      await recorded(done.id);
    });

    await t.test('N02 取消后收到合法修稿也不能投递旧任务',async ()=>{
      const w=worldFixture(api), release=Promise.withResolvers();
      let fixture,latePatch;
      const scenario=setScenario(w.target,async ({request,recovery})=>{
        if (!fixture) {
          fixture=nextRepairFixture(request);
          return fixture.bad;
        }
        latePatch={baseDraftHash:recovery.repair.baseDraftHash,operations:[{op:'replace',path:fixture.path,
          oldValue:fixture.choice(fixture.bad).next,value:fixture.newValue}]};
        await release.promise;
        await recovery.capture({kind:'patch',text:JSON.stringify(latePatch),complete:true});
        return latePatch;
      });
      try {
        await w.ask();
        const active=await waitFor(w.latest,j=>latePatch || terminal.has(j.stage));
        assert.ok(latePatch,JSON.stringify(active.attempts));
        const stopped=await api.cancelJourney({...w.target,jobId:active.id});
        assert.equal(stopped.stage,'cancelled');
        assert.equal(stopped.cancelState,'confirmed_stopped');
        release.resolve();
        let lineage=await events(active.id);
        for(let i=0;i<100 && !lineage.some(({event})=>event.kind==='late_artifact_ignored');i++) {
          await delay(10);
          lineage=await events(active.id);
        }
        assert.equal(scenario.turns,2);
        const late=lineage.filter(({event})=>event.kind==='late_artifact_ignored');
        assert.equal(late.length,1);
        assert.equal(late[0].event.artifactKind,'patch');
        assert.equal(lineage.some(({event})=>['patch_saved','staged'].includes(event.kind)),false);
        const saved=await state(active.id), [first]=saved.attempts, offers=await offersFor(w.target,true);
        assert.equal(saved.production.checkpoint.artifact.sha256,latePatch.baseDraftHash);
        assert.deepEqual(offers,[]);
        await assert.rejects(json(path.join(dir(active.id),'package-receipt.json')),{code:'ENOENT'});
        await evidence('N02-取消后迟到补丁.json',{mode:'local_job_replay',realModelCalls:0,target:w.target,requestId:active.requestId,
          unitId:active.unitId,turns:scenario.turns,stage:stopped.stage,cancelState:stopped.cancelState,budget:stopped.budget,
          artifacts:{original:first.artifact,diagnostic:first.validation},original:await artifact(active,first.artifact),
          firstCheck:await artifact(active,first.validation),latePatch,publishedPackageCount:offers.length,events:lineage});
      } finally {release.resolve();}
    });

    await t.test('E07 审读等授权、恢复与结束共享制作进度',async ()=>{
      const w=worldFixture(api), allow=Promise.withResolvers(), finish=Promise.withResolvers();
      const {authorTransportWriter}=await import('../src/server/author-writer.mjs');
      const config={route:'codex',providerId:'openai',model:'local-review-model',preference:'balanced',
        profiles:[{route:'codex',providerId:'openai',model:'local-review-model',phase:'review',effort:'low'}]};
      const wire=[];
      const transport={details:{models:[{id:'local-review-model',supportedEfforts:['low','high'],defaultEffort:'high'}]},
        async run({phase,effort,report}) {
          wire.push({phase,effort});
          report({authorEvent:'waiting_approval'});
          await allow.promise;
          report({authorEvent:'accepted',sessionId:'fixture-review',providerTurnId:'fixture-review-1',turnStarted:Date.now(),
            effortApplied:effort,effortConfirmed:effort});
          await finish.promise;
          return {text:'{"issues":[]}'};
        }};
      const writer=authorTransportWriter(config,transport,{async start(info){return info;},async finish(){}});
      setScenario(w.target,({request})=>openingDraft(request),{
        review:(signal,{dir,shape,prompt,progress,options})=>writer.draft(dir,shape,prompt,signal,progress,options)
      });
      try {
        await w.ask();
        const blocked=await waitFor(w.latest,j=>j.productionStatus==='waiting_approval');
        const waitingView=productionReadout(blocked,true,false);
        assert.match(waitingView.title,/审读.*等候授权/);
        assert.equal(waitingView.percent,80);
        assert.equal(blocked.runIdentity.phase,'review');
        assert.equal(blocked.runIdentity.effortRequested,'low');
        assert.equal(blocked.runIdentity.effortApplied,null);
        assert.equal(blocked.runIdentity.effortConfirmed,null);
        allow.resolve();
        const continued=await waitFor(w.latest,j=>j.productionStatus==='reviewing' && j.runIdentity?.effortApplied==='low');
        assert.deepEqual(wire,[{phase:'review',effort:'low'}]);
        assert.equal(continued.runIdentity.effortConfirmed,'low');
        assert.equal(continued.checkpoint.draftHash,blocked.checkpoint.draftHash);
        assert.match(productionReadout(continued,true,false).title,/审读任务和对白/);
        finish.resolve();
        const done=await settled(w.latest);
        assert.equal(done.stage,'published',JSON.stringify(done.attempts));
        await recorded(done.id);
        const final=await state(done.id), stages=(await events(done.id)).filter(row=>row.event.phase==='reviewing' || row.event.id==='review');
        assert.ok(stages.some(row=>row.event.status==='waiting_approval'));
        assert.equal(final.attempts[0].storyReview.runIdentity.effortApplied,'low');
        assert.equal(final.attempts[0].storyReview.providerTurnId,'fixture-review-1');
        assert.equal(final.production.checkpoint.artifact.sha256,blocked.checkpoint.draftHash);
        await evidence('E07-审读授权.json',{mode:'local_job_replay',realModelCalls:0,wire,waitingView,
          blocked:{identity:blocked.runIdentity,draft:blocked.checkpoint,transportAt:blocked.lastTransportEventAt},
          continued:{identity:continued.runIdentity,draft:continued.checkpoint,activeAt:continued.lastAuthorActivityAt},
          review:final.attempts[0].storyReview,events:stages,receipt:await recorded(done.id)});
      } finally {allow.resolve();finish.resolve();writer.close();}
    });

    await t.test('N02/N06 原稿只修节点字段，地图在关口外等待时结清制作预算',async t=>{
      const advance=virtualClock(t), w=worldFixture(api), first=Promise.withResolvers();
      let expected;
      setScenario(w.target,async ({request})=>{
        expected=openingDraft(request);
        await first.promise;
        const invalid=structuredClone(expected);
        const node=invalid.episode.moments.find(m=>m.on==='choice');
        node.site=node.at;
        delete node.at;
        return invalid;
      });
      await w.ask();
      const active=await waitFor(w.latest,j=>j.productionStatus==='authoring');
      advance(310_000);
      assert.equal(w.latest().budget.softExceeded,true);
      assert.equal(w.latest().verifiedCompletionPercent,10);
      await w.pulse();
      first.resolve();
      const done=await settled(w.latest);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      await recorded(done.id);
      const saved=await state(done.id), attempt=saved.attempts[0];
      const lineage=await events(done.id);
      assert.equal(lineage.filter(event=>event.event.kind==='soft_limit').length,1);
      assert.equal(lineage.filter(event=>event.event.kind==='local_repair').length,1);
      assert.equal(lineage.every((event,index)=>index===0 || event.generationSeq>lineage[index-1].generationSeq),true);
      const originalEvent=lineage.find(event=>event.event.kind==='draft_saved').event;
      const original=path.join(dir(done.id),'attempt-'+attempt.token,'draft-1.json');
      const originalText=await readFile(original,'utf8');
      const originalJSON=JSON.parse(originalText);
      const patch=await artifact(done,attempt.patch), merged=await artifact(done,attempt.artifact);
      assert.equal(digest(originalText),originalEvent.artifactHash);
      assert.equal(patch.baseDraftHash,originalEvent.artifactHash);
      assert.equal(attempt.artifact.parentArtifactHash,originalEvent.artifactHash);
      assert.deepEqual(merged,JSON.parse(JSON.stringify(expected)));
      assert.deepEqual(merged.episode.site,originalJSON.episode.site);
      assert.ok(merged.episode.moments.some(moment=>moment.at==='site'));
      assert.equal(done.id,active.id);
      assert.equal(done.verifiedCompletionPercent,100);
      assert.equal(done.budget.productionBudgetUsedMs,310_000);
      const [offer]=await offersFor(w.target,true);
      const descriptor=await readFile(path.join(root,'packages',done.hash,'descriptor.json'));
      await api.journeyEvent({target:w.target,kind:'ready',detail:done.hash,eventId:crypto.randomUUID(),at:Date.now()});
      assert.equal(w.latest().entryState,'blocked_by_gameplay');
      advance(900_000);
      assert.equal(w.latest().stage,'published');
      assert.equal(w.latest().budget.productionBudgetUsedMs,310_000);
      assert.deepEqual(await readFile(path.join(root,'packages',done.hash,'descriptor.json')),descriptor);
      assert.equal((await offersFor(w.target,true)).length,1);
      assert.equal(scenarios.get(w.target.worldId).turns,1);
      assert.equal((await w.game.activate(await packageAt(root,done.hash),w.persist,offer)).phase,'active');
      await api.confirmOffer(w.game.state.offerDecisions[done.hash]);
      await w.pulse(api,{separateActions:true});
      assert.equal(w.latest().entryState,'blocked_by_gameplay');
      // Start from a controlled last-hit combat fixture, then let the normal
      // attack, world event, and passage code prove the gate handoff.
      const g=w.game, whiteState=g.state.whitebriar;
      Object.assign(g.state.player,{region:white.pass});
      const warden=whiteBattle(g.state).foes.find(foe=>foe.id===white.warden);
      Object.assign(g.state.player,{x:warden.x-1,y:warden.y});
      whiteState.sword=true;
      Object.assign(whiteState.boss,{hp:2,pose:'stunned',struck:false});
      assert.equal((await g.perform(draft=>draft.attack(white.warden))).ok,true);
      assert.ok(g.state.whitebriar.victory);
      await w.pulse(api,{separateActions:true});
      assert.equal(w.latest().entryState,'ready');
      const gate=g.catalog.locate(white.gate).place;
      const route=g.catalog.route(white.pass,g.state.player,tile=>distance(tile,gate)===1);
      assert.ok(route);
      for(const tile of route) assert.ok(await g.perform(draft=>draft.step(face(draft.state.player,tile))));
      const region=g.state.activePackages.find(pack=>pack.contentHash===done.hash).regionId;
      const entryEventId=g.state.branchId+':'+(g.state.eventSeq+1);
      assert.ok((await g.perform(draft=>draft.takePassage(region))).ok);
      const receipt=await w.pulse(api,{separateActions:true});
      const observedEntry=w.latest();
      assert.equal(observedEntry.entryState,'active',JSON.stringify({receipt,region,actualRegion:g.state.player.region,
        recent:g.state.history.slice(-5),installed:(await state(done.id)).installedRegion,entry:observedEntry.times}));
      assert.equal((await state(done.id)).entryEventId,entryEventId);
      const trace={base:originalEvent.artifactHash,patch:attempt.patch.sha256,merged:attempt.artifact.sha256,
        stagedHash:done.hash,chargedMs:done.budget.productionBudgetUsedMs,gateWaitMs:900_000,
        stagedAt:done.times.published,actuallyPlayableAt:w.latest().times.actuallyPlayable,
        enteredAt:w.latest().times.entered,authorTurns:scenarios.get(w.target.worldId).turns,
        gateVictoryEvent:g.state.whitebriar.victory,activationId:g.state.activePackages.find(pack=>pack.contentHash===done.hash).activationId};
      assert.equal(trace.actuallyPlayableAt-done.times.published,900_000);
      await evidence('N02-原稿.json',originalText);
      await evidence('N02-补丁.json',await readFile(path.join(dir(done.id),attempt.patch.path),'utf8'));
      await evidence('N02-合并稿.json',await readFile(path.join(dir(done.id),attempt.artifact.path),'utf8'));
      const attemptDir=path.dirname(original);
      for(const file of (await readdir(attemptDir)).filter(name=>name.startsWith('validation-'))) {
        const validation=await json(path.join(attemptDir,file));
        await evidence(validation.errors.length?'N02-首稿校验.json':'N02-复验.json',validation);
      }
      await evidence('N02-N06-发布时钟.json',trace);
      t.diagnostic(JSON.stringify(trace));

      const clerk=region.replace(/\/scene$/,'/clerk');
      const board=g.catalog.locate(region.replace(/\/scene$/,'/board')).place;
      for(const tile of g.catalog.route(region,g.state.player,tile=>distance(tile,board)===1))
        assert.ok(await g.perform(draft=>draft.step(face(draft.state.player,tile))));
      let acceptedChoice;
      setScenario(w.target,({request})=>{
        acceptedChoice=request.activity.causalEvents.find(event=>event.eventId===request.triggerEventId);
        return earlyFollowup(request,clerk,'东货桥的卸货记录','泰丝想核对东岸卸货牌上的旧车号。',
          '泰丝记下旧车号。桥还是要亲自走一遍，木板是否稳当尚待试验。');
      });
      assert.ok((await g.perform(draft=>draft.decide(region,'bounty',1))).ok);
      await w.pulse();
      const followup=await waitFor(w.latest,j=>j.id!==done.id && terminal.has(j.stage));
      assert.equal(followup.stage,'published',JSON.stringify(followup.attempts));
      assert.equal(acceptedChoice.kind,'choice_committed');
      assert.equal(acceptedChoice.payload.terminal,false);
      assert.ok(followup.deliveredCauseIds.includes(acceptedChoice.eventId));
      assert.equal(g.state.decisions[region].length,1);
      await evidence('F2-现场选项.json',{trigger:acceptedChoice,jobId:followup.id,contentHash:followup.hash,
        causeIds:followup.deliveredCauseIds,currentStage:g.state.decisions[region]});
    });

    await t.test('F2 已接受委托、刚查到线索可在当前行动未完成时触发不同后续',async t=>{
      virtualClock(t);
      const verified=[];
      for (const kind of ['quest_transition','clue_found']) {
        const initial=newWorld('test'), w=worldFixture(api,initial);
        const elder=w.game.catalog.locate(river.elder);
        const clue=Object.values(w.game.catalog.all).flatMap(region=>region.places.map(place=>({region,place})))
          .find(entry=>entry.place.kind==='chest');
        const target=kind==='quest_transition'?elder:clue;
        Object.assign(w.game.state.player,{region:target.region.id,x:target.place.x-1,y:target.place.y});
        let trigger;
        setScenario(w.target,({request})=>{
          trigger=request.activity.causalEvents.find(event=>event.eventId===request.triggerEventId);
          return kind==='quest_transition' ? earlyFollowup(request,elder.place.id,'收麦前确认存粮',
            '桑婆婆想先清点仓里已有的口粮。','桑婆婆把已存的粮写在账上，等你带回还缺的三份。') :
            earlyFollowup(request,elder.place.id,'旧木箱的来路','桑婆婆想看看你在林里打开的是谁留下的箱子。',
              '桑婆婆记下箱子的位置，箱子原来属于谁还没有查清。');
        });
        const action=await w.game.perform(draft=>kind==='quest_transition'?draft.accept():draft.interact(target.place.id));
        assert.equal(action.ok,true,action.text);
        await w.pulse();
        const job=await settled(w.latest);
        assert.equal(job.stage,'published',JSON.stringify(job.attempts));
        assert.equal(trigger.kind,kind);
        assert.ok(job.deliveredCauseIds.includes(trigger.eventId));
        if(kind==='quest_transition') {
          assert.equal(trigger.payload.stage,'accepted');
          assert.equal(w.game.state.quest.stage,'active');
        }
        verified.push({trigger,jobId:job.id,contentHash:job.hash,causeIds:job.deliveredCauseIds});
      }
      assert.notEqual(verified[0].contentHash,verified[1].contentHash);
      await evidence('F2-委托和线索.json',verified);
    });

    await t.test('N03 只交公开的半稿时不能发布，文案修补仅替换审读指明的文字',async t=>{
      virtualClock(t);
      const partialTarget={worldId:crypto.randomUUID(),branchId:crypto.randomUUID()};
      const held=Promise.withResolvers();
      setScenario(partialTarget,async ({signal,recovery})=>{
        await recovery.capture({kind:'partial',text:'{"name":"还未完成',complete:false});
        held.resolve();
        return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
      });
      const begun=await api.startJourney({target:partialTarget,intent:'查查船票。',donated:0,quest:'available'},'test');
      await held.promise;
      const paused=await api.pauseJourney({...partialTarget,jobId:begun.id});
      assert.equal(paused.stage,'suspended');
      assert.equal(paused.checkpoint.partial,true);
      assert.equal(paused.checkpoint.draftHash,null);
      assert.deepEqual(await offersFor(partialTarget),[]);
      const retained=(await state(begun.id)).production.checkpoint.partialArtifact;
      assert.equal(retained.complete,false);
      await evidence('E03-保留半稿.json',{mode:'local_job_replay',realModelCalls:0,jobId:begun.id,artifact:retained,
        raw:await readFile(path.join(dir(begun.id),retained.path),'utf8'),publishedPackages:0,budget:paused.budget,events:await events(begun.id)});

      const w=worldFixture(api);
      let reads=0,original;
      setScenario(w.target,({request,textRepair})=>{
        if(textRepair) {
          assert.deepEqual(textRepair.paths,['arrival']);
          return {...textRepair.draft,arrival:'泰丝在公会门口等你。'};
        }
        original=openingDraft(request);
        return original;
      },{review:()=>++reads===1?{issues:[{kind:'language',path:'arrival',quote:original.arrival,fix:'写清门口等你的人。'}]}:{issues:[]}});
      await w.ask();
      const done=await settled(w.latest);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      await recorded(done.id);
      const saved=await state(done.id), revised=saved.attempts[1];
      assert.deepEqual(await artifact(done,revised.patch),{arrival:'泰丝在公会门口等你。'});
      assert.deepEqual(await artifact(done,revised.artifact),{...JSON.parse(JSON.stringify(original)),arrival:'泰丝在公会门口等你。'});
      const base={sha256:'a'.repeat(64)},patch={baseDraftHash:'b'.repeat(64),operations:[{op:'replace',path:'/reward',oldValue:2,value:4}]};
      assert.throws(()=>applyDraftPatch(base,{reward:2},patch,['/reward']),/另一份原稿/);
      assert.throws(()=>applyDraftPatch(base,{reward:2},{...patch,baseDraftHash:base.sha256},['/arrival']),/范围以外/);
      assert.throws(()=>applyDraftPatch(base,{},{baseDraftHash:base.sha256,operations:[
        {op:'add',path:'/arrival',oldValue:null,value:'泰丝在门口。'}]},['/arrival']),/缺失状态/);
      assert.throws(()=>applyDraftPatch(base,{}, {baseDraftHash:base.sha256,operations:[{op:'add',path:'/__proto__/poison',value:true}]},['/__proto__/poison']),/路径无效/);
    });

    await t.test('同一已审读候选可同步更正现场、证言和证据的文字，再审后才发布',async ()=>{
      for(const mode of ['accepted','link-change','review-rejected']) {
        const w=worldFixture(api);
        const quote='路牌右边的界石清楚可见。';
        const changes=['episode.site.people[0].text','episode.changes[0].text',
          'episode.moments[0].text','episode.moments[0].choices[0].witness.text'];
        let original, revised, reads=0;
        const findings=[{nodeId:'check',kind:'consequence',quote,fix:'地图只有路牌。核对牌面文字，同时改正现场说明和现场结果。'}];
        const scenario=setScenario(w.target,({request,recovery})=>{
          if(!original) {
            const eventId=request.triggerEventId;
            original={proposal:{kind:'episode',causes:[eventId],reads:[],content:{
              name:'关外的路牌',english:'The Crossroads Sign',arrival:'出关后可以查路牌。',basisIndex:0,
              possibility:'找路牌核对西岔的方向。',episode:{anchor:white.gate,route:null,choiceContract:'choice-actions/v1',
                site:{width:16,height:12,ground:'g',open:true,passage:'去关外看路牌',patches:[],props:[],people:[
                  {id:'sign',name:'路牌',role:'sign',text:'界石就在牌子右边。',x:8,y:7}]},
                changes:[{kind:'evidence',key:'marker-read',at:'local/sign',node:'check',option:0,text:'亲自核对了界石的位置。'}],
                moments:[{id:'check',at:'local/sign',on:'choice',tile:null,text:quote,choices:[{
                  label:'核对路标',outcome:'你记下了西岔的方向。',next:null,action:{kind:'observe'},visitor:null,
                  witness:{at:'local/sign',text:'你在路牌旁查到了界石。'},open:false,pay:null,gain:null,land:null
                }]}],playContract:{purpose:'discovery',localGoal:'查看路牌。',factsUsed:[],intentEventRefs:[eventId],promises:[],
                  chapterEnds:[{nodeId:'check',choiceIndex:0,state:'completed',nextGoals:[]}]}}
            }}};
            return original;
          }
          const repair=recovery.fullRevision;
          assert.equal(repair.baseDraftHash,digest(JSON.stringify(original)));
          assert.ok(changes.every(field=>repair.reviewedCopyPaths.includes(field)));
          revised=structuredClone(original);
          const episode=revised.proposal.content.episode;
          episode.site.people[0].text='牌上写着西岔通向渡口。';
          episode.moments[0].text='你看见牌上的西箭头。';
          episode.moments[0].choices[0].witness.text='你抄下了西箭头旁的地名。';
          episode.changes[0].text='路牌的西箭头旁写着渡口。';
          if(mode==='link-change') episode.moments[0].choices[0].next='check';
          return revised;
        },{proposalEnvelope:true,structuredChoices:true,review:()=>{
          reads++;
          if(reads===1) return {issues:findings};
          if(mode==='review-rejected') return {issues:[{nodeId:'check',kind:'meaning',
            quote:'你看见牌上的西箭头。',fix:'指出箭头旁写了什么。'}]};
          return {issues:[]};
        }});
        await w.ask();
        const done=await settled(w.latest);
        assert.equal(scenario.turns,2);
        const saved=await state(done.id);
        const [first,second]=saved.attempts;
        assert.deepEqual(await artifact(done,first.artifact),original);
        assert.deepEqual(first.storyReview.issues,findings);
        assert.deepEqual(await artifact(done,second.artifact),revised);
        assert.equal(reads,mode==='link-change'?1:2);
        const accepted=(await events(done.id)).find(({event})=>event.kind==='revision_accepted');
        assert.deepEqual(accepted?.event.reviewedCopyFields,mode==='link-change'?undefined:changes);
        if(mode==='accepted') {
          assert.equal(done.stage,'published',JSON.stringify(done.attempts));
          assert.deepEqual(second.storyReview.issues,[]);
          assert.deepEqual((await offersFor(w.target,true)).map(offer=>offer.contentHash),[done.hash]);
        } else {
          assert.equal(done.stage,'failed',JSON.stringify(done.attempts));
          assert.deepEqual(await offersFor(w.target,true),[]);
          if(mode==='link-change') {
            assert.match(second.error,/只能同步本稿的正文/);
            assert.equal(saved.production.checkpoint.artifact.sha256,first.artifact.sha256);
          }
        }
      }
    });

    await t.test('结构补丁后的混合审读意见只修原有文字，玩家重试才可使用额外复审',async ()=>{
      const w=worldFixture(api);
      const pointers=['/proposal/content/episode/changes/0/text','/proposal/content/episode/moments/0/text'];
      const targetPath='/proposal/content/episode/moments/0/at';
      const findings=[{path:'episode.changes[0].text',kind:'consequence',quote:'核对了界石的位置',fix:'记下路牌写的是渡口。'},
        {path:'episode.moments[0].text',kind:'meaning',quote:'右边的界石',fix:'现场只有路牌，改为描写牌上的箭头。'}];
      const replacements=['西岔路牌上写着渡口。','西边的箭头旁写着渡口。'];
      let original,reads=0;
      const scenario=setScenario(w.target,({request,recovery})=>{
        if (!original) {
          const eventId=request.triggerEventId;
          const content=earlyFollowup(request,white.gate,'关外的路牌','路牌右边的界石清楚可见。','你记下了西岔的方向。');
          const episode=content.episode, node=episode.moments[0], choice=node.choices[0];
          episode.choiceContract='choice-actions/v1';
          episode.site={width:16,height:12,ground:'g',open:true,passage:'去关外看路牌',patches:[],props:[],
            people:[{id:'sign',name:'路牌',role:'sign',text:'路牌立在西岔路口。',x:8,y:7}]};
          episode.changes=[{kind:'evidence',key:'marker-read',at:'local/sign',node:'check',option:0,text:'亲自核对了界石的位置。'}];
          episode.playContract={purpose:'discovery',localGoal:'查看路牌。',factsUsed:[],intentEventRefs:[eventId],promises:[],
            chapterEnds:[{nodeId:'check',choiceIndex:0,state:'completed',nextGoals:[]}]};
          node.at=17;
          choice.action={kind:'observe'};
          choice.witness.at='local/sign';
          original={proposal:{kind:'episode',causes:[eventId],reads:[],content}};
          return original;
        }
        const {baseDraftHash,allowedPatchPaths,requiredPatchPaths,relatedText,errors,draft}=recovery.repair;
        if (scenario.turns===2) {
          assert.deepEqual(allowedPatchPaths,[targetPath]);
          return {baseDraftHash,operations:[{op:'replace',path:targetPath,oldValue:17,value:'local/sign'}]};
        }
        assert.equal(draft,undefined);
        assert.deepEqual(requiredPatchPaths,pointers);
        assert.ok(pointers.every(pointer=>allowedPatchPaths.includes(pointer)));
        assert.ok(relatedText.every(({pointer})=>!pointer.endsWith('/at') && !pointer.endsWith('/next')));
        return {baseDraftHash,operations:errors.map((issue,index)=>({op:'replace',path:issue.pointer,
          oldValue:issue.oldValue,value:replacements[index]}))};
      },{proposalEnvelope:true,structuredChoices:true,review:()=>({issues:++reads===1?findings:[]})});

      await w.ask();
      const failed=await settled(w.latest);
      assert.equal(failed.stage,'failed');
      assert.equal(reads,1);
      assert.equal(scenario.turns,2);
      assert.deepEqual(await offersFor(w.target,true),[]);
      await w.pulse();
      assert.equal(w.latest().id,failed.id);
      await w.pulse(api,{retryId:failed.id,buildId:'updated-test-build'});
      const done=await waitFor(w.latest,job=>job.id!==failed.id && terminal.has(job.stage));
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      assert.equal(reads,2);
      assert.equal(scenario.turns,3);
      assert.equal(done.requestId,failed.requestId);
      assert.equal(done.attempts.at(-1).repairAllowance,'review_copy_retry');
      assert.deepEqual(done.attempts.at(-1).providerCalls.map(call=>call.phase),['repairing','reviewing']);
      await recorded(done.id);
      const result=await artifact(done,done.attempts.at(-1).artifact);
      const expected=structuredClone(original).proposal.content.episode;
      expected.moments[0].at='local/sign';
      expected.changes[0].text=replacements[0];
      expected.moments[0].text=replacements[1];
      assert.deepEqual(result.proposal.content.episode,expected);
    });

    await t.test('N04/N09 两种规模软提醒不停，硬截止和取消确认拒绝迟到稿',async t=>{
      const advance=virtualClock(t);
      const evidenceCases=[];
      const direct=(target,profile)=>api.startJourney({target,intent:'问船工何时出发。',donated:0,quest:'available',profile},'test');
      for(const [profile,soft,hard] of [['standard',240_000,600_000],['large',480_000,1_200_000]]) {
        const target={worldId:crypto.randomUUID(),branchId:crypto.randomUUID()},late=Promise.withResolvers();
        let runningSignal;
        setScenario(target,({signal})=>{runningSignal=signal;return late.promise;});
        const job=await direct(target,profile), read=()=>api.journeyFor(target);
        await waitFor(read,j=>j.productionStatus==='authoring' && runningSignal);
        advance(soft+1);
        assert.equal(runningSignal.aborted,false);
        assert.equal(read().budget.softExceeded,true);
        assert.equal(read().budget.remainingProductionMs,hard-soft-1);
        advance(hard-soft-1);
        const done=await settled(read);
        assert.equal(done.stage,'timed_out');
        assert.equal(done.cancelState,'confirmed_stopped');
        assert.equal(done.budget.productionBudgetUsedMs,hard);
        late.resolve(await json(ferry));
        for(let i=0;i<100 && !(await events(job.id)).some(row=>row.event.kind==='late_artifact_ignored');i++) await delay(10);
        const history=await events(job.id);
        assert.ok(history.some(row=>row.event.kind==='late_artifact_ignored'));
        assert.deepEqual(await offersFor(target),[]);
        evidenceCases.push({profile,softMs:soft,hardMs:hard,usedMs:done.budget.productionBudgetUsedMs,
          stopState:done.cancelState,offers:0,events:history.filter(row=>['soft_limit','hard_limit','stopped','late_artifact_ignored'].includes(row.event.kind))});
      }
      const target={worldId:crypto.randomUUID(),branchId:crypto.randomUUID()},late=Promise.withResolvers();
      const scenario=setScenario(target,()=>late.promise,{stop:()=>({state:'unknown',providerSessionResumable:null})});
      const running=await direct(target,'standard'),read=()=>api.journeyFor(target);
      await waitFor(read,j=>j.productionStatus==='authoring' && scenario.turns===1);
      const stopped=await api.cancelJourney({...target,jobId:running.id});
      assert.equal(stopped.productionStatus,'stop_unknown');
      assert.equal(stopped.cancelState,'unknown');
      assert.equal(stopped.canResume,false);
      advance(30_000);
      assert.equal(read().budget.productionBudgetUsedMs,30_000);
      late.resolve(await json(ferry));
      assert.deepEqual(await offersFor(target),[]);

      const ledger=newProductionBudget('large','content',2);
      startProduction(ledger);
      advance(300_000);
      stageUnit(ledger,'unit-A','a'.repeat(64));
      const next=nextUnitBudget(ledger);
      startProduction(next);
      advance(200_000);
      assert.equal(ledger.settledUnits[0].productionMs,300_000);
      assert.equal(productionUsed(next),500_000);
      assert.equal(productionLeft(next),700_000);
      await evidence('N04-N09-预算和取消.json',{scopes:evidenceCases,unknownStop:{state:stopped.cancelState,
        chargedAfterMs:30_000,offers:0},units:{first:ledger.settledUnits[0],combinedMs:productionUsed(next),remainingMs:productionLeft(next)}});
    });

    await t.test('N05 确认暂停隔夜不扣余额，重启后验证依赖变化并保留完整旧稿',async t=>{
      const advance=virtualClock(t),w=worldFixture(api), reviewing=Promise.withResolvers(), ack=Promise.withResolvers();
      let reviews=0;
      const scenario=setScenario(w.target,({request})=>openingDraft(request),{
        review:signal=>{
          if(++reviews!==1) return {issues:[]};
          reviewing.resolve();
          return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
        },stop:()=>ack.promise
      });
      await w.ask();
      const reviewStatus=await waitFor(w.latest,j=>reviews>0 || terminal.has(j.stage));
      assert.ok(reviews>0,JSON.stringify(reviewStatus.attempts));
      await reviewing.promise;
      const writing=w.latest();
      const before=await state(writing.id);
      assert.equal(before.production.checks.at(-1).id,'structure');
      advance(200_000);
      const stopping=api.pauseJourney({...w.target,jobId:writing.id});
      assert.equal(w.latest().productionStatus,'suspend_requested');
      advance(5_000);
      ack.resolve({state:'confirmed_stopped',providerSessionResumable:false});
      const stopped=await stopping;
      assert.equal(stopped.stage,'suspended');
      assert.equal(stopped.budget.productionBudgetUsedMs,205_000);
      assert.equal(stopped.budget.remainingProductionMs,395_000);
      const draft=before.production.checkpoint.artifact;
      advance(86_400_000);
      const restarted=await import('../src/server/journeys.mjs?restart-production-test');
      await restarted.restoreJobs();
      await w.pulse(restarted);
      const read=()=>restarted.directorFor(w.target).latest;
      assert.equal(read().budget.remainingProductionMs,395_000);
      assert.equal(read().checkpoint.draftHash,draft.sha256);
      const [id,asset]=assetVersions.entries().next().value;
      assetVersions.set('fixture/changed-dependencies',asset);
      try {
        const resumed=await restarted.resumeJourney({...w.target,jobId:writing.id});
        assert.equal(resumed.id,writing.id);
        assert.equal(resumed.requestId,writing.requestId);
        assert.equal(resumed.budget.remainingProductionMs,395_000);
        const done=await settled(read);
        assert.equal(done.stage,'published',JSON.stringify(done.attempts));
        await recorded(done.id);
        const after=await state(done.id);
        assert.equal(after.production.checkpoint.artifact.sha256,draft.sha256);
        assert.notEqual(after.attempts[0].token,after.attempts[1].token);
        assert.equal(after.attempts[1].kind,'revalidate');
        assert.equal(scenario.turns,1);
        assert.equal(after.production.pausedMs,86_400_000);
        assert.ok((await events(done.id)).some(row=>row.event.kind==='checks_revoked' && row.event.changed.includes('assetsHash')));
        assert.notEqual(before.production.checkpoint.dependencies.assetsHash,after.production.checkpoint.dependencies.assetsHash);
        assert.equal(assetVersions.get(id),asset);
        await evidence('N05-暂停重启时钟.json',{requestId:done.requestId,jobId:done.id,
          oldDraftHash:draft.sha256,newDraftHash:after.production.checkpoint.artifact.sha256,
          stoppedBudget:stopped.budget,resumedBudget:resumed.budget,pausedMs:after.production.pausedMs,
          oldAttempt:before.attempts[0].token,newAttempt:after.attempts[1].token,
          oldDependencies:before.production.checkpoint.dependencies,newDependencies:after.production.checkpoint.dependencies,
          events:(await events(done.id)).filter(row=>['suspend_requested','stopped','resumed','checks_revoked'].includes(row.event.kind))});
      } finally {assetVersions.delete('fixture/changed-dependencies');}
    });
    await t.test('悬赏检查拒绝无收益的结算点，原地重试保留拒稿，升级后可重新设计',async ()=>{
      const w=worldFixture(api), read=w.latest;
      const pointer='/proposal/content/episode/playContract/promises/0';
      let playable;
      const scenario=setScenario(w.target,({request,recovery})=>{
        playable ??= wellBountyDraft(request);
        if (scenario.turns===3) {
          assert.equal(request.authorConfig.route,'antigravity');
          assert.equal(recovery.providerSessionId,undefined);
          assert.equal(recovery.designReplan.reasonCode,'unbound_promise');
          assert.deepEqual(recovery.designReplan.scope.nodeIds,['offer','clear-well','claim']);
          return playable;
        }
        const bad=structuredClone(playable), promise=bad.proposal.content.episode.playContract.promises[0];
        promise.allowPriorEvidence=true;
        promise.targetRefs=['local/well-slime'];
        if (scenario.turns===1) promise.completionNodeIds.unshift('clear-well');
        else promise.targetRefs.push('local/clerk');
        return bad;
      },{proposalEnvelope:true});
      await w.ask();
      const failed=await settled(read);
      assert.equal(failed.stage,'failed');
      assert.equal(scenario.turns,2);
      // The append-only event follows the atomic state-file replacement. Polling
      // state.json itself while the writer renames it can block replacement on Windows.
      async function failedSnapshot(id) {
        const deadline=Date.now()+30000;
        while (Date.now()<deadline) {
          const lines=await readFile(path.join(dir(id),'events.jsonl'),'utf8');
          if (lines.split('\n').slice(0,-1).some(line=>JSON.parse(line).event.kind==='failed')) {
            const job=await state(id);
            assert.equal(job.stage,'failed');
            return job;
          }
          await delay(100);
        }
        assert.fail('模拟重启前未收到任务落盘的失败记录 '+id);
      }
      const old=await failedSnapshot(failed.id);
      const [first,revised]=await Promise.all(old.attempts.map(attempt=>artifact(failed,attempt.validation)));
      assert.deepEqual(first.errors.map(({code,pointer:p})=>[code,p]),[['unbound_promise',pointer]]);
      assert.match(first.errors[0].message,/clear-well.*缺少实际结算效果.*completionNodeIds/);
      assert.match(revised.errors[0].message,/targetRefs.*well-slime.*未在实际结算节点使用/);
      assert.equal(old.production.checkpoint.pendingRepair.rejected,true);
      assert.deepEqual(await offersFor(w.target,true),[]);

      await w.pulse(api,{retryId:failed.id,buildId:'rebuild'});
      const repeated=await waitFor(read,j=>j.id!==failed.id && j.stage==='failed');
      const beforeUpgrade=await failedSnapshot(repeated.id);
      assert.equal(scenario.turns,2);
      assert.deepEqual(repeated.attempts,[]);
      assert.equal(beforeUpgrade.production.checkpoint.artifact.sha256,old.production.checkpoint.artifact.sha256);

      // Old saves could lose the rejected flag after rechecking the original draft.
      beforeUpgrade.production.checkpoint.dependencies.validatorVersion='old-validator';
      beforeUpgrade.production.checkpoint.providerSessionId='old-author-session';
      delete beforeUpgrade.production.checkpoint.pendingRepair.rejected;
      await writeFile(path.join(dir(repeated.id),'state.json'),JSON.stringify(beforeUpgrade));
      const upgraded=await import('../src/server/journeys.mjs?promise-repair-upgrade');
      await upgraded.restoreJobs('new-runtime');
      const formerAuthor=launchAuthor.current;
      let done;
      try {
        launchAuthor.current={route:'antigravity',providerId:'google',fingerprint:'updated-launch'};
        await w.pulse(upgraded,{retryId:repeated.id,buildId:'upgraded-client'});
        done=await waitFor(()=>upgraded.directorFor(w.target).latest,j=>j.id!==repeated.id && terminal.has(j.stage));
      } finally {
        launchAuthor.current=formerAuthor;
      }
      assert.equal(done.stage,'published',JSON.stringify({done,state:await state(done.id)}));
      await recorded(done.id);
      const after=await state(done.id);
      assert.equal(scenario.turns,3);
      assert.deepEqual(after.attempts.map(attempt=>attempt.kind),['design_replan']);
      assert.equal(after.buildId,'upgraded-client');
      assert.equal(done.requestId,failed.requestId);
      assert.equal(done.unitId,failed.unitId);
      assert.equal(done.budget.approvedProductionLimitMs,failed.budget.approvedProductionLimitMs);
      assert.equal(after.production.attemptPolicy.providerCalls,old.production.attemptPolicy.providerCalls);
      const {region}=await packageAt(root,done.hash);
      const [offer,fight,claim]=region.episode.moments;
      assert.equal(offer.choices[1].next,null);
      assert.equal(offer.choices[1].gain,null);
      assert.equal(fight.choices[0].gain,null);
      assert.deepEqual(claim.choices[0].gain,{item:'gold',amount:4});
      assert.ok(claim.choices[0].witness);
      assert.deepEqual(region.episode.playContract.promises[0].completionNodeIds,['claim']);
      assert.equal(region.episode.playContract.promises[0].acceptedBy.choiceIndex,0);
    });
  } finally {
    scenarios.clear();
    await delay(80);
    await rm(root,{recursive:true,force:true});
  }
});
