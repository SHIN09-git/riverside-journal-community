import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {WorldStore,newWorld} from '../src/world/store.ts';
import {authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {seedCatalog} from '../content/seed/regions.ts';
import {sampleMechanic} from '../content/authoring/sample-mechanic.mjs';

test('剧情与机关使用各自从提交起算的总期限，途中选写机关与修稿均不重置计时',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'river-deadlines-'));
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:root,RIVERSIDE_AGENT:'codex',RIVERSIDE_AUTONOMY:'on'});
  const {authors}=await import('../src/server/journey-agent.mjs');
  const {openSceneStream}=await import('../src/server/author-session.mjs');
  const {playerActivity,directorFor,restoreJobs}=await import('../src/server/journeys.mjs');
  const {offersFor}=await import('../src/server/packages.mjs');
  const {readPlayReport}=await import('../scripts/play-report.mjs');
  const peer=fileURLToPath(new URL('./fixtures/author-peer.mjs',import.meta.url));
  // Replace only the transport. The real planner, streaming protocol, deadlines and publication run locally.
  authors.open=(target,signal)=>openSceneStream(path.join(root,target.worldId),{
    exe:process.execPath,prefix:[peer],tools:[],model:'protocol-fixture',env:{...process.env,PEER_MODE:'proposal'}
  },signal);
  async function play(words,{contentMs,codeMs,beforeMs,afterMs,invalidFirst=false}) {
    process.env.RIVERSIDE_CONTENT_DEADLINE_MS=String(contentMs);
    process.env.RIVERSIDE_CODE_DEADLINE_MS=String(codeMs);
    const events=[];
    const w=new WorldStore(newWorld('test'),seedCatalog,async(_before,_after,batch)=>events.push(...batch));
    assert.ok((await w.perform(d=>d.chooseElder({words}))).ok);
    const s=w.state,target={worldId:s.worldId,branchId:s.branchId},world=authorWorld(s,w.catalog);
    const cause=s.intentEvents['seed/town/elder'];
    const {_mechanic,...content}=sampleMechanic({story:{detail:words},activity:{clues:[{text:words}],world}});
    const dir=path.join(root,s.worldId),reply={proposal:{kind:'mechanic',causes:[cause],reads:[],content}};
    await mkdir(dir);
    await writeFile(path.join(dir,'proposal.json'),JSON.stringify({reply,beforeMs,afterMs,invalidFirst}));
    await playerActivity({schemaVersion:2,target,events,snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,
      observedAt:Date.now(),playing:true,worldSummary:{world,position:{x:s.player.x,y:s.player.y},region:'河岸镇',
        quest:s.quest.stage,donated:0,known:[],leads:w.storyLeads(),gameTick:0,candidateFacts:factsForCandidate(s,w.catalog)}},'test');
    for(let i=0;i<1200;i++) {
      const j=directorFor(target).latest;
      if(j && !['queued','running','validating','publishing'].includes(j.stage)) {
        const recorded=(await readPlayReport(root,target)).jobs.find(row=>row.jobId===j.id);
        if(recorded?.stage!==j.stage) {await delay(10);continue;}
        assert.equal(j.budgetKind,'code');assert.equal(j.deadlineAt,j.times.submitted+codeMs);
        assert.deepEqual(recorded.deadline,{kind:'code',budgetMs:codeMs,at:j.deadlineAt,timedOut:j.times.timedOut ?? null});
        assert.equal((await offersFor(target)).length,j.stage==='published'?1:0);
        const actual=await readFile(path.join(dir,'peer-prompt-1.txt'),'utf8');
        assert.match(actual,/双闸/);
        if(invalidFirst) {
          const repair=await readFile(path.join(dir,'peer-prompt-2.txt'),'utf8');
          assert.match(repair,/上一稿的实际校验结果/);
        }
        return j;
      }
      await delay(10);
    }
    assert.fail('本地协议作者未结束');
  }
  const explicit='我想去旧渠亲手调双闸的开度。',unspecified='我想看看林地那段常被水淹的小路。';
  try {
    await restoreJobs();
    const promised=await play(explicit,{contentMs:500,codeMs:8000,beforeMs:700,afterMs:30});
    assert.equal(promised.stage,'published',promised.error);
    const chosen=await play(unspecified,{contentMs:1300,codeMs:8000,beforeMs:20,afterMs:1450});
    assert.equal(chosen.stage,'published',chosen.error);
    assert.ok(chosen.times.generated-chosen.times.submitted>1300);
    const late=await play(unspecified,{contentMs:5000,codeMs:500,beforeMs:750,afterMs:40});
    assert.equal(late.stage,'timed_out');assert.equal(late.times.generated,undefined);
    // Acknowledge the invalid first draft promptly. The repair spans the original deadline.
    const repair=await play(explicit,{contentMs:5000,codeMs:7000,beforeMs:0,afterMs:[350,75_000],invalidFirst:true});
    assert.equal(repair.stage,'timed_out');assert.equal(repair.attempts.length,2);
  } finally {
    authors.closeAll();
    assert.equal(path.dirname(root),path.resolve(tmpdir()));
    assert.match(path.basename(root),/^river-deadlines-/);
    await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:60});
  }
});
