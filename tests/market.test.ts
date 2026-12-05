import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { manifestSchema, describe, prepareMap, type PackFiles } from '../src/contracts/content';
import { checkOutput, type MarketInput, type MarketOutput } from '../src/contracts/market';
import { evaluate } from '../content/packs/tide-granary/rules/grain';
import { MarketDesk } from '../src/runtime/market';
import { newWorld, WorldStore, type PersistWorld } from '../src/world/store';
import { restoreWorld } from '../src/runtime/packages';

const dir = new URL('../content/packs/tide-granary/', import.meta.url);
async function setup(
  compute: (i: MarketInput) => Promise<MarketOutput> = async (i) => evaluate(i),
  gold = 30,
  persist: PersistWorld = async () => {}
) {
  const state = newWorld('riverside-m2-test');
  state.player.gold = gold;
  const manifest = manifestSchema.parse({
    ...JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8')),
    target: { worldId: state.worldId, branchId: state.branchId }
  });
  const files: PackFiles = new Map();
  for (const name of manifest.files)
    if (!name.endsWith('.js')) files.set(name, await readFile(new URL(name, dir)));
  const js = await transform(new TextDecoder().decode(files.get('rules/grain.ts')), {
    loader: 'ts',
    format: 'esm'
  });
  files.set('rules/grain.js', new TextEncoder().encode(js.code));
  const pack = prepareMap(await describe(manifest, files, state.buildId), files),
    world = new WorldStore(state);
  await world.activate(pack, async () => {});
  const { moduleId, merchantId } = manifest.rule!;
  const place = pack.region.places.find((p) => p.id === merchantId)!;
  Object.assign(world.state.player, { region: pack.region.id, x: place.x, y: place.y + 1 });
  let stops = 0;
  const desk = new MarketDesk(
    world,
    persist,
    (_hash, i) => compute(i),
    () => {
      stops++;
    }
  );
  return { world, desk, pack, merchantId, moduleId, stops: () => stops };
}
test('T09 同一库存的固定价与外部规则报价不同，真实交换守恒，重新进入可恢复', async () => {
  const { world, desk, pack, merchantId, moduleId } = await setup();
  const fixed = new WorldStore(structuredClone(world.state));
  fixed.state.player.region = 'town';
  const town = fixed.catalog.get('town').places.find((p) => p.kind === 'merchant')!;
  Object.assign(fixed.state.player, { x: town.x, y: town.y + 1 });
  assert.equal(fixed.trade('buy', 'grain').ok, true);
  assert.equal(fixed.state.player.gold, 26);
  const a = await desk.quote(merchantId);
  assert.equal(a.unitPrice, 5);
  await desk.buy(a.actionId);
  const b = await desk.quote(merchantId);
  assert.equal(b.unitPrice, 6);
  await desk.buy(b.actionId);
  const s = world.state;
  assert.deepEqual(s.entities.merchants![merchantId], { grain: 10, gold: 11, revision: 2 });
  assert.equal(s.player.gold, 19);
  assert.equal(s.player.bag.grain, 2);
  assert.equal(s.moduleStates[moduleId].state.totalBought, 2);
  assert.equal(
    (await restoreWorld(s, s.buildId, async () => pack)).state.moduleStates[moduleId].state.totalBought,
    2
  );
});
test('T10 重复确认、并发重试和重开后重放返回同一回执', async () => {
  const { world, desk, merchantId } = await setup();
  const quote = await desk.quote(merchantId);
  const [a, b] = await Promise.all([desk.buy(quote.actionId), desk.buy(quote.actionId)]);
  assert.deepEqual(a, b);
  const reopened = new MarketDesk(
    world,
    async () => assert.fail(),
    async () => assert.fail(),
    () => assert.fail()
  );
  assert.deepEqual(await reopened.buy(quote.actionId), a);
  assert.equal(world.state.processedActionIds.length, 1);
  assert.equal(world.state.player.gold, 25);
});
test('T11 余额或库存不足时不改变物品、金币及模块，同一 actionId 保留拒绝结果', async () => {
  for (const insufficient of ['gold', 'grain']) {
    const { world, desk, merchantId } = await setup(undefined, insufficient === 'gold' ? 1 : 30);
    if (insufficient === 'grain') world.state.entities.merchants![merchantId].grain = 0;
    const before = structuredClone(world.state);
    const q = await desk.quote(merchantId),
      r = await desk.buy(q.actionId);
    assert.equal(r.kind, 'rejected');
    assert.deepEqual(world.state.player, before.player);
    assert.deepEqual(world.state.entities, before.entities);
    assert.deepEqual(world.state.moduleStates, before.moduleStates);
    assert.deepEqual(await desk.buy(q.actionId), r);
  }
});
test('T12 回包前行囊发生变化，旧报价作废，再次确认才成交', async () => {
  let unhold!: () => void, started!: () => void;
  const wait = new Promise<void>((r) => {
      unhold = r;
    }),
    began = new Promise<void>((r) => {
      started = r;
    });
  const { world, desk, merchantId } = await setup(async (i) => {
    if (i.kind === 'buy') {
      started();
      await wait;
    }
    return evaluate(i);
  });
  const q = await desk.quote(merchantId);
  const buying = desk.buy(q.actionId);
  await began;
  const here = world.state.player,
    region = here.region,
    { x, y } = here;
  const town = world.catalog.get('town').places.find((o) => o.kind === 'merchant')!;
  Object.assign(here, { region: 'town', x: town.x, y: town.y + 1 });
  assert.ok(world.trade('sell', 'herb').ok);
  Object.assign(world.state.player, { region, x, y });
  unhold();
  assert.equal((await buying).kind, 'requote');
  assert.equal(world.state.player.gold, 33);
  assert.equal(world.state.entities.merchants![merchantId].grain, 12);
  const fresh = await desk.quote(merchantId);
  assert.notEqual(fresh.actionId, q.actionId);
  assert.equal((await desk.buy(fresh.actionId)).kind, 'purchase');
});
test('T13 非法指令或异常仅暂停自有商人，T14 存储中止后不发货', async () => {
  const { world, desk, merchantId, moduleId, stops } = await setup(async (i) => {
    const out = evaluate(i);
    if (i.kind === 'buy') out.commands[0].counterpartyId = 'seed/town/merchant';
    return out;
  });
  const before = structuredClone(world.state.player),
    q = await desk.quote(merchantId);
  await assert.rejects(desk.buy(q.actionId));
  assert.equal(stops(), 1);
  assert.ok(world.state.moduleStates[moduleId].suspended);
  assert.deepEqual(world.state.player, before);
  assert.equal(world.trade('buy', 'grain').ok, false);
  const other = await setup(undefined, 30, async () => {
    throw Error('事务中止');
  });
  const current = structuredClone(other.world.state),
    second = await other.desk.quote(other.merchantId);
  await assert.rejects(other.desk.buy(second.actionId));
  assert.deepEqual(other.world.state, current);
});
test('Worker 只能返回合约内的成交或重新报价', () => {
  const input: MarketInput = {
    kind: 'quote',
    quantity: 1,
    state: { schemaVersion: 1, totalBought: 0 },
    view: { merchant: { id: 'test/vendor', grain: 12 }, facts: { grainDonated: 3 } }
  };
  assert.equal(checkOutput(input, evaluate(input)).ui.unitPrice, 4);
  assert.throws(() =>
    checkOutput(input, { ...evaluate(input), nextState: { schemaVersion: 1, totalBought: 1 } })
  );
});
