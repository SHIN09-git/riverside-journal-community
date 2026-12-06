import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {white} from '../src/contracts/whitebriar.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';
import {authorWorld,factsForCandidate} from '../src/world/episodes.ts';
import {currentChapter} from '../src/world/chapters.ts';
import {questionsFor} from '../src/world/news.ts';

test('章内限额在改写和读档后仍累计，耗尽后可以放下目标',async t=>{
  const temp=await mkdtemp(path.join(tmpdir(),'river-chapter-budget-'));
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:temp,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'5'});
  const {controlGeneration,directorFor,playerActivity,restoreJobs}=await import('../src/server/journeys.mjs');
  const {forkWorld}=await import('../src/world/versions.ts');
  await restoreJobs();
  const initial=newAdventure('test'),events=[];
  initial.whitebriar.alarm=true;
  initial.whitebriar.soldiers.forEach(soldier=>{soldier.hp=0;});
  initial.whitebriar.victory=initial.branchId+':1';
  const persist=async(_before,_after,items)=>events.push(...items);
  let game=new WorldStore(initial,undefined,persist);
  const target=()=>({worldId:game.state.worldId,branchId:game.state.branchId});
  const upload=async options=>{
    const s=game.state,chapter=currentChapter(s);
    if(s.generationControl) await controlGeneration({target:target(),...s.generationControl});
    await playerActivity({schemaVersion:2,target:target(),events:events.splice(0),playing:true,...options,
      ancestry:s.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),
      observedAt:Date.now(),snapshotStateRevision:s.stateRevision,snapshotEventSeq:s.eventSeq,
      worldSummary:{world:authorWorld(s,game.catalog),candidateFacts:factsForCandidate(s,game.catalog),
        region:game.catalog.get(s.player.region).name,position:{x:s.player.x,y:s.player.y},
        quest:'available',donated:0,known:[],leads:game.storyLeads(),gameTick:s.gameTick}},'test');
    return chapter;
  };
  const status=()=>directorFor(target());
  const wait=async(get,label)=>{
    const deadline=Date.now()+15_000;
    do {
      const value=await get();
      if(value) return value;
      await delay(40);
    } while(Date.now()<deadline);
    assert.fail('等待'+label+'超时。'+JSON.stringify(status().recent));
  };
  const waitForJob=(stage,matches)=>wait(async()=>{
    const job=status().recent.find(candidate=>candidate.stage===stage && matches(candidate));
    if (!job) return;
    // The visible stage can change before writing the final checkpoint.
    const saved=await readFile(path.join(temp,'journeys',job.id,'checkpoint.json'),'utf8')
      .then(JSON.parse).catch(error=>{if(error.code!=='ENOENT') throw error;});
    if (saved?.generationSeq===job.generationSeq && saved.budget.chargedSince===null) return job;
  },stage+' 任务结清并保存');
  try {
    const original='从银色塔楼借一艘能飞的船';
    const retarget=goal=>game.perform(d=>d.changeDestination(goal));
    assert.ok((await retarget(original)).ok);
    const chapter=await upload();
    await waitForJob('capability_gap',job=>job.triggerEventId===chapter.intentEventId);
    const root=chapter.rootEventId;
    const priorBranch=game.state.branchId;
    for(let i=1;i<8;i++) {
      if(i===4) game=new WorldStore(forkWorld(game.state),undefined,persist);
      assert.ok((await retarget(original+'，方案'+i)).ok);
      const current=await upload();
      assert.equal(current.rootEventId,root);
      await waitForJob('capability_gap',job=>job.triggerEventId===current.intentEventId);
    }
    assert.notEqual(game.state.branchId,priorBranch);
    assert.ok((await retarget(original+'，再换一份写法')).ok);
    await upload();
    const cap=await wait(()=>status().continuationNotice,'本章限额提示');
    assert.equal(cap.reason,'attempts');
    assert.equal(status().total,4);
    assert.equal(currentChapter(game.state).result,undefined);
    assert.ok((await game.perform(d=>d.chapterDecision('abandon'))).ok);
    await upload();
    assert.equal(currentChapter(game.state).result.state,'abandoned');
    assert.equal((await game.perform(d=>d.beginChapter(original+'，再换一份写法'))).ok,false);
    assert.equal((await game.perform(d=>d.beginChapter(original))).ok,false);
    const newGoal='到石阶边找以前留下的木牌';
    assert.ok((await game.perform(d=>d.beginChapter(newGoal))).ok);
    await upload();
    const newChapter=currentChapter(game.state);
    assert.notEqual(newChapter.rootEventId,root);
    assert.notEqual(newChapter.anchorId,white.gate);
    const asksHere=place=>questionsFor(game.state,game.catalog,place).some(q=>q.subjectEventId===newChapter.intentEventId);
    assert.ok(asksHere(newChapter.anchorId));
    assert.equal(asksHere(white.gate),false);
    assert.equal(game.state.chapters.length,2);
    await waitForJob('capability_gap',job=>job.chapterId===newChapter.rootEventId);
    assert.ok((await game.perform(d=>d.chapterDecision('abandon'))).ok);
    assert.equal(asksHere(newChapter.anchorId),false);

    await t.test('旧失败保留在账上，玩家仍可对同一目标再次重试',async()=>{
      Object.assign(process.env,{RIVERSIDE_MOCK_MS:'250',RIVERSIDE_CONTENT_DEADLINE_MS:'55'});
      const fresh=newAdventure('test');
      fresh.whitebriar.alarm=true;
      fresh.whitebriar.soldiers.forEach(soldier=>soldier.hp=0);
      game=new WorldStore(fresh,undefined,persist);
      assert.ok((await game.perform(d=>d.changeDestination('去边境城的冒险者公会接悬赏'))).ok);
      const started=await upload();
      let timedOut=await waitForJob('timed_out',job=>job.number===1 && job.triggerEventId===started.intentEventId);
      for(const number of [2,3]) {
        await upload({retryId:timedOut.id});
        const next=await waitForJob('timed_out',job=>job.number===number && job.triggerEventId===started.intentEventId);
        assert.equal(next.chapterId,started.rootEventId);
        assert.notEqual(next.id,timedOut.id);
        timedOut=next;
      }
      assert.deepEqual(status().recent.map(j=>j.stage),['timed_out','timed_out','timed_out']);
    });
  } finally {
    process.env.RIVERSIDE_AUTONOMY='off';
    assert.match(path.basename(temp),/^river-chapter-budget-/);
    assert.equal(path.dirname(temp),path.resolve(tmpdir()));
    await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:60});
  }
});

test('两份读档分支共享世界的实际作者调用上限，另一个世界独立记账',async()=>{
  const temp=await mkdtemp(path.join(tmpdir(),'river-world-usage-'));
  const original=process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
  process.env.RIVERSIDE_AUTHOR_MAX_CALLS='1';
  const {AuthorUsage}=await import('../src/server/author-usage.mjs');
  try {
    const first=new AuthorUsage({worldId:'first-world',branchId:'first-branch'},temp);
    const fork=new AuthorUsage({worldId:'first-world',branchId:'forked-branch'},temp);
    const second=new AuthorUsage({worldId:'second-world',branchId:'first-branch'},temp);
    const work=await Promise.allSettled([first.start({jobId:'a'}),fork.start({jobId:'b'})]);
    assert.equal(work.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(work.find(r=>r.status==='rejected').reason.budgetExhausted,true);
    assert.equal(first.snapshot().calls,1);
    assert.equal(fork.snapshot().exhausted,true);
    await second.start({jobId:'c'});
    assert.equal(second.snapshot().calls,1);
  } finally {
    if(original===undefined) delete process.env.RIVERSIDE_AUTHOR_MAX_CALLS;
    else process.env.RIVERSIDE_AUTHOR_MAX_CALLS=original;
    await rm(temp,{recursive:true,force:true});
  }
});
