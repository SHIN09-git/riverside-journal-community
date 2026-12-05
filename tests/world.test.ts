import test from 'node:test';
import assert from 'node:assert/strict';
import {
  distance,
  enemyStart,
  geometry,
  ROAD_LOOKOUT,
  regions,
  route,
  same,
  seedCatalog,
  start,
  walkable,
  type Point
} from '../content/seed/regions';
import { face, MAX_HP, newWorld, validateSave, WorldStore, type Outcome } from '../src/world/store';
import { river } from '../content/seed/water-day';
import { goals } from '../src/world/goals';
import { waterActionsAt, waterStatus } from '../src/world/water-day';
import { observedCauses, relevantExperience } from '../src/server/candidates.mjs';
import type { PlayerEventV2 } from '../src/contracts/observation';
import { localEncounters } from '../src/world/encounters';
import { authorWorld, factsForCandidate } from '../src/world/episodes';

const fresh = () => new WorldStore(newWorld('riverside-m0-test'));
test('同一批货的商店与柜台共用余量，混合兑付可追到实际的旧货单',async()=>{
  const events:PlayerEventV2[]=[];
  const initial=newWorld('freight-test');initial.player.gold=50;
  const w=new WorldStore(initial,seedCatalog,async(_old,_next,batch)=>{events.push(...batch);});
  const moveTo=(id:string)=>{
    const {region,place}=w.catalog.locate(id)!;
    const pos=[{x:place.x+1,y:place.y},{x:place.x-1,y:place.y}]
      .find(tile=>w.catalog.walkable(region.id,tile))!;
    Object.assign(w.state.player,{region:region.id,...pos});
  };
  const travel=async(to:string)=>{
    const p=w.state.player,exit=w.catalog.get(p.region).exits.find(e=>e.to===to)!;
    const path=w.catalog.route(p.region,p,q=>same(q,exit));
    assert.ok(path);
    for(const q of path) assert.ok(await w.perform(d=>d.step(face(d.state.player,q))));
    assert.equal(w.state.player.region,to);
  };
  for(const flow of ['undecided','mill','nursery']) {
    if(w.state.player.region==='road') await travel('town');
    moveTo(river.gate);
    assert.ok((await w.perform(d=>d.workAtWater(river.gate,flow))).ok);
    await travel('road');
  }
  const day=()=>w.state.waterDay!,lots=()=>day().shipments;
  const herbTotal=day().stock.northHerb;
  moveTo(river.merchant);assert.ok((await w.perform(d=>d.trade('buy','herb',river.merchant,herbTotal))).ok);
  const receipt=events.at(-1)!;assert.equal(receipt.kind,'goods_traded');
  assert.equal(day().stock.northHerb,0);
  const herbLoads=[lots().carriers!,lots().nursery!].sort((a,b)=>Number(a.deliveredBy!.split(':').at(-1))-Number(b.deliveredBy!.split(':').at(-1)));
  assert.equal(receipt.payload.cargo?.reduce((n,p)=>n+p.amount,0),herbTotal-1,'有一株原是散货，其余来自两担药');
  assert.deepEqual(receipt.causeEventIds,herbLoads.map(lot=>lot.deliveredBy));
  const afterBuy=structuredClone(lots());assert.ok((await w.perform(d=>d.trade('sell','herb',river.merchant,1))).ok);
  assert.deepEqual(lots(),afterBuy,'新收的草药进散货，不写回任何旧货担');
  moveTo(river.freight);assert.ok((await w.perform(d=>d.workAtWater(river.freight,'barter-grain','mill'))).ok);
  const exchange=events.at(-1)!;assert.equal(exchange.kind,'supplies_exchanged');
  assert.deepEqual(exchange.causeEventIds,[lots().mill!.deliveredBy]);
  const byId=new Map(events.map(e=>[e.eventId,e]));
  const ancestry=observedCauses({events:byId},[exchange.eventId]);
  assert.ok(ancestry.includes(lots().mill!.orderedBy));
  assert.ok(!ancestry.includes(day().allocationEvent),'粮担不能继承最近一次给苗圃放水的决定');
  assert.equal(lots().mill!.remaining,1);
  const ctx=authorWorld(w.state,w.catalog);
  assert.equal(ctx.valley!.deliveries.find(c=>c.load==='mill')!.remaining,1);
  assert.ok(!ctx.work!.some(option=>option.id.endsWith('#barter-grain/mill')));
  const corrupt=structuredClone(w.state);corrupt.waterDay!.shipments.mill!.remaining=3;corrupt.waterDay!.stock.northGrain=0;
  assert.throws(()=>validateSave(corrupt,corrupt.buildId));
});
test('每趟北驿只装当前安排的一担，拨遍三槽不会先扣仓货',()=>{
  function walk(w:WorldStore,goal:(p:Point)=>boolean) {
    const p=w.state.player;
    const steps=w.catalog.route(p.region,p,goal,localEncounters(w.state).filter(e=>e.hp>0));
    assert.ok(steps);
    for(const q of steps) assert.ok(w.step(face(w.state.player,q)));
  }
  function useGate(w:WorldStore,flow:string) {
    const gate=w.catalog.locate(river.gate)!.place;
    walk(w,p=>distance(p,gate)===1);
    assert.ok(w.workAtWater(river.gate,flow).ok);
  }
  function travel(w:WorldStore,to:string) {
    const exit=w.catalog.get(w.state.player.region).exits.find(e=>e.to===to)!;
    walk(w,p=>same(p,exit));
    assert.equal(w.state.player.region,to);
  }
  const mill=fresh(), nursery=fresh();
  for(const flow of ['undecided','nursery','mill']) useGate(mill,flow);
  for(const flow of ['undecided','mill','nursery']) useGate(nursery,flow);
  for(const w of [mill,nursery]) {
    assert.deepEqual(w.state.waterDay!.shipments,{});
    assert.equal(w.state.waterDay!.stock.millGrain,4);
    assert.equal(w.state.waterDay!.stock.nurseryHerb,4);
  }
  assert.match(waterStatus(river.gate,mill.state)!,/磨坊粮担.*到北驿前可改槽换货/);
  assert.match(waterStatus(river.gate,nursery.state)!,/苗圃药担.*到北驿前可改槽换货/);
  travel(mill,'woods');
  travel(mill,'road');
  travel(nursery,'road');
  assert.deepEqual(Object.keys(mill.state.waterDay!.shipments),['mill']);
  assert.deepEqual(Object.keys(nursery.state.waterDay!.shipments),['nursery']);
  assert.ok(mill.state.waterDay!.shipments.mill?.deliveredBy);
  assert.ok(nursery.state.waterDay!.shipments.nursery?.deliveredBy);

  const legacy=fresh();
  useGate(legacy,'undecided');
  const day=legacy.state.waterDay!;
  day.stock.nurseryHerb--;
  day.shipments.carriers={orderedBy:day.allocationEvent!,quantity:1};
  const pending=structuredClone(day.shipments.carriers);
  const restored=new WorldStore(validateSave(structuredClone(legacy.state),legacy.state.buildId));
  useGate(restored,'mill');
  travel(restored,'road');
  assert.deepEqual(Object.keys(restored.state.waterDay!.shipments),['carriers']);
  assert.equal(restored.state.waterDay!.shipments.carriers!.orderedBy,pending.orderedBy);
  assert.equal(restored.state.waterDay!.stock.nurseryHerb,3,'旧货单已经扣过库，抵达时不能再扣');
  assert.equal(restored.state.waterDay!.shipments.carriers!.remaining,1);
  travel(restored,'town');
  travel(restored,'road');
  assert.deepEqual(Object.keys(restored.state.waterDay!.shipments),['carriers','mill']);
});
test('分水日第一次货运实际抵达北驿，改向与读档保留已兑付的货物和人物位置', () => {
  const world = fresh();
  function walkTo(goal: (p: Point) => boolean) {
    const {player} = world.state;
    const path = world.catalog.route(player.region, player, goal);
    assert.ok(path, '应当有可走的路');
    for (const tile of path) assert.ok(world.step(face(world.state.player, tile)));
  }
  function visit(id: string) {
    const person = world.catalog.locate(id)!;
    assert.equal(person.region.id, world.state.player.region);
    walkTo(p => distance(p, person.place) === 1);
  }
  function travel(to: string) {
    const exit = world.catalog.get(world.state.player.region).exits.find(e => e.to === to)!;
    walkTo(p => same(p, exit));
    assert.equal(world.state.player.region, to);
  }
  visit(river.gate);
  assert.ok(world.workAtWater(river.gate, 'mill').ok);
  assert.equal(world.catalog.connections[river.oldCanal].open, true);
  travel('road');
  assert.equal(world.catalog.locate(river.merchant)?.region.id, 'road');
  visit(river.freight);
  assert.ok(world.workAtWater(river.freight, 'barter-grain').ok);
  const grain = world.state.player.bag.grain;
  const delivered = structuredClone(world.state.waterDay!.shipments.mill);
  assert.ok(delivered?.deliveredBy);
  travel('town');
  visit(river.gate);
  assert.ok(world.workAtWater(river.gate, 'nursery').ok);
  assert.equal(world.catalog.connections[river.oldCanal].open, false);
  travel('road');
  const resumed = new WorldStore(validateSave(structuredClone(world.state), world.state.buildId));
  assert.deepEqual(resumed.state.waterDay!.shipments.mill, delivered);
  assert.equal(resumed.state.waterDay!.stock.northGrain, 3);
  assert.equal(resumed.state.waterDay!.stock.northHerb, 5);
  assert.equal(resumed.state.player.bag.grain, grain);
  assert.equal(resumed.catalog.locate(river.miller)?.region.id, 'road');
  assert.equal(resumed.ferryCrew(), undefined);
});
test('北驿的货签与实测水线能在望台以北的车辙辨出高路，往返记录保留原始证据', async () => {
  const events: PlayerEventV2[]=[];
  const w=new WorldStore(newWorld('test'),seedCatalog,async (_before,_after,batch)=>{ events.push(...batch); });
  async function walk(goal:(p:Point)=>boolean) {
    const p=w.state.player, obstacles=localEncounters(w.state).filter(e=>e.hp>0);
    const path=w.catalog.route(p.region,p,goal,obstacles);
    assert.ok(path);
    for(const tile of path) assert.ok(await w.perform(d=>d.step(face(d.state.player,tile))));
  }
  async function approach(id:string) {
    const at=w.catalog.locate(id)!;
    assert.equal(at.region.id,w.state.player.region);
    await walk(p=>distance(at.place,p)===1);
  }
  async function travel(to:string,connectionId?:string) {
    const exit=w.catalog.get(w.state.player.region).exits.find(e=>e.to===to && (!connectionId || e.connectionId===connectionId));
    assert.ok(exit);
    await walk(p=>same(p,exit));
    assert.equal(w.state.player.region,to);
    assert.ok(same(w.state.player,exit.arrival));
  }
  const work=(id:string,action:string)=>w.perform(d=>d.workAtWater(id,action));
  const inquiry=()=>goals(w.state,w.catalog).find(g=>g.id==='seed/goals/channel')!;
  await approach(river.ruler);assert.ok((await work(river.ruler,'measure')).ok);
  await travel('road');assert.equal(inquiry().target,river.freight);
  await approach(ROAD_LOOKOUT);
  assert.ok((await w.perform(d=>d.interact(ROAD_LOOKOUT))).ok);
  assert.equal(w.state.facts.lookout,true);
  assert.ok(!waterActionsAt(ROAD_LOOKOUT,w.state.waterDay!).includes('survey'));
  assert.equal((await work(ROAD_LOOKOUT,'survey')).ok,false);
  await approach(river.roadHigh);assert.equal((await work(river.roadHigh,'survey')).ok,false);
  assert.equal(w.catalog.connections[river.ridgePath].open,false);
  await approach(river.freight);assert.ok((await work(river.freight,'inspect-cargo')).ok);
  assert.equal(inquiry().target,river.freight);
  assert.ok((await work(river.freight,'compare-cargo')).ok);
  assert.equal(inquiry().target,ROAD_LOOKOUT);
  assert.ok(waterActionsAt(river.roadHigh,w.state.waterDay!).includes('survey'));
  await approach(ROAD_LOOKOUT);assert.equal((await work(ROAD_LOOKOUT,'survey')).ok,false);
  assert.equal((await work(river.roadHigh,'survey')).ok,false);
  const high=w.catalog.locate(river.roadHigh)!.place;
  await walk(p=>same(p,high));assert.ok((await work(river.roadHigh,'survey')).ok);
  const survey=w.state.waterDay!.clues['north-track']!;
  assert.equal(survey.placeId,river.roadHigh);
  assert.ok(inquiry().done);
  assert.equal((await work(river.roadHigh,'survey')).ok,false);
  assert.ok(!waterActionsAt(river.roadHigh,w.state.waterDay!).includes('survey'));
  assert.equal(w.catalog.connections[river.oldCanal].open,false);
  const historic=structuredClone(w.state);delete historic.waterDay!.clues['north-track']!.placeId;
  const formerlyOpen=new WorldStore(validateSave(historic,historic.buildId));
  assert.ok(formerlyOpen.catalog.connections[river.oldCanal].open,'旧存档能继续使用已走过的东口');
  const reopened=new WorldStore(validateSave(structuredClone(w.state),w.state.buildId));
  assert.equal(reopened.catalog.connections[river.oldCanal].open,false);assert.ok(reopened.catalog.connections[river.ridgePath].open);
  await travel('woods',river.ridgePath);
  const outbound=events.at(-1)!;
  assert.ok(outbound.kind==='region_entered' && outbound.payload.firstPassage);
  assert.deepEqual(w.state.firstPassages,{[river.ridgePath]:outbound.eventId});
  await travel('road',river.ridgePath);
  const trail=events.at(-1)!;assert.equal(trail.kind,'region_entered');
  assert.equal(trail.payload.firstPassage,undefined);
  assert.deepEqual(trail.causeEventIds,[survey.eventId]);
  assert.deepEqual(trail.targetIds,['road',river.ridgePath]);
  const branch={events:new Map(events.map(e=>[e.eventId,e])),latest:{worldSummary:{candidateFacts:factsForCandidate(w.state,w.catalog)}}};
  const c=w.state.waterDay!.clues,parents=[survey.eventId,c['cargo-route']!.eventId,c['town-mark']!.eventId,c['cargo-mark']!.eventId];
  assert.deepEqual(observedCauses(branch,[trail.eventId]),[trail.eventId,...parents]);
  assert.deepEqual(new Set(relevantExperience(branch,[],[trail]).relatedHistory.map(e=>e.id)),new Set(parents));
  assert.equal(events.filter(e=>e.kind==='clue_found' && e.payload.clueId==='north-track').length,1);
});
test('低岸绳痕教会侧面牵木，过渠与读档保留亲手搭桥的经过',async()=>{
  const events:PlayerEventV2[]=[];
  const w=new WorldStore(newWorld('tow-test'),seedCatalog,async(_old,_next,batch)=>{events.push(...batch);});
  const stand=(x:number,y:number)=>Object.assign(w.state.player,{region:'woods',x,y});
  const work=(site:string,verb:string)=>w.perform(d=>d.workAtWater(site,verb));
  const bag=structuredClone(w.state.player.bag);
  stand(17,11);assert.equal((await work(river.log,'tow')).ok,false);
  assert.equal((await work(river.woodsLow,'trace-rope')).ok,false);
  const at=w.catalog.locate(river.woodsLow)!.place;
  stand(at.x,at.y);assert.ok((await work(river.woodsLow,'trace-rope')).ok);
  const clue=w.state.waterDay!.clues['tow-knot']!;
  assert.equal(clue.placeId,river.woodsLow);assert.deepEqual(clue.causes,[]);
  assert.equal(w.catalog.connections[river.ridgePath].open,false);
  assert.equal(w.catalog.connections[river.oldCanal].open,false);
  assert.ok(waterActionsAt(river.log,w.state.waterDay!).includes('tow'));
  stand(18,12);assert.equal((await work(river.log,'tow')).ok,false);
  stand(17,13);assert.ok((await work(river.log,'push')).ok);
  stand(16,11);assert.equal((await work(river.log,'tow')).ok,false);
  assert.ok((await work(river.log,'reset-log')).ok);
  stand(17,11);assert.ok((await work(river.log,'tow')).ok);
  const timber=events.at(-1)!;assert.equal(timber.kind,'timber_moved');
  assert.deepEqual(timber.payload,{from:{x:17,y:12},to:{x:19,y:12},bridge:true,method:'tow'});
  assert.deepEqual(timber.causeEventIds,[clue.eventId]);assert.equal(w.state.waterDay!.bridgeEvent,timber.eventId);
  assert.equal(geometry(w.catalog.get('woods'),19,12),'bridge');
  assert.ok(w.catalog.connections[river.oldCanal].open);assert.equal(w.catalog.connections[river.ridgePath].open,false);
  stand(18,12);assert.equal((await work(river.log,'tow')).ok,false);
  const exit=w.catalog.get('woods').exits.find(e=>e.connectionId===river.oldCanal)!;
  const adjacent=[{x:exit.x-1,y:exit.y},{x:exit.x+1,y:exit.y}].find(p=>w.catalog.walkable('woods',p))!;
  stand(adjacent.x,adjacent.y);assert.ok(await w.perform(d=>d.step(face(d.state.player,exit))));
  const crossing=events.findLast(e=>e.kind==='region_entered')!;
  assert.deepEqual(crossing.causeEventIds,[timber.eventId]);
  assert.deepEqual(observedCauses({events:new Map(events.map(e=>[e.eventId,e]))},[crossing.eventId]),[crossing.eventId,timber.eventId,clue.eventId]);
  const reopened=new WorldStore(validateSave(structuredClone(w.state),w.state.buildId));
  assert.deepEqual(reopened.state.player.bag,bag);
  assert.deepEqual(reopened.state.waterDay!.clues['tow-knot'],clue);
  assert.equal(reopened.state.waterDay!.bridgeEvent,timber.eventId);
  assert.ok(reopened.catalog.connections[river.oldCanal].open && !reopened.catalog.connections[river.ridgePath].open);
});
test('旧渠先被剧情改过地面，杉木只能在能放稳的地方搭桥，读档仍能看到桥面',()=>{
  for(const surface of ['water','sand'] as const) {
    const s=newWorld('crossing-test');
    s.edits={people:{},roads:{},services:{},evidence:{},crossing:{hash:'c'.repeat(64),eventId:s.branchId+':1',surface}};
    const w=new WorldStore(s);
    const mark=w.catalog.locate(river.woodsLow)!.place;
    Object.assign(w.state.player,{region:'woods',x:mark.x,y:mark.y});assert.ok(w.workAtWater(river.woodsLow,'trace-rope').ok);
    Object.assign(w.state.player,{x:17,y:11});
    assert.equal(geometry(w.catalog.get('woods'),19,12),surface);
    const built=surface==='sand';
    assert.equal(w.workAtWater(river.log,'tow').ok,built);
    const reopened=new WorldStore(validateSave(structuredClone(w.state),w.state.buildId));
    assert.equal(reopened.state.waterDay!.bridge,built);
    assert.deepEqual(reopened.state.edits!.crossing,s.edits.crossing);
    assert.equal(geometry(reopened.catalog.get('woods'),19,12),built?'bridge':'water');
  }
});
test('三个区域的出口可通行，每个交互和敌人均可从入口接近', () => {
  const spawns = { town: start, woods: { x: 1, y: 11 }, road: { x: 18, y: 19 } };
  for (const region of Object.values(regions)) {
    const from = spawns[region.id];
    for (const o of region.places)
      assert.ok(
        route(region.id, from, (p) => distance(p, o) === 1),
        o.id
      );
    for (const e of region.exits) {
      assert.ok(
        route(region.id, from, (p) => same(p, e)),
        region.id + ' → ' + e.to
      );
      assert.ok(walkable(e.to, e.arrival));
      assert.ok(regions[e.to].exits.some((back) => back.to === region.id));
    }
  }
  assert.ok(route('woods', spawns.woods, (p) => distance(p, enemyStart) === 1));
});
test('水面、房屋、人物和地图边界阻挡移动，木桥可通行', () => {
  const store = fresh();
  assert.equal(store.step('left'), false);
  assert.ok(same(store.state.player, start));
  assert.equal(geometry(regions.town, 5, 6), 'water');
  assert.equal(walkable('town', { x: 5, y: 6 }), false);
  assert.equal(walkable('town', { x: 13, y: 5 }), false);
  assert.equal(walkable('town', { x: -1, y: 11 }), false);
  assert.ok(walkable('town', { x: 6, y: 11 }));
  Object.assign(store.state.player, { x: 32, y: 11 });
  store.step('right');
  assert.equal(store.state.player.region, 'woods');
  store.step('left');
  assert.equal(store.state.player.region, 'town');
});
test('只有邻近的真实交互能取得物品，采集、木箱与掉落各结算一次', () => {
  const s = fresh(),
    w = regions.woods.places[0];
  assert.equal(s.interact(w.id).ok, false);
  Object.assign(s.state.player, { region: 'woods', x: w.x, y: w.y + 1 });
  assert.ok(s.interact(w.id).ok);
  assert.equal(s.interact(w.id).ok, false);
  assert.equal(s.state.player.bag.grain, 1);
  Object.assign(s.state.player, { x: 26, y: 15 });
  assert.ok(s.interact('seed/woods/chest').ok);
  assert.equal(s.interact('seed/woods/chest').ok, false);
  assert.equal(s.state.player.gold, 12);
  Object.assign(s.state.player, { x: enemyStart.x - 1, y: enemyStart.y });
  s.enemyTurn();
  assert.equal(s.state.player.hp, MAX_HP - 1);
  assert.ok(s.attack().ok);
  assert.ok(s.attack().ok);
  assert.equal(s.state.entities.enemy.hp, 0);
  assert.ok(s.takeDrop().ok);
  assert.equal(s.takeDrop().ok, false);
  assert.ok(s.use('herb').ok);
  assert.equal(s.state.player.hp, MAX_HP);
  assert.equal(s.use('herb').ok, false);
  Object.assign(s.state.player, { region: 'town', x: 10, y: 14 });
  assert.ok(s.interact('seed/town/rest').ok);
  assert.deepEqual(s.state.entities.harvested, []);
  assert.deepEqual(s.state.entities.enemy, { ...enemyStart, hp: 3 });
  assert.ok(s.state.entities.chestOpened);
});
test('交易余额和库存不足时不提交变更', () => {
  const s = fresh();
  Object.assign(s.state.player, { x: 26, y: 16 });
  assert.ok(s.trade('buy', 'grain').ok);
  assert.equal(s.state.player.gold, 1);
  const a = structuredClone(s.state);
  assert.equal(s.trade('buy', 'grain').ok, false);
  assert.deepEqual(s.state, a);
  assert.ok(s.trade('sell', 'grain').ok);
  assert.equal(s.state.player.gold, 3);
  assert.equal(s.state.facts.sold, 1);
  const b = structuredClone(s.state);
  assert.equal(s.trade('sell', 'grain').ok, false);
  assert.deepEqual(s.state, b);
  Object.assign(s.state.player,{gold:30});
  assert.ok(s.trade('buy','grain',undefined,3).ok);
  assert.equal(s.state.player.gold,18);assert.equal(s.state.player.bag.grain,3);
  const cart=structuredClone(s.state);
  assert.equal(s.trade('sell','grain',undefined,4).ok,false);
  assert.equal(s.trade('buy','grain',undefined,-1).ok,false);
  assert.deepEqual(s.state,cart);
});
for (const choice of ['donated', 'sold', 'kept'] as Outcome[])
  test('委托选择 ' + choice + ' 对应的金币、物品、事实和委托结果', () => {
    const s = fresh();
    assert.ok(s.accept().ok);
    assert.equal(s.resolveQuest(choice).ok, false);
    s.state.player.bag.grain = 3;
    if (choice === 'sold') Object.assign(s.state.player, { x: 26, y: 16 });
    assert.ok(s.resolveQuest(choice).ok);
    assert.deepEqual(s.state.quest, { stage: 'complete', outcome: choice });
    assert.equal(s.state.player.gold, choice === 'sold' ? 11 : 5);
    assert.equal(s.state.player.bag.grain, choice === 'kept' ? 3 : 0);
    assert.equal(s.state.facts.sold, choice === 'sold' ? 3 : 0);
    assert.equal(s.state.facts.donated, choice === 'donated' ? 3 : 0);
    const done = structuredClone(s.state);
    assert.equal(s.resolveQuest(choice).ok, false);
    assert.deepEqual(s.state, done);
    assert.deepEqual(validateSave(JSON.parse(JSON.stringify(s.state)), s.state.buildId), done);
  });
test('濒危时回到渡口并保留物资与任务，兼容构建可恢复存档', () => {
  const s = fresh();
  s.accept();
  const p = s.state.player;
  Object.assign(p, { region: 'woods', x: enemyStart.x - 1, y: enemyStart.y, hp: 1 });
  s.enemyTurn();
  assert.equal(s.state.player.region, 'town');
  assert.equal(s.state.player.hp, MAX_HP);
  assert.ok(walkable('town', s.state.player));
  assert.equal(s.state.quest.stage, 'active');
  assert.equal(s.state.player.gold, 5);
  assert.equal(validateSave(s.state, 'riverside-m0-abc').buildId, 'riverside-m0-abc');
  assert.throws(() => validateSave(s.state, 'unrelated'));
  assert.throws(() => validateSave({ ...s.state, schemaVersion: 3 }, s.state.buildId));
});
