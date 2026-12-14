import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {hostAuthorMessage} from '../../src/server/host-author.mjs';
import {virtualClock} from './generation-clock.mjs';

// Exercise the actual durable journey, package validation and host protocol.
// No external transport, prompts, credentials or network.
export async function nextWorldFlow(t) {
  const runtime=await mkdtemp(path.join(tmpdir(),'riverside-sync-proof-'));
  Object.assign(process.env,{RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'host',RIVERSIDE_AUTONOMY:'on'});
  const {selectLaunchAuthor}=await import('../../src/server/author-settings.mjs');
  const api=await import('../../src/server/journeys.mjs');
  const advance=virtualClock(t);
  const fixture=name=>readFile(new URL('./historic-fixture-copy/'+name,import.meta.url),'utf8');
  const {target,accepted,events}=JSON.parse(await fixture('observation.json'));
  const {buildId}=JSON.parse(await fixture('source.json'));
  const draft=await fixture('draft.json');
  const status=()=>api.directorFor(target).latest;
  const sync=(playing=true,items=[])=>api.playerActivity({schemaVersion:2,target,events:items,observedAt:Date.now(),playing,
    snapshotStateRevision:accepted.snapshotStateRevision,snapshotEventSeq:accepted.snapshotEventSeq,
    worldSummary:accepted.worldSummary},buildId);
  const chat={worker:'local-fixture',model:'offline-stub',effort:'test',host:'antigravity'};
  const next=()=>hostAuthorMessage({action:'next',protocol:2,...chat});
  const reply=(task,text='{"issues":[]}')=>hostAuthorMessage({action:'reply',worker:chat.worker,id:task.id,text});
  async function until(check) {
    const limit=performance.now()+35_000;
    do {
      const value=check();
      if(value) return value;
      await delay(12);
    } while(performance.now()<limit);
    assert.fail(check.toString()+' '+JSON.stringify(status()).slice(0,2200));
  }
  const state=phase=>until(()=>status()?.productionStatus===phase && status());
  await selectLaunchAuthor({route:'host',...chat});
  await sync(true,events.filter(event=>event.eventSeq<=accepted.snapshotEventSeq));
  const writing=await until(next);
  const control={...target,jobId:status().id};
  t.after(async()=>{
    if (status()?.canPause) await api.pauseJourney(control);
    await rm(runtime,{recursive:true,force:true,maxRetries:8,retryDelay:60});
  });
  assert.equal(writing.phase,'author');
  return {advance,status,until,state,sync,control,api,next,reply,write:()=>reply(writing,draft),
    published:()=>until(()=>status()?.stage==='published' && status())};
}
