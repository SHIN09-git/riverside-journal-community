import assert from 'node:assert/strict';
import {clickTile,enterGame,screenTile} from './game-input.mjs';
import {activeSky,nightSky} from '../src/world/stargazing.ts';
import {starHint} from '../src/contracts/stars.ts';

export async function verifyStars({page,reader,saved,until,shot,dismiss,reload=true,entrance}) {
  await dismiss();
  const old=await saved(),r=old.player.region,w=await reader.world(old),chart=nightSky(old,w.catalog);
  assert.ok(chart,r+' 尚不能观星');
  const act=cmd=>page.locator('[data-act="'+cmd+'"]'),walk=cmd=>page.locator('[data-sky="'+cmd+'"]');
  const step=s=>s.starBook?.pages?.[r]?.steps;
  const book=async()=>{await page.keyboard.press('j');await act('book-group:sky').click();};
  if(entrance)await entrance();else await book();
  await act('sky:open').waitFor();
  await shot('星图-扉页');
  await act('sky:open').click();
  await page.locator('#star-route').waitFor();
  assert.equal(await page.locator('#mini-quests').isVisible(),false);
  assert.ok(await page.locator('#mini-stars canvas').isVisible());
  const start=await until(s=>s.starBook?.open===r,'投下星图');
  assert.equal(activeSky(start,w.catalog).id,r);
  const prefix=step(start),proof={name:chart.f.name,spots:chart.spots,reload:false,controls:[],walks:[]};
  const visible=async label=>{
    const hidden=[];
    for(const [i,{x,y}] of chart.spots.entries()) if(!(await screenTile(page,x,y)).visible)hidden.push(i+1);
    assert.deepEqual(hidden,[],chart.f.name+' · '+label+' · 每颗星都应露出且能直接点击');
  };
  await page.waitForTimeout(450);
  await visible('刚打开');
  await shot('星图-夜色');
  if(!prefix.length){
    await walk('hint').click();
    await page.locator('#float-note').filter({hasText:'1 号星'}).waitFor();
  }
  let wasReloaded=false;
  for(let cur=prefix;cur.length<chart.f.edges.length+1;){
    const hint=starHint(chart.f,cur);
    if(hint.undo)throw Error('提示走进了死路');
    const n=hint.next,{x,y}=chart.spots[n],p=await screenTile(page,x,y);
    const before=await saved(),t=Date.now();
    if(cur.length===2){
      await page.keyboard.press(String(n+1));proof.controls.push('digit');
    }else if(p.visible && (cur.length!==1 || proof.controls.includes('button'))){
      await clickTile(page,x,y);proof.controls.push('tile');
    }else{
      await walk('to:'+n).click();proof.controls.push('button');
    }
    const after=await until(s=>step(s)?.length===cur.length+1,'走到 '+(n+1)+' 号星');
    assert.deepEqual(step(after),[...cur,n]);
    proof.walks.push({n,from:[before.player.x,before.player.y],to:[after.player.x,after.player.y],ms:Date.now()-t});
    cur=step(after);
    if(cur.length===2){
      await walk('back').click();
      await until(s=>step(s)?.length===1,'退一笔');
      await page.keyboard.press('e');
      await until(s=>step(s)?.length===2,'按 E 重新点亮');
      proof.controls.push('undo','interact');
      if(reload){
        await page.reload();await enterGame(page);await page.bringToFront();
        await page.locator('#star-route').waitFor();
        assert.deepEqual(step(await saved()),cur);
        proof.reload=wasReloaded=true;
      }
    }
    if(cur.length===4) {
      await page.waitForTimeout(390);
      await shot('星图-半途');
      const oldSize=page.viewportSize();
      await page.setViewportSize({width:1024,height:640});
      await page.waitForTimeout(360);await shot('星图-窄屏');
      await visible('窄屏');
      assert.ok(await page.locator('#star-route').evaluate(a=>a.scrollWidth<=a.clientWidth&&a.getBoundingClientRect().bottom<=innerHeight));
      await page.setViewportSize(oldSize);
      await page.waitForTimeout(420);
      await visible('恢复窗口');
    }
  }
  if(reload && prefix.length<2)assert.ok(wasReloaded);
  assert.ok(proof.controls.includes('tile'));
  await page.waitForTimeout(1150);await shot('星图-点亮');
  await walk('close').click();await page.locator('#star-route').waitFor({state:'hidden'});
  assert.equal(await page.locator('#mini-stars canvas').isVisible(),false);
  assert.ok(await page.locator('#objective').isVisible());
  await book();await act('sky:play:0').click();
  await page.waitForTimeout(500);await shot('星图-纪念');
  await act('sky:hide').click();await act('sky:show').click();
  await until(s=>s.starBook?.hidden===false,'带上星光');
  await dismiss();await page.waitForTimeout(600);await shot('星图-随行');
  const result=await saved();proof.steps=step(result);
  assert.ok(!result.starBook.open);
  assert.equal(proof.steps.length,chart.f.edges.length+1);
  for(const key of ['decisions','chapters','experienceLedger'])assert.deepEqual(result[key],old[key],key);
  for(const key of ['bag','gold','hp'])assert.deepEqual(result.player[key],old.player[key],key);
  return proof;
}
