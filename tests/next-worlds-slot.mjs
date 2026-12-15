// Upgrade/rollback drill. Single fresh, disposable browser context + isolated
// mock servers, same loopback origin. The only scripted DB operations are reads.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {enterGame,readSavedWorld} from './game-input.mjs';

const out=resolve(process.env.RIVERSIDE_TEST_ART??'output/worlds-slot');
await mkdir(out,{recursive:true});
const root=await mkdtemp(resolve(out,'drill-'));
const old=process.argv[2]?resolve(process.argv[2]):null,patched=process.cwd();
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port;await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port;
const browser=await chromium.launch({headless:true,...(process.env.RIVERSIDE_CHROMIUM&&{executablePath:process.env.RIVERSIDE_CHROMIUM})});
const page=await browser.newPage({viewport:{width:1440,height:920},locale:'zh-CN'});
const errors=[],records=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12500);
let server;
async function stop(){
  await page.goto('about:blank');
  if(server&&server.exitCode===null){
    const exited=once(server,'exit');server.kill('SIGTERM');await exited;
  }
}
async function run(cwd,query,label,installation='primary'){
  await stop();
  const env={...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_RUNTIME_DIR:resolve(root,installation),
    RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'off',RIVERSIDE_AUTHOR_MAX_CALLS:'0'};
  for(const k of Object.keys(env))if(k.endsWith('API_KEY')||k.startsWith('RIVERSIDE_HOST_'))delete env[k];
  server=spawn(process.execPath,['src/server/start.mjs'],{cwd,env,stdio:'inherit',windowsHide:true});
  let ready;
  for(let i=0;i<300;i++){
    if(server.exitCode!==null)throw Error('本地服务退出');
    const h=await fetch(origin+'/api/health').then(r=>r.json()).catch(()=>null);
    if(h&&h.pid===server.pid&&h.status==='ok'){ready=h;break;}
    await delay(90);
  }
  assert.ok(ready);
  // Only migrate the temporary legacy slot explicitly requested by the upgrade drill.
  if (old && label==='upgrade') page.once('dialog', async dialog=>{
    if (dialog.type()==='confirm' && dialog.message().includes('共用存档')) await dialog.accept();
    else {errors.push(dialog.message());await dialog.dismiss();}
  });
  await page.goto(origin+'/'+query);await enterGame(page);await delay(800);
  const state=await readSavedWorld(page);
  records.push({label,build:ready.buildId,slot:!!state,expedition:!!state?.expedition});
  console.log(label,ready.buildId);
  return state;
}
const button=id=>page.locator('#expedition [data-w="'+id+'"]').first();
async function click(id){
  await button(id).click();await page.locator('#expedition[aria-busy]').waitFor({state:'hidden'});
  assert.equal(await page.locator('#expedition .wj-error:not([hidden])').count(),0);
}
async function enter(label){
  await page.keyboard.press('j');
  const open=page.locator('[data-act="world-trip"]');
  await open.waitFor({state:'visible'});await open.scrollIntoViewIfNeeded();
  await page.screenshot({path:resolve(out,label+'-before.png')});
  await open.click();
  await page.locator('#expedition').waitFor({state:'visible'});
  await page.screenshot({path:resolve(out,label+'-entered.png')});
}
try {
  const base=await run(old??patched,'','initial');
  await page.keyboard.press('j');await delay(320);
  assert.equal(await page.locator('[data-act="world-trip"]').count(),0);
  const next=await run(patched,'?worlds=1','upgrade');
  assert.equal(next.worldId,base.worldId);
  assert.equal(next.branchId,base.branchId);
  await enter('enabled');await click('approach');await click('try:bread');await click('choose');
  await page.locator('#expedition[data-state="given"]').waitFor();await button('return').click();
  await page.locator('#expedition').waitFor({state:'detached'});await delay(1200);
  const after=await readSavedWorld(page);
  assert.equal(JSON.parse(after.expedition).locations.kiln.node,'given');
  assert.equal(after.worldId,base.worldId);assert.deepEqual(after.player.bag,base.player.bag);
  const off=await run(patched,'?author=off&parts=off&extensions=off','featureRollback');
  assert.equal(off.expedition,after.expedition);await enter('disabled');
  await page.locator('#expedition[data-state="given"]').waitFor();await click('journal');
  assert.equal(await page.locator('#expedition [data-w^="take:"]').count(),0);
  const download=page.waitForEvent('download');await click('export');
  const backup=resolve(root,'private-drill-book.json');await (await download).saveAs(backup);
  assert.equal(JSON.parse(await readFile(backup,'utf8')).locations.kiln.node,'given');
  await button('return').click();
  if(old){
    const rollback=await run(old,'','binaryRollback');
    assert.equal(rollback.worldId,base.worldId);assert.deepEqual(rollback.player.bag,base.player.bag);
    assert.equal(rollback.branchId,base.branchId);
    // The old schema can discard the unknown field: export before downgrading.
    records.at(-1).note='旧二进制不保证保留扩展字段，先备份；优先关闭开关';
    const afterRollback=await run(patched,'?worlds=1','reupgrade');
    await enter('reupgrade');
    if(!afterRollback.expedition){
      await click('journal');const chooser=page.waitForEvent('filechooser');
      await button('recover-book').click();await (await chooser).setFiles(backup);
    }
    await page.locator('#expedition[data-state="given"]').waitFor();
    await delay(500);assert.equal(JSON.parse((await readSavedWorld(page)).expedition).locations.kiln.node,'given');
    records.at(-1).verifiedAfterImport=true;
  }
  const other=await run(patched,'','separateInstall','secondary');
  assert.notEqual(other.worldId,base.worldId);
  assert.equal(other.expedition,undefined);
  const resumed=await run(patched,'?worlds=1','returnToOriginal');
  assert.equal(resumed.worldId,base.worldId);
  assert.equal(JSON.parse(resumed.expedition).locations.kiln.node,'given');
  assert.deepEqual(errors,[]);
  console.log('OK ordinary IndexedDB slot, upgrades, rollback, normal input only');
} catch(error){
  await page.screenshot({path:resolve(out,'problem.png')});
  console.error((await page.locator('body').innerText()).slice(-700),errors);
  throw error;
} finally {
  await writeFile(resolve(out,'slot.json'),JSON.stringify({records,errors},null,2));
  await stop();await browser.close();
}
