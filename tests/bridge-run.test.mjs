import test from 'node:test';
import assert from 'node:assert/strict';
import {caches,channels,glide,launched,moored,strokes,voyage,arrows} from '../src/contracts/bridge-run.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {worldContext} from '../src/contracts/episode.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';
import {riverHint} from '../src/world/bridge-run.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {resolveActiveGoal} from '../src/world/goals.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {fieldTargets} from '../src/client/targets.ts';
import {distance,dirs,same} from '../content/seed/regions.ts';

const build='riverside-m3-bridge-run-test';
const run=w=>w.state.whitebriar.bridgeRun;
const act=(w,cmd,place=white.boat)=>w.perform(d=>d.whiteAction('boat-'+cmd,place));
const direct=['010','101310','01200101','01203210120'];
const bottles=['13010','01032310','01200121301','101203232230100'];
function village(events=[]) {
  const s=newAdventure(build);
  s.whitebriar.alarm=s.whitebriar.sword=true;
  s.whitebriar.soldiers.forEach(enemy=>enemy.hp=0);
  return new WorldStore(s,undefined,async(_prev,_next,rows)=>events.push(...rows));
}
async function walk(w,id) {
  const {place}=w.catalog.locate(id);
  for(const tile of w.catalog.route(w.state.player.region,w.state.player,q=>distance(q,place)===1)) {
    const p=w.state.player;
    const direction=Object.keys(dirs).find(k=>same(tile,{x:p.x+dirs[k].x,y:p.y+dirs[k].y}));
    assert.ok(direction && await w.perform(d=>d.step(direction)));
  }
}
async function play(w,path) {
  for(const d of path) assert.ok((await act(w,strokes[d])).ok,'划桨 '+d+' / '+path);
}

test('四段河道的普通路线、绕路取瓶和每个可达停靠点都有解，指路不绕圈',()=>{
  for(const [level,c] of channels.entries()) {
    const first=launched(c),seen=new Map(),queue=[[first,'']];
    const best=[];
    for(const [boat,path] of queue) {
      const id=JSON.stringify(boat);
      if(seen.has(id)) continue;
      seen.set(id,boat);
      if(moored(c,boat)) {
        best[Number(boat.bottle)] ??= path.length;
        continue;
      }
      for(let d=0;d<4;d++) {
        const {boat:next,wake}=glide(c,boat,d);
        assert.ok(wake.length<=c.tiles.length*4,'水流不形成无限回环');
        queue.push([next,path+d]);
      }
      let at=boat;
      const hints=new Set();
      while(!moored(c,at)) {
        const key=at.at+':'+at.aboard;
        assert.ok(!hints.has(key),'同一状态不重复提示');
        hints.add(key);
        const hint=riverHint(c,at),d=arrows.findIndex(a=>hint.includes(a));
        assert.notEqual(d,-1);
        at=glide(c,at,d).boat;
      }
    }
    assert.deepEqual(best,[direct[level].length,bottles[level].length]);
    for(const path of [direct[level],bottles[level]]) assert.ok(moored(c,voyage(c,path)),c.name+' '+path);
  }
});

test('桥下小艇只在村口安全后可用，退桨、存读档和重划不重复发钱，也不逐桨上报',async()=>{
  const fresh=new WorldStore(newAdventure(build));
  assert.equal(fresh.catalog.locate(white.boat),undefined);
  const rows=[],w=village(rows);
  assert.equal((await act(w,'up')).ok,false);
  await walk(w,white.boat);
  assert.equal((await act(w,'next')).ok,false);
  assert.equal((await act(w,'left')).ok,false);
  assert.equal((await act(w,'inn')).ok,false);
  await play(w,'1');
  assert.equal(w.state.player.gold,5);
  assert.equal((await act(w,'undo')).ok,true);
  await play(w,'01');
  assert.deepEqual(rows,[]);
  const {state,catalog}=await restoreWorld(JSON.parse(JSON.stringify(w.state)),build);
  const loaded=new WorldStore(state,catalog);
  assert.deepEqual(run(loaded),run(w));
  await play(loaded,'0');
  assert.equal(run(loaded).landings[0].bottle,false);
  await play(w,'0');
  assert.equal((await act(w,'undo')).ok,false);
  for(let i=0;i<2;i++) {
    assert.ok((await act(w,'reset')).ok);
    await play(w,bottles[0]);
    assert.equal(w.state.player.gold,6);
    assert.equal(run(w).landings[0].best,3);
  }
  assert.deepEqual(rows.map(e=>e.payload.action),['boat-land-0','boat-bottle']);
  assert.deepEqual(rows[1].causeEventIds,[rows[0].eventId]);
});

test('救出托比后临时指引退场，铜铃去向互斥，首站路引与手动钉选不变',async()=>{
  for(const to of ['captain','inn']) {
    const events=[],w=village(events);
    const pin='seed/white/ability';
    await w.perform(d=>d.trackGoal(pin));
    await w.perform(d=>d.guideOpeningActivity(white.boat));
    assert.equal(resolveActiveGoal(w.state,w.catalog).detail.goal.id,white.boat);
    await walk(w,white.boat);
    for(const [i,path] of bottles.entries()) {
      if(i) assert.ok((await act(w,'next')).ok);
      await play(w,path);
      assert.equal(!!w.catalog.locate(white.toby),i>=2);
      assert.equal(resolveActiveGoal(w.state,w.catalog).detail.goal.id,i<2?white.boat:pin);
    }
    await walk(w,white.toby);
    assert.ok((await act(w,to,white.toby)).ok);
    for(const cmd of ['inn','captain']) assert.equal((await act(w,cmd,white.toby)).ok,false);
    assert.equal(w.state.player.gold,to==='inn'?12:9);
    assert.equal(run(w).bell.to,to);
    assert.equal(w.state.whitebriar.destination,undefined);
    const {state,catalog}=await restoreWorld(JSON.parse(JSON.stringify(w.state)),build);
    const facts=worldContext.parse(authorWorld(state,catalog)).frontier.riverRescue;
    assert.equal(facts.toby,run(w).landings[2].event);
    assert.deepEqual(facts.hung,run(w).bell);
    assert.equal(facts.log,undefined);
    assert.ok(whiteDialogue(state,white.mara,catalog).lines[0].includes(to==='inn'?'三只鸡':'托比'));
    const battle=new WorldStore(state,catalog);
    Object.assign(state.player,{region:white.pass,x:18,y:11});
    const hits=[];
    for(let i=0;i<7 && !battle.state.whitebriar.victory;i++) {
      Object.assign(battle.state.whitebriar.boss,{pose:'stunned',struck:false});
      assert.ok(battle.attack(white.warden).ok);
      hits.push(battle.state.whitebriar.boss.hp);
      assert.equal(battle.attack(white.warden).ok,false);
    }
    assert.deepEqual(hits,to==='inn'?[8,6,4,2,0]:[8,6,2,0]);
  }
});

test('船长实地寻宝靠近才发现，顺序、存档和一次性奖励一致',async()=>{
  const events=[],w=village(events);
  await walk(w,white.boat);
  await play(w,direct[0]);
  assert.equal(fieldTargets(w).some(t=>t.id===caches[0].id),false);
  for(const [i,cache] of caches.entries()) {
    assert.equal((await act(w,'dig',white.boat)).ok,false);
    if(caches[i+1]) assert.equal(w.catalog.locate(caches[i+1].id),undefined);
    await walk(w,cache.id);
    assert.ok(fieldTargets(w).some(t=>t.id===cache.id));
    assert.ok((await act(w,'dig',cache.id)).ok);
    assert.equal((await act(w,'dig',cache.id)).ok,false);
    assert.equal(w.catalog.locate(cache.id),undefined);
    const {state,catalog}=await restoreWorld(JSON.parse(JSON.stringify(w.state)),build);
    assert.equal(state.whitebriar.bridgeRun.finds.length,i+1);
    assert.equal(catalog.locate(cache.id),undefined);
  }
  assert.equal(w.state.player.gold,6);
  assert.equal(w.state.player.bag.herb,1);
  assert.deepEqual(events.slice(1).map(e=>e.causeEventIds[0]),events.slice(0,-1).map(e=>e.eventId));
});
