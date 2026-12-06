import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {sampleRuinedPost} from '../content/authoring/sample-ruined-post.mjs';
import {white} from '../src/contracts/whitebriar.ts';
import {writeEpisode} from '../src/server/episode-author.mjs';
import {authorWorld} from '../src/world/episodes.ts';
import {revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {kitPreview} from './fixtures/scene-kit-preview.mjs';

const exec=promisify(execFile),cli=fileURLToPath(new URL('../scripts/content-cli.mjs',import.meta.url));

export async function verifySceneKits({page,saved,whenState,origin,art,temp,buildId,health,errors}) {
  const env={...process.env,RIVERSIDE_RUNTIME_DIR:path.join(temp,'runtime'),RIVERSIDE_PORT:new URL(origin).port};
  const content=(...args)=>exec(process.execPath,['--import','tsx',cli,...args],{env,windowsHide:true})
    .then(({stdout})=>stdout.trim());
  const reader=readPlayWorld(origin),{walk,object,dismiss}=walker(page,saved,whenState,reader.world);
  const record={status:'failed',buildId,authorRuntimeRevision:health.authorRuntimeRevision,operator:'automated_browser',
    authorKind:'fixed_fixture',externalModelCalls:0,humanPlaySeconds:null,humanListening:'not_observed',
    injectedCheckpoint:'断旗关已打通，玩家通过正常入口进入每个独立发布的组合包。',scenes:[]};
  const act=command=>page.locator('[data-act="'+command+'"]');
  const reply=async command=>(await revealReply(page,act(command))).click();

  async function enter(region) {
    await object(region.episode.anchor);
    if(!await act('passage:'+region.id).count())
      await (await revealReply(page,page.locator('[data-act^="topic:entrance|'+region.contentHash+'|"]').first())).click();
    await reply('passage:'+region.id);
    await whenState(s=>s.player.region===region.id,'实际走进'+region.name);
    await dismiss();
  }
  async function outside(region) {
    const world=await reader.world(await saved()),exit=world.catalog.get(region.id).exits.find(e=>e.to===white.pass);
    assert.equal(exit?.direction,'down');
    await walk(p=>p.x===exit.x && p.y===exit.y-1);
    await page.keyboard.down('ArrowDown');
    try {await whenState(s=>s.player.region===white.pass,'走回断旗关');}
    finally {await page.keyboard.up('ArrowDown');}
  }
  async function observe(ms) {
    const expected=[...ms].sort((a,b)=>a-b);
    await page.waitForFunction(expected=>{
      const loops=window.riversideSoundProbe.activeLoops();
      return loops.length===expected.length && loops.every(loop=>expected.includes(loop.ms) && loop.connected && loop.rms>0);
    },expected);
    await page.waitForTimeout(600);
    return page.evaluate(()=>({loops:window.riversideSoundProbe.activeLoops(),outputRms:window.riversideSoundProbe.level(),
      focused:document.hasFocus(),visible:!document.hidden}));
  }
  const scenes=[
    {label:'roadside-station',anchor:white.inscription,goal:'去路边驿站歇脚，问守驿人路牌在哪。',expected:[4800],
      make:request=>kitPreview(request,'kit/roadside-station/v1','oak-crossroads'),interaction:'host'},
    {label:'inn-courtyard',anchor:white.seal,goal:'去旅店庭院听一首乐队曲子。',expected:[3700,4800,7520],
      make:request=>kitPreview(request,'kit/inn-courtyard/v1','lantern-court'),interaction:'stage'},
    {label:'ruined-post',anchor:white.rowan,goal:'去桦林旧哨所，救出被困的送信人。',expected:[3200,4800],
      make:sampleRuinedPost,interaction:'distress'}
  ];
  try {
    for(const [number,spec] of scenes.entries()) {
      const world=await reader.world(await saved()),{worldId,branchId}=world.state;
      const request={target:{worldId,branchId},story:{origin:white.pass,detail:spec.goal},
        activity:{world:authorWorld(world.state,world.catalog),clues:[{kind:'quest',text:spec.goal}]}};
      const draft=spec.make(request);
      draft.episode.anchor=spec.anchor;
      const source=path.join(temp,spec.label),prefix='river/event-c0960'+(number+1);
      const play=await writeEpisode(source,draft,request,prefix);
      const offer=JSON.parse(await content('publish',await content('pack',source)));
      const {region,descriptor}=await reader.load(offer.contentHash);
      await whenState(s=>s.activePackages.some(ref=>ref.contentHash===offer.contentHash),'组合接入'+region.name);
      await enter(region);
      const before=await observe(spec.expected);
      const screenshot=spec.label+'.png';
      await page.screenshot({path:path.join(art,screenshot)});
      const actualSite=region.episode.site,{soundscape,...handwritten}=actualSite;
      const compiledLayoutBytes=Buffer.byteLength(JSON.stringify(handwritten));
      const data={label:spec.label,name:region.name,hash:offer.contentHash,screenshot,soundscape,fieldSound:before,
        layout:{...play.sceneKit,compiledLayoutBytes,deltaBytes:compiledLayoutBytes-play.sceneKit.layoutBytes,
          note:'同一场地的简化稿与展开后场地字段序列化对照。'},
        delivery:play.delivery,assetPins:descriptor.manifest.presentationDependencies.assets};
      record.scenes.push(data);
      await object(prefix+'/'+spec.interaction);
      const node=region.episode.moments[0];
      const key='event:'+region.id+':'+node.id+':0:'+region.contentHash;
      if(!await act(key).count()) {
        const trigger=page.locator('[data-act^="topic:"]').filter({visible:true});
        if(await trigger.count()===1) await trigger.first().click();
      }
      if(spec.label==='inn-courtyard') {
        const spoken=await observe(spec.expected);
        const volume=(sample,ms)=>sample.loops.find(loop=>loop.ms===ms).gain;
        assert.ok(volume(spoken,7520)<volume(before,7520)*.7);
        data.conversationSound=spoken;
      }
      await reply(key);
      await whenState(s=>s.decisions?.[region.id]?.[0]===0,'现场选择保存');
      await dismiss();
      if(spec.label==='inn-courtyard') {
        data.afterPerformanceSound=await observe([3700,4800]);
        const stage=(await reader.world(await saved())).catalog.locate(prefix+'/stage').place;
        assert.equal(stage.fixture.state,'resting');
      }
      await outside(region);
      data.returnedTo=white.pass;
    }
    assert.deepEqual(errors,[]);
    record.status='passed';
    console.log('三套组合接入、实机声景与返回验证通过。');
  } catch(error) {
    record.failure=String(error);
    await page.screenshot({path:path.join(art,'failed.png')}).catch(()=>{});
    throw error;
  } finally {
    record.pageErrors=errors;
    await writeFile(path.join(art,'scene-kits.json'),JSON.stringify(record,null,2)+'\n');
  }
}
