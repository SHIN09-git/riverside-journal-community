import test from 'node:test';
import assert from 'node:assert/strict';
import {generationProgress} from '../src/client/generation.ts';
import {generationTiming} from '../src/server/generation-timing.mjs';
import {composeSite} from '../src/server/site-scenery.mjs';
import {Director} from '../src/runtime/director.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';

test('旧观察回执不能吃掉玩家在等待回执期间发起的章节重试',async t=>{
  globalThis.document={hidden:false,hasFocus:()=>true};
  globalThis.window={setTimeout:()=>1};
  t.after(()=>{delete globalThis.document;delete globalThis.window;});
  const game=new WorldStore(newAdventure('test'));
  const retryId=crypto.randomUUID(),pulses=[];
  const arrived=Promise.withResolvers(),release=Promise.withResolvers();
  t.mock.method(globalThis,'fetch',async (route,config)=>{
    if(route.endsWith('/prepare')) return new Response(null,{status:204});
    const body=JSON.parse(config.body);
    if(route.endsWith('/snapshot-page')) return Response.json({next:body.index+1});
    assert.ok(route.endsWith('/activity'));
    pulses.push(body);
    if(pulses.length===1) {arrived.resolve();await release.promise;}
    return Response.json({acceptedEventIds:[],duplicateEventIds:[],rejected:[],latestSnapshotEventSeq:body.snapshotEventSeq,
      latestSnapshotStateRevision:body.snapshotStateRevision,needsFullSync:false});
  });
  const director=new Director(game,{pendingEvents:async()=>[]},()=>true,()=>{},()=> 'field',()=>undefined);
  director.status={enabled:true,total:2,latest:{id:retryId,stage:'failed',journeyKind:'chapter'}};
  const older=director.flush();
  await arrived.promise;
  try {await director.resume();}
  finally {release.resolve();}
  await older;
  await director.flush();
  assert.deepEqual(pulses.map(pulse=>pulse.retryId),[undefined,retryId]);
  game.refreshObservation();
  await director.flush();
  assert.equal(pulses.length,3);
  assert.equal(pulses[2].retryId,undefined);
});

test('作者估时只用同一模式、模型和任务类型的完成记录；超时或停止不显示虚假的剩余秒数',()=>{
  const job={stage:'running',source:'codex',model:'local-author',request:{story:{}},times:{started:1000}};
  const done={...job,stage:'published',times:{started:100,published:20100}};
  const mixed=[done,{...done,model:'other'},{...done,source:'mock'},{...done,request:{}},{...done,stage:'failed'}];
  const estimate=generationTiming(mixed,'codex',job);
  assert.deepEqual(estimate,{samples:1,lowMs:20000,highMs:20000});
  const show=(stage,now,delivery)=>generationProgress({...job,stage},estimate,delivery,false,true,false,now);
  assert.match(show('running',6000).detail,/还需 15 秒/);
  assert.match(show('running',50000).detail,/超过/);
  assert.equal(show('capability_gap',6000).step,undefined);
  for(const stage of ['capability_gap','asset_gap','budget_exhausted','failed','timed_out','interrupted','cancelled','superseded']) {
    const view=generationProgress({...job,stage,error:'fixture-provider detail'},estimate,undefined,false,true,false);
    assert.doesNotMatch(view.detail,/fixture-provider/);
    assert.ok(view.detail.length>0);
  }
  assert.equal(show('published',6000,'staged').step,3);
  assert.equal(show('published',6000,'active').step,4);
  assert.equal(generationProgress(job,estimate,undefined,false,false,false).step,undefined);
});

test('素材组合可为短稿补景，保留作者的动线、后续改变的格子与互动点',()=>{
  const site={width:24,height:17,ground:'g',open:true,passage:'林间小道',patches:[],props:[],
    people:[{id:'guide',x:5,y:5}],scenery:'woodland'};
  const moments=[{at:'site',tile:{x:19,y:4},choices:[{land:{x:16,y:8,w:6,h:8}}]}];
  const map=composeSite(site,moments);
  assert.ok(map.props.length>=2);
  assert.equal(map.scenery,undefined);
  assert.deepEqual(site.props,[]);
  assert.deepEqual(composeSite(site,moments),map);
  for(const p of map.props) {
    assert.ok(Math.abs(p.x-5)>1 || Math.abs(p.y-5)>1);
    assert.ok(Math.abs(p.x-19)>1 || Math.abs(p.y-4)>1);
    assert.ok(p.x<15 || p.x>22 || p.y<7 || p.y>16);
  }
  assert.deepEqual(composeSite({...site,scenery:null},moments).props,[]);
});
