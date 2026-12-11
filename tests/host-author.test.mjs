import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import { hostAuthorMessage,hostAuthorTransport } from '../src/server/host-author.mjs';
import {virtualClock} from './fixtures/generation-clock.mjs';

test('只有与启动选择相符的会话能领取、交稿；取消后的旧回复无效',async()=>{
  const config={providerId:'antigravity',hostWorker:'first-chat',model:'example',explicitEffort:'high'};
  const controller=new AbortController(), events=[];
  const transport=hostAuthorTransport(config);
  const run=()=>transport.run({prompt:'写一站',phase:'author',signal:controller.signal,report:event=>events.push(event)});
  const task=run();
  const query={action:'next',worker:'first-chat',host:'antigravity',model:'example',effort:'high'};
  for(const mismatch of [{worker:'previous-chat'},{host:'cursor'},{model:'different'},{effort:'low'}])
    assert.equal(hostAuthorMessage({...query,...mismatch}),null);
  const work=hostAuthorMessage(query);
  assert.equal(work.prompt,'写一站');
  assert.equal(hostAuthorMessage(query).id,work.id);
  assert.equal(hostAuthorMessage({...query,worker:'other-chat'}),null);
  const reply={action:'reply',worker:query.worker,id:work.id,text:'{"ok":true}'};
  assert.throws(()=>hostAuthorMessage({...reply,worker:'other-chat'}));
  assert.throws(()=>hostAuthorMessage({...reply,text:'truncated'}));
  assert.deepEqual(hostAuthorMessage(reply),{accepted:true});
  assert.deepEqual(await task,{text:reply.text});
  assert.throws(()=>hostAuthorMessage(reply));
  assert.deepEqual(events.map(event=>event.hostActivity),['awaiting_claim','claimed','delivered']);
  assert.equal(events[1].modelReported,'example');
  assert.equal(events[1].effortConfirmed,'high');
  const later=run(),id=hostAuthorMessage(query).id;
  controller.abort();
  await assert.rejects(later,{name:'AbortError'});
  assert.deepEqual(events.at(-1).cancelReceipt,{state:'local_delivery_revoked',providerStopped:null,providerSessionResumable:false});
  assert.throws(()=>hostAuthorMessage({...reply,id}),/已撤回/);
  assert.equal(hostAuthorMessage({...query,worker:'unrelated-chat'}),null);
  assert.deepEqual(hostAuthorMessage(query),{id,cancelled:true});
  assert.equal(hostAuthorMessage(query),null);
});

test('跨聊天恢复首站草稿，普通续稿与超时追加都由当前聊天审读原稿',async t=>{
  const runtime=await mkdtemp(path.join(tmpdir(),'riverside-host-draft-'));
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'host',RIVERSIDE_AUTONOMY:'on'});
  const {selectLaunchAuthor}=await import('../src/server/author-settings.mjs');
  const api=await import('../src/server/journeys.mjs');
  const advance=virtualClock(t);
  const fixture=name=>readFile(new URL('./fixtures/historic-fixture-copy/'+name,import.meta.url),'utf8');
  const {target,accepted,events}=JSON.parse(await fixture('observation.json'));
  const {buildId}=JSON.parse(await fixture('source.json'));
  const draft=await fixture('draft.json');
  const status=()=>api.directorFor(target).latest;
  const update=items=>api.playerActivity({schemaVersion:2,target,events:items,observedAt:Date.now(),playing:true,
    snapshotStateRevision:accepted.snapshotStateRevision,snapshotEventSeq:accepted.snapshotEventSeq,
    worldSummary:accepted.worldSummary},buildId);
  const chat=(worker,model,effort)=>({worker,model,effort,host:'antigravity'});
  const original=chat('first-chat','original','high'),second=chat('second-chat','replacement','medium'),
    current=chat('third-chat','final','high');
  const launch=async author=>selectLaunchAuthor({route:'host',...author});
  const next=author=>hostAuthorMessage({action:'next',...author});
  const reply=(author,task,text)=>hostAuthorMessage({action:'reply',worker:author.worker,id:task.id,text});
  async function waitFor(read,label) {
    const until=performance.now()+8000;
    do {
      const value=read();
      if(value) return value;
      await delay(10);
    } while(performance.now()<until);
    assert.fail(label+' '+JSON.stringify(status()));
  }
  let control;
  try {
    await launch(original);
    await update(events.filter(event=>event.eventSeq<=accepted.snapshotEventSeq));
    const writing=await waitFor(()=>next(original),'原聊天领取写作');
    assert.equal(writing.phase,'author');
    reply(original,writing,draft);
    const firstReview=await waitFor(()=>next(original),'原聊天领取首稿审读');
    assert.equal(firstReview.phase,'review');
    const saved=status();
    assert.ok(saved.checkpoint.draftHash);
    control={...target,jobId:saved.id};

    // Changing chats leaves an in-flight turn with its owner until it has stopped.
    await launch(second);
    assert.equal(next(second),null);
    assert.equal(next(original).id,firstReview.id);
    const paused=await api.pauseJourney(control);
    assert.ok(paused.canResume && paused.budget.remainingProductionMs>0);
    assert.throws(()=>reply(original,firstReview,'{"issues":[]}'),/撤回/);
    assert.deepEqual(next(original),{id:firstReview.id,cancelled:true});
    await api.resumeJourney(control);
    const secondReview=await waitFor(()=>next(second),'新聊天领取原稿审读');
    assert.equal(secondReview.phase,'review');
    assert.equal(next(original),null);
    assert.equal(status().checkpoint.draftHash,saved.checkpoint.draftHash);

    advance(status().budget.remainingProductionMs);
    const expired=await waitFor(()=>{const s=status();return s.canResume && s.stage==='timed_out' && s;},'草稿停在制作时限');
    assert.equal(expired.budget.remainingProductionMs,0);
    assert.deepEqual(next(second),{id:secondReview.id,cancelled:true});
    await launch(current);
    await update([]);
    await assert.rejects(api.resumeJourney(control),/追加预算/);
    const added=120000;
    const resumed=await api.resumeJourney({...control,extensionMs:added});
    assert.equal(resumed.budget.remainingProductionMs,added);
    assert.deepEqual(resumed.budget.extensions.map(row=>row.addedMs),[added]);
    const finalReview=await waitFor(()=>next(current),'追加后由当前聊天领取');
    assert.equal(finalReview.phase,'review');
    assert.equal(next(second),null);
    assert.deepEqual(reply(current,finalReview,'{"issues":[]}'),{accepted:true});
    const published=await waitFor(()=>{const s=status();return s.stage==='published' && s;},'当前聊天完成首站');
    assert.equal(published.requestId,saved.requestId);
    assert.equal(published.unitId,saved.unitId);
    assert.equal(published.checkpoint.draftHash,saved.checkpoint.draftHash);
    assert.equal(published.authorConfig.model,current.model);
    assert.equal(published.authorConfig.explicitEffort,current.effort);
  } finally {
    if(control) await api.pauseJourney(control);
    await rm(runtime,{recursive:true,force:true,maxRetries:5,retryDelay:50});
  }
});
