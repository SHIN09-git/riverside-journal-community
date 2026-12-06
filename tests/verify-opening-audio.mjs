import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';

export async function setSoundOptions(page,btn,edits) {
  await page.keyboard.press('Escape');await btn('设置').click();
  await page.getByText('分项音量',{exact:true}).click();
  for(const [id,value] of Object.entries(edits)) {
    const field=page.locator('#'+id);
    if(typeof value==='boolean') await field.setChecked(value);
    else await field.fill(String(value));
  }
  await page.locator('[data-act="back"]').click();await btn('继续游戏').click();
  await page.locator('dialog[open]').waitFor({state:'hidden'});
  await page.waitForTimeout(350);
}

export async function verifyOpeningAudio({page,btn,until,origin,art,buildId}) {
  const receipt={buildId,health:await fetch(origin+'/api/health').then(r=>r.json()),samples:{},humanListening:false};
  const available=await fetch(origin+'/api/music/village',{method:'HEAD'});
  receipt.localPlaylist=available.status===200;
  if(receipt.localPlaylist) {
    const size=Number(available.headers.get('Content-Length'));
    const first=await fetch(origin+'/api/music/village',{headers:{Range:'bytes=0-3'}});
    assert.equal(first.status,206);assert.equal(await first.text(),'OggS');
    assert.equal(first.headers.get('Content-Range'),'bytes 0-3/'+size);
    const tail=await fetch(origin+'/api/music/village',{headers:{Range:'bytes=-64'}});
    assert.equal(tail.status,206);assert.equal((await tail.arrayBuffer()).byteLength,64);
    const past=await fetch(origin+'/api/music/village',{headers:{Range:'bytes='+size+'-'}});
    assert.equal(past.status,416);
    receipt.byteRanges={size,first:first.status,tail:tail.status,pastEnd:past.status};
  }
  const listen=async (name,count=7,delay=130)=>{
    const values=[];
    for(let i=0;i<count;i++) {
      await page.waitForTimeout(delay);
      values.push(await page.evaluate(()=>window.riversideSoundProbe.level()));
    }
    assert.ok(values.every(Number.isFinite));
    receipt.samples[name]=values;
    return Math.max(...values);
  };
  const settings=edits=>setSoundOptions(page,btn,edits);
  await page.keyboard.press('ArrowLeft');
  await until(()=>page.evaluate(()=>window.riversideSoundProbe.themes.find(e=>e.event==='playing')),'村庄实际播放');
  await settings({'volume-ambience':0,'volume-effects':0});
  assert.ok(await listen('村庄独奏60秒',60,1000)>.001);
  await settings({'volume-music':0});assert.ok(await listen('音乐关闭且其他声道已关')<.0001);
  await settings({'volume-ambience':100});assert.ok(await listen('只有环境声')>.0001);
  await settings({'sound-muted':true});assert.ok(await listen('静音')<.0001);
  await settings({'sound-muted':false,'volume-music':100,'sound-volume':0});assert.ok(await listen('总音量为零')<.0001);
  await settings({'sound-volume':55});assert.ok(await listen('恢复音乐与环境声')>.001);
  const result=await page.evaluate(()=>({themes:window.riversideSoundProbe.themes,
    activeBeds:window.riversideSoundProbe.voices.filter(v=>v.loop && !v.stopped),
    settings:JSON.parse(localStorage.getItem('riverside.sound.v1'))}));
  assert.equal(result.settings.autoVoice,false);
  assert.equal(new Set(result.activeBeds.map(b=>b.ms)).size,result.activeBeds.length);
  await writeFile(path.join(art,'村庄实机音频.json'),JSON.stringify({...receipt,...result},null,2));
  if(receipt.localPlaylist) assert.ok(result.themes.some(t=>t.event==='playing' && t.url==='/api/music/village' && Number.isFinite(t.seconds) && t.seconds>245),JSON.stringify(result.themes));
}
