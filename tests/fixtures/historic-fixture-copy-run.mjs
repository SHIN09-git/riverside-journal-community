import assert from 'node:assert/strict';
import {register} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {transport} from './historic-replan-transport.mjs';
import {checkDescriptor,checkPayload} from '../../src/contracts/content.ts';
import {white} from '../../src/contracts/whitebriar.ts';
import {baseCatalog,face,newAdventure,WorldStore} from '../../src/world/store.ts';
import {whiteBattle} from '../../src/world/whitebriar.ts';
import {distance} from '../../content/seed/regions.ts';

const [mode,root]=process.argv.slice(2);
if (!root) {
  // Standalone replays need the same lifetime as the test runner. A terminal
  // event may still be followed by queued writes to the journey directory.
  const directory=await mkdtemp(path.join(tmpdir(),'riverside-fixture-copy-'));
  try {
    const child=spawn(process.execPath,['--import','tsx',fileURLToPath(import.meta.url),mode,directory],
      {stdio:'inherit',windowsHide:true});
    const [code]=await once(child,'close');
    process.exitCode=code ?? 1;
  } finally { await rm(directory,{recursive:true,force:true,maxRetries:3}); }
  process.exit();
}
process.env.RIVERSIDE_RUNTIME_DIR=root;
process.env.RIVERSIDE_AGENT='deepseek';
process.env.RIVERSIDE_AUTONOMY='on';
register('./recovery-loader.mjs',import.meta.url,{data:{transport:'./historic-replan-transport.mjs'}});
const api=await import('../../src/server/journeys.mjs');
const {offersFor}=await import('../../src/server/packages.mjs');
const {applyDraftPatch,digest,fixtureCopyDiagnostics}=await import('../../src/server/generation-recovery.mjs');
const archived=file=>readFile(new URL('./historic-fixture-copy/'+file,import.meta.url),'utf8');
const [source,observations]=await Promise.all(['source.json','observation.json'].map(file=>archived(file).then(JSON.parse)));
const contents=new Map(await Promise.all(Object.entries(source.sourceFiles).map(async ([file,meta])=>{
  const text=await archived(file);
  assert.equal(digest(text),meta.sha256);
  return [file,text];
})));
const original=contents.get('draft.json'), review=JSON.parse(contents.get('review.json'));
const raw=JSON.parse(original), partial=contents.get('incomplete-reply.txt');
const actor=raw.proposal.content.episode.site.people[2];
assert.throws(()=>JSON.parse(partial),SyntaxError);
assert.equal(actor.id,'door');
const savedActorText=partial.slice(partial.indexOf('"id": "door"'),partial.indexOf('"id": "yard"'));
const savedValue=key=>JSON.parse(savedActorText.match(new RegExp('"'+key+'":\\s*("(?:[^"\\\\]|\\\\.)*")'))[1]);
const allowed=fixtureCopyDiagnostics(raw,review.issues), paths=allowed.map(issue=>issue.pointer);
const person='/proposal/content/episode/site/people/2';
assert.deepEqual(paths,[person+'/name',person+'/text']);
const patch={baseDraftHash:source.sourceFiles['draft.json'].sha256,operations:allowed.map(issue=>({
  op:'replace',path:issue.pointer,oldValue:issue.oldValue,value:savedValue(issue.pointer.split('/').at(-1))
}))};
const base={sha256:patch.baseDraftHash}, apply=fix=>applyDraftPatch(base,raw,fix,paths,allowed);
const expected=structuredClone(raw), door=expected.proposal.content.episode.site.people[2];
assert.equal(savedValue('name'),'围棚的门');
assert.equal(savedValue('text'),'围棚的木门上装着一道铁闩，门框上留着风雨的痕迹。');
Object.assign(door,{name:savedValue('name'),text:savedValue('text')});
assert.deepEqual(apply(patch),expected);
const forbidden={op:'replace',path:person+'/fixture/initial',oldValue:'closed',value:'open'};
assert.throws(()=>apply({...patch,baseDraftHash:'f'.repeat(64)}),/另一份原稿/);
assert.throws(()=>apply({...patch,operations:[{...patch.operations[0],oldValue:'另一份门名'}]}),/旧值/);
assert.throws(()=>apply({...patch,operations:[{...patch.operations[1],path:person.replace('/2','/1')+'/text'}]}),/范围以外/);
assert.throws(()=>apply({...patch,operations:[forbidden]}),/范围以外/);
assert.throws(()=>apply({...patch,operations:[{...patch.operations[1],value:null}]}),/允许的操作/);
assert.throws(()=>apply({...patch,operations:[{...patch.operations[1],op:'remove'}]}),/允许的操作/);
assert.deepEqual(fixtureCopyDiagnostics(raw,[{...review.issues[0],quote:'原稿中没有这句话'}]),[]);
assert.deepEqual(fixtureCopyDiagnostics(raw,[{...review.issues[0],path:'episode.site.people[0].text',quote:'泥地'}]),[]);

const {target,accepted,latest,events}=observations;
const legacy=mode==='legacy-checkpoint';
let readings=0;
transport.onReview=()=>++readings===1 && !legacy?review:{issues:[]};
transport.onDraft=async ({phase,patch:request})=>{
  if (phase==='author') {
    if (mode==='late-premise') {
      await api.playerActivity({schemaVersion:2,target,events:events.filter(event=>event.eventSeq>accepted.snapshotEventSeq),
        observedAt:Date.now(),playing:true,snapshotEventSeq:latest.snapshotEventSeq,snapshotStateRevision:latest.snapshotStateRevision,
        worldSummary:latest.worldSummary},source.buildId);
      process.env.RIVERSIDE_AUTONOMY='off';
    }
    return original;
  }
  assert.equal(phase,'field_patch');
  assert.equal(request.baseDraftHash,base.sha256);
  assert.deepEqual(request.allowedPatchPaths,paths);
  assert.deepEqual(request.errors,allowed);
  assert.equal(Object.hasOwn(request,'draft'),false);
  return JSON.stringify(mode==='mechanical-edit'?{...patch,operations:[...patch.operations,forbidden]}:patch,null,2);
};

const waitFor=async read=>{
  const deadline=performance.now()+45_000;
  while(performance.now()<deadline) {
    const ready=await read();
    if (ready) return ready;
    await delay(10);
  }
  assert.fail('生产流程未到预期状态 '+JSON.stringify(api.directorFor(target).latest));
};
const json=async file=>JSON.parse(await readFile(file,'utf8'));
const passing=mode==='publish' || legacy;
const stale=mode==='late-premise';
const terminal=passing?'published':stale?'superseded':'failed';
const output=process.env.RIVERSIDE_FIXTURE_COPY_EVIDENCE;
await replay();
async function replay() {
  if (legacy) await prepareLegacyState();
  const ack=await api.playerActivity({schemaVersion:2,target,events:events.filter(event=>event.eventSeq<=accepted.snapshotEventSeq),
    observedAt:Date.now(),playing:true,snapshotEventSeq:accepted.snapshotEventSeq,snapshotStateRevision:accepted.snapshotStateRevision,
    worldSummary:accepted.worldSummary},source.buildId);
  assert.deepEqual(ack.rejected,[]);
  if (legacy) {
    const resumed=await api.resumeJourney({...target,jobId:source.jobId});
    assert.equal(resumed.requestId,source.requestId);
    assert.equal(resumed.budget.approvedProductionLimitMs,source.budget.approvedProductionLimitMs);
    assert.ok(resumed.budget.productionBudgetUsedMs>=500_000);
  }
  const done=await waitFor(()=>{
    const job=api.directorFor(target).latest;
    return ['published','failed','asset_gap','budget_exhausted','superseded'].includes(job?.stage) && job;
  });
  assert.equal(done.stage,terminal,JSON.stringify(done.attempts));
  const dir=path.join(root,'journeys',done.id);
  const readEvents=async ()=>(await readFile(path.join(dir,'events.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
  const journal=await waitFor(async ()=>{
    const rows=await readEvents();
    return rows.some(row=>row.event.kind===(passing?'staged':terminal)) && rows;
  });
  const saved=await json(path.join(dir,'state.json')), [initial,repair]=saved.attempts;
  const offers=await offersFor(target,true);
  if (stale) {
    assert.equal(saved.error,'线索中的人或物已经不在原处。');
    assert.equal(saved.production.checkpoint.artifact.sha256,base.sha256);
    assert.equal(readings,0);
    assert.deepEqual(offers,[]);
    assert.deepEqual(transport.calls.map(call=>call.phase),['author']);
    if (output) {
      const dir=path.join(output,mode);
      await mkdir(dir,{recursive:true});
      await writeFile(path.join(dir,'回放记录.json'),JSON.stringify({mode:'offline_archive_replay',realModelCalls:0,historical:source,
        requestId:done.requestId,initial:initial.artifact,stage:done.stage,reason:saved.error,readings,offers,calls:transport.calls,
        acceptedLocation:accepted.worldSummary.candidateFacts.locations[white.rowan],
        laterLocation:latest.worldSummary.candidateFacts.locations[white.rowan],journal},null,2)+'\n');
    }
  } else await checkRepair();

  async function checkRepair() {
    const artifact=record=>readFile(path.join(dir,record.path),'utf8');
    const firstValidation=JSON.parse(await artifact(initial.validation));
    const lastValidation=JSON.parse(await artifact(repair.validation));
    if (legacy) assert.equal(firstValidation.errors[0].code,'fixture_conflict');
    else assert.deepEqual(firstValidation.errors,allowed);
    assert.equal(firstValidation.baseArtifactHash,base.sha256);
    assert.equal(repair.kind,'repair');
    assert.equal(repair.parentAttemptId,initial.token);
    assert.equal(repair.patch.parentArtifactHash,base.sha256);
    assert.equal(journal.filter(row=>row.event.kind==='repair_selected').length,1);
    assert.ok(journal.every(row=>row.event.requestId===done.requestId));
    const expectedCalls=legacy?['field_patch','review']:['author','review','field_patch',...(passing?['review']:[])];
    assert.deepEqual(transport.calls.map(call=>call.phase),expectedCalls);
    const proof={};
    if (passing) {
      assert.deepEqual(offers.map(o=>o.contentHash),[done.hash]);
      assert.deepEqual(lastValidation.errors,[]);
      assert.deepEqual(JSON.parse(await artifact(repair.artifact)),expected);
      if (!legacy) proof.play=await play(done,offers[0]);
      proof.receipt=await waitFor(async ()=>{
        try { return await json(path.join(dir,'package-receipt.json')); }
        catch(error) { if (error.code!=='ENOENT') throw error; }
      });
    } else {
      assert.deepEqual(offers,[]);
      assert.equal(saved.production.checkpoint.artifact.sha256,base.sha256);
      assert.equal(lastValidation.repairRejected,true);
      assert.equal(lastValidation.errors[0].pointer,forbidden.path);
    }
    if (output) {
      const dir=path.join(output,mode);
      await mkdir(dir,{recursive:true});
      const record={mode:'offline_archive_replay',realModelCalls:0,historical:source,requestId:done.requestId,
        ...(legacy && {controlledState:'按旧格式构造尚未派发修稿的暂停快照，已计 500000 毫秒和一次候选写作。'}),
        budget:done.budget,calls:transport.calls,initial:initial.artifact,repair,offers,journal,...proof};
      await Promise.all(Object.entries({'回放记录.json':record,'审读与授权字段.json':firstValidation,
        '修订校验.json':lastValidation,'补丁.json':JSON.parse(await artifact(repair.patch)),
        ...(passing && {'合并稿.json':expected,'发布回执.json':proof.receipt})})
        .map(([file,value])=>writeFile(path.join(dir,file),JSON.stringify(value,null,2)+'\n')));
    }
  }
}

async function prepareLegacyState() {
  const {snapshotAuthorSettings}=await import('../../src/server/journey-agent.mjs');
  const request=JSON.parse(await archived('accepted-request.json'));
  request.authorConfig=snapshotAuthorSettings();
  const dir=path.join(root,'journeys',source.jobId), oldReview=JSON.parse(contents.get('rejection.json'));
  const artifact={path:source.sourceFiles['draft.json'].originalPath,sha256:base.sha256,jobId:source.jobId,
    kind:'draft',complete:true,draftRevision:1};
  const validation={path:source.sourceFiles['rejection.json'].originalPath,sha256:source.sourceFiles['rejection.json'].sha256,
    jobId:source.jobId,kind:'validation',complete:true};
  const write=async (file,bytes)=>{
    await mkdir(path.dirname(path.join(dir,file)),{recursive:true});
    await writeFile(path.join(dir,file),bytes);
  };
  await write(artifact.path,original);
  await write(validation.path,contents.get('rejection.json'));
  const token=artifact.path.split('/')[0].slice('attempt-'.length);
  const stop={state:'confirmed_stopped',reason:'pause',settledAt:Date.now(),providerSessionResumable:false};
  await write('state.json',JSON.stringify({id:source.jobId,request,stage:'suspended',source:'deepseek',buildId:source.buildId,
    attempt:1,attempts:[{number:1,token,kind:'author',artifact,validation,storyReview:{issues:review.issues},
      providerCalls:[{phase:'authoring'},{phase:'reviewing'}]}],times:{submitted:source.budget.requestStartedAt},
    budgetKind:'content',events:[],production:{requestId:source.requestId,unitId:source.jobId,sequence:0,status:'suspended',
      intentRevision:request.intentRevision,scope:request.productionScope,attemptPolicy:source.attemptPolicy,draftRevision:1,stop,checks:[],
      budget:{...source.budget,productionBudgetUsedMs:500_000},checkpoint:{artifact,validation,dependencies:oldReview.dependencies,
        pendingRepair:source.originalRepair}}},null,2));
  await api.restoreJobs();
}

async function play(done,offer) {
  const file=name=>readFile(path.join(root,'packages',done.hash,name));
  const descriptor=await checkDescriptor(JSON.parse(await file('descriptor.json')),done.hash);
  const pack=await checkPayload(descriptor,new Map(await Promise.all(descriptor.payloadFiles.map(async entry=>[entry.path,await file(entry.path)]))));
  const world=accepted.worldSummary.world, facts=accepted.worldSummary.candidateFacts;
  const state={...newAdventure(source.buildId),...target,eventSeq:accepted.snapshotEventSeq,stateRevision:accepted.snapshotStateRevision};
  const {gold,grain,herb}=facts.resources;
  Object.assign(state.player,{gold,bag:{grain,herb}});
  Object.assign(state.whitebriar,world.frontier,{alarm:true,sword:true,medicine:'kept',guardEvent:undefined});
  state.whitebriar.soldiers.forEach(foe=>{foe.hp=0;});
  state.intentEvents=facts.intents;
  const {regions,paused,...intent}=world.chapter;
  state.chapters=[intent];
  const emitted=[];
  const persist=async (_before,_after,batch)=>{emitted.push(...batch);};
  const game=new WorldStore(state,baseCatalog(state),persist);
  const activation=await game.activate(pack,persist,offer);
  assert.equal(activation.phase,'active',JSON.stringify(activation));
  await api.confirmOffer(game.state.offerDecisions[done.hash]);
  const {regionId}=activation.ref;
  const walk=async (to,adjacent=true)=>{
    const route=game.catalog.route(game.state.player.region,game.state.player,tile=>distance(tile,to)===(adjacent?1:0));
    assert.ok(route,'无法抵达 '+JSON.stringify(to));
    for(const tile of route) assert.ok(await game.perform(draft=>draft.step(face(draft.state.player,tile))));
  };
  const decide=async node=>{
    const result=await game.perform(draft=>draft.decide(regionId,node,0));
    assert.equal(result.ok,true,JSON.stringify(result));
  };
  await walk(game.catalog.locate(white.ivy).place);
  await decide('ivy-directions');
  await walk(game.catalog.get(white.village).exits.find(exit=>exit.to===white.pass),false);
  assert.equal(game.state.player.region,white.pass);
  const foe=whiteBattle(game.state).foes.find(foe=>foe.id===white.warden);
  Object.assign(game.state.player,{x:foe.x-1,y:foe.y});
  Object.assign(game.state.whitebriar.boss,{hp:2,pose:'stunned',struck:false});
  assert.ok((await game.perform(draft=>draft.attack(white.warden))).ok);
  assert.ok(game.state.whitebriar.victory);
  const loadedAfterVictory={...structuredClone(game.state),activePackages:[],offerDecisions:{}};
  const laterGame=new WorldStore(loadedAfterVictory,baseCatalog(loadedAfterVictory));
  const staleActivation=await laterGame.activate(pack,async()=>{},offer);
  assert.deepEqual(staleActivation,{phase:'stale',message:'线索中的人或物已经不在原处。'});
  await walk(game.catalog.locate(white.gate).place);
  assert.ok((await game.perform(draft=>draft.takePassage(regionId))).ok);
  const entry=()=>game.catalog.get(regionId).places;
  const locate=id=>entry().find(place=>place.id.endsWith('/'+id));
  await walk(locate('ruts'));
  await decide('track');
  await walk(locate('cart'));
  await decide('cart-note');
  await decide('read-note');
  await walk(locate('door'));
  const before=locate('door');
  assert.equal(before.fixture.state,'closed');
  await decide('door-ask');
  await decide('door-choice');
  const after=locate('door');
  assert.equal(after.fixture.state,'open');
  assert.equal(after.name,before.name);
  assert.equal(after.text,before.text);
  assert.equal(after.name,door.name);
  assert.equal(after.text,door.text);
  assert.ok(emitted.some(event=>event.kind==='choice_committed' && event.payload.nodeId==='door-choice'));
  assert.ok(locate('carrier'));
  assert.equal((await game.perform(draft=>draft.decide(regionId,'door-choice',0))).ok,false);
  return {activation:activation.ref,staleActivation,start:'在受理事实仍成立时激活。客户端测试从木桥村出发，之后用断旗关最后一击的控制局面打开大门。',
    before:{name:before.name,text:before.text,state:before.fixture.state},
    after:{name:after.name,text:after.text,state:after.fixture.state},events:emitted};
}
