import { Pixels } from './pixels';

const motifs: Record<string, string[]> = {
  map: [
    '..........',
    '..###...##',
    '##.h.###.#',
    '#..h.#...#',
    '#.hh.#.h.#',
    '#..h.h.h.#',
    '#..h.#...#',
    '####.#.###',
    '....###...'
  ],
  bag: [
    '...####...',
    '..#....#..',
    '..######..',
    '.##hhhh##.',
    '.########.',
    '.##....##.',
    '.#.hhhh.#.',
    '.#......#.',
    '..######..'
  ],
  pause: [
    '..........',
    '..##..##..',
    '..##..##..',
    '..##..##..',
    '..##..##..',
    '..##..##..',
    '..##..##..',
    '..##..##..'
  ],
  pin: [
    '...####...',
    '..######..',
    '.##....##.',
    '.##.hh.##.',
    '..##..##..',
    '..######..',
    '...####...',
    '....##....',
    '....##....'
  ],
  save: [
    '.#######..',
    '.#..h..##.',
    '.#..h..##.',
    '.########.',
    '.#......#.',
    '.#.hhhh.#.',
    '.#......#.',
    '.########.'
  ],
  book: [
    '..........',
    '.###.###..',
    '#hhh#hhh#.',
    '#...#...#.',
    '#hh.#.hh#.',
    '#...#...#.',
    '#hh.#.hh#.',
    '####.####.',
    '....#.....'
  ],
  flag: [
    '..#.......',
    '..######..',
    '..#hhhh##.',
    '..######..',
    '..#.......',
    '..#.......',
    '..#.......',
    '.###......'
  ],
  coin: [
    '...####...',
    '.##hhhh#..',
    '.##hh####.',
    '##hh##hh##',
    '##hh##hh##',
    '##hh##hh##',
    '.##hhhh##.',
    '.##hhh##..',
    '...####...'
  ],
  heart: [
    '..........',
    '.##..##...',
    '########..',
    '##h#####..',
    '########..',
    '.######...',
    '..####....',
    '...##.....'
  ],
  grain: [
    '......h#..',
    '....h#h#..',
    '.....###h.',
    '...h#.##h.',
    '....####..',
    '..h#.##h..',
    '...###....',
    '..###.....',
    '.#........'
  ],
  herb: [
    '......##..',
    '.....#hh#.',
    '..##.###..',
    '.#hh#.#...',
    '..####.##.',
    '....###h#.',
    '....###...',
    '...##.....',
    '..##......'
  ],
  sword: [
    '.......###',
    '......#hh#',
    '.....#hh#.',
    '....#hh#..',
    '.#.#hh#...',
    '..###h....',
    '...###....',
    '..#..##...',
    '.##.......'
  ],
  log: [
    '....####..',
    '...#hh.#..',
    '...#...#..',
    '..##...#..',
    '.##...#...',
    '.#....#...',
    '.#.hh#....',
    '..###.....'
  ],
  pointer: [
    '.#........',
    '.##.......',
    '.#h#......',
    '.#hh#.....',
    '.#hhh#....',
    '.#hhhh#...',
    '.#h####...',
    '.##.#.....',
    '....##....'
  ],
  compass: [
    '....#.....',
    '...#h#....',
    '...#hh#...',
    '..#hhh#...',
    '..##hhh#..',
    '.####hh#..',
    '....##....',
    '....##....'
  ],
  close: [
    '..........',
    '.#.....#..',
    '..#...#...',
    '...#.#....',
    '....#.....',
    '...#.#....',
    '..#...#...',
    '.#.....#..'
  ],
  check: ['..........', '.......##.', '......##..', '.....##...', '.#..##....', '.####.....', '..##......'],
  fire: [
    '.....#....',
    '....##....',
    '..#.hh#...',
    '..##hh#.#.',
    '.###hhhh#.',
    '.##hhhh##.',
    '..##hh##..',
    '...####...'
  ],
  leaf: [
    '..........',
    '.....####.',
    '...##hhh#.',
    '..#hhhh##.',
    '.#hh#h##..',
    '.#hh###...',
    '..####....',
    '.##.......'
  ],
  sound: [
    '.......#..',
    '...##...#.',
    '..###.#..#',
    '#####..#.#',
    '#####..#.#',
    '..###.#..#',
    '...##...#.',
    '.......#..'
  ]
};
const colors: Record<string, [string, string]> = {
  coin: ['#ae782d', '#f4c45e'],
  heart: ['#b6654f', '#f0af87'],
  grain: ['#977232', '#d9af56'],
  herb: ['#558460', '#a1b571'],
  sword: ['#527068', '#b1c5ac'],
  flag: ['#94703f', '#e3bb72'],
  fire: ['#b77949', '#ebbb64']
};
function brandArt() {
  const p = new Pixels(36, 36);
  p.rect(2, 0, 32, 36, '#adc19a');
  p.rect(0, 2, 36, 32, '#adc19a');
  p.rect(2, 2, 32, 32, '#294f45');
  p.oval(25, 9, 4, 4, '#e8c77e');
  p.poly(
    [
      [3, 22],
      [12, 10],
      [18, 19],
      [23, 14],
      [33, 23],
      [33, 30],
      [3, 30]
    ],
    '#82a88a'
  );
  p.poly(
    [
      [3, 21],
      [9, 14],
      [13, 18],
      [18, 13],
      [26, 23],
      [33, 20],
      [33, 31],
      [3, 31]
    ],
    '#507968'
  );
  for (const [x, y] of [
    [6, 14],
    [11, 18],
    [30, 16]
  ]) {
    p.poly(
      [
        [x, y - 5],
        [x - 3, y],
        [x - 1, y],
        [x - 4, y + 4],
        [x + 4, y + 4],
        [x + 1, y],
        [x + 3, y]
      ],
      '#c5d3a2'
    );
    p.rect(x, y + 3, 1, 2, '#c5d3a2');
  }
  p.poly(
    [
      [18, 20],
      [22, 20],
      [17, 23],
      [24, 25],
      [24, 27],
      [15, 30],
      [12, 33],
      [4, 33],
      [10, 29],
      [19, 26],
      [13, 24],
      [13, 23]
    ],
    '#d5d7a3'
  );
  return p.canvas;
}
function portraitArt() {
  const p = new Pixels(36, 36);
  p.rect(0, 0, 36, 36, '#ced6ac');
  p.poly(
    [
      [0, 21],
      [9, 12],
      [16, 19],
      [25, 10],
      [36, 19],
      [36, 36],
      [0, 36]
    ],
    '#afc398'
  );
  p.poly(
    [
      [0, 25],
      [10, 19],
      [18, 24],
      [28, 17],
      [36, 23],
      [36, 36],
      [0, 36]
    ],
    '#90ac88'
  );
  const rows = [
    '........kkkkkk..........',
    '......kkbbbbbbkk........',
    '.....kbbhhhbbbbbkk......',
    '....kbhhlllbhhhbbbk.....',
    '...kbhlhhlhhhbbhbbbk....',
    '...kbhhbhhbbbhllhbbbk...',
    '..kbhhhbhbbbsfsbhbbbk...',
    '..kbbbbbbbsffffshbbbk...',
    '...kbbbbsfffffffshbbk...',
    '....kbbssfffwfffssbbk...',
    '.....kbssfkkffffksbbk...',
    '.....ksfsskffwffkfssk...',
    '......kfsfssfffffffsk...',
    '.......kfsffffwffssk....',
    '........ksssffssssk.....',
    '.......kaassssssak......',
    '.....kkaaaaraaaaakk.....',
    '....kttraarrraaarttk....',
    '...kttttrrraaaarttttk...',
    '..ktgggtttrrrrtttgggtk..',
    '.ktggggttrrrrtttgtgggtk.',
    'ktgllggttrrtttttgttgggtk',
    'kgglltggtrttttgggttbgggk',
    'kgggtggttrttggggttbggggk',
    'ktttgggttttggggttbbggltk',
    'kggggttttgggggtbbggllggk',
    'kggtttttgggggtbbgggggtgk'
  ];
  p.stamp(
    rows,
    {
      k: '#374d43',
      b: '#81573f',
      h: '#ab754d',
      l: '#d5a367',
      s: '#c59470',
      f: '#eac495',
      w: '#f7daaa',
      a: '#b3694b',
      r: '#d78d5a',
      t: '#426e64',
      g: '#639484'
    },
    6,
    5
  );
  return p.canvas;
}
const urls = new Map<string, string>();
export function iconUrl(name: string, light = false): string {
  const key = name + light;
  if (urls.has(key)) return urls.get(key)!;
  let canvas: HTMLCanvasElement;
  if (name === 'brand') canvas = brandArt();
  else if (name === 'portrait') canvas = portraitArt();
  else {
    const p = new Pixels(10, 10),
      [ink, hl] = colors[name] ?? (light ? ['#d1d8b8', '#a3bda5'] : ['#527467', '#86a28a']);
    p.stamp(motifs[name] ?? motifs.leaf, { '#': ink, h: hl });
    canvas = p.canvas;
  }
  const url = canvas.toDataURL();
  urls.set(key, url);
  return url;
}
export const icon = (name: string, light = false) =>
  '<img class="pixel-icon" alt="" draggable="false" src="' + iconUrl(name, light) + '">';
