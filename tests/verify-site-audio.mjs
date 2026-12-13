import {reelDurationMs} from '../src/client/market-music.ts';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {white} from '../src/contracts/whitebriar.ts';
import {writeEpisode} from '../src/server/episode-author.mjs';
import {authorWorld} from '../src/world/episodes.ts';
import {revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {setSoundOptions} from './verify-opening-audio.mjs';
import {walker} from './verify-water-day.mjs';

const exec=promisify(execFile),contentCli=fileURLToPath(new URL('../scripts/content-cli.mjs',import.meta.url));
const drySite={name:'旱道边的歇脚处',english:'The Dry Roadside',arrival:'沙土上的旧辙到了这里就分开了。',
  possibility:'问问路人方向。',basisIndex:0,episode:{
    site:{width:18,height:12,open:true,ground:'g',scenery:'recipe/roadside-clue-v1',passage:'去旱道边歇脚',
      props:[],patches:[{x:8,y:3,w:2,h:9,tile:'p'}],
      people:[{id:'guide',name:'歇脚的路人',role:'traveller',x:9,y:6,text:'路往东拐，顺着旧车辙走。'}]},
    moments:[{id:'look',at:'guide',on:'choice',text:'地上的两道车辙都向东拐。',choices:[{
      label:'记住车辙的方向',outcome:'你知道下一段路要往东走。',next:null,pay:null,gain:null,open:false,land:null,
      witness:null,visitor:null}]}]}};

export async function verifySiteAudio({page,btn,saved,whenState,origin,art,temp,buildId,health,errors}) {
  const env={...process.env,RIVERSIDE_RUNTIME_DIR:path.join(temp,'runtime'),RIVERSIDE_PORT:new URL(origin).port};
  const content=(...args)=>exec(process.execPath,['--import','tsx',contentCli,...args],{env,windowsHide:true})
    .then(({stdout})=>stdout.trim());
  const reader=readPlayWorld(origin),{walk,object,dismiss}=walker(page,saved,whenState,reader.world);
  const receipt={buildId,authorRuntimeRevision:health.authorRuntimeRevision,authorKind:'fixed_protocol',operator:'automated_browser',
    browser:page.context().browser()?.version() ?? await page.evaluate(()=>navigator.userAgent),viewport:page.viewportSize(),
    injectedCheckpoint:'断旗关已过关。两张地图随后走正常发布、接入、入口和出口。',externalModelCalls:0,
    humanListening:'not_observed',maps:{},observations:{},status:'failed'};
  const act=key=>page.locator('[data-act="'+key+'"]');
  const reply=async key=>(await revealReply(page,act(key))).click();
  const enter=async region=>{
    await object(region.episode.anchor);
    if(!await act('passage:'+region.id).count()) {
      await (await revealReply(page,page.locator('[data-act^="topic:entrance|'+region.contentHash+'|"]').first())).click();
    }
    await reply('passage:'+region.id);
    await whenState(s=>s.player.region===region.id,'实际走进'+region.name);await dismiss();
  };
  const play=async (label,{draft,packageId,anchor,goal,soundscape})=>{
    const world=await reader.world(await saved()),{worldId,branchId}=world.state;
    const request={target:{worldId,branchId},story:{origin:white.pass,place:'断旗关',speaker:'旅人',detail:goal,choice:'custom'},
      activity:{world:authorWorld(world.state,world.catalog),clues:[{kind:'quest',text:goal}]}};
    const source=path.join(temp,label);
    const selected=draft ?? sampleFrontier(request);
    await writeEpisode(source,{...selected,episode:{...selected.episode,anchor}},request,packageId);
    const offer=JSON.parse(await content('publish',await content('pack',source)));
    const ref= (await whenState(s=>s.activePackages.some(p=>p.contentHash===offer.contentHash),'接入'+label))
      .activePackages.find(p=>p.contentHash===offer.contentHash);
    const {region}=await reader.load(offer.contentHash);
    assert.equal(ref.regionId,region.id);
    assert.equal(region.episode.site.soundscape,soundscape);
    receipt.maps[label]={name:region.name,regionId:region.id,contentHash:offer.contentHash,soundscape,
      waterTiles:region.grid.terrain.join('').split('w').length-1};
    await enter(region);
    return region;
  };
  const leave=async region=>{
    const actual=(await reader.world(await saved())).catalog.get(region.id);
    const exit=actual.exits.find(e=>e.to===white.pass);
    assert.equal(exit?.direction,'down');
    await walk(p=>p.x===exit.x && p.y===exit.y-1);
    await page.keyboard.down('ArrowDown');
    try {await whenState(s=>s.player.region===white.pass,'走回断旗关');}
    finally {await page.keyboard.up('ArrowDown');}
  };
  const observe=async (key,clip)=>{
    await page.waitForTimeout(850);
    const state=await page.evaluate(()=>{
      const probe=window.riversideSoundProbe;
      return {active:probe.activeLoops(),themes:probe.themes,nowPlaying:probe.playingThemes(),focused:document.hasFocus(),visible:!document.hidden};
    });
    state.outputRms=[];
    if(clip) await page.evaluate(()=>window.riversideSoundProbe.record());
    for(let i=0;i<8;i++) {
      await page.waitForTimeout(clip?clip/8:65);
      state.outputRms.push(await page.evaluate(()=>window.riversideSoundProbe.level()));
    }
    receipt.observations[key]=state;
    assert.ok(state.outputRms.every(Number.isFinite));
    if(clip) {
      state.recording=key+'.webm';
      const data=await page.evaluate(()=>window.riversideSoundProbe.save());
      assert.ok(data);
      await writeFile(path.join(art,state.recording),Buffer.from(data,'base64'));
      await page.screenshot({path:path.join(art,key+'.png')});
    }
    return state;
  };
  const isolated=(state,sources)=>{
    assert.deepEqual(state.active.map(s=>s.ms).sort((a,b)=>a-b),sources);
    assert.ok(state.active.every(s=>s.connected && s.state==='running' && s.rms>0));
  };
  const silence=state=>{
    isolated(state,[]);
    assert.deepEqual(state.nowPlaying,[]);
    assert.ok(Math.max(...state.outputRms)<.0001);
  };
  const level=(state,ms)=>state.active.find(s=>s.ms===ms)?.gain;
  const ratio=(a,b,ms)=>level(a,ms)/level(b,ms);
  const stageState=async region=>(await reader.world(await saved())).catalog.get(region.id)
    .places.find(p=>p.fixture?.kind==='music-stage')?.fixture.state;
  try {
    const dry=await play('dry',{draft:drySite,packageId:'river/event-a10410',anchor:white.inscription,
      goal:'沿着旱道认方向',soundscape:'quiet-field'});
    assert.equal(receipt.maps.dry.waterTiles,0);
    const dryField=await observe('dry-field',5200);
    isolated(dryField,[4800]);assert.ok(Math.max(...dryField.outputRms)>.0001);
    await object(dry.places[0].id);
    const dryTalk=await observe('dry-conversation');
    isolated(dryTalk,[4800]);assert.ok(ratio(dryTalk,dryField,4800)<.6);
    await dismiss();await leave(dry);
    const dryExit=await observe('dry-exit');
    isolated(dryExit,[4800]);assert.ok(level(dryExit,4800)>.4);

    const stage=await play('stage',{packageId:'river/event-a10411',anchor:white.seal,goal:'我想听一场乐队演出。',soundscape:'roadside-inn'});
    assert.equal(await stageState(stage),'playing');
    const stageTrack=reelDurationMs,stageSources=[3700,4800,stageTrack];
    const concert=await observe('stage-field',8400);
    isolated(concert,stageSources);assert.ok(Math.max(...concert.outputRms)>.01);
    assert.deepEqual(concert.nowPlaying,[],'台上的演奏不能与先前任何一首地区配乐重叠');
    await object(stage.places.find(p=>p.id.endsWith('/fiddler')).id);
    const stageTalk=await observe('stage-conversation');
    isolated(stageTalk,stageSources);assert.ok(ratio(stageTalk,concert,stageTrack)<.6);
    await dismiss();

    await page.keyboard.press('Escape');await btn('继续游戏').waitFor();
    silence(await observe('stage-menu'));
    await btn('继续游戏').click();
    const resumed=await observe('stage-after-menu');
    isolated(resumed,stageSources);
    assert.ok(resumed.active.find(a=>a.ms===stageTrack).offset>1,'暂停后应接着演奏，不能重播前奏');
    await setSoundOptions(page,btn,{'volume-music':0});
    assert.equal(await stageState(stage),'playing');
    const ambience=await observe('stage-music-off');
    isolated(ambience,[3700,4800]);
    assert.ok(ratio(concert,ambience,3700)<.25 && ratio(concert,ambience,4800)<.25);
    await setSoundOptions(page,btn,{'sound-muted':true});
    silence(await observe('stage-muted'));
    await setSoundOptions(page,btn,{'sound-muted':false,'volume-music':100});
    isolated(await observe('stage-audio-restored'),stageSources);

    const context=page.context(),tab=await context.newPage(),cdp=await context.newCDPSession(page),
      background=await context.newCDPSession(tab);
    try {
      await page.bringToFront();
      await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
      await background.send('Emulation.setFocusEmulationEnabled',{enabled:false});
      await tab.bringToFront();
      await page.waitForFunction(()=>!document.hasFocus(),undefined,{polling:150,timeout:5000});
      const away=await observe('stage-blur');
      assert.equal(away.focused,false);silence(away);
    } finally {await background.detach();await tab.close();await page.bringToFront();await cdp.detach();}
    isolated(await observe('stage-focus'),stageSources);

    await leave(stage);
    const stageExit=await observe('stage-exit');
    isolated(stageExit,[4800]);assert.ok(level(stageExit,4800)>.4);
    assert.equal(await stageState(stage),'playing');
    await enter(stage);
    isolated(await observe('stage-reenter'),stageSources);
    await object(stage.places.find(p=>p.fixture?.kind==='music-stage').id);
    await reply('event:'+stage.id+':performance:1:'+stage.contentHash);
    await whenState(s=>s.decisions?.[stage.id]?.[0]===1,'在台前听完演出');await dismiss();
    assert.equal(await stageState(stage),'resting');
    const rest=await observe('stage-resting');
    isolated(rest,[3700,4800]);
    assert.deepEqual(rest.nowPlaying,[],'谢幕后保留客栈环境声');
    assert.deepEqual(errors,[]);
    receipt.status='passed';
    console.log('干燥地图与演出实机声景检查通过。');
  } catch(error) {
    receipt.failure=String(error);
    throw error;
  } finally {
    receipt.pageErrors=errors;
    await writeFile(path.join(art,'site-audio.json'),JSON.stringify(receipt,null,2)+'\n');
  }
}
