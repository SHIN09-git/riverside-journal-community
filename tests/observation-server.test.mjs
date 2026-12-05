import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, open, readFile, rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {newWorld,WorldStore} from '../src/world/store.ts';
import {authorWorld,factsForCandidate} from '../src/world/episodes.ts';

test('T01–T04 忙时回执、迟到与冲突摘要、自动取消和任务总期限', async () => {
  const temp = await mkdtemp(path.join(tmpdir(),'riverside-observe-'));
  Object.assign(process.env, {RIVERSIDE_RUNTIME_DIR:temp, RIVERSIDE_AGENT:'mock', RIVERSIDE_AUTONOMY:'on', RIVERSIDE_MOCK_MS:'900',RIVERSIDE_PENDING_OFFERS:'3'});
  const {restoreJobs, playerActivity, directorFor, cancelJourney} = await import('../src/server/journeys.mjs');
  const {offersFor} = await import('../src/server/packages.mjs');
  const state = newWorld('test'), target = {worldId:state.worldId,branchId:state.branchId};
  const catalog = new WorldStore(state).catalog;
  const world = authorWorld(state,catalog), facts=factsForCandidate(state,catalog);
  const event = (eventSeq, kind, category, payload) => ({
    ...target, schemaVersion:2, eventId:target.branchId + ':' + eventSeq, eventSeq, kind, category, payload, gameTick:0,
    actorId:'player', targetIds:['seed/town/merchant'], origin:'player', causeEventIds:[], factsChanged:['player.gold'], text:kind + '-' + eventSeq
  });
  const gather = event(2,'resources_gathered','gather',{item:'grain',amount:1});
  const buy = event(3,'goods_traded','trade',{side:'buy',item:'grain',amount:1,gold:4});
  const choice = event(4,'quest_transition','quest',{questId:'seed/supplies',stage:'completed',outcome:'kept'});
  const rest = event(5,'rested','rest',{elapsedTicks:1});
  const batch = (events, rev, seq, gold, extra={}) => ({
    schemaVersion:2,target,events,snapshotStateRevision:rev,snapshotEventSeq:seq,observedAt:Date.now(),playing:true,
    worldSummary:{world:{...world,seq,resources:{...world.resources,gold}},
      candidateFacts:{...facts,supplies:'kept',resources:{...facts.resources,gold}},quest:'kept',donated:0,known:[],leads:[],
      position:{x:19,y:10},gameTick:0,region:'河岸镇'}, ...extra
  });
  const submit = b => playerActivity(b, state.buildId);
  async function wait(predicate) {
    for (let i=0;i<400;i++) {
      const s = directorFor(target);
      if (s.latest?.stage === 'failed') throw Error(s.latest.error);
      if (predicate(s)) return s.latest;
      await sleep(15);
    }
    assert.fail(JSON.stringify(directorFor(target).recent.map(j => [j.number,j.stage,j.error])));
  }
  try {
    await restoreJobs();
    assert.deepEqual((await submit(batch([gather],5,2,5))).acceptedEventIds,[gather.eventId]);
    await wait(s => s.latest?.stage === 'running');
    assert.deepEqual((await submit(batch([choice,rest],9,5,1))).acceptedEventIds,[choice.eventId,rest.eventId]);
    const late = await submit(batch([buy],7,3,5,{observedAt:Date.now()-60000}));
    assert.deepEqual(late.acceptedEventIds,[buy.eventId]);
    assert.equal(late.latestSnapshotStateRevision,9);
    assert.deepEqual((await submit(batch([buy],7,3,5))).duplicateEventIds,[buy.eventId]);
    assert.equal(directorFor(target,choice.eventId).pendingSubjectEventId,choice.eventId);
    assert.equal(directorFor(target,gather.eventId).pendingSubjectEventId,undefined);
    assert.equal(directorFor(target,'another-branch:4').pendingSubjectEventId,undefined);
    const conflict = await submit(batch([],9,5,99));
    assert.equal(conflict.needsFullSync,true);
    assert.equal(directorFor(target,choice.eventId).pendingSubjectEventId,undefined);
    await submit(batch([],10,5,1));
    assert.equal(directorFor(target).total,1);
    const next = await wait(s => s.total===2 && s.latest.stage==='running');
    assert.ok(next.topicEventIds.includes(choice.eventId));
    assert.equal(directorFor(target,choice.eventId).pendingSubjectEventId,undefined);
    const saved = JSON.parse(await readFile(path.join(temp,'journeys',next.id,'state.json'),'utf8'));
    assert.deepEqual(saved.request.causeEventIds,[buy.eventId,choice.eventId,rest.eventId]);
    assert.deepEqual(saved.request.responseEventIds,[choice.eventId]);
    assert.deepEqual(saved.request.mergedEventIds,[rest.eventId]);
    assert.ok(!saved.request.consideredEventIds.includes(buy.eventId));
    assert.equal(saved.request.triggerEventId,choice.eventId);
    assert.deepEqual(saved.request.activity.causalEvents.map(e => e.eventSeq),[3,4,5]);
    assert.equal(saved.request.activity.world.resources.gold,1);
    assert.equal(saved.request.snapshotStateRevision,10);
    assert.equal((await cancelJourney({...target,branchId:crypto.randomUUID(),jobId:next.id})),null);
    const reader=await open(path.join(temp,'journeys',next.id,'state.json'),'r');
    const release=sleep(80).then(()=>reader.close());
    try {
      const cancelled=await cancelJourney({...target,jobId:next.id});
      assert.equal(cancelled.stage,'cancelled',cancelled.error);
    } finally { await release; }
    const tradeReply=await wait(s => s.total===3 && s.latest.stage==='published');
    assert.deepEqual(tradeReply.responseEventIds,[buy.eventId]);
    assert.equal((await offersFor(target)).length,2);
    process.env.RIVERSIDE_CONTENT_DEADLINE_MS='55';
    const timeout = event(6,'rested','rest',{elapsedTicks:1});
    await submit(batch([timeout],12,6,1));
    await wait(s => s.total===4 && s.latest.stage==='timed_out');
    assert.equal((await offersFor(target)).length,2);
    process.env.RIVERSIDE_CONTENT_DEADLINE_MS='5000';
    process.env.RIVERSIDE_MOCK_MS='200';
    const last = event(7,'clue_found','find',{clueId:'town-mark'});
    await submit(batch([last],13,7,1));
    await wait(s => s.total===5 && s.latest.stage==='published');
    await restoreJobs();
    const bad = {...last,payload:{clueId:'cargo-mark'}};
    const duplicate = await submit(batch([last,bad],13,7,1));
    assert.deepEqual(duplicate.duplicateEventIds,[last.eventId]);
    assert.equal(duplicate.rejected[0].eventId,last.eventId);
    assert.equal(directorFor(target).total,5);
    const {authorPageEvent}=await import('../src/server/journeys.mjs');
    const pageId=randomUUID(), start=Date.now()-7500;
    const read={pageId,sequence:1,startedAt:start,sampledAt:start+5000,fieldMs:3000,dialogueMs:1500,menuMs:500,closed:false};
    assert.deepEqual((await submit(batch([],13,7,1,{playReadings:[read]}))).acknowledgedReadings,[{pageId,sequence:1}]);
    const end={...read,sequence:2,sampledAt:start+7500,fieldMs:4200,closed:true};
    await authorPageEvent({clientId:pageId,target,playReadings:[end]},true);
    const { receiveObservations } = await import('../src/server/observations.mjs?restart');
    const recovered=await receiveObservations(batch([buy],7,3,5,{playReadings:[read]}),'test');
    assert.deepEqual(recovered.duplicateEventIds,[buy.eventId]);
    assert.deepEqual(recovered.acknowledgedReadings,[{pageId,sequence:2}]);
    const file=path.join(temp,'observations',target.worldId,target.branchId,'clock-'+pageId+'.json');
    assert.deepEqual(JSON.parse(await readFile(file,'utf8')),end);
    const altered=await receiveObservations(batch([],13,7,1,{playReadings:[{...end,sequence:3,fieldMs:0}]}),'test');
    assert.deepEqual(altered.acknowledgedReadings,[]);
    assert.deepEqual(JSON.parse(await readFile(file,'utf8')),end);
  } finally {
    if(path.dirname(temp)===path.resolve(tmpdir()) && path.basename(temp).startsWith('riverside-observe-'))
      await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:50});
  }
});
