import assert from 'node:assert/strict';
import test from 'node:test';
import {combatInterval,combatPaces,validPace,retimeEnemy} from '../src/client/combat-pace.ts';

test('战斗节奏只接受三档，失效的偏好使用原速，跨区留出观察时间',()=>{
  for(const value of [null,{},'0','constructor','快速',700]) assert.equal(validPace(value),'normal');
  assert.equal(combatInterval('normal'),980);
  for(const pace of Object.keys(combatPaces)) {
    assert.equal(validPace(pace),pace);
    assert.ok(combatInterval(pace,true)>=1400);
    assert.ok(combatInterval(pace,true)>combatInterval(pace));
  }
});
test('暂停调档只换算未经过的预警时间，反复切换不会拖延敌人或补算攻击',()=>{
  for(const entering of [false,true]) for(const from of Object.keys(combatPaces)) {
    const due=267+combatInterval(from,entering)*.41;
    for(const to of Object.keys(combatPaces)) {
      const target=retimeEnemy(267,due,from,to,entering);
      assert.ok(Math.abs((target-267)/combatInterval(to,entering)-.41)<1e-9);
      assert.ok(Math.abs(retimeEnemy(267,target,to,from,entering)-due)<1e-9);
      for(const deadline of [Infinity,267,261]) assert.equal(retimeEnemy(267,deadline,from,to,entering),deadline);
    }
  }
});
