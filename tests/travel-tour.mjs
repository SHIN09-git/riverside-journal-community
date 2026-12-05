import assert from 'node:assert/strict';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

// Keep ordinary game input and saves throughout the session. Pace map inspection and
// dialogue as a reader would. Record one frame per wall-clock second, including reload.
export async function startTour(page,art) {
  const began=Date.now(),events=[];
  const video=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','1','-vcodec','mjpeg','-i','pipe:0','-vf','scale=960:676:force_original_aspect_ratio=decrease,pad=960:676:(ow-iw)/2:(oh-ih)/2','-c:v','libx264','-preset','veryfast','-crf','27','-pix_fmt','yuv420p',path.join(art,'tour.mp4')],{windowsHide:true,stdio:['pipe','ignore','inherit']});
  let running=true,frames=0;
  const exit=new Promise((resolve,reject)=>{video.once('error',reject);video.once('exit',n=>n===0?resolve():reject(Error('ffmpeg '+n)));});
  const capture=(async()=>{
    while(running){
      const jpeg=await page.screenshot({type:'jpeg',quality:65,timeout:5000}).catch(()=>undefined);
      if(jpeg){video.stdin.write(jpeg);frames++;}
      await delay(Math.max(50,began+frames*1000-Date.now()));
    }
  })();
  const log=async name=>{
    events.push({name,ms:Date.now()-began});await writeFile(path.join(art,'tour-timeline.json'),JSON.stringify(events,null,2));
  };
  async function browse(name,seconds) {
    await log(name);const until=Date.now()+seconds*1000;
    await page.keyboard.press('j');
    const tabs=page.locator('.book-tabs [data-act^="book-group:"]');
    for(const b of await tabs.all()){await b.click();await delay(1700);}
    await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'hidden'});
    await page.keyboard.press('m');await page.locator('[data-atlas="local"]').click();await delay(4000);
    await page.locator('[data-atlas="world"]').click();
    const search=page.getByLabel('搜索已知地区');
    const results=page.locator('.atlas-results button');const names=await results.allTextContents();
    for(const city of names){
      await search.fill(city);await results.first().click();await delay(2400);
    }
    await search.fill('');await page.locator('[data-atlas="fit"]').click();await delay(1400);
    await page.locator('[data-atlas="player"]').click();await delay(1600);
    await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'hidden'});
    // Read the field observations and current objective between stops.
    await page.locator('#journal summary').click();
    const groups=['changes','goals','evidence','changes'];
    for(const [i,group] of groups.entries()){
      await page.locator('#journal [data-page="'+group+'"]').click();
      await delay(Math.max(800,(until-Date.now())/(groups.length-i)));
    }
    await page.locator('#journal summary').click();
  }
  return {log,browse,async finish(ok){
    running=false;await capture;video.stdin.end();await exit;
    await log(ok?'路线完成':'路线中断');if(ok)assert.ok(Date.now()-began>=540000,'连续体验至少九分钟');
  }};
}
