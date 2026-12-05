import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {northGateGoal} from '../content/authoring/sample-guild.mjs';
import {distance} from '../content/seed/regions.ts';

export async function verifyNorthGuard({page,saved,whenState,until,jobs,reader,walk,object,dismiss,chooseLocal,reply,mark,shot}) {
  const ending=(await saved()).chapters.at(-1);
  const [goal]=ending.result.nextGoals;
  assert.equal(goal.words,northGateGoal);
  await page.keyboard.press('j');
  await reply('book-group:chapters');
  await reply('chapter-accept:0');
  const pending=await whenState(s=>s.chapters.at(-1).goal===goal.words,'选择泰丝提出的北门巡查');
  const chapter=pending.chapters.at(-1);
  await dismiss();
  const landed=await until(async()=>{
    const job=(await jobs()).find(j=>j.chapterId===chapter.rootEventId && j.journeyKind==='chapter');
    if(['failed','capability_gap','asset_gap'].includes(job?.stage)) throw Error(job.error);
    return job?.hash && (await saved()).activePackages.some(p=>p.contentHash===job.hash) && job;
  },'北门货仓已接入',35000);
  const pack=await reader.load(landed.hash),id=pack.region.id,prefix=pack.descriptor.manifest.packageId;
  assert.equal(pack.region.episode.anchor,goal.anchorId);
  await object(goal.anchorId);
  if(!await page.locator('[data-act="passage:'+id+'"]').count())
    await reply('topic:entrance|'+landed.hash+'|scout|'+goal.anchorId);
  await shot('north-entrance');
  await reply('passage:'+id);await dismiss();
  await whenState(s=>s.player.region===id,'从泰丝身边走到北门货仓');
  await delay(270);
  await shot('north-map');
  await chooseLocal(pack,'north-patrol-notice');
  const enemy=prefix+'/watch',guard=s=>s.encounters.members[enemy];
  const design=pack.region.encounters.find(e=>e.id===enemy);
  assert.ok(design && design.behavior==='guard');
  const seen=new Set();
  for(let swing=0;swing<3;swing++) {
    await walk(p=>distance(p,design)<=3);
    const warning=await whenState(s=>guard(s).aim,'铁甲守卫亮出攻击范围');
    const attack=guard(warning).guard;
    if(!seen.has(attack.kind)) {
      seen.add(attack.kind);
      await shot('north-warning-'+attack.kind);
      mark(attack.kind==='line'?'看见北门守卫的直线范围':'看见北门守卫的落点范围',{
        tiles:attack.tiles,position:warning.player,hitPoints:warning.player.hp
      });
    }
    if(attack.tiles.some(t=>distance(t,warning.player)===0))
      await walk(p=>attack.tiles.every(t=>distance(t,p)!==0));
    const recovered=await whenState(s=>!guard(s).aim && guard(s).guard?.recovery,'躲出预警后等铁甲收招');
    assert.equal(recovered.player.hp,warning.player.hp);
    await walk(p=>distance(p,guard(recovered))===1);
    const foe=guard(recovered);
    await page.keyboard.down('Space');
    try {await whenState(s=>guard(s).hp<foe.hp,'收招时反击命中');}
    finally {await page.keyboard.up('Space');}
  }
  assert.deepEqual([...seen],['line','shock']);
  const end=(await saved()).encounters.members[enemy];
  assert.equal(end.hp,0);
  await chooseLocal(pack,'north-result',pack.region.episode.moments.find(n=>n.id==='mark-count'));
  const closed=await whenState(s=>s.chapters.at(-1).result?.state==='completed','核对已清空的货仓道路');
  mark('北门铁甲倒下，实际清点中间货物',{result:closed.chapters.at(-1).result});
}
