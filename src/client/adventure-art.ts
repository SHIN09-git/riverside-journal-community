import type { Direction, Prop, Region } from '../../content/seed/regions';
import type { VillagePerson, VillageSprite } from './village-sprites';
import { propArt } from './scenery';
import { Pixels, noise } from './pixels';
import {goodsArt} from './goods-art';
import {hamletBuilding} from './hamlet-art';
import { characterBundles, grovePieces, LEGACY_PRESENTATION, propSlices, propVariants, type CharacterBundle,
  type CharacterExpression } from '../contracts/assets';
import {windGap,paradeStone} from './pass-art';
import {passLedges} from '../../content/seed/white-maps';

export const adventureAssets = {
  bridge:'bridge', chest:'chest', chicken:'chicken', decor:'decor', fence:'fences', house:'house', oak:'oak',
  smallOak:'small-oak', cliff:'cliff', player:'player', playerActions:'player-actions', skeleton:'skeleton', slime:'slime',
  soldierIdle:'soldier-idle', soldierWalk:'soldier-walk', soldierAttack:'soldier-attack', soldierHurt:'soldier-hurt',
  soldierDeath:'soldier-death', npcs:'npcs'
} as const;
export type AdventureImage = (sheet: string) => CanvasImageSource;
type Rectangle = readonly [number, number, number, number];
type Slice = readonly [string, Rectangle];

export function usesAdventure(region: Region) {
  return region.presentationProfile !== LEGACY_PRESENTATION;
}

export function cut(image: CanvasImageSource, rect: Rectangle, mirror = false) {
  const [x, y, w, h] = rect;
  const p = new Pixels(w, h);
  if (mirror) {
    p.ctx.translate(w, 0);
    p.ctx.scale(-1, 1);
  }
  p.ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
  return p.canvas;
}

const heading = { down: 0, right: 1, left: 1, up: 2 };
export function adventurePlayer(source: CanvasImageSource, direction: Direction, action: 'idle' | 'walk' | 'attack', frame: number) {
  const row = heading[direction] + { idle: 0, walk: 3, attack: 6 }[action];
  // The sword extends below the feet in some poses. Keep the full canvas and set the world origin to (16, 25).
  return cut(source, [frame * 32, row * 32, 32, 32], direction === 'left');
}

type Resident = Exclude<VillagePerson, 'hero'>;

export function adventurePerson(source: CanvasImageSource, who: Resident, bundle=characterBundles.get(who)! as CharacterBundle, frame=0) {
  return cut(source, bundle.version===2?bundle.frames[frame]:bundle.frameRect);
}

export function adventurePortrait(source: CanvasImageSource, who: Resident, bundle=characterBundles.get(who)! as CharacterBundle,
  expression:CharacterExpression='neutral') {
  return cut(source, bundle.version===2?bundle.expressions[expression]:bundle.portraitRect);
}

export function adventureGather(source: CanvasImageSource, frame: number) {
  // The two front-facing tending frames fit 48 pixels while their stance stays at (24, 33).
  return cut(source, [frame * 48, 6 * 48, 48, 48]);
}

export const soldierActions = {
  idle: ['soldierIdle', 6], walk: ['soldierWalk', 8], attack: ['soldierAttack', 6],
  hurt: ['soldierHurt', 4], death: ['soldierDeath', 4],
} as const;
export function adventureSoldier(image: AdventureImage, action: keyof typeof soldierActions, frame: number, left: boolean) {
  const [sheet, count] = soldierActions[action];
  // The authored baseline is (49,60) in the 100×100 cell, even when the blade reaches outside the torso.
  return cut(image(adventureAssets[sheet]), [frame % count * 100 + 25, 32, 48, 28], left);
}

export function adventureCreature(image: AdventureImage, mark: boolean, active: boolean, frame: number, direction: Direction = 'down', hurt = false) {
  if (!mark) return cut(image('slime'), [frame % (active ? 8 : 4) * 64 + 16, (active ? 64 : 0) + 10, 32, 32]);
  const row = heading[direction] + (hurt ? 7 : active ? 3 : 0);
  return cut(image('skeleton'), [frame % (hurt ? 4 : 6) * 32, row * 32, 32, 32], direction === 'left');
}

export const adventureVariants = propVariants;
function from(image: AdventureImage, [sheet, rect]: Slice) {
  return cut(image(sheet), rect);
}

export function adventureProp(image: AdventureImage, kind: Prop['kind'], variant: number) {
  if(kind==='crate'||kind==='barrel') return goodsArt(kind);
  const grove = grovePieces(kind);
  if (grove) {
    const halfWidth = Math.max(...grove.map(({x,rect})=>Math.abs(x)+rect[2]/2));
    const height = Math.max(...grove.map(({y,rect})=>rect[3]-y));
    const p = new Pixels(halfWidth*2,height);
    for(const {asset,rect:[sx,sy,w,h],x,y} of grove)
      p.ctx.drawImage(image(asset),sx,sy,w,h,halfWidth+x-w/2,height+y-h,w,h);
    return p.canvas;
  }
  const slices = propSlices[kind];
  return slices ? from(image, slices[variant % slices.length] ?? slices[0]) : propArt(kind, variant);
}

export function adventureYard(image: AdventureImage, kind: VillageSprite|'mill', frame: number) {
  if (kind === 'inn' || kind === 'watch' || kind === 'granary' || kind==='mill')
    return hamletBuilding(adventureProp(image,'cottage',0),kind);
  if (kind === 'chicken') return from(image, ['chicken', [frame * 32 + 7, 8, 18, 17]]);
  if (kind === 'fence') return adventureProp(image, 'fence', 0);
  if (kind === 'basket'||kind==='empty-sack') return goodsArt(kind);
  if (kind === 'beds') return propArt('garden', 0);
  if (kind === 'coop') {
    const p = new Pixels(32,30);
    p.oval(16,27,13,2,'#38613c');
    p.rect(5,12,23,14,'#492f31');
    p.rect(6,13,21,10,'#aa6846');
    for(const x of [8,13,19,24]) p.rect(x,13,1,10,'#765043');
    p.rect(14,17,8,9,'#4c302b');
    p.rect(16,24,4,5,'#b18559');
    p.poly([[2,12],[9,4],[25,4],[30,13],[3,15]],'#263b45');
    p.poly([[4,12],[10,5],[24,5],[28,12]],'#395c62');
    for(const x of [8,13,18,23]) p.line(x,12,x+2,6,'#294754');
    p.rect(7,24,2,4,'#583d37');
    p.rect(24,24,2,4,'#583d37');
    return p.canvas;
  }
}

export function adventureGatherable(image: AdventureImage, kind: 'grain' | 'herb', spent: boolean) {
  const slice: Slice = kind === 'grain' ? ['decor',[80,32,16,16]] : ['decor',[48,16,16,16]];
  if (!spent) return from(image, slice);
  const p = new Pixels(16,16);
  p.rect(5,13,7,2,'#826044');
  p.rect(7,10,1,3,kind==='grain'?'#d7ab5c':'#6bab70');
  p.rect(9,12,1,2,kind==='grain'?'#bf935b':'#569067');
  return p.canvas;
}

export function adventureChest(image: AdventureImage, spent: boolean) {
  if (!spent) return from(image, ['chest', [0, 0, 16, 16]]);
  const p = new Pixels(16, 16);
  p.ctx.drawImage(image('chest'), 0, 6, 16, 10, 0, 6, 16, 10);
  p.rect(1, 1, 14, 6, '#48313a');
  p.rect(2, 2, 12, 4, '#985f45');
  p.rect(3, 6, 10, 3, '#31232d');
  p.rect(7, 5, 2, 3, '#a1c9c4');
  return p.canvas;
}

export function passCliffs(canvas: HTMLCanvasElement, image: AdventureImage, region: Region) {
  const grid = region.grid!, ctx = canvas.getContext('2d')!;
  const p=new Pixels(canvas.width,canvas.height);
  const above=passLedges.north*16, below=(passLedges.south+1)*16;
  windGap(p,above,below);
  ctx.drawImage(p.canvas,0,0);

  const sheet = cut(image('cliff'),[0,0,48,48]), tiles=sheet.getContext('2d')!;
  const ink=tiles.getImageData(0,0,48,48);
  for(let i=0;i<ink.data.length;i+=4) {
    const r=ink.data[i],g=ink.data[i+1],b=ink.data[i+2];
    if(r===62 && g===137 && b===72) ink.data[i+3]=0;
    else {
      const depth=Math.round(.30*r+.50*g+.20*b);
      ink.data[i]=Math.round(27+.65*depth);
      ink.data[i+1]=Math.round(39+.62*depth);
      ink.data[i+2]=Math.round(47+.56*depth);
    }
  }
  tiles.putImageData(ink,0,0);
  for (let x = 0; x < grid.width; x++) {
    ctx.drawImage(sheet,16,0,16,16,x*16,above-16,16,16);
    if(x<23)ctx.drawImage(sheet,16,32,16,16,x*16,below-16,16,16);
  }
  for (let y = passLedges.north; y <= passLedges.south; y++) if (y < 11 || y > 13)
    ctx.drawImage(sheet, 0, 16, 16, 16, 23 * 16, y * 16, 16, 16);
  const stone=new Pixels(canvas.width,canvas.height);
  ctx.drawImage(paradeStone(stone),0,0);
  return canvas;
}
