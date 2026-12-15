import test from 'node:test';
import assert from 'node:assert/strict';
import {bearingNote,waySteps} from '../src/client/waybook-state.ts';

test('没有当前标记时不凭空指路；同格和八个方位与屏幕坐标一致',()=>{
  const pos={x:4,y:4};
  assert.equal(bearingNote(pos),'');
  assert.equal(bearingNote(pos,pos),'就在这里');
  assert.equal(bearingNote(pos,{x:NaN,y:1}),'');
  const vectors=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
  assert.deepEqual(vectors.map(([x,y])=>bearingNote(pos,{x:4+x,y:4+y})[0]),[...'→↘↓↙←↖↑↗']);
});
test('地图接入不等于能出关；下一站备好不等于已出发',()=>{
  const current=v=>waySteps(v).filter(s=>s.state==='current').map(s=>s.label);
  assert.deepEqual(current({kind:'initial',step:4}),['已接入']);
  assert.deepEqual(current({kind:'upcoming',phase:'prepared'}),['备好']);
  assert.deepEqual(current({kind:'upcoming',phase:'binding'}),['核对']);
  assert.deepEqual(current({kind:'upcoming',phase:'promoted'}),['可出发']);
});
test('断线、失败、撤回和没有可靠阶段时不猜进度',()=>{
  for(const phase of ['cancelled','failed','stale','budget_exhausted','stop_unknown']) {
    assert.deepEqual(waySteps({kind:'upcoming',phase}),[]);
  }
  for(const step of [undefined,NaN,2.2,-1,5]){
    assert.deepEqual(waySteps({kind:'initial',step}),[]);
  }
});
