import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Director} from '../src/runtime/director.ts';
import {WorldStore,newWorld} from '../src/world/store.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {forkWorld} from '../src/world/versions.ts';
import {observationBodyLimit} from '../src/contracts/observation.ts';
import {describe,manifestSchema,checkPayload} from '../src/contracts/content.ts';
import {writeEpisode} from '../src/server/episode-author.mjs';
import {bindCandidate,latestProblem,observedFacts} from '../src/server/candidates.mjs';

const anchor='seed/woods/sign';
const targetOf=({worldId,branchId})=>({worldId,branchId});
const branchKey=target=>target.worldId+'/'+target.branchId;
function approach(store,id) {
  const {region,place}=store.catalog.locate(id);
  const adjacent=[{x:place.x+1,y:place.y},{x:place.x-1,y:place.y},{x:place.x,y:place.y+1},{x:place.x,y:place.y-1}]
    .find(p=>store.catalog.walkable(region.id,p));
  assert.ok(adjacent);
  Object.assign(store.state.player,adjacent,{region:region.id});
}
function example(anchor,name,people=[]) {
  return {name,english:'Riverside archive',arrival:'旧话后来有了实在的结果。',possibility:'后来的人沿着旧标记找到这里。',basisIndex:0,
    episode:{anchor,site:people.length ? {width:18,height:14,ground:'g',open:true,passage:'顺小路到记事坪',patches:[],props:[],people} : null,
      moments:[{id:'remember',on:'choice',at:anchor,text:'你要记下这次见闻吗？',
        choices:[{label:'记在行记里',outcome:'你把实地看到的标记抄了下来。',next:null,pay:null,gain:null,
          open:false,land:null,visitor:null,witness:{at:anchor,text:'行记里有了这份现场见闻。'}}]}]}};
}
async function loadEpisode(dir,buildId) {
  const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
  const files=new Map(await Promise.all(manifest.files.map(async f=>[f,await readFile(path.join(dir,f))])));
  return checkPayload(await describe(manifest,files,buildId),files);
}

test('成熟世界在真实 HTTP 服务中分开确认行动和事实，支持重发、重启、恢复与旧包依赖', {timeout:90000}, async t=>{
  const temp=await mkdtemp(path.join(tmpdir(),'riverside-mature-'));
  const runtime=path.join(temp,'runtime');
  const socket=createServer();
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const origin='http://127.0.0.1:'+port,realFetch=globalThis.fetch;
  let host;
  async function stop() {
    if(host && host.exitCode===null && host.signalCode===null) {
      const exited=once(host,'exit');
      host.kill();
      await exited;
    }
  }
  t.after(async()=>{
    globalThis.fetch=realFetch;
    await stop();
    await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:50});
  });
  let diagnostics='';
  async function start() {
    host=spawn(process.execPath,['src/server/start.mjs'],{env:{...process.env,RIVERSIDE_PORT:String(port),
      RIVERSIDE_RUNTIME_DIR:runtime,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'off'},stdio:['ignore','pipe','pipe'],windowsHide:true});
    host.stderr.on('data',chunk=>{diagnostics+=chunk;});
    host.stdout.resume();
    for(let i=0;i<1000;i++) {
      const response=await realFetch(origin+'/api/health').catch(()=>undefined);
      if(response?.ok) return (await response.json()).buildId;
      if(host.exitCode!==null) assert.fail(diagnostics);
      await delay(40);
    }
    assert.fail('本地服务未就绪 '+diagnostics);
  }
  const buildId=await start(), fixtureDir=path.join(temp,'fixture');
  const mature=new WorldStore(newWorld(buildId));
  const target=targetOf(mature.state), request={target,activity:{world:authorWorld(mature.state,mature.catalog),clues:[]}};
  const people=Array.from({length:12},(_,i)=>({id:'stone-record-by-the-old-path-'+i,name:'记事石'+i,
    x:i+2,y:3,role:'sign',text:'这里留着走过石径的人刻下的旧标记。'}));
  approach(mature,anchor);
  let checkpoint,checkpointCatalog,oldest;
  for(let i=0;i<120;i++) {
    const id='river/archive-of-the-riverside-'+i.toString(16).padStart(6,'0');
    await writeEpisode(fixtureDir,example(anchor,'记事坪'+i,people),request,id);
    const pack=await loadEpisode(fixtureDir,buildId), active=await mature.activate(pack,async()=>{});
    assert.equal(active.phase,'active',active.message);
    assert.ok(mature.decide(pack.region.id,'remember',0).ok);
    if(i===0) oldest=pack;
    if(i===118) {checkpoint=structuredClone(mature.state);checkpointCatalog=mature.catalog;}
  }

  globalThis.document={hidden:false};
  globalThis.localStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
  const outbox=new Map(),targetPending=(target,through)=>[...outbox.values()]
    .filter(event=>branchKey(event)===branchKey(target) && event.eventSeq<=through).slice(0,32);
  const saves={
    pendingEvents:async(target,through=Infinity)=>targetPending(target,through),
    acknowledge:async(_target,ids)=>ids.forEach(id=>outbox.delete(id))
  };
  const store=new WorldStore(mature.state,mature.catalog,async(_prior,_current,events)=>{
    for(const event of events) outbox.set(event.eventId,event);
  });
  const camp=Object.values(store.catalog.all).flatMap(r=>r.places).find(p=>p.kind==='rest');
  approach(store,camp.id);
  assert.ok((await store.perform(world=>world.interact(camp.id))).ok);
  const [action]=outbox.values();
  assert.equal(action.kind,'rested');

  const trace=[], pages=new Map();
  let dropAction=true, dropPage=true, permanentStatus;
  globalThis.fetch=async (url,init)=>{
    const route=url.split('/').at(-1), body=JSON.parse(init.body);
    trace.push({route,body,length:init.body.length});
    assert.ok(init.body.length<=observationBodyLimit);
    if(permanentStatus && route==='snapshot-page') {
      const status=permanentStatus;
      if(status===400) return realFetch(origin+url,{...init,body:JSON.stringify({...body,index:-1})});
      return realFetch(origin+url,{...init,body:JSON.stringify('a'.repeat(observationBodyLimit+1))});
    }
    const response=await realFetch(origin+url,init);
    if(route==='actions' && dropAction) {
      dropAction=false;
      assert.deepEqual((await response.json()).acceptedEventIds,[action.eventId]);
      throw TypeError('故意丢弃已落盘的行动回执');
    }
    if(route==='snapshot-page') {
      pages.set(body.index,body.data);
      if(body.index===1 && dropPage) {
        dropPage=false;
        assert.equal((await response.json()).next,2);
        throw TypeError('故意丢弃已接收的观察页回执');
      }
    }
    return response;
  };
  const makeDirector=(world)=>new Director(world,saves,()=>true,()=>{},()=> 'field',()=>undefined);
  const director=makeDirector(store);
  await director.flush();
  assert.ok(outbox.has(action.eventId));
  assert.match(director.syncProblem,/重试/);
  await director.flush();
  assert.equal(outbox.size,0);
  assert.equal(trace.filter(x=>x.route==='actions').length,2);
  assert.equal(trace.filter(x=>x.route==='snapshot-page').at(-1).body.index,1);
  await stop();
  await start();
  await director.flush();
  assert.equal(trace.at(-1).body.index,1,'服务重启后先恢复到缺失页面');
  await director.flush();
  assert.equal(director.syncProblem,undefined);
  assert.equal(trace.at(-1).route,'activity');
  assert.equal(store.state.facts.rests,1);

  const payload=JSON.parse([...pages.entries()].sort((a,b)=>a[0]-b[0]).map(([,data])=>data).join(''));
  const previousActivity=trace.at(-1).body;
  const unpaged={...previousActivity,...payload,schemaVersion:2};
  delete unpaged.snapshotId;
  const legacyLength=JSON.stringify(unpaged).length;
  assert.ok(legacyLength>observationBodyLimit);
  t.diagnostic(`120 个活动包：旧请求 ${legacyLength} 字符，分页 ${pages.size} 页，单个成功发送的请求最多 ${Math.max(...trace.map(x=>x.length))} 字符。`);
  const post=(route,body)=>realFetch(origin+'/api/journey/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post('activity',unpaged)).status,413);
  const archive=path.join(runtime,'observations',target.worldId);
  const latestFor=async target=>JSON.parse(await readFile(path.join(archive,target.branchId,'latest.json'),'utf8'));
  const latest=await latestFor(target);
  assert.equal(Object.keys(latest.worldSummary.candidateFacts.packages).length,120);
  assert.deepEqual(latest.worldSummary.candidateFacts.choices[oldest.region.id],[0]);
  const files=(await readdir(path.join(archive,target.branchId))).filter(f=>f.startsWith('batch-'));
  assert.equal(files.length,1);
  assert.deepEqual(JSON.parse(await readFile(path.join(archive,target.branchId,files[0]),'utf8')).events,[action]);

  const branch={target,latest,events:new Map([[action.eventId,action]])},facts=observedFacts(branch);
  const entity=oldest.region.places[0].id;
  const followup={target,planningFacts:facts,basedOnEventSeq:action.eventSeq,
    activity:{world:{...authorWorld(store.state,store.catalog),places:[{id:entity,region:oldest.region.id,name:'记事石'}]},clues:[]}};
  const play=await writeEpisode(fixtureDir,example(entity,'旧记事石的回访'),followup,'river/archive-followup-000455');
  const candidate=await bindCandidate(fixtureDir,{id:crypto.randomUUID(),request:followup,basis:{eventId:action.eventId},
    authorBasis:{reads:[{kind:'choice',regionId:oldest.region.id,step:0,option:0}]},source:'mock'},branch,play);
  assert.ok(candidate.requiredPackageHashes.includes(oldest.descriptor.contentHash));
  assert.equal(latestProblem({candidate},branch),undefined);
  assert.equal((await store.activate(await loadEpisode(fixtureDir,buildId),async()=>{})).phase,'active');
  await director.flush();
  assert.equal(director.syncProblem,undefined);
  const newer=await latestFor(target);
  const replay=await post('activity',previousActivity);
  assert.equal(replay.status,200);
  assert.equal((await replay.json()).latestSnapshotStateRevision,newer.snapshotStateRevision);
  assert.deepEqual(await latestFor(target),newer);

  const fork=new WorldStore(forkWorld(checkpoint),checkpointCatalog);
  const restoredDirector=makeDirector(fork);
  await restoredDirector.flush();
  if(restoredDirector.syncProblem?.includes('重试')) await restoredDirector.flush();
  assert.equal(restoredDirector.syncProblem,undefined,diagnostics);
  assert.equal(trace.at(-1).route,'activity');
  const forkFacts=(await latestFor(fork.state)).worldSummary.candidateFacts;
  assert.equal(Object.keys(forkFacts.packages).length,119);
  assert.equal(forkFacts.packages[mature.state.activePackages.at(-1).regionId],undefined);
  assert.equal(Object.keys((await latestFor(target)).worldSummary.candidateFacts.packages).length,121);
  // Both a real 413 and a contract rejection should stop automatic repeats of that version.
  for(const status of [413,400]) {
    approach(store,camp.id);
    assert.ok((await store.perform(world=>world.interact(camp.id))).ok);
    permanentStatus=status;
    const refused=makeDirector(store);
    await refused.flush();
    assert.match(refused.syncProblem,/被拒/);
    assert.equal(outbox.size,0,'行动应在世界事实拒绝时独立拿到回执');
    const count=trace.length;
    await refused.flush();
    assert.equal(trace.length,count);
  }
});
