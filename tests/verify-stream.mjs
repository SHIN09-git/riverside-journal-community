import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {register} from 'tsx/esm/api';
import {clickTile,enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld,routeBetween} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {playInstalledSluice} from './verify-mechanic.mjs';
import {resolveRoad} from '../src/contracts/connections.ts';

register();
const {readPlayReport}=await import('../scripts/play-report.mjs');
const {river}=await import('../content/seed/water-day.ts');
const {same,distance}=await import('../content/seed/regions.ts');
const {face}=await import('../src/world/store.ts');
const {episodeState,fixtureActionAt,inArea,reachArea}=await import('../src/contracts/episode.ts');
const {dangerTiles,localEncounters,range}=await import('../src/world/encounters.ts');
const {isNewsInquiry}=await import('../src/contracts/observation.ts');
const {workPlace,workVerb}=await import('../src/contracts/field-work.ts');
const {serviceOpen}=await import('../src/world/patches.ts');
const walkKeys={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'};
const mockChoices={bounty:1,disposition:1,'field-path':1};

// Walk the shipped game. The read-only mirror resolves locations and hashes without moving the player.
export async function verifyStream(context) {
  const {page,btn,saved,whenState,until,origin,art,mode,errors,route,temp}=context;
  const initial=await saved(),started=Date.now(),pageTime=await page.evaluate(()=>performance.timeOrigin);
  const events=new Map(),accepted=new Set(),played=[],deliveries=[],seen=new Set(),jobsSeen=new Map(),mechanisms=[];
  const reportPath=path.join(art,'stream-'+route+'-'+mode+'.json');
  const archive=path.join(art,'stream-'+route+'-'+mode+'-world',initial.worldId);
  const reader=readPlayWorld(origin),{walk,object,dismiss,interact}=walker(page,saved,whenState,reader.world);
  const params=new URLSearchParams({worldId:initial.worldId,branchId:initial.branchId});
  const director=async()=>{
    const status=await (await fetch(origin+'/api/journey/director?'+params)).json();
    for(const j of status.recent) jobsSeen.set(j.id,j);
    return status;
  };
  page.on('response',async response=>{
    if(!response.url().endsWith('/api/journey/actions') || !response.ok()) return;
    try {
      const packet=response.request().postDataJSON(),ack=await response.json();
      for(const e of packet.events ?? []) events.set(e.eventId,e);
      for(const id of [...ack.acceptedEventIds,...ack.duplicateEventIds]) accepted.add(id);
    } catch { /* Reload can close a background heartbeat. */ }
  });
  const note=(action,facts={})=>played.push({at:Date.now(),action,...facts});
  const click=async selector=>(await revealReply(page,page.locator(selector))).click();
  const blocked=reason=>{
    if(!context.playRoute) throw Error(reason);
    return {blocked:reason};
  };
  async function onTopic(regionId,hash,selector) {
    if(!await page.locator(selector).count()) {
      const topics=page.locator('[data-act^="topic:"]').filter({hasNotText:/^$/});
      const ids=await topics.evaluateAll(buttons=>buttons.map(b=>b.dataset.act));
      const key=ids.find(id=>id.startsWith('topic:choice|'+hash+'|')) ??
        ids.find(id=>id.startsWith('topic:entrance|'+hash+'|'));
      assert.ok(key,'对话内应能找到 '+regionId+' 的话题');
      await click('[data-act="'+key+'"]');
    }
  }
  async function go(regionId) {
    await dismiss();
    const visited=new Set();
    for(;;) {
      const world=await reader.world(await saved()),here=world.state.player.region;
      if(here===regionId) return;
      assert.ok(!visited.has(here),'试玩路线在 '+here+' 重复绕行');
      visited.add(here);
      const link=routeBetween(world.catalog,here,regionId)?.[0];
      assert.ok(link,'从 '+here+' 还不能走到 '+regionId);
      if(link.place) {
        await object(link.place.id);
        const hash=world.state.activePackages.find(p=>p.regionId===link.to)?.contentHash;
        const selector='[data-act="passage:'+link.to+'"]';
        await onTopic(link.to,hash,selector);
        const passage=await revealReply(page,page.locator(selector));
        await context.beforePassage?.(link.to,hash,passage);
        await passage.click();
      } else await takeRoad(link.tile);
      await whenState(s=>s.player.region===link.to,'沿路走到 '+link.to);
      await page.waitForFunction(name=>document.querySelector('#phaser canvas')?.getAttribute('aria-label')?.startsWith(name+'游戏地图'),world.catalog.get(link.to).name);
    }
  }
  async function takeRoad(exit) {
    // The final step changes maps before the old canvas can report the exit tile itself.
    const start=context.recordRoad && (await saved()).player;
    const tiles=start ? [{x:start.x,y:start.y}] : undefined;
    await walk(p=>distance(p,exit)===1,tiles && (({x,y})=>tiles.push({x,y})));
    const key=walkKeys[face((await saved()).player,exit)];
    await page.keyboard.down(key);
    try {await whenState(s=>s.player.region===exit.to,'从指定路口进入 '+exit.to);}
    finally {await page.keyboard.up(key);}
    if(start) context.recordRoad({from:start.region,to:exit.to,tiles,exit:{x:exit.x,y:exit.y}});
  }
  async function visit(id,beforeInteract) {
    let found=(await reader.world(await saved())).catalog.locate(id);
    assert.ok(found,'人物或实物仍在世界里 '+id);
    await go(found.region.id);
    found=(await reader.world(await saved())).catalog.locate(id);
    if(found.region.id!==(await saved()).player.region) await go(found.region.id);
    await object(id,undefined,beforeInteract);
  }
  async function seed(id,action) {
    await visit(id);await click('[data-act="water:'+action+'"]');await dismiss();
    const state=await saved();note(action,{place:id,region:state.player.region,eventSeq:state.eventSeq});
  }
  async function collect(item) {
    const state=await saved();
    if(state.player.bag[item]>0) return;
    const {catalog}=await reader.world(state);
    const crop=Object.values(catalog.all).flatMap(r=>r.places).find(p=>p.kind===item && !state.entities.harvested.includes(p.id));
    assert.ok(crop,'世界中仍有这次操作需要的物资 '+item);
    await go(catalog.locate(crop.id).region.id);await walk(p=>distance(p,crop)===1);await interact(crop);
    await whenState(s=>s.player.bag[item]>0,'亲手采到物资');await dismiss();
  }
  async function workAt(id,stage) {
    const place=workPlace(id),action=workVerb(id),s=await saved();
    if(action==='bridge') {
      await go('woods');
      if(s.waterDay.log.y!==12 || s.waterDay.log.x<17 || s.waterDay.log.x>18) await seed(place,'reset-log');
      while(!(await saved()).waterDay.bridge) {
        const old=(await saved()).waterDay.log;
        await object(place,{x:old.x-1,y:old.y});await click('[data-act="water:push"]');await dismiss();
        assert.equal((await saved()).waterDay.log.x,old.x+1,'杉木须实际向渠中移动');
      }
      return;
    }
    if(action.startsWith('adjust/') || action.startsWith('cross/')) {
      const where=(await reader.world(s)).catalog.locate(place),rule=where?.region.mechanic;
      assert.ok(rule);
      if(action.startsWith('adjust/')) {
        const key=action.slice('adjust/'.length),control=rule.controls.find(c=>c.key===key);
        await visit(place);
        const range=page.locator('#gate-'+key),value=Number(await range.inputValue())===control.max?control.min:control.max;
        await range.fill(String(value));await click('[data-act="gate-preview:'+key+'"]');await btn('扳到这个开度').click();
      } else {
        const job=(await director()).recent.find(j=>j.hash===where.region.contentHash) ??
          [...jobsSeen.values()].find(j=>j.hash===where.region.contentHash);
        assert.ok(job);
        const result=await playInstalledSluice(context,{start:initial,pageId:pageTime,job,resultDir:path.join(archive,'踏石-'+stage)});
        assert.ok((await saved()).mechanisms[rule.moduleId].crossed[action.slice('cross/'.length)]);
        mechanisms.push(result);
      }
      return;
    }
    const needs={
      'compare-silt':[['town-mark',river.ruler,'measure'],['silt-mark',river.silt,'inspect-silt']],
      'compare-cargo':[['town-mark',river.ruler,'measure'],['cargo-mark',river.freight,'inspect-cargo']],
      'compare-accounts':[['mill-account',river.miller,'ask-mill'],['nursery-account',river.grower,'ask-nursery']]
    };
    for(const [key,at,verb] of needs[action] ?? []) if(!s.waterDay.clues[key]) await seed(at,verb);
    const material={bake:'grain','make-balm':'herb','barter-grain':'herb','barter-herb':'grain','sell-herb':'herb'}[action];
    if(material) await collect(material);
    if((action==='bake' || action==='make-balm') && !serviceOpen(await saved(),place))
      await seed(river.gate,action==='bake'?'mill':'nursery');
    await seed(place,action);
  }
  async function arrival(after) {
    const searching=Date.now();
    const found=await until(async()=>{
      const status=await director(),state=await saved();
      const ref=state.activePackages.find(p=>!seen.has(p.contentHash));
      if(!ref) {
        if(status.latest?.error && ['failed','timed_out','interrupted'].includes(status.latest.stage)) throw Error(status.latest.error);
        if(status.budget?.exhausted && !status.recent.some(j=>['queued','running','validating','publishing','published'].includes(j.stage) && !seen.has(j.hash)))
          throw Error('授权的作者调用额度已经用完');
        return;
      }
      const pack=await reader.load(ref.contentHash),job=[...jobsSeen.values()].find(j=>j.hash===ref.contentHash),c=pack.descriptor.manifest.candidate;
      const activation=[...events.values()].find(e=>e.kind==='package_activated' && e.payload.contentHash===ref.contentHash && accepted.has(e.eventId));
      if(!job || !activation || !c || c.causeEventIds.some(id=>!accepted.has(id))) return;
      const dir=path.join(archive,'packages',ref.contentHash);
      for(const file of ['descriptor.json',...pack.descriptor.payloadFiles.map(f=>f.path)]) {
        const resp=await fetch(origin+'/packages/'+ref.contentHash+'/'+file);
        assert.ok(resp.ok,file);
        const dest=path.join(dir,file);await mkdir(path.dirname(dest),{recursive:true});
        await writeFile(dest,new Uint8Array(await resp.arrayBuffer()));
      }
      const cited=c.causeEventIds.map(id=>events.get(id)).filter(e=>e && accepted.has(e.eventId));
      const fresh=cited.filter(e=>e.origin==='player' && e.eventSeq>after && !isNewsInquiry(e.kind) && !['opportunity_seen','goal_tracked'].includes(e.kind) &&
        (e.kind!=='region_entered' || cited.some(result=>result.origin==='world' && result.kind==='shipment_arrived' && result.causeEventIds.includes(e.eventId))));
      const facts={name:pack.region.name,hash:ref.contentHash,region:ref.regionId,jobId:job.id,source:c.provenance.mode,
        activationSeq:activation.eventSeq,activationEvent:activation.eventId,at:Date.now(),readyMs:job.readyMs,waitedHereMs:Date.now()-searching,
        sources:c.causeEventIds,fresh:fresh.map(e=>({id:e.eventId,seq:e.eventSeq,kind:e.kind,text:e.text})),
        signature:c.novelty,anchor:pack.region.episode?.anchor,hasSite:!!pack.region.episode?.site,
        payload:c.payload.kind,changes:pack.region.episode?.changes,actors:pack.region.episode?.site?.people.map(({id,name,role})=>({id,name,role}))};
      deliveries.push(facts);seen.add(ref.contentHash);
      assert.equal(facts.source,mode==='mock'?'mock':c.payload.kind==='mechanic'?'generated-code':'generated-data');
      assert.ok(fresh.length,'本段确实引用上一次接入之后的新行动 '+facts.name+'：'+JSON.stringify(c.causeEventIds));
      console.log(route+' 第 '+deliveries.length+' 段 '+facts.name+'，依据 '+fresh.map(e=>e.kind).join('、'));
      return {ref,map:pack.region,seq:activation.eventSeq,job};
    },'等到一段可操作的现场',500000);
    return found;
  }
  async function showChoice({ref,map},node) {
    const id=node.at.includes('/')?node.at:map.id.slice(0,map.id.lastIndexOf('/')+1)+node.at;
    const operation=node.choices.map((_,index)=>fixtureActionAt(map.episode,node.id,index)).find(Boolean);
    await visit(id,operation && context.inspectFixture ? place=>context.inspectFixture(place,operation) : undefined);
    const selector='[data-act^="event:'+map.id+':'+node.id+':"]';
    await onTopic(map.id,ref.contentHash,selector);
    return revealReply(page,page.locator(selector));
  }
  async function playOne({ref,map,job},stage,words) {
    if(map.mechanic) {
      assert.ok(job,'试玩脚本缺少机关投递记录 '+map.name);
      const result=await playInstalledSluice(context,{start:initial,pageId:await page.evaluate(()=>performance.timeOrigin),job,words,
        requireThroughRoad:route==='mixed' && !!words,resultDir:path.join(archive,'机关-'+stage)});
      assert.ok(result.crossing);
      mechanisms.push(result);
      note('调闸、踏过退水的石阶',{name:map.name,codeHash:result.codeHash,road:result.walkedThrough});
      return;
    }
    const before=await saved(),past=before.decisions?.[map.id] ?? [],state=episodeState(map.episode,past),n=state.node;
    if(!n) {note('路上已经触发的后果',{name:map.name,decisions:past});return;}
    const advanced=s=>(s.decisions?.[map.id]?.length ?? 0)>past.length;
    const id=n.at.includes('/')?n.at:map.id.slice(0,map.id.lastIndexOf('/')+1)+n.at;
    const catalog=(await reader.world(before)).catalog,landmark=n.on==='reach' && n.at!=='site' && catalog.locate(id);
    const area=landmark?landmark.region.id:n.at==='site'?map.id:n.at;
    let choices=[],chosen,observation;
    if(n.on==='choice') {
      const selector='[data-act^="event:'+map.id+':'+n.id+':"]';
      await showChoice({ref,map},n);
      choices=await page.locator(selector).evaluateAll(buttons=>buttons.map(b=>({text:b.textContent,enabled:!b.disabled,id:b.dataset.act})));
      const available=choices.filter(c=>c.enabled);
      const selected=context.selectedChoices?.get(n.id);
      const choiceAt=index=>available.find(c=>c.id.split(':')[3]===String(index));
      const listen=context.preferAudience && available.find(c=>/听|坐下|坐到|坐在|旁听/.test(c.text) &&
        !/帮|替|递|修|搬|取|奏一|上台/.test(c.text));
      const choice=selected!==undefined?choiceAt(selected):
        listen?listen:
        mode==='mock' && route==='chapters' && mockChoices[n.id]!==undefined?
        choiceAt(mockChoices[n.id]) ?? available[0]:
        route==='nursery'
        ? available.find(c=>/苗圃|留种|请.*来|托.*照料/.test(c.text)) ?? available.at(-1)
        : available[0];
      if(!choice) {
        const reason=(await page.locator('#dialog-body').innerText()).replace(/\s+/g,' ').slice(0,400);
        await dismiss();
        return blocked('现场没有可执行的选项。'+reason);
      }
      chosen=choice.text;
      await page.screenshot({path:path.join(art,'stream-'+route+'-'+stage+'-'+mode+'.png')});
      observation=await context.observeChoice?.before({ref,map,node:n,choice,save:await saved()});
      await click('[data-act="'+choice.id+'"]');
    } else if(n.on==='work') {
      await workAt(n.at,stage);
    } else {
      if(n.on==='enter' && before.player.region===area) {
        const other=catalog.get(area).exits.find(exit=>exit.to!==area && routeBetween(catalog,exit.to,area));
        assert.ok(other,'需要从能往返的相邻地区再进入 '+area);
        await takeRoad(other);
      }
      if(n.on==='traverse') {
        await go(area);
        const atRoad=await saved();
        if(!advanced(atRoad)) {
          const {catalog:current}=await reader.world(atRoad);
          const selected=n.choices.flatMap(c=>{
            const id=resolveRoad(map.id,c.via),road=current.connections[id];
            const exit=current.get(area).exits.find(e=>current.walkedRoad(area,e)?.id===id);
            return road?.open && exit?[{choice:c,exit}]:[];
          })[0];
          if(!selected) return blocked('从任务指定的地点还走不上这条路。'+n.text);
          chosen=selected.choice.label;
          await takeRoad(selected.exit);
        }
      } else {
        await go(area);
        const now=await saved(),{catalog:current}=await reader.world(now),here=current.get(area);
        if(!advanced(now)) {
          if(n.on==='reach') {
            const target=landmark?undefined:reachArea(n.tile,state.past.flatMap(c=>c.land?[c.land]:[]));
            const arrived=p=>landmark?distance(p,landmark.place)<=1:inArea(p,target);
            if(arrived(now.player)) await walk(p=>!arrived(p));
            if(!advanced(await saved())) await walk(arrived);
          } else if(n.on==='rest') {
            await object(here.places.find(p=>p.kind==='rest').id);await btn('休息一夜').click();
          } else if(n.on==='buy' || n.on==='sell') {
            const merchants=here.places.filter(p=>p.kind==='merchant');
            for(const merchant of merchants) {
              await object(merchant.id);
              await btn(n.on==='buy'?'买入':'卖出').click();
              const goods=page.locator(n.item?'[data-act="trade-'+n.item+'"]:enabled':'[data-act^="trade-"]:enabled');
              if(await goods.count()) {await goods.first().click();break;}
              await dismiss();
            }
            if(!advanced(await saved()) && !await page.locator('dialog[open]').count())
              return blocked('附近的商人目前没有能完成这次交易的选项。'+n.text);
          } else if(n.on==='harvest') {
            const crop=here.places.find(p=>(n.item?p.kind===n.item:['grain','herb'].includes(p.kind)) && !now.entities.harvested.includes(p.id));
            if(!crop) return blocked('现场没有可用的作物。'+n.text);
            await walk(p=>distance(p,crop)===1);await interact(crop);
          } else if(n.on==='victory' || n.on==='evade') {
            const promise=map.episode.playContract?.promises.find(p=>p.completionNodeIds.includes(n.id) || p.defer?.nextStepNodeId===n.id);
            const target=promise?.targetRefs[0];
            const enemy=localEncounters(now).find(e=>e.hp && (!target || e.id===target || e.id.endsWith('/'+target)) &&
              (n.on!=='evade' || e.behavior!=='pursue'));
            if(!enemy) return blocked('当前没有可触发这一步的对手。'+n.text);
            const entryRange=n.on==='evade'?range(enemy):1;
            await walk(p=>distance(p,enemy)<=entryRange);
            await until(async()=>{
              const s=await saved(),e=s.encounters.members[enemy.id];
              if(advanced(s) || !e.hp) return true;
              if(s.player.region!==area) {await go(area);return false;}
              const warning=dangerTiles(e);
              if(e.aim && warning.some(tile=>same(tile,s.player))) {
                await walk(p=>!warning.some(tile=>same(tile,p)));
              } else if(n.on==='victory') {
                await clickTile(page,e.x,e.y);
              }
              return false;
            },n.on==='victory'?'击退任务指定的对手':'让预警攻击落空',45000);
          }
        }
      }
    }
    await dismiss();
    const next=await whenState(advanced,'亲手触发本段后果 '+map.name+' / '+n.id);
    if(observation) await context.observeChoice.after(observation,{ref,save:next});
    const resolved=n.choices[next.decisions[map.id][past.length]];
    note('操作作者写入的现场',{name:map.name,node:n.id,trigger:n.on,text:n.text,choices,chosen,
      result:resolved?.outcome,pay:resolved?.pay,gain:resolved?.gain,
      resources:{before:{gold:before.player.gold,...before.player.bag},after:{gold:next.player.gold,...next.player.bag}}});
  }
  if(context.playRoute) return context.playRoute({go,visit,dismiss,playOne,showChoice,reader,director,played});
  async function mixedJourney() {
    await object(river.elder);await btn('我去梯田找粮仓').click();
    const abandoned=await until(async()=>{const j=(await director()).latest;return j?.stage==='running' && j;},'第一份口信开始写');
    await object(river.elder);await (await revealReply(page,'婆婆，我改主意了')).click();
    await btn('我去芦湾找药船').click();await dismiss();note('在作者工作时改走芦湾',{previousJob:abandoned.id});
    const first=await arrival(initial.eventSeq);
    assert.equal((await director()).recent.find(j=>j.id===abandoned.id)?.stage,'superseded');
    await playOne(first,1);
    const second=await arrival(first.seq);
    await visit(second.map.episode.anchor);
    const atSite=await saved(),next=episodeState(second.map.episode,atSite.decisions?.[second.map.id]).node;
    if(next) {
      const selector='[data-act="refuse:'+second.map.id+':'+next.id+'"]';
      await onTopic(second.map.id,second.ref.contentHash,selector);
      await (await revealReply(page,page.locator(selector))).waitFor();
      note('先把这件事放下',{name:second.map.name,person:second.map.episode.anchor});
    }
    await dismiss();assert.deepEqual((await saved()).decisions?.[second.map.id],atSite.decisions?.[second.map.id]);
    await visit(river.elder);await (await revealReply(page,'婆婆，我改主意了')).click();
    const words='我想从林地的旧沟穿过去北驿。能不能让我亲手调双闸的进闸和排闸，水退后踩着石阶，从另一头走上北路？';
    await page.locator('#elder-intent').fill(words);await btn('告诉婆婆').click();await dismiss();
    const intent=(await saved()).intentEvents[river.elder];
    note('当面改约，要一条穿过水渠的路',{eventId:intent,words});
    let previous=second;
    do {
      previous=await arrival(previous.seq);
    } while(!previous.job.deliveredCauseIds?.includes(intent));
    assert.ok(previous.map.mechanic,'亲手调闸的约定须由随包到达的程序兑现');
    await playOne(previous,deliveries.length,words);
    const roads=mechanisms.at(-1).walkedThrough;
    assert.deepEqual(new Set([roads[0],roads[2]]),new Set(['woods','road']));
    assert.ok(deliveries.some(d=>!d.hasSite),'同一页里至少一段旧地方发生了变化');
    assert.ok(new Set(deliveries.map(d=>d.signature.structure)).size>=3);
    if(next && episodeState(second.map.episode,(await saved()).decisions?.[second.map.id]).node?.id===next.id) {
      await visit(second.map.episode.anchor);
      const selector='[data-act="refuse:'+second.map.id+':'+next.id+'"]';
      await onTopic(second.map.id,second.ref.contentHash,selector);await click(selector);await dismiss();
      assert.ok(Object.values((await saved()).experienceLedger ?? {}).some(e=>e.contentHash===second.ref.contentHash && e.state==='declined'));
      note('回到之前的现场，当面谢绝',{name:second.map.name});
    }
  }
  async function waterJourney() {
    if(route==='nursery') {
      await page.keyboard.press('e');await btn('我去梯田找粮仓').click();
      const old=await until(async()=>{const j=(await director()).latest;return j?.stage==='running' && j;},'原来的约定开始写');
      await page.keyboard.press('e');await (await revealReply(page,'婆婆，我改主意了')).click();
      await page.locator('#elder-intent').fill('我想先保住苗圃的药根，去林地问何青能不能借用一小块干地，也想知道谁肯接手。');
      await btn('告诉婆婆').click();await dismiss();
      note('托婆婆改约',{oldJob:old.id});
    } else await seed(river.gate,'mill');
    await visit(route==='mill'?river.miller:river.grower);
    note('在等信时当面拜访',{person:await page.locator('#talk-speaker').innerText(),heard:await page.locator('#talk-lines').innerText()});
    await dismiss();
    const one=await arrival(initial.eventSeq);
    const opening=episodeState(one.map.episode,(await saved()).decisions?.[one.map.id]).node;
    if(opening?.on==='choice') await playOne(one,1);
    else await seed(route==='mill'?river.ruler:river.gate,route==='mill'?'measure':'nursery');
    const two=await arrival(one.seq);
    if(route==='nursery' && (await saved()).waterDay.allocation!=='nursery') await seed(river.gate,'nursery');
    else await seed(route==='mill'?river.freight:river.grower,route==='mill'?'inspect-cargo':'ask-nursery');
    await visit(route==='mill'?river.freight:river.miller);await dismiss();
    const three=await arrival(two.seq);
    if(opening?.on!=='choice') await playOne(one,1);
    await playOne(two,2);await playOne(three,3);
    if((await saved()).waterDay.allocation!==route) await seed(river.gate,route);
    if(route==='nursery') await seed(river.miller,'decline-mill');
    await visit(route==='mill'?river.miller:river.grower);
    note('重访熟人',{person:await page.locator('#talk-speaker').innerText(),heard:await page.locator('#talk-lines').innerText()});
    await dismiss();const state=await saved();
    assert.equal(state.waterDay.allocation,route);
    assert.ok(route==='mill' || state.waterDay.declinedAid.mill);
    assert.ok(new Set(deliveries.map(d=>d.signature.structure)).size===3,'三段应有不同的玩法结构');
  }
  let reopened=false,endState,problem;
  try {
    if(route==='mixed') await mixedJourney();
    else await waterJourney();
    assert.equal(await page.evaluate(()=>performance.timeOrigin),pageTime);
    assert.deepEqual(errors,[]);
    await dismiss();await page.keyboard.press('Escape');await page.locator('dialog[data-view="pause"][open]').waitFor();
    endState=await saved();
    await page.route('**/packages/**',r=>r.abort('internetdisconnected'));
    await page.reload();await enterGame(page);const restored=await saved();
    assert.deepEqual(restored.decisions,endState.decisions);assert.deepEqual(restored.mechanisms,endState.mechanisms);
    assert.deepEqual(restored.activePackages.map(p=>p.contentHash),endState.activePackages.map(p=>p.contentHash));reopened=true;
  } catch(e) {problem=e.message;throw e;}
  finally {
    await director().catch(()=>{});endState??=await saved();
    await mkdir(archive,{recursive:true});await writeFile(path.join(archive,'world.json'),JSON.stringify(endState));
    await writeFile(reportPath,JSON.stringify({mode,route,buildId:initial.buildId,started,ended:Date.now(),world:initial.worldId,
      branch:initial.branchId,viewport:page.viewportSize(),scale:125,played,deliveries,mechanisms,
      jobs:[...jobsSeen.values()].map(({id,stage,model,readyMs,error,deliveryState})=>({id,stage,model,readyMs,error,deliveryState})),
      water:endState.waterDay,decisions:endState.decisions,events:[...events.values()].filter(e=>accepted.has(e.eventId)),
      reopened,problem,errors},null,2));
    if(route==='mixed') {
      const session=await readPlayReport(path.join(temp,'runtime'),{worldId:initial.worldId,branchId:initial.branchId});
      await writeFile(path.join(archive,'会话记录.json'),JSON.stringify(session,null,2));
    }
  }
}
