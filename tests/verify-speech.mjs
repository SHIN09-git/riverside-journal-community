import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {walker} from './verify-water-day.mjs';
import {setSoundOptions} from './verify-opening-audio.mjs';
import {writeFirstStop} from './game-input.mjs';
import {white,firstStops} from '../src/contracts/whitebriar.ts';

export async function verifySpeech({page,btn,saved,whenState,until,art,buildId,errors}) {
  const {object,dismiss,walk}=walker(page,saved,whenState);
  const active=()=>page.evaluate(()=>window.riversideSoundProbe.voices.filter(v=>
    !v.loop && !v.stopped && v.connected && v.ms>5000 && v.rms>.001));
  const live=label=>until(async()=>{const a=await active();assert.ok(a.length<=1,label);return a[0];},label,5000);
  const silent=async()=>{await page.waitForTimeout(230);assert.deepEqual(await active(),[]);};
  const option=edits=>setSoundOptions(page,btn,edits);
  const listen=page.locator('#listen-line'),requests=[];
  const pattern=/\/assets\/ivy-[\w-]+\.ogg$/;
  let unblock,blocked;
  const gate=new Promise(r=>{unblock=r;});
  await page.route(pattern,async route=>{
    requests.push('伊芙');
    if(requests.length===1) return route.fulfill({status:503});
    if(requests.length===2) {blocked=true;await gate;}
    await route.continue();
  });
  const receipt={buildId};
  try {
    await object(white.ivy);
    await listen.waitFor();await silent();
    assert.equal(requests.length,0,'默认不自动取语音');
    await listen.click();await btn('再试一次').waitFor();
    await listen.click();await until(()=>blocked,'发起重试');
    await dismiss();unblock();await silent();
    await object(white.ivy);await listen.click();
    receipt.manual=await live('点听首句');
    await page.screenshot({path:path.join(art,'点听伊芙.png')});
    await listen.click();await silent();
    await listen.click();await live('重听');
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await silent();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    const own=page.locator('[data-act="opening:interest:own"]');
    const digit=await own.getAttribute('data-shortcut');
    assert.match(digit,/^[1-9]$/,'自写路引应始终能用屏幕上标的数字键打开');
    assert.equal(await own.getAttribute('aria-keyshortcuts'),digit);
    await page.keyboard.press(digit);
    await page.locator('#opening-intent').waitFor();
    await page.keyboard.type('1234567');
    assert.equal(await page.locator('#opening-intent').inputValue(),'1234567');
    await page.locator('[data-act="opening:restart"]').click();
    await listen.waitFor();
    await dismiss();
    await option({'sound-auto-voice':true,'volume-voice':0});
    await object(white.ivy);await silent();assert.ok(await listen.isDisabled());
    await dismiss();await option({'volume-voice':100});
    await object(white.ivy);
    receipt.auto=await live('自动读第一句');
    await writeFirstStop(page,firstStops[0]);
    receipt.farewell=await live('翻过选择只读最后一句');
    assert.notEqual(receipt.farewell.ms,receipt.auto.ms);
    await dismiss();await silent();
    await walk(p=>p.x===18 && p.y===12);
    await whenState(s=>s.whitebriar.alarm,'封关令响起');
    await object(white.mara);
    receipt.inn=await live('玛菈的请求');
    assert.match(await page.locator('#talk-lines').innerText(),/孩子们都进屋了/);
    await page.screenshot({path:path.join(art,'玛菈动员.png')});
    await dismiss();await silent();
    assert.deepEqual(errors,[]);
    await writeFile(path.join(art,'对白.json'),JSON.stringify({...receipt,requests},null,2));
    console.log('配音实机通过。断网后重试、迟到录音、暂停重播、失焦、语音单独静音、自动翻页和离场均已检查。');
  } finally { unblock(); }
}
