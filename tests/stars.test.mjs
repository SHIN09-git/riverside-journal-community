import test from 'node:test';
import assert from 'node:assert/strict';
import {stars,starHint,completeSky,litEdges,pathsFrom,starArchive} from '../src/contracts/stars.ts';
import {activeSky,nightSky,starground,skyCollection} from '../src/world/stargazing.ts';
import {WorldStore,newAdventure,face} from '../src/world/store.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {RegionCatalog,same,distance} from '../content/seed/regions.ts';
import {sceneKits} from '../content/authoring/scene-kits.mjs';
import {paintLand} from '../src/contracts/episode.ts';

test('星图的每一步都能完成或用有限次撤回找回正确的路线',()=>{
  let count=0,dead=0;
  for(const f of stars){
    const go=route=>{
      const current=route.at(-1),lit=litEdges(f,route),hint=starHint(f,route);
      assert.notEqual(lit,-1);
      if(route.length===f.edges.length+1){
        assert.equal(hint,undefined);count++;return;
      }
      let walk=route;
      for(let n=0;n<2*f.edges.length;n++) {
        const help=starHint(f,walk);
        if(!help)break;
        walk=help.undo?walk.slice(0,-help.undo):[...walk,help.next];
        assert.notEqual(litEdges(f,walk),-1);
      }
      assert.equal(walk.length,f.edges.length+1,f.name+' '+route);
      const next=pathsFrom(f,lit,current);
      if(!next.length){assert.ok(hint.undo>0);dead++;}
      for(const k of next)go([...route,k]);
    };
    go([0]);
  }
  assert.ok(count>stars.length && dead>0);
  assert.ok(!starArchive.safeParse({pages:{a:{stamp:'a',figure:0,steps:[0,1,0]}}}).success);
  assert.ok(!starArchive.safeParse({pages:{a:{stamp:'a',figure:998,steps:[]}}}).success);
  console.log('星图完整路线',count,'可退回的死路',dead);
});

function rested(){
  const w=newAdventure('riverside-m3-sky');
  Object.assign(w.whitebriar,{alarm:true,sword:true});
  for(const soldier of w.whitebriar.soldiers)soldier.hp=0;
  return new WorldStore(w);
}
test('木桥村可以用实际步行连星，中途重读档可以接着走，收集不伪造事件或奖品',async()=>{
  let s=rested();
  const id=white.village;
  assert.equal(s.stargaze(white.pass,'open').ok,false);
  assert.equal(s.stargaze(id,'open').ok,true);
  const {f,spots}=activeSky(s.state,s.catalog);
  const initial=s.state.player,previous=s.state.eventSeq;
  assert.equal(s.stargaze(id,spots.findIndex(t=>distance(t,initial)>1)).ok,false);
  const path=[];
  while(path.length<f.edges.length+1){
    const {next}=starHint(f,path);path.push(next);
    const route=s.catalog.route(id,s.state.player,p=>same(p,spots[next]),s.catalog.get(id).exits);
    assert.ok(route);
    for(const tile of route)assert.equal(s.step(face(s.state.player,tile)),true);
    assert.equal(s.stargaze(id,next).ok,true);
    assert.equal(s.stargaze(id,next).ok,false);
    if(path.length===2) {
      assert.equal(s.stargaze(id,'back').ok,true);
      assert.equal(s.stargaze(id,next).ok,true);
      assert.equal(s.stargaze(id,'close').ok,true);
      assert.ok(!activeSky(s.state,s.catalog));
      assert.equal(s.stargaze(id,'open').ok,true);
      const a=await restoreWorld(structuredClone(s.state),'riverside-m3-sky',async()=>{throw Error('联网')});
      s=new WorldStore(a.state,a.catalog);
      assert.deepEqual(activeSky(s.state,s.catalog).steps,path);
    }
  }
  assert.equal(completeSky(s.state.starBook.pages[id]),true);
  assert.equal(s.stargaze(id,'back').ok,false);
  assert.equal(s.stargaze(id,'close').ok,true);
  assert.equal(skyCollection(s.state,s.catalog).length,1);
  assert.equal(s.stargaze(id,'hide').ok,true);
  assert.equal(s.state.eventSeq,previous);
  assert.deepEqual(s.state.player.bag,initial.bag);
  assert.equal(s.state.player.gold,initial.gold);
  assert.equal(s.state.player.hp,initial.hp);
  assert.equal(s.state.activePackages.length,0);
  assert.equal(nightSky(s.state,s.catalog).complete,true);
  assert.equal(skyCollection({...s.state,facts:{...s.state.facts,visited:[]}},s.catalog).length,0);
});
test('每套地形即使放满人和布景也能找到足够多的相通星位，不改地表',()=>{
  for(const kit of Object.values(sceneKits))for(const [id,v]of Object.entries(kit.variants)){
    const {width,height}=v,terrain=Array(height).fill(v.ground.repeat(width));
    for(const p of v.patches)paintLand(terrain,p);
    const spawn={x:Math.floor(width/2),y:height-2};
    const r={name:id,id,seed:51,episodeSpawn:spawn,grid:{width,height,terrain,blocked:Array(height).fill('0'.repeat(width))},
      places:Object.values(v.slots).filter(x=>x.role!=='encounter').map(({x,y},i)=>({x,y,id:id+'-'+i})),
      props:v.props.map(([kind,x,y,variant])=>({kind,x,y,variant})),exits:[{...spawn,y:height-1}]};
    const c=new RegionCatalog({[id]:r}),backup=structuredClone(r),chart=starground(c,r);
    assert.ok(chart,id);
    for(const pos of chart.spots){
      assert.ok(c.route(id,spawn,t=>same(pos,t),[...r.exits,...r.places]),id+' 不可到达');
      assert.ok(!r.places.some(q=>same(pos,q)));
      assert.ok(chart.spots.every(q=>q===pos || distance(pos,q)>=3));
    }
    assert.deepEqual(r,backup);
  }
});
