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

// Fixtures run on a blank page before the client can set data-installation.
// Ask the same server for its ID. Only the Vite development host has a fixed ID.
export async function seedProfileWorld(page, state, {events=[], preserve=false, dev=false}={}) {
  const installation=dev ? 'development' :
    (await (await page.request.get(new URL('/build.json',page.url()).href)).json()).installation;
  if (!installation) throw Error('测试存档缺少安装标识。');
  await page.evaluate(({installation, state, events, preserve})=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('riverside-journal@'+installation,2);
    open.onupgradeneeded=()=>{
      const db=open.result;
      if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds');
      if (!db.objectStoreNames.contains('author_outbox')) {
        db.createObjectStore('author_outbox',{keyPath:['worldId','branchId','eventId']})
          .createIndex('by_sequence',['worldId','branchId','eventSeq']);
      }
    };
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result, tx=db.transaction(['worlds','author_outbox'],'readwrite');
      const worlds=tx.objectStore('worlds'), current=worlds.get('current');
      current.onsuccess=()=>{
        if (preserve && current.result!==undefined) return;
        worlds.put(state,'current');
        for(const event of events) tx.objectStore('author_outbox').put(event);
      };
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),{installation, state, events, preserve});
}

export function readSavedWorld(page,slot='current') {
  return readGameData(page,'worlds',slot);
}

export function readGameData(page,store,key) {
  return page.evaluate(({store,key}) => new Promise((resolve,reject) => {
    const installation = document.documentElement.dataset.installation;
    const request = indexedDB.open('riverside-journal' + (installation ? '@' + installation : ''));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(store)) { db.close(); resolve(undefined); return; }
      const tx = db.transaction(store,'readonly');
      const rows=tx.objectStore(store);
      const entry = key===undefined ? rows.getAll() : rows.get(key);
      tx.oncomplete = () => { db.close(); resolve(entry.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }),{store,key});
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
