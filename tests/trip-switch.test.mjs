import test from 'node:test';
import assert from 'node:assert/strict';
import {readTripSwitch, tripSwitchForSave} from '../src/client/trip-switch.ts';

test('启动时偶发健康检查超时不撤销玩家已经接受的同行', async () => {
  let count = 0;
  const result = await readTripSwitch(async () => {
    if (++count === 1) throw new DOMException('timeout', 'TimeoutError');
    return Response.json({trips: true});
  });
  assert.equal(count, 2);
  assert.equal(tripSwitchForSave(result, true), true);
});

test('同行开关由明确的布尔值决定，不把 503、缺失字段或坏回复当作关闭', async () => {
  let count = 0;
  const result = await readTripSwitch(async () => [
    new Response('busy', {status: 503}), Response.json({}), new Response('not json')
  ][count++]);
  assert.equal(count, 3);
  assert.equal(result, undefined);
  assert.throws(() => tripSwitchForSave(result, true), /同行约定和存档已保留/);
  assert.equal(tripSwitchForSave(result, false), false);
});

test('明确关闭时立即生效，不为保留约定而绕过服务器设置', async () => {
  let count = 0;
  const result = await readTripSwitch(async () => {
    count++;
    return Response.json({trips: false});
  });
  assert.equal(count, 1);
  assert.equal(tripSwitchForSave(result, true), false);
  assert.equal(tripSwitchForSave(result, false), false);
});

test('不接受字符串开关；健康查询持续失败时结束重试，不能继续写入原档', async () => {
  let count = 0;
  const result = await readTripSwitch(async () => {
    if (++count === 1) return Response.json({trips: 'true'});
    throw new Error('offline');
  });
  assert.equal(count, 3);
  assert.throws(() => tripSwitchForSave(result, true), /重新打开/);
});
