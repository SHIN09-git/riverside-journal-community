import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

// Capture the same master mix sent to the browser speakers, including fades and mute.
export function installRouteRecorder() {
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(target,...args) {
    const result=connect.call(this,target,...args);
    if(target===this.context.destination && !window.routeRecording) {
      const stream=this.context.createMediaStreamDestination();
      connect.call(this,stream);
      const recorder=new MediaRecorder(stream.stream,{mimeType:'audio/webm;codecs=opus'});
      let chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data);};
      recorder.start();
      window.routeRecording=()=>new Promise(resolve=>{
        recorder.onstop=async()=>{
          const blob=new Blob(chunks,{type:'audio/webm'});
          chunks=[];recorder.start();
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob);
        };
        recorder.stop();
      });
    }
    return result;
  };
}

export async function checkRoutePresentation(page,art,prefix,point) {
  if(!['warning','first-site','bread-receipt','result','third-layer'].includes(point)) return;
  const media=await page.evaluate(()=>window.routeRecording?.());
  assert.ok(media,'应取得游戏浏览器混音');
  await writeFile(path.join(art,prefix+'-'+point+'.webm'),Buffer.from(media,'base64'));
  if(!['bread-receipt','result','third-layer'].includes(point)) return;
  const original=page.viewportSize();
  await page.setViewportSize({width:960,height:640});
  try {
    const measured=await page.evaluate(async()=>{
      const visible=selector=>[...document.querySelectorAll(selector)].find(el=>el.clientWidth>0);
      const lines=visible('#talk-lines .speech') ?? visible('#dialog[open] #dialog-body p');
      const speaker=visible('#talk-speaker') ?? visible('#dialog-title h2');
      const button=visible('#dialog[open] #talk-options button') ?? visible('#dialog[open] .action');
      if(!lines || !speaker || !button) return null;
      const text='锦灯驿的阿芙琳·白榆（第 103 号）问：“潮水涨起前，你看见哪一盏灯？请记住这段回访口信。”';
      const original=[lines.innerHTML,speaker.innerHTML,button.innerHTML];
      try {
        lines.textContent=text.repeat(5);speaker.textContent='阿芙琳·白榆与旧驿抄录员';button.textContent=text;
        await document.fonts.ready;
        const width=el=>({client:el.clientWidth,scroll:el.scrollWidth});
        return {layout:document.querySelector('#dialog').dataset.layout || 'panel',
          font:document.fonts.check('18px "Riverside Noto"',text),face:getComputedStyle(lines).fontFamily,
          lines:width(lines),speaker:width(speaker),button:width(button),panel:width(document.querySelector('#dialog-body'))};
      } finally {[lines.innerHTML,speaker.innerHTML,button.innerHTML]=original;}
    });
    assert.ok(measured,point+' 应在可操作的人物或地物交互中检查中文');
    assert.ok(measured.font && measured.face.includes('Riverside Noto'));
    for(const key of ['lines','speaker','button','panel']) assert.ok(measured[key].scroll<=measured[key].client+1,point+' '+key+' 横向溢出');
    await writeFile(path.join(art,prefix+'-'+point+'-text.json'),JSON.stringify(measured,null,2));
  } finally {await page.setViewportSize(original);}
}
