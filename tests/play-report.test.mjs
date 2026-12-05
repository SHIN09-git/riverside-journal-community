import test from 'node:test';
import assert from 'node:assert/strict';
import {newsInquiries,handoffReading} from '../scripts/play-report.mjs';
import {white} from '../src/contracts/whitebriar.ts';

test('资源就绪、实际能出发、明确等待分别计时；没有观察的区间留空',()=>{
  const job={jobId:'j',target:{worldId:'w',branchId:'b'},hash:'map',entryCondition:'open-gate',stage:'published',
    times:{planStarted:10,clientReady:20,activated:90},causes:[{id:'wish'}],attempts:[],firsthand:null};
  const visit={person:white.gate,subjectEventId:'wish',firstAvailableHash:'map',askedAt:62,otherActions:[],
    waits:[{start:65,end:80},{start:85,end:110}]};
  const measured=handoffReading(job,[visit],60,[]);
  const early={...visit,askedAt:32,waits:[]};
  const originalDemand={...job,times:{...job.times,firstDemand:30}};
  assert.equal(handoffReading(originalDemand,[early],60,[]).playerFirstWantedNextAt,null);
  const afterGate=handoffReading(originalDemand,[early,visit],60,[]);
  assert.equal(afterGate.preGateInquiryAt,30);
  assert.equal(afterGate.playerFirstWantedNextAt,62);
  assert.equal(handoffReading(originalDemand,[early],undefined,[]).playerFirstWantedNextAt,null);
  assert.deepEqual([measured.resourcesReadyAt,measured.activatedAt,measured.actuallyPlayableAt,measured.forcedIdleDueToGenerationMs],[20,90,90,20]);
  assert.equal(handoffReading(job,[{...visit,waits:[]}],60,[]).forcedIdleDueToGenerationMs,null);
  assert.equal(handoffReading(job,[{...visit,askedAt:155,waits:[]}],145,[]).forcedIdleDueToGenerationMs,0);
  assert.equal(handoffReading(job,[],undefined,[]).actuallyPlayableAt,null);
  assert.equal(handoffReading(job,[],60,[]).playerFirstWantedNextAt,null);
  const entered={...job,firsthand:{kind:'region_entered',at:160}};
  assert.equal(handoffReading(entered,[],60,[]).playerFirstWantedNextAt,null);
  assert.equal(handoffReading(entered,[],60,[]).forcedIdleDueToGenerationMs,null);
  assert.equal(handoffReading(entered,[],60,[]).firstActionAt,null);
  const played=handoffReading({...entered,arrival:entered.firsthand,firstAction:{kind:'choice_committed',at:172}},[],60,[]);
  assert.deepEqual([played.enteredAt,played.firstActionAt],[160,172]);
  const chapter={...job,entryCondition:'available-action',chapterInquiry:{subject:'wish',anchor:'contact'}};
  const atContact={...visit,person:'contact'};
  assert.equal(handoffReading(chapter,[atContact],null,[]).forcedIdleDueToGenerationMs,20);
  assert.equal(handoffReading(chapter,[atContact],null,[]).nonGenerationPrerequisitesObservedBy,62);
  assert.equal(handoffReading(chapter,[{...atContact,person:'another'}],null,[]).forcedIdleDueToGenerationMs,null);
  assert.equal(handoffReading(chapter,[{...atContact,askedAt:100,waits:[]}],null,[]).forcedIdleDueToGenerationMs,0);
});

test('问路记录按人、地点和那件事核对回访，亲耳所闻单独记',()=>{
  const event=(seq,kind,person,payload)=>({eventId:'visit:'+seq,eventSeq:seq,recordedAt:seq*100,
    origin:'player',kind,targetIds:[person],payload});
  const ask=(seq,person,subjectEventId,localRegion,availableHash)=>event(seq,'news_inquired',person,{subjectEventId,localRegion,availableHash});
  const first='a'.repeat(64),second='b'.repeat(64);
  const jobs=[{hash:first,causes:[{id:'letter'}],outcomes:[{id:'mill-repaired'}],times:{activated:250}},
    {hash:second,causes:[{id:'mill-repaired'}],outcomes:[],times:{activated:580}}];
  const [personal]=newsInquiries([
    ask(1,'elder','letter'),event(2,'clue_found','ruler',{clueId:'water'}),
    event(3,'clue_found','wheel',{clueId:'marks'}),event(6,'news_heard','elder',{inquiryId:'visit:1',contentHash:second})
  ],jobs);
  assert.equal(personal.untilAvailableMs,150);assert.equal(personal.firstAvailableHash,first);
  assert.equal(personal.answeredBy,second);assert.equal(personal.heardAt,600);
  assert.deepEqual(personal.otherActions.map(e=>e.id),['visit:2']);
  const [updated]=newsInquiries([ask(7,'elder','letter',undefined,first),
    event(8,'news_heard','elder',{inquiryId:'visit:7',contentHash:second})],jobs);
  assert.equal(updated.untilAvailableMs,0);assert.equal(updated.firstAvailableHash,first);assert.equal(updated.answeredBy,second);

  const [local]=newsInquiries([
    ask(1,'miller','ridge','road'),ask(2,'miller','canal','road',first),
    ask(3,'miller','ridge','woods',first),ask(4,'grower','ridge','road',first),
    ask(5,'miller','ridge','road'),event(6,'news_heard','miller',{inquiryId:'visit:5',contentHash:second})
  ],[]);
  assert.deepEqual(local.localAvailabilityBy,{eventId:'visit:6',at:600,contentHash:second});
  assert.equal(local.heardAt,null);assert.equal(local.untilAvailableMs,null);assert.equal(local.firstAvailableHash,null);
});
