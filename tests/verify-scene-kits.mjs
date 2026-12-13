import {reelDurationMs} from '../src/client/market-music.ts';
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
import {enterGame,revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';
import {handworkTrips,checkHandwork} from './verify-handwork.mjs';
import {kitPreview} from './fixtures/scene-kit-preview.mjs';
import {landscapes} from './fixtures/landscape-previews.mjs';
import {foxTrip} from '../src/contracts/encounter.ts';
import {lanternFoxDraft,trialDrafts,trialTrips} from '../content/authoring/sample-playbooks.mjs';
import {parseDestinationDraft} from '../src/server/journey-agent.mjs';
import {inspectGrid} from './pixel-grid.mjs';
import {followFish} from './verify-sketch.mjs';
import {verifyStars} from './verify-stars.mjs';
import {playLights} from './river-lights-trip.mjs';
import {previewTrial,nextTrialSeed} from '../src/contracts/field-trial.ts';
import {landscapeFor,tradeAt} from '../src/contracts/landscape.ts';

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
  async function roundTrip(region) {
    const before=await saved();
    const follow=async dest=>{
      await dismiss();
      await page.keyboard.press('m');
      await page.locator('[data-atlas="world"]').click();
      await act('map-node:'+dest).click();
      await act('atlas-old-road').click();
      await page.locator('dialog[open]').waitFor({state:'hidden'});
    };
    await follow(white.village);
    await whenState(s=>s.player.x!==before.player.x||s.player.y!==before.player.y,'开始沿旧路走');
    await page.keyboard.press('Escape');
    await page.locator('dialog[open]').waitFor();
    await page.waitForTimeout(450);
    const stopped=await saved();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(650);
    assert.deepEqual((await saved()).player,stopped.player,'按下 Esc 中断后不能再接管行走');
    for(const dest of [white.village,region.id]){
      await follow(dest);
      const after=await whenState(s=>s.player.region===dest,'沿已走过的路抵达 '+dest);
      for(const key of ['decisions','chapters','experienceLedger']) assert.deepEqual(after[key],before[key]);
      for(const key of ['bag','hp','gold']) assert.deepEqual(after.player[key],dest!==white.village&&key==='hp'?6:before.player[key]);
      if(dest===white.village){
        await object(white.mara);
        await reply('box:open');
        const first=await saved();
        await page.locator('.box-copy').filter({hasText:region.name}).waitFor();
        const theme=async name=>page.waitForFunction(name=>{
          const playing=window.riversideSoundProbe.playingThemes();
          return name?playing.length===1&&playing[0].url.includes(name)&&playing[0].position>0:playing.length===0;
        },name,{timeout:5500});
        await theme('mill-turns');
        await reply('box:next');await theme(record.scenes.at(-2)?.theme??'at-the-gate');
        await reply('box:listen');await theme('');
        await reply('box:prev');await reply('box:listen');await theme('mill-turns');
        for(const note of '451234531') await page.keyboard.press('Digit'+note);
        assert.equal(await page.locator('.box-strip').textContent(),'51234531');
        await reply('box:play');
        await page.locator('.box-strip .lit').waitFor();
        await page.screenshot({path:path.join(art,'inn-music-box.png')});
        await page.keyboard.press('Escape');
        await act('box:open').waitFor({state:'attached'});
        assert.equal((await saved()).eventSeq,first.eventSeq);
        await reply('inn:enter');
        await theme('wait-by-the-fire');
        const hearth=page.locator('#dialog[data-view="fireside"]');
        await hearth.locator('[data-act="inn:tale-0"]').filter({hasText:region.name}).waitFor();
        await page.screenshot({path:path.join(art,'fireside-choices.png')});
        await page.keyboard.press('Digit1');
        await hearth.locator('.hearth-talk').filter({hasText:region.name}).waitFor();
        assert.equal(await hearth.locator('.hearth-talk b').first().innerText(),'手记');
        await page.keyboard.press('Escape');
        await act('inn:enter').waitFor({state:'attached'});
        assert.equal((await saved()).eventSeq,first.eventSeq,'没有留宿时不结算');
        await reply('inn:enter');
        await act('inn:tale-1').click();
        await act('inn:choose').click();
        await act('inn:tale-0').click();
        await theme('wait-by-the-fire');
        await page.screenshot({path:path.join(art,'fireside-tale.png')});
        await act('inn:rest').click();
        const morning=await whenState(s=>s.whitebriar.hearth?.night===first.facts.rests+1,'挂起旅店小旗');
        assert.equal(morning.player.hp,6);
        assert.equal(morning.player.gold,first.player.gold);
        assert.equal(morning.eventSeq,first.eventSeq+1);
        await page.locator('dialog[open]').waitFor({state:'hidden'});
        await page.waitForTimeout(650);
        await page.screenshot({path:path.join(art,'pennant.png')});
        await page.reload();await enterGame(page);await page.bringToFront();
        assert.deepEqual((await saved()).whitebriar.hearth,morning.whitebriar.hearth);
        await page.screenshot({path:path.join(art,'pennant-after-reload.png')});
        await page.keyboard.press('ArrowDown');
        await page.waitForFunction(()=>window.riversideSoundProbe.playingThemes()
          .some(m=>m.url.includes('bridge-morning')||m.url==='/api/music/village'));
        await page.keyboard.press('i');
        await act('wear:wheat').click();
        await whenState(s=>s.whitebriar.wornPin==='wheat','麦穗扣入档');
        await page.locator('.travel-item.equipped').filter({hasText:'麦穗扣'}).waitFor();
        await page.screenshot({path:path.join(art,'travel-bag.png')});
        await act('wear:wheat').click();
        await whenState(s=>!s.whitebriar.wornPin,'收好麦穗扣');
        await page.keyboard.press('Escape');
        await object(white.wagon);await reply('supply-cart');
        await act('trade-grain').waitFor();
        await page.screenshot({path:path.join(art,'supply-cart.png')});
        await dismiss();
      }
    }
    return {via:white.pass,to:white.village,back:region.id,interrupt:true,musicBox:true,storyAtInn:true};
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
  if(process.argv.includes('--sky')){
    try{
      const home=process.argv.includes('--home');
      if(home){
        await page.keyboard.press('m');await page.locator('[data-atlas="world"]').click();
        await act('map-node:'+white.village).click();await act('atlas-old-road').click();
        await whenState(s=>s.player.region===white.village,'回村学观星');
      }
      record.stars=await verifyStars({page,reader,saved,until:whenState,dismiss,
        entrance:home?async()=>{await object(white.mara);await reply('sky:page');}:undefined,shot:name=>page.screenshot({path:path.join(art,name+'.png')})});
      assert.deepEqual(errors,[]);
      record.status='passed';
    }finally{await writeFile(path.join(art,'stars.json'),JSON.stringify(record,null,2));}
    return;
  }
  const playbooks=process.argv.includes('--playbooks');
  const hands=process.argv.includes('--handwork');
  const habitats=hands || process.argv.includes('--landscapes');
  const trace=process.argv.includes('--afterimage'),stageTest=process.argv.includes('--theatre');
  const scenes=hands?handworkTrips:stageTest ? [{label:'theatre',anchor:white.seal,goal:'去水上剧团排练木鸟敲窗的哑剧。',make(request){
    const d=kitPreview(request,'kit/inn-courtyard/v1','west-stage');
    d.name='白帆港的水上剧团';
    d.episode.site.people.push({slot:'score',role:'sign',id:'window',name:'戏台空窗框',text:'窗下有一根木轨。',persona:null,fixture:null});
    d.episode.moments[0].id='curtain';
    const cue=(id,label,next)=>({id,at:'local/window',on:'choice',tile:null,reading:null,text:'替木鸟叩响暗号。',
      choices:[{label,outcome:'台下有人回了三声。',action:{kind:'decision'},pay:null,gain:null,land:null,open:false,visitor:null,witness:null,next}]});
    d.episode.moments.unshift(cue('first','背过手敲窗：笃，笃笃','track'),
      cue('track','用指节在木轨上敲出两快一慢的三声','curtain'));
    return d;
  }}] : process.argv.includes('--fox') ? [{label:'foxfire',anchor:white.gate,goal:foxTrip,
    make:request=>parseDestinationDraft(request,{proposal:{kind:'episode',causes:[request.activity.clues[0].eventId],reads:[],content:lanternFoxDraft}})
  }] : trace ? [{label:'afterimage',anchor:white.inscription,goal:'去旧港调查苇壳蟹留下的泥印。',make(request){
    const d=kitPreview(request,'kit/river-town/v1','tide-lanterns');
    d.name='星灯旧港';d.episode.site.encounters=[{slot:'watch',id:'claw',name:'苇壳蟹',behavior:'mark',loot:'herb'}];
    const first=d.episode.moments[0];
    first.text='船底漏了一道光，那只蟹到底打哪儿来？';
    Object.assign(first.choices[0],{label:'我看看',outcome:'先赶走那只蟹。',next:'clear'});
    const mark=(id,on,text,outcome,next)=>({id,on,at:'site',tile:null,text,choices:[
      {label:text,outcome,next,pay:null,gain:null,open:false,land:null,witness:null,visitor:null}]});
    d.episode.moments.push(mark('clear','victory','赶走苇壳蟹。','它在石板上留下了泥印。','dodge'),
      mark('dodge','evade','绕开溅起的泥。','泥印里那粒发亮的东西，是一块船钉。',null));
    return d;
  }}] : habitats ? landscapes.filter(({label},i)=>process.argv.includes('--oasis')?label==='star-oasis':!process.argv.includes('--seasons')||i>=4) : playbooks ? Object.keys(trialTrips).filter(label=>
    process.argv.includes('--inn') ? label==='millrace' :
    process.argv.includes('--clockwork') ? label==='clockwork' :
    process.argv.includes('--patrol') ? label==='patrol' :
    !process.argv.includes('--outdoors') || !['balance','echo','beacon'].includes(label)).map(label=>({
    label,anchor:({balance:white.inscription,echo:white.seal,beacon:white.rowan,clockwork:white.watchSignals,
      millrace:white.passSignal,boatman:white.passCrank,quarry:white.bellRope,tracks:white.gate,patrol:white.passScreen})[label],goal:trialTrips[label],
    make:request=>parseDestinationDraft(request,{proposal:{kind:'episode',causes:[request.activity.clues[0].eventId],reads:[],content:trialDrafts[label]}})
  })) : [
    {label:'roadside-station',anchor:white.inscription,goal:'去路边驿站歇脚，问守驿人路牌在哪。',expected:[4800],
      make:request=>kitPreview(request,'kit/roadside-station/v1','oak-crossroads'),interaction:'host'},
    {label:'inn-courtyard',anchor:white.seal,goal:'去旅店庭院听一首乐队曲子。',expected:[3700,4800,reelDurationMs],
      make:request=>kitPreview(request,'kit/inn-courtyard/v1','lantern-court'),interaction:'stage'},
    {label:'ruined-post',anchor:white.rowan,goal:'去桦林旧哨所，救出被困的送信人。',expected:[3200,4800],
      make:sampleRuinedPost,interaction:'distress'}
  ];
  try {
    for(const [number,spec] of scenes.entries()) {
      const world=await reader.world(await saved()),{worldId,branchId}=world.state;
      const request={target:{worldId,branchId},story:{origin:white.pass,detail:spec.goal},
        activity:{world:authorWorld(world.state,world.catalog),clues:[{kind:'quest',text:spec.goal}]}};
      if(playbooks) {
        const eventId=branchId+':1';
        request.journey={kind:'chapter',goal:spec.goal,anchorId:spec.anchor,sourceRegion:white.pass,intentEventId:eventId};
        request.activity.clues[0].eventId=eventId;
        request.activity.causalEvents=[{eventId,kind:'intent_expressed',text:spec.goal}];
        request.planningFacts={capabilities:['choice-actions/v1']};
        request.deliveryScope='complete_scene';
      }
      const draft=spec.make(request);
      draft.episode.anchor=spec.anchor;
      const source=path.join(temp,spec.label),prefix='river/event-c0960'+(number+1);
      const play=await writeEpisode(source,draft,request,prefix);
      const offer=JSON.parse(await content('publish',await content('pack',source)));
      const {region,descriptor}=await reader.load(offer.contentHash);
      await whenState(s=>s.activePackages.some(ref=>ref.contentHash===offer.contentHash),'组合接入'+region.name);
      await enter(region);
      if(stageTest) {
        const go=async node=>reply('event:'+region.id+':'+node+':0:'+region.contentHash);
        const score=page.locator('.window-music'),ready=()=>score.getByText('轮到你了。').waitFor();
        const checks=async n=>whenState(s=>(s.decisions?.[region.id]?.length??0)===n,'记录第 '+n+' 次动作');
        const tap=()=>page.keyboard.press('Space');
        await page.waitForTimeout(420);
        const grid=await inspectGrid(page,art,spec.label);
        await object(prefix+'/window');await go('first');await ready();
        await tap();await act('beats:back').click();await checks(0);
        await go('first');await ready();
        await tap();await page.waitForTimeout(140);await tap();await page.waitForTimeout(670);await tap();
        await score.getByText(/重试/).waitFor();await checks(0);
        await act('beats:listen').click();await ready();
        await tap();await page.waitForTimeout(910);await score.locator('canvas').click();await page.waitForTimeout(180);await tap();
        await score.getByText(/三声刚好/).waitFor();await checks(0);
        await page.screenshot({path:path.join(art,'三声回响.png')});
        await page.locator('button[data-act="beats:tap"]').click();await checks(1);await dismiss();
        await page.reload();await enterGame(page);await page.bringToFront();await checks(1);
        await page.emulateMedia({reducedMotion:'reduce'});
        await object(prefix+'/window');await go('track');await ready();
        assert.equal(await page.locator('button[data-act="beats:tap"]').textContent(),'敲木轨');
        await page.screenshot({path:path.join(art,'回到木轨.png')});
        await act('beats:auto').click();await checks(2);await dismiss();
        await object(prefix+'/stage');await go('curtain');
        const finished=await checks(3);await dismiss();
        assert.equal((await reader.world(finished)).catalog.locate(prefix+'/stage').place.fixture.state,'resting');
        await outside(region);
        record.scenes.push({label:spec.label,name:region.name,grid,manual:true,auto:true,reloaded:true,
          wrongBeat:'retry',cancelled:'no decision',result:finished.decisions[region.id],returnedTo:white.pass});
        continue;
      }
      if(trace) {
        const enemy=s=>s.encounters.members[prefix+'/claw'];
        const complete=s=>s.decisions?.[region.id]?.length===3;
        await object(prefix+'/host');
        const topic=page.locator('[data-act^="topic:choice|"]').first();
        if(await topic.count())await(await revealReply(page,topic)).click();
        await (await revealReply(page,'我看看')).click();
        await whenState(s=>s.decisions?.[region.id]?.length===1,'接下旧港的委托');
        await dismiss();
        const crab=enemy(await saved());
        await walk(p=>p.x===crab.x-1 && p.y===crab.y);
        await page.keyboard.press('Space');await whenState(s=>enemy(s).hp===1,'靠近小蟹');
        await page.waitForTimeout(450);await page.keyboard.press('Space');
        const gone=await whenState(s=>enemy(s).hp===0,'赶走小蟹');
        assert.equal(enemy(gone).observation,'trace');assert.equal(gone.decisions[region.id].length,2);
        await page.locator('.combat-warning').filter({hasText:'蓝叉'}).waitFor({timeout:6000});
        await whenState(s=>!!enemy(s).aim,'余影预警');
        await page.screenshot({path:path.join(art,'泥印-余影.png')});
        await page.reload();await enterGame(page);await page.bringToFront();
        const ready=await whenState(s=>!!enemy(s).aim,'读档后仍须走开一步');
        await page.keyboard.press('ArrowRight');
        const finish=await whenState(complete,'从余影中走开后获得结果');
        assert.equal(enemy(finish).hp,0);assert.equal(finish.player.hp,gone.player.hp);
        assert.equal(enemy(finish).observation,undefined);
        assert.deepEqual(enemy(finish).drop,enemy(gone).drop);
        assert.equal(enemy(finish).dodges,enemy(ready).dodges+1);
        await page.screenshot({path:path.join(art,'泥印-取证.png')});
        record.scenes.push({label:spec.label,name:region.name,reloaded:true,health:finish.player.hp,steps:finish.decisions[region.id],drop:enemy(finish).drop});
        await outside(region);continue;
      }
      const before=playbooks||habitats?undefined:await observe(spec.expected);
      if(habitats) await page.waitForTimeout(1800);
      const screenshot=spec.label+'.png';
      await page.screenshot({path:path.join(art,screenshot)});
      const actualSite=region.episode.site,{soundscape,...handwritten}=actualSite;
      const theme=actualSite.music || soundscape==='intentionally-quiet' || actualSite.people.some(p=>p.fixture?.kind==='music-stage')?null:
        /发条工坊|走脚工坊/.test(region.name) || region.episode.moments.some(m=>m.trial==='clockwork')?'snow-clock':
        ({post:'low-tide-post',kite:'paper-sails',pilot:'home-in-fog',glass:'glass-blossom',chapel:'sun-window',belfry:'bells-above-clouds',
          bakery:'second-batch',reef:'house-under-the-tide',rink:'whisker-waltz'})[tradeAt(region.name,actualSite.people)] ??
        ({oasis:'wind-well',fort:'cold-beacon',mill:'mill-turns',quay:'paper-lanterns',wood:'fern-letter',quarry:'crystal-well'})[landscapeFor(region.name,soundscape).kind] ?? 'post-road';
      await page.waitForFunction(name=>{
        const tracks=window.riversideSoundProbe.playingThemes();
        return name ? tracks.length===1&&tracks[0].url.includes(name)&&tracks[0].position>0&&tracks[0].duration>30 : tracks.length===0;
      },theme,{timeout:6000});
      const music=await page.evaluate(()=>window.riversideSoundProbe.playingThemes());
      const compiledLayoutBytes=Buffer.byteLength(JSON.stringify(handwritten));
      const data={label:spec.label,name:region.name,hash:offer.contentHash,screenshot,soundscape,fieldSound:before,
        layout:{...play.sceneKit,compiledLayoutBytes,deltaBytes:compiledLayoutBytes-play.sceneKit.layoutBytes,
          note:'同一场地的简化稿与展开后场地字段序列化对照。'},
        delivery:play.delivery,theme,music,assetPins:descriptor.manifest.presentationDependencies.assets};
      record.scenes.push(data);
      if(!playbooks) data.grid=await inspectGrid(page,art,spec.label);
      if(hands){
        await checkHandwork({page,object,saved,whenState,dismiss,art,reply,act},region,prefix,data);
        await outside(region);data.returnedTo=white.pass;
        continue;
      }
      if(playbooks) {
        await runTrial({page,art,object,walk,dismiss,whenState,saved},region,prefix,data);
        if(spec.label==='millrace') data.oldRoad=await roundTrip(region);
        await outside(region);data.returnedTo=white.pass;
        continue;
      }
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
        assert.ok(volume(spoken,reelDurationMs)<volume(before,reelDurationMs)*.7);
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
      if(spec.label==='star-oasis'){
        await page.keyboard.press('j');await act('book-group:fish').click();
        await act('sketch:find').click();
        await page.locator('.sketch-field canvas').waitFor();
        const shot=name=>page.screenshot({path:path.join(art,spec.label+'-'+name+'.png')});
        const stop=await saved();
        await shot('沙泉');
        data.mirror=await followFish(page);
        await whenState(s=>s.fishBook?.mirror?.region===region.id,'收起日镜鲤');
        await shot('第一尾鱼');await act('sketch:again').click();await act('sketch:slow').click();
        data.swallow=await followFish(page,true);
        const after=await whenState(s=>s.fishBook?.swallow?.region===region.id,'收起砂燕鳉');
        await shot('第二尾鱼');await act('sketch:album').click();
        const album=await page.locator('.fish-book').innerText();
        assert.match(album,/日镜鲤.*初见于沙海候星驿.*砂燕鳉/s);
        assert.equal(after.eventSeq,stop.eventSeq);assert.deepEqual(after.player.bag,stop.player.bag);
        await dismiss();
        await page.keyboard.press('m');await page.waitForTimeout(450);await shot('绿洲地图');await dismiss();
      }
      await outside(region);
      data.returnedTo=white.pass;
    }
    if(playbooks && scenes.length>=3) {
      await page.keyboard.press('m');await page.locator('[data-atlas="world"]').click();
      await act('map-node:'+white.village).click();await act('atlas-old-road').click();
      await whenState(s=>s.player.region===white.village,'三站后回到木桥村');
      record.lights=await playLights({page,act,reply,object,saved,until:whenState,dismiss,
        shot:name=>page.screenshot({path:path.join(art,name+'.png')}),dir:art,wait:ms=>page.waitForTimeout(ms)});
      record.stars=await verifyStars({page,reader,saved,until:whenState,dismiss,
        entrance:async()=>{await object(white.mara);await reply('sky:page');},
        shot:name=>page.screenshot({path:path.join(art,name+'.png')})});
    }
    assert.deepEqual(errors,[]);
    record.status='passed';
    console.log(record.scenes.length+(playbooks?' 个简写关卡的实机操作、结算与返回通过。':' 套组合接入、实机声景与返回验证通过。'));
  } catch(error) {
    record.failure=String(error);
    await page.screenshot({path:path.join(art,'failed.png')}).catch(()=>{});
    throw error;
  } finally {
    record.pageErrors=errors;
    await writeFile(path.join(art,'scene-kits.json'),JSON.stringify(record,null,2)+'\n');
  }
}
export async function runTrial({page,art,object,walk,dismiss,whenState,saved,readOffer},region,prefix,data) {
    const act=command=>page.locator('[data-act="'+command+'"]');
    const reply=async command=>(await revealReply(page,act(command))).click();
    const moves=[],kind=data.label;
    for(const [i,id] of ['start','device',...(kind==='foxfire'?['play']:[]),'fork',...(kind==='beacon'?['cross']:[]),'public'].entries()) {
      const node=region.episode.moments.find(n=>n.id===id);
      if(id==='play') {
        const fox=s=>s.encounters.members[prefix+'/lantern-fox'];
        const before=await saved();
        await walk(q=>q.x===13 && q.y===6);
        await page.locator('.combat-warning').filter({hasText:'第一声'}).waitFor({timeout:5200});
        await page.screenshot({path:path.join(art,'狐火-第一声.png')});
        await page.keyboard.press('ArrowRight');
        const marked=await whenState(s=>fox(s).guard?.ticks===1&&fox(s).guard.tiles.length===2,'两处爪印');
        await page.locator('.combat-warning').filter({hasText:'第二声'}).waitFor();
        await page.screenshot({path:path.join(art,'狐火-两处脚印.png')});
        await page.keyboard.press('ArrowUp');
        const settled=await whenState(s=>fox(s).observation==='friendly','灯尾狐收起爪子');
        assert.equal(settled.player.hp,before.player.hp);
        assert.equal(fox(settled).hp,3);
        assert.equal(fox(settled).dodges,1);
        await page.reload();await enterGame(page);await page.bringToFront();
        assert.equal(fox(await saved()).observation,'friendly');
        await page.keyboard.press('e');
        await page.getByText(/你的脚背就亮起/).first().waitFor();
        await page.waitForTimeout(300);
        await page.screenshot({path:path.join(art,'狐火-友好.png')});
        Object.assign(data,{dodges:fox(settled).dodges,prints:fox(marked).guard.tiles,condition:'friendly'});
        await dismiss();
        continue;
      }
      if(id==='cross') {
        const tile=region.episode.moments[1].choices[0].land;
        await walk(p=>p.y===tile.y&&p.x===tile.x);
        await whenState(s=>s.decisions?.[region.id]?.[i]===0,'踏上新桥');
        await dismiss();
        continue;
      }
      await object(prefix+'/'+node.at);
      const key='event:'+region.id+':'+id+':0:'+region.contentHash;
      if(!await act(key).count()) {
        const topic=page.locator('[data-act^="topic:choice|"]').first();
        if(await topic.count()) await (await revealReply(page,topic)).click();
      }
      await reply(key);
      if(node.trial) {
        await page.locator('.field-trial').waitFor({timeout:5000});
        if(kind==='echo') {
          await act('trial:0').and(page.locator(':enabled')).waitFor({timeout:6000});
          if(data.music) {
            data.accompanimentDuringSolo=await page.evaluate(()=>window.riversideSoundProbe.playingThemes());
            assert.deepEqual(data.accompanimentDuringSolo,[],'领奏和试弹时暂停配乐');
          }
        }
        assert.equal(await act('trial:finish').count(),0);
        await page.keyboard.press('1');
        await act('trial:undo').click();
        await act('trial:hint').click();
        if(data.music) {
          data.trialLayouts=[];
          const original=page.viewportSize();
          for(const [width,height,scale] of [[960,720,2],[1280,900,1.25]]) {
            await page.setViewportSize({width,height});
            const bounds=await page.evaluate(scale=>{
              const dialog=document.querySelector('#dialog');
              const root=document.documentElement;
              const old=root.style.getPropertyValue('--ui-scale');
              root.style.setProperty('--ui-scale',String(scale));
              const controls=[...dialog.querySelectorAll('.field-trial button, #talk-options button, .melody span')];
              const outside=controls.filter(b=>{
                const r=b.getBoundingClientRect();
                return r.x<0 || r.y<0 || r.bottom>innerHeight || r.right>innerWidth || b.scrollWidth>b.clientWidth+1;
              }).map(b=>b.textContent);
              const melodyRows=[...dialog.querySelectorAll('.melody')].map(bar=>new Set([...bar.children].map(s=>s.offsetTop)).size);
              const optionRows=new Set([...dialog.querySelectorAll('#talk-options button')].map(b=>b.offsetTop)).size;
              root.style.setProperty('--ui-scale',old);
              return {outside,melodyRows,optionRows};
            },scale);
            data.trialLayouts.push({width,height,scale,...bounds});
            assert.deepEqual(bounds.outside,[]);
            assert.equal(bounds.optionRows,1);
            if(kind==='echo') assert.deepEqual(bounds.melodyRows,[1,1]);
          }
          await page.setViewportSize(original);
        }
        await page.screenshot({path:path.join(art,kind+'-puzzle.png')});
        while(!previewTrial(kind,region.seed,moves).done) {
          assert.ok(moves.length<(kind==='patrol'?20:10));
          const input=previewTrial(kind,region.seed,moves).hint;
          if(kind==='patrol') await page.keyboard.press(['ArrowLeft','w','ArrowDown','d','5'][input]);
          else await act('trial:'+input).click();
          moves.push(input);
          if(saved && moves.length===2 && (kind==='millrace'||kind==='echo'||kind==='patrol'||kind==='clockwork')) {
            await whenState(s=>s.trialNotes?.[region.id]?.moves.length===2,'半盘存档');
            await page.reload();await enterGame(page);
            const savedHint=kind==='echo'?/继续试弹。上次的 2 个音还在/:/上次的进度还在/;
            await page.locator('#quest p').filter({hasText:savedHint}).waitFor();
            await object(prefix+'/'+node.at);await reply(key);
            await page.locator('.field-trial').waitFor();
            assert.deepEqual((await saved()).trialNotes[region.id].moves,moves);
            if(kind==='echo') {
              await act('trial:play').click();
              await act('trial:0').and(page.locator(':enabled')).waitFor();
              assert.deepEqual((await saved()).trialNotes[region.id].moves,moves);
            }
            await page.screenshot({path:path.join(art,kind+'-resumed.png')});
            data.restoredAt=moves.length;
          }
        }
        await act('trial:finish').click();
        if(kind==='echo' && data.music) {
          await page.waitForFunction(url=>{
            const tracks=window.riversideSoundProbe.playingThemes();
            return tracks.length===1 && tracks[0].url===url && tracks[0].position>0;
          },data.music[0].url,{timeout:6000});
          data.accompanimentAfterSolo=await page.evaluate(()=>window.riversideSoundProbe.playingThemes());
        }
      }
      await whenState(s=>s.decisions?.[region.id]?.[i]===0 && !s.trialNotes?.[region.id],'保存 '+id);
      if(id==='device' && readOffer)await readOffer(region,data);
      await dismiss();
    }
    data.inputs=moves;data.chapter='public';
    await page.screenshot({path:path.join(art,kind+'-result.png')});
    if(kind==='foxfire') {
      await object(prefix+'/keeper');
      const testimony=page.locator('[data-act^="topic:witness|"]').first();
      if(await testimony.count())await (await revealReply(page,testimony)).click();
      await page.getByText(lanternFoxDraft.publicReply,{exact:false}).first().waitFor({timeout:5000});
      await page.screenshot({path:path.join(art,'狐火-守灯人.png')});
      await dismiss();
      return;
    }
    if(saved) {
      const node=region.episode.moments.find(n=>n.trial===kind);
      await object(prefix+'/'+node.at);
      const before=await saved();
      if(kind==='echo'){
        await reply('strings-free');
        const bridge=page.locator('.string-walk');
        await bridge.waitFor();
        for(const key of ['3','3','1','4','5','2'])await page.keyboard.press(key);
        assert.equal(await bridge.locator('button[data-on=true]').count(),5);
        assert.equal(await act('beats:finish').count(),0);
        await act('beats:play').click();
        await page.screenshot({path:path.join(art,'木鸟走弦.png')});
        await act('beats:back').click();
        assert.deepEqual((await saved()).decisions,before.decisions);
        data.freeStrings=true;
      }
      await reply('practice');
      await act('trial:0').and(page.locator(':enabled')).waitFor({timeout:8000});
      const seed=nextTrialSeed(kind,region.seed),practice=[];
      while(!previewTrial(kind,seed,practice).done){
        const input=previewTrial(kind,seed,practice).hint;
        assert.ok(practice.length<(kind==='patrol'?20:12) && input>=0);
        await act('trial:'+input).click();
        practice.push(input);
      }
      await act('trial:finish').click();
      await page.locator('#dialog-feedback').filter({hasText:'又解开了一盘'}).waitFor({timeout:5500});
      const after=await saved();
      for(const key of ['eventSeq','player','decisions','experienceLedger','chapters','upcomingPlan']) assert.deepEqual(after[key],before[key],kind+' · '+key);
      await page.screenshot({path:path.join(art,kind+'-encore.png')});
      data.practice=practice;
      await dismiss();
    }
  }
