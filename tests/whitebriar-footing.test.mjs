import assert from 'node:assert/strict';
import test from 'node:test';
import { distance, same } from '../content/seed/regions.ts';
import { villageObstacle, whiteStart } from '../content/seed/white-maps.ts';
import { white } from '../src/contracts/whitebriar.ts';
import { restoreWorld } from '../src/runtime/packages.ts';
import { newAdventure, validateSave } from '../src/world/store.ts';

const build = 'riverside-m3-footing';
const loadUnexpectedPackage = () => assert.fail('白棘村的基础存档不需要加载内容包');
const point = ({ x, y }) => ({ x, y });

test('白棘村旧存档从树根、围栏和鸡舍恢复到相邻且连通的地面', async () => {
  for (const tile of [{x: 6, y: 3}, {x: 8, y: 3}, {x: 20, y: 5}, {x: 26, y: 18}, {x: 16, y: 17}, {x: 17, y: 17}, {x: 19, y: 17}]) {
    const raw = newAdventure(build);
    Object.assign(raw.player, tile);
    const original = structuredClone(raw);
    assert.ok(villageObstacle(tile.x, tile.y));

    const { state, catalog } = await restoreWorld(raw, build, loadUnexpectedPackage);
    assert.equal(catalog.walkable(white.village, tile), false);
    assert.equal(distance(state.player, tile), 1);
    assert.ok(catalog.walkable(white.village, state.player));
    assert.ok(catalog.route(white.village, state.player, step => same(step, whiteStart)));
    assert.deepEqual(state, {
      ...original, player: { ...original.player, ...point(state.player) }, stateRevision: original.stateRevision + 1
    });
    assert.deepEqual(raw, original);
    assert.deepEqual(validateSave(raw, build), state);
    assert.deepEqual((await restoreWorld(state, build, loadUnexpectedPackage)).state, state);
  }
});

test('读档保留正常落脚点，拒绝原本不可通行的坐标', async () => {
  const intact = newAdventure(build);
  assert.deepEqual((await restoreWorld(intact, build, loadUnexpectedPackage)).state, intact);
  assert.deepEqual(validateSave(intact, build), intact);
  // Clearing the old singleton creates traversable ground, including sites under a new crown.
  for(const tile of [{x:11,y:4},{x:7,y:2}]) {
    const raw = newAdventure(build);
    Object.assign(raw.player, tile);
    assert.deepEqual((await restoreWorld(raw, build, loadUnexpectedPackage)).state, raw);
  }

  for (const invalid of [
    { region: white.village, x: 4, y: 3 }, // 河水
    { region: white.village, x: 6, y: 8 }, // 旧旅店墙体
    { region: white.village, x: 7, y: 11 }, // 玛菈占据的格子
    { region: white.village, x: 60, y: 17 }, // 地图外
    { region: white.pass, x: 26, y: 18 }, // 断旗关石崖，与村里的一株树同坐标
  ]) {
    const raw = newAdventure(build);
    Object.assign(raw.player, invalid);
    assert.throws(() => validateSave(raw, build), /落脚点无法通行/);
    await assert.rejects(restoreWorld(raw, build, loadUnexpectedPackage), /落脚点无法通行/);
  }
});
