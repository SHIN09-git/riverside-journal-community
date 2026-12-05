import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {checkPayload,describe,manifestSchema} from '../src/contracts/content.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {writeEpisode} from '../src/server/episode-author.mjs';
import {authorWorld} from '../src/world/episodes.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';
import {enterGame,revealReply} from './game-input.mjs';
import {walker} from './verify-water-day.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.env.RIVERSIDE_TEST_ART ?? path.join(root,'docs/v0.3.2/实机'));
const temp=await mkdtemp(path.join(tmpdir(),'riverside-generated-goal-'));
const build=JSON.parse(await readFile(path.join(root,'build/build.json'),'utf8')).buildId;
const packageId='river/event-a10402';
const region=packageId+'/scene', clerk=packageId+'/clerk';
const key=region+'|east-cargo-bridge';
const fixture='断旗关已开，旅人站在关门西侧。公会来自通过内容校验的本地样稿，旅人尚未进公会、接单或领奖。';

async function makeFixture() {
  const state=newAdventure(build),opening=state.whitebriar;
  opening.alarm=opening.sword=opening.inscription=opening.seal=true;
  opening.victory=state.branchId+':'+(++state.eventSeq);
  state.history.push({seq:state.eventSeq,eventId:opening.victory,kind:'quest',text:'验收检查点。守门人已跪下。'});
  opening.soldiers.forEach(soldier=>soldier.hp=0);
  Object.assign(opening.boss,{hp:0,pose:'kneel',ticks:0,targets:[],struck:true});
  Object.assign(state.player,{region:white.pass,x:24,y:12,facing:'right'});
  state.facts.visited.push(white.pass);

  const game=new WorldStore(state);
  const story={origin:white.village,place:'木桥村',speaker:'引路人伊芙',detail:firstStops[0],choice:'custom'};
  const request={target:{worldId:state.worldId,branchId:state.branchId},story,
    activity:{world:authorWorld(state,game.catalog),clues:[{kind:'quest',text:story.detail}]}};
  const draft=sampleFrontier(request),episode=draft.episode;
  draft.name='边境城冒险者公会';
  const bounty=episode.moments.find(node=>node.id==='bounty');
  bounty.at='clerk';
  bounty.text='北仓门口有一面会动的盾，东边货桥又塌了一截。你愿意帮哪一件？赶走盾灵有三枚金币。修好货桥并走过去，到我这里领两份口粮。';
  episode.site.people.find(person=>person.id==='clerk').text='我是泰丝，管柜台的赏钱和修桥的木板。这儿有两件事需要人帮忙。';
  // The standard mock pays at the bridge. This fixture instead models a real hand-in to its resident.
  const bridge=episode.moments.find(node=>node.id==='walk-bridge'), offer=episode.moments[0].choices[1];
  offer.label='接下修桥的委托';
  offer.outcome='你用公会的木板接通了断口。先走过桥试试，再回来找泰丝领两份口粮。';
  const receipt={...bridge.choices[0],label:'领两份口粮',
    outcome:'泰丝收下修桥的消息，把两份口粮交到你手里。'};
  Object.assign(bridge.choices[0],{outcome:'桥板稳稳托住脚步。可以回去告诉泰丝了。',next:'bridge-pay',gain:null,witness:null});
  episode.moments.push({id:'bridge-pay',on:'choice',at:'clerk',text:'货桥能走了吗？你可以领走说好的两份口粮。',choices:[receipt]});
  const promise=episode.playContract.promises.find(promise=>promise.id==='east-cargo-bridge');
  promise.completionNodeIds=['bridge-pay'];
  promise.targetRefs=['clerk'];
  promise.payoffRefs[0].nodeId='bridge-pay';
  episode.changes.find(change=>change.key==='bridge').node='bridge-pay';
  await writeEpisode(temp,draft,request,packageId);
  const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(temp,'manifest.json'),'utf8')));
  const files=new Map(await Promise.all(manifest.files.map(async name=>[name,await readFile(path.join(temp,name))])));
  const descriptor=await describe(manifest,files,build);
  const pack=await checkPayload(descriptor,files);
  assert.equal((await game.activate(pack,async()=>{})).phase,'active');
  return {state:game.state,pack,descriptor,files};
}

const listener=createServer();
listener.listen(0,'127.0.0.1');
await once(listener,'listening');
const port=listener.address().port;
listener.close();
await once(listener,'close');
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['src/server/start.mjs'],{cwd:root,windowsHide:true,stdio:'inherit',env:{
  ...process.env,RIVERSIDE_PORT:String(port),RIVERSIDE_RUNTIME_DIR:path.join(temp,'runtime'),
  RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'off'
}});
const timeline=[], errors=[];
let browser,context,page;
try {
  const {state,pack,descriptor,files}=await makeFixture();
  for(let i=0;i<100;i++) {
    if(await fetch(origin).then(response=>response.ok,()=>false)) break;
    if(i===99 || server.exitCode!==null) throw Error('未能打开游戏页面');
    await delay(100);
  }
  await mkdir(out,{recursive:true});
  browser=await chromium.launch().catch(()=>chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'}));
  context=await browser.newContext({viewport:{width:1280,height:900},recordVideo:{dir:temp,size:{width:1280,height:900}}});
  const base=origin+'/packages/'+descriptor.contentHash+'/';
  await context.route(base+'**',route=>{
    const name=route.request().url().slice(base.length);
    if(name==='descriptor.json') return route.fulfill({json:descriptor});
    const body=files.get(name);
    return body?route.fulfill({body}):route.abort();
  });
  await context.route(origin+'/fixture-start',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><title>本地验收检查点</title><p>断旗关已开。现在前往公会。</p>'}));
  page=await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/fixture-start');
  const began=Date.now();
  await page.evaluate(state=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('riverside-journal',2);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('worlds');
      request.result.createObjectStore('author_outbox',{keyPath:['worldId','branchId','eventId']})
        .createIndex('by_sequence',['worldId','branchId','eventSeq']);
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('worlds','readwrite');
      tx.objectStore('worlds').put(state,'current');
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onerror=()=>reject(tx.error);
    };
  }),state);
  await page.goto(origin);await enterGame(page);
  const saved=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('riverside-journal');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('worlds'),value=tx.objectStore('worlds').get('current');
      value.onsuccess=()=>resolve(value.result);value.onerror=()=>reject(value.error);tx.oncomplete=()=>db.close();
    };
  }));
  async function whenState(match,label) {
    for(let i=0;i<100;i++) {
      const state=await saved();
      if(state && match(state)) return state;
      await delay(65);
    }
    throw Error(label+'：存档没有进入目标状态');
  }
  const worldFor=async state=>{
    const restored=await restoreWorld(state,build,async hash=>{
      assert.equal(hash,descriptor.contentHash);
      return pack;
    });
    return new WorldStore(restored.state,restored.catalog);
  };
  const {object,walk,dismiss}=walker(page,saved,whenState,worldFor);
  const act=name=>page.locator('[data-act="'+name+'"]');
  const reply=async name=>{
    const button=await revealReply(page,act(name));
    await delay(1000);
    await button.click();
  };
  const hold=()=>delay(1200);
  const mark=(name,detail={})=>timeline.push({name,elapsedMs:Date.now()-began,...detail});
  const shot=async(name)=>{await page.screenshot({path:path.join(out,'生成委托-'+name+'.png')});await hold();};
  const atlas=tab=>page.locator('[data-atlas="'+tab+'"]');
  const pin=id=>page.locator('.atlas-signs [data-pin="'+id+'"]');
  const local=async()=>{await page.keyboard.press('m');await atlas('local').click();};

  await local();await atlas('world').click();
  await act('map-node:'+region).click();
  await shot('地区路线');await dismiss();mark('查看断旗关到公会的地区路线');
  await object(white.gate);await reply('passage:'+region);
  await whenState(s=>s.player.region===region,'穿过关门进入首站');
  await dismiss();mark('从断旗关进入生成的公会地区');

  await local();await atlas('filter').click();
  assert.equal(await pin(clerk).locator('b').innerText(),'！');
  await pin(clerk).click();await atlas('route').click();
  await shot('可接委托');await act('atlas-near').click();
  const atClerk=await whenState(s=>Math.abs(s.player.x-9)+Math.abs(s.player.y-9)===1,'从地图走到泰丝附近');
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.equal(atClerk.promiseLedger?.[key],undefined);
  mark('显示路线并走到公会管事泰丝身边，尚未打开对话或接受委托');
  await object(clerk);assert.equal((await saved()).promiseLedger?.[key],undefined);
  await shot('悬赏正文');
  await reply('event:'+region+':bounty:1');
  const accepted=await whenState(s=>s.promiseLedger?.[key]?.state==='progress','有意接受修桥委托');
  mark('在泰丝的对话里明确接受修桥委托',{eventId:accepted.promiseLedger[key].acceptedEventId});
  await dismiss();await walk(player=>player.x===14 && player.y===8);
  const bridgeProbe=await worldFor(await saved()),beforeProbe=bridgeProbe.state;
  assert.equal(bridgeProbe.mapWalkCanPass({x:15,y:8}),false);
  assert.match(bridgeProbe.stepNear('right'),/亲自走/);
  assert.equal(bridgeProbe.state,beforeProbe,'地图步行遇到任务格时既不提交移动也不结算');
  assert.equal(bridgeProbe.step('right'),true);
  assert.equal(bridgeProbe.state.decisions?.[region]?.length,2);
  await walk(player=>player.x===15 && player.y===8);
  const inspected=await whenState(s=>s.decisions?.[region]?.length===2,'走上木板确认货桥已通');
  assert.equal(inspected.player.bag.grain,accepted.player.bag.grain);
  mark('亲自踩上木板，桥稳固通行，等待向泰丝交差');

  await local();
  assert.equal(await pin(clerk).locator('b').innerText(),'？');
  await pin(clerk).click();await shot('可交差');await dismiss();
  await object(clerk);await reply('event:'+region+':bridge-pay:0');
  const done=await whenState(s=>s.promiseLedger?.[key]?.state==='completed','与泰丝交差并领奖');
  assert.equal(done.player.bag.grain,accepted.player.bag.grain+2);
  await shot('领到口粮');await dismiss();
  await object(clerk);
  assert.equal(await act('event:'+region+':bridge-pay:0').count(),0);
  assert.equal((await saved()).player.bag.grain,done.player.bag.grain);
  mark('回到公会管事泰丝身边，领取两份口粮；再次交谈未重新发奖',{
    eventId:done.promiseLedger[key].progressEventId,grainBefore:accepted.player.bag.grain,grainAfter:done.player.bag.grain
  });
  await dismiss();await local();
  const returnExit=(await worldFor(await saved())).catalog.get(region).exits[0];
  await page.locator('.atlas-signs').getByRole('button',{name:/^通往断旗关/}).click();
  await atlas('route').click();
  await page.locator('.local-path polyline').waitFor({state:'attached'});
  await act('atlas-near').click();
  await whenState(s=>s.player.region===region && Math.abs(s.player.x-returnExit.x)+
    Math.abs(s.player.y-returnExit.y)===1,'走到公会出口附近且留在公会');
  await hold();
  assert.equal((await saved()).player.region,region);
  mark('从地图走到公会出口旁，留在公会');
  assert.deepEqual(errors,[]);
  const video=page.video();
  await context.close();
  await video.saveAs(path.join(out,'生成委托.webm'));
  await writeFile(path.join(out,'生成委托-过程.json'),JSON.stringify({
    buildId:build,author:'mock',fixture,packageHash:descriptor.contentHash,viewport:'1280×900',timeline
  },null,2)+'\n');
} catch(error) {
  if(page) await page.screenshot({path:path.join(out,'生成委托-失败.png')}).catch(()=>{});
  throw error;
} finally {
  await context?.close().catch(()=>{});
  await browser?.close();
  if(server.exitCode===null) {
    server.kill();
    await once(server,'exit').catch(()=>{});
  }
  await rm(temp,{recursive:true,force:true,maxRetries:5}).catch(error=>console.warn(error.message));
}
