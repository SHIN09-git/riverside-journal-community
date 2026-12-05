import test from 'node:test';
import assert from 'node:assert/strict';
import {OpeningSoundscape} from '../src/client/opening-soundscape.ts';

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
  sound.update(dry,'field',false,true);assert.equal(live.size,0);assert.ok(first.playing);
  sound.update(dry,'field',true,false);assert.equal(first.playing,false);assert.equal(live.size,2);
  sound.update(dry,'away',true,true);assert.equal(live.size,0);
  sound.update(dry,'field',true,true);sound.update(dry,'field',true,true);
  assert.equal(players.at(-1).currentTime,28);assert.equal(players.filter(p=>p.playing).length,1);
  sound.close();assert.equal(live.size,0);assert.equal(players.filter(p=>p.playing).length,0);
});
