import test from 'node:test';
import assert from 'node:assert/strict';
import {register,syncBuiltinESMExports} from 'node:module';
import fs from 'node:fs/promises';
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
import {newProductionBudget,nextUnitBudget,productionLeft,productionUsed,stageUnit,startProduction} from '../src/server/generation-budget.mjs';
import {virtualClock} from './fixtures/generation-clock.mjs';

const json=async file=>JSON.parse(await readFile(file,'utf8'));
const ferry=new URL('../content/authoring/ferry-sample.json',import.meta.url);
const terminal=new Set(['published','failed','timed_out','interrupted','asset_gap','capability_gap','cancelled','suspended']);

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
    const message={schemaVersion:2,target,events:separateActions?[]:pending,observedAt:Date.now(),playing:true,retryId,
      snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,worldSummary:{world:authorWorld(s,game.catalog),
        candidateFacts:factsForCandidate(s,game.catalog),region:game.catalog.get(s.player.region).name,
        position:{x:s.player.x,y:s.player.y},quest:s.quest.stage,donated:s.facts.donated,known,
        leads:game.storyLeads(),gameTick:s.gameTick}};
    // Match the HTTP body. In-memory undefined keys disappear both on the wire and in saved snapshots.
    const ack=await server.playerActivity(JSON.parse(JSON.stringify(message)),buildId);
    assert.equal(ack.needsFullSync,false,'同一存档重连时玩家活动不应冲突');
    return ack;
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

function mistMill(request) {
  const eventId=request.triggerEventId;
  return {proposal:{kind:'episode',causes:[eventId],reads:[],content:{
    playbook:'millrace',name:'雾瀑水磨',keeper:'白榆',
    hook:'水槽断了，磨盘边会唱歌的那朵花快干死了。',
    discovery:'水流过花根，花又唱起歌来，石缝里露出一只传音螺。',
    publicReply:'我会照着簿子轮流引水，好让大家都听到花的歌声。',
    privateReply:'我看见你把花瓣和传音螺带走了。',next:'回断旗关问问谁留下了传音螺。'
  }}};
}

const millWish='去雾瀑水磨，亲手接通水道，救活最后一株会唱歌的花。';
const millIssue={path:'episode.moments[4].choices[0].witness.text',kind:'consequence',
  quote:'我看见你把花瓣和传音螺带走了。',fix:'只提装走粗面，不许暗示摘花。',replacement:'我听到花还在唱。那袋粗面给你路上吃。'};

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
  register('./fixtures/recovery-loader.mjs',import.meta.url,{data:{writer:'./generation-production-author.mjs',isolateRestarts:true}});
  const api=await import('../src/server/journeys.mjs');
  const {readPlayReport}=await import('../scripts/play-report.mjs');
  const {useSceneContract}=await import('./fixtures/generation-production-author.mjs');
  const {offersFor,runtimeDir}=await import('../src/server/packages.mjs');
  assert.equal(runtimeDir,root,'试验用的临时目录须在加载服务器模块之前选好。');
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
    await t.test('地图描述文件到位、投递登记完成前不向读者公布下载地址',async()=>{
      const w=worldFixture(api),original=fs.writeFile,observed=[];
      setScenario(w.target,({request})=>openingDraft(request,true),{proposalEnvelope:true});
      fs.writeFile=async(file,...args)=>{
        if(typeof file==='string' && path.basename(file)==='descriptor.json' &&
            path.dirname(path.dirname(file))===path.join(root,'packages')){
          const {contentHash}=JSON.parse(args[0]);
          const dir=path.join(root,'packages',contentHash);
          const j=w.latest();
          observed.push({stage:j.stage,hash:j.hash,exists:await fs.access(dir).then(()=>true,()=>false)});
        }
        return original(file,...args);
      };
      syncBuiltinESMExports();
      try{
        await w.ask();
        const done=await settled(w.latest);
        assert.equal(done.stage,'published',done.error);
        assert.deepEqual(observed,[{stage:'validating',hash:undefined,exists:false}]);
        const stored=JSON.parse(await readFile(path.join(root,'packages',done.hash,'descriptor.json')));
        assert.equal(stored.contentHash,done.hash);
        assert.ok((await offersFor(w.target)).some(o=>o.contentHash===done.hash));
        for(const stage of ['publishing','failed','cancelled','stale'])
          assert.equal(api.summary({...await state(done.id),stage}).hash,undefined);
      }finally{fs.writeFile=original;syncBuiltinESMExports();}
    });
    await t.test('额度用在写稿上，重新启动后必须由玩家确认，再审同一份稿件',async()=>{
      const w=worldFixture(api);
      let reads=0;
      const previous=process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
      const scenario=setScenario(w.target,({request})=>{
        process.env.RIVERSIDE_AUTHOR_MAX_CALLS='0';
        return openingDraft(request,true);
      },{proposalEnvelope:true,review:()=>{reads++;return {issues:[]};}});
      try {
        await w.ask();
        const stopped=await waitFor(w.latest,j=>j.stage==='budget_exhausted' || terminal.has(j.stage));
        assert.equal(stopped.stage,'budget_exhausted');
        const before=await waitFor(()=>state(stopped.id),j=>j.stage==='budget_exhausted');
        const hash=before.production.checkpoint.artifact.sha256;
        assert.equal(reads,0);
        const limited=await import('../src/server/journeys.mjs?still-limited');
        await limited.restoreJobs();
        const control={...w.target,jobId:stopped.id};
        const denied=await limited.resumeJourney(control);
        assert.equal(denied.stage,'budget_exhausted');
        assert.equal(denied.canResume,false);
        process.env.RIVERSIDE_AUTHOR_MAX_CALLS='1';
        const ready=await import('../src/server/journeys.mjs?quota-restored');
        await ready.restoreJobs();
        await w.pulse(ready,{buildId:'restarted'});
        const {observationsFor}=await import('../src/server/observations.mjs');
        assert.equal(observationsFor(w.target).latest.buildId,'test','旧进程不能收到重启后的玩家活动');
        const read=()=>ready.directorFor(w.target).latest;
        assert.equal(read().stage,'suspended');
        assert.equal(read().canResume,true);
        assert.equal(reads,0);
        assert.equal((await state(stopped.id)).stage,'budget_exhausted');
        await ready.resumeJourney(control);
        const result=await settled(read);
        assert.equal(result.id,stopped.id);
        assert.equal(result.stage,'published');
        assert.equal(scenario.turns,1);
        assert.equal(reads,1);
        const last=(await state(stopped.id)).attempts.at(-1);
        assert.equal(last.kind,'revalidate');
        assert.equal(last.storyReview.draftHash,hash);
      } finally {
        if(previous===undefined)delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
        else process.env.RIVERSIDE_AUTHOR_MAX_CALLS=previous;
      }
    });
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

    await t.test('未送达作者的档位检查立即停止，更换客户端后同一路引可以重试',async ()=>{
      const w=worldFixture(api);
      const scenario=setScenario(w.target,({request})=>{
        if (scenario.turns===1) throw Object.assign(Error('没有确认档位'),{code:'effort_capability_unknown'});
        return openingDraft(request);
      });
      await w.ask();
      const failed=await settled(w.latest);
      assert.equal(failed.stage,'failed');
      assert.equal(scenario.turns,1);
      assert.equal(failed.checkpoint.errors[0].code,'author_settings');
      await w.pulse(api,{retryId:failed.id});
      const done=await waitFor(w.latest,job=>job.id!==failed.id && terminal.has(job.stage));
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      assert.equal(scenario.turns,2);
    });

    for(const [kind,error,expected] of [
      ['作者断线',Object.assign(Error('fetch failed'),{cause:{code:'ECONNRESET'}}),'author_connection'],
      ['作者限流',Object.assign(Error('HTTP 429'),{status:429}),'author_busy']
    ])await t.test(kind+'后保留同一目标的下一次尝试，不会当玩法错误继续消耗',async()=>{
      const w=worldFixture(api);
      const scenario=setScenario(w.target,({request})=>{
        if(scenario.turns===1)throw error;
        return openingDraft(request);
      });
      await w.ask();
      const failed=await settled(w.latest);
      assert.equal(failed.stage,'failed');
      assert.equal(failed.checkpoint.errors[0].code,expected);
      assert.equal(scenario.turns,1);
      assert.ok(!failed.draftExhausted);
      assert.doesNotMatch(failed.error,/玩法/);
      await w.pulse(api,{retryId:failed.id});
      const done=await waitFor(w.latest,j=>j.id!==failed.id && terminal.has(j.stage));
      assert.equal(done.triggerEventId,failed.triggerEventId);
      assert.equal(done.requestId,failed.requestId);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      assert.equal(scenario.turns,2);
    });

    await t.test('两次断线后不再创建零次执行的空任务，可以主动重新委托',async()=>{
      const w=worldFixture(api);
      const scenario=setScenario(w.target,({request})=>{
        if(scenario.turns<=2)throw Error('模拟作者连接中断');
        return openingDraft(request);
      });
      await w.ask();
      const first=await settled(w.latest);
      await w.pulse(api,{retryId:first.id});
      const second=await waitFor(w.latest,j=>j.id!==first.id && terminal.has(j.stage));
      assert.equal(second.stage,'failed');assert.ok(second.draftExhausted);
      await w.pulse(api,{retryId:second.id});await delay(150);
      assert.equal(w.latest().id,second.id);
      assert.ok((await w.game.perform(d=>d.changeDestination(firstStops[0],second.id))).ok);
      await w.pulse();
      const done=await waitFor(w.latest,j=>j.id!==second.id && terminal.has(j.stage));
      assert.notEqual(done.requestId,first.requestId);assert.equal(done.stage,'published');
      assert.equal(scenario.turns,3);
    });

    await t.test('重试回执和改向交错，新路引不继承旧稿、错误或已用的次数',async()=>{
      const w=worldFixture(api);
      const scenario=setScenario(w.target,({request})=>{
        if(request.journey.goal===firstStops[0])throw Error('模拟作者连接中断');
        assert.equal(request.journey.goal,firstStops[1]);
        assert.equal(request.retryOfJobId,undefined);
        return openingDraft(request);
      });
      await w.ask();
      const failed=await settled(w.latest);
      assert.equal(failed.stage,'failed');
      assert.ok((await w.game.perform(d=>d.changeDestination(firstStops[1]))).ok);
      await api.controlGeneration({target:w.target,...w.game.state.generationControl});
      await w.pulse(api,{retryId:failed.id});
      const done=await waitFor(w.latest,j=>j.id!==failed.id && terminal.has(j.stage));
      assert.notEqual(done.requestId,failed.requestId);
      assert.equal(done.triggerEventId,w.game.state.whitebriar.destination.eventId);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      assert.equal(scenario.turns,failed.attempts.length+1);
      const job=await state(done.id);
      assert.equal(job.previousJobId,undefined);
      assert.deepEqual(job.production.checkpoint.errors??[],[]);
    });

    const quote='找到磨坊主藏在晾袋台下的赈粉。',replacement='沿渠查明短缺的赈粉去了哪里。';
    function reviewedMill({request}) {
        const eventId=request.triggerEventId;
        const c=earlyFollowup(request,white.gate,'水边的磨坊','桥头挂着赈粮簿。','两处记录相差一袋。');
        const e=c.episode, node=e.moments[0];
        e.choiceContract='choice-actions/v1';
        e.site={width:16,height:12,ground:'g',open:true,passage:'沿渠去磨坊',patches:[],props:[],
          people:[{id:'book',name:'赈粮簿',role:'sign',text:'三日数目并排写着。',x:8,y:7}]};
        e.playContract={purpose:'discovery',localGoal:quote,factsUsed:[],intentEventRefs:[eventId],promises:[],
          chapterEnds:[{nodeId:'check',choiceIndex:0,state:'completed',nextGoals:[]}]};
        node.at='local/book';node.choices[0].action={kind:'observe'};node.choices[0].witness.at=node.at;
        return {proposal:{kind:'episode',causes:[eventId],reads:[],content:c}};
    }
    await t.test('同人收场允许原话后的返场，锁定见证、另一边的收场和游戏代价',async t=>{
      const schema=await import('../src/server/journey-agent.mjs');
      const {expandPlaybook}=await import('../src/server/playbooks.mjs');
      const {branchAction,stitchBranch}=await import('../src/server/branch-action.mjs');
      useSceneContract(schema.sceneAuthoringContract);
      t.after(()=>useSceneContract(undefined));
      const w=worldFixture(api);
      const patch={side:'first',at:'local/board',lead:'白榆指了指告示板上的空白处。',text:'白榆等着你落笔。',
        label:'在空白处写下花唱歌的时辰',outcome:'白榆把木板转向大路。'};
      let reads=0;
      const scenario=setScenario(w.target,({request,recovery})=>{
        if(recovery.designReplan){
          const grant=recovery.designReplan,raw=grant.draft;
          assert.equal(grant.format,'branch_action_v1');
          assert.equal(branchAction(raw,grant).ending,true);
          assert.throws(()=>stitchBranch(raw,grant,{...patch,at:'local/keeper'}));
          assert.throws(()=>stitchBranch(raw,grant,{...patch,lead:'字'.repeat(81)}));
          for(const tweak of [e=>e.moments.at(-1).choices[1].gain={amount:1,item:'gold'},
              e=>e.moments.at(-1).choices[1].witness.at='local/board',e=>e.playContract.chapterEnds.pop(),
              e=>e.playContract.promises.push({}),e=>e.playContract.settlements.push({}),
              e=>e.playContract.chapterEnds[0].nextGoals.push({}),e=>e.changes.push({node:'fork'}),
              e=>e.moments.at(-1).choices[1].outcome='字'.repeat(221)]){
            const bad=structuredClone(raw);tweak(bad.proposal.content.episode);
            assert.equal(branchAction(bad,grant),undefined);
          }
          return patch;
        }
        const raw=mistMill(request),c=raw.proposal.content=expandPlaybook(request,raw.proposal.content);
        c.experiencePlan.routes=null;
        const e=c.episode;
        e.moments.splice(3);
        const fork=e.moments.at(-1);fork.at='local/keeper';
        e.playContract.chapterEnds=fork.choices.map((option,i)=>{
          const text=i?'白榆把时辰记在心里。':'白榆点了点头。';
          Object.assign(option,{label:i?'悄声告诉白榆':'当众告诉白榆',outcome:text,witness:{at:fork.at,text},next:null});
          return {nodeId:fork.id,choiceIndex:i,state:'completed',nextGoals:[]};
        });
        return raw;
      },{schema,review:(_,{prompt})=>{
        reads++;assert.ok(prompt.includes(patch.label));return {issues:[]};
      }});
      assert.ok((await w.game.perform(d=>d.changeDestination(millWish))).ok);
      await w.pulse();
      const done=await settled(w.latest),saved=await state(done.id);
      assert.equal(done.stage,'published',JSON.stringify(saved.attempts.map(a=>[a.kind,a.error])));
      assert.equal(scenario.turns,2);assert.equal(reads,1);
      const [first,repair]=saved.attempts;
      const before=(await artifact(done,first.artifact)).proposal.content.episode;
      const after=(await artifact(done,repair.artifact)).proposal.content.episode;
      assert.equal(repair.storyReview.draftHash,repair.artifact.sha256);
      const fork=before.moments.at(-1),extra=after.moments.at(-1);
      assert.equal(extra.at,patch.at);assert.equal(extra.choices[0].next,null);
      fork.choices[0].next=extra.id;fork.choices[0].outcome+=patch.lead;
      before.playContract.chapterEnds[0].nodeId=extra.id;
      before.moments.push(extra);
      assert.deepEqual(before,after);
    });
    await t.test('完整场景只补一侧新动作，拒绝借机换人或加奖，合稿和复审绑定同一版',async t=>{
      const schema=await import('../src/server/journey-agent.mjs');
      const {expandPlaybook}=await import('../src/server/playbooks.mjs');
      useSceneContract(schema.sceneAuthoringContract);
      t.after(()=>useSceneContract(undefined));
      for(const invalid of [false,true]) {
        const w=worldFixture(api);
        const patch={side:'second',at:'local/cache',lead:'你的手触到木箱上凸起的花纹。',
          text:'铜花紧闭着。',label:'转动铜花三次',outcome:'一缕微风穿过铜花，吹响了旁边的传音螺。'};
        let reads=0;
        const scenario=setScenario(w.target,({request,recovery})=>{
          assert.equal(request.deliveryScope,'complete_scene');
          if(recovery.designReplan) {
            assert.equal(recovery.designReplan.format,'branch_action_v1');
            return invalid?{...patch,gain:{item:'gold',amount:1}}:patch;
          }
          const raw=mistMill(request);
          const c=raw.proposal.content=expandPlaybook(request,raw.proposal.content);
          c.experiencePlan.routes=null;
          const e=c.episode;
          const fork=e.moments.find(m=>m.id==='fork');
          Object.assign(fork.choices[1],{label:'也请磨坊主听一听',next:'public'});
          e.moments.pop();e.playContract.chapterEnds.pop();
          return raw;
        },{schema,review:(_,{prompt})=>{
          reads++;
          assert.ok(prompt.includes(patch.label));
          return {issues:[]};
        }});
        assert.ok((await w.game.perform(d=>d.changeDestination('去雾瀑水磨看看水轮上的花，再试试谁能听见它唱歌。'))).ok);
        await w.pulse();
        const done=await settled(w.latest), saved=await state(done.id);
        const trace=JSON.stringify(saved.attempts.map(a=>[a.kind,a.error?.slice(0,470),a.designReplan?.format]));
        assert.equal(done.stage,invalid?'failed':'published',trace);
        assert.equal(scenario.turns,2,trace);
        assert.equal(reads,invalid?0:1,trace);
        const [original,replan]=saved.attempts;
        assert.equal(replan.designReplan.format,'branch_action_v1',trace);
        assert.equal(replan.patch.parentArtifactHash,original.artifact.sha256);
        if(invalid) {assert.ok(!replan.artifact);continue;}
        assert.equal(replan.artifact.parentArtifactHash,original.artifact.sha256);
        assert.equal(replan.storyReview.draftHash,replan.artifact.sha256);
        assert.deepEqual(await artifact(done,replan.patch),patch);
        const e=(await artifact(done,replan.artifact)).proposal.content.episode;
        const fork=e.moments.find(n=>n.id==='fork');
        assert.equal(fork.choices[0].next,'public');
        const extra=e.moments.find(n=>n.id===fork.choices[1].next);
        assert.equal(extra.at,patch.at);assert.equal(extra.choices[0].next,'public');
        assert.equal(extra.choices[0].label,patch.label);
      }
    });
    await t.test('分支重拟后只修有精确替换的句子，保留不同后果，必须复审',async ()=>{
      for(const allow of [true,false]) {
        const w=worldFixture(api);
        let reads=0;
        const scenario=setScenario(w.target,({request,recovery})=>{
          const raw=reviewedMill({request}), e=raw.proposal.content.episode;
          const list=e.moments[0].choices;
          list[0].label='把抄本交给掌柜';
          list[0].action={kind:'decision'};
          list.push({...structuredClone(list[0]),label:'留下抄本，请孩子送信'});
          if(recovery.designReplan) list[1].gain={item:'gold',amount:1};
          e.playContract.chapterEnds.push({nodeId:'check',choiceIndex:1,state:'completed',nextGoals:[]});
          return raw;
        },{proposalEnvelope:true,structuredChoices:true,review:()=>({issues:++reads===1?[{
          path:'episode.playContract.localGoal',kind:'knowledge',quote,fix:'先让玩家找证据。',
          ...(allow && {replacement})
        }]:[]})});
        await w.ask();
        const done=await settled(w.latest), saved=await state(done.id);
        assert.equal(done.stage,allow?'published':'failed',JSON.stringify(saved.attempts.map(a=>a.error)));
        assert.equal(scenario.turns,2);
        assert.equal(reads,allow?2:1);
        assert.equal(saved.attempts[1].kind,'design_replan');
        if(!allow){
          assert.equal(saved.production.checkpoint.pendingRepair.rejected,true);
          assert.equal(done.canResume,false);
          continue;
        }
        const last=saved.attempts.at(-1);
        assert.equal(last.kind,'local_copy');
        assert.equal(last.storyReview.draftHash,last.artifact.sha256);
        const revised=await artifact(done,saved.attempts[1].artifact);
        revised.proposal.content.episode.playContract.localGoal=replacement;
        assert.deepEqual(await artifact(done,last.artifact),revised);
      }
    });
    await t.test('首轮审读后本机限额挡住返工，重启后仍有一次修原句和复审的机会',async ()=>{
      const w=worldFixture(api);
      let reads=0;
      const previous=process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
      const scenario=setScenario(w.target,ctx=>{
        if(!ctx.recovery.repair) return reviewedMill(ctx);
        const repair=ctx.recovery.repair;
        return {baseDraftHash:repair.baseDraftHash,operations:[{op:'replace',oldValue:quote,
          path:'/proposal/content/episode/playContract/localGoal',value:replacement}]};
      },{proposalEnvelope:true,structuredChoices:true,review:()=>{
        if(++reads>1) return {issues:[]};
        process.env.RIVERSIDE_AUTHOR_MAX_CALLS='0';
        return {issues:[{path:'episode.playContract.localGoal',kind:'knowledge',quote,fix:'先让玩家找证据。'}]};
      }});
      try {
        await w.ask();
        const stop=await waitFor(w.latest,j=>j.stage==='budget_exhausted' || terminal.has(j.stage));
        assert.equal(stop.stage,'budget_exhausted');
        const before=await waitFor(()=>state(stop.id),j=>j.stage==='budget_exhausted');
        assert.equal(before.attempts[1].preflight,'author_quota');
        assert.equal(before.attempts[1].providerCalls,undefined);
        process.env.RIVERSIDE_AUTHOR_MAX_CALLS='1';
        const short=await import('../src/server/journeys.mjs?need-two-calls');
        await short.restoreJobs();
        assert.equal(short.directorFor(w.target).latest.canResume,false);
        process.env.RIVERSIDE_AUTHOR_MAX_CALLS='2';
        const ready=await import('../src/server/journeys.mjs?resume-repair');
        await ready.restoreJobs();
        await w.pulse(ready);
        const read=()=>ready.directorFor(w.target).latest;
        assert.equal(read().canResume,true);
        assert.equal(scenario.turns,1);
        assert.equal(reads,1);
        await ready.resumeJourney({...w.target,jobId:stop.id});
        const result=await settled(read);
        assert.equal(result.id,stop.id);
        assert.equal(result.stage,'published',result.error);
        const last=(await state(stop.id)).attempts.at(-1);
        assert.equal(last.kind,'repair');
        assert.equal(last.patch.parentArtifactHash,before.production.checkpoint.artifact.sha256);
        assert.deepEqual(last.providerCalls.map(c=>c.phase),['repairing','reviewing']);
        assert.equal(scenario.turns,2);
        assert.equal(reads,2);
      } finally {
        if(previous===undefined)delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
        else process.env.RIVERSIDE_AUTHOR_MAX_CALLS=previous;
      }
    });
    await t.test('本地修字后在审读派发前用完额度，重启只复核同一稿，旧记录需要完整未派发证据',async ()=>{
      const previous=process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
      try {
        for(const variant of ['new','legacy','submitted','broken']){
          delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
          const w=worldFixture(api);
          let reads=0;
          const scenario=setScenario(w.target,reviewedMill,{proposalEnvelope:true,structuredChoices:true,review:()=>{
            if(++reads===1)return {issues:[{path:'episode.playContract.localGoal',kind:'knowledge',quote,fix:'按现场改正。',replacement}]};
            if(reads===2){
              process.env.RIVERSIDE_AUTHOR_MAX_CALLS='0';
              return {issues:[{path:'episode.site.people[0].text',kind:'knowledge',quote:'三日数目并排写着。',
                fix:'描述看到的数目。',replacement:'赈粮簿上并排列着三天的数目。'}]};
            }
            return {issues:[]};
          }});
          await w.ask();
          const stop=await waitFor(w.latest,j=>j.stage==='budget_exhausted'||terminal.has(j.stage));
          assert.equal(stop.stage,'budget_exhausted');
          await waitFor(()=>events(stop.id),list=>list.at(-1)?.event.kind==='budget_exhausted');
          const before=await state(stop.id),attempt=before.attempts.at(-1);
          assert.equal(attempt.kind,'local_copy');
          assert.equal(attempt.storyReview.draftHash,before.production.checkpoint.artifact.sha256);
          assert.deepEqual(attempt.providerCalls,[]);
          if(variant!=='new'){
            delete attempt.providerCalls;
            if(variant==='submitted')attempt.storyReview.providerTurnId='turn-before-stop';
            if(variant==='broken')await writeFile(path.join(dir(stop.id),attempt.validation.path),'{}');
            await writeFile(path.join(dir(stop.id),'state.json'),JSON.stringify(before));
          }
          const control={...w.target,jobId:stop.id};
          assert.equal((await api.resumeJourney(control)).stage,'budget_exhausted');
          assert.equal((await offersFor(w.target,true)).length,0);
          process.env.RIVERSIDE_AUTHOR_MAX_CALLS='1';
          const restarted=await import('../src/server/journeys.mjs?quota-local-review-'+variant);
          await restarted.restoreJobs();
          await w.pulse(restarted);
          const current=()=>restarted.directorFor(w.target).latest;
          assert.equal(current().id,stop.id);
          const verified=variant==='new'||variant==='legacy';
          assert.equal(current().canResume,verified,variant);
          assert.equal(reads,2);
          assert.equal(scenario.turns,1);
          assert.equal((await state(stop.id)).stage,'budget_exhausted');
          await restarted.resumeJourney(control);
          if(!verified) {
            assert.equal(current().stage,'budget_exhausted');
            assert.equal(reads,2);
            continue;
          }
          const published=await settled(current);
          assert.equal(published.stage,'published',published.error);
          assert.equal(published.id,stop.id);
          await recorded(stop.id);
          const last=(await state(stop.id)).attempts.at(-1);
          assert.equal(last.kind,'revalidate');
          assert.equal(last.storyReview.draftHash,attempt.storyReview.draftHash);
          assert.deepEqual(last.providerCalls.map(c=>c.phase),['reviewing']);
          assert.equal(reads,3);
          assert.equal(scenario.turns,1);
        }
      } finally {
        if(previous===undefined)delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
        else process.env.RIVERSIDE_AUTHOR_MAX_CALLS=previous;
      }
    });
    await t.test('换连接后的审读先征得确认，保留已改两句的原稿，未调用就拦下的审读不会触发整站返工',async()=>{
      const w=worldFixture(api),former=launchAuthor.current;
      const oldLine='顺着刚才发生的事核对眼前的一条线索。',newLine='去磨坊对一对账。';
      let reads=0;
      const scenario=setScenario(w.target,reviewedMill,{proposalEnvelope:true,structuredChoices:true,review:()=>{
        if(++reads===1) return {issues:[{path:'possibility',kind:'intent',quote:oldLine,fix:'去磨坊核实。',replacement:newLine},
          {path:'episode.playContract.localGoal',kind:'knowledge',quote,fix:'先调查。',replacement}]};
        if(reads===2) throw Object.assign(Error('旧连接失效'),{code:'author_connection_changed'});
        return {issues:[]};
      }});
      try{
        launchAuthor.current={...former,connectionFingerprint:'first'};
        await w.ask();
        const stop=await settled(w.latest);
        assert.equal(stop.stage,'failed');
        assert.equal(stop.checkpoint.errors[0].code,'author_changed');
        assert.equal(stop.canResume,true);
        const before=await state(stop.id),attempt=before.attempts.at(-1);
        assert.equal(attempt.kind,'local_copy');
        assert.equal(attempt.preflight,'author_changed');
        assert.equal(scenario.turns,1);
        launchAuthor.current={...former,fingerprint:'second-launch',connectionFingerprint:'second',model:'新连接'};
        const control={...w.target,jobId:stop.id};
        const denied=await api.resumeJourney(control);
        assert.equal(denied.stage,'failed');
        assert.equal(denied.authorChanged,true);
        assert.match(denied.nextAuthor,/新连接/);
        assert.equal(reads,2);
        await api.resumeJourney({...control,useCurrentAuthor:true});
        const result=await settled(w.latest);
        assert.equal(result.stage,'published',result.error);
        const last=(await state(stop.id)).attempts.at(-1);
        assert.equal(last.kind,'revalidate');
        assert.equal(last.storyReview.draftHash,attempt.artifact.sha256);
        assert.equal(reads,3);
        assert.equal(scenario.turns,1);
      }finally{launchAuthor.current=former;}
    });
    await t.test('剧透修正用审读提供的整句，重新编译并复审，不花一次整稿重写',async ()=>{
      const w=worldFixture(api);
      let reads=0;
      const scenario=setScenario(w.target,reviewedMill,{proposalEnvelope:true,structuredChoices:true,review:()=>({issues:++reads===1?[
        {path:'episode.playContract.localGoal',kind:'knowledge',quote,fix:'先让玩家找证据。',replacement}]:[]})});
      await w.ask();
      const done=await settled(w.latest);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      assert.equal(scenario.turns,1);
      assert.equal(reads,2);
      const attempts=(await state(done.id)).attempts;
      assert.equal(attempts[1].kind,'local_copy');
      const updated=await artifact(done,attempts[1].artifact),original=await artifact(done,attempts[0].artifact);
      assert.equal(original.proposal.content.episode.playContract.localGoal,quote);
      original.proposal.content.episode.playContract.localGoal=replacement;
      assert.deepEqual(updated,original);
    });

    await t.test('用完本场次数时须由玩家点选最后一次审读，不能循环续费或发布没审过的改句',async ()=>{
      for(const approve of [true,false]) {
        const w=worldFixture(api);
        const edits=[
          ['episode.playContract.localGoal',quote,replacement],
          ['episode.site.people[0].text','三日数目并排写着。','赈粮簿上并排列着三天的数目。'],
          ['episode.moments[0].text','桥头挂着赈粮簿。','桥头木架上挂着一本赈粮簿。'],
          ['arrival','桥头挂着赈粮簿。','顺着水渠能找到桥头的账簿。']
        ];
        let reads=0;
        const scenario=setScenario(w.target,reviewedMill,{proposalEnvelope:true,structuredChoices:true,review:()=>{
          const [path,quote,replacement]=edits[reads++];
          return {issues:reads===4 && approve?[]:[{path,kind:'knowledge',quote,fix:'按现场改正记录。',replacement}]};
        }});
        await w.ask();
        const paused=await settled(w.latest);
        assert.equal(paused.stage,'failed');assert.ok(paused.canResume && paused.finalReview,JSON.stringify(paused.attempts));
        assert.equal(scenario.turns,1);assert.equal(reads,3);
        await api.resumeJourney({...w.target,jobId:paused.id});
        const done=await settled(w.latest);
        assert.equal(done.stage,approve?'published':'failed');
        assert.equal(scenario.turns,1);assert.equal(reads,4);
        assert.equal(done.canResume,false);assert.ok(!done.finalReview);
        const last=(await state(done.id)).attempts.at(-1);
        assert.equal(last.kind,'local_copy');assert.equal(last.repairAllowance,'review_copy_retry');
        assert.deepEqual(last.providerCalls.map(turn=>turn.phase),['reviewing']);
      }
    });
    await t.test('审读连续中断到达上限，只能由玩家再请作者读一次同一份完整原稿',async ()=>{
      for(const finish of ['approve','reject','lost']) {
        const w=worldFixture(api);
        let reads=0;
        const scenario=setScenario(w.target,reviewedMill,{proposalEnvelope:true,structuredChoices:true,review:signal=>{
          if(++reads===4 && finish!=='lost') return {issues:finish==='approve'?[]:
            [{path:'episode.playContract.localGoal',kind:'knowledge',quote,fix:'先别说出真相。',replacement}]};
          return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
        }});
        await w.ask();
        for(let i=1;i<=3;i++) {
          const job=await waitFor(w.latest,j=>reads===i || terminal.has(j.stage));
          assert.equal(reads,i,JSON.stringify(job.attempts));
          const paused=await api.pauseJourney({...w.target,jobId:job.id});
          assert.equal(paused.stage,'suspended');
          assert.ok(paused.canResume);
          assert.equal(!!paused.retryReading,i===3);
          if(i===3) {
            assert.match(productionReadout(paused,false,false).detail,/一次创作额度/);
            await w.pulse();
            assert.equal(reads,i);
          }
          await api.resumeJourney({...w.target,jobId:job.id});
        }
        if(finish==='lost') {
          const job=await waitFor(w.latest,j=>reads===4 || terminal.has(j.stage));
          await api.pauseJourney({...w.target,jobId:job.id});
        }
        const done=finish==='lost'?w.latest():await settled(w.latest);
        assert.equal(done.stage,{approve:'published',reject:'failed',lost:'suspended'}[finish]);
        assert.equal(scenario.turns,1);
        assert.equal(reads,4);
        assert.ok(!done.canResume && !done.retryReading);
        if(finish!=='approve') assert.ok(done.draftExhausted);
        const records=(await state(done.id)).attempts;
        assert.equal(records.at(-1).repairAllowance,'interrupted_review');
        assert.deepEqual(records.flatMap(a=>a.providerCalls).map(c=>c.phase),['authoring',...Array(4).fill('reviewing')]);
        assert.ok(records.every(a=>a.storyReview.draftHash===records[0].artifact.sha256));
        await api.resumeJourney({...w.target,jobId:done.id});
        assert.equal(reads,4);
      }
    });
    await t.test('简稿审读提供了整句替换时同步证词及各结局的问路意愿，经复审才投递',async ()=>{
      const w=worldFixture(api);
      const lead={path:'experiencePlan.earlyLead.words',kind:'knowledge',
        quote:'回断旗关问问谁留下了传音螺。',fix:'说清楚去找谁。',replacement:'回断旗关找洛安，问问谁留下了传音螺。'};
      let reads=0;
      const scenario=setScenario(w.target,({request})=>mistMill(request),{
        schema:await import('../src/server/journey-agent.mjs'),review:(_,{prompt})=>{
          if(++reads===1)return {issues:[millIssue,lead]};
          assert.ok(prompt.includes(millIssue.replacement) && prompt.includes(lead.replacement));
          assert.ok(!prompt.includes(millIssue.quote) && !prompt.includes(lead.quote));
          return {issues:[]};
        }});
      assert.ok((await w.game.perform(d=>d.changeDestination(millWish))).ok);
      await w.pulse();
      const done=await settled(w.latest);
      assert.equal(done.stage,'published',JSON.stringify(done.attempts));
      assert.equal(scenario.turns,1);
      assert.equal(reads,2);
      await recorded(done.id);
      const [first,merged]=(await state(done.id)).attempts;
      assert.equal(merged.kind,'local_copy');
      assert.deepEqual(merged.copyFields,['/proposal/content/privateReply','/proposal/content/next']);
      assert.equal(merged.artifact.parentArtifactHash,first.artifact.sha256);
      const {region}=await packageAt(root,done.hash);
      assert.ok(region.episode.playContract.chapterEnds.every(end=>end.nextGoals[0].words===lead.replacement));
      assert.equal(region.episode.moments.at(-1).choices[0].witness.text,millIssue.replacement);
    });

    await t.test('审读引用任一结局的问路意愿，只改简稿原句一次，重验另一条路与现场邀约',async ()=>{
      const w=worldFixture(api);
      const issue={path:'episode.playContract.chapterEnds[1].nextGoals[0].words',kind:'consequence',
        quote:'回断旗关问问谁留下了传音螺。',fix:'两种结局都应能接下。',replacement:'回断旗关问问洛安，谁刻了耳边的细纹。'};
      let readings=0;
      const scenario=setScenario(w.target,({request})=>mistMill(request),{
        schema:await import('../src/server/journey-agent.mjs'),review:(_,{prompt})=>{
          if(++readings===1)return {issues:[issue]};
          assert.ok(prompt.includes(issue.replacement)&&!prompt.includes(issue.quote));
          return {issues:[]};
        }});
      assert.ok((await w.game.perform(d=>d.changeDestination(millWish))).ok);
      await w.pulse();
      const done=await settled(w.latest);
      assert.equal(done.stage,'published');
      assert.equal(scenario.turns,1);
      assert.equal(readings,2);
      await recorded(done.id);
      const [,fixed]=(await state(done.id)).attempts;
      assert.equal(fixed.kind,'local_copy');
      assert.deepEqual(fixed.copyFields,['/proposal/content/next']);
      const {region}=await packageAt(root,done.hash);
      assert.ok(region.episode.playContract.chapterEnds.every(end=>end.nextGoals[0].words===issue.replacement));
      assert.equal(region.earlyLead?.words,issue.replacement);
    });

    await t.test('修稿后同一句审读意见分别落在现场和证据，玩家只允许补一次核对',async()=>{
      const w=worldFixture(api);
      let reads=0;
      const needle='石缝里露出一只传音螺。',corrected='石缝里露出一只小海螺。';
      const clean={path:'episode.changes[0].text',kind:'knowledge',quote:needle,fix:'只记录看见的东西。',
        replacement:'水流过花根，花又唱起歌来，'+corrected};
      const alias={...clean,path:'episode.moments[1].choices[0].outcome',replacement:'水槽接通了。'+clean.replacement};
      const scenario=setScenario(w.target,({request})=>{
        const d=mistMill(request);
        if(reads>0)d.proposal.content.privateReply=millIssue.replacement;
        return d;
      },{schema:await import('../src/server/journey-agent.mjs'),review:(_,{prompt})=>{
        reads++;
        if(reads===1)return {issues:[{...millIssue,replacement:null}]};
        if(reads===2)return {issues:[alias,clean]};
        assert.ok(prompt.includes(corrected)&&!prompt.includes(needle));
        return {issues:[]};
      }});
      assert.ok((await w.game.perform(d=>d.changeDestination(millWish))).ok);
      await w.pulse();
      const pending=await settled(w.latest);
      assert.equal(pending.stage,'failed');
      assert.equal(reads,2);
      assert.ok(pending.canResume&&pending.finalReview,JSON.stringify(pending.attempts));
      await api.resumeJourney({...w.target,jobId:pending.id});
      const result=await settled(w.latest);
      assert.equal(result.stage,'published',result.error);
      assert.equal(scenario.turns,2);assert.equal(reads,3);
      await recorded(result.id);
      const last=(await state(result.id)).attempts.at(-1);
      assert.equal(last.kind,'local_copy');
      assert.equal(last.repairAllowance,'review_copy_retry');
      assert.deepEqual(last.copyFields,['/proposal/content/discovery']);
      assert.equal(result.canResume,false);
    });

    await t.test('修改次数用完不再空转。重新委托相同的去处是独立意图，可以重新接单',async ()=>{
      const w=worldFixture(api);
      let reads=0;
      const scenario=setScenario(w.target,({request})=>{
        const draft=mistMill(request);
        if(reads===2) {
          assert.equal(request.repriseTrial,'millrace');
          draft.proposal.content.aftermath={visitor:'季苇',greeting:'我听见那株花在唱我小时候的歌。',fork:'请花匠来听，还是不去惊动她？',
            call:'请来花匠',quiet:'守住秘密',publicOutcome:'消息送到了花田。',privateOutcome:'你没有惊动花匠。'};
        }
        return draft;
      },{schema:await import('../src/server/journey-agent.mjs'),review:()=>({issues:++reads>2?[]:[{...millIssue,replacement:null}]})});
      assert.ok((await w.game.perform(d=>d.changeDestination(millWish))).ok);
      await w.pulse();
      const done=await settled(w.latest);
      assert.ok(done.draftExhausted && !done.canResume,JSON.stringify(done.attempts));
      assert.match(done.error,/重新委托/);
      assert.equal(scenario.turns,2);
      await w.pulse(api,{retryId:done.id});
      await delay(100);
      assert.equal(w.latest().id,done.id);
      assert.equal(scenario.turns,2);
      assert.ok((await w.game.perform(d=>d.changeDestination(millWish,done.id))).ok);
      await w.pulse();
      const next=await waitFor(w.latest,j=>j.id!==done.id && terminal.has(j.stage));
      assert.equal(next.stage,'published',JSON.stringify(next.attempts));
      assert.notEqual(next.requestId,done.requestId);
      assert.notEqual(next.triggerEventId,done.triggerEventId);
      assert.equal(scenario.turns,3);
    });

    await t.test('最终状态第一次落盘失败后重存，重启不会把已退回的草稿当成仍在写作',async ()=>{
      const w=worldFixture(api);
      const rename=fs.rename,scenario=setScenario(w.target,()=>{throw Error('本轮未提交内容。');});
      let hits=0;
      fs.rename=async (from,to)=>{
        if(!hits && typeof to==='string' && to.startsWith(root+path.sep) && path.basename(to)==='state.json') {
          const data=await json(from);
          if(data.stage==='failed' && data.request.target.worldId===w.target.worldId) {
            hits++;
            throw Object.assign(Error('模拟一次写盘干扰'),{code:'EIO'});
          }
        }
        return rename(from,to);
      };
      syncBuiltinESMExports();
      try {
        await w.ask();
        const failed=await settled(w.latest);
        assert.equal(failed.stage,'failed');
        await waitFor(()=>state(failed.id),j=>j.stage==='failed');
        assert.equal(hits,1);
        const log=await waitFor(()=>events(failed.id),rows=>rows.some(e=>e.event.kind==='settled_retry'));
        assert.equal(log.at(-1).event.stage,'failed');
        assert.equal(log.at(-1).event.errorCode,'EIO');
        assert.equal(scenario.turns,2);
        const restored=await import('../src/server/journeys.mjs?write-fault');
        await restored.restoreJobs();
        assert.equal(restored.directorFor(w.target).latest.stage,'failed');
        assert.ok(!(await readdir(dir(failed.id))).some(f=>/^state\..*\.tmp$/.test(f)));
      } finally {
        fs.rename=rename;
        syncBuiltinESMExports();
      }
    });
    await t.test('雾瀑水磨 · 旧版把问路文字误判为连边，升级后续写和重试都须复审修订稿',async ()=>{
      for(const sameJob of [true,false]) {
        const w=worldFixture(api);
        let first,second,reads=0;
        const scenario=setScenario(w.target,({request,recovery})=>{
          if(!first)return first=mistMill(request);
          assert.ok(recovery.fullRevision);
          second=structuredClone(first);
          Object.assign(second.proposal.content,{next:'回断旗关打听雾铃花的旧调。',privateReply:millIssue.replacement});
          return second;
        },{schema:await import('../src/server/journey-agent.mjs'),afterCapture:recovery=>{
          if(recovery.fullRevision)throw Error('完整修订改动了原稿中的剧情连边。');
        },review:(_,{prompt})=>{
          if(++reads===1)return {issues:[{...millIssue,replacement:null}]};
          assert.ok(prompt.includes(millIssue.replacement));
          assert.ok(!prompt.includes(millIssue.quote));
          return {issues:[]};
        }});
        assert.ok((await w.game.perform(d=>d.changeDestination(millWish))).ok);
        await w.pulse();
        const blocked=await settled(w.latest);
        assert.equal(blocked.stage,'failed',JSON.stringify(blocked.attempts));
        assert.equal(reads,1,JSON.stringify(blocked.attempts));
        const archived=await waitFor(()=>state(blocked.id),j=>j.stage==='failed');
        const [initial,repair]=archived.attempts;
        assert.equal(repair.artifact.parentArtifactHash,initial.artifact.sha256);
        assert.deepEqual(await artifact(blocked,repair.artifact),second);
        assert.equal(archived.production.checkpoint.artifact.sha256,initial.artifact.sha256);
        archived.production.checkpoint.dependencies.validatorVersion='v-before-playbook-copy';
        await writeFile(path.join(dir(blocked.id),'state.json'),JSON.stringify(archived));
        const upgraded=await import('../src/server/journeys.mjs?old-mill-'+sameJob);
        await upgraded.restoreJobs('upgrade');
        const latest=()=>upgraded.directorFor(w.target).latest;
        assert.equal(latest().canRecheck,true,JSON.stringify([latest().stage,latest().canResume,repair.error,
          archived.production.checkpoint.pendingRepair?.kind,archived.stage]));
        if(sameJob) {
          await w.pulse(upgraded);
          await upgraded.resumeJourney({...w.target,jobId:blocked.id});
        } else await w.pulse(upgraded,{retryId:blocked.id,buildId:'modern-mill'});
        const done=await waitFor(latest,j=>(sameJob || j.id!==blocked.id)&&terminal.has(j.stage));
        assert.equal(done.stage,'published',JSON.stringify(done.attempts));
        await recorded(done.id);
        assert.equal(scenario.turns,2);
        assert.equal(reads,2);
        const last=(await state(done.id)).attempts.at(-1);
        assert.equal(last.kind,'revalidate');
        assert.deepEqual(last.providerCalls.map(call=>call.phase),['reviewing']);
        assert.equal(last.storyReview.draftHash,repair.artifact.sha256);
        assert.equal(done.requestId,blocked.requestId);
        const {region}=await packageAt(root,done.hash);
        assert.equal(region.episode.moments.at(-1).choices[0].witness.text,millIssue.replacement);
      }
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
