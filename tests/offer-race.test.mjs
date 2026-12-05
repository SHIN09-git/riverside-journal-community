import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {checkDescriptor,checkPayload} from '../src/contracts/content.ts';
import {WorldStore,newWorld} from '../src/world/store.ts';
import {seedCatalog} from '../content/seed/regions.ts';

test('T05 已下载的投递在同一个存档边界裁决定局，掉线重开重发同一回执', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(),'riverside-offer-race-'));
  process.env.RIVERSIDE_RUNTIME_DIR = temp;
  const {packCandidate,publishBuilt,offersFor,requestWithdrawal,saveOfferDecision,offerResolution} = await import('../src/server/packages.mjs');
  const source = fileURLToPath(new URL('../content/packs/north-fair',import.meta.url));
  try {
    const stoppedWorld = newWorld('test'), stoppedTarget = {worldId:stoppedWorld.worldId,branchId:stoppedWorld.branchId};
    const stoppedPack = await packCandidate(source,stoppedTarget,'test');
    await assert.rejects(publishBuilt(stoppedPack,undefined,{
      check:()=>{throw Error('发布前已中止');},
      done:()=>assert.fail('已中止的投递不能提交')
    }),/发布前已中止/);
    assert.deepEqual(await offersFor(stoppedTarget,true),[]);
    for (const wins of ['declined','activated']) {
      const s = newWorld('test'), target = {worldId:s.worldId,branchId:s.branchId};
      await publishBuilt(await packCandidate(source,target,'test'));
      const [offered] = await offersFor(target,true), hash = offered.contentHash;
      const file = name=>readFile(path.join(temp,'packages',hash,name));
      const originalBytes = await file('descriptor.json'), desc = await checkDescriptor(JSON.parse(originalBytes),hash);
      const pack = await checkPayload(desc,new Map(await Promise.all(desc.payloadFiles.map(async f=>[f.path,await file(f.path)]))));
      assert.equal(await requestWithdrawal(target,hash),'cancel_pending_client_ack');
      const [withdrawn] = await offersFor(target,true);
      assert.equal(withdrawn.offerRevision,2);
      const gate = Promise.withResolvers(), entered = Promise.withResolvers();
      let disk = s, writes = 0;
      const w = new WorldStore(s,seedCatalog,async (_before,after)=>{
        entered.resolve(); await gate.promise; writes++; disk = structuredClone(after);
      });
      const reject = () => w.perform(d=>d.decideWithdrawal(withdrawn,'投递已撤回。'));
      const install = () => w.activate(pack,async()=>{},offered);
      const first = wins === 'declined' ? reject() : install();
      await entered.promise;
      const competing = wins === 'declined' ? install() : reject();
      assert.equal(w.state,s);
      assert.equal(await offerResolution(target,hash),undefined);
      gate.resolve(); await Promise.all([first,competing]);
      assert.equal(writes,1);
      const stored = new WorldStore(structuredClone(disk)).state;
      assert.equal(stored.activePackages.length,wins === 'activated' ? 1 : 0);
      const receipt=stored.offerDecisions[hash];
      assert.equal(receipt.decision,wins);
      assert.equal(await requestWithdrawal(target,hash),'cancel_pending_client_ack');
      assert.deepEqual(await saveOfferDecision(receipt),receipt);
      assert.deepEqual(await saveOfferDecision(receipt),receipt);
      assert.equal(await requestWithdrawal(target,hash),wins === 'activated' ? 'already_activated' : 'declined');
      assert.deepEqual(await file('descriptor.json'),originalBytes);
      const other = wins==='activated' ? {decision:'declined',reason:'另一份回执'} : {decision:'activated',activationId:crypto.randomUUID()};
      await assert.rejects(saveOfferDecision({target,offerId:hash,offerRevision:2,...other}),/不同/);
    }
  } finally { await rm(temp,{recursive:true,force:true}); }
});
