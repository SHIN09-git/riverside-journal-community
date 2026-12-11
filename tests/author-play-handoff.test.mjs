import assert from 'node:assert/strict';
import test from 'node:test';
import {observeAuthorHandoff,safeDeliveryRequested} from './author-play-handoff.mjs';

const subject='ivy-wish';
const first={contentHash:'first-map',regionId:'first-region'};

async function setup(t,{stage='published',downloads=true,early=false}={}) {
  const state={whitebriar:{sword:false,boss:{pose:'windup',ticks:2}},player:{hp:5,region:'gate'},activePackages:[]};
  const job={id:'first-job',journeyKind:'opening',triggerEventId:subject,requestId:'first-request',hash:first.contentHash,
    times:{submitted:Date.now()}};
  let handler,download,journal=false,read=false,removed=false;
  const logs=[];
  const eventually=async (check,label)=>{
    for(let attempt=0;attempt<3;attempt++) {
      const result=await check();
      if(result) return result;
    }
    throw Error(label+'超时');
  };
  const visible=()=>({waitFor:async()=>{},isVisible:async()=>true});
  const page={
    async route(_pattern,hold) {handler=hold;},
    async unroute(_pattern,hold) {
      assert.equal(hold,handler);
      if(download) assert.ok(job.times.ready,'放行已拦截的请求后再取消路由');
      removed=true;
    },
    getByRole:visible,
    locator(selector) {
      if(selector.includes('journal')) return {waitFor:async()=>assert.ok(journal),isVisible:async()=>journal};
      return {...visible(),innerText:async()=> '收好去往首站的路引。'};
    },
    evaluateHandle:async()=>({evaluate:async()=>true,dispose:async()=>{}}),
    screenshot:async()=>{},
    keyboard:{async press(key) {
      journal=key==='j';
      if(key==='Escape') state.whitebriar.boss.ticks--;
    }}
  };
  const status=async()=>{
    if(!read) {
      read=true;
      return {recent:[{...job,stage:'queued'}]};
    }
    if(stage==='published' && !job.times.published) {
      job.times.published=early?job.times.submitted-1:Date.now();
      if(downloads) download=handler({
        request:()=>({url:()=> 'http://localhost/packages/'+first.contentHash+'/descriptor.json'}),
        continue:async()=>{job.times.ready=Date.now();}
      });
    }
    return {recent:[{...job,stage},{...job,id:'later-job',stage:'published',hash:'retry-map'}]};
  };
  const crossing=await observeAuthorHandoff({page,status,saved:async()=>structuredClone(state),until:eventually,
    whenState:(check,label)=>eventually(()=>check(state) && state,label),art:'.',log:(name,data)=>logs.push({name,...data})});
  t.after(()=>crossing.close());
  return {crossing,state,job,logs,removed:()=>removed};
}

test('安全交稿专项只在同一份地图完成阅读、战斗和入场后通过',async t=>{
  const {crossing,state,job,logs,removed}=await setup(t);
  assert.throws(()=>crossing.assertComplete(),/未完成：阅读交稿/);
  await crossing.duringReading(subject);
  assert.equal(job.times.ready,undefined);
  assert.throws(()=>crossing.assertComplete(),/未完成：战斗暂存与恢复/);
  await crossing.duringCombat();
  assert.ok(removed());
  assert.throws(()=>crossing.assertComplete(),/未完成：同一地图入场/);
  await assert.rejects(crossing.afterArrival({...first,contentHash:'retry-map'}),/同一份地图/);
  state.player.region=first.regionId;
  state.activePackages=[first];
  await crossing.afterArrival(first);
  crossing.assertComplete();
  assert.deepEqual(logs.filter(event=>event.controlled).map(event=>event.hash),Array(3).fill(first.contentHash));
});

test('首稿阅读交付失败时，后续成功的重试不计入专项',async t=>{
  const {crossing,logs}=await setup(t,{stage:'failed'});
  await assert.rejects(crossing.duringReading(subject),/未取得首站投递：first-job · failed/);
  await assert.rejects(crossing.duringCombat(),/先完成阅读交稿/);
  assert.throws(()=>crossing.assertComplete(),/未完成：阅读交稿/);
  assert.equal(logs.some(event=>event.controlled),false);
});

test('首稿在阅读中未发布或浏览器未请求同一地图时，专项失败',async t=>{
  for(const [options,message] of [
    [{stage:'running'},/等待首站发布超时/],
    [{early:true},/在阅读观察开始前已发布/],
    [{downloads:false},/阅读期间浏览器请求同一份首站地图超时/]
  ]) {
    const {crossing}=await setup(t,options);
    await assert.rejects(crossing.duringReading(subject),message);
    assert.throws(()=>crossing.assertComplete(),/未完成：阅读交稿/);
  }
});

test('安全交稿专项拒绝跳过伊芙对话或断旗关战斗的参数',()=>{
  const flag='--check-safe-delivery';
  assert.equal(safeDeliveryRequested(['--author-play']),false);
  assert.equal(safeDeliveryRequested(['--author-play',flag,'--provider=mock']),true);
  assert.throws(()=>safeDeliveryRequested([flag]),/需要 --author-play/);
  for(const conflict of ['--intent-after-gate','--resume-author-save','--resume-opening-draft','--pace=redirect']) {
    assert.throws(()=>safeDeliveryRequested(['--author-play',flag,conflict]),{message:new RegExp('无法与 '+conflict)});
  }
});
