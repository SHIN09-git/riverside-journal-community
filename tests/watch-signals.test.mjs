import assert from 'node:assert/strict';
import test from 'node:test';
import {inReach} from '../content/seed/regions.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {watchSignalsSchema} from '../src/contracts/watch-signals.ts';
import {vale} from '../src/contracts/moon-vale.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {eventIdAt} from '../src/world/events.ts';
import {face,newAdventure,parseSave,WorldStore} from '../src/world/store.ts';
import {playWatchSignals} from '../src/world/watch-signals.ts';
import {availableActivities,resolveActiveGoal} from '../src/world/goals.ts';

const build='riverside-m3-watch-signals-test';
const progress=w=>w.state.whitebriar.watchSignals;
const talk=w=>whiteDialogue(w.state,white.watchSignals,w.catalog);
const act=(w,action)=>w.whiteAction(action,white.watchSignals);

function passWorld() {
  const s=newAdventure(build),w=s.whitebriar;
  w.victory=eventIdAt(s,s.eventSeq);
  w.boss={...w.boss,hp:0,pose:'kneel'};
  s.player={...s.player,region:white.pass,x:19,y:12};
  return new WorldStore(s);
}

function walkNear(w,id) {
  const at=w.catalog.locate(id),p=w.state.player;
  assert.equal(at?.region.id,p.region);
  const route=w.catalog.route(p.region,p,tile=>inReach(tile,at.place));
  assert.ok(route,'能步行到 '+at.place.name);
  for(const step of route) assert.ok(w.step(face(w.state.player,step)));
}

function arrange(w,...marks) {
  for(const mark of marks) {
    const result=act(w,'watch-'+mark);
    assert.ok(result.ok,result.text);
  }
}

function reload(w) {
  return new WorldStore(parseSave(JSON.parse(JSON.stringify(w.state)),build));
}

function waitingWorld() {
  const w=passWorld(),s=w.state;
  s.whitebriar.alarm=true;
  s.whitebriar.soldiers.forEach(soldier=>soldier.hp=0);
  s.whitebriar.sword=true;
  s.whitebriar.destination={eventId:s.branchId+':1',words:'去关外听一场演出'};
  s.facts.visited.push(white.pass);
  return reload(w);
}

test('关门等首站时提示附近的旧号台，并尊重玩家关闭追踪的选择',()=>{
  const restored=waitingWorld(),here=restored.state;
  assert.equal(resolveActiveGoal(here,restored.catalog).detail.goal.id,white.watchSignals);
  assert.ok(availableActivities(here,restored.catalog,white.gate).some(g=>g.id===white.watchSignals));
  const gate=whiteDialogue(here,white.gate,restored.catalog);
  assert.ok(gate.replies.some(reply=>reply.includes('news-activity:'+white.watchSignals)));
  assert.equal(resolveActiveGoal({...here,pinnedGoal:null},restored.catalog).detail,undefined);
  assert.equal(resolveActiveGoal({...here,player:{...here.player,region:white.village}},restored.catalog).detail.goal.id,white.saddle);
});

test('回完药车仍在等首站时，先提示南墙的羊铃，游玩进度优先推荐眼前能做的事',()=>{
  const w=waitingWorld();
  walkNear(w,white.watchSignals);
  arrange(w,'lamp','flag');
  assert.ok(act(w,'watch-send').ok);
  arrange(w,'flag','lamp','lamp','lamp');
  assert.ok(act(w,'watch-send').ok);
  const here=w.state;
  assert.equal(resolveActiveGoal(here,w.catalog).detail.goal.id,vale.journey);
  assert.equal(availableActivities(here,w.catalog)[0].id,vale.journey);
  assert.equal(resolveActiveGoal({...here,pinnedGoal:null},w.catalog).detail,undefined);
});

test('首站可出发时结束临时指引，读档保留旧钉选和玩家在手记里新增的钉选',()=>{
  let world=waitingWorld();
  assert.ok(world.guideOpeningActivity(white.watchSignals).ok);
  world=reload(world);
  assert.equal(resolveActiveGoal(world.state,world.catalog).mode,'temporary');
  assert.equal(world.state.pinnedGoal,undefined);
  const temporary=world.state;

  const pass=world.catalog.get(white.pass),regionId='river/event-test/scene';
  const region={...pass,id:regionId,name:'首站',contentHash:'first-stop',places:[],
    episode:{anchor:white.gate,site:{open:true},moments:[]},causeEventIds:[temporary.whitebriar.destination.eventId]};
  const catalog=world.catalog.attach(region,{x:3,y:12});
  const activePackages=[{regionId,anchorId:white.gate,contentHash:region.contentHash}];
  const ready=state=>resolveActiveGoal({...state,activePackages},catalog);
  assert.equal(ready(temporary).detail.goal.id,'seed/white/wish');
  assert.equal(ready(temporary).marker.name,'出关');
  assert.ok(!whiteDialogue({...temporary,activePackages},white.gate,catalog).replies.some(reply=>reply.includes('news-activity:'+white.watchSignals)));

  const legacy=reload(new WorldStore({...temporary,openingActivity:undefined,pinnedGoal:white.watchSignals})).state;
  assert.equal(ready(legacy).detail.goal.id,white.watchSignals);
  assert.ok(world.trackGoal(white.watchSignals).ok);
  assert.equal(world.state.openingActivity,undefined);
  const manual=reload(world).state;
  assert.equal(ready(manual).mode,'pinned');
  assert.equal(ready(manual).marker.name,'旧号台');
});

test('未开关时回不了号；旧档开关后可以路过号台，也可以玩',()=>{
  const before=newAdventure(build);
  assert.equal(playWatchSignals(before,'watch-flag').changed,false);
  assert.equal(before.whitebriar.watchSignals,undefined);
  assert.equal(new WorldStore(before).catalog.locate(white.watchSignals),undefined);

  const w=reload(passWorld());
  assert.equal(progress(w),undefined);
  assert.equal(act(w,'watch-flag').ok,false,'必须先走到号台旁');
  walkNear(w,white.gate);
  assert.equal(progress(w),undefined);
  walkNear(w,white.watchSignals);
  assert.match(talk(w).composer,/石棚来号.*关门开了吗？/);
  assert.match(talk(w).composer,/<strong>关内回号牌<\/strong>/);
  assert.match(talk(w).composer,/data-signal="flag".*data-signal="lamp"/);
  assert.ok(talk(w).replies.some(button=>button.includes('离开旧号台')));
});

test('第一封必须排满且顺序正确；错号可退一记重排',async()=>{
  const initial=passWorld(),events=[];
  walkNear(initial,white.watchSignals);
  const w=new WorldStore(initial.state,initial.catalog,async(_before,_after,appended)=>{ events.push(...appended); });
  const input=action=>w.perform(draft=>act(draft,action));
  assert.equal((await input('watch-send')).ok,false);
  assert.ok((await input('watch-lamp')).ok);
  assert.ok((await input('watch-lamp')).ok);
  assert.match(talk(w).composer,/待发回号.*2 \/ 2 记/);
  assert.equal((await input('watch-flag')).ok,false,'回号板有两个位置');
  const wrong=await input('watch-send');
  assert.equal(wrong.ok,false);
  assert.match(wrong.text,/请重发/);
  assert.deepEqual(progress(w).draft,['lamp','lamp']);
  assert.equal(w.catalog.locate(white.watchFirstArrival),undefined);
  assert.deepEqual(events,[]);

  assert.ok((await input('watch-undo')).ok);
  assert.ok((await input('watch-flag')).ok);
  const accepted=await input('watch-send');
  assert.ok(accepted.ok,accepted.text);
  assert.match(accepted.text,/背篓人进关/);
  assert.deepEqual(progress(w),{draft:[],entryEvent:events.at(-1).eventId});
  assert.deepEqual(events.at(-1).causeEventIds,[w.state.whitebriar.victory]);
  assert.equal(w.catalog.locate(white.watchFirstArrival)?.region.id,white.pass);
  assert.equal(w.catalog.locate(white.watchSecondArrival),undefined);
  assert.equal(w.state.player.bag.herb,0);
  assert.match(talk(w).composer,/药车来号.*重读回号簿.*石棚来号/);
});

test('第二封顺序写入存档，重载后能继续；药车进关只给一次草药',async()=>{
  let w=passWorld();
  walkNear(w,white.watchSignals);
  arrange(w,'lamp','flag');
  assert.ok(act(w,'watch-send').ok);
  const entry=progress(w).entryEvent;
  arrange(w,'flag');
  walkNear(w,white.gate);
  w=reload(w);
  assert.deepEqual(progress(w),{draft:['flag'],entryEvent:entry});
  walkNear(w,white.watchSignals);
  assert.match(talk(w).composer,/待发回号.*1 \/ 4 记/);

  arrange(w,'lamp','lamp','lamp');
  const events=[];
  w=new WorldStore(w.state,w.catalog,async(_before,_after,appended)=>{ events.push(...appended); });
  const send=()=>w.perform(draft=>act(draft,'watch-send'));
  const [delivery,duplicate]=await Promise.all([send(),send()]);
  assert.ok(delivery.ok,delivery.text);
  assert.equal(duplicate.ok,false);
  assert.match(delivery.text,/收下 1 株草药/);
  assert.equal(progress(w).deliveryEvent,events.at(-1).eventId);
  assert.deepEqual(events.at(-1).causeEventIds,[entry]);
  assert.equal(w.catalog.locate(white.watchSecondArrival)?.region.id,white.pass);
  assert.equal(w.state.player.bag.herb,1);

  w=reload(w);
  assert.equal(w.catalog.locate(white.watchFirstArrival)?.region.id,white.pass);
  assert.equal(w.catalog.locate(white.watchSecondArrival)?.region.id,white.pass);
  assert.match(talk(w).composer,/重读回号簿.*石棚来号.*药车来号/);
  assert.equal(talk(w).replies.some(button=>button.includes('white:watch-')),false);
  assert.ok(talk(w).replies.some(button=>button.includes('离开旧号台')));
  assert.equal(act(w,'watch-send').ok,false);
  assert.equal(act(w,'watch-lamp').ok,false);
  assert.deepEqual(progress(w).draft,[]);
  assert.equal(w.state.player.bag.herb,1);
  walkNear(w,white.gate);
});

test('调换第二封的两句会被拒收，存档只接受各阶段能排出的草稿',()=>{
  const w=passWorld();
  walkNear(w,white.watchSignals);
  arrange(w,'lamp','flag');
  assert.ok(act(w,'watch-send').ok);
  arrange(w,'lamp','lamp','flag','lamp');
  assert.equal(act(w,'watch-send').ok,false);
  assert.equal(progress(w).deliveryEvent,undefined);
  assert.deepEqual(progress(w).draft,['lamp','lamp','flag','lamp']);
  assert.equal(watchSignalsSchema.safeParse({draft:['flag','lamp','lamp']}).success,false);
  assert.equal(watchSignalsSchema.safeParse({draft:[],deliveryEvent:'done'}).success,false);
  assert.equal(watchSignalsSchema.safeParse({draft:['lamp'],entryEvent:'entry',deliveryEvent:'done'}).success,false);
});
