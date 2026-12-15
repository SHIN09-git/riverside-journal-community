// A resized camera can crop the map. Resolve the same on-screen tile position as its signposts.
export async function screenTile(page, x, y) {
  return page.locator('#phaser canvas').evaluate((canvas, [x, y]) => {
    const box = canvas.getBoundingClientRect();
    const field = getComputedStyle(document.getElementById('field'));
    const tile = parseFloat(field.getPropertyValue('--tile-size'));
    const left = parseFloat(field.getPropertyValue('--map-left')) || 0;
    const top = parseFloat(field.getPropertyValue('--map-top')) || 0;
    const point = { x: box.x + left + (x + .5) * (tile || box.width / 34),
      y: box.y + top + (y + .5) * (tile || box.height / 21) };
    return {...point,visible:document.elementFromPoint(point.x,point.y) === canvas};
  }, [x, y]);
}
export async function clickTile(page, x, y) {
  const point = await screenTile(page,x,y);
  await page.mouse.click(point.x, point.y);
}
export async function enterGame(page) {
  await page.locator('canvas[aria-label]').waitFor();
  await page.locator('#opening').waitFor({ state: 'hidden' });
}

export function readSavedWorld(page,slot='current') {
  return page.evaluate(slot => new Promise((resolve,reject) => {
    const installation = document.documentElement.dataset.installation;
    const request = indexedDB.open('riverside-journal' + (installation ? '@' + installation : ''));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('worlds')) { db.close(); resolve(undefined); return; }
      const tx = db.transaction('worlds','readonly');
      const entry = tx.objectStore('worlds').get(slot);
      tx.oncomplete = () => { db.close(); resolve(entry.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }),slot);
}
// Follow the same disclosure a player uses when a reply belongs to another topic.
export async function revealReply(page,label) {
  const reply=typeof label==='string'?page.getByRole('button',{name:label,exact:true,includeHidden:true}):label;
  await reply.first().waitFor({state:'attached'});
  const next=page.locator('[data-act="reading-next"]');
  while(!await reply.first().isVisible() && await next.isVisible()) await next.click();
  const closed=reply.first().locator('xpath=ancestor::details[not(@open)][1]/summary');
  if(await closed.count()) await closed.click();
  return reply.first();
}

export async function writeFirstStop(page,words) {
  const reply=step=>page.locator('[data-act="opening:'+step+'"]');
  await reply('interest:own').click();
  await page.locator('#opening-intent').fill(words);
  await reply('answer').click();
  await reply('confirm').click();
  await page.getByRole('button',{name:'收好路引',exact:true}).waitFor();
}
