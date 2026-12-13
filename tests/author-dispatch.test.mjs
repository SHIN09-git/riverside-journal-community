import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {Authors} from '../src/server/authors.mjs';
import {AuthorUsage} from '../src/server/author-usage.mjs';
import {consumesAuthorAttempt,preflightFailure} from '../src/server/generation-recovery.mjs';
import {nextStopLabel} from '../src/client/upcoming-plan.ts';

const target={worldId:randomUUID(),branchId:randomUUID()};
const folder=async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-author-dispatch-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));return dir;
};
test('读档预热中改道，旧稿尚未派发，预热完成后只写一次新稿',async t=>{
  const dir=await folder(t),warm=Promise.withResolvers(),start=Promise.withResolvers(),sent=[];
  const authors=new Authors(async()=>({
    id:'warming',warm:async()=>{start.resolve();await warm.promise},
    draft:async(_dir,_shape,prompt)=>{sent.push(prompt);return prompt},close(){}
  }));
  t.after(()=>authors.closeAll());
  authors.prepare(target,'player');await start.promise;
  const old=new AbortController(),replacement=new AbortController();
  const send=(prompt,controller)=>authors.draft(target,dir,{},prompt,controller.signal,()=>{});
  const previous=send('珊瑚城',old);
  old.abort();
  const stop=await authors.finishInterrupt(target,undefined,old.signal);
  assert.equal(stop.notSubmitted,true);
  assert.equal(stop.state,'confirmed_stopped');
  await assert.rejects(previous,{name:'AbortError'});
  const next=send('矿坑',replacement);
  assert.deepEqual(sent,[]);
  warm.resolve();
  assert.equal(await next,'矿坑');
  assert.deepEqual(sent,['矿坑']);
});

test('作者已经接到稿件，断线后没有停笔凭据，仍然保留未知状态',async t=>{
  const dir=await folder(t),started=Promise.withResolvers(),turn=Promise.withResolvers();
  const authors=new Authors(async()=>({id:'posted',draft:()=>{started.resolve();return turn.promise},close(){}}));
  t.after(()=>authors.closeAll());
  const ctl=new AbortController();
  const p=authors.draft(target,dir,{},'稿',ctl.signal,()=>{});
  await started.promise;
  ctl.abort();turn.reject(ctl.signal.reason);await assert.rejects(p);
  const receipt=await authors.finishInterrupt(target,undefined,ctl.signal);
  assert.equal(receipt.state,'unknown');
  assert.match(nextStopLabel('stop_unknown'),/不重复委托/);
});

test('只退回确定没发出的那一次预留。已提交、已落稿、没有证据的都计入用量',async t=>{
  const dir=await folder(t),ledger=new AuthorUsage(target,dir);
  const a=await ledger.start({purpose:'prepare'});await ledger.finish(a,{input_tokens:5,output_tokens:2},'completed');
  const b=await ledger.start({purpose:'author'});await ledger.finish(b,null,'not_submitted');
  const c=await ledger.start({purpose:'author'});await ledger.finish(c,null,'interrupted');
  assert.equal(ledger.snapshot().calls,2);assert.equal(ledger.snapshot().unreported,1);
  const hold={kind:'author',providerCalls:[{phase:'authoring',notSubmitted:true}]};
  assert.equal(preflightFailure(hold),'cancel_before_dispatch');
  assert.equal(consumesAuthorAttempt(hold),false);
  for(const mark of [{turnSubmitted:123},{providerTurnId:'a'},{artifact:{complete:true}},{providerCalls:[{phase:'authoring'}]}])
    assert.equal(consumesAuthorAttempt({...hold,...mark}),true);
  const reading={...hold,storyReview:{started:12},providerCalls:[{phase:'authoring'},{phase:'reviewing',notSubmitted:true}]};
  assert.equal(preflightFailure(reading),'cancel_before_dispatch');
  assert.equal(consumesAuthorAttempt(reading),true);
});
