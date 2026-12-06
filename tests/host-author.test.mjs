import assert from 'node:assert/strict';
import test from 'node:test';
import { hostAuthorMessage,hostAuthorTransport } from '../src/server/host-author.mjs';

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
