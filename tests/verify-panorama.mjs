import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {enterGame} from './game-input.mjs';

export async function verifyPanorama({page,art,errors,buildId}) {
  const measurements=[];
  const cover=page.locator('.opening-art canvas'),skip=page.locator('#skip-opening');
  const record=async (width,height,auto)=>{
    await page.setViewportSize({width,height});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#opening.playing').waitFor();
    await page.waitForTimeout(845);
    const info=await cover.evaluate(canvas=>{
      const b=canvas.getBoundingClientRect(),source=canvas.getContext('2d');
      const label=document.querySelector('.opening-title').getBoundingClientRect();
      return {scale:b.width/canvas.width,tall:b.height/canvas.height,coverage:b.left<=0 && b.top<=0 && b.right>=innerWidth && b.bottom>=innerHeight,
        title:[label.x,label.right,label.bottom],colors:new Set(new Uint32Array(source.getImageData(0,0,canvas.width,canvas.height).data.buffer)).size};
    });
    await page.screenshot({path:path.join(art,'初光-'+width+'.png')});
    assert.ok(info.coverage && info.scale===info.tall && Number.isInteger(info.scale) && info.colors>45,JSON.stringify(info));
    assert.ok(info.title[0]>0 && info.title[1]<width && info.title[2]<height*.46,JSON.stringify(info.title));
    measurements.push({width,height,...info,auto});
    if(!auto)await skip.click();
    await enterGame(page);
    await cover.waitFor({state:'detached'});
    assert.equal(await page.locator('#phaser canvas').count(),1);
    assert.equal(await page.locator('#opening canvas').count(),0);
  };
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const [w,h] of [[960,640],[1280,900],[1920,1080],[2560,1080]])await record(w,h,w===1280);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.reload();
  await enterGame(page);
  await cover.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'开场.json'),JSON.stringify({buildId,measurements,reducedMotion:true,errors},null,2));
  console.log('开场通过四种桌面视口，手动跳过、自动淡出和减弱动态均回到唯一游戏画布。');
}
