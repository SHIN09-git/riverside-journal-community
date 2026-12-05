import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';

export async function verifyGuildLarge({page,art,saved,object,dismiss,reply,pack}) {
  const began=Date.now(),state=await saved(),region=pack.region.id,caseTitle=pack.region.name;
  const caregiver=pack.descriptor.manifest.packageId+'/caregiver';
  assert.equal(state.player.region,region);
  const dir=path.join(art,'a13');
  await mkdir(dir,{recursive:true});
  const setScale=async value=>{
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'设置',exact:true}).click();
    const field=page.locator('#ui-scale'),before=await field.inputValue();
    await field.selectOption(value);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'继续游戏',exact:true}).click();
    return before;
  };
  const currentScale=()=>page.evaluate(()=>document.documentElement.style.getPropertyValue('--ui-scale').trim());
  const original=await setScale('200');
  const checkWidth=async target=>{
    const metrics=await target.evaluate(el=>({visible:el.clientWidth,content:el.scrollWidth}));
    assert.ok(metrics.visible && metrics.content<=metrics.visible+1,JSON.stringify(metrics));
    return metrics;
  };
  let dialogue, journal, scale, restoration;
  try {
    scale=await currentScale();
    assert.equal(Number(scale),2);
    await object(caregiver);
    const speaker=page.locator('#talk-speaker'),line=page.locator('#talk-lines');
    assert.equal(await speaker.innerText(),'照料者许冬');
    const words=await line.innerText();
    assert.match(words,/许冬在侧屋门口等着/);
    assert.match(words,/给她一份草药/);
    assert.match(words,/药房收据/);
    dialogue={speaker:await speaker.innerText(),words,dimensions:await checkWidth(line)};
    await page.screenshot({path:path.join(dir,'200-侧屋对话.png')});
    await dismiss();

    await page.keyboard.press('j');
    await reply('book-group:active');
    await reply('book-entry:'+region);
    const article=page.locator('.journal-book .book-detail'),text=await article.innerText();
    assert.ok(text.includes(caseTitle));
    assert.match(text,/地点与对象/);
    assert.match(text,/照料者许冬/);
    assert.match(text,/侧屋|查看当前区域/);
    assert.match(text,/去找.*许冬/);
    const locate=article.getByRole('button',{name:'追踪并定位',exact:true});
    assert.ok(await locate.isEnabled());
    journal={title:caseTitle,location:region,target:caregiver,text,dimensions:await checkWidth(article)};
    await article.locator('p').filter({hasText:'你已经在这里了'}).scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(dir,'200-行纪任务定位.png')});
    await locate.click();
    await page.locator('dialog[open][data-view="map"]').waitFor();
    const located=await saved();
    assert.equal(located.player.region,region);
    assert.equal(located.pinnedGoal,region);
    journal.pinnedGoal=located.pinnedGoal;
  } finally {
    const panel=page.locator('dialog');
    for(let depth=0;depth<3 && await panel.isVisible();depth++) {
      const view=await panel.getAttribute('data-view');
      await page.keyboard.press('Escape');
      await page.waitForFunction(previous=>{
        const current=document.querySelector('dialog');
        return !current.open || current.dataset.view!==previous;
      },view,{timeout:3000});
    }
    await panel.waitFor({state:'hidden'});
    await setScale(original);
    restoration=await currentScale();
    assert.equal(Number(restoration),Number(original)/100);
  }
  await writeFile(path.join(dir,'a13.json'),JSON.stringify({buildId:state.buildId,mode:'mock',operator:'正常浏览器键鼠路径',
    began,ended:Date.now(),testSave:false,injectedState:false,viewport:page.viewportSize(),
    region,scaleBefore:Number(original),scaleShown:Number(scale)*100,scaleRestored:Number(restoration)*100,dialogue,journal},null,2));
}
