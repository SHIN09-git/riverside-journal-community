import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {revealReply,enterGame} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';
import {vale,melody} from '../src/contracts/moon-vale.ts';
import {WorldStore} from '../src/world/store.ts';

export async function verifyVale({page,saved,whenState,art,errors,buildId,fight=false}) {
  if(fight) {art=path.join(art,'counter');await mkdir(art,{recursive:true});}
  const {walk,object,dismiss}=walker(page,saved,whenState);
  const act=name=>page.locator('[data-act="'+name+'"]');
  const reply=async name=>(await revealReply(page,act(name))).click();
  const at=(x,y)=>walk(p=>p.x===x&&p.y===y);
  const approach=async (id,remaining)=>{
    const foe=(await saved()).encounters.members[id];
    await walk(q=>Math.abs(q.x-foe.x)+Math.abs(q.y-foe.y)===1);
    await page.waitForTimeout(180);
    await page.keyboard.press('Space');
    await whenState(s=>s.encounters.members[id].hp===remaining,'贴身反击 '+id+' 剩 '+remaining);
  };
  const journal={buildId,setup:'已击败守门人，站在关门前；后续只有玩家按键、对话和浏览器刷新。',kind:'automated_browser',calls:0,stops:[]};
  const t=Date.now();
  async function shot(name,delay=190) {
    if(delay) await page.waitForTimeout(delay);
    const s=await saved();
    journal.stops.push({ms:Date.now()-t,name,region:s.player.region,x:s.player.x,y:s.player.y,hp:s.player.hp});
    await page.screenshot({path:path.join(art,name+'.png')});
  }
  try{
    await object(vale.trail);
    await shot('01-铃里的纸条');
    await reply('passage:'+vale.id);
    await whenState(s=>s.player.region===vale.id,'走下南墙');
    await page.waitForFunction(()=>window.riversideSoundProbe.playingThemes().some(t=>t.url.includes('moonbell-vale') && t.position>0));
    journal.score=await page.evaluate(()=>window.riversideSoundProbe.playingThemes());
    await shot('02-谷口');
    await object(vale.camp);await shot('03-寻羊');
    if(!fight){
      const hear=async()=>{
        await act('listen-line').click();
        await page.waitForFunction(()=>window.riversideSoundProbe.voices.some(v=>!v.stopped && !v.loop && v.ms>7000 && v.connected));
      };
      await hear();
      await act('reading-next').click();
      assert.match(await page.locator('#talk-lines').innerText(),/风铃记了前两声/);
      assert.equal(await page.locator('#listen-line').getAttribute('aria-pressed'),'false');
      await hear();
      await shot('03b-风铃和水铃');
    }
    await dismiss();
    if(fight){
      await at(8,18);await at(11,18);await at(12,18);
      await whenState(s=>s.whitebriar.vale?.held,'等第一圈散开');
      await approach(vale.moth,1);await approach(vale.moth,0);
      assert.equal((await saved()).whitebriar.vale.brook?.outcome,'fight');
      await shot('04-先从南岸来');
      await object(vale.south);await reply('white:vale-water');await whenState(s=>s.whitebriar.vale.brook.heard,'南岸的碎翅');await dismiss();
      await at(28,18);await at(27,6);await at(19,6);
      for(const [i,hp] of [2,0].entries()){
        const attack=(await whenState(s=>s.encounters.members[vale.ram].aim,'冲锋 '+i)).encounters.members[vale.ram];
        if(!i){
          await page.locator('#context').filter({hasText:/往上躲一格/}).waitFor();
          await shot('04a-北桥只能往上侧让',50);
        }
        const line=attack.guard.tiles;
        const state=await saved(),start=state.player,vertical=line[0].x===attack.x;
        const {catalog}=new WorldStore(state);
        const dodge=[1,-1].map(d=>({x:start.x+d*Number(vertical),y:start.y+d*Number(!vertical)}))
          .find(q=>catalog.walkable(start.region,q));
        assert.ok(dodge,'蓄力时桥上应至少有一格可以侧让');
        await at(dodge.x,dodge.y);
        await whenState(s=>s.encounters.members[vale.ram].guard?.recovery,'冲到尽头 '+i);
        await shot('05-'+i+'-反击机会',45);
        await approach(vale.ram,hp);
      }
      await object(vale.north);await reply('white:vale-wind');await whenState(s=>s.whitebriar.vale.air.heard,'北坡铃裂了');await dismiss();
    } else {
    await at(8,6);await at(10,6);
    await whenState(s=>s.encounters.members[vale.ram]?.aim,'引卷角兽冲锋');
    await shot('04-卷角兽冲锋',110);
    await at(10,7);
    await whenState(s=>s.whitebriar.vale?.air,'让开后耐心等它低头');
    await page.mouse.move(600,500);
    await page.waitForFunction(()=>{
      const plate=document.querySelector('.hud-right');
      return document.querySelector('#game[data-clear-right]') && Number(getComputedStyle(plate).opacity)<.4;
    },null,{timeout:2500});
    await shot('04b-吃梨花');
    await object(vale.north);
    await reply('white:vale-wind');await whenState(s=>s.whitebriar.vale.air.heard,'记下第一句');await dismiss();
    await at(27,7);await at(28,18);await at(20,18);
    await whenState(s=>s.encounters.members[vale.moth]?.guard?.kind==='ring','晶翅蛾起舞');
    await shot('05-鳞粉外圈',100);
    await whenState(s=>s.whitebriar.vale?.held,'第一拍留在圆心');
    await at(21,18);
    await whenState(s=>s.whitebriar.vale?.brook,'第二拍离开圆心');
    await shot('05b-落到荷叶上');
    const left=page.locator('.exit.left').first();
    const box=await left.boundingBox(),quest=await page.locator('.hud-left').boundingBox();
    assert.ok(box && quest && box.y>=quest.y+quest.height,'回关的路牌避开左侧任务和按钮');
    await left.click({trial:true,timeout:2500});
    await object(vale.south);await reply('white:vale-water');await whenState(s=>s.whitebriar.vale.brook.heard,'记下第二句');await dismiss();
    }
    await object(vale.tree);
    await page.waitForFunction(()=>window.riversideSoundProbe.playingThemes().length===0);
    journal.silentDuringInstrument=true;
    const tune=melody((await saved()).whitebriar.vale);
    journal.tune=tune;
    assert.deepEqual(tune,fight?['low','low','high','low']:['low','high','high','high']);
    await reply('white:vale-high');
    await shot('06-敲错一声');
    for(const note of tune.slice(0,2)) await reply('white:vale-'+note);
    await whenState(s=>s.whitebriar.vale?.tune.length===2,'保存半首曲子');
    await page.reload();await enterGame(page);
    assert.equal((await saved()).whitebriar.vale.tune.length,2);
    await object(vale.tree);await shot('07-读档续曲');
    for(const note of tune.slice(2)) await reply('white:vale-'+note);
    await whenState(s=>s.whitebriar.vale?.call,'小羊出洞');await dismiss();
    await at(29,12);await shot('08-梨树');
    await at(18,12);await shot('08a-湖心捷径');
    await object(vale.camp);
    await act('listen-line').waitFor();
    const bell=fight?'shield':'seek';
    await reply('white:vale-'+bell);await whenState(s=>s.whitebriar.vale?.bell===bell,'给栗米系铃');await dismiss();
    await shot('09-同行');
    await at(1,12);
    await page.keyboard.down('ArrowLeft');
    try{await whenState(s=>s.player.region==='banner-pass','返回断旗关');}
    finally{await page.keyboard.up('ArrowLeft');}
    await shot('10-回关');
    const s=await saved(),v=s.whitebriar.vale;
    assert.equal(v.air.outcome,fight?'fight':'quiet');assert.equal(v.brook.outcome,fight?'fight':'quiet');assert.equal(s.player.hp,6);
    assert.equal(v.bell,bell);
    journal.bell=bell;
    assert.deepEqual(errors,[]);
    journal.status='passed';console.log(fight?'月铃谷实机南岸先行、二次反击、半曲读档、铜铃同行并回关通过。':'月铃谷实机双闪避、错音、半曲读档、青铃同行并回关通过。');
  }catch(e){
    journal.failure=String(e);journal.errors=errors;
    await shot('failed').catch(()=>{});throw e;
  }finally{await writeFile(path.join(art,'vale.json'),JSON.stringify(journal,null,2));}
}
