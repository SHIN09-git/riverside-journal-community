import assert from 'node:assert/strict';
import path from 'node:path';
import { clickTile, enterGame,revealReply } from './game-input.mjs';
import {soundProbe} from './sound-probe.mjs';

export async function verifyLiveDialogue({ page, btn, art, errors }) {
  await page.keyboard.press('e');
  await (await revealReply(page,'先替你收麦')).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.keyboard.press('e');
  const input = page.locator('#elder-intent');
  const draft = '沿河去找挂蓝灯的药船';
  await input.fill(draft);
  const field = await input.elementHandle();
  await field.evaluate(el => el.setSelectionRange(2, 5));
  const news = btn('去渡口找阿芦');
  assert.equal(await news.count(), 0, '开始打字时船讯尚未到达');
  await news.waitFor({ timeout: 320000 });
  assert.deepEqual(await field.evaluate(el =>
    [el.isConnected, el === document.activeElement, el.value, el.selectionStart, el.selectionEnd]),
    [true, true, draft, 2, 5], '问路选项到达时保留原输入框、焦点、草稿和选区');
  assert.match(await page.locator('#talk-notes').innerText(), /行囊中的粮食/);
  assert.match(await page.locator('#talk-lines').innerText(), /阿芦认得路/);
  await page.screenshot({ path: path.join(art, 'hud-dialogue-news.png') });
  await news.click();
  await page.getByRole('heading', { name: '渡船人阿芦', exact: true }).waitFor();
  await btn('托阿芦给北岸捎句话').click();
  await page.getByRole('heading', { name: '给北岸的口信', exact: true }).waitFor();
  assert.equal(await page.locator('#talk-speaker').innerText(), '渡船人阿芦');
  await btn('去梯田找粮栈').click();
  assert.ok(await page.locator('#letter-intent').inputValue());
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('船讯在交谈中到达，草稿、焦点和选区保持，随后可向阿芦捎信。');
}

export async function verifyHud({ page, btn, saved, whenState, art, errors }) {
  const heading = (name) => page.getByRole('heading', { name, exact: true }).waitFor();
  const press = (key) => page.keyboard.press(key);
  const menu = () => btn('打开游戏菜单').click();
  const size = page.getByRole('combobox', { name: '界面大小' });
  const measuredUi = () => page.evaluate(() => {
    const font = (selector) => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
    const canvas = document.querySelector('#phaser canvas');
    return { fonts: ['#quest p', '.exit', '.dialog-title h2', '#context button', '#save-status'].map(font),
      portrait: document.querySelector('.portrait-frame').getBoundingClientRect().width,
      chart: document.querySelector('.chart').getBoundingClientRect().width,
      scene: [canvas.width, canvas.height, document.getElementById('field').style.getPropertyValue('--tile-size')] };
  });
  const dialogFits = async () => {
    const bounds = await page.locator('dialog[open]').evaluate((d) => {
      const rect = d.getBoundingClientRect();
      const body=d.querySelector('#dialog-body');
      return {view:d.dataset.view,layout:d.dataset.layout,window:[innerWidth,innerHeight],
        font:getComputedStyle(document.documentElement).fontSize,rect:rect.toJSON(),client:d.clientWidth,scroll:d.scrollWidth,
        body:{client:body.clientWidth,scroll:body.scrollWidth}};
    });
    const [width,height]=bounds.window,{rect}=bounds;
    const textFits=bounds.layout!=='conversation' || bounds.body.scroll<=bounds.body.client+1;
    assert.ok(textFits && bounds.scroll<=bounds.client+1 && rect.x>=0 && rect.y>=0 &&
      rect.right<=width+1 && rect.bottom<=height+1,'面板边界 '+JSON.stringify(bounds));
  };
  const bottomDialogue = async (name) => {
    await heading(name);
    const layout = await page.locator('dialog[open][data-layout="conversation"]').evaluate((d) => {
      const rect = d.getBoundingClientRect();
      const reading = d.querySelector('.talk-reading'), replies = d.querySelector('.talk-controls');
      return { left: rect.left, right: innerWidth - rect.right, bottom: innerHeight - rect.bottom,
        height: rect.height / innerHeight, continuous: reading.getBoundingClientRect().bottom <= replies.getBoundingClientRect().top,
        fits: [reading, replies].every(el => el.scrollWidth <= el.clientWidth + 1),
        back: getComputedStyle(d, '::backdrop').backdropFilter };
    });
    assert.ok(layout.left >= 0);
    assert.ok(layout.right >= 0);
    assert.ok(Math.abs(layout.left-layout.right)<=1);
    assert.equal(layout.bottom, 0);
    assert.ok(layout.height > 0 && layout.height <= .72 && layout.continuous && layout.fits,JSON.stringify(layout));
    assert.equal(layout.back, 'none');
  };
  const photo = (name) => page.screenshot({ path: path.join(art, 'hud-' + name + '.png') });
  const reload = async (button) => {
    await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), button.click()]);
    await enterGame(page);
  };
  const fullFrame = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#phaser canvas');
      return canvas.width === innerWidth && canvas.height === innerHeight;
    });
    const layout = await page.evaluate(() => {
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
      return { canvas: rect('#phaser canvas'), player: rect('.player-hud'), chart: rect('.chart'),
        quest: rect('#objective'), scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] };
    });
    assert.deepEqual([layout.canvas.x, layout.canvas.y, layout.canvas.width, layout.canvas.height], [0, 0, width, height]);
    assert.deepEqual(layout.scroll, [width, height]);
    assert.ok(layout.quest.right < layout.chart.left && layout.player.right < layout.chart.left);
  };
  await page.locator('#opening.playing').waitFor();
  assert.equal((await soundProbe(page)).contexts,0,'开场前不会主动占用音频输出');
  await photo('opening');
  await btn('跳过开场').click();
  await fullFrame(1440, 900);
  await photo('village');
  await press('e');
  await bottomDialogue('桑婆婆');
  assert.match(await page.locator('#talk-lines').innerText(), /芦湾/);
  await photo('elder-dialogue');
  await press('Escape');
  const original = await saved();
  await btn('打开旅行地图').click();
  await heading('旅行地图');
  await press('Escape');
  await page.locator('#journal summary').click();
  assert.match(await page.locator('#history').innerText(), /抵达河岸镇/);
  await page.locator('#journal summary').click();
  await page.locator('#objective summary').click();
  assert.equal(await page.locator('#quest').isVisible(), false);
  await page.locator('#objective summary').click();
  await press('m');
  await heading('旅行地图');
  await press('m');
  await press('i');
  await heading('旅行背包');
  await press('i');
  await press('Escape');
  await heading('游戏暂停');
  await btn('保存游戏').click();
  await page.getByText('游戏已保存。', {exact: false}).waitFor();
  await btn('设置').click();
  const pace=page.getByRole('combobox',{name:'敌人行动节奏'});
  assert.equal(await pace.inputValue(),'normal');
  await pace.selectOption('gentle');
  const volume=page.getByRole('slider',{name:'总音量'}),muted=page.getByRole('checkbox',{name:'静音'});
  assert.equal(await volume.inputValue(),'55');
  await volume.press('End');await volume.press('ArrowLeft');
  assert.equal(await volume.inputValue(),'99');
  await page.getByText('分项音量',{exact:true}).click();
  const ambience=page.getByRole('slider',{name:'环境',exact:true});
  await ambience.press('Home');await ambience.press('ArrowRight');
  assert.equal(await ambience.inputValue(),'1');
  await muted.check();
  const beforeMute=(await soundProbe(page)).voices.length;
  assert.equal(await size.inputValue(), '125');
  await size.selectOption('100');
  const compact = await measuredUi();
  await size.focus();
  await press('ArrowDown');
  assert.equal(await size.inputValue(), '125');
  await size.selectOption('175');
  const enlarged = await measuredUi();
  assert.deepEqual(enlarged.fonts, compact.fonts.map((value) => value * 1.75));
  assert.ok(enlarged.portrait > compact.portrait && enlarged.chart > compact.chart);
  assert.deepEqual(enlarged.scene, compact.scene, '调整界面大小后地图和点击坐标保持一致');
  await btn('更改地图按键').click();
  await press('e');
  assert.match(await page.locator('#dialog-feedback').innerText(), /已用于/);
  await press('k');
  await btn('更改交互按键').click();
  await press('f');
  assert.match(await page.locator('#dialog-feedback').innerText(),/已用于.*使用招式/);
  await press('r');
  await btn('更改背包按键').click();
  await press('Escape');
  assert.equal(await btn('更改背包按键').innerText(), 'I');
  await photo('settings');
  await press('Escape');
  await heading('游戏暂停');
  await press('Escape');
  await press('m');
  assert.equal(await page.locator('dialog').isVisible(), false);
  await press('k');
  await heading('旅行地图');
  await press('Escape');
  assert.equal(await page.locator('#context kbd').innerText(), 'R');
  await press('r');
  await heading('桑婆婆');
  assert.equal((await soundProbe(page)).voices.length,beforeMute,'静音时打开人物对话也不播放提示音');
  await page.locator('#elder-intent').fill('去青石渡找药船');
  await page.locator('#elder-intent').press('k');
  assert.match(await page.locator('#elder-intent').inputValue(), /k/);
  await (await revealReply(page,'先替你收麦')).focus();
  await press('Enter');
  await whenState((s) => s.quest.stage === 'active', '改键后与婆婆接下委托');
  await clickTile(page, 26, 15);
  await bottomDialogue('货郎陶叔');
  await heading('陶叔的货摊');
  await btn('卖出').click();
  assert.equal(await btn('卖出').getAttribute('aria-pressed'), 'true');
  const count=page.getByRole('combobox',{name:'交易数量'});
  await count.selectOption('2');
  assert.equal(await btn('卖出 · 6 金币').isDisabled(),true,'持有一株药，不够卖两株');
  await count.selectOption('1');assert.equal(await btn('卖出 · 3 金币').isEnabled(),true);
  await photo('merchant-dialogue');
  await press('Escape');
  await clickTile(page, 20, 11);
  await whenState((s) => s.player.x === 20 && s.player.y === 11, '鼠标点击地面行走');
  await page.reload();
  await enterGame(page);
  await press('k');
  await heading('旅行地图');
  await press('Escape');
  await menu();
  await btn('新游戏').click();
  await btn('继续当前旅程').click();
  await heading('游戏暂停');
  assert.equal((await saved()).quest.stage, 'active');
  await btn('新游戏').click();
  await reload(btn('开始新游戏'));
  const fresh = await saved();
  assert.notEqual(fresh.worldId, original.worldId);
  assert.equal(fresh.player.region,'whitebriar');
  assert.ok(fresh.whitebriar);
  await menu();
  await btn('读取游戏').click();
  await btn('读取上一段旅程').click();
  await reload(btn('确认载入'));
  const previous = await saved();
  assert.equal(previous.worldId, original.worldId);
  assert.notEqual(previous.branchId, original.branchId);
  assert.equal(previous.quest.stage, 'active');
  assert.equal(previous.player.x, 20);
  await menu();
  await btn('读取游戏').click();
  await btn('读取手动存档').click();
  await reload(btn('确认载入'));
  const manual = await saved();
  assert.equal(manual.worldId, original.worldId);
  assert.deepEqual(manual.player, original.player);
  assert.equal(manual.quest.stage, original.quest.stage);
  await menu();
  await btn('设置').click();
  assert.equal(await pace.inputValue(),'gentle','节奏按本机保存，不随换档重置');
  await pace.selectOption('normal');
  assert.equal(await size.inputValue(), '175', '重开新游戏和读取存档后仍沿用本机界面设置');
  assert.equal(await volume.inputValue(),'99');assert.equal(await muted.isChecked(),true,'载入手动档后保留静音');
  await page.getByText('分项音量',{exact:true}).click();
  assert.equal(await ambience.inputValue(),'1','载入存档后仍沿用独立的环境声道设置');
  await muted.uncheck();
  await btn('恢复默认按键').click();
  assert.equal(await size.inputValue(), '175');
  await size.selectOption('200');
  await press('Escape');
  await btn('背包').click();
  await heading('旅行背包');
  await press('Escape');
  await heading('游戏暂停');
  await btn('继续游戏').click();
  const portrait = page.locator('.portrait-frame');
  const desktopPortraitWidth = (await portrait.boundingBox()).width;
  const journal = page.locator('#journal summary');
  for (const [width, height] of [[1280, 720], [1280, 460], [1440, 900], [1920, 1080]]) {
    await fullFrame(width, height);
    assert.equal((await portrait.boundingBox()).width, desktopPortraitWidth, '缩短桌面窗口时应保留选定的界面大小');
    if (height === 720) await photo('laptop-large');
    await journal.focus();
    await press('Enter');
    if (height === 460 || height === 720) await photo('notes-'+height);
    const quest = await page.locator('#objective').boundingBox();
    assert.ok(quest && quest.y + quest.height <= height, '目标面板的按钮可以在窗口内滚到');
    const sheet = await page.locator('.journal-paper').boundingBox();
    for (const area of ['#float-note.visible', '#context button']) {
      const box=await page.locator(area).first().boundingBox({timeout:300}).catch(()=>null);
      assert.ok(!box || !sheet || box.y>=sheet.y+sheet.height || box.x+box.width<=sheet.x+1,'见闻遮住了'+area);
    }
    const log = await page.locator('#history').boundingBox();
    assert.ok(log && log.x >= 0 && log.y >= 0 && log.x + log.width <= width + 1 &&
      log.y + log.height <= height + 1, width+'×'+height+' 大字号见闻应在窗口内可读 '+JSON.stringify(log));
    await press('Enter');
    await press('e');
    await bottomDialogue('桑婆婆');
    await page.locator('#elder-intent').fill('沿河再走一站');
    await press('Tab');
    assert.equal(await btn('告诉婆婆').evaluate(b => b === document.activeElement), true);
    await press('Escape');
    await btn('打开旅行地图').click();
    await heading('旅行地图');
    await dialogFits();
    await press('Escape');
    await menu();
    await btn('设置').click();
    await dialogFits();
    assert.equal(await size.inputValue(), '200');
    await btn('返回菜单').click();
    await btn('继续游戏').click();
  }
  for(const [width,height] of [[1280,720],[1366,768],[1920,1080]]) {
    await fullFrame(width,height);
    for(const percent of [100,125,150,175,200]) {
      await menu();await btn('设置').click();await size.selectOption(String(percent));
      await press('Escape');await btn('继续游戏').click();await press('e');
      await bottomDialogue('桑婆婆');await dialogFits();
      assert.match(await page.locator('#talk-lines').innerText(),/药船/);
      assert.match(await page.locator('#talk-notes').innerText(),/野麦/);
      for (const reply of ['我去芦湾找药船','我去梯田找粮仓','先替你收麦','这趟不帮忙收麦'])
        assert.equal(await btn(reply).isVisible(),true,reply+' 应可直接操作');
      const draft=page.locator('#elder-intent');await draft.fill('我想去林地看看水退下以后的脚印');
      await draft.evaluate(input=>input.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Enter',code:'Enter',keyCode:229,isComposing:true})));
      assert.equal(await draft.inputValue(),'我想去林地看看水退下以后的脚印');
      if(width===1366 && percent===200) await photo('1366-200-dialogue');
      await press('Escape');assert.equal((await saved()).elderLead,undefined);
    }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await enterGame(page);
  await press('m');
  await heading('旅行地图');
  assert.deepEqual(errors, []);
  console.log('桌面键鼠验收通过。三种常用分辨率分别试过五档字号，另检查低高度窗口、输入法、改键和读档。');
}
