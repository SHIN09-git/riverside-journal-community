import {reelDurationMs} from '../src/client/market-music.ts';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {enterGame} from './game-input.mjs';

export async function playLights({page,act,reply,object,saved,until,dismiss,shot,dir,wait,film=false,keep=0,playbill=false}){
  const read=(ms=1800)=>wait(film?ms:375),proof={questions:[]};
  const before=await saved(),stops=new Map();
  for(const e of Object.values(before.experienceLedger).sort((a,b)=>a.eventSeq-b.eventSeq)) {
    if(e.state==='resolved'&&e.evidence==='observation')stops.set(e.regionId,e);
  }
  const stories=[...stops.values()].sort((a,b)=>a.eventSeq-b.eventSeq).slice(-3);
  assert.equal(stories.length,3);
  await object('seed/white/mara');await read(2000);await shot('81-旅店邀约');
  await reply('lights:enter');await page.locator('.river-lights').waitFor();
  // Mara may be a witness in a prior episode. Talking to her can add
  // testimony to that episode before the unrelated lantern game begins.
  const opened=await saved();
  for(const [id,record] of Object.entries(opened.experienceLedger)) {
    if(!before.experienceLedger[id])assert.equal(record.evidence,'testimony');
  }
  for(const [id,record] of Object.entries(before.experienceLedger))
    assert.deepEqual(opened.experienceLedger[id],record);
  const corner=()=>page.locator('.river-lines blockquote').innerText();
  const index=async()=>{
    const got=await corner(),n=stories.findIndex(e=>e.summary.startsWith(got.slice(0,14)));
    assert.notEqual(n,-1,got);return n;
  };
  await read(1750);await shot('82-灯笺');
  await page.waitForFunction(()=>window.riversideSoundProbe.playingThemes().some(v=>v.url.includes('three-lanterns')&&v.position>0),null,{timeout:6500});
  const first=await index();
  if(!film) {
    await act('lights:pick-'+((first+1)%3)).click();
    await page.locator('.river-lines').getByText(/我想起来了/).waitFor();await shot('83-灯谜');
    assert.equal((await saved()).whitebriar.riverLight,undefined);proof.wrong=true;
    await act('lights:pick-'+first).click();await page.keyboard.press('Escape');
    await act('box:open').waitFor({state:'attached'});
    await reply('lights:enter');assert.equal(await index(),first);proof.cancelled=true;
    const original=page.viewportSize();
    for(const [width,height] of [[1024,640],[1280,720],[1920,1080]]) {
      await page.setViewportSize({width,height});await wait(250);await shot('83-灯笺-'+height);
      const box=await page.locator('.river-foot').boundingBox();
      assert.ok(box.y+box.height<=height+1,JSON.stringify({width,box}));
    }
    if(original)await page.setViewportSize(original);
  }
  for(let i=0;i<3;i++){
    const n=await index();
    proof.questions.push([n,await corner()]);
    if(i===1)await page.keyboard.press('Digit'+(n+1));
    else await act('lights:pick-'+n).click();
    await read(2600);await shot('84-亮灯-'+i);
  }
  assert.equal((await saved()).whitebriar.riverLight,undefined);
  await act('lights:pick-'+keep).click();
  const held=await until(s=>s.whitebriar.riverLight?.lit,'留下纸灯');
  assert.equal(held.whitebriar.riverLight.eventId,stories[keep].eventId);
  proof.kept=held.whitebriar.riverLight.tone;
  await read(3400);await shot('85-留灯');
  assert.doesNotMatch(await page.locator('#dialog-feedback').textContent(),/正在完成/);
  const download=page.waitForEvent('download',{timeout:5000});
  await act('lights:print').click();
  const dl=await download;
  proof.print=dl.suggestedFilename();
  const file=join(dir,proof.print);
  await dl.saveAs(file);
  const png=await readFile(file);
  assert.equal(png.readUInt32BE(16),1440);assert.equal(png.readUInt32BE(20),900);
  await read();await page.keyboard.press('Escape');await dismiss();await read();await shot('86-带灯');
  assert.notEqual(await page.locator('#quest h2').innerText(),'三盏归灯','关掉放灯面板，旧邀约就该收起，不能等走动或读档');
  await page.keyboard.press('i');await act('belt-light').waitFor();
  await read(1800);await shot('87-背包');
  if(!film){
    for(const expected of [false,true]){
      await act('belt-light').click();await until(s=>s.whitebriar.riverLight.lit===expected,'河灯开关');await wait(250);
    }
  }
  await dismiss();await read();await shot('88-旅客');
  if(!film){
    await page.reload();await enterGame(page);await wait(850);await shot('89-重逢');
    assert.deepEqual((await saved()).whitebriar.riverLight,held.whitebriar.riverLight);
    proof.reloaded=true;
    await object('seed/white/mara');await reply('box:open');
    const songs=page.locator('.box-copy');
    await songs.waitFor();
    if(playbill){
      assert.match(await songs.innerText(),/浮台小舞曲/);
      await page.waitForFunction(duration=>window.riversideSoundProbe.activeLoops().some(loop=>loop.ms===duration&&loop.connected&&loop.rms>0),reelDurationMs);
      await shot('90-剧团回音');proof.performance=true;
      await act('box:listen').click();
      await page.waitForFunction(duration=>!window.riversideSoundProbe.activeLoops().some(loop=>loop.ms===duration),reelDurationMs);
      await act('box:listen').click();
      await page.waitForFunction(duration=>window.riversideSoundProbe.activeLoops().some(loop=>loop.ms===duration&&loop.connected&&loop.offset>0),reelDurationMs);
      proof.resumed=true;
    }
    const count=Number((await songs.locator('small').innerText()).split('/').at(-1));
    for(let i=1;i<count&&!((await songs.innerText()).includes('三盏归灯'));i++)await act('box:next').click();
    assert.match(await songs.innerText(),/三盏归灯/);
    await page.waitForFunction(()=>window.riversideSoundProbe.playingThemes().some(v=>v.url.includes('three-lanterns')&&v.position>0));
    await shot('91-河灯回音');proof.homecoming=true;
    await act('box:back').click();await dismiss();
  }
  const after=await saved();
  assert.deepEqual(after.experienceLedger,opened.experienceLedger);
  for(const key of ['decisions','chapters'])assert.deepEqual(after[key],before[key]);
  return proof;
}
