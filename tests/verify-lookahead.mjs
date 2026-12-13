import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chapterPlace,currentChapter} from '../src/world/chapters.ts';
import {personKind} from '../src/contracts/people.ts';
import {episodeState} from '../src/contracts/episode.ts';

export function lookaheadRoute({target,page,art,saved,whenState,visit,dismiss,reply,director,log,fixedItinerary}) {
  const seen=new Set(),demands=new Set();
  const record={operator:'automated_browser',target,windows:[],reservations:[],entries:[]};
  const snapshot=async()=>{
    record.arrivalFrames=await page.evaluate(()=>window.__riversideArrivalFrames ?? []);
    await writeFile(path.join(art,'lookahead-observations.json'),JSON.stringify(record,null,2));
  };
  const openBook=async()=>{await dismiss();await page.keyboard.press('j');await reply('book-group:upcoming');};
  async function prepare(s,chapter,map,catalog) {
    if(s.player.region!==map.id || !map.episode?.site) return;
    if(!record.entries.some(e=>e.region===map.id)) {
      record.entries.push({chapterRoot:chapter.rootEventId,region:map.id,hash:map.contentHash,name:map.name,at:Date.now()});await snapshot();
    }
    if(seen.has(chapter.rootEventId) || s.chapters.length>=3) return;
    const decisions=episodeState(map.episode,s.decisions?.[map.id]);
    if(!decisions.steps.length && decisions.node?.choices.every(choice=>choice.next)) return;
    const residents=map.places.filter(place=>personKind(place.kind)).sort((a,b)=>Math.abs(a.x-s.player.x)+Math.abs(a.y-s.player.y)-Math.abs(b.x-s.player.x)-Math.abs(b.y-s.player.y));
    const reachable=residents.find(person=>catalog.route(map.id,s.player,tile=>Math.abs(tile.x-person.x)+Math.abs(tile.y-person.y)<=1));
    const anchor=chapterPlace(s,catalog,reachable?.id);
    assert.equal(anchor?.region.id,map.id,'从当前现场备路');
    await visit(anchor.place.id);
    const question=page.locator('[data-act="upcoming-open"]');
    if(await question.count()) await reply('upcoming-open');else await openBook();
    const suggestion=page.locator('[data-act^="offer-now:"]').first();
    let words,source;
    if(!fixedItinerary && await suggestion.count()) {
      const act=await suggestion.getAttribute('data-act');
      await suggestion.scrollIntoViewIfNeeded();
      await whenState(d=>d.invitations?.some(i=>i.triggerEventId===act.slice('offer-now:'.length)&&
        ['seen','later'].includes(i.state)),'邀约实际呈现');
      source='accepted-early-lead';
      await reply(act);
    } else {
      const toggle=page.locator('details.next-stop-editor:not([open]) > summary').first();
      if(await toggle.count())await toggle.click();
      source='explicit-player';
      words=s.chapters.length===1?'从'+map.name+'出发，我想去旅店听一场乐队演出，自己选坐哪里听。':
        fixedItinerary?'离开乐队以后，我想去粮棚查清谁动了粮袋。':
          '从'+map.name+'出发，去路边驿站查明公主上一趟换马时留下了什么线索。';
      await page.locator('#upcoming-intent').fill(words);await reply('upcoming-save');
    }
    const next=await whenState(state=>state.upcomingPlan?.parentChapterRoot===chapter.rootEventId && state.upcomingPlan.source===source,'明确预约已保存');
    assert.deepEqual(next.chapters,s.chapters);assert.deepEqual(next.promiseLedger,s.promiseLedger);
    assert.deepEqual(next.activePackages,s.activePackages);assert.equal(next.pinnedGoal,s.pinnedGoal);
    assert.equal(next.player.region,s.player.region);
    const plan=next.upcomingPlan;
    seen.add(chapter.rootEventId);record.reservations.push({planId:plan.planId,parentRoot:chapter.rootEventId,words:plan.words,source,
      selectedAtEventId:plan.selectedAtEventId,anchorId:plan.anchorId,previousChoice:decisions.steps.at(-1)?.node.id ?? null,at:Date.now()});
    log('现场预约下一站，原目标继续',{planId:plan.planId,words:plan.words,root:chapter.rootEventId,region:map.id});
    await page.screenshot({path:path.join(art,'预约下一站-'+record.reservations.length+'.png')});await snapshot();await dismiss();
  }
  async function awaitPromotion(s,chapter) {
    const plan=s.upcomingPlan;
    assert.ok(plan && plan.parentChapterRoot===chapter.rootEventId,'前一站应已预约；不能改为章末补单');
    if(!demands.has(plan.planId)) {
      await openBook();const depart=page.locator('[data-act="upcoming-depart"]');
      if(await depart.count()) {await reply('upcoming-depart');log('章结算后实际要求出发',{planId:plan.planId});}
      await dismiss();demands.add(plan.planId);
    }
    if(currentChapter(await saved())?.rootEventId!==chapter.rootEventId) return;
    const engine=await director(),status=engine.upcomingPlan;
    if(status?.planId===plan.planId && ['failed','stale','cancelled','budget_exhausted'].includes(status.status))
      throw Error('预约未能接入：'+status.status+' '+plan.words);
    if(engine.budget?.exhausted && (!status || status.planId===plan.planId && status.status==='queued'))
      throw Error('当前作者额度已用完，下一站仍在等候写作。');
    if(['failed','stale','cancelled'].includes(plan.status)) throw Error('预约已终止：'+plan.status);
    await delay(300);
  }
  async function play(s,chapter,map,action) {
    const start=Date.now(),focused=()=>page.evaluate(()=>!document.hidden && document.hasFocus());
    const before=await focused(),result=await action();
    const after=await saved();
    if(!result?.blocked && before && await focused() && s.player.region===map.id && after.eventSeq>s.eventSeq) {
      record.windows.push({chapterRoot:chapter.rootEventId,region:map.id,kind:'field_action',start,end:Date.now(),
        evidence:{fromSequence:s.eventSeq,toSequence:after.eventSeq,source:'automated_game_input'}});await snapshot();
    }
    return result;
  }
  return {prepare,awaitPromotion,play,record};
}
