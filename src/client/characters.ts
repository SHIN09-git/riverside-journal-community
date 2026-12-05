import type { Direction, ObjectKind } from '../../content/seed/regions';
import { Pixels } from './pixels';
import type {AppearanceId} from '../contracts/people';

type Person = 'hero' | AppearanceId;
const people: Record<Person, string[]> = {
  hero: ['#634d3f', '#965d40', '#c68b57', '#3c736b', '#58958a', '#a9c2a0', '#c26c4a'],
  elder: ['#686658', '#a1a08c', '#d5d0b7', '#926748', '#b38453', '#d8b477', '#71895e'],
  merchant: ['#644936', '#995440', '#c87452', '#6f7956', '#94a070', '#bfbe83', '#cba169'],
  ferryman: ['#5d523b', '#9b7c48', '#d6ba78', '#4f7580', '#7ca2a0', '#b3c2aa', '#9c6951'],
  headcloth:['#584c43','#a8a799','#e2dec5','#675b50','#958777','#c5b69a','#ad7646'],
  braid:['#364641','#546252','#879071','#425c76','#668498','#a1b6ad','#cba15a'],
  'reed-cape':['#554c39','#958258','#c9bb80','#7e7950','#a2a174','#d0c68d','#695e4d'],
  'red-satchel':['#50463e','#775a4d','#ac8064','#526956','#78927a','#acbba3','#ae543c'],
  ivy:['#5f392c','#9c5938','#d49559','#295a51','#428674','#78ac74','#bb8b62'],
  rowan:['#3e333e','#53454c','#745f57','#334557','#537387','#9cb7bd','#b4a16e'],
  mara:['#452f36','#69434a','#986067','#683f50','#a25664','#b7787a','#e1b17c']
};
export function personArt(who: Person, facing: Direction = 'down', stride = 0) {
  const p = new Pixels(22, 29),
    [hair, mid, light, coat, shirt, shine, scarf] = people[who];
  const outline = '#384b43',
    skin = '#e8b888',
    facelight = '#f5d09a',
    shade = '#bf8e64';
  p.oval(11, 26, 8, 2, '#748358');
  const lean = stride === 1 ? -1 : stride === 2 ? 1 : 0;
  p.rect(6, 21, 4, 4 + Math.max(0, lean), outline);
  p.rect(12, 21, 4, 4 - Math.min(0, lean), outline);
  p.rect(5, 25 + Math.max(0, lean), 5, 2, '#594c3d');
  p.rect(12, 25 - Math.min(0, lean), 5, 2, '#594c3d');
  p.rect(6, 25 + Math.max(0, lean), 3, 1, '#a68256');
  p.rect(13, 25 - Math.min(0, lean), 3, 1, '#a68256');
  p.poly(
    [
      [8, 13],
      [14, 13],
      [17, 16],
      [18, 21],
      [15, 22],
      [15, 24],
      [6, 24],
      [6, 22],
      [3, 21],
      [4, 16]
    ],
    outline
  );
  p.poly(
    [
      [8, 14],
      [14, 14],
      [16, 17],
      [17, 20],
      [14, 21],
      [14, 23],
      [7, 23],
      [6, 20],
      [4, 20],
      [6, 16]
    ],
    coat
  );
  p.rect(7, 15, 7, 6, shirt);
  p.rect(6, 17, 2, 5, shine);
  p.rect(5, 20, 2, 2, skin);
  p.rect(15, 20, 2, 2, shade);
  p.rect(7, 22, 8, 1, '#865f41');
  p.rect(10, 22, 2, 1, '#dfb768');
  p.rect(6, 5, 10, 9, outline);
  p.rect(5, 7, 12, 4, hair);
  p.rect(7, 6, 8, 7, skin);
  p.rect(8, 7, 5, 5, facelight);
  p.rect(7, 12, 7, 2, shade);
  p.poly(
    [
      [5, 8],
      [5, 4],
      [7, 4],
      [7, 2],
      [13, 2],
      [15, 4],
      [17, 4],
      [17, 8],
      [14, 9],
      [13, 7],
      [11, 7],
      [10, 6],
      [9, 8],
      [7, 8],
      [7, 10],
      [5, 10]
    ],
    hair
  );
  p.rect(7, 4, 8, 2, mid);
  p.rect(8, 3, 5, 1, light);
  p.rect(6, 6, 5, 1, mid);
  p.rect(13, 6, 2, 2, mid);
  if (facing === 'up') {
    p.rect(6, 7, 11, 5, hair);
    p.rect(7, 7, 8, 3, mid);
    p.rect(8, 11, 6, 2, hair);
  } else if (facing === 'left' || facing === 'right') {
    const left = facing === 'left',
      xx = left ? 6 : 14;
    p.rect(xx, 9, 2, 2, outline);
    p.rect(left ? 4 : 16, 11, 2, 2, skin);
    p.rect(left ? 13 : 6, 8, 3, 5, hair);
    p.rect(left ? 13 : 6, 8, 2, 3, mid);
  } else {
    p.rect(8, 9, 1, 2, outline);
    p.rect(13, 9, 1, 2, outline);
    p.rect(10, 12, 3, 1, '#b77f60');
  }
  p.rect(7, 14, 8, 2, scarf);
  p.rect(13, 16, 2, 4, scarf);
  if (who === 'hero') {
    p.line(6, 16, 14, 22, '#805c3e');
    p.rect(13, 20, 5, 4, '#78563d');
    p.rect(13, 20, 4, 2, '#d4a56a');
  } else if (who === 'elder') {
    p.oval(13, 3, 4, 3, hair);
    p.oval(12, 2, 3, 2, light);
    p.rect(8, 16, 5, 7, '#d2bc8b');
  } else if (who === 'merchant') {
    p.rect(5, 4, 12, 3, mid);
    p.rect(6, 3, 10, 2, light);
    p.rect(7, 12, 8, 2, hair);
    p.rect(9, 13, 4, 2, mid);
  } else if(who==='ferryman') {
    p.rect(2, 5, 18, 2, mid);
    p.rect(5, 3, 12, 3, light);
    p.rect(7, 1, 8, 3, mid);
    p.rect(8, 1, 6, 1, light);
  } else if(who==='headcloth') {
    p.poly([[3,7],[5,3],[9,1],[15,1],[17,4],[15,7],[9,5]],light);
    p.line(6,4,14,3,mid);p.poly([[5,5],[3,8],[1,14],[4,13],[7,6]],mid);
    p.rect(7,16,7,8,'#d4c8a6');p.rect(10,17,1,6,'#b6a88b');p.line(16,21,20,15,'#6b6556');
  } else if(who==='braid') {
    p.line(5,7,4,17,hair);p.line(4,16,6,21,hair);
    for(const [x,y] of [[4,11],[3,14],[4,17],[5,19]]) p.rect(x,y,3,3,mid);
    p.rect(5,21,3,2,scarf);p.rect(13,16,6,6,'#907049');p.line(14,17,19,20,'#c4a46a');
    p.line(15,17,17,11,'#51815c');p.rect(17,11,3,2,'#8fae67');
  } else if(who==='reed-cape') {
    p.poly([[2,8],[6,2],[11,0],[17,3],[20,9],[14,7],[7,6]],mid);
    p.poly([[5,13],[2,16],[0,22],[4,21],[6,24],[10,18],[16,23],[21,22],[17,14]],shirt);
    for(const x of [3,6,10,14,17]) p.line(10,14,x,21,light);
  } else {
    p.rect(5,3,10,3,mid);p.rect(3,6,16,2,hair);p.rect(12,3,4,2,scarf);
    p.line(5,14,15,21,'#734d3a');p.line(6,14,16,21,scarf);
    p.rect(12,19,8,6,'#713f34');p.rect(13,19,7,4,scarf);p.rect(15,20,2,1,'#e3b779');
  }
  return p.canvas;
}
export function creatureArt(marked=false) {
  const p = new Pixels(25, 22);
  if(marked) {
    p.oval(12,19,11,2,'#697556');
    for(const x of [3,6,14,17]) {
      p.line(x+1,14,x-2,18,'#553e35');p.rect(x-3,18,3,2,'#634b3d');
    }
    p.oval(12,13,8,5,'#594338');p.oval(12,11,8,5,'#af6847');
    p.oval(10,9,6,2,'#db9f61');p.rect(8,5,1,4,'#85643d');p.line(9,7,15,3,'#a29254');
    p.rect(6,12,2,3,'#392f2c');p.rect(15,12,2,3,'#392f2c');
    for(const x of [0,19]) {
      p.rect(x+1,9,4,5,'#794c38');p.rect(x,6,2,5,'#cb8051');p.rect(x+3,7,2,3,'#ecc183');
    }
    return p.canvas;
  }
  p.oval(13, 19, 10, 2, '#71835b');
  p.oval(12, 14, 10, 6, '#405f4a');
  p.oval(12, 13, 10, 5, '#6d9758');
  p.oval(10, 11, 7, 4, '#92b563');
  p.oval(9, 10, 4, 2, '#b1c67a');
  p.rect(5, 14, 2, 3, '#354d41');
  p.rect(13, 14, 2, 3, '#354d41');
  p.rect(8, 17, 3, 1, '#6e6546');
  p.line(11, 8, 14, 3, '#537b4f');
  p.oval(15, 4, 3, 2, '#789956');
  p.rect(15, 3, 2, 1, '#bed380');
  p.oval(9, 6, 3, 2, '#769652');
  p.rect(7, 5, 2, 1, '#afc575');
  return p.canvas;
}
export function placeArt(kind: ObjectKind | 'drop', spent = false) {
  if (kind === 'elder' || kind === 'merchant' || kind === 'ferryman') return personArt(kind);
  const p = new Pixels(30, 30),
    x = 15,
    y = 24;
  if (kind === 'grain') {
    p.oval(x, y, 10, 3, '#899558');
    for (let i = 0; i < 7; i++) {
      const xx = x - 8 + i * 2.5,
        top = y - (spent ? 2 : 10 + ((i * 7) % 8));
      p.line(xx, y, xx + 2, top, '#907e43');
      p.line(xx + 1, y, xx + 3, top, '#c1a052');
      if (!spent)
        for (let j = 0; j < 3; j++) {
          p.rect(xx + 1, top + j * 2, 3, 2, '#bc9148');
          p.rect(xx, top + j * 2 - 1, 2, 2, '#edc667');
          p.rect(xx + 3, top + j * 2 - 2, 2, 2, '#f4db85');
          p.rect(xx + 2, top - 3, 1, 3, '#e9cc75');
        }
    }
  } else if (kind === 'herb' || kind === 'drop') {
    p.oval(x, y, 7, 2, '#82905e');
    for (let i = 0; i < (spent ? 2 : 5); i++) {
      const xx = x - 5 + i * 2,
        yy = y - 3 - ((i * 3) % 7);
      p.line(x, y, xx, yy, '#517b53');
      p.oval(xx - 1, yy, 2, 2, '#5b9665');
      p.rect(xx - 2, yy - 1, 2, 1, '#a6cb83');
      if (!spent) {
        p.rect(xx, yy - 3, 2, 2, '#bea5c6');
        p.rect(xx, yy - 4, 1, 1, '#e5ccca');
      }
    }
  } else if (kind === 'chest') {
    p.oval(x, y, 10, 2, '#79865b');
    p.rect(5, 13, 20, 12, '#675640');
    p.rect(6, 15, 18, 8, '#a97c4a');
    p.poly(
      [
        [5, 14],
        [6, 9],
        [9, 7],
        [22, 7],
        [25, 10],
        [25, 15]
      ],
      '#785a41'
    );
    p.rect(7, 10, 16, 4, spent ? '#554d3d' : '#bd8b52');
    p.rect(8, 8, 14, 2, '#cda365');
    p.rect(8, 10, 2, 13, '#d1b172');
    p.rect(20, 10, 2, 13, '#d1b172');
    p.rect(6, 15, 18, 2, '#6d5740');
    p.rect(13, 15, 4, 4, '#e0bf70');
    p.rect(15, 16, 1, 2, '#806647');
  } else if (kind === 'rest') {
    p.oval(x, y, 10, 3, '#869162');
    for (const [xx, yy] of [
      [7, 22],
      [10, 25],
      [17, 25],
      [21, 22],
      [10, 20],
      [19, 20]
    ]) {
      p.oval(xx, yy, 3, 2, '#818978');
      p.rect(xx - 1, yy - 1, 3, 1, '#c2bea0');
    }
    p.line(9, 23, 20, 20, '#7a5941');
    p.poly(
      [
        [10, 21],
        [11, 15],
        [13, 17],
        [15, 8],
        [17, 15],
        [19, 13],
        [20, 20],
        [17, 23],
        [13, 23]
      ],
      '#ca7745'
    );
    p.poly(
      [
        [13, 21],
        [15, 15],
        [16, 18],
        [18, 17],
        [17, 22]
      ],
      '#f5c96a'
    );
  } else if (kind === 'anchor') {
    p.oval(15,25,9,2,'#828c68');
    p.poly([[9,24],[10,11],[14,7],[19,9],[21,24]],'#627568');
    p.poly([[10,23],[11,12],[14,9],[16,10],[16,23]],'#b9bc96');
    p.rect(12,15,5,2,'#684e3c');p.line(14,13,17,16,'#684e3c');
    p.rect(18,10,1,11,'#879885');
  } else if (kind === 'overlook') {
    p.oval(15,25,12,2,'#88906d');
    p.poly([[3,22],[10,17],[22,17],[27,21],[24,25],[6,25]],'#78887a');
    p.line(5,21,22,19,'#c5c4a5');
    p.rect(7,10,3,13,'#7b6246');p.rect(21,9,3,12,'#7b6246');
    p.rect(6,10,19,3,'#8d714c');p.rect(6,10,19,1,'#d2ad75');p.rect(7,14,1,8,'#c4a077');
  } else if (kind === 'sign') {
    p.rect(14, 13, 3, 13, '#725a40');
    p.rect(14, 14, 1, 11, '#c09b67');
    p.poly(
      [
        [5, 10],
        [20, 10],
        [25, 14],
        [20, 18],
        [5, 18]
      ],
      '#816444'
    );
    p.poly(
      [
        [6, 10],
        [20, 10],
        [23, 13],
        [20, 15],
        [6, 15]
      ],
      '#d6ad70'
    );
    p.rect(8, 12, 11, 1, '#a48453');
  }
  return p.canvas;
}
