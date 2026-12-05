import assert from 'node:assert/strict';
import path from 'node:path';
import {revisitablePassage} from '../src/world/navigation.ts';

export async function verifyRetainedPassage({page,saved,reader,go,visit,dismiss,art,log}) {
  const start=await saved(),{catalog}=await reader.world(start);
  const relocated=start.activePackages.flatMap(ref=>{
    const retained=revisitablePassage(catalog,ref.regionId),moved=start.edits?.people[ref.anchorId];
    if(retained?.source.id===start.player.region && moved?.region!==ref.regionId && catalog.all[moved?.region])
      return [{destination:ref.regionId,anchor:ref.anchorId,movedRegion:moved.region,exit:retained.exit}];
    return [];
  })[0];
  assert.ok(relocated,'原档应停在曾被迁居截断的旧入口旁');
  const first=catalog.get(relocated.destination),far=catalog.get(relocated.movedRegion);
  await page.keyboard.press('m');
  await page.getByRole('button',{name:'地区路线',exact:true}).click();
  await page.getByRole('searchbox',{name:'搜索已知地区'}).fill(far.name);
  await page.locator('.atlas-results').getByRole('button',{name:far.name,exact:true}).click();
  const detail=await page.locator('.atlas-detail').innerText();
  assert.ok(detail.includes([catalog.get(start.player.region).name,first.name,far.name].join(' → ')));
  assert.ok(detail.includes('通往'+first.name+'的入口'));
  await page.screenshot({path:path.join(art,'原档回访-地区路线.png')});
  await dismiss();
  const sign=page.locator('#exits .local-passage').filter({hasText:'去'+first.name});
  await sign.waitFor({state:'visible'});
  assert.equal(await sign.getAttribute('data-tile'),relocated.exit.x+','+relocated.exit.y);
  await page.screenshot({path:path.join(art,'原档回访-旧地图路牌.png')});
  await go(first.id);
  await go(far.id);
  await visit(relocated.anchor);
  assert.ok((await page.locator('#dialog-body').innerText()).includes(catalog.locate(relocated.anchor).place.name));
  await page.screenshot({path:path.join(art,'原档回访-桥后见到迁居者.png')});
  await dismiss();
  await go(start.player.region);
  const returned=await saved();
  assert.deepEqual(returned.chapters,start.chapters);
  assert.deepEqual(returned.player.bag,start.player.bag);
  assert.deepEqual(returned.facts.visited,start.facts.visited);
  log('从原地图路牌步行回访两处旧地并原路返回',{from:start.player.region,via:first.id,target:far.id,anchor:relocated.anchor,routeText:detail});
}
