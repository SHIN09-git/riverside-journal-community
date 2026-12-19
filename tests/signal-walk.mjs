// Optional real-time regression for the old 3,207-step storage failure.
// Count only the distance between confirmed writes in the game's own slot.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {clickTile,enterGame,readSavedWorld} from './game-input.mjs';

export async function walkPier({page,dock,output,press,close,shot}){
  const rows=[],start=await readSavedWorld(page),record=start.fields[dock.contentHash];
  assert.ok(record);
  const sample=async (steps,world)=>{
    assert.deepEqual(world.fields[dock.contentHash],record);
    const stats={steps,saveBytes:Buffer.byteLength(JSON.stringify(world)),
      fieldBytes:Buffer.byteLength(JSON.stringify(world.fields[dock.contentHash])),
      localChars:await page.evaluate(()=>JSON.stringify(localStorage).length)};
    rows.push(stats);
    await writeFile(path.join(output,'walk.json'),JSON.stringify(rows,null,2));
    console.log('沿栈桥行走',stats);
  };
  async function arrive(x){
    await clickTile(page,x,10);
    const end=Date.now()+11000;
    let state;
    while(Date.now()<end){
      await delay(200);
      state=await readSavedWorld(page);
      assert.equal(state.player.region,start.player.region);
      if(state.player.y===10&&state.player.x===x)return state;
    }
    throw Error('走向 '+x+',10 时停在 '+state.player.x+','+state.player.y);
  }
  await sample(0,await arrive(5));
  let steps=0,end;
  for(let i=1;i<=216;i++){
    end=await arrive(i%2?21:5);
    steps+=16;
    if(i%24===0||i===201)await sample(steps,end);
  }
  assert.ok(steps>3207);
  await page.keyboard.press('Escape');await press('save');
  await page.getByText(/游戏已保存。可以在/).first().waitFor();await close();
  const manual=await readSavedWorld(page,'manual');
  assert.deepEqual(manual.world.fields[dock.contentHash],record);
  assert.equal(manual.world.player.x,end.player.x);
  await shot('walk-saved');
  await page.reload();await enterGame(page);
  const restored=await readSavedWorld(page);
  assert.equal(restored.worldId,start.worldId);
  assert.deepEqual(restored.fields,manual.world.fields);
  assert.equal(restored.player.x,end.player.x);
  assert.equal(restored.player.y,end.player.y);
  await shot('walk-reloaded');
}
