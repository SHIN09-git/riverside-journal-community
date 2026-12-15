import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir, readFile, writeFile, readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld,routeBetween} from './play-world.mjs';
import {collectPlayerText} from '../src/server/player-text.mjs';
import {walker} from './verify-water-day.mjs';

export async function verifyMechanicPlay(context) {
  const {page,btn,saved,until,whenState,origin,art,mode}=context;
  const start=await saved(), pageId=await page.evaluate(()=>performance.timeOrigin);
  const reader=readPlayWorld(origin), walk=walker(page,saved,whenState,reader.world);
  const resultDir=path.join(art,'mechanic-'+mode+(process.argv.includes('--memory')?(process.argv.includes('--dry')?'-dry':'-drained'):''));
  const url=origin+'/api/journey/director?'+new URLSearchParams({worldId:start.worldId,branchId:start.branchId});
  const words='我想沿井岸去看双闸水渠，亲手调进闸和排闸的开度，看上下游水位随时间变化，走过退水后露出的石阶。';
  await page.keyboard.press('e');
  await page.locator('#elder-intent').fill(words);
  await btn('告诉婆婆').click();
  await walk.dismiss();
  await walk.object('seed/river/ruler');
  await page.locator('[data-act="water:measure"]').click();
  await walk.dismiss();
  const job=await until(async()=>{
    const d=await(await fetch(url)).json(), j=d.recent.find(j=>j.story?.detail===words);
    if (j && ['failed','interrupted','timed_out','capability_gap','budget_exhausted','superseded'].includes(j.stage))
      throw Error('机关创作未交付。'+j.stage+' '+j.error);
    return j?.stage==='published' && j;
  },'作者根据井岸口信制作机关',300000);
  await playInstalledSluice(context,{start,pageId,resultDir,job,words,reopen:true});
}

export async function playInstalledSluice({page,btn,saved,until,whenState,origin,mode,temp,errors},
  {start,pageId,resultDir,job,words,reopen=false,requireThroughRoad=false}) {
  await mkdir(resultDir,{recursive:true});
  const reader=readPlayWorld(origin),walk=walker(page,saved,whenState,reader.world);
  const pack=await reader.load(job.hash), rule=pack.region.mechanic;
  assert.ok(rule,'这次明确约定的双闸应由运行中的新程序实现。');
  const jobDir=path.join(temp,'runtime','journeys',job.id), disk=JSON.parse(await readFile(path.join(jobDir,'state.json'),'utf8'));
  const draftText=JSON.parse(await readFile(path.join(jobDir,'player-text-1.json'),'utf8'));
  for(const field of ['name','arrival','passage','device.name','device.text','controls[0].label','controls[1].label'])
    assert.ok(draftText.some(line=>line.path===field && line.text),field);
  const proof=JSON.parse(await readFile(path.join(jobDir,'mechanic-proof.json'),'utf8'));
  const candidate=pack.descriptor.manifest.candidate;
  const cause=disk.request.activity.causalEvents.find(e=>words ? e.kind==='intent_expressed' && e.payload.words===words :
    candidate.causeEventIds.includes(e.eventId));
  assert.ok(cause && candidate.causeEventIds.includes(cause.eventId));
  assert.equal(candidate.provenance.mode,mode==='mock'?'mock':'generated-code');
  assert.equal(proof.contentHash,job.hash);
  const payload=origin+'/packages/'+job.hash+'/';
  const getText=async name=>{const response=await fetch(payload+name);assert.ok(response.ok);return response.text();};
  const cases=JSON.parse(await getText('cases/operation.json'));
  for(const [name,file] of [[rule.sourceEntry,'authored.ts.txt'],[pack.descriptor.compiledRuleEntry,'compiled.js.txt']])
    await writeFile(path.join(resultDir,file),await getText(name));
  const archive=path.join(resultDir,'package',job.hash);
  for(const file of ['descriptor.json',...pack.descriptor.payloadFiles.map(f=>f.path)]) {
    const bytes=await(await fetch(payload+file)).arrayBuffer(),dest=path.join(archive,file);
    await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,new Uint8Array(bytes));
  }
  const {verifyMechanic}=await import('../src/server/verify-mechanic.mjs');
  const levels=JSON.stringify([cases.upper,cases.lower].map(key=>rule.stateSchema.find(f=>f.key===key)));
  const noOp='const RiverProgram={evaluate(i){return {nextState:i.state,commands:[],ui:{status:"原状",trend:"持平",risk:"沿岸",meters:'+
    levels+'.map(f=>({...f,label:f.key,value:i.state[f.key]}))}}}};';
  let controlError;
  try {await verifyMechanic(rule,noOp,cases);} catch(error) {controlError=error.message;}
  assert.ok(controlError && !/仪表|运算异常/.test(controlError),'保持原状态应失去水位或通路结果');
  const assets=new URL('../build/assets/',import.meta.url), code=Buffer.from(pack.ruleCode),baseScripts={};
  for(const file of (await readdir(assets)).filter(f=>f.endsWith('.js'))) {
    const bytes=await readFile(new URL(file,assets));
    assert.equal(bytes.includes(code),false);
    baseScripts[file]=createHash('sha256').update(bytes).digest('hex');
  }
  await writeFile(path.join(resultDir,'validation.json'),JSON.stringify({descriptor:pack.descriptor,cases,proof},null,2));
  // Walk to a genuine safe point if the letter arrived while standing in the field.
  if(!(await saved()).activePackages.some(p=>p.contentHash===job.hash)) {
    await page.keyboard.press('e'); await walk.dismiss();
  }
  await until(async()=>(await saved()).activePackages.some(p=>p.contentHash===job.hash),'地图接入',22000);
  const s=await saved(), {catalog}=await reader.world(s);
  const map=pack.region.id,through=pack.region.episode.route;
  if(requireThroughRoad) assert.ok(through,'口信约定穿过水渠，应从两处旧路口接入');
  const roads=Object.values(catalog.connections).filter(c=>c.sourceHash===job.hash && c.mode==='walk' && c.open);
  const from=through && roads.flatMap(c=>c.ends).find(p=>p.id===through.from);
  const to=through && roads.flatMap(c=>c.ends).find(p=>p.id===through.to);
  if(through) assert.ok(from && to && from.region!==to.region);
  async function travel(link) {
    if(link.place) {
      await walk.object(link.place.id);
      const passage=page.locator('[data-act="passage:'+link.to+'"]');
      if(!await passage.count()) {
        const hash=s.activePackages.find(p=>p.regionId===link.to)?.contentHash;
        await (await revealReply(page,page.locator('[data-act^="topic:entrance|'+hash+'|"],[data-act^="topic:choice|'+hash+'|"]').first())).click();
      }
      await (await revealReply(page,passage)).click();
    }
    else await page.locator('[data-exit][data-tile="'+link.tile.x+','+link.tile.y+'"]').click();
    await whenState(s=>s.player.region===link.to,'走进'+catalog.get(link.to).name);
    await page.waitForFunction(name=>document.querySelector('#phaser canvas')?.getAttribute('aria-label')?.startsWith(name+'游戏地图'),catalog.get(link.to).name);
  }
  const route=routeBetween(catalog,s.player.region,from?.region ?? map);
  assert.ok(route,'实际地图有通向新机关的入口');
  for(const link of route) await travel(link);
  if(from) await travel({to:map,tile:from.tile});
  if(from && to) {
    await page.keyboard.press('m');
    await page.locator('[data-atlas="world"]').click();
    await page.locator('[data-atlas="fit"]').click();
    await page.locator('[data-act="map-node:'+map+'"]').click();
    const details=page.locator('.atlas-detail details');
    await details.locator('summary').click();
    const links=details.locator('li');
    for(const end of [from,to]) assert.ok((await links.allTextContents()).includes(catalog.get(end.region).name));
    await page.screenshot({path:path.join(resultDir,'两端步道.png')});
    await walk.dismiss();
  }
  const module=s=>s.mechanisms[rule.moduleId], states=[], displayed=[];
  const checkMemory=process.argv.includes('--memory'),dry=checkMemory && process.argv.includes('--dry'),memory=[];
  async function observationAt(stage) {
    const state=await saved(),target=path.join(temp,'runtime','observations',state.worldId,state.branchId,'latest.json');
    const snapshot=await until(async()=>{
      const v=JSON.parse(await readFile(target,'utf8'));return v.snapshotEventSeq>=state.eventSeq && v;
    },'作者收到'+stage+'的现场事实');
    const row={stage,region:state.player.region,passed:Object.values(module(state).crossed ?? {}),lastAdjustment:module(state).lastAdjustment,
      completed:snapshot.worldSummary.resolvedHashes?.includes(job.hash) ?? false,
      experience:snapshot.worldSummary.experiences?.filter(e=>e.contentHash===job.hash),
      lastAction:snapshot.installedPlay?.find(p=>p.hash===job.hash)?.lastAction};
    memory.push(row);
    return row;
  }
  if(checkMemory) {
    const entered=await observationAt('刚进石渠');
    assert.deepEqual(entered.passed,[]);
    assert.equal(entered.completed,false,'到渠边看见绞盘，不能当成已经调闸过渠');
    assert.ok(entered.experience.some(e=>e.state==='encountered'));
    assert.ok(!entered.lastAction);
  }
  async function gate(key,value) {
    await walk.object(rule.objectId);
    await page.locator('#gate-'+key).fill(String(value));
    const previous=module(await saved());
    await page.locator('[data-act="gate-preview:'+key+'"]').click();
    await btn('扳到这个开度').waitFor();
    assert.match(await page.locator('#dialog-body').innerText(),new RegExp('调至 '+value+' 档'));
    const preview=page.getByLabel('机关水尺');
    const previewStatus=await preview.locator('p').first().innerText();
    assert.ok(previewStatus.trim());
    if (!states.length) await page.screenshot({path:path.join(resultDir,'调闸预览.png')});
    assert.deepEqual(module(await saved()).receipts,previous.receipts);
    await btn('扳到这个开度').click();
    await page.locator('dialog').waitFor({state:'hidden'});
    const m=module(await saved());
    assert.equal(Object.keys(m.receipts).length,Object.keys(previous.receipts).length+1);
    const added=Object.entries(m.receipts).find(([id])=>!Object.hasOwn(previous.receipts,id))?.[1];
    assert.deepEqual(added?.action,{kind:'interact',targetId:key,value});
    states.push({operation:key,value,tick:m.lastAppliedGameTick,state:m.state,land:m.land,revision:m.revision});
    if(m.ui) assert.equal(previewStatus,m.ui.status);
  }
  const g=rule.land.find(g=>g.id===cases.crossing);
  async function outcome(what,expected) {
    const state=await until(async()=>{
      const s=await saved(),m=module(s);
      assert.ok(!m.suspended,m.suspended);
      return (m.land[g.id] ?? g.initial)===expected && m.ui && m.lastAppliedGameTick>states.at(-1).tick && s;
    },'等水位实际改变脚下石阶 '+what,160000);
    const w=await reader.world(state), m=module(state);
    assert.equal(w.catalog.walkable(pack.region.id,g),expected!=='w');
    const water=page.getByLabel('现场水尺');
    await water.waitFor();
    const shown=await water.textContent();
    const fields=collectPlayerText({ui:m.ui});
    assert.equal(fields.length,3+m.ui.meters.length);
    assert.ok(fields.every(field=>field.text.trim()));
    for(const field of fields.filter(field=>field.path!=='ui.status')) assert.ok(shown.includes(field.text),field.path);
    displayed.push({sequence:what,shown,fields});
    states.push({sequence:what,tick:m.lastAppliedGameTick,state:m.state,land:m.land,ui:m.ui,walkable:expected!=='w'});
    await page.screenshot({path:path.join(resultDir,what+'.png')});
  }
  if(dry) {
    assert.ok((await reader.world(await saved())).catalog.walkable(map,g));
    const atRest=await observationAt('踏脚处本来就能走');
    assert.ok(!atRest.lastAdjustment && !atRest.completed && !atRest.lastAction);
  } else {
    await gate(cases.inlet,4);await gate(cases.outlet,0);
    await outcome('蓄水',proof.independent.filled.view.land[g.id]);
    if(checkMemory) {
      const working=await observationAt('在岸上蓄水');
      assert.equal(working.completed,false);assert.deepEqual(working.passed,[]);
      assert.equal(working.lastAction.state,'engaged');assert.equal(working.lastAction.eventId,working.lastAdjustment);
    }
    await gate(cases.inlet,0);await gate(cases.outlet,4);
    await outcome('排水',proof.independent.drained.view.land[g.id]);
    if(checkMemory) {
      const exposed=await observationAt('石阶已露出，旅人仍在岸上');
      assert.equal(exposed.completed,false);assert.deepEqual(exposed.passed,[]);
    }
  }
  assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
  const last=states.at(-1);
  if(dry || last.walkable) {
    await walk.walk(p=>p.x>=g.x && p.x<g.x+g.w && p.y>=g.y && p.y<g.y+g.h);
    assert.ok(module(await saved()).crossed?.[g.id]);
  }
  if(to) {
    const exit=catalog.get(map).exits.find(e=>e.to===to.region && e.connectionId===roads.find(c=>c.ends.some(p=>p.id===to.id))?.id);
    assert.ok(exit);
    await travel({to:to.region,tile:exit});
  }
  const actions={mode,buildId:start.buildId,worldId:start.worldId,branchId:start.branchId,
    viewport:page.viewportSize(),jobId:job.id,hash:job.hash,codeHash:proof.codeHash,cause,words,model:job.model,states,displayed,
    crossing:module(await saved()).crossed?.[g.id],walkedThrough:from && to?[from.region,map,to.region]:null,
    samePageBeforeReload:await page.evaluate(()=>performance.timeOrigin)===pageId,controlError,baseScripts};
  assert.ok(actions.samePageBeforeReload);
  if(checkMemory) {
    const crossed=await observationAt('亲脚踏上石阶'),eventId=crossed.passed[0];
    const {readPlayReport}=await import('../scripts/play-report.mjs');
    assert.ok(crossed.completed && eventId);assert.equal(crossed.lastAction.eventId,eventId);
    const target={worldId:start.worldId,branchId:start.branchId},root=path.join(temp,'runtime');
    const recent=async()=>(await (await fetch(origin+'/api/journey/director?'+new URLSearchParams(target))).json()).recent;
    const title=dry?'北驿的过渠路签':'石渠的下一班';
    const follow=await until(async()=>(await recent()).find(j=>j.name===title && j.stage==='published' && j.deliveredCauseIds?.includes(eventId)),
      '作者循着这次过渠的实际经过写来后续',22000);
    await whenState(s=>s.activePackages.some(p=>p.contentHash===follow.hash),'过渠的后续进入当前进度');
    const next=await reader.load(follow.hash);
    assert.ok(next.descriptor.manifest.candidate.requiredPackageHashes.includes(job.hash));
    const written=JSON.parse(await readFile(path.join(root,'journeys',follow.id,'state.json'),'utf8'));
    const act=written.request.activity.causalEvents.find(e=>e.eventId===eventId);
    assert.equal(act.kind,'mechanism_crossed');
    const remembered=written.request.recentPlay.find(p=>p.lastAction?.eventId===eventId);
    assert.ok(remembered);assert.equal(remembered.lastAction.state,'resolved');
    assert.equal(!!crossed.lastAdjustment,!dry);
    if(!dry) assert.ok(next.region.causeEventIds.includes(crossed.lastAdjustment));
    const visit=async id=>{
      const state=await saved(),world=await reader.world(state),links=routeBetween(world.catalog,state.player.region,id);
      assert.ok(links);for(const link of links) await travel(link);
    };
    await visit('town');await walk.object('seed/town/elder');
    await (await revealReply(page,'婆婆，上次托您打听的事有消息吗？')).click();await btn('聊点别的').waitFor();
    await page.locator('#talk-lines').filter({hasText:title}).waitFor();
    const reply=await page.locator('#talk-lines').innerText();await page.screenshot({path:path.join(resultDir,'井边问过渠.png')});
    await walk.dismiss();
    const label=dry?'把落脚处画在货签上':'在绞盘处调排闸交班',guide=next.region.id.replace(/scene$/,'keeper');
    if(dry) {
      assert.equal(next.region.episode.moments[0].on,'choice');
      await visit('road');await walk.object('seed/road/freight');
      await (await revealReply(page,label)).click();await walk.dismiss();
      await walk.object('seed/road/freight');await page.getByText('货签上用炭条圈出了石阶的落脚处。',{exact:true}).waitFor();
    } else {
      assert.equal(next.region.episode.moments[0].at,rule.objectId+'#adjust/'+cases.outlet);
      await visit(map);await gate(cases.outlet,3);
      await walk.object(guide);await page.getByText('刚才那一档我看清了。下一拨背篓人过来，我在这里看水。',{exact:true}).waitFor();
    }
    const chosen=await whenState(s=>s.decisions?.[next.region.id]?.length,'玩家实际办完后续');
    if(!dry) assert.equal(chosen.visitors[guide].region,map);
    await page.screenshot({path:path.join(resultDir,'过渠之后.png')});await walk.dismiss();
    const report=await until(async()=>{
      const r=await readPlayReport(root,target),first=r.jobs.find(j=>j.hash===job.hash),after=r.jobs.find(j=>j.hash===follow.hash);
      const heard=r.inquiries.find(i=>i.person==='seed/town/elder' && i.answeredBy===follow.hash && i.heardAt);
      return first && after?.outcomes.length && heard && {first,after,heard};
    },'原来那句口信接到过渠后玩家所办的事');
    assert.equal(report.after.trigger.id,eventId);
    assert.deepEqual(report.first.outcomes.map(o=>o.kind),dry?['mechanism_crossed']:
      ['mechanism_adjusted','mechanism_adjusted','mechanism_adjusted','mechanism_crossed','mechanism_adjusted']);
    assert.equal(await page.evaluate(()=>performance.timeOrigin),pageId);
    actions.followup={name:next.region.name,hash:follow.hash,source:next.descriptor.manifest.candidate.provenance.mode,
      causes:next.region.causeEventIds,lastAction:remembered.lastAction,question:report.heard,reply,choice:label,decision:chosen.decisions[next.region.id],
      guideRegion:chosen.visitors?.[guide]?.region,mechanicOutcomes:report.first.outcomes,trigger:report.after.trigger};
    actions.memory=memory;
  }
  if(!reopen) {
    await writeFile(path.join(resultDir,'play.json'),JSON.stringify(actions,null,2));
    return actions;
  }
  await page.keyboard.press('Escape');
  await page.locator('dialog[data-view="pause"][open]').waitFor();
  await page.waitForTimeout(170);
  const frozen=await saved();
  await page.waitForTimeout(1250);
  assert.equal((await saved()).gameTick,frozen.gameTick);
  const cached=await page.evaluate(async url=>!!(await (await caches.open('riverside-packages-v1@'+document.documentElement.dataset.installation)).match(url)),payload+'descriptor.json');
  assert.ok(cached);
  let downloads=0;
  await page.goto('about:blank');await delay(2100);
  await page.route('**/api/packages?*',r=>r.abort('internetdisconnected'));
  await page.route('**/packages/**',r=>{downloads++;return r.abort();});
  await page.goto(origin);await enterGame(page);
  const after=await saved();
  assert.equal(module(after).codeHash,proof.codeHash); assert.deepEqual(module(after),module(frozen));
  assert.deepEqual(after.activePackages,frozen.activePackages);assert.deepEqual(after.decisions,frozen.decisions);
  assert.deepEqual(after.experienceLedger,frozen.experienceLedger);assert.deepEqual(after.visitors,frozen.visitors);
  assert.equal(downloads,0);assert.deepEqual(errors,[]);
  await writeFile(path.join(resultDir,'play.json'),JSON.stringify({...actions,
    reloadFromCache:true,gameTickBeforeReload:frozen.gameTick,gameTickAfterReload:after.gameTick,finalModule:module(after),
    errors},null,2));
  console.log('同页接入 '+pack.region.name+(dry?'，在现成的石阶上过渠':'，实操两组闸位')+'，读档保留相同程序与通路。'+mode+' '+job.hash);
}
