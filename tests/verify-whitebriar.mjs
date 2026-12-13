import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {wardenRule,wardenSecondPhase,white,firstStops} from '../src/contracts/whitebriar.ts';
import {same} from '../content/seed/regions.ts';
import {clickTile,enterGame,revealReply,writeFirstStop} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {readPlayReport} from '../scripts/play-report.mjs';
import {checkRoutePresentation} from './route-presentation.mjs';
import {respondToWarden} from './warden-input.mjs';

export async function verifyWhitebriar({page,btn,saved,whenState,travel,until,origin,art,temp,mode,errors}) {
  assert.equal(mode,'mock');
  const start=await saved(), query=new URLSearchParams({worldId:start.worldId,branchId:start.branchId});
  const later=process.argv.includes('--later'),opening95=process.argv.includes('--opening-95'),
    defer=opening95 && process.argv.includes('--opening-deferred'),holdCombat=opening95 && !later && process.argv.includes('--opening-combat-delivery'),
    northOnly=!later && process.argv.includes('--guild-north'),route=later?'road':northOnly?'guild-north':'guild',
    output='whitebriar-'+route+(defer?'-deferred':'');
  const reader=readPlayWorld(origin),{walk,object,dismiss}=walker(page,saved,whenState,reader.world,opening95);
  const initialPage=await page.evaluate(()=>performance.timeOrigin),began=Date.now(),milestones=[];
  const tour=process.argv.includes('--tour')?await (await import('./travel-tour.mjs')).startTour(page,art):undefined;
  let tourComplete=false;
  let releaseCombatDraft;
  const mark=(name,detail={})=>milestones.push({name,elapsedMs:Date.now()-began,...detail});
  const shot=async name=>{
    await page.screenshot({path:path.join(art,output+'-'+name+'.png')});
    if(process.argv.includes('--presentation')) await checkRoutePresentation(page,art,output,name);
  };
  const jobs=async()=>(await(await fetch(origin+'/api/journey/director?'+query)).json()).recent ?? [];
  const reply=async act=>{await (await revealReply(page,page.locator('[data-act="'+act+'"]'))).click();};
  const choose=async(person,act)=>{await object(person);await reply(act);await dismiss();};
  async function options(action) {
    await page.keyboard.press('Escape');await btn('设置').click();
    await action();
    await page.keyboard.press('Escape');
    await page.locator('dialog[open][data-view="pause"]').waitFor();
    await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'hidden'});
  }
  async function finishOpening() {
    const before=await saved();
    await page.reload();await enterGame(page);
    const restored=await saved();
    assert.equal(restored.player.region,before.player.region);
    assert.equal(restored.abilities?.learned,before.abilities?.learned);
    assert.deepEqual(restored.whitebriar,before.whitebriar);
    assert.deepEqual(restored.readingRecords,before.readingRecords);
    assert.deepEqual(errors,[]);
    await shot('reload');
    mark('重载后保留选择、线索、通关与当前位置');
    await writeFile(path.join(art,output+'-opening-world.json'),JSON.stringify(restored,null,2));
    await writeFile(path.join(art,output+'-opening-report.json'),JSON.stringify({buildId:restored.buildId,
      worldId:restored.worldId,branchId:restored.branchId,authorMode:mode,route,defer,milestones},null,2));
    tourComplete=true;
    console.log(output+' 序章完成：'+milestones.map(m=>m.name).join(' → '));
  }
  const breadDestination=later?'old-post':'village', breadChoice='bread-'+breadDestination;
  const breadRevisit=later?white.wagon:white.mara;
  async function breadSceneText(received=false) {
    const line=page.locator('#dialog p').filter({hasText:later?/木匣.*老驿站/:
      received?/阿禾.*(面包|吃).*你.*(拿好|领过|拿走)/:/阿禾.*(门边|面包).*你.*一份/});
    await line.waitFor({state:'attached'});
    const collapsed=line.locator('xpath=ancestor::details[not(@open)][1]/summary');
    if(await collapsed.count()) await collapsed.click();
    await line.waitFor();
    assert.equal(await page.locator('[data-act="white:bread-receipt"]').count(),received?0:1);
    return line.innerText();
  }
  const breadAck=new Map();
  const collectBread=async response=>{
    if(!response.url().endsWith('/api/journey/actions') || !response.ok()) return;
    try {
      const ack=await response.json(),request=response.request().postDataJSON();
      const ids=new Set([...(ack.acceptedEventIds ?? []),...(ack.duplicateEventIds ?? [])]);
      for(const event of request.events ?? [])
        if(event.payload?.action?.startsWith('bread-') && ids.has(event.eventId)) breadAck.set(event.eventId,event);
    } catch { /* Reload can interrupt a pending response. */ }
  };
  page.on('response',collectBread);
  async function firstStop() {
    return until(async()=>{
      const list=await jobs(),failed=list.find(j=>['failed','capability_gap','superseded'].includes(j.stage));
      if(failed) throw Error('首站未交付 '+JSON.stringify(failed));
      return (await saved()).activePackages.find(p=>p.anchorId===white.gate);
    },'第一站送到当前存档',40000);
  }
  try {
    assert.equal(start.player.region,white.village);assert.equal(start.waterDay,undefined);
    if(defer) {
      await options(()=>page.getByRole('checkbox',{name:'静音'}).check());
      mark('开启静音，跳过可选调查和招式');
    }
    mark('踏出旅店');await shot('village');
    await tour?.browse('村口出发前查阅行纪与村中地形',74);
    await walk(p=>p.x===16 && p.y===12);await shot('bread-sack');
    await object(white.breadSack,{x:16,y:12});
    await reply('white:bread-find');await dismiss();
    const found=await whenState(s=>s.whitebriar.breadSack?.foundEvent,'翻看路边面包袋上的旧驿货签');
    assert.equal(found.whitebriar.alarm,false);
    const foundId=found.whitebriar.breadSack.foundEvent;
    mark('铜钟响前认出货签',{eventId:foundId});
    await choose(white.mara,'white:'+breadChoice);
    const reserved=await whenState(s=>s.whitebriar.breadSack?.decision?.to===breadDestination,'与玛菈说定头炉面包的去向');
    assert.equal(reserved.whitebriar.alarm,false);
    const reservedId=reserved.whitebriar.breadSack.decision.eventId;
    mark(later?'面包留给旧驿':'面包先分给村里',{eventId:reservedId});
    await tour?.browse('核对面包预留，查看尚未开放的村道',74);
    await walk(p=>p.x===18 && p.y===12);
    await whenState(s=>s.whitebriar.alarm,'村口商车惊马');mark('封关令响起');
    if(opening95) await shot('alarm');
    await choose(white.mara,'white:sword');
    for(let i=0;i<2;i++) {
      await until(async()=>{
        const enemy=(await saved()).whitebriar.soldiers[i];if(!enemy.hp) return true;
        await clickTile(page,enemy.x,enemy.y);await delay(320);return false;
      },'用短剑击退第 '+(i+1)+' 副残甲',18000);
    }
    if(later) await choose(white.ivy,'opening:defer');
    else {
      const intent=process.argv.includes('--presentation')?'我想去公会，看看被拦在桥头的补给能不能先运进城。':firstStops[0];
      const probeIme=process.argv.includes('--reading-hold');
      let releasePackage;
      const packageGate=new Promise(resolve=>{releasePackage=resolve;});
      const holdPackage=async route=>{await packageGate;await route.continue();};
      if(probeIme || holdCombat) await page.route('**/packages/**',holdPackage);
      if(holdCombat) releaseCombatDraft=async()=>{
        releasePackage();
        await page.locator('#delivery-status[data-stage~="staged"]').waitFor({state:'attached'});
        await page.unroute('**/packages/**',holdPackage);
        return publication.hash;
      };
      await object(white.ivy);
      await writeFirstStop(page,intent);
      const openedLine=page.locator('#talk-lines');
      const heldText=await openedLine.innerText(),heldFocus=await page.evaluateHandle(()=>document.activeElement);
      const publication=await until(async()=>(await jobs()).find(j=>j.stage==='published'),'阅读页打开时作者继续工作');
      assert.equal(await openedLine.innerText(),heldText);
      assert.equal(await heldFocus.evaluate(focus=>focus.isConnected && focus===document.activeElement),true);
      assert.equal((await saved()).activePackages.some(p=>p.contentHash===publication.hash),false,'阅读关闭后才允许接入');
      await heldFocus.dispose();
      await dismiss();mark('当面说出公会悬赏，后台候选到达期间保留当前页与焦点');
      if(probeIme) {
        try {
          await object(white.ivy);
          await reply('opening-progress');
          const draft=page.locator('#generation-intent'),text='我还想问问公会桥头的事';
          await draft.fill(text);
          const field=await draft.elementHandle();
          await field.evaluate(input=>{
            input.setSelectionRange(2,5);
            input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
            input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,isComposing:true}));
          });
          releasePackage();
          await page.locator('#delivery-status[data-stage~="staged"]').waitFor({state:'attached'});
          assert.deepEqual(await field.evaluate(input=>[input.isConnected,input===document.activeElement,input.value,input.selectionStart,input.selectionEnd]),[true,true,text,2,5]);
          assert.equal((await saved()).whitebriar.destination.words,intent);
          await field.evaluate(input=>input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
          await field.dispose();
          await shot('staged-ime');
          await page.locator('[data-act="close"]').click();
          await page.locator('dialog').waitFor({state:'hidden'});
          mark('候选验完等待接入时，中文草稿、选区与焦点保持');
        } finally {
          releasePackage();
          await page.unroute('**/packages/**',holdPackage);
        }
      }
    }
    await choose(white.rowan,later?'white:keep':'white:give');
    assert.equal((await saved()).whitebriar.medicine,later?'kept':'given');
    if(opening95 && !defer && !later) await choose(white.ropeTrace,'white:rope-trace');
    if(!later && !holdCombat) {
      const delivered=await firstStop();mark('首站已接入，关仍锁着',{hash:delivered.contentHash});
      await object(white.ivy);await reply('news-ask:'+(await saved()).whitebriar.destination.eventId);
      // The previous page also quotes the player's destination. Wait for the actual answer.
      await page.locator('[data-act="news-back"]').waitFor({state:'attached'});
      await page.getByLabel('人物台词',{exact:true}).getByText(/边境城的冒险者公会/).waitFor();
      const paragraphs=[];
      for(;;){
        paragraphs.push(await page.getByLabel('人物台词',{exact:true}).innerText());
        const next=page.locator('[data-act="reading-next"]');
        if(!await next.isVisible())break;
        await next.click();
      }
      await btn('聊点别的').waitFor();
      const answer=paragraphs.join(' ');
      assert.match(answer,/边境城的冒险者公会/);assert.match(answer,/打开断旗关/);
      assert.equal(await page.locator('[data-act^="passage:"]').count(),0);
      mark('战前问伊芙，得到地名和实际出发条件',{answer});await dismiss();
    }
    else if(later) assert.equal((await jobs()).length,0);
    await tour?.browse('问路后在世界图查看断旗关与首站',74);
    await travel('断旗关',white.pass);
    const originalViewport=page.viewportSize(),line=page.locator('#talk-lines'),inscriptionLine=line.getByText('听见停战的钟声，就停止攻击。',{exact:false});
    let inscription;
    if(!defer) {
    await object(white.inscription);
    const readyToRead=await saved();
    await page.keyboard.down('Enter');
    try {
      await page.keyboard.down('Enter');
      assert.equal((await saved()).whitebriar.inscription, false, '标题焦点和按住 Enter 不执行调查');
    } finally {await page.keyboard.up('Enter');}
    const read=await revealReply(page,page.locator('[data-act="white:read"]'));
    await read.focus();
    await page.keyboard.press('Enter');
    await inscriptionLine.waitFor();
    const readState=await whenState(s=>s.readingRecords?.['white:inscription'],'把碑文写进长期记录');
    inscription=readState.readingRecords['white:inscription'];
    assert.equal(inscription.sourceId,white.inscription);
    assert.equal(inscription.region,white.pass);
    assert.ok(inscription.sequence>readyToRead.eventSeq);
    await page.keyboard.down('Enter');
    try {
      await line.getByText(inscription.body[1],{exact:true}).waitFor();
      await page.keyboard.down('Enter');
      assert.equal(await page.locator('dialog').isVisible(),true,'按住确认不会从末页直接关闭');
    } finally {await page.keyboard.up('Enter');}
    await shot('inscription-page-2');
    await page.setViewportSize({width:960,height:640});
    await page.locator('[data-act="reading-prev"]').click();
    await shot('inscription-960');
    await page.setViewportSize(originalViewport);
    if(process.argv.includes('--reading-hold')) {
      mark('开始保持碑文页面', {fromNavigationMs:await page.evaluate(()=>performance.now())});
      await delay(60_200);
    }
    await inscriptionLine.waitFor();
    assert.equal((await saved()).player.hp,readState.player.hp,'阅读期间本地战斗保持暂停');
    assert.equal((await saved()).eventSeq,readState.eventSeq,'阅读翻页不产生世界行动');
    mark('石碑手动分页与键盘确认',{body:inscription.body,holdSeconds:process.argv.includes('--reading-hold')?60:0});
    await dismiss();
    await object(white.inscription);await inscriptionLine.waitFor();await dismiss();
    assert.deepEqual((await saved()).readingRecords['white:inscription'],inscription);
    if(process.argv.includes('--opening-200')) {
      await options(()=>page.locator('#ui-scale').selectOption('200'));
      await object(white.inscription);await inscriptionLine.waitFor();
      await shot('inscription-200');await dismiss();
      await page.keyboard.press('j');await page.locator('dialog[open][data-view="journal"]').waitFor();
      await shot('journal-200');await dismiss();
      await options(()=>page.locator('#ui-scale').selectOption('100'));
      mark('同一碑文与河岸行记在 200% 字号仍能读和关闭');
    }
    }
    if(opening95 && !defer && later) {
      await object(white.bellRope);
      assert.equal(await page.locator('[data-act="white:bell-rope"]').count(),0);
      await shot('rope-no-evidence');await dismiss();
      await travel('木桥村',white.village);
      await choose(white.ropeTrace,'white:rope-trace');
      await travel('断旗关',white.pass);
    }
    if(!defer) await choose(white.seal,'white:seal');
    await walk(p=>p.x===18 && p.y===12);
    assert.equal((await reader.world(await saved())).catalog.walkable(white.pass,{x:23,y:12}),false);
    await whenState(s=>s.whitebriar.boss.pose==='windup','首次直线预警');await shot('warning');
    await page.keyboard.press('j');
    await page.locator('dialog[open][data-view="journal"]').waitFor();
    const pausedBattle=await saved();
    const battleDraft=holdCombat?await releaseCombatDraft():undefined;
    await delay(2080);
    const frozenBattle=await saved();
    assert.deepEqual(frozenBattle.whitebriar.boss,pausedBattle.whitebriar.boss,'阅读日志暂停已进入预警的重锤');
    assert.equal(frozenBattle.player.hp,pausedBattle.player.hp);
    mark('翻日志时，守门人的预警和玩家体力保持原样');
    await dismiss();
    if(battleDraft) {
      await whenState(s=>!s.activePackages.some(p=>p.contentHash===battleDraft) && s.whitebriar.boss.ticks!==pausedBattle.whitebriar.boss.ticks,
        '战斗恢复而候选继续保持等待');
      await shot('combat-staged');mark('战斗中交来的包已备好，关口战斗照常推进');
    }
    if(later) {
      await walk(p=>p.x===18 && p.y===11);
      const hurt=await whenState(s=>s.player.hp<6,'实际承受重锤');
      await page.keyboard.press('i');await reply('white:use');
      const healed=await whenState(s=>s.whitebriar.used,'使用携带的伤药');
      assert.ok(healed.player.hp>hurt.player.hp);mark('背包包扎',{before:hurt.player.hp,after:healed.player.hp});await dismiss();
    }
    const phases=new Set();let previousHp=wardenRule((await saved()).whitebriar.boss).maxHp,eventsSeen=new Set(),manualTried=false,shockCaptured=false,bellCaptured=false;
    await until(async()=>{
      const s=await saved(),w=s.whitebriar,b=w.boss;
      phases.add(b.pose);
      if(w.event) eventsSeen.add(w.event.kind);
      if(w.victory) return true;
      if(b.hp!==previousHp) {mark('击穿护甲',{hp:b.hp});previousHp=b.hp;}
      if(opening95 && w.bellEvent && !bellCaptured) {bellCaptured=true;await shot('bell');}
      if(opening95 && b.pose==='shock' && !shockCaptured) {shockCaptured=true;await shot('shock');}
      if(opening95 && later && !defer && !manualTried && wardenSecondPhase(b) && ['windup','shock','echo'].includes(b.pose)) {
        await object(white.bellRope);
        if(await page.locator('[data-act="white:bell-rope"]').count()) {
          await shot('rope-ready');await reply('white:bell-rope');await dismiss();
          await whenState(s=>s.whitebriar.bellEvent,'亲手拉响军钟');
          manualTried=true;mark('查明后在侧墙拉响军钟');
        } else await dismiss();
      } else await respondToWarden(page,s,reader);
      await delay(120);return false;
    },'读出预警并打倒守门人',95000);
    const win=await saved();mark('守门人跪下，关门开启',{eventId:win.whitebriar.victory});
    assert.equal(win.whitebriar.boss.pose,'kneel');
    assert.ok(phases.has('shock'),'第二种攻击应出现落点预警');
    assert.equal(win.whitebriar.boss.bellUsed,!later || opening95 && !defer);
    assert.ok((await reader.world(win)).catalog.walkable(white.pass,{x:23,y:12}));await shot('gate');
    if(battleDraft) {
      const active=await whenState(s=>s.activePackages.some(p=>p.contentHash===battleDraft),'战斗结束后接入候选');
      assert.equal(active.activePackages.filter(p=>p.contentHash===battleDraft).length,1);
      mark('战斗结束后地图接入一次');
    }
    if(opening95 && !defer) {
      await object(white.rowan);await shot('training');
      await reply(later?'white:try-quick-step':'white:try-brace');await dismiss();
      if(later) {
        await walk(p=>p.x===21 && p.y===12);
        await walk(p=>p.x===22 && p.y===12);
      }
      const hp=(await saved()).player.hp;
      await page.keyboard.press('f');
      await whenState(s=>s.abilities?.cooldown>0 && (!later || s.player.x===24),'安全处真实试用招式');
      assert.equal((await saved()).player.hp,hp);
      await shot('practice');
      await choose(white.rowan,later?'white:learn-quick-step':'white:learn-brace');
      assert.equal((await saved()).abilities.learned,later?'ability/quick-step':'ability/brace');
      if(!later) {
        await choose(white.rowan,'white:rowan-followup');
        await choose(white.rowanNote,'white:rowan-note');
        await shot('rowan-note');
      }
    }
    await travel('木桥村',white.village);
    await object(breadRevisit);
    const breadScene=await breadSceneText();
    await dismiss();await shot('bread-scene');
    await object(breadRevisit);await breadSceneText();await shot('bread-receipt');
    const breadGrainBefore=(await saved()).player.bag.grain;
    await reply('white:bread-receipt');await dismiss();
    const breadDone=await whenState(s=>s.whitebriar.breadSack?.receiptEvent,'从旅店领到口粮或查看商车货签');
    const breadGrainAfter=breadDone.player.bag.grain,breadReceiptId=breadDone.whitebriar.breadSack.receiptEvent;
    assert.equal(breadGrainAfter-breadGrainBefore,later?0:1);
    await object(breadRevisit);
    await breadSceneText(true);
    await dismiss();
    const checkedAgain=await saved();
    assert.equal(checkedAgain.player.bag.grain,breadGrainAfter);
    assert.equal(checkedAgain.whitebriar.breadSack.receiptEvent,breadReceiptId);
    const breadEvents=await until(()=>{
      const chain=[foundId,reservedId,breadReceiptId].map(id=>breadAck.get(id));
      return chain.every(Boolean) && chain;
    },'三条面包行动回执均已送达');
    assert.deepEqual(breadEvents.map(e=>e.payload.action),['bread-find',breadChoice,'bread-receipt']);
    assert.deepEqual(breadEvents[1].causeEventIds,[foundId]);
    assert.deepEqual(breadEvents[2].causeEventIds,[reservedId,win.whitebriar.victory]);
    assert.ok(breadEvents[0].targetIds.includes(white.breadSack));
    assert.ok(breadEvents[2].targetIds.includes(breadRevisit));
    assert.equal(breadEvents[2].factsChanged.includes('player.bag.grain'),!later);
    if(later) assert.match(breadEvents[2].text,/送到老驿站，第一炉面包一盒/);
    mark(later?'查看固定在车上的旧驿面包匣':'从玛菈手里领到一份口粮',{eventId:breadReceiptId});
    if(opening95 && !defer) {
      await choose(later?white.postReceiver:white.breadNeighbor,'white:bread-followup');
      if(!later) await choose(white.villageTrail,'white:bread-inspect');
    }
    await travel('断旗关',white.pass);
    if(opening95 && later && !defer) await choose(white.postTag,'white:bread-inspect');
    assert.equal((await jobs()).length,later?0:1,'玩家尚未在首站作出行动，不应提前创作第三层');
    if(later) {await object(white.gate);await writeFirstStop(page,firstStops[1]);await dismiss();}
    const first=await firstStop(),pack=await reader.load(first.contentHash),region=pack.region.id,prefix=pack.descriptor.manifest.packageId;
    const offer=pack.descriptor.manifest.candidate;
    assert.ok(offer.causeEventIds.includes((await saved()).whitebriar.destination.eventId));assert.equal(offer.provenance.mode,'mock');
    await object(white.gate);await reply('passage:'+region);
    await whenState(s=>s.player.region===region,'从刚打开的关门进入首站');mark('走进'+pack.region.name);
    await delay(240); // The camera flashes for 180 ms when crossing the gate.
    await shot('first-site');
    await tour?.browse('过关后辨认新地区的任务与回程入口',74);
    const board=prefix+'/board',node=later?'trace':'bounty';
    if(opening95 && (later || defer)) {
      if(!defer) {
        await walk(p=>p.x===12 && p.y===15);
        await walk(p=>p.x===12 && p.y===14);
        await page.keyboard.press('f');
        await whenState(s=>s.abilities?.learned==='ability/quick-step' && s.player.x===12 && s.player.y===12,'侧步在首站向前移动两格');
        await shot('first-site-ability');mark('在首站用侧步移动了两格');
      } else {
        await object(board);await shot('first-site-untrained');await dismiss();
        const state=await saved();assert.equal(state.abilities,undefined);assert.equal(state.whitebriar.inscription,false);
        assert.equal(state.whitebriar.ropeTraceEvent,undefined);mark('跳过调查和训练仍能走到首站的互动点');
      }
      return finishOpening();
    }
    await object(board);
    const document=pack.region.episode.moments.find(n=>n.id===node).reading;
    assert.ok(document, '替身作者的首站应带可回看的文书');
    const generatedPages=[];
    while(true) {
      generatedPages.push(await page.locator('#talk-lines').innerText());
      const nextPage=page.locator('[data-act="reading-next"]');
      if(!await nextPage.isVisible()) break;
      await shot('first-site-page-'+generatedPages.length);
      await page.keyboard.press('PageDown');
    }
    for(const paragraph of document.paragraphs)
      assert.ok(generatedPages.some(text=>text.includes(paragraph)),paragraph);
    await shot('first-site-replies');
    await page.setViewportSize({width:960,height:640});
    await shot('first-site-replies-960');
    await page.setViewportSize(originalViewport);
    await reply('event:'+region+':'+node+':1');await dismiss();
    const firstChoice=await whenState(s=>s.decisions?.[region]?.length===1,'实际领取首站的工作');
    if(later) await clickTile(page,17,10);
    else {
      assert.ok((await reader.world(firstChoice)).catalog.walkable(region,{x:15,y:8}));
      await walk(p=>p.x===15 && p.y===8);
    }
    const done=await whenState(s=>s.decisions?.[region]?.length===2,'实际走桥或采到带车号的布，兑现报酬或线索');
    if(later) {
      assert.equal(done.player.bag.herb,firstChoice.player.bag.herb+1);
      assert.ok(done.entities.harvested.includes(prefix+'/sprig'));
    } else {
      assert.equal(done.player.bag.grain,firstChoice.player.bag.grain+2);
      const bridge=region+'|east-cargo-bridge';
      assert.equal(firstChoice.promiseLedger[bridge].state,'progress');
      assert.equal(done.promiseLedger[bridge].state,'completed');
    }
    if(opening95) {
      await walk(p=>p.x===16 && p.y===6);
      const target=await whenState(s=>Object.values(s.encounters.members).some(e=>e.id===prefix+'/buckler' && e.aim && same(e.aim,s.player)),'首站盾灵锁定当前地砖');
      if(target.player.facing!=='right') {
        await page.keyboard.press('ArrowRight');
        await whenState(s=>s.player.facing==='right','对着盾灵站好');
      }
      const before=await whenState(s=>!s.encounters.grace && Object.values(s.encounters.members).some(e=>e.id===prefix+'/buckler' && e.aim && same(e.aim,s.player)),'等盾灵起手');
      await page.keyboard.press('f');
      const blocked=await whenState(s=>s.abilities?.cooldown>0 && !s.abilities.brace && s.encounters.grace>0,'稳住后挡住盾灵攻击');
      assert.equal(blocked.player.hp,before.player.hp);await shot('first-site-ability');mark('在首站挡住盾灵，体力保持原值');
      return finishOpening();
    }
    const evidence=Object.values(done.edits.evidence).find(e=>e.at===board);
    assert.ok(evidence?.eventId);mark('首站兑现',{eventId:evidence.eventId,outcome:evidence.text});
    const fact=pack.region.episode.moments.find(n=>n.id===(later?'sample':'walk-bridge')).choices[0].witness.text;
    async function testimony() {
      await object(prefix+'/clerk');
      const spoken=page.getByLabel('人物台词',{exact:true}).getByText(fact,{exact:true});
      if(!await spoken.isVisible()) await (await revealReply(page,page.locator('[data-act^="topic:'+first.contentHash+'|'+(later?'sample':'walk-bridge')+'|"]'))).click();
      await spoken.waitFor();return spoken.innerText();
    }
    const witnessed=await testimony();await shot('result');await dismiss();
    await tour?.browse('走过货桥后核对日志里的承诺与结果',74);
    const follow=await until(async()=>{
      const list=await jobs();
      const j=list.filter(j=>j.number>1);
      if(later && j.length && j.every(x=>['failed','capability_gap'].includes(x.stage))) throw Error(JSON.stringify(j));
      return j.find(x=>x.stage==='published' && (later || x.deliveredCauseIds?.includes(evidence.eventId)));
    },'根据首站的真正行动继续写',40000);
    const next=await reader.load(follow.hash),candidate=next.descriptor.manifest.candidate;
    const acts=Object.values(done.experienceLedger).filter(e=>e.contentHash===first.contentHash && ['resolved','engaged'].includes(e.state)).map(e=>e.eventId);
    assert.ok(acts.some(id=>candidate.causeEventIds.includes(id)),'续篇需可追到第一站真正做过的事');
    assert.ok(candidate.requiredPackageHashes.includes(first.contentHash));mark('首站行动引起续篇',{hash:follow.hash,causes:candidate.causeEventIds});
    await whenState(s=>s.activePackages.some(p=>p.contentHash===follow.hash),'续篇同页接入');
    let outcomeJob=later?await until(async()=>(await jobs()).find(j=>j.number>follow.number && j.stage==='published' &&
      j.deliveredCauseIds?.includes(evidence.eventId)),'已在首站兑现的决定也应得到独立回应',30000)
      :undefined;
    let outcomePack=outcomeJob && await reader.load(outcomeJob.hash);
    if(outcomeJob) await whenState(s=>s.activePackages.some(p=>p.contentHash===outcomeJob.hash),'结算的后续同页接入');
    assert.equal(await page.evaluate(()=>performance.timeOrigin),initialPage);
    await page.route('**/packages/**',r=>r.abort('internetdisconnected'));
    await page.reload();await enterGame(page);
    const restored=await saved();assert.equal(restored.whitebriar.victory,win.whitebriar.victory);
    assert.deepEqual(restored.whitebriar.breadSack,breadDone.whitebriar.breadSack);
    assert.deepEqual(restored.readingRecords['white:inscription'],inscription);
    const generatedRecord=Object.values(restored.readingRecords).find(r=>r.title===document.title);
    assert.deepEqual(generatedRecord?.body,document.paragraphs);
    assert.equal(generatedRecord.contentVersion,first.contentHash);
    await page.keyboard.press('j');
    await btn('阅读记录').click();
    await page.locator('[data-act="book-entry:white:inscription"]').click();
    await page.locator('[data-act="reading-record:white:inscription"]').click();
    await inscriptionLine.waitFor();
    await page.keyboard.press('PageDown');
    await line.getByText(inscription.body[1],{exact:true}).waitFor();
    await shot('inscription-log-reload');
    await page.keyboard.press('Escape');
    await dismiss();
    assert.equal((await saved()).eventSeq,restored.eventSeq,'日志回看不重发碑文事件');
    assert.deepEqual(restored.decisions[region],done.decisions[region]);assert.deepEqual(restored.player.bag,done.player.bag);
    assert.deepEqual(restored.promiseLedger,done.promiseLedger);
    assert.deepEqual(Object.values(restored.edits.evidence).find(e=>e.at===board),evidence);
    assert.equal(await testimony(),witnessed);await dismiss();
    assert.deepEqual(errors,[]);mark('断开内容下载后，重开并回访');
    await travel('断旗关',white.pass);await travel('木桥村',white.village);
    await object(breadRevisit);
    const breadRestoredScene=await breadSceneText(true);
    if(later) assert.equal(breadRestoredScene,breadScene);
    else assert.notEqual(breadRestoredScene,breadScene);
    assert.equal(await page.locator('[data-act="white:bread-receipt"]').count(),0);
    await dismiss();await shot('bread-reopened');
    mark('重开后仍能看到面包去向，回执按钮已收起',{eventId:breadReceiptId});
    const local=next.region.episode,act=local.moments[0];
    async function chooseLocal(pack, capture=false,decision=pack.region.episode.moments[0],index=0) {
      const hash=pack.descriptor.contentHash;
      const at=decision.at.includes('/')?decision.at:pack.descriptor.manifest.packageId+'/'+decision.at;
      await object(at);
      const command='event:'+pack.region.id+':'+decision.id+':'+index;
      if(!await page.locator('[data-act="'+command+'"]').count())
        await (await revealReply(page,page.locator('[data-act^="topic:choice|'+hash+'|"]'))).click();
      if(capture) await shot(typeof capture==='string'?capture:'third-layer');
      await reply(command);await dismiss();
    }
    await travel('断旗关',white.pass);
    await choose(white.gate,'passage:'+region);
    await whenState(s=>s.player.region===region,'返回同一首站');
    const before=await saved();
    await chooseLocal(next);
    const after=await whenState(s=>s.decisions?.[next.region.id]?.length===1,'在首站核对副签');
    const exchange=act.choices[0];
    assert.deepEqual(after.player.bag,before.player.bag);
    assert.equal(after.player.gold,before.player.gold);
    mark(later?'在首站核对副签':'向泰丝接下查药的委托',{place:local.anchor,choice:exchange.label});
    if(later) await travel('断旗关',white.pass);
    else {
      await page.unroute('**/packages/**');
      const findNode=id=>local.moments.find(n=>n.id===id);
      const caseRegion=next.region.id;
      const clerk=prefix+'/clerk';
      const enterSideRoom=async ()=>{
        await object(clerk);
        const action='passage:'+caseRegion;
        if(!await page.locator('[data-act="'+action+'"]').count())
          await (await revealReply(page,page.locator('[data-act^="topic:entrance|'+follow.hash+'|"]'))).click();
        await reply(action);await dismiss();
      };
      await chooseLocal(next,'guild-bridge-evidence',findNode('carrier'));
      await enterSideRoom();
      await whenState(s=>s.player.region===caseRegion,'沿祝芹指的路走进侧屋');
      await delay(260);
      await shot('guild-side-room');
      await chooseLocal(next,false,findNode('box'));
      const loaded=await whenState(s=>s.player.bag.herb===after.player.bag.herb+3,'亲手取出三份草药');
      const leave=async ()=>{
        const exit=(await reader.world(await saved())).catalog.get(caseRegion).exits.find(e=>e.to===region);
        await walk(p=>p.x===exit.x && p.y===exit.y-1);
        await page.keyboard.down('ArrowDown');
        try {await whenState(s=>s.player.region===region,'走出侧屋回到公会');}
        finally {await page.keyboard.up('ArrowDown');}
      };
      await leave();
      await chooseLocal(next,'guild-disposition',findNode('disposition'),Number(!northOnly));
      const paid=await whenState(s=>s.player.bag.herb===loaded.player.bag.herb-(northOnly?3:2) &&
        s.player.gold===loaded.player.gold+(northOnly?3:1),'按交回的草药收到相应金币');
      let settled=paid;
      if(northOnly) {
        assert.equal((await reader.world(paid)).catalog.locate(next.descriptor.manifest.packageId+'/caregiver'),undefined);
      } else {
        await enterSideRoom();
        if(process.argv.includes('--guild-large')) {
          const {verifyGuildLarge}=await import('./verify-guild-large.mjs');
          await verifyGuildLarge({page,art,saved,object,dismiss,reply,pack:next});
        }
        await chooseLocal(next,'guild-caregiver',findNode('aid'));
        settled=await whenState(s=>s.player.bag.herb===paid.player.bag.herb-1,'在侧屋亲手把一份草药交给许冬');
        await leave();
      }
      const event=Object.values(settled.experienceLedger).find(x=>x.regionId===caseRegion &&
        x.nodeId===(northOnly?'disposition':'aid') && x.state==='resolved');
      assert.ok(event);
      mark(northOnly?'把三份草药交回公会':'找到并交付药材，剩下一份亲手交给许冬',{
        eventId:event.eventId,herbs:[loaded.player.bag.herb,settled.player.bag.herb],gold:[loaded.player.gold,settled.player.gold]
      });
      outcomeJob=await until(async()=>(await jobs()).find(j=>j.number>follow.number && j.stage==='published' &&
        j.deliveredCauseIds?.includes(event.eventId)),'泰丝根据实交的药材准备结账',35000);
      outcomePack=await reader.load(outcomeJob.hash);
      await whenState(s=>s.activePackages.some(p=>p.contentHash===outcomeJob.hash),'药账接入');
    }
    await chooseLocal(outcomePack,true);
    const outcomeId=outcomePack.region.id;
    const posted=await whenState(s=>s.decisions?.[outcomeId]?.length===1,'让查明的车号或打通的货桥留下实际结果');
    const record=Object.values(posted.edits.evidence).find(e=>e.hash===outcomeJob.hash);
    assert.equal(record?.at,later?white.inscription:prefix+'/clerk');
    assert.equal(posted.player.bag.grain,after.player.bag.grain);
    await object(record.at);
    while(!(await page.locator('#dialog').innerText()).includes(record.text) && await page.locator('[data-act="reading-next"]').isVisible())
      await page.locator('[data-act="reading-next"]').click();
    assert.ok((await page.locator('#dialog').innerText()).includes(record.text));await dismiss();
    const thirdLayer={place:record.at,region:posted.player.region,choice:outcomePack.region.episode.moments[0].choices[0].label,
      eventId:record.eventId,text:record.text};
    mark(later?'回访断旗关的商队记录':'与泰丝结清药账',thirdLayer);
    if(northOnly) {
      const {verifyNorthGuard}=await import('./verify-north-guard.mjs');
      await verifyNorthGuard({page,saved,whenState,until,jobs,reader,walk,object,dismiss,chooseLocal,reply,mark,shot});
    } else if(!later && process.argv.includes('--chapters-mock')) {
      const {verifyMockChapters}=await import('./verify-mock-chapters.mjs');
      await verifyMockChapters({page,saved,whenState,until,jobs,reader,walk,object,dismiss,chooseLocal,choose,art,
        region,caseRegion:next.region.id});
    }
    await tour?.browse('读档后回访村庄和首站，复核路引与记录',74);
    const actual=await until(async()=>{
      const report=await readPlayReport(path.join(temp,'runtime'),{worldId:start.worldId,branchId:start.branchId});
      return [follow.hash,outcomeJob.hash].every(hash=>report.jobs.some(j=>j.hash===hash && j.outcomes.length)) &&
        report.jobs.every(j=>!['queued','running','validating','publishing'].includes(j.stage)) && report;
    },'续篇完成的行动回执写入本地作者记录');
    const projectList=await jobs();
    assert.equal(actual.cost.calls,0);
    const report={source:'local mock',realAuthorCalls:0,buildId:start.buildId,worldId:start.worldId,branchId:start.branchId,
      destination:restored.whitebriar.destination,medicine:restored.whitebriar.medicine,phases:[...phases],events:[...eventsSeen],first:offer,follow:candidate,
      bread:{destination:breadDestination,scene:breadScene,reopenedScene:breadRestoredScene,
        grain:[breadGrainBefore,breadGrainAfter],events:breadEvents,saved:restored.whitebriar.breadSack},
      evidence,firstChoice:acts,settled:restored.decisions[region],promises:restored.promiseLedger,thirdLayer,
      grain:[firstChoice.player.bag.grain,restored.player.bag.grain],
      herbs:[firstChoice.player.bag.herb,restored.player.bag.herb],testimony:witnessed,followup:exchange,playerTimeline:actual.jobs,cost:actual.cost,
      milestones,jobs:projectList.map(j=>({number:j.number,stage:j.stage,name:j.name,hash:j.hash,attempts:j.attempts,times:j.times})),errors};
    await writeFile(path.join(art,output+'.json'),JSON.stringify(report,null,2));
    tourComplete=true;
    console.log(output+' 完成：'+milestones.map(m=>m.name).join(' → '));
  } catch(error) {
    await shot('failure').catch(()=>{});
    const s=await saved().catch(()=>null);
    console.error(output,JSON.stringify({milestones,player:s?.player,opening:s?.whitebriar,errors,
      delivery:await page.locator('#delivery-status').textContent().catch(()=>undefined),
      jobs:(await jobs().catch(()=>[])).map(j=>({name:j.name,stage:j.stage,error:j.error,delivery:j.deliveryState}))}));
    throw error;
  } finally {page.off('response',collectBread);await tour?.finish(tourComplete);}
}
