import assert from 'node:assert/strict';
import path from 'node:path';
import {chapterRegions} from '../src/world/chapters.ts';
import {enterGame,readSavedWorld} from './game-input.mjs';
import {routeBetween} from './play-world.mjs';

export function openingProgress(state,catalog) {
  const opening=state.chapters[0],sites=chapterRegions(state,catalog,opening);
  const first=sites.find(({id,depth})=>depth===1 && catalog.get(id).episode?.site && state.facts.visited.includes(id));
  if(!first) return;
  const region=catalog.get(first.id),hash=region.contentHash;
  return {region:region.id,hash,result:opening.result,choices:state.decisions?.[region.id] ?? [],
    fixtures:region.places.filter(place=>place.fixture).map(({id,fixture})=>({id,...fixture})),
    terrain:region.grid?.terrain ?? null,
    evidence:Object.values(state.edits?.evidence ?? {}).filter(record=>record.hash===hash)};
}

const identity=s=>({worldId:s.worldId,branchId:s.branchId});
const checkpoint=s=>({...identity(s),player:s.player,chapters:s.chapters,packages:s.activePackages,
  choices:s.decisions,edits:s.edits,promises:s.promiseLedger});

export async function verifyJourneyContinuity({page,saved,reader,go,dismiss,art,log,records,state,catalog}) {
  const shot=async name=>{
    const file=name+'.png';
    await page.screenshot({path:path.join(art,file)});
    return file;
  };
  const travel=async (region,record)=>{
    const before=await saved();
    if(before.player.region===region) return;
    await go(region);
    const after=await saved();
    assert.equal(after.player.region,region);
    assert.deepEqual(identity(after),identity(state));
    const name=catalog.get(region).name;
    const entry=after.history.findLast(row=>row.seq>before.eventSeq && row.kind==='travel' && row.text.endsWith('进入'+name+'。'));
    assert.ok(entry?.eventId,'跨图后应有新的地区进入事件：'+name);
    record.trips.push({from:before.player.region,to:region,eventId:entry.eventId,sequence:entry.seq,text:entry.text});
  };
  const start=state.player.region,old=openingProgress(state,catalog);
  const options=old && (start===old.region?[
    ...chapterRegions(state,catalog,state.chapters[1]).map(ref=>ref.id),
    ...catalog.get(old.region).exits.map(exit=>exit.to)
  ]:[start]);
  const departure=options?.find(id=>id!==old.region && state.facts.visited.includes(id) &&
    routeBetween(catalog,start,id) && routeBetween(catalog,id,old.region) && routeBetween(catalog,old.region,start));
  const revisit=records.revisitState={status:'blocked',...identity(state),afterChapter:state.chapters[1].rootEventId,
    firstStation:old?.region ?? null,startingRegion:start,trips:[]};
  if(!old || !departure) {
    revisit.reason=old?'当前没有可通行的第一站往返路线。':'存档缺少已到访的第一站。';
    revisit.screenshot=await shot('M01-回访受阻').catch(()=>null);
  } else try {
    if(records.openingCheckpoint) {
      const before=records.openingCheckpoint;
      assert.equal(old.hash,before.hash);
      assert.deepEqual(old.result,before.result);
      assert.deepEqual(old.choices.slice(0,before.choices.length),before.choices);
    }
    await travel(departure,revisit);
    await travel(old.region,revisit);
    const arrived=await saved();
    const details=openingProgress(arrived,(await reader.world(arrived)).catalog);
    assert.deepEqual(details,old,'回到第一站后原内容、选择和结算效果仍在');
    revisit.atFirstStation=await shot('M01-回访第一站');
    await travel(start,revisit);
    const returned=await saved();
    assert.deepEqual(returned.chapters,state.chapters,'回访应保留两段已结算结果');
    assert.deepEqual(openingProgress(returned,(await reader.world(returned)).catalog),old);
    revisit.returnedTo=start;
    revisit.retained=details;
    revisit.status='passed';
  } catch(error) {
    revisit.status='failed';revisit.reason=error.message;
    revisit.screenshot=await shot('M01-回访受阻').catch(()=>null);
  }
  log('第二段后核对第一站回访',revisit);

  const save=records.saveReloadState={status:'failed',...identity(state),afterChapter:state.chapters[1].rootEventId};
  try {
    await dismiss();
    const before=await saved(),writtenAfter=Date.now(),timeOrigin=await page.evaluate(()=>performance.timeOrigin);
    assert.deepEqual(identity(before),identity(state));
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'保存游戏',exact:true}).click();
    await page.getByText('游戏已保存。可以在「读取游戏」中找回这一刻。',{exact:true}).waitFor();
    const manual=await readSavedWorld(page,'manual');
    assert.ok(manual?.at>=writtenAfter,'已写入这次手动保存的位置');
    assert.deepEqual(checkpoint(manual.world),checkpoint(before));
    save.manual={at:manual.at,place:manual.place,region:manual.world.player.region,sequence:manual.world.eventSeq};
    save.manualScreenshot=await shot('M01-手动保存');
    await page.reload();await enterGame(page);
    const after=await saved();
    assert.notEqual(await page.evaluate(()=>performance.timeOrigin),timeOrigin);
    assert.deepEqual(checkpoint(after),checkpoint(manual.world),'重新打开当前存档保留同世界和同分支');
    const travelEvents=revisit.trips.map(trip=>trip.eventId);
    assert.ok(travelEvents.every(id=>after.history.some(entry=>entry.eventId===id)),'重开后仍有回访的入图事件');
    const afterOpening=openingProgress(after,(await reader.world(after)).catalog);
    if(revisit.retained) assert.deepEqual(afterOpening,revisit.retained,'重开后首站的结算效果仍在');
    save.restored={...identity(after),region:after.player.region,sequence:after.eventSeq,
      packageHashes:after.activePackages.map(ref=>ref.contentHash),chapterResultEvents:after.chapters.map(chapter=>chapter.result?.eventId),
      travelEvents,firstStation:afterOpening ?? null};
    save.reopenedScreenshot=await shot('M01-同一存档重开');
    save.status='passed';
  } catch(error) {
    save.reason=error.message;
    save.screenshot=await shot('M01-保存重开受阻').catch(()=>null);
  }
  log('第二段后核对手动保存与重开',save);
}
