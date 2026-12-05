import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {face,newWorld,WorldStore} from '../src/world/store.ts';
import {forkWorld} from '../src/world/versions.ts';
import {authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {seedCatalog} from '../content/seed/regions.ts';
import {river} from '../content/seed/water-day.ts';
import {latestProblem,observedCauses,relevantExperience} from '../src/server/candidates.mjs';

test('手动读档只继承截止点以前的因果，补发、重启和再次分支仍可追溯',async t=>{
  const temp=await mkdtemp(path.join(tmpdir(),'riverside-ancestry-'));
  process.env.RIVERSIDE_RUNTIME_DIR=temp;
  t.after(async()=>{
    if(path.dirname(temp)===path.resolve(tmpdir()) && path.basename(temp).startsWith('riverside-ancestry-'))
      await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:50});
  });
  let server=await import('../src/server/observations.mjs');
  const state=newWorld('test'),{worldId}=state,world=authorWorld(state,new WorldStore(state).catalog);
  const root={worldId,branchId:state.branchId},parent={worldId,branchId:randomUUID()},leaf={worldId,branchId:randomUUID()};
  const sibling={worldId,branchId:randomUUID()},foreign={worldId:randomUUID(),branchId:root.branchId};
  const at=(target,n)=>target.branchId+':'+n;
  const first={branchId:root.branchId,throughEventSeq:3},second={branchId:parent.branchId,throughEventSeq:5};
  const send=(target,seq,events,ancestry,extra)=>server.receiveObservations({
    schemaVersion:2,target,events,ancestry,snapshotStateRevision:seq,snapshotEventSeq:seq,observedAt:Date.now(),playing:false,
    worldSummary:{world,quest:'available',donated:0,known:[],leads:[],position:{x:0,y:0},gameTick:0,region:'北驿'},...extra
  },'test');
  const delivery=(target,seq,causes=[])=>({...target,schemaVersion:2,eventId:at(target,seq),eventSeq:seq,gameTick:0,
    recordedAt:Date.now(),actorId:'world',targetIds:['seed/road/freight'],origin:'world',causeEventIds:causes,factsChanged:[],category:'trade',
    text:'药担送达',kind:'shipment_arrived',payload:{load:'nursery',amount:1}});
  const receipt={...delivery(leaf,6,[at(parent,5)]),origin:'player',actorId:'player',text:'点名换药',kind:'supplies_exchanged',
    payload:{serviceId:'seed/road/freight',gave:'grain',got:'herb',amount:1,selectedLoad:'nursery'}};
  await send(root,4,[delivery(root,3,[at(root,2)]),delivery(root,4)]);
  await send(parent,7,[delivery(parent,5,[at(root,3)]),delivery(parent,7)],[first]);
  assert.deepEqual((await send(sibling,4,[delivery(sibling,4)],[first])).acceptedEventIds,[at(sibling,4)]);
  await send(foreign,1,[delivery(foreign,1)]);
  const ack=await send(leaf,6,[receipt],[first,second]);
  assert.deepEqual(ack.acceptedEventIds,[receipt.eventId]);
  const wronglyReplayed=await send(leaf,6,[delivery(leaf,5),{...receipt,eventId:at(root,2)}]);
  assert.deepEqual(wronglyReplayed.acceptedEventIds,[]);
  assert.deepEqual(wronglyReplayed.rejected.map(e=>e.eventId),[at(leaf,5),at(root,2)]);
  const chain=[receipt.eventId,at(parent,5),at(root,3),at(root,2)];
  const excluded=[at(root,4),at(parent,7),at(sibling,4),at(foreign,1)];
  const branch=()=>server.observationsFor(leaf);
  const trace=()=>observedCauses(branch(),[receipt.eventId,...excluded]);
  assert.deepEqual(trace(),chain.slice(0,-1));
  await send(root,4,[delivery(root,2)]);
  assert.deepEqual(trace(),chain);
  const beforeArchive=server.observationsFor(parent).latest;
  const missed=delivery(parent,4),late=delivery(parent,6),tooEarly=delivery(parent,3);
  const transfer=(target,events)=>server.receiveCheckpointEvents({target,restoredBranchId:leaf.branchId,events});
  const partial=await transfer(parent,[missed,late,tooEarly,delivery(sibling,4)]);
  assert.deepEqual(partial.acceptedEventIds,[at(parent,4)]);
  assert.deepEqual(partial.rejected.map(e=>e.eventId),[at(parent,6),at(parent,3),at(sibling,4)]);
  assert.deepEqual((await transfer(parent,[missed])).duplicateEventIds,[at(parent,4)]);
  assert.deepEqual(server.observationsFor(parent).latest,beforeArchive);
  assert.equal(server.observationsFor(parent).playing,false);
  assert.equal(branch().inheritedEvent(at(parent,4))?.eventId,missed.eventId);
  assert.equal(branch().inheritedEvent(at(parent,6)),undefined);
  await assert.rejects(transfer(sibling,[delivery(sibling,4)]),/没有继承/);
  await assert.rejects(transfer(foreign,[delivery(foreign,1)]),/没有继承/);
  assert.deepEqual([...branch().events.keys()],[receipt.eventId]);
  for(const id of excluded) assert.match(latestProblem({candidate:{causeEventIds:[id]}},branch()),/因果记录/);
  const related=()=>relevantExperience(branch(),[],[receipt]).relatedHistory;
  const shared=()=>related().find(e=>e.id===missed.eventId);
  assert.deepEqual(related().map(e=>e.id),[at(root,2),at(root,3),missed.eventId,at(parent,5)]);
  assert.equal(shared()?.relation,'shared-target');assert.equal(shared()?.text,missed.text);
  assert.ok(related().filter(e=>e.id!==missed.eventId).every(e=>e.relation==='cause'));
  await assert.rejects(send(leaf,6,[],[{...first,throughEventSeq:4},second]),/不能更改存档来源/);
  assert.throws(()=>send(leaf,6,[],[{branchId:leaf.branchId,throughEventSeq:6}]),/来源分支/);
  const installed=[{hash:'a'.repeat(64),name:'林地旧账',anchor:'seed/woods/sign',novelty:{
    operation:'work',decision:'exchange',completion:'receipt',space:'road',effects:['evidence'],rhythm:'return',relation:'trade',structure:'b'.repeat(64)}}];
  assert.equal((await send(leaf,6,[],undefined,{installedPlay:installed})).needsFullSync,false);
  await send(leaf,5,[],undefined,{installedPlay:[]});
  assert.deepEqual(branch().latest.installedPlay,installed);
  server=await import('../src/server/observations.mjs?cold-ancestry');
  const reloaded=await send(leaf,6,[receipt]);
  assert.deepEqual(reloaded.duplicateEventIds,[receipt.eventId]);
  assert.deepEqual(trace(),chain);
  assert.equal(shared()?.relation,'shared-target','重启读取历史时仍须找回同处的独立往事');
  assert.deepEqual([...server.observedBranches()].map(b=>b.target),[leaf]);
  assert.deepEqual(branch().latest.installedPlay,installed);
  const jobId=randomUUID(),dir=path.join(temp,'journeys',jobId);
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,'state.json'),JSON.stringify({id:jobId,times:{submitted:Date.now()},stage:'failed',
    request:{target:leaf,triggerEventId:receipt.eventId,causeEventIds:[...chain,...excluded]}}));
  const {readPlayReport}=await import('../scripts/play-report.mjs');
  const report=await readPlayReport(temp,leaf),job=report.jobs[0];
  assert.equal(report.acceptedEvents,1);assert.deepEqual(report.play.actionsByKind,{supplies_exchanged:1});
  assert.equal(job.trigger.id,receipt.eventId);assert.equal(job.causes[0].checkpointBranch,undefined);
  for(const past of job.causes.slice(1,chain.length)) {
    assert.equal(past.kind,'shipment_arrived');assert.equal(past.checkpointBranch,past.id.split(':')[0]);
    assert.ok(past.at>0 && past.acceptedAt>0);
  }
  assert.deepEqual(job.causes.slice(chain.length),excluded.map(id=>({id,at:null,acceptedAt:null})));
  await t.test('读档后再找同一位居民，早期存档里只记在她名下的见闻可以找回',async()=>{
    const old={...delivery(root,1),kind:'choice_committed',origin:'player',actorId:'player',text:'何青收下了你托她照看的药根。',
      targetIds:['river/old-nursery/scene'],payload:{opportunityId:'river/old-nursery/scene',nodeId:'plant',option:0,terminal:true}};
    await send(root,4,[old]);
    const present={...delivery(leaf,7),kind:'help_declined',origin:'player',actorId:'player',targetIds:[river.grower],
      text:'你告诉何青这回不补种。',payload:{serviceId:'nursery'}};
    const people=world.people.map(p=>p.entityId===river.grower?{...p,witnessed:[old.eventId,...excluded]}:p);
    await send(leaf,7,[present],undefined,{worldSummary:{...branch().latest.worldSummary,world:{...world,people}}});
    const history=relevantExperience(branch(),[],[present]).relatedHistory;
    assert.deepEqual(history.map(e=>[e.id,e.relation,e.text]),[[old.eventId,'witnessed',old.text]]);
    assert.deepEqual(observedCauses(branch(),[present.eventId]),[present.eventId]);
    assert.ok(!branch().events.has(old.eventId));
    const snapshot={...branch().latest.worldSummary,world:{...world,tracked:old.payload.opportunityId}};
    await send(leaf,8,[],undefined,{worldSummary:snapshot,snapshotEventSeq:7});
    assert.deepEqual(relevantExperience(branch(),[],[present]).relatedHistory.map(e=>[e.id,e.relation]),[[old.eventId,'tracked']]);
  });
  await t.test('上次读取的进度还有人在玩时保留其作者，最后一个窗口离开后接续当前进度',async()=>{
    Object.assign(process.env,{RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'650'});
    const {playerActivity,authorPageEvent,directorFor}=await import('../src/server/journeys.mjs');
    const recorded=[],w=new WorldStore(newWorld('test'),seedCatalog,async(_a,_b,items)=>recorded.push(...items));
    const targetOf=w=>({worldId:w.state.worldId,branchId:w.state.branchId});
    const observe=(w,playing,clientId,events=[])=>playerActivity({schemaVersion:2,target:targetOf(w),playing,clientId,events,
      ancestry:w.state.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),observedAt:Date.now(),
      snapshotEventSeq:w.state.eventSeq,snapshotStateRevision:w.state.stateRevision,
      worldSummary:{world:authorWorld(w.state,w.catalog),candidateFacts:factsForCandidate(w.state,w.catalog),known:[],leads:w.storyLeads(),
        quest:'available',donated:0,region:'河岸镇',position:{x:w.state.player.x,y:w.state.player.y},gameTick:0}},'test');
    await w.perform(d=>d.chooseElder('reeds'));await observe(w,false,undefined,recorded);
    const older=new WorldStore(forkWorld(w.state)),current=new WorldStore(forkWorld(w.state));
    const first={target:targetOf(older),clientId:randomUUID()},second={...first,clientId:randomUUID()},active={target:targetOf(current),clientId:randomUUID()};
    const stage=(s)=>directorFor(targetOf(s)).latest?.stage;
    async function wait(s,expected) {
      for(let i=0;i<220;i++) {
        if(stage(s)===expected) return;
        await delay(15);
      }
      assert.equal(stage(s),expected);
    }
    await authorPageEvent(first);await authorPageEvent(second);await observe(older,true,second.clientId);
    await wait(older,'running');await authorPageEvent(first,true);
    await authorPageEvent(active);await observe(current,true,active.clientId);
    assert.equal(stage(older),'running');assert.equal(stage(current),undefined);
    await authorPageEvent(second,true);await observe(current,true,active.clientId);
    assert.equal(stage(older),'cancelled');await wait(current,'published');
    const answer=directorFor(active.target).latest;
    assert.equal(answer.triggerEventId,recorded[0].eventId);
    assert.equal(answer.target.branchId,current.state.branchId);
    assert.equal(directorFor(first.target).total,1);
  });
  await t.test('新电脑上的旧存档，以本次真正过路为依据，未收到的开路记录不算证据',async()=>{
    Object.assign(process.env,{RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'25'});
    const {playerActivity,directorFor}=await import('../src/server/journeys.mjs');
    const original=new WorldStore(newWorld('test'));
    const gate=original.catalog.locate(river.gate).place;
    Object.assign(original.state.player,{region:'town',x:gate.x+1,y:gate.y});
    assert.ok(original.workAtWater(river.gate,'mill').ok);
    const missing=original.state.waterDay.allocationEvent;
    const exit=original.catalog.connections[river.oldCanal].ends.find(port=>port.region==='road');
    Object.assign(original.state.player,exit.arrival,{region:exit.region});
    const events=[],w=new WorldStore(forkWorld(original.state),original.catalog,async(_previous,_next,batch)=>events.push(...batch));
    assert.ok(await w.perform(d=>d.step(face(exit.arrival,exit.tile))));
    const [walk]=events;
    assert.equal(walk.payload.firstPassage,true);assert.deepEqual(walk.causeEventIds,[missing]);
    const s=w.state,target={worldId:s.worldId,branchId:s.branchId};
    const ack=await playerActivity({schemaVersion:2,target,playing:true,events,observedAt:Date.now(),
      ancestry:s.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),
      snapshotEventSeq:s.eventSeq,snapshotStateRevision:s.stateRevision,
      worldSummary:{world:authorWorld(s,w.catalog),candidateFacts:factsForCandidate(s,w.catalog),known:[],leads:w.storyLeads(),
        quest:'available',donated:0,region:'林地',position:{x:s.player.x,y:s.player.y},gameTick:s.gameTick}},'test');
    assert.ok(ack.acceptedEventIds.includes(walk.eventId));
    const latest=()=>directorFor(target).latest;
    for(let i=0;i<180 && !['published','failed'].includes(latest()?.stage);i++) await delay(15);
    assert.equal(latest()?.stage,'published',latest()?.error ?? '这次过路应能引出新的行动');
    assert.equal(latest().basis.eventId,walk.eventId);
    assert.deepEqual(latest().deliveredCauseIds,[walk.eventId]);
  });
});
