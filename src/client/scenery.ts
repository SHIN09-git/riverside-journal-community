import type { Prop } from '../../content/seed/regions';
import { Pixels, random } from './pixels';

function tree(kind: 'pine' | 'oak', v: number) {
  const p = new Pixels(46, 55),
    rng = random(145 + v * 379 + (kind === 'oak' ? 48 : 0)),
    cx = 22;
  p.oval(cx + 3, 50, 17, 4, '#748e59');
  p.oval(cx + 2, 50, 12, 3, '#657f50');
  p.poly(
    [
      [17, 50],
      [19, 44],
      [20, 28],
      [25, 28],
      [25, 45],
      [29, 51],
      [24, 50],
      [22, 52]
    ],
    '#5e5842'
  );
  p.rect(21, 39, 2, 11, '#94764b');
  p.rect(23, 38, 2, 9, '#786344');
  if (kind === 'pine') {
    const h = [41, 36, 46, 39][v % 4],
      top = 49 - h;
    const tones = [
      ['#385d4c', '#47785a', '#609068', '#82aa73'],
      ['#3f624e', '#507d59', '#6b9663', '#8bad6e'],
      ['#335b4e', '#40735a', '#55876a', '#74a17b'],
      ['#425f4a', '#527953', '#729660', '#92ac6c']
    ][v % 4];
    for (let i = 3; i >= 0; i--) {
      const half = 5 + i * 3,
        y = top + Math.floor(i * h * 0.147),
        base = y + Math.floor(h * 0.34);
      p.poly(
        [
          [cx, y],
          [cx + half * 0.55, base - 7],
          [cx + half * 0.55 - 1, base - 7],
          [cx + half + 1, base],
          [cx + half - 3, base - 1],
          [cx + half - 2, base + 2],
          [cx + 2, base],
          [cx - 2, base + 3],
          [cx - 7, base + 1],
          [cx - half - 2, base + 2],
          [cx - half + 1, base - 3],
          [cx - half - 1, base - 3]
        ],
        tones[0]
      );
      p.poly(
        [
          [cx, y],
          [cx + 1, base - 6],
          [cx + half - 1, base - 1],
          [cx + 4, base - 3],
          [cx + 4, base],
          [cx - 2, base - 2],
          [cx - 5, base],
          [cx - half, base]
        ],
        tones[1]
      );
      p.poly(
        [
          [cx, y + 1],
          [cx - 1, base - 7],
          [cx - 3, base - 7],
          [cx - 3, base - 4],
          [cx - 7, base - 2],
          [cx - half + 1, base - 2]
        ],
        tones[2]
      );
      p.line(cx - 1, y + 3, cx - Math.floor(half * 0.65), base - 5, tones[3]);
      for (let k = 0; k < half; k++) {
        const x = cx - half + 3 + Math.floor(rng() * (half * 1.5)),
          yy = base - 2 - Math.floor(rng() * 4);
        p.rect(x, yy, 2, 1, tones[(k % 3) + 1]);
      }
    }
  } else {
    const colors = [
      ['#4c734d', '#638b52', '#80a35f', '#9aba71', '#b0c982'],
      ['#496f4c', '#5a8756', '#769f64', '#91b575', '#aac681'],
      ['#526f49', '#708b4f', '#90a359', '#acb666', '#c3c77b'],
      ['#497553', '#60935d', '#7aa565', '#92b772', '#b0ca85']
    ][v % 4];
    const lumps = [
      [1, -2, 10, 10],
      [-12, 14, 8, 8],
      [-6, 7, 11, 11],
      [8, 6, 10, 9],
      [13, 13, 8, 9],
      [3, 16, 14, 10],
      [-8, 17, 10, 8]
    ];
    for (const [dx, dy, rx, ry] of lumps) p.oval(cx + dx, 18 + dy, rx, ry, colors[0]);
    for (const [dx, dy, rx, ry] of lumps) p.oval(cx + dx - 1, 16 + dy, rx - 1, ry - 1, colors[1]);
    for (const [dx, dy, rx, ry] of lumps) {
      p.oval(cx + dx - 3, 15 + dy, rx - 2, ry - 3, colors[2]);
      p.oval(cx + dx - 5, 14 + dy, Math.max(2, rx - 5), Math.max(2, ry - 6), colors[3]);
    }
    for (let j = 0; j < 80; j++) {
      const x = Math.floor(rng() * 34) + 5,
        y = Math.floor(rng() * 28) + 7;
      if (((x - 21) / 17) ** 2 + ((y - 24) / 16) ** 2 > 1) continue;
      const c = colors[rng() > 0.45 ? 3 : 1];
      p.rect(x, y, 2, 1, c);
      p.rect(x + 1, y - 1, 2, 1, c);
      if (rng() > 0.8) p.rect(x, y - 1, 2, 1, colors[4]);
    }
  }
  return p.canvas;
}

const wall = '#e7c994',
  wood = '#805b43',
  ink = '#514c3e';
function windowBox(p: Pixels, x: number, y: number) {
  p.rect(x - 2, y, 17, 15, '#8f694c');
  p.rect(x, y + 1, 13, 11, '#3e5d59');
  p.rect(x + 1, y + 2, 4, 4, '#7eaea2');
  p.rect(x + 7, y + 2, 4, 3, '#a6c5ab');
  p.rect(x + 1, y + 7, 4, 3, '#618e88');
  p.rect(x + 5, y + 1, 2, 11, '#d6b47c');
  p.rect(x, y + 6, 12, 1, '#e5c68f');
  p.rect(x - 3, y + 12, 19, 2, '#664f3d');
  p.rect(x - 2, y + 14, 17, 2, '#b68759');
  for (let i = 0; i < 5; i++) {
    p.rect(x + i * 3, y + 11 - (i % 2), 3, 2, '#76945b');
    p.rect(x + i * 3 + 1, y + 9 - (i % 2), 2, 2, i % 2 ? '#f1b97a' : '#da8670');
  }
}
function house(v: number, lodge: boolean) {
  const p = new Pixels(102, 83),
    rng = random(77 + v),
    x = lodge ? 6 : 10,
    end = lodge ? 96 : 92;
  const palettes = [
    ['#774e42', '#a65f48', '#bc7051', '#d98c62', '#e6ac78'],
    ['#435e61', '#557779', '#688b87', '#82a397', '#a7bba6'],
    ['#776446', '#a27a4b', '#bb925a', '#d0ab69', '#ebc486']
  ][v % 3];
  const [rim, low, mid, light, high] = palettes;
  p.oval(54, 76, 44, 5, '#77885b');
  p.rect(x + 6, 45, end - x - 9, 30, ink);
  p.rect(x + 8, 45, end - x - 14, 27, wall);
  p.rect(end - 19, 45, 12, 28, '#c5a579');
  p.rect(x + 7, 66, end - x - 13, 8, '#ac9c7b');
  for (let i = 0; i < 20; i++) {
    const xx = x + 8 + i * 4,
      yy = 68 + (i % 2) * 3;
    p.rect(xx, yy, 3, 2, i % 3 ? '#c8b697' : '#8f8a72');
  }
  for (const xx of [x + 8, x + 29, end - 23, end - 9]) {
    p.rect(xx, 44, 3, 23, wood);
    p.rect(xx, 45, 1, 21, '#af8057');
  }
  p.rect(x + 7, 48, end - x - 14, 3, '#aa8057');
  p.line(x + 11, 64, x + 24, 51, '#aa8057');
  p.line(end - 19, 51, end - 11, 64, '#aa8057');
  windowBox(p, x + 11, 51);
  windowBox(p, end - 40, 51);
  p.rect(x + 32, 50, 15, 24, wood);
  p.rect(x + 34, 51, 11, 22, '#654e3c');
  p.rect(x + 35, 53, 8, 20, '#a87a4e');
  p.rect(x + 37, 53, 1, 18, '#bb8d5a');
  p.rect(x + 41, 54, 1, 17, '#805b41');
  p.rect(x + 41, 63, 2, 2, '#eed595');
  p.rect(x + 30, 73, 19, 3, '#857f68');
  p.rect(x + 29, 76, 21, 2, '#c1b395');
  p.rect(end - 19, 12, 7, 20, '#795f51');
  p.rect(end - 18, 12, 5, 18, '#ac836a');
  p.rect(end - 20, 11, 10, 3, '#705f54');
  p.rect(end - 20, 10, 9, 2, '#c0a48b');
  p.rect(end - 16, 16, 3, 2, '#8d6a57');
  p.rect(end - 18, 22, 3, 2, '#c5a187');
  const ridgeY = lodge ? 17 : 19,
    left = x - 3,
    right = end - 13;
  p.poly(
    [
      [x + 9, ridgeY],
      [right - 5, ridgeY],
      [end + 2, 45],
      [end + 2, 49],
      [left, 49],
      [left, 44]
    ],
    rim
  );
  p.poly(
    [
      [x + 9, ridgeY + 1],
      [right - 5, ridgeY + 1],
      [right + 9, 44],
      [left + 2, 44]
    ],
    mid
  );
  for (let yy = ridgeY + 4, row = 0; yy <= 44; yy += 5, row++) {
    const min = Math.round(x + 9 - (yy - ridgeY) * 0.42),
      max = Math.round(right - 5 + (yy - ridgeY) * 0.51);
    p.rect(min, yy + 1, max - min, 1, low);
    for (let xx = min + (row % 2) * 3; xx < max - 4; xx += 7) {
      p.rect(xx, yy - 2, 1, 3, low);
      p.rect(xx + 1, yy - 2, 4, 1, rng() > 0.55 ? high : light);
      if (rng() > 0.7) p.rect(xx + 1, yy, 4, 1, light);
    }
  }
  if (v === 2) {
    for (let i = 0; i < 130; i++) {
      const yy = ridgeY + 2 + Math.floor(rng() * 21),
        min = x + 10 - (yy - ridgeY) * 0.42,
        max = right - 6 + (yy - ridgeY) * 0.5;
      const xx = min + rng() * (max - min);
      p.line(xx, yy, xx - 1, yy + 2 + rng() * 3, i % 3 === 0 ? low : light);
    }
    for (let i = left + 2; i < end - 1; i += 3) p.rect(i, 44, 2, 2 + rng() * 3, i % 2 ? mid : light);
  }
  p.poly(
    [
      [right - 5, ridgeY + 1],
      [end + 1, 44],
      [right + 8, 44]
    ],
    low
  );
  p.line(x + 9, ridgeY, right - 5, ridgeY, high);
  p.line(x + 8, ridgeY + 1, left + 1, 44, light);
  p.rect(left, 44, end - left + 2, 3, rim);
  p.rect(left - 1, 44, end - left + 3, 1, light);
  for (let i = left + 3; i < end; i += 7) p.rect(i, 47, 2, 3, wood);
  // Gabled dormer above the door.
  const dx = x + 31;
  p.poly(
    [
      [dx - 7, 39],
      [dx + 4, 26],
      [dx + 16, 39],
      [dx + 15, 46],
      [dx - 6, 46]
    ],
    rim
  );
  p.poly(
    [
      [dx - 5, 38],
      [dx + 4, 28],
      [dx + 13, 38],
      [dx + 12, 44],
      [dx - 4, 44]
    ],
    '#e1c291'
  );
  p.line(dx - 7, 38, dx + 4, 25, rim);
  p.line(dx + 4, 25, dx + 16, 38, rim);
  p.line(dx - 8, 37, dx + 4, 24, high);
  p.rect(dx + 1, 35, 6, 8, '#4c6760');
  p.rect(dx + 3, 35, 1, 8, '#b7a27a');
  p.rect(dx, 39, 8, 1, wood);
  if (lodge) {
    p.rect(end - 4, 50, 2, 14, wood);
    p.rect(end - 9, 50, 9, 2, wood);
    p.rect(end - 10, 53, 9, 8, '#c79a5d');
    p.rect(end - 9, 54, 7, 6, '#d2b475');
    p.line(end - 8, 57, end - 4, 55, '#6d674a');
    p.rect(x + 6, 50, 2, 22, '#846043');
    p.rect(x + 26, 50, 2, 22, '#846043');
    for (let i = 0; i < 5; i++) {
      const leftEdge = x + 5 + i * 5;
      p.poly(
        [
          [leftEdge + 1, 46],
          [leftEdge + 6, 46],
          [leftEdge + 5, 52],
          [leftEdge, 52]
        ],
        i % 2 ? '#cec7a0' : '#709087'
      );
      p.rect(leftEdge, 52, 5, 2, i % 2 ? '#acac8e' : '#5a766e');
    }
  }
  return p.canvas;
}
function stall(variant: number) {
  const p = new Pixels(62, 49);
  const cloth = [
    ['#b26350', '#964f41', '#dc886b'],
    ['#668c78', '#4c725f', '#92af8c'],
    ['#c39955', '#a67c46', '#e1b970'],
    ['#66868f', '#4c6972', '#91a9a8']
  ][variant % 4];
  p.oval(33, 44, 27, 4, '#7c8b58');
  p.rect(6, 15, 49, 25, '#69513b');
  p.rect(8, 18, 45, 15, '#94724e');
  for (let x = 9; x < 54; x += 6) p.rect(x, 18, 2, 15, '#866548');
  p.rect(6, 17, 3, 29, '#74593d');
  p.rect(52, 17, 3, 29, '#74593d');
  p.rect(7, 18, 1, 26, '#c19361');
  for (let i = 0; i < 7; i++) {
    const x = 3 + i * 8,
      top = 8 + i * 6.5,
      c = i % 2 ? '#e5d8ab' : cloth[0],
      shade = i % 2 ? '#c9bc92' : cloth[1];
    p.poly(
      [
        [top, 8],
        [top + 7, 8],
        [x + 8, 20],
        [x, 20]
      ],
      c
    );
    p.rect(x, 20, 8, 5, shade);
    p.rect(x + 1, 24, 6, 2, shade);
    p.rect(x + 1, 20, 6, 1, i % 2 ? '#f4e5b7' : cloth[2]);
  }
  p.rect(7, 7, 47, 2, '#795e43');
  p.rect(10, 7, 42, 1, '#d8b685');
  p.rect(3, 33, 55, 10, '#70563c');
  p.rect(4, 33, 53, 3, '#d3a76d');
  p.rect(7, 37, 49, 5, '#ac8150');
  for (let i = 0; i < 7; i++) {
    p.rect(8 + i * 7, 37, 1, 5, '#856344');
    p.oval(11 + i * 5, 32, 2, 2, i % 2 ? '#a56944' : '#c4ab62');
  }
  if (variant === 1)
    for (let i = 0; i < 5; i++) {
      p.rect(10 + i * 7, 25, 1, 3, '#c6a06d');
      p.oval(10 + i * 7, 29, 2, 3, '#7b965f');
    }
  if (variant === 2)
    for (let i = 0; i < 4; i++) {
      p.oval(13 + i * 9, 30, 3, 3, '#b97552');
      p.rect(11 + i * 9, 26, 4, 2, '#dc9d6d');
    }
  if (variant === 3)
    for (let i = 0; i < 4; i++) {
      p.rect(11 + i * 9, 29, 8, 6, cloth[i % 2]);
      p.rect(11 + i * 9, 29, 8, 1, '#c4c3a5');
    }
  return p.canvas;
}
function small(kind: Prop['kind'], v: number) {
  const p = new Pixels(56, 43),
    x = 28,
    y = 37,
    rng = random(202 + v);
  switch (kind) {
    case 'well':
      p.oval(x + 1, y, 13, 3, '#7b8d5c');
      p.oval(x, y - 4, 12, 5, '#787e6b');
      p.rect(x - 12, y - 11, 25, 8, '#99a091');
      for (let i = 0; i < 5; i++) {
        p.rect(x - 11 + i * 5, y - 8 + (i % 2) * 2, 4, 2, '#b4b8a4');
        p.rect(x - 10 + i * 5, y - 5, 1, 2, '#777e6d');
      }
      p.oval(x, y - 11, 13, 5, '#cad0ad');
      p.oval(x, y - 11, 9, 3, '#506c68');
      p.rect(x - 11, y - 22, 2, 17, wood);
      p.rect(x + 9, y - 22, 2, 17, wood);
      p.rect(x - 12, y - 24, 24, 3, '#966a43');
      p.poly(
        [
          [x - 15, y - 22],
          [x - 7, y - 30],
          [x + 8, y - 30],
          [x + 15, y - 22]
        ],
        '#8e6048'
      );
      p.line(x - 7, y - 30, x + 8, y - 30, '#d69b67');
      p.rect(x - 15, y - 23, 30, 2, '#b88051');
      p.rect(x, y - 21, 1, 11, '#d8b67b');
      break;
    case 'fence':
      p.rect(x - 8, y - 6, 17, 2, '#8d7049');
      p.rect(x - 8, y - 7, 17, 1, '#d3b47b');
      p.rect(x - 8, y - 3, 17, 2, '#97764d');
      p.rect(x - 7, y - 10, 3, 12, '#80684a');
      p.rect(x - 7, y - 10, 2, 10, '#c8a56f');
      p.rect(x - 7, y - 11, 2, 1, '#e0c38d');
      break;
    case 'rock':
      p.oval(x + 1, y, 7, 2, '#819063');
      p.poly(
        [
          [x - 7, y - 1],
          [x - 6, y - 6],
          [x - 2, y - 9],
          [x + 3, y - 8],
          [x + 7, y - 4],
          [x + 7, y],
          [x + 3, y + 1],
          [x - 4, y + 1]
        ],
        '#818b7c'
      );
      p.poly(
        [
          [x - 6, y - 3],
          [x - 4, y - 7],
          [x - 1, y - 8],
          [x + 3, y - 7],
          [x + 1, y - 4]
        ],
        '#b4b9a2'
      );
      p.rect(x + 1, y - 2, 4, 1, '#9fa88e');
      break;
    case 'barrel':
    case 'crate':
      p.oval(x + 1, y, 8, 2, '#849165');
      if (kind === 'barrel') {
        p.oval(x, y - 2, 6, 2, wood);
        p.rect(x - 6, y - 13, 13, 12, '#a47749');
        p.rect(x - 4, y - 13, 2, 12, '#bd925e');
        p.oval(x, y - 13, 6, 2, '#d3ad75');
        p.rect(x - 3, y - 13, 7, 1, '#a47b50');
        p.rect(x - 6, y - 10, 13, 2, '#717767');
        p.rect(x - 6, y - 4, 13, 2, '#697064');
      } else {
        p.rect(x - 7, y - 13, 14, 14, wood);
        p.rect(x - 6, y - 12, 12, 12, '#bc9057');
        p.rect(x - 4, y - 10, 8, 8, '#a47b50');
        p.line(x - 5, y - 3, x + 3, y - 11, '#d7b177');
        p.line(x - 4, y - 2, x + 4, y - 10, '#d7b177');
      }
      break;
    case 'garden':
      p.rect(x - 23, y - 9, 46, 12, '#9a8558');
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 2; j++) {
          const xx = x - 20 + i * 7,
            yy = y - 6 + j * 6;
          p.oval(xx, yy, 3, 2, '#5f844c');
          p.rect(xx - 2, yy - 2, 4, 2, '#87a95b');
          p.rect(xx - 1, yy - 2, 2, 1, '#c2c777');
        }
      break;
    case 'dock':
      p.rect(x - 23, y - 10, 46, 16, '#805f43');
      for (let i = 0; i < 9; i++) {
        p.rect(x - 22 + i * 5, y - 10, 4, 14, i % 2 ? '#b18a59' : '#bd9866');
        p.rect(x - 22 + i * 5, y - 10, 1, 12, '#cda977');
      }
      for (const dx of [-21, 19]) {
        p.rect(x + dx, y - 13, 3, 21, '#725d44');
        p.rect(x + dx - 1, y - 14, 5, 2, '#d3b785');
      }
      break;
    case 'lantern': {
      const shades = [
        ['#427a9a', '#95dae0'],
        ['#c49143', '#f5d581'],
        ['#a74e3a', '#f1ab79'],
        ['#498675', '#abd6a2']
      ][v % 4];
      p.rect(x - 6, y - 27, 2, 27, '#695d46');
      p.rect(x - 7, y - 28, 14, 2, '#887353');
      p.rect(x + 3, y - 26, 1, 5, '#514d43');
      p.rect(x - 1, y - 22, 9, 2, '#6b5946');
      p.rect(x - 2, y - 20, 11, 8, shades[0]);
      p.rect(x, y - 19, 6, 6, shades[1]);
      p.rect(x + 3, y - 20, 1, 8, shades[0]);
      p.rect(x - 1, y - 12, 9, 2, '#745944');
      p.rect(x + 3, y - 10, 2, 4, shades[0]);
      break;
    }
    case 'boat':
      p.poly(
        [
          [x - 20, y - 6],
          [x - 14, y - 11],
          [x + 9, y - 11],
          [x + 19, y - 7],
          [x + 12, y - 2],
          [x - 12, y]
        ],
        '#536c58'
      );
      p.poly(
        [
          [x - 21, y - 8],
          [x - 14, y - 14],
          [x + 8, y - 14],
          [x + 18, y - 9],
          [x + 9, y - 4],
          [x - 13, y - 3]
        ],
        '#825f43'
      );
      p.poly(
        [
          [x - 18, y - 8],
          [x - 12, y - 12],
          [x + 7, y - 12],
          [x + 14, y - 9],
          [x + 8, y - 6],
          [x - 11, y - 5]
        ],
        '#b58b57'
      );
      p.rect(x - 8, y - 12, 3, 7, '#d7ac72');
      p.rect(x + 4, y - 12, 3, 6, '#d7ac72');
      p.line(x - 14, y - 2, x + 9, y - 16, '#e0be85');
      break;
    case 'log':
      p.rect(x - 13, y - 7, 26, 8, '#876849');
      p.rect(x - 13, y - 6, 25, 2, '#a98859');
      p.oval(x + 12, y - 3, 3, 4, '#dec18a');
      p.oval(x + 12, y - 3, 1, 2, '#ab8a59');
      break;
    case 'ruin':
      for (const dx of [-15, 12]) {
        p.rect(x + dx - 1, y - 25, 7, 27, '#858d7c');
        p.rect(x + dx - 2, y - 26, 9, 4, '#aab09a');
        for (let i = 0; i < 5; i++) {
          p.rect(x + dx, y - 22 + i * 5, 5, 1, '#bfc2a7');
          p.rect(x + dx + (i % 2) * 2, y - 21 + i * 5, 1, 3, '#737e71');
        }
      }
      if (!v) {
        p.rect(x - 18, y - 30, 37, 5, '#786e53');
        p.rect(x - 18, y - 31, 37, 2, '#b49b70');
        for (let i = 0; i < 7; i++) {
          p.rect(x - 11 + i * 3, y - 22, 2, 24, '#92784e');
          p.rect(x - 11 + i * 3, y - 23, 1, 23, '#c0a16a');
        }
        p.rect(x - 12, y - 15, 24, 3, '#72674c');
        p.rect(x - 12, y - 4, 24, 2, '#72674c');
        p.rect(x - 1, y - 12, 4, 5, '#c1aa68');
      } else if (v === 2) {
        p.rect(x - 18, y - 30, 37, 4, '#786e53');
        p.rect(x - 18, y - 31, 37, 2, '#c5a270');
        for (const dx of [-11, 9]) {
          p.rect(x + dx, y - 23, 3, 23, '#97784e');
          p.rect(x + dx, y - 23, 1, 23, '#d1ad72');
          p.line(x + dx, y - 26, x + dx, y - 22, '#685c4b');
          p.rect(x + dx - 2, y - 22, 5, 6, '#b45d40');
          p.rect(x + dx - 1, y - 21, 2, 3, '#e8b56c');
        }
      } else for (let i = 0; i < 7; i++) p.rect(x - 13 + i * 4, y - 3 - rng() * 3, 4, 4, '#a7ad94');
      break;
  }
  return p.canvas;
}
export function propArt(kind: Prop['kind'], v: number) {
  if (kind === 'pine' || kind === 'oak') return tree(kind, v);
  if (kind === 'cottage' || kind === 'lodge') return house(v, kind === 'lodge');
  if (kind === 'stall') return stall(v);
  return small(kind, v);
}
