import {finishLandscape,settingFor} from './landscape-art';
import type {Light} from '../contracts/landscape';
import {sandFloor} from './oasis-art';
import {rockFloor} from './quarry-floor';
import { TILE, type Region } from '../../content/seed/regions';
import { Pixels, noise, random } from './pixels';
import { finishGround, isHeath } from './world-ink';
import legacyVillageGroundUrl from './assets/white-village/ground.png';
import villageGroundUrl from './assets/adventure/ground.png';

export { villageGroundUrl, legacyVillageGroundUrl };
export const villageGroundKey = 'whitebriar-adventure-v1/ground';
export const legacyVillageGroundKey = 'village-ground';
export const legacyVillageGround = (region: Region, sheet: CanvasImageSource) => villageGround(region, sheet, true);

const meadowInk: Record<number,number> = {
  0x57975b:0x688a62, 0x54a35c:0x769665, 0x467949:0x597951, 0x64714b:0x6e7952,
  0x3b8356:0x547859, 0xaac37d:0xa4ad70, 0x58ae55:0x829969, 0xaaa248:0xb0a16b,
  0xd9a273:0xc4a078, 0xdba374:0xc6a27a, 0xdda475:0xc7a37b, 0xdfa576:0xc9a47c,
  0xb89b67:0xa89468,
};
const heathInk: Record<number,number> = {
  0x57975b:0x626e68, 0x54a35c:0x6f796d, 0x467949:0x56625f, 0x64714b:0x646c60,
  0x3b8356:0x596860, 0xaac37d:0x8c9076, 0x58ae55:0x737d6f, 0xaaa248:0x8f896e,
};

function gradeGround(pixels:Pixels, palette:Record<number,number>) {
  const {ctx,canvas}=pixels;
  const data=ctx.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<data.data.length;i+=4) {
    const ink=palette[data.data[i]*65536+data.data[i+1]*256+data.data[i+2]];
    if(ink===undefined) continue;
    data.data[i]=ink>>16;data.data[i+1]=(ink>>8)&255;data.data[i+2]=ink&255;
  }
  ctx.putImageData(data,0,0);
}

export function villageGround(region: Region, sheet: CanvasImageSource, legacy = false, light?:Light) {
  const grid = region.grid!;
  const ground = new Pixels(grid.width * TILE, grid.height * TILE);
  const pass=!legacy && isHeath(region);
  const habitat=legacy ? undefined : settingFor(region).kind;
  const woodland=habitat==='wood';
  const trackSand=woodland||habitat==='mill';
  const yard=!legacy && !pass && !trackSand && habitat!=='quarry' && habitat!=='quay';
  const sand=(kind:string)=>kind==='s';
  const ctx = ground.ctx;
  const tile = (x: number, y: number) => grid.terrain[Math.max(0, Math.min(grid.height - 1, y))][Math.max(0, Math.min(grid.width - 1, x))];
  const stamp = (col: number, row: number, x: number, y: number) =>
    ctx.drawImage(sheet, col * TILE, row * TILE, TILE, TILE, x, y, TILE, TILE);
  const road = (kind: string) => kind === 'p' || kind === 'b' || (trackSand||yard) && kind==='s';
  const stream = (kind: string) => kind === 'w' || kind === 'b';

  // Interpolate adjacent tile centres so the footpath and stream bend between walkable cells.
  function coverage(px: number, py: number, matches: (kind: string) => boolean) {
    const gx = px / TILE - .5, gy = py / TILE - .5;
    const x = Math.floor(gx), y = Math.floor(gy), u = gx - x, v = gy - y;
    const top = +matches(tile(x, y)) * (1 - u) + +matches(tile(x + 1, y)) * u;
    const bottom = +matches(tile(x, y + 1)) * (1 - u) + +matches(tile(x + 1, y + 1)) * u;
    return top * (1 - v) + bottom * v;
  }
  for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
    const rng = random(Math.floor(noise(x, y, region.seed) * 1e9));
    const left = x * TILE, top = y * TILE, kind = tile(x,y);
    if (kind === 'c') {
      if(pass||trackSand) {
        ground.rect(left,top,TILE,TILE,'#666c69');
        for(let row=0;row<2;row++) {
          const split=5+Math.floor(rng()*7);
          const tones=trackSand?['#9d8c72','#b0a084','#95988a','#808881']:['#828885','#898d88','#7c8682','#93958d'];
          const choose=()=>tones[Math.floor(rng()*tones.length)];
          ground.rect(left,top+row*8,split-1,7,choose());
          ground.rect(left+split,top+row*8,TILE-split,7,choose());
          if(rng()>.57) ground.rect(left+split+1,top+row*8,TILE-split-2,1,'#a1a097');
          if(rng()>.78) ground.rect(left+2,top+row*8+4,3,1,'#747e7a');
        }
        continue;
      }
      if(yard) {
        // Stagger larger flagstones and retain a few chips and grassy joints.
        const edge=tile(x-1,y)!=='c'||tile(x+1,y)!=='c'||tile(x,y-1)!=='c'||tile(x,y+1)!=='c';
        ground.rect(left,top,TILE,TILE,'#9d8c72');
        for(let row=0;row<2;row++){
          const v=top+row*8,cut=(row===0?8:3)+Math.floor(rng()*5);
          for(const [a,w]of [[left,cut-1],[left+cut,TILE-cut]]){
            const color=rng()<.22?'#b0a084':'#c3b493';
            ground.rect(a,v+1,w,5,color);ground.rect(a+1,v,w-2,7,color);
            if(rng()<.55)ground.rect(a+1,v,w-2,1,'#dacd9f');
            if(rng()<.3)ground.rect(a+1,v+3,2,1,'#b0a084');
          }
          if(edge && rng()>.68){
            const u=left+cut-1;
            ground.rect(u-1,v+5,4,2,'#6e7952');
            ground.line(u,v+5,u-1,v+3,'#91a864');ground.rect(u+1,v+4,1,1,'#a4b66f');
          }
        }
        continue;
      }
      ground.rect(left, top, TILE, TILE, legacy ? '#aca38c' : '#83775e');
      for (let row = 0; row < 4; row++) {
        for (let column = -1; column < 2; column++) {
          const start = column * 8 + (row % 2) * 4;
          const from = Math.max(0, start), to = Math.min(TILE, start + 7);
          if (from >= to) continue;
          const tones = legacy ? ['#c4b69a', '#d2c3a6', '#bfb09a'] : ['#b1a48a', '#b7aa91', '#a79c86'];
          ground.rect(left + from, top + row * 4, to - from, 3, tones[Math.floor(rng() * tones.length)]);
        }
      }
      continue;
    }
    if (kind === 's' && !trackSand && !yard) {
      ground.rect(left, top, TILE, TILE, '#dac79d');
      for (let speck = 0; speck < 4; speck++) {
        ground.rect(left + Math.floor(rng() * 14), top + Math.floor(rng() * 16), 2, 1, '#beaa83');
      }
      continue;
    }
    stamp(0, 0, left, top);
    if (rng() < .35) stamp(1 + Math.floor(rng() * 7), 0, left, top);

    const dirt = rng() < .33 ? 1 + Math.floor(rng() * 3) : 0;
    const water = Math.floor(rng() * 4), ripples = rng() < .35;
    for (let dy = 0; dy < TILE; dy += 2) for (let dx = 0; dx < TILE; dx += 2) {
      const px = left + dx, py = top + dy;
      const roughness = .05 * Math.sin(px * .16 + Math.cos(py * .08)) + .025 * Math.cos(py * .31)
        + (legacy?0:(noise(px,py,region.seed)-.5)*.11);
      const bank = coverage(px + 1, py + 1, stream) + roughness;
      const path = coverage(px + 1, py + 1, road) + roughness;
      if (bank > .46) {
        if (bank < .54) ground.rect(px, py, 2, 2, legacy ? '#a09e64' : '#a2855d');
        else if (bank < .64) ground.rect(px, py, 2, 2, legacy ? '#bbdac0' : '#64b6bf');
        else if (ripples) ctx.drawImage(sheet, water * TILE + dx, 2 * TILE + dy, 2, 2, px, py, 2, 2);
        else ctx.drawImage(sheet, 0, 2 * TILE, 1, 1, px, py, 2, 2);
      } else if (path > .48) {
        const dust=yard && kind==='s'?coverage(px+1,py+1,sand)+roughness:0;
        if(dust>.74 && path>.64)ground.rect(px,py,2,2,noise(px>>2,py>>2,region.seed)>.8?'#d3af80':'#daba8d');
        else if (path < .54) ground.rect(px, py, 2, 2, legacy ? '#c5b980' : '#b89b67');
        else ctx.drawImage(sheet, dirt * TILE + dx, TILE + dy, 2, 2, px, py, 2, 2);
      }
    }
  }
  if(!legacy) gradeGround(ground,pass?{...meadowInk,...heathInk}:meadowInk);
  // Broken wheel tracks lead away from the inn and converge on the merchant's cart.
  const rng = random(region.seed);
  for (let x = 4 * TILE; region.id === 'whitebriar' && x < ground.canvas.width; x += 3 + Math.floor(rng() * 6)) {
    const turn = (x - 370) / 42;
    const centre = Math.round(12.3 * TILE + Math.sin(x / 41) * 3 - 7 * Math.exp(-turn * turn));
    for (const offset of [-6, 6]) if (rng() > .22)
      ground.rect(x, centre + offset, 2 + rng() * 3, 1, legacy?'#c9ad79':'#ad8c67');
  }
  if(yard && region.episode){
    // Only wear broad, continuous tracks. Narrow paths, clues and crossings
    // keep their own silhouettes, including at a junction.
    for(let y=1;y<grid.height-1;y++) for(let x=0;x<grid.width;x++){
      if([y-1,y,y+1].some(v=>tile(x,v)!=='p') || tile(x,y-2)==='p')continue;
      const left=x*TILE,top=y*TILE+8;
      for(let u=left;u<left+13;u+=3){
        const v=top+Math.round(Math.sin((u+region.seed%37)/31)*2);
        for(const offset of [-6,6])if(rng()>.3){
          ground.rect(u,v+offset,2+rng()*2,1,'#b99670');
          if(rng()>.5)ground.rect(u,v+offset+1,3,1,'#d3af80');
        }
      }
    }
  }
  if(!legacy && region.id==='whitebriar') {
    // Scuffed stepping stones lead from the main road to the guide and break up the bare junction.
    for(const [x,y,w] of [[223,192,8],[228,184,9],[222,177,6],[231,170,5],[218,167,4],[249,171,5]]) {
      ground.poly([[x,y],[x+2,y-2],[x+w-1,y-2],[x+w,y],[x+w-2,y+2],[x+1,y+2]],'#ac916e');
      ground.line(x+2,y-2,x+w-2,y-2,'#d8ba90');
    }
  }
  if(!legacy) {
    if(habitat==='quarry') rockFloor(ground,region);
    if(habitat==='oasis')sandFloor(ground,region);
    finishGround(ground,region,habitat==='oasis');
    return finishLandscape(ground,region,light);
  }
  for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
    if (tile(x, y) !== 'b') continue;
    const left = x * TILE, top = y * TILE;
    ground.rect(left, top, TILE, TILE, '#946e55');
    for (let plank = 0; plank < 4; plank++) {
      const px = left + 4 * plank;
      ground.rect(px, top, 3, TILE, (plank+x)%3 === 0 ? '#c0976f' : '#d0a578');
      ground.rect(px, top, 1, TILE, '#dcb783');
    }
    for (const edge of [-1,1]) {
      if (tile(x, y + edge) === 'b') continue;
      const py = top + (edge < 0 ? 1 : TILE-3);
      ground.rect(left, py, TILE, 3, '#956b56');
      ground.rect(left, py, TILE, 1, '#e0b98c');
      for (const side of [-1,1]) if (tile(x+side, y) !== 'b') {
        // Terminate the rail with the carved end post from the bridge sheet.
        ctx.drawImage(sheet, 2, 3*TILE, 4, 5, left+(side<0?0:TILE-4), py-2, 4, 5);
      }
    }
  }
  return ground.canvas;
}
