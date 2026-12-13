import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {warmPanel} from '../src/client/ui-ink.ts';
const client=new URL('../src/client/',import.meta.url);
const load=file=>readFile(new URL(file,client),'utf8');
function green(r,g,b){return g>r && g-r>(b-r)*.60}
function forbidden(source){
 const result=[];
 for(const match of source.matchAll(/(?:#|0x)([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/ig)){
   const full=match[1].length<5?[...match[1]].map(c=>c+c).join(''):match[1];
   if(green(...full.match(/../g).map(s=>parseInt(s,16))))result.push(match[0]);
 }
 for(const [,r,g,b]of source.matchAll(/\brgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/ig)){
   if(green(+r,+g,+b))result.push([r,g,b].join(','));
 }
 for(const [,h,s]of source.matchAll(/\bhsla?\(\s*([\d.-]+)(?:deg)?[, ]+\s*([\d.]+)%/ig)){
   const deg=(+h%360+360)%360;if(+s>0&&deg>60&&deg<204)result.push('hsl '+h);
 }
 return result;
}
test('所有样式、手记、地图、图章和战斗信号不使用绿色，包括深绿、薄荷绿与青绿',async()=>{
 assert.deepEqual(forbidden('#030 #abc #1a3c #2e603d88 0x45b780 #fad2c8 rgb(50, 86, 52) hsl(120 50% 10%)'),['#030','#1a3c','#2e603d88','0x45b780','50,86,52','hsl 120']);
 for(const f of [...(await readdir(client)).filter(f=>f.endsWith('.css')),
   'shell.html','icons.ts','minimap.ts','atlas-art.ts','postcard-art.ts','shore-play-art.ts','road-stamps.ts','travel-bag.ts','combat-effects.ts','../../index.html','../../开始游玩.html']){
   const source=await load(f);
   assert.deepEqual(forbidden(source),[],f);
   if(f.endsWith('.css'))assert.doesNotMatch(source,/[\s:](?:\w*green|teal|aqua|lime|turquoise|olive|cyan|aquamarine)\b/i);
 }
 // Canvas markers are drawn by the scene, on top of world sprites. Keep terrain independent.
 const scene=await load('scene.ts');
 for(const [a,b]of [['private markFooting(','private whiteAmbient('],['const untilTurn=','private frameMap('],['private refreshQuestMarkers(','private cancelPath(']]){
   const start=scene.indexOf(a),end=scene.indexOf(b,start);
   assert.ok(start>=0&&end>start);
   assert.deepEqual(forbidden(scene.slice(start,end)),[],a);
 }
});
test('背包和小游戏的画布转换保留透明度和暖色，不重复改色',()=>{
 const colors=[[31,96,45],[9,80,69],[0,230,250],[238,157,88],[255,214,113],[255,254,253]];
 for(let i=0;i<256;i++)colors.push([0,i,0],[0,i,i],[i,i,i]);
 const data=new Uint8ClampedArray(colors.flatMap((c,i)=>[...c,i%2?255:125]));
 const canvas={width:colors.length,height:1,getContext(){return {getImageData:()=>({data}),putImageData(){}}}};
 warmPanel(canvas);
 for(const [i,initial]of colors.entries()){
   const changed=Array.from(data.slice(i*4,i*4+3));
   if(green(...initial))assert.ok(!green(...changed));
   else assert.deepEqual(changed,initial);
   assert.equal(data[i*4+3],i%2?255:125);
 }
 const first=data.slice();
 warmPanel(canvas);
 assert.deepEqual(data,first);
});
