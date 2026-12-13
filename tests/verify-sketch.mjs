import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fishNames} from '../src/contracts/fish.ts';
import {clickTile,screenTile,enterGame} from './game-input.mjs';

export async function followFish(page,keys=false) {
  const field=page.locator('.sketch-field canvas'),done=page.locator('.sketch.finished');
  const box=await field.boundingBox();
  let steering=null,steps=0;
  const began=Date.now();
  try {
    while(!(await done.count()) && Date.now()-began<26000){
      const [fish,cursor]=await field.evaluate(c=>[Number(c.dataset.fishX),Number(c.dataset.cursorX)]);
      if(keys) {
        const key=fish>cursor+4?'ArrowRight':fish<cursor-4?'ArrowLeft':null;
        if(key!==steering){
          if(steering)await page.keyboard.up(steering);
          if(key)await page.keyboard.down(key);
          steering=key;
        }
      }else await page.mouse.move(box.x+box.width*fish/256,box.y+box.height*.58);
      steps++;await page.waitForTimeout(58);
    }
    await done.waitFor({timeout:1500});
    return {method:keys?'方向键':'鼠标',steps,ms:Date.now()-began};
  }finally{if(steering)await page.keyboard.up(steering);}
}
export async function verifySketch({page,btn,saved,whenState,until,art,buildId,errors}){
  const receipt={buildId};
  const shot=id=>page.screenshot({path:path.join(art,id+'.png')});
  const dialog=page.locator('#dialog'),field=page.locator('.sketch-field canvas');
  const close=async()=>{await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});};
  const album=async()=>{await page.keyboard.press('j');await btn('鱼影簿').click();};
  const sizes=[{width:1280,height:900},{width:960,height:640}];
  try{
    const start=await saved();
    assert.equal(start.player.region,'whitebriar');assert.equal(start.fishBook,undefined);
    const point=await screenTile(page,3,10);
    await shot('01-木桥上游');
    assert.ok(point.visible,JSON.stringify(point));
    await clickTile(page,3,10);await field.waitFor();
    const first=await saved();
    assert.equal(Math.abs(first.player.x-3)+Math.abs(first.player.y-10),1);
    await shot('02-浅河');
    await page.waitForTimeout(1700);
    assert.equal(await page.locator('.stroke-gauge').getAttribute('aria-valuenow'),'0');
    await page.keyboard.down('KeyA');
    await until(async()=>+(await field.getAttribute('data-cursor-x'))<99,'按键向左移动');
    await page.keyboard.up('KeyA');
    await close();
    assert.equal((await saved()).fishBook,undefined);
    await page.keyboard.press('e');await field.waitFor();
    const before=await saved();
    receipt.first=await followFish(page);
    await shot('03-帆纸鲦');
    const one=await whenState(s=>s.fishBook?.paper,'首次写生存档');
    assert.deepEqual(one.fishBook,{paper:{region:'whitebriar',seen:1}});
    assert.equal(one.eventSeq,before.eventSeq);
    await page.setViewportSize(sizes[1]);
    await btn('再画一条').click();
    await btn('慢一点').click();
    await shot('04-慢速');
    receipt.next=await followFish(page,true);
    const last=await whenState(s=>s.fishBook?.poppy,'第二次写生存档');
    assert.equal(last.eventSeq,one.eventSeq);
    assert.deepEqual(last.player.bag,before.player.bag);
    await shot('05-红豆花鳉');
    await btn('翻开鱼影簿').click();
    const book=page.locator('.fish-book');
    await book.waitFor();
    assert.match(await book.innerText(),/帆纸鲦.*初见于木桥村.*红豆花鳉/s);
    await shot('06-鱼影簿');
    await close();
    await page.reload();await enterGame(page);
    assert.deepEqual((await saved()).fishBook,last.fishBook);
    await page.setViewportSize(sizes[0]);await album();
    assert.equal(await page.locator('.fish-pair .field-fish.unknown').count(),fishNames.length-2);
    await shot('07-重看');
    await btn('去浅河边写生').click();await field.waitFor();await btn('收起画板').click();
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual((await saved()).fishBook,last.fishBook);assert.deepEqual(errors,[]);
    await writeFile(path.join(art,'写生.json'),JSON.stringify({...receipt,book:last.fishBook},null,2));
    console.log('木桥上游，鼠标和方向键写生，返回、重进和鱼影簿读档通过。',receipt);
  } catch(err) {
    await shot('实际失败画面').catch(()=>{});
    throw err;
  }
}
