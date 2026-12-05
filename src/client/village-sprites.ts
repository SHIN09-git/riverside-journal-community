import villageSheetUrl from './assets/white-village/sprites.png';
import peopleSheetUrl from './assets/white-village/people.png';
import propsSheetUrl from './assets/white-village/props.png';
import type { Direction, ObjectKind, Prop } from '../../content/seed/regions';
import type { AppearanceId } from '../contracts/people';

export { peopleSheetUrl, propsSheetUrl, villageSheetUrl };

type SpriteRect = readonly [x: number, y: number, width: number, height: number];

const villageFrames = {
  inn: [[0, 0, 116, 86]],
  watch: [[118, 0, 64, 65]],
  granary: [[184, 0, 64, 58]],
  orchard: [[0, 88, 26, 31]],
  chicken: [[28, 88, 16, 16], [46, 88, 16, 16]],
  coop: [[64, 88, 32, 38]],
  beds: [[98, 88, 32, 26]],
  fence: [[132, 88, 32, 16]],
  basket: [[166, 88, 16, 16]],
  'empty-sack': [[184, 88, 16, 16]],
} as const satisfies Record<string, readonly [SpriteRect, ...SpriteRect[]]>;

export type VillageSprite = keyof typeof villageFrames;

function crop(texture: CanvasImageSource, [x,y,width,height]: SpriteRect): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingEnabled = false;
  context.drawImage(texture, x, y, width, height, 0, 0, width, height);
  return canvas;
}

// Published legacy maps retain their original display sizes. New scenes use native slices.
function legacyStretch(canvas: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
  if (canvas.width===width && canvas.height===height) return canvas;
  const result=document.createElement('canvas');
  result.width=width;
  result.height=height;
  const context=result.getContext('2d')!;
  context.imageSmoothingEnabled=false;
  context.drawImage(canvas,0,0,width,height);
  return result;
}

export function villageFrame(texture: CanvasImageSource, kind: VillageSprite, frame = 0): HTMLCanvasElement {
  const frames = villageFrames[kind];
  return crop(texture, frames[frame % frames.length] ?? frames[0]);
}

const peopleRows = {
  hero: 0, elder: 1, merchant: 2, ferryman: 3, headcloth: 4, braid: 5,
  'reed-cape': 6, 'red-satchel': 7, ivy: 8, rowan: 9, mara: 10
} satisfies Record<'hero' | AppearanceId, number>;
const directions = { down: 0, up: 1, left: 2, right: 3 };
export type VillagePerson = keyof typeof peopleRows;

export function villagePerson(texture: CanvasImageSource, who: VillagePerson, direction: Direction = 'down', stride = 0) {
  const col = who === 'hero' ? directions[direction] * 3 + stride : 0;
  return legacyStretch(crop(texture, [col * 32, peopleRows[who] * 34, 32, 34]), 24, 27);
}

const builtProps: Partial<Record<Prop['kind'], readonly [SpriteRect, number, number]>> = {
  cottage: [villageFrames.watch[0], 80, 81],
  lodge: [villageFrames.inn[0], 100, 74],
  fence: [[132, 88, 17, 16], 17, 16],
  garden: [villageFrames.beds[0], 48, 26],
};

export function villageProp(village: CanvasImageSource, props: CanvasImageSource, kind: Prop['kind'], variant: number) {
  const built = builtProps[kind];
  if (built) return legacyStretch(crop(village, built[0]),built[1],built[2]);
  if (kind === 'oak') return variant % 2 === 0 ? crop(props, [0, 0, 32, 32]) : villageFrame(village, 'orchard');
  if (kind === 'rock') return crop(props, [variant % 2 === 0 ? 32 : 48, 0, 16, 16]);
  if (kind === 'log') return legacyStretch(crop(props, [64, 0, 16, 16]), 24, 18);
  if (kind === 'dock') return crop(props, [80, 0, 48, 16]);
  if (kind === 'crate') return crop(props, [96, 32, 16, 16]);
}

export function villagePlace(props: CanvasImageSource, kind: ObjectKind, spent: boolean) {
  if (kind === 'chest') return crop(props, [spent ? 16 : 0, 32, 16, 24]);
  if (kind === 'grain') return legacyStretch(crop(props, [spent ? 48 : 32, 32, 16, 16]), 24, 24);
  if (kind === 'herb') return legacyStretch(crop(props, [spent ? 80 : 64, 32, 16, 16]), 20, 20);
}
