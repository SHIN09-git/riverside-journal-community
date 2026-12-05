import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {enterGame,revealReply} from './game-input.mjs';

export async function verifyVersions({page,btn,saved,until,whenState,art,errors}) {
  const action=label=>page.locator('[data-act="'+label+'"]').click();
  const rows=(store,key)=>page.evaluate(({store,key})=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('riverside-journal');
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction(store);
      const req=key===undefined?tx.objectStore(store).getAll():tx.objectStore(store).get(key);
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      tx.oncomplete=()=>db.close();
    };
  }),{store,key});
  const before=await saved();assert.equal(before.schemaVersion,1);
  await page.keyboard.press('e');await btn('先替你收麦').click();
  await whenState(s=>s.quest.stage==='active','旧客户端接下委托');
  await page.keyboard.press('Escape');await btn('保存游戏').click();
  await until(()=>rows('worlds','manual'),'手动槽写盘');
  const original=await saved(),slot=await rows('worlds','manual');
  await page.unroute('**/*');
  await page.route('**/api/journey/activity',r=>r.abort());
  await page.route('**/api/journey/actions',r=>r.abort());
  await page.addInitScript(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key){
      const q=put.apply(this,arguments);
      if(this.name==='worlds' && key==='current' && value.schemaVersion===2 && !localStorage.getItem('test-complete-upgrade'))
        this.transaction.abort();
      return q;
    };
  });
  await page.reload();await page.getByRole('button',{name:'导出原存档'}).waitFor();
  assert.deepEqual(await saved(),original);assert.deepEqual(await rows('worlds','manual'),slot);
  await page.screenshot({path:path.join(art,'versions-kept-original.png')});
  await page.evaluate(()=>localStorage.setItem('test-complete-upgrade','yes'));
  await page.reload();await enterGame(page);
  const now=await saved();assert.equal(now.schemaVersion,2);
  const manifest=await (await page.request.get(new URL('/build.json',page.url()).href)).json();
  assert.equal(manifest.saveVersion,now.schemaVersion);assert.equal(manifest.buildId,now.buildId);
  assert.deepEqual(await rows('worlds','before-v2'),original);
  assert.deepEqual(await rows('worlds','manual'),slot);
  for(const k of ['worldId','branchId','history','eventSeq','facts','quest','player','activePackages'])
    assert.deepEqual(now[k],original[k],k);
  assert.equal((await rows('author_outbox')).length,0);
  await page.keyboard.press('e');
  await revealReply(page,page.locator('[data-act="lead-custom"]'));
  await page.locator('#elder-intent').fill('我想找林地的苗师看看药畦');
  await page.locator('[data-act="lead-custom"]').click();
  const pending=await until(async()=>{const batch=await rows('author_outbox');return batch.length && batch;},'旧分支离线行动');
  await page.keyboard.press('Escape');await btn('读取游戏').click();await action('load-manual');await btn('确认载入').click();
  await whenState(s=>s.branchId!==original.branchId,'读入旧手动槽并分支');await enterGame(page);
  const fork=await saved();
  assert.deepEqual(fork.ancestry,[{branchId:original.branchId,throughEventSeq:original.eventSeq,
    packages:original.activePackages.filter(ref=>ref.target.branchId===original.branchId).map(ref=>ref.contentHash)}]);
  assert.deepEqual(fork.history,original.history);assert.equal(fork.elderLead,undefined);
  assert.deepEqual(await rows('author_outbox'),pending);
  assert.ok(pending.every(e=>e.branchId!==fork.branchId));
  assert.deepEqual(errors,[]);
  await writeFile(path.join(art,'versions.json'),JSON.stringify({oldBuild:original.buildId,newBuild:fork.buildId,
    sourceVersion:original.schemaVersion,migratedVersion:fork.schemaVersion,viewport:page.viewportSize(),oldBranch:original.branchId,
    newBranch:fork.branchId,retainedManualSave:true,originalAfterWriteAbort:true,archivedOriginal:true,
    oldEventCount:original.eventSeq,afterMigrationEventCount:now.eventSeq,parentPending:pending.map(e=>e.eventId),ancestry:fork.ancestry,errors},null,2));
  console.log('旧客户端存档经过真实写盘中止、重开和备份分支，未重放旧行动。');
}
