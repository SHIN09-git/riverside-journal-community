import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {register} from 'node:module';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {transport} from './historic-replan-transport.mjs';
import {WorldStore,baseCatalog,face,newAdventure} from '../../src/world/store.ts';
import {distance} from '../../content/seed/regions.ts';
import {white} from '../../src/contracts/whitebriar.ts';
import {checkDescriptor,checkPayload} from '../../src/contracts/content.ts';
import {authorWorld,factsForCandidate} from '../../src/world/episodes.ts';

const [name='revision-1',root] = process.argv.slice(2);
if (!root) {
  // Standalone runs also let the launching process clean up after the replay exits.
  const directory=await mkdtemp(path.join(tmpdir(),'riverside-historic-replan-'));
  try {
    const child=spawn(process.execPath,['--import','tsx',fileURLToPath(import.meta.url),name,directory],
      {stdio:'inherit',windowsHide:true});
    const [code]=await once(child,'close');
    process.exitCode=code ?? 1;
  } finally { await rm(directory,{recursive:true,force:true}); }
  process.exit();
}
process.env.RIVERSIDE_RUNTIME_DIR = root;
process.env.RIVERSIDE_AGENT = 'deepseek';
process.env.RIVERSIDE_AUTONOMY = 'on';
register('./recovery-loader.mjs',import.meta.url,{data:{transport:'./historic-replan-transport.mjs'}});
const archive = fileURLToPath(new URL('./bakery-replan/',import.meta.url));
const json = async file=>JSON.parse(await readFile(file,'utf8'));
const {digest,assertBoundedRevision} = await import('../../src/server/generation-recovery.mjs');
let api = await import('../../src/server/journeys.mjs');
const {offersFor} = await import('../../src/server/packages.mjs');
const source = await json(path.join(archive,'observation.json'));
const save = await json(path.join(archive,'state.json'));
const texts = await Promise.all([1,2,3].map(n=>readFile(path.join(archive,'draft-'+n+'.json'),'utf8')));
const hashes = ['b690df862e80a26457427da98c5f056864c017ab9734427e50b96f86fdee4234',
  '93f0759e2a393274c3d7fc3ed9e60ddf35597877e567d70db749fa00baae82dd',
  '4f1a6ddf07a06ee3736ede26f4f0acb6983498add32165d61a31900c8031ded4'];
assert.deepEqual(texts.map(digest),hashes);
const [original,first,second] = texts;
assert.throws(()=>assertBoundedRevision(JSON.parse(original),JSON.parse(first)),/修订改动了/);
assert.throws(()=>assertBoundedRevision(JSON.parse(original),JSON.parse(second)),/修订改动了/);

const {target,buildId} = source;
const waitFor = async predicate=>{
  let value;
  const deadline=performance.now()+45_000;
  while (performance.now()<deadline) {
    value=await predicate();
    if (value) return value;
    await delay(10);
  }
  assert.fail('生产流程未到预期状态 '+JSON.stringify(api.directorFor(target).latest));
};
const latest = ()=>api.directorFor(target).latest;
const observation = {schemaVersion:2,target,playing:true,observedAt:Date.now(),events:source.batches.flatMap(row=>row.events)
  .sort((a,b)=>a.eventSeq-b.eventSeq),snapshotStateRevision:source.latest.snapshotStateRevision,
  snapshotEventSeq:source.latest.snapshotEventSeq,worldSummary:structuredClone(source.latest.worldSummary)};
const revised = JSON.parse(name==='revision-2'?second:first);
const checkpoint = ready=>path.join(root,'journeys',ready.id);
const currentState = ready=>json(path.join(checkpoint(ready),'state.json'));
const loadedArtifact = (ready,record)=>readFile(path.join(checkpoint(ready),record.path),'utf8');
const allEvents = async ready=>(await readFile(path.join(checkpoint(ready),'events.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
const output = process.env.RIVERSIDE_DESIGN_REPLAN_EVIDENCE;
const evidence = async (record,files={})=>{
  if (!output) return;
  const dir=path.join(output,name);
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,'回放记录.json'),JSON.stringify({mode:'archive_playthrough',realModelCalls:0,
    sourceBuild:buildId,historicalTarget:target,historicalHashes:hashes,...record},null,2)+'\n');
  await Promise.all(Object.entries(files).map(([file,text])=>writeFile(path.join(dir,file),text)));
};
const promise = {promiseId:'known-promise',regionId:'banner-pass',contentHash:'1'.repeat(64),acceptedEventId:target.branchId+':24',
  acceptedBy:'seed/white/ivy',state:'deferred',progressEventId:target.branchId+':24',effectIds:[],revisitRefs:[white.gate],
  targetRefs:[white.gate],defer:{nextStepNodeId:'return',remaining:'回关门取一枚酬金。',withinParts:2,finalEffect:{kind:'gain',item:'gold',amount:1}}};
const mutations = {
  'prior-passage':()=>{revised.proposal.content.episode.moments[0].choices[0].next='choose-bread';},
  'accepted-promise':()=>{
    observation.worldSummary.world.promises=[promise];
    revised.proposal.content.episode.playContract.settlements=[{promiseId:promise.promiseId,acceptedEventId:promise.acceptedEventId,
      by:{nodeId:'finish-roll',choiceIndex:0},state:'abandoned'}];
  },
  intent:()=>{revised.proposal.content.episode.playContract.intentEventRefs=[target.branchId+':24'];},
  resources:()=>{revised.proposal.content.resources={herb:0,grain:0,gold:700};}
};
mutations[name]?.();
const altered=Boolean(mutations[name]);
const revisedText=altered?JSON.stringify(revised):name==='revision-2'?second:name==='same-reason'?original:first;
const inReplan = Promise.withResolvers(), release = Promise.withResolvers();
const replayDraft = async ({phase,capture})=>{
  if (phase==='author') return original;
  if (name==='restart') await capture(revisedText);
  inReplan.resolve();
  return name==='cancel' || name==='restart' ? release.promise : revisedText;
};

try {
  let previous;
  if (name==='prior-passage') {
    const ferry=await readFile(new URL('../../content/authoring/ferry-sample.json',import.meta.url),'utf8');
    transport.onDraft=()=>ferry;
    const submitted=await api.startJourney({target,intent:'问船工这一趟在哪里靠岸。',quest:'available',donated:0},buildId);
    const older=await waitFor(()=>{
      const job=api.journeyFor(target);
      return job?.stage==='published' && job;
    });
    await waitFor(async ()=>(await allEvents(submitted)).some(row=>row.event.kind==='staged'));
    const descriptor=path.join(root,'packages',older.hash,'descriptor.json');
    previous={hash:older.hash,jobId:older.id,descriptor,descriptorHash:digest(await readFile(descriptor)),calls:transport.calls.splice(0)};
  }
  transport.onDraft=replayDraft;
  const sent=await api.playerActivity(observation,buildId);
  assert.equal(sent.rejected.length,0,JSON.stringify(sent));
  const open=await waitFor(()=>latest()?.id && latest());
  if (name==='cancel' || name==='restart') {
    await inReplan.promise;
    const stopped=await (name==='cancel'?api.cancelJourney:api.pauseJourney)({...target,jobId:open.id});
    assert.equal(stopped.stage,name==='cancel'?'cancelled':'suspended');
    assert.equal(stopped.cancelState,'confirmed_stopped');
    release.resolve(revisedText);
    await waitFor(async ()=>(await allEvents(open)).some(row=>row.event.kind==='late_artifact_ignored'));
    const before=await currentState(open);
    assert.equal(before.production.checkpoint.pendingRepair.grant.parentArtifactHash,hashes[0]);
    assert.equal(before.production.checkpoint.artifact.sha256,hashes[0]);
    api=await import('../../src/server/journeys.mjs?historic-replan-restart');
    await api.restoreJobs();
    if (name==='cancel') {
      const restored=await api.resumeJourney({...target,jobId:open.id});
      assert.equal(restored.stage,'cancelled');
      assert.equal(restored.canResume,false);
      assert.deepEqual(await offersFor(target,true),[]);
      assert.equal(transport.calls.length,2);
      await evidence({budget:restored.budget,stop:before.production.stop,calls:transport.calls,events:await allEvents(open),offers:[]});
    } else {
      const resumed=await api.resumeJourney({...target,jobId:open.id});
      assert.equal(resumed.requestId,stopped.requestId);
      assert.ok(resumed.budget.productionBudgetUsedMs>=stopped.budget.productionBudgetUsedMs);
    }
  }

  if (name!=='cancel') {
    const final=await waitFor(()=>['published','failed'].includes(latest()?.stage) && latest());
    const terminalEvent=final.stage==='published'?'staged':'failed';
    await waitFor(async ()=>(await allEvents(final)).some(row=>row.event.kind===terminalEvent));
    const saved=await currentState(final);
    const [start,replan] = saved.attempts;
    const firstCheck = JSON.parse(await loadedArtifact(final,start.validation));
    assert.equal(start.artifact.sha256,hashes[0]);
    assert.equal(firstCheck.baseArtifactHash,hashes[0]);
    assert.equal(firstCheck.errors[0].code,'equivalent_choices');
    assert.deepEqual(firstCheck.errors[0].designScope,{nodeIds:['choose-bread'],choiceIndexes:[0,1]});
    assert.equal(replan.kind,'design_replan');
    assert.equal(replan.parentAttemptId,start.token);
    assert.equal(replan.designReplan.requestId,final.requestId);
    assert.equal(replan.designReplan.intentRevision,25);
    assert.equal(replan.designReplan.parentArtifactHash,hashes[0]);
    assert.equal(replan.designReplan.budgetRemainingMs<=final.budget.approvedProductionLimitMs,true);
    assert.equal(saved.production.attemptPolicy.perUnit,2);
    assert.equal(saved.attempts.flatMap(attempt=>attempt.providerCalls ?? []).length,transport.calls.length);
    assert.deepEqual(transport.calls.map(call=>call.phase),final.stage==='published'?['author','design_replan','review']:['author','design_replan']);
    const events=await allEvents(final);
    const offers=await offersFor(target,true);
    if (altered || name==='same-reason') {
      assert.equal(final.stage,'failed',JSON.stringify(saved.attempts));
      assert.deepEqual(offers.map(offer=>offer.contentHash),previous?[previous.hash]:[]);
      if (previous) assert.equal(digest(await readFile(previous.descriptor)),previous.descriptorHash);
      const observationFile=path.join(root,'observations',target.worldId,target.branchId,'latest.json');
      assert.deepEqual((await json(observationFile)).worldSummary,observation.worldSummary);
      assert.equal(saved.production.checkpoint.artifact.sha256,hashes[0]);
      assert.equal(saved.production.checkpoint.pendingRepair.rejected,true);
      const resume=await api.resumeJourney({...target,jobId:final.id});
      assert.equal(resume.stage,'failed');
      assert.equal(resume.canResume,false);
      assert.equal(resume.budget.approvedProductionLimitMs,final.budget.approvedProductionLimitMs);
      assert.equal(transport.calls.length,2);
      let retry;
      if (name==='same-reason') {
        await api.playerActivity({...observation,events:[],observedAt:Date.now(),retryId:final.id},buildId);
        const repeated=await waitFor(()=>{
          const job=latest();
          return job?.id!==final.id && job?.stage==='failed' && job;
        });
        await waitFor(async ()=>(await allEvents(repeated)).some(row=>row.event.kind==='failed'));
        assert.equal(repeated.requestId,final.requestId);
        assert.equal(repeated.unitId,final.unitId);
        assert.equal(repeated.attempts.length,0);
        assert.equal(transport.calls.length,2);
        assert.ok(repeated.budget.productionBudgetUsedMs>=resume.budget.productionBudgetUsedMs);
        assert.equal(repeated.budget.approvedProductionLimitMs,resume.budget.approvedProductionLimitMs);
        retry={jobId:repeated.id,requestId:repeated.requestId,unitId:repeated.unitId,attempts:repeated.attempts,
          budget:repeated.budget,events:await allEvents(repeated)};
      }
      await evidence({requestId:final.requestId,attemptPolicy:saved.production.attemptPolicy,budget:final.budget,
        original:start.artifact,diagnostic:firstCheck,rejected:replan.validation,calls:transport.calls,events,offers,
        protectedHistory:observation.worldSummary.candidateFacts,protectedPromises:observation.worldSummary.world.promises,
        retry,
        ...(previous && {previousPackage:{contentHash:previous.hash,jobId:previous.jobId,
          descriptorHashBefore:previous.descriptorHash,descriptorHashAfter:digest(await readFile(previous.descriptor)),calls:previous.calls}})},
      {'被拒修稿.json':revisedText,'拒绝校验.json':await loadedArtifact(final,replan.validation)});
    } else {
      assert.equal(final.stage,'published',JSON.stringify(saved.attempts));
      assert.deepEqual(offers.map(offer=>offer.contentHash),[final.hash]);
      assert.equal(events.filter(row=>row.event.kind==='staged').length,1);
      const wantedHash=hashes[name==='revision-2'?2:1];
      assert.equal(replan.artifact.sha256,wantedHash);
      assert.equal(replan.artifact.parentArtifactHash,hashes[0]);
      assert.equal(saved.production.checkpoint.artifact.sha256,wantedHash);
      if (name==='restart') assert.equal(saved.attempts[2].kind,'revalidate');
      const history=await play(final,offers[0]);
      await evidence({requestId:final.requestId,unitId:final.unitId,budget:final.budget,attemptPolicy:saved.production.attemptPolicy,
        calls:transport.calls,grant:replan.designReplan,original:start.artifact,revised:replan.artifact,
        diagnostic:firstCheck,events,offers,history},
      {'拒稿校验.json':await loadedArtifact(final,start.validation),'通过校验.json':await loadedArtifact(final,saved.attempts.at(-1).validation),
        '发布回执.json':await readFile(path.join(checkpoint(final),'package-receipt.json'),'utf8')});
    }
  }
} finally {
  release.resolve(revisedText);
}

async function play(done,offer) {
  const file=name=>readFile(path.join(root,'packages',done.hash,name));
  const descriptor=await checkDescriptor(JSON.parse(await file('descriptor.json')),done.hash);
  const pack=await checkPayload(descriptor,new Map(await Promise.all(descriptor.payloadFiles.map(async entry=>[entry.path,await file(entry.path)]))));
  const {source:metadata,target:saveTarget,...retained}=save;
  const state={...newAdventure(buildId),...retained,...saveTarget};
  state.facts.visited=[white.village,white.pass];
  const events=[];
  const persist=async (_before,_after,batch)=>{events.push(...batch);};
  const game=new WorldStore(state,baseCatalog(state),persist);
  const activated=await game.activate(pack,persist,offer);
  assert.equal(activated.phase,'active',JSON.stringify(activated));
  const {regionId,activationId}=activated.ref;
  const decision=game.state.offerDecisions[done.hash], receipt=await api.confirmOffer(decision);
  assert.deepEqual(await api.confirmOffer(decision),receipt);
  assert.equal((await game.activate(pack,persist,offer)).ref.activationId,activationId);
  const walkTo=async (region,place)=>{
    const route=game.catalog.route(region,game.state.player,tile=>distance(tile,place)===1);
    assert.ok(route,'路线走不到 '+place.id);
    for (const tile of route) assert.ok(await game.perform(draft=>draft.step(face(draft.state.player,tile))));
  };
  await walkTo(white.pass,game.catalog.locate(white.gate).place);
  assert.equal((await game.perform(draft=>draft.takePassage(regionId))).ok,true);
  const local=id=>game.catalog.get(regionId).places.find(place=>place.id.endsWith('/'+id));
  await walkTo(regionId,local('baker'));
  assert.ok((await game.perform(draft=>draft.decide(regionId,'ask-baker',0))).ok);
  await walkTo(regionId,local('bread-box'));
  const branch=name==='revision-2'?1:0, terminal=name==='revision-2'?'pack-oat':'finish-roll';
  assert.ok((await game.perform(draft=>draft.decide(regionId,'choose-bread',branch))).ok);
  assert.ok((await game.perform(draft=>draft.decide(regionId,terminal,0))).ok);
  const after=game.state.eventSeq;
  assert.equal((await game.perform(draft=>draft.decide(regionId,terminal,0))).ok,false);
  assert.equal(game.state.eventSeq,after);
  assert.deepEqual(game.state.player.bag,save.player.bag);
  assert.equal(game.state.player.gold,save.player.gold);
  assert.equal(game.state.activePackages.filter(ref=>ref.contentHash===done.hash).length,1);
  assert.equal(events.filter(event=>event.kind==='choice_committed' && event.payload.nodeId===terminal).length,1);
  const effects=Object.values(game.state.edits.evidence);
  assert.ok(effects.length && effects.some(effect=>effect.text.includes(branch?'燕麦饼':'圆面包')));
  const s=game.state;
  await api.playerActivity({schemaVersion:2,target,observedAt:Date.now(),playing:true,events:events.map(event=>({...event,recordedAt:Date.now()})),
    snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,worldSummary:{...observation.worldSummary,
      region:game.catalog.get(regionId).name,world:authorWorld(s,game.catalog),candidateFacts:factsForCandidate(s,game.catalog),
      position:{x:s.player.x,y:s.player.y},gameTick:s.gameTick}},buildId);
  assert.equal(latest().entryState,'active');
  return {contentHash:done.hash,regionId,activationId,decision,receipt,branch,terminal,effects,events,sourceBag:save.player.bag,
    unchangedGold:s.player.gold,afterSequence:after,entry:latest().times,fixtureSaveExcerpt:metadata.sha256};
}
