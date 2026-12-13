import {reelDurationMs} from '../src/client/market-music.ts';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {courtyardWish,stationWish} from '../content/authoring/sample-station-courtyard.mjs';
import {sampleEpisode} from '../content/authoring/sample-episode.mjs';
import {episodeState} from '../src/contracts/episode.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {writeEpisode} from '../src/server/episode-author.mjs';
import {assertPlayerText,collectPlayerText} from '../src/server/player-text.mjs';
import {authorWorld} from '../src/world/episodes.ts';
import {revealReply} from './game-input.mjs';
import {readPlayWorld} from './play-world.mjs';
import {walker} from './verify-water-day.mjs';

const exec=promisify(execFile),cli=fileURLToPath(new URL('../scripts/content-cli.mjs',import.meta.url));

export async function verifyStationInquiry({page,profile,saved,whenState,origin,art,temp,buildId,health,errors}) {
  const env={...process.env,RIVERSIDE_RUNTIME_DIR:path.join(temp,'runtime'),RIVERSIDE_PORT:new URL(origin).port};
  const content=(...args)=>exec(process.execPath,['--import','tsx',cli,...args],{env,windowsHide:true})
    .then(({stdout})=>stdout.trim());
  const reader=readPlayWorld(origin);
  const receipt={status:'failed',buildId,authorRuntimeRevision:health.authorRuntimeRevision,
    operator:'automated_browser',authorKind:'fixed_sample',externalModelCalls:0,humanPlaySeconds:null,humanListening:'not_observed',
    checkpoint:'注入已经打通的断旗关和调查路引。两个分支用独立存档，作者样稿经正常写稿、打包、发布和进图验证。',routes:[]};

  async function publish(sourceName,packageId,expectedGoal) {
    const world=await reader.world(await saved()),state=world.state,chapter=state.chapters.at(-1);
    assert.equal(chapter.goal,expectedGoal);
    const request={target:{worldId:state.worldId,branchId:state.branchId},
      story:{origin:chapter.kind==='opening'?white.village:chapter.sourceRegion,detail:chapter.goal},
      journey:{...chapter,depth:1},activity:{world:authorWorld(state,world.catalog),
        clues:[{kind:'quest',text:chapter.goal,eventId:chapter.intentEventId}]}};
    const draft=sampleEpisode(request);
    assertPlayerText(collectPlayerText(draft));
    const source=path.join(temp,sourceName);
    const play=await writeEpisode(source,draft,request,packageId);
    const offer=JSON.parse(await content('publish',await content('pack',source)));
    await whenState(s=>s.activePackages.some(ref=>ref.contentHash===offer.contentHash),'接入'+draft.name);
    const {region}=await reader.load(offer.contentHash);
    return {region,layout:play.sceneKit};
  }

  async function exercise(currentPage,label,sequence) {
    const {object,walk,dismiss}=walker(currentPage,saved,whenState,reader.world);
    const act=command=>currentPage.locator('[data-act="'+command+'"]');
    const reply=async command=>(await revealReply(currentPage,act(command))).click();
    async function enter(region) {
      await object(region.episode.anchor);
      if(!await act('passage:'+region.id).count())
        await (await revealReply(currentPage,currentPage.locator('[data-act^="topic:entrance|'+region.contentHash+'|"]').first())).click();
      await reply('passage:'+region.id);
      await whenState(s=>s.player.region===region.id,'走入'+region.name);
      await dismiss();
      await currentPage.waitForTimeout(250);
    }
    async function open(region,id,index=0) {
      const node=region.episode.moments.find(node=>node.id===id),person=region.id.replace(/scene$/,node.at);
      assert.equal(episodeState(region.episode,(await saved()).decisions?.[region.id]).node?.id,id);
      await object(person);
      const command=`event:${region.id}:${id}:${index}:${region.contentHash}`;
      if(!await act(command).count())
        await (await revealReply(currentPage,currentPage.locator('[data-act^="topic:choice|'+region.contentHash+'|'+id+'|"]'))).click();
      return command;
    }
    async function choose(region,command,index=0) {
      const before=(await saved()).decisions?.[region.id]?.length ?? 0;
      await reply(command);
      return whenState(s=>s.decisions[region.id]?.length===before+1 && s.decisions[region.id].at(-1)===index,
        '选项真实保存 '+command);
    }
    async function showLine(pattern) {
      const lines=currentPage.locator('#talk-lines');
      for(let page=0;page<9;page++) {
        const value=await lines.innerText();
        if(pattern.test(value)) return value;
        const next=act('reading-next');
        if(!await next.isVisible()) break;
        await next.click();
      }
      assert.fail('未显示指定的原始材料 '+pattern);
    }
    const screenshot=async name=>{
      const file=label+'-'+name+'.png';
      await currentPage.screenshot({path:path.join(art,file)});
      return file;
    };
    const stateEvidence=async key=>Object.entries((await saved()).edits.evidence)
      .find(([id])=>id.endsWith('/'+key))?.[1];
    const stageState=async region=>(await reader.world(await saved())).catalog.get(region.id).places.find(place=>place.fixture?.kind==='music-stage').fixture.state;
    async function sound(playing) {
      await currentPage.waitForFunction(({playing,duration})=>{
        const tracks=window.riversideSoundProbe.activeLoops();
        const performance=tracks.some(source=>source.ms===duration && source.connected && source.rms>0);
        return tracks.some(source=>source.ms===4800) && performance===playing;
      },{playing,duration:reelDurationMs});
      return currentPage.evaluate(()=>({loops:window.riversideSoundProbe.activeLoops(),outputRms:window.riversideSoundProbe.level()}));
    }

    const attemptedNorth=label==='north';
    const {region:station,layout}=await publish(label+'-station','river/event-a0970'+sequence,stationWish);
    await enter(station);
    const route={firstGuess:label,station:{id:station.id,hash:station.contentHash,layout},screenshots:[],observations:[]};
    receipt.routes.push(route);
    route.screenshots.push(await screenshot('驿站'));
    await choose(station,await open(station,'brief'));
    const ledger=await open(station,'ledger');
    route.observations.push(await showLine(/北路车场/u),await showLine(/领用姓名空白/u));
    if(attemptedNorth) route.screenshots.push(await screenshot('原始交接簿'));
    await choose(station,ledger);
    const testimony=await open(station,'eyewitness');
    route.observations.push(await showLine(/再往哪儿拐/u));
    if(attemptedNorth) route.screenshots.push(await screenshot('陶恩证词'));
    await choose(station,testimony);
    const firstOption=attemptedNorth?0:1,guess=await open(station,'hypothesis',firstOption);
    await revealReply(currentPage,act(guess));
    if(attemptedNorth) route.screenshots.push(await screenshot('选择假说'));
    await choose(station,guess,firstOption);
    const current=episodeState(station.episode,(await saved()).decisions[station.id]).node;
    route.firstVerification={node:current.id,place:station.places.find(place=>place.id.endsWith('/'+current.at)).name};
    assert.equal(current.id,attemptedNorth?'north-receipt':'east-board');
    assert.equal((await saved()).chapters.at(-1).result,undefined);
    if(attemptedNorth) {
      const audit=await open(station,'north-receipt');
      route.observations.push(await showLine(/空车入场/u));
      route.screenshots.push(await screenshot('北路收车回执'));
      await choose(station,audit);
      assert.match((await stateEvidence('empty-coach-receipt')).text,/空车入场/u);
      assert.equal(await stateEvidence('station-finding'),undefined);
      const redo=await open(station,'reconsider');
      await revealReply(currentPage,act(redo));
      route.screenshots.push(await screenshot('回执之后重新选择'));
      await choose(station,redo);
    }
    const board=await open(station,'east-board');
    route.observations.push(await showLine(/十七.*东岔出站/u));
    route.screenshots.push(await screenshot('东岔出马簿'));
    await choose(station,board);
    assert.equal(await stateEvidence('station-finding'),undefined);
    const result=await choose(station,await open(station,'report'));
    route.result=result.chapters.at(-1).result;
    assert.equal(route.result.state,'completed');
    assert.match(route.result.text,/还要再问/u);
    assert.equal(Boolean(await stateEvidence('empty-coach-receipt')),attemptedNorth);
    assert.equal((await stateEvidence('station-finding')).text,route.result.text);
    assert.ok(Object.values(result.readingRecords).some(item=>item.title==='昨日交接留存联'));
    await currentPage.waitForFunction(()=>document.querySelector('#talk-lines')?.textContent.includes('后来有没有到柳渡'));
    route.screenshots.push(await screenshot('调查结论'));

    await object(station.id.replace(/scene$/,'ledger'));
    await reply('chapter-open');
    await reply('chapter-accept:1');
    await whenState(s=>s.chapters.at(-1).goal===courtyardWish,'确认庭院听曲的正常旅程目标');
    await dismiss();
    const {region:court,layout:courtLayout}=await publish(label+'-courtyard','river/event-a0971'+sequence,courtyardWish);
    route.concert={id:court.id,hash:court.contentHash,layout:courtLayout};
    await enter(court);
    await choose(court,await open(court,'welcome'));
    await dismiss();
    assert.equal(await stageState(court),'resting');
    route.concert.before=await sound(false);
    await choose(court,await open(court,'start'));
    await dismiss();
    assert.equal(await stageState(court),'playing');
    route.concert.playing=await sound(true);
    route.screenshots.push(await screenshot('庭院开演'));
    const seat=attemptedNorth?0:1;
    await choose(court,await open(court,'seating',seat),seat);
    await choose(court,await open(court,attemptedNorth?'front-listen':'side-listen'));
    await dismiss();
    route.concert.seat=attemptedNorth?'front':'east';
    route.concert.atSeat=await sound(true);
    route.screenshots.push(await screenshot('所选听曲处'));
    await choose(court,await open(court,'end-performance'));
    await dismiss();
    assert.equal(await stageState(court),'resting');
    route.concert.after=await sound(false);
    route.screenshots.push(await screenshot('庭院收场'));
    const farewell=await choose(court,await open(court,'farewell'));
    assert.equal(farewell.chapters.at(-1).result.state,'completed');
    const world=await reader.world(await saved());
    const exit=world.catalog.get(court.id).exits.find(exit=>exit.to===station.id);
    assert.equal(exit?.direction,'down');
    await walk(p=>p.x===exit.x && p.y===exit.y-1);
    await currentPage.keyboard.down('ArrowDown');
    try { await whenState(s=>s.player.region===station.id,'从南口回到驿站'); }
    finally { await currentPage.keyboard.up('ArrowDown'); }
    route.concert.returnedTo=station.id;
  }

  try {
    await exercise(page,'north',1);
    page=await profile('station-east');
    await exercise(page,'east',2);
    assert.deepEqual(errors,[]);
    receipt.status='passed';
    console.log('两条驿站核验路线、两个庭院听曲位置与实际开演收场验证通过。');
  } catch(error) {
    receipt.failure=String(error);
    await page.screenshot({path:path.join(art,'station-inquiry-failed.png')}).catch(()=>{});
    throw error;
  } finally {
    receipt.pageErrors=errors;
    await writeFile(path.join(art,'station-inquiry.json'),JSON.stringify(receipt,null,2)+'\n');
  }
}
