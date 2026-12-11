import assert from 'node:assert/strict';
import path from 'node:path';

const descriptorRoute = '**/packages/*/descriptor.json';
const terminalFailures = new Set([
  'failed','timed_out','capability_gap','asset_gap','budget_exhausted','interrupted','superseded','cancelled','suspended'
]);

export function safeDeliveryRequested(args) {
  if (!args.includes('--check-safe-delivery')) return false;
  if (!args.includes('--author-play')) throw Error('--check-safe-delivery 需要 --author-play，从新档走完首站。');
  const conflict = args.find(arg => ['--intent-after-gate','--resume-author-save','--resume-opening-draft','--pace=redirect'].includes(arg));
  if (conflict) throw Error('--check-safe-delivery 无法与 '+conflict+' 一起运行。专项需要在断旗关战斗前从伊芙处确认同一份首站路引。');
  return true;
}

// Schedule the download of one genuine publication during an encounter. The report keeps
// this controlled interval separate from the player's natural time at the gate.
export async function observeAuthorHandoff({page, saved, status, until, whenState, art, log}) {
  const {promise:gate,resolve:release} = Promise.withResolvers();
  const held = new Set(), pending = new Set();
  const hold = async route => {
    held.add(new URL(route.request().url()).pathname.split('/').at(-2));
    const response = gate.then(() => route.continue());
    pending.add(response);
    try { await response; }
    finally { pending.delete(response); }
  };
  await page.route(descriptorRoute,hold);
  let publication, phase='reading', removal;
  const close = () => removal ??= (async () => {
    release();
    await Promise.all(pending);
    await page.unroute(descriptorRoute,hold);
  })();
  async function readJob(id) {
    const job = (await status()).recent.find(item => item.id === id);
    if (terminalFailures.has(job?.stage) || ['declined','cancel_pending_client_ack'].includes(job?.deliveryState))
      throw Error('安全交稿专项未取得首站投递：'+id+' · '+job.stage+' · '+(job.error ?? job.deliveryState ?? ''));
    return job;
  }
  return {
    async duringReading(subject) {
      assert.equal(phase,'reading','专项须先验证伊芙谈话中的交稿');
      const line = page.locator('#talk-lines');
      const finish = page.getByRole('button',{name:'收好路引',exact:true});
      await finish.waitFor();
      const visibleText = await line.innerText();
      const focus = await page.evaluateHandle(() => document.activeElement);
      const beganAt = Date.now();
      try {
        const first = await until(async () => (await status()).recent.find(job =>
          job.journeyKind === 'opening' && job.triggerEventId === subject),'伊芙收尾时后台已接收第一站',10000);
        assert.equal((await saved()).whitebriar.sword,false);
        log('伊芙收尾时后台已接收第一站',{job:first.id,requestId:first.requestId,acceptedAt:first.times.submitted});
        const job = await until(async () => {
          const current = await readJob(first.id);
          return current?.stage === 'published' && current;
        },'在阅读期间等待首站发布',480000);
        const {hash} = job;
        assert.ok(hash,'首站发布缺少内容哈希');
        assert.ok(job.times.published >= beganAt,'首站在阅读观察开始前已发布');
        await until(() => held.has(hash),'阅读期间浏览器请求同一份首站地图');
        assert.ok(await finish.isVisible(),'交稿后原路引仍在阅读中');
        assert.equal(await line.innerText(),visibleText);
        assert.equal(await focus.evaluate(el => el.isConnected && el === document.activeElement),true);
        assert.equal((await saved()).activePackages.some(ref => ref.contentHash === hash),false);
        await page.screenshot({path:path.join(art,'交稿-阅读页.png')});
        log('阅读路引时作者完成发布，原页与焦点保留',{beganAt,hash,subject,job:job.id,publishedAt:job.times.published,controlled:true});
        publication=job;
        phase='combat';
      } finally { await focus.dispose(); }
    },
    async duringCombat() {
      assert.equal(phase,'combat','专项须先完成阅读交稿的检查');
      const {id,hash} = publication;
      const beganAt = Date.now();
      await whenState(s => s.whitebriar.boss.pose === 'windup','守门人已经给出真实预警');
      await page.keyboard.press('j');
      const journal = page.locator('dialog[open][data-view="journal"]');
      await journal.waitFor();
      const before = await saved();
      assert.equal(before.whitebriar.boss.pose,'windup','地图放行时战斗须暂停在守门人预警中');
      const releasedAt = Date.now();
      await close();
      const ready = await until(async () => {
        const job = await readJob(id);
        return job?.times.ready && job;
      },'暂停战斗期间收到同一首站的资源就绪回执');
      assert.equal(ready.hash,hash);
      assert.ok(ready.times.ready >= releasedAt,'首站资源须在战斗暂停后备好');
      assert.ok(await journal.isVisible(),'首站资源备好时行纪须保持打开');
      const staged = await saved();
      assert.deepEqual(staged.whitebriar.boss,before.whitebriar.boss);
      assert.equal(staged.player.hp,before.player.hp);
      assert.equal(staged.activePackages.some(ref => ref.contentHash === hash),false);
      await page.keyboard.press('Escape');
      await page.locator('dialog[open]').waitFor({state:'hidden'});
      await whenState(s => !s.activePackages.some(ref => ref.contentHash === hash) &&
        s.whitebriar.boss.ticks !== before.whitebriar.boss.ticks,'继续交战，待接入内容保持待命');
      await page.screenshot({path:path.join(art,'交稿-战斗恢复.png')});
      log('预警中打开行纪时资源备好，关闭行纪后战斗继续且内容仍未接入',{
        beganAt,hash,job:id,releasedAt,readyAt:ready.times.ready,controlled:true
      });
      phase='arrival';
    },
    async afterArrival(first) {
      assert.equal(phase,'arrival','专项须先完成战斗暂存和恢复的检查');
      const {id,hash} = publication;
      assert.equal(first.contentHash,hash,'进入的首站须使用阅读期间发布的同一份地图');
      const state = await saved();
      assert.equal(state.player.region,first.regionId);
      assert.equal(state.activePackages.filter(ref => ref.contentHash === hash).length,1);
      log('通关后此前等待接入的真实内容仅出现一次',{hash,job:id,controlled:true});
      phase='complete';
    },
    assertComplete() {
      const missing = {reading:'阅读交稿',combat:'战斗暂存与恢复',arrival:'同一地图入场'};
      assert.equal(phase,'complete','安全交稿专项未完成：'+missing[phase]);
    },
    close
  };
}
