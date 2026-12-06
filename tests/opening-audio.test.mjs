import test from 'node:test';
import assert from 'node:assert/strict';
import {OpeningSoundscape,soundLocation} from '../src/client/opening-soundscape.ts';
import {episodeDraft,episodeSchema} from '../src/contracts/episode.ts';
import {composeSite} from '../src/server/site-scenery.mjs';

test('生成场景从配方获取已登记声景，旧场景使用兼容的微风',()=>{
  const site={width:18,height:12,ground:'g',open:true,passage:'走到路边',patches:[],people:[],props:[]};
  const schema=episodeSchema.shape.site.unwrap();
  const inn=schema.parse(composeSite({...site,scenery:'recipe/inn-courtyard-v1'},[]));
  const quiet=schema.parse(composeSite({...site,scenery:'recipe/ivy-waystation-v1'},[]));
  const old=schema.parse(site);
  assert.equal(inn.soundscape,'roadside-inn');
  assert.equal(old.soundscape,undefined);
  const authored=episodeDraft.shape.episode.shape.site.unwrap();
  assert.equal(authored.safeParse({...site,soundscape:'roadside-inn'}).success,false);
  assert.equal(schema.safeParse({...site,soundscape:'unregistered'}).success,false);
  const state={player:{region:'test/dry',x:0,y:0}};
  const region={id:state.player.region,grid:{terrain:['gg','gg']},places:[],episode:{site:old}};
  assert.deepEqual(soundLocation(region,state).beds,{water:0,wind:.27,hearth:0,banner:0});
  assert.ok(soundLocation({...region,episode:{site:inn}},state).beds.hearth>0);
  assert.deepEqual(soundLocation({...region,episode:{site:quiet},grid:{terrain:['gw','gg']}},state).beds,
    {water:0,wind:0,hearth:0,banner:0});
});

test('河水淡出、炉火、菜单和失焦各控制自己的声源；切音乐不会复叠',async t=>{
  const live=new Set(),players=[],bus={};let url;
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:200,headers:{'Content-Type':'audio/ogg'}}));
  const original=globalThis.Audio;
  globalThis.Audio=class {
    constructor(src){url=src;players.push(this);this.playing=false;this.currentTime=0;}
    play(){this.playing=true;return Promise.resolve();}
    pause(){this.playing=false;}
    removeAttribute(){} load(){}
  };
  t.after(()=>{if(original) globalThis.Audio=original;else delete globalThis.Audio;});
  const gain=()=>({gain:{value:0,setTargetAtTime(){}},connect(){},disconnect(){}});
  const ctx={currentTime:0,createGain:gain,createMediaElementSource:()=>({connect(){},disconnect(){}})};
  const sound=new OpeningSoundscape(ctx,bus,bus,kind=>({start(){assert.ok(!live.has(kind));live.add(kind);},
    stop(){assert.ok(live.delete(kind));},disconnect(){}}));
  const here={beds:{water:.4,hearth:.5,wind:.2,banner:0},theme:'village',musicLevel:.7};
  sound.selectVillageRecording();
  await new Promise(resolve=>setImmediate(resolve));
  sound.update(here,'field',true,true);
  assert.deepEqual([...live].sort(),['hearth','water','wind']);
  assert.equal(url,'/api/music/village');assert.equal(players.filter(p=>p.playing).length,1);
  const dry={...here,beds:{...here.beds,water:0}};
  sound.update(dry,'field',true,true);
  assert.deepEqual([...live].sort(),['hearth','wind']);
  const first=players[0];first.currentTime=28;
  sound.update(dry,'conversation',true,true);assert.equal(players.length,1);
  sound.update(dry,'field',true,true,true);
  assert.equal(first.playing,false);assert.equal(live.size,2);
  sound.update(dry,'field',true,true);
  const resumed=players.at(-1);
  assert.equal(resumed.currentTime,28);assert.ok(resumed.playing);
  sound.update(dry,'field',false,true);assert.equal(live.size,0);assert.ok(resumed.playing);
  sound.update(dry,'field',true,false);assert.equal(resumed.playing,false);assert.equal(live.size,2);
  sound.update(dry,'away',true,true);assert.equal(live.size,0);
  sound.update(dry,'field',true,true);sound.update(dry,'field',true,true);
  assert.equal(players.at(-1).currentTime,28);assert.equal(players.filter(p=>p.playing).length,1);
  sound.close();assert.equal(live.size,0);assert.equal(players.filter(p=>p.playing).length,0);
});
