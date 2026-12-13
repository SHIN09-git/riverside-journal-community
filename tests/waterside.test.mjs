import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WorldStore,newAdventure,newWorld,parseSave} from '../src/world/store.ts';
import {besideWater,shoal,nextFish} from '../src/world/waterside.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {Sketch,fishNames,habitats} from '../src/contracts/fish.ts';
import {distance,geometry,RegionCatalog} from '../content/seed/regions.ts';
import {fieldTargets} from '../src/client/targets.ts';
import {vale} from '../src/contracts/moon-vale.ts';

const build='riverside-m3-water';
test('初始河岸可达，旧存档不需要鱼影簿，远程与错误水域不能写入',async()=>{
  const game=new WorldStore(newAdventure(build)),s=game.state,c=game.catalog;
  assert.equal(parseSave(s,build).fishBook,undefined);
  assert.equal(besideWater(s,c),undefined);
  assert.equal(game.finishSketch('paper',white.village).ok,false);
  const pool=shoal(c,c.get(white.village)),mark=fieldTargets(game).find(t=>t.kind==='shoal');
  assert.deepEqual(mark.at,pool.at);
  assert.equal(geometry(c.get(white.village),pool.at.x,pool.at.y),'water');
  const route=c.route(white.village,s.player,p=>distance(p,pool.at)===1);
  assert.ok(route?.length);
  Object.assign(s.player,route.at(-1));
  assert.equal(besideWater(s,c).water,'river');
  assert.equal(game.finishSketch('poppy',white.village).ok,false);
  assert.equal(game.finishSketch('paper',white.pass).ok,false);
  assert.equal(game.finishSketch('sail',white.village).ok,false);
  const seq=s.eventSeq,history=structuredClone(s.history),bag=structuredClone(s.player.bag);
  for(const species of ['paper','poppy','paper']) {
    assert.equal(nextFish(game.state,'river'),species);
    assert.ok((await game.perform(d=>d.finishSketch(species,white.village))).ok);
  }
  assert.equal(game.state.eventSeq,seq);assert.deepEqual(game.state.history,history);
  assert.deepEqual(game.state.player.bag,bag);
  assert.deepEqual(parseSave(game.state,build).fishBook,{paper:{region:white.village,seen:2},poppy:{region:white.village,seen:1}});
  for(const edit of [{paper:{seen:-1,region:white.village}},{outside:{seen:2,region:white.village}}]) {
    assert.throws(()=>parseSave({...game.state,fishBook:edit},build));
  }
  const old=new WorldStore(newWorld(build));
  assert.equal(fieldTargets(old).some(t=>t.kind==='shoal'),false);
});

test('七处水域都能写生，无水、独水格和断岸不挂图标',()=>{
  const world=newAdventure(build);world.whitebriar.victory=world.branchId+':2';
  world.whitebriar.vale={entered:world.branchId+':3',tune:[]};
  const c=new WorldStore(world).catalog;
  assert.equal(shoal(c,c.get(white.pass)),undefined);
  assert.equal(shoal(c,c.get(vale.id))?.water,'tarn');
  const site=(name,row='cccwwccc',blocked=false)=>{
    const grid={width:8,height:6,terrain:['cccccccc',row,'cccccccc','cccccccc','cccccccc','cccccccc'],
      blocked:Array(6).fill('00000000')};
    if(blocked)grid.blocked[2]='11111111';
    const r={grid,id:'test',name,places:[],props:[],exits:[],episode:{site:{}},episodeSpawn:{x:4,y:4}};
    const loc=new RegionCatalog({test:r});
    return shoal(loc,r);
  };
  for(const [place,kind] of [['夜市','tide'],['地下矿坑','cave'],['月光松林','grove'],['水磨','mill'],['小河畔','river'],['黄沙集','oasis']])
    assert.equal(site(place)?.water,kind);
  assert.equal(site('干井','cccccccc'),undefined);
  assert.equal(site('一汪水','cccwcccc'),undefined);
  assert.equal(site('断岸','cccwwccc',true),undefined);
  assert.deepEqual(Object.values(habitats).flatMap(h=>h.pair).sort(),[...fishNames].sort());
});

test('游鱼不操作不完成，落笔后要重新对准，各鱼种和慢速都可以跟上',()=>{
  for(const id of fishNames)for(const slow of [true,false]){
    const s=new Sketch(id);
    for(let i=0;i<600;i++)s.tick(.05,0,slow);
    assert.equal(s.ink,0);assert.equal(s.stroke,0);
    for(let i=0;i<300 && !s.stroke;i++){s.move(s.x);s.tick(.05,0,slow);}
    assert.equal(s.stroke,1);
    for(let i=0;i<500;i++)s.tick(.05,0,slow);
    assert.equal(s.stroke,1);assert.equal(s.ink,0);
    for(let i=0;i<480 && !s.done;i++)s.tick(.05,Math.sign(s.x-s.cursor),slow);
    assert.ok(s.done,id+' '+slow);
  }
});
