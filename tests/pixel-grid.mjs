import assert from 'node:assert/strict';
import path from 'node:path';
// Check the actual Phaser framebuffer, not the separately rendered accessible HTML text.
export async function inspectGrid(page,art,label) {
  const initial=page.viewportSize(),results=[];
  try {
    for(const [width,height,zoom] of [[928,680,2],[1280,900,3],[1920,1080,4]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(([w,h])=>Array.from(document.querySelectorAll('canvas')).some(c=>
        c.width===w&&c.height===h),[width,height]);
      await page.waitForTimeout(180);
      await page.screenshot({path:path.join(art,label+'-'+zoom+'x.png')});
      results.push(await page.evaluate(([w,h,z])=>{
        const canvas=Array.from(document.querySelectorAll('canvas')).find(c=>c.width===w&&c.height===h);
        const d=new Uint32Array(canvas.getContext('2d').getImageData(0,0,w,h).data.buffer);
        const rows=new Array(z).fill(0),columns=new Array(z).fill(0);
        const opaque=d.every(c=>c>>>24===255);
        for(let y=1;y<h;y++) for(let x=1;x<w;x++) {
          const i=x+y*w;
          if(d[i]!==d[i-w]) rows[y%z]++;
          if(d[i]!==d[i-1]) columns[x%z]++;
        }
        const ratio=a=>Math.max(...a)/a.reduce((x,y)=>x+y,0);
        return {width:w,height:h,zoom:z,opaque,projection:getComputedStyle(canvas).getPropertyValue('--tile-size'),alignedX:ratio(columns),alignedY:ratio(rows),rows,columns};
      },[width,height,zoom]));
    }
  } finally {await page.setViewportSize(initial);await page.waitForTimeout(220);}
  for(const result of results) assert.ok(result.opaque && result.alignedX>.97&&result.alignedY>.97,JSON.stringify(results));
  return results;
}

