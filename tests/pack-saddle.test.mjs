import assert from 'node:assert/strict';
import test from 'node:test';
import {dirs,distance,same} from '../content/seed/regions.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {resolveActiveGoal} from '../src/world/goals.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';

const build='riverside-m3-pack-saddle-test';
const packing=world=>world.state.whitebriar.packSaddle;
const act=(world,action)=>world.perform(draft=>draft.whiteAction(action,white.saddle));

function openWorld(events=[]) {
  const state=newAdventure(build);
  state.whitebriar.alarm=true;
  state.whitebriar.soldiers.forEach(soldier=>{soldier.hp=0;});
  return new WorldStore(state,undefined,async(_before,_after,recorded)=>{events.push(...recorded);});
}

async function walk(world,goal) {
  const player=world.state.player;
  const route=world.catalog.route(player.region,player,goal);
  assert.ok(route,'去驮架的路应当可走');
  for(const tile of route) {
    const p=world.state.player;
    const direction=Object.keys(dirs).find(dir=>same(tile,{x:p.x+dirs[dir].x,y:p.y+dirs[dir].y}));
    assert.ok(direction && await world.perform(draft=>draft.step(direction)));
  }
}

async function near(world) {
  const at=world.catalog.locate(white.saddle);
  assert.equal(at?.region.id,white.village);
  await walk(world,tile=>distance(tile,at.place)===1);
  return at.place;
}

async function restored(world) {
  const {state,catalog}=await restoreWorld(JSON.parse(JSON.stringify(world.state)),build,()=>assert.fail());
  return new WorldStore(state,catalog);
}

test('村口安静后才可装货，卸下和暂离会保留物资与未完成摆法',async()=>{
  const fresh=new WorldStore(newAdventure(build));
  assert.equal(fresh.catalog.locate(white.saddle),undefined);
  assert.equal((await act(fresh,'saddle-left-wheat')).ok,false);

  let world=openWorld();
  const place=await near(world);
  const player=structuredClone(world.state.player),seq=world.state.eventSeq;
  assert.equal(packing(world),undefined);
  assert.match((await act(world,'saddle-test')).text,/地上还有 6 件货/);
  assert.equal((await act(world,'saddle-left-wheat')).ok,true);
  assert.equal((await act(world,'saddle-right-oats')).ok,true);
  const talk=whiteDialogue(world.state,white.saddle,world.catalog);
  assert.match(talk.composer,/data-tilt="left">左头低，比另一边重 2 斤/);
  assert.ok(talk.replies.some(reply=>reply.includes('先离开')));
  const before=world.state;
  assert.match((await act(world,'saddle-test')).text,/朝左边滑/);
  assert.equal(world.state,before);
  assert.equal((await act(world,'saddle-ground-wheat')).ok,true);
  assert.equal(packing(world).positions.wheat,'ground');
  assert.match((await act(world,'saddle-test')).text,/朝右边滑/);
  assert.deepEqual(world.state.player,player);
  assert.equal(world.state.eventSeq,seq);

  await walk(world,tile=>distance(tile,place)>1);
  assert.equal((await act(world,'saddle-reset')).ok,false);
  world=await restored(world);
  await near(world);
  assert.equal(packing(world).positions.oats,'right');
  assert.match(whiteDialogue(world.state,white.saddle,world.catalog).composer,/右头低，比另一边重 6 斤/);
  assert.equal((await act(world,'saddle-reset')).ok,true);
  assert.ok(Object.values(packing(world).positions).every(position=>position==='ground'));
  assert.equal(packing(world).completedEvent,undefined);
});

test('试走要求装齐与两侧等重，两种配法都只记一次完工和奖励',async()=>{
  const layouts=[
    {left:['wheat','oats'],right:['oil','beans','barley','salt']},
    {left:['wheat','oil','salt'],right:['oats','beans','barley']}
  ];
  for(const layout of layouts) {
    const events=[];
    let world=openWorld(events);
    world.state.whitebriar.sword=true;
    const main='seed/white/chapter';
    assert.ok((await world.perform(draft=>draft.trackGoal(main))).ok);
    assert.ok((await world.perform(draft=>draft.guideOpeningActivity(white.saddle))).ok);
    assert.equal(resolveActiveGoal(world.state,world.catalog).detail.goal.id,white.saddle);
    assert.equal(world.state.pinnedGoal,main);
    await near(world);
    const grain=world.state.player.bag.grain;
    assert.ok((await act(world,'saddle-left-oil')).ok);
    assert.ok((await act(world,'saddle-right-beans')).ok);
    assert.match((await act(world,'saddle-test')).text,/两头是平的。地上还有 4 件货/);
    assert.ok((await act(world,'saddle-reset')).ok);
    for(const [side,cargo] of Object.entries(layout)) {
      for(const item of cargo) assert.ok((await act(world,`saddle-${side}-${item}`)).ok);
    }
    const last=layout.right.at(-1);
    assert.ok((await act(world,`saddle-left-${last}`)).ok);
    assert.equal((await act(world,'saddle-test')).ok,false);
    assert.equal(world.state.player.bag.grain,grain);
    assert.ok((await act(world,`saddle-right-${last}`)).ok);

    const success=await act(world,'saddle-test');
    assert.ok(success.ok,success.text);
    assert.match(success.text,/两头各 14 斤，驮架没晃/);
    const completed=structuredClone(packing(world));
    const work=events.filter(event=>event.kind==='frontier_action' && event.payload.action==='saddle-test');
    assert.equal(work.length,1);
    assert.equal(work[0].eventId,completed.completedEvent);
    assert.deepEqual(work[0].targetIds,[white.saddle]);
    assert.equal(world.state.player.bag.grain,grain+1);
    assert.equal(world.state.openingActivity,undefined);
    assert.equal(resolveActiveGoal(world.state,world.catalog).detail.goal.id,main);

    world=await restored(world);
    assert.deepEqual(packing(world),completed);
    const readback=whiteDialogue(world.state,white.saddle,world.catalog);
    assert.match(readback.lines.join(''),/货签.*装法/);
    assert.match(readback.composer,/data-complete/);
    assert.equal(readback.composer.match(/14 斤/g)?.length,2);
    assert.doesNotMatch(readback.composer,/data-act=/);
    assert.equal((await act(world,'saddle-test')).ok,false);
    assert.equal((await act(world,'saddle-reset')).ok,false);
    assert.equal(world.state.player.bag.grain,grain+1);
  }
});
