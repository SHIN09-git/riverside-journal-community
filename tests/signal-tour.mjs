import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {enterGame,readSavedWorld} from './game-input.mjs';

// Only the controls in the real page advance the game. Read the archive to check
// commits, never to discover a solution. Both decisions below use visible clues.
export async function signalTour({route,page,origin,press,button,closed,visit,choose,saved,city}){
  const longWalk=process.argv.includes('--long-walk');
  const output=path.resolve('output',longWalk?'signal-walk':'signals',route);
  await mkdir(output,{recursive:true});
  const frames=[];
  const shot=async(label,ms=180)=>{
    await delay(ms);
    await page.screenshot({path:path.join(output,label+'.png')});
    frames.push({label,text:(await page.locator('body').innerText()).slice(-720)});
  };
  const close=async()=>{
    if(await page.locator('#dialog').isVisible())await page.locator('#x-close').click();
    await closed();
  };
  const settle=()=>press(page.locator('[data-act^="settle:field:"]'));
  async function step(x,y,key,final=false){
    await choose(x,y,key);
    if(final)await settle();
    await closed();
  }
  async function travel(number){
    const state=await saved(s=>s.activePackages.length>=number,'第'+number+'站未接通');
    const stop=state.activePackages.at(-1);
    const entrances={desk:[13,9],dock:[10,13],witness:[18,12],left:[7,7],right:[19,7],ticket:[7,12]};
    const entry=entrances[stop.anchorId.split('/').at(-1)];
    assert.ok(entry,'找不到约好的出发处');
    await shot('entry-'+number,550);
    await visit(...entry);
    if(number===5){
      assert.match(await page.locator('#talk-lines').innerText(),/调度员记下/);
      assert.ok(await button('passage:'+stop.regionId).isVisible(),'结局见证不能把已接通的入口折叠起来');
    }
    await press(button('passage:'+stop.regionId));
    await saved(s=>s.player.region===stop.regionId,'进入第'+number+'站');
    await shot('arrival-'+number,900);
    await visit(13,9);
    await press(page.locator('[data-act^="event:"][data-act*=":inspect:"]'));
    await page.locator('#dialog-body[inert]').waitFor({state:'hidden'});
    await shot('notice-'+number,480);
    if(number===2){
      const expected=route==='care'?'寄存柜':'行李车';
      assert.ok(frames.at(-1).text.includes(expected),expected);
      await press(page.locator('#dialog [data-act^="offer-now:"]').first());
      await saved(s=>s.upcomingPlan?.sourceRegion===stop.regionId||s.activePackages.length>=3,'约好码头');
    }
    await close();
    return stop;
  }
  const second=await travel(2);
  assert.notEqual(city.player.region,second.regionId);
  if(route==='care'){
    await step(19,7,'punch');await step(18,12,'number');
    await step(13,9,'try-0');await step(13,9,'try-1');await step(13,9,'claim',true);
  }else{
    await step(18,12,'consult');await step(19,7,'gate');await step(13,9,'reset');
    await step(7,7,'switch');await step(13,9,'roll');
    await step(19,7,'gate');await step(13,9,'freight',true);
  }
  const dock=await travel(3);
  assert.match(frames.at(-1).text,/约三拍.*旧船票/);
  const keyboard=route==='rail';
  if(keyboard){
    await page.keyboard.press('Escape');await press('menu-settings');
    await page.locator('#reading-size').selectOption('130');
    await page.locator('#sound-muted').check();
    await shot('large-silent');
    await page.keyboard.press('Escape');
    if(await page.locator('#dialog').isVisible())await close();
    await closed();
  }
  const dialAction=async action=>{
    if(!keyboard)return press('dial:'+action);
    if(action==='2')return page.keyboard.press('Digit3');
    const focused=page.locator('#talk-compose :focus');
    assert.equal(await focused.getAttribute('data-act',{timeout:3000}),'dial:'+action);
    await page.keyboard.press('Enter');
  };
  let cityStage=false;
  const play=async(mode,change=false)=>{
    if(mode==='pact')await choose(18,12,'sig-pact');
    else await choose(7,7,'sig-'+mode);
    assert.ok(await button('dial:commit').isDisabled());
    assert.equal(await page.locator('#talk-options button[data-shortcut]').count(),0,'试拍期间不能再给问路选项分配数字键');
    await dialAction('try');
    if(change){
      await dialAction('2');
      assert.ok(await button('dial:commit').isDisabled(),'改拍后需要重试');
      await dialAction('try');
    }
    await shot((cityStage?'city-':change?'harbour-':'')+'dial-'+mode);
    if(cityStage&&route==='care'&&mode==='open'){
      assert.match(frames.at(-1).text,/只模仿最早的 短·短·长/);
      assert.doesNotMatch(frames.at(-1).text,/同拍时|回拍相同/);
    }
    assert.ok(await button('dial:commit').isEnabled());
    await dialAction('commit');await closed();
  };
  await choose(18,12,'sig-pact');await press('dial:try');await press('field-back');await close();
  assert.equal((await readSavedWorld(page)).fields[dock.contentHash],undefined);
  await play('pact',true);
  if(route==='care'){
    await step(7,12,'sig-mask');await play('lure');await play('focus');
  }else await play('open');
  const sent=await saved(s=>s.fields?.[dock.contentHash]?.count>=2,'完成发信');
  await page.keyboard.press('Escape');
  await press('save');await page.getByText(/游戏已保存。可以在/).first().waitFor();
  await close();
  const other=await page.context().newPage();
  try{
    await other.goto(origin);
    await other.getByText('游戏已在另一个标签页打开',{exact:true}).waitFor();
  }finally{await other.close();}
  assert.deepEqual((await readSavedWorld(page)).fields[dock.contentHash],sent.fields[dock.contentHash]);
  if(longWalk){
    const {walkPier}=await import('./signal-walk.mjs');
    await walkPier({page,dock,output,press,close,shot});
  }
  await step(19,7,'sig-reveal');
  await shot('both-replies');
  if(route!=='care'){
    await visit(13,9);
    assert.equal(await page.locator('[data-act*=":sig-admit-"]').count(),0);
    await close();await step(18,12,'sig-ask');await shot('weight');
  }
  await visit(13,9);
  const text=()=>page.locator('#dialog-body').innerText();
  const clues=await text();
  const matches=route==='care'?clues.match(/([左右])边 短·长·长/g):clues.match(/([左右])边绳子绷紧/g);
  assert.equal(matches?.length,1,clues);
  const left=matches[0][0]==='左',good=left?'left':'right',bad=left?'right':'left';
  const release=async side=>{
    await press(page.locator('[data-act^="field:"][data-act$=":sig-admit-'+side+'"]'));
    await settle();await closed();
  };
  await shot('evidence');await release(bad);
  const wrong=await saved(s=>s.fields?.[dock.contentHash]?.inputs.at(-1).key==='sig-admit-'+bad,'误放');
  await shot('mistake');await page.reload();await enterGame(page);
  const restored=await saved(s=>s.worldId===wrong.worldId,'读回放错船的进度');
  assert.deepEqual(restored.fields[dock.contentHash],wrong.fields[dock.contentHash]);
  await step(13,9,'sig-undo');
  await step(13,9,'sig-admit-'+good,true);
  await shot('recovered');
  await page.keyboard.press('KeyJ');await page.locator('.book-signals').first().waitFor();
  assert.match(await text(),/远岸的灯/);
  await press('rehear:sll');await shot('notebook');
  await press('book-group:upcoming');
  await press('consider:skyline');
  assert.match(await page.locator('#upcoming-intent').inputValue(),/识别冒牌巡航车/);
  await press('upcoming-save');
  await saved(s=>s.upcomingPlan?.words.includes('霓虹高架城'),'在码头预订霓虹城');
  await shot('skyline-plan',550);await close();
  await step(13,9,route==='care'?'letter':'lamp',true);
  const end=await saved(s=>s.fields?.[dock.contentHash]?.result,'回港完成');
  assert.equal(end.fields[dock.contentHash].result,route==='care'?'returned':'kin');
  await shot('dock-complete');

  const fourth=await travel(4);
  const share=route==='care';
  cityStage=true;
  await play('pact',share);
  if(share){await play('lure');await play('open');}
  else {await play('open');await play('lure');}
  await step(19,7,'sig-reveal');await shot('cars');
  await step(7,7,'sig-probe');await step(19,7,'sig-probe');await shot('thermal');
  await visit(13,9);
  const proof=await text(),warm=proof.match(/([左右])边有稳定的体温/g);
  assert.equal(warm?.length,1,proof);
  if(share){
    const real=warm[0][0],echo=real==='左'?'右':'左';
    assert.ok(proof.includes(real+'边 短·长·长')&&proof.includes(echo+'边 短·短·长'),proof);
  }else assert.match(proof,/左边 短·长·短\s+右边 短·长·短/);
  await shot('proof');await release(warm[0][0]==='左'?'left':'right');
  if(share){
    await page.keyboard.press('KeyJ');await press('book-group:upcoming');
    await press('consider:spire');await press('upcoming-save');
    await saved(s=>s.upcomingPlan?.words.includes('风铃塔'),'预订不同规则的三拍现场');await close();
  }
  await step(13,9,share?'sig-share':'sig-private',true);
  const result=share?'public-call':'private-call';
  const archived=await saved(s=>s.fields?.[fourth.contentHash]?.result===result,'第四站收尾');
  await page.reload();await enterGame(page);
  const kept=await saved(s=>s.fields?.[fourth.contentHash]?.result===result,'刷新读回第四站');
  for(const p of [second,dock,fourth])assert.deepEqual(kept.fields[p.contentHash],archived.fields[p.contentHash]);
  await shot('return');
  if(share){
    const fifth=await travel(5);
    assert.ok(fifth.anchorId.endsWith('/desk'));
    assert.match(frames.at(-1).text,/风铃门/);
    await choose(18,12,'sig-pact');await shot('score');
    assert.match(frames.at(-1).text,/短·长·长[\s\S]*交给调度员的三拍/);
    await press('field-back');await close();
    assert.equal((await readSavedWorld(page)).fields[fifth.contentHash],undefined);
  }
  await writeFile(path.join(output,'tour.json'),JSON.stringify({route,result,frames},null,2));
  console.log('四站往来已核对',route,end.fields[dock.contentHash].result,result);
}
