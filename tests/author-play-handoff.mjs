import assert from 'node:assert/strict';
import path from 'node:path';

// Schedule the download of one genuine publication during an encounter. The report keeps
// this controlled interval separate from the player's natural time at the gate.
export async function observeAuthorHandoff({page, saved, status, until, whenState, art, log}) {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const hold = async route => { await gate; await route.continue(); };
  await page.route('**/packages/**',hold);
  let hash;
  return {
    async duringReading(subject) {
      const beganAt = Date.now();
      const line = page.locator('#talk-lines');
      await page.getByRole('button',{name:'收好路引',exact:true}).waitFor();
      const visibleText = await line.innerText();
      const focus = await page.evaluateHandle(() => document.activeElement);
      try {
        const job = await until(async () => {
          const list = (await status()).recent;
          return list.find(item => (item.triggerEventId === subject || item.topicEventIds?.includes(subject)) &&
            ['published','failed','timed_out','capability_gap','asset_gap','budget_exhausted','interrupted','superseded'].includes(item.stage));
        },'在实机阅读期间等到真实任务有结果',480000);
        if (job.stage !== 'published') {
          release();
          log('阅读专项未取得可用稿件，保留失败记录并继续游玩',{beganAt,job:job.id,stage:job.stage});
          return;
        }
        hash = job.hash;
        assert.ok(hash);
        assert.equal(await line.innerText(),visibleText);
        assert.equal(await focus.evaluate(el => el.isConnected && el === document.activeElement),true);
        assert.equal((await saved()).activePackages.some(ref => ref.contentHash === hash),false);
        await page.screenshot({path:path.join(art,'交稿-阅读页.png')});
        log('阅读路引时作者完成发布，原页与焦点保留',{beganAt,hash,subject,controlled:true});
      } finally { await focus.dispose(); }
    },
    async duringCombat() {
      if (!hash) return;
      const beganAt = Date.now();
      await whenState(s => s.whitebriar.boss.pose === 'windup','守门人已经给出真实预警');
      await page.keyboard.press('j');
      await page.locator('dialog[open][data-view="journal"]').waitFor();
      const before = await saved();
      release();
      await page.locator('#delivery-status[data-stage~="staged"]').waitFor({state:'attached'});
      await page.unroute('**/packages/**',hold);
      const staged = await saved();
      assert.deepEqual(staged.whitebriar.boss,before.whitebriar.boss);
      assert.equal(staged.player.hp,before.player.hp);
      await page.keyboard.press('Escape');
      await page.locator('dialog[open]').waitFor({state:'hidden'});
      await whenState(s => !s.activePackages.some(ref => ref.contentHash === hash) &&
        s.whitebriar.boss.ticks !== before.whitebriar.boss.ticks,'继续交战，待接入内容保持待命');
      await page.screenshot({path:path.join(art,'交稿-战斗恢复.png')});
      log('预警中打开行纪时资源备好，关闭行纪后战斗继续且内容仍未接入',{beganAt,hash,controlled:true});
    },
    async afterArrival() {
      if (!hash) return;
      assert.equal((await saved()).activePackages.filter(ref => ref.contentHash === hash).length,1);
      log('通关后此前等待接入的真实内容仅出现一次',{hash,controlled:true});
    }
  };
}
