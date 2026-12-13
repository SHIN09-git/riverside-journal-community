import {test} from 'node:test';
import assert from 'node:assert/strict';
import {board,glide,hint,printCard,puppet,studios} from '../src/world/postcard-game.ts';
import {postcard} from '../src/contracts/postcard.ts';

function finish(stop,limit){
  let moves=[];
  while(!board(stop,moves).done){
    const pick=hint(stop,board(stop,moves));
    assert.ok(Number.isInteger(pick));
    moves.push(pick);
    assert.ok(moves.length<=limit);
  }
  return moves;
}
for(const [stop,limit] of [['oven',5],['reef',15],['ice',9]]){
  test(studios[stop].title+'能独立完成、退一步，不按页面的成功标志发笺',()=>{
    const completed=finish(stop,limit);
    assert.equal(completed.length,limit);
    assert.equal(board(stop,completed.slice(0,-1)).done,false);
    const stamp={version:1,stop,moves:completed};
    assert.ok(printCard(stamp));
    for(const moves of [[],completed.slice(0,-1),[...completed,0],[-1],[2.5],[20]])
      assert.equal(printCard({...stamp,moves}),undefined);
    assert.equal(printCard({...stamp,voices:[0,0,2,3]}),undefined);
    assert.equal(postcard.safeParse({...stamp,permission:'free passage'}).success,false);
  });
}
test('饼模不重叠，螃蟹不能倒走或跨过同伴，冰道没有穿过左右边界的近路',()=>{
  assert.equal(board('oven',[0,0]),undefined);
  assert.equal(board('oven',[0,1]),undefined);
  assert.equal(board('reef',[1]),undefined);
  assert.equal(board('reef',[3]),undefined);
  assert.equal(board('reef',[0,1]),undefined);
  assert.equal(glide(8,0,2),undefined);
  assert.equal(glide(7,0,0),undefined);
  assert.deepEqual(glide(0,0,0),{p:5,collected:4,path:[1,2,3,4,5]});
});
test('四幕影戏的每条路都能演完，主角、道具和结局有回响',()=>{
  const titles=new Set(),stories=new Set();
  for(const first of [0,1,2])for(const second of [0,1,2])for(const third of [0,1,2])for(const fourth of [0,1]){
    const moves=[first,second,third,fourth],card=printCard({version:1,stop:'sail',moves});
    assert.ok(card);
    assert.ok(card.body[0].includes(puppet(moves).recap));
    titles.add(card.title);stories.add(card.body[0]);
  }
  assert.equal(titles.size,4);assert.equal(stories.size,54);
  assert.equal(board('sail',[2,1,1,2]),undefined);
});
test('散场曲保留休止和作曲当时的伴奏，空白纸灯不结算',()=>{
  const song={stop:'stage',version:1,moves:[3,4,5,5,3,1,2,0,5,1,4,3],voices:[null,3,null,null]};
  const card=printCard(song);
  assert.match(card.body[0],/蟹钳/);assert.doesNotMatch(card.body[0],/饼模|冰鞋|竹板|阿汐/);
  assert.match(card.body[1],/○/);
  assert.ok(printCard({...song,voices:[null,null,null,null]}));
  assert.equal(printCard({...song,voices:undefined}),undefined);
  assert.equal(printCard({...song,moves:Array(12).fill(5)}),undefined);
  assert.equal(printCard({...song,moves:Array(12).fill(6)}),undefined);
});
