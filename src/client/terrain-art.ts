import { geometry, HEIGHT, TILE, trailDistance, WIDTH, type Region } from '../../content/seed/regions';
import { noise, Pixels, random } from './pixels';

const greens: Record<string, string[]> = {
  town: ['#94af69', '#9bb773', '#a3bd79', '#acc47f'],
  woods: ['#739959', '#81a15f', '#89ab67', '#98b476'],
  road: ['#97a672', '#a3b17b', '#aab782', '#b5be8b']
};
export function terrainArt(region: Region) {
  if (region.grid) return tiledLandscape(region.grid, region.seed);
  const w = WIDTH * TILE,
    h = HEIGHT * TILE,
    p = new Pixels(w, h),
    grass = greens[region.id],
    rng = random(region.seed);
  const waterMark: number[][] = [],
    tufts: number[][] = [],
    pebbles: number[][] = [];
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const tx = x / TILE - 0.5,
        ty = y / TILE - 0.5;
      const wave =
        Math.sin(x * 0.053 + Math.cos(y * 0.065) * 1.8) +
        Math.sin(y * 0.087 + x * 0.029) * 0.65 +
        Math.cos(x * 0.029 - y * 0.039) * 0.9;
      const mottled = wave + (noise(x >> 2, y >> 2, region.seed) - 0.5) * 0.35;
      const tone = mottled < -0.95 ? 0 : mottled < 0.15 ? 1 : mottled < 1.42 ? 2 : 3;
      const g = geometry(region, tx, ty);
      let color = grass[tone];
      if (g === 'water') {
        const border =
          geometry(region, tx + 0.18, ty) !== 'water' ||
          geometry(region, tx - 0.18, ty) !== 'water' ||
          geometry(region, tx, ty - 0.15) !== 'water';
        const shallow =
          geometry(region, tx + 0.57, ty) !== 'water' ||
          geometry(region, tx - 0.57, ty) !== 'water' ||
          geometry(region, tx, ty + 0.5) !== 'water';
        color = border ? '#8fc6aa' : shallow ? '#68b5a8' : ['#40959a', '#469c9f', '#4fa3a2', '#56aaa4'][tone];
        if (rng() < 0.013) waterMark.push([x, y]);
      } else if (g === 'sand') {
        const ledge = geometry(region, tx, ty - 0.25) === 'grass';
        color = ledge ? '#928b63' : tone < 2 ? '#b9a77d' : '#d6c395';
      } else if (g === 'grass') {
        const d =
          trailDistance(region, tx, ty) + (noise(x >> 2, y >> 2, region.seed) - 0.5) * 0.19 + wave * 0.045;
        if (d < 0.04) {
          color =
            d > -0.09
              ? '#a39968'
              : d > -0.24
                ? '#c4b17d'
                : ['#cdb585', '#d7bf90', '#dfc99a', '#e5cea2'][tone];
          if (d < -0.1 && rng() < 0.007) pebbles.push([x, y]);
        } else if (d < 0.17) color = ['#99ac6c', '#abba78', '#b5bd7f', '#bec38a'][tone];
        else if (rng() < 0.038) tufts.push([x, y]);
      } else color = '#916b47';
      p.rect(x, y, 2, 2, color);
    }
  for (const [x, y] of waterMark) {
    const len = 2 + Math.floor(rng() * 8);
    p.rect(x, y, len, 1, rng() < 0.35 ? '#9bd4c0' : '#6dbcb2');
    if (len > 6) p.rect(x + 2, y - 1, 3, 1, '#80c7b9');
  }
  for (const [x, y] of pebbles) {
    p.rect(x, y, 2 + rng() * 2, 1, '#b5a078');
    if (rng() > 0.5) p.rect(x, y - 1, 2, 1, '#e7d9aa');
  }
  for (const [x, y] of tufts) {
    const dark = region.id === 'woods' ? '#678e54' : '#829e60';
    p.rect(x, y, 3, 1, dark);
    p.rect(x - 1, y - 1, 1, 1, dark);
    p.rect(x + 2, y - 2, 1, 2, dark);
    if (rng() > 0.54) {
      p.rect(x + 3, y - 2, 1, 1, '#c5d591');
      p.rect(x + 6, y + 1, 2, 1, '#acc680');
    }
  }
  // Small groups of blossoms and ferns grow away from worn paths.
  for (let i = 0; i < 180; i++) {
    const x = Math.floor(rng() * w),
      y = Math.floor(rng() * h),
      tx = x / TILE - 0.5,
      ty = y / TILE - 0.5;
    if (geometry(region, tx, ty) !== 'grass' || trailDistance(region, tx, ty) < 0.4) continue;
    const flower = rng() < 0.5,
      c = ['#f4dd83', '#f7e9c8', '#e4aa81', '#c6dca6'][Math.floor(rng() * 4)];
    for (let j = 0; j < 5; j++) {
      const xx = x + Math.floor(rng() * 12 - 6),
        yy = y + Math.floor(rng() * 6 - 3);
      p.rect(xx, yy, 1, 3, '#668954');
      p.rect(xx - 1, yy + 1, 1, 1, '#769553');
      if (flower) {
        p.rect(xx - 1, yy - 1, 3, 1, c);
        p.rect(xx, yy - 2, 1, 2, c);
      } else {
        p.line(xx - 2, yy, xx, yy + 2, '#638a56');
        p.line(xx + 3, yy - 1, xx, yy + 2, '#b6cc7f');
      }
    }
  }
  if (region.id === 'town') {
    const x = 51,
      y = 170,
      bw = 123;
    p.rect(x + 1, y + 17, bw, 7, '#457e79');
    p.rect(x, y, bw, 21, '#675b46');
    for (let i = 0; i < bw - 1; i += 5) {
      const tone = ['#b88954', '#c79963', '#c29560', '#d2a36a'][Math.floor(rng() * 4)];
      p.rect(x + i + 1, y + 1, 4, 18, tone);
      p.rect(x + i + 1, y + 1, 1, 18, '#d8ad75');
      if (rng() > 0.3) p.rect(x + i + 2, y + 3 + rng() * 7, 1, 4, '#a77b4f');
    }
    for (const yy of [y - 3, y + 15]) {
      p.rect(x - 2, yy, bw + 4, 3, '#735b42');
      p.rect(x - 2, yy, bw + 4, 1, '#dfb576');
      for (let i = 0; i <= 120; i += 20) {
        p.rect(x + i, yy - 3, 3, 9, '#735a42');
        p.rect(x + i, yy - 3, 2, 7, '#ae8251');
        p.rect(x + i - 1, yy - 4, 5, 2, '#eac68a');
      }
    }
    // Fair-weather flags hang from two poles along the northern lane.
    for (const xx of [274, 352]) {
      p.oval(xx + 2, 106, 4, 2, '#899b63');
      p.rect(xx, 77, 2, 29, '#91714c');
      p.rect(xx, 78, 1, 27, '#d0aa70');
      p.rect(xx - 1, 75, 4, 3, '#705c43');
      p.rect(xx, 75, 2, 1, '#dec18a');
    }
    const sag = (i: number) => Math.round(77 + 9 * Math.sin((Math.PI * i) / 78));
    for (let i = 0; i <= 78; i++) p.rect(274 + i, sag(i), 1, 1, '#796a4b');
    const flags = ['#c77755', '#e9cc86', '#75978d', '#d6a55c', '#ae705f', '#e4dcb2'];
    for (let i = 0; i < 6; i++) {
      const xx = 281 + i * 12,
        yy = sag(xx - 274) + 1;
      p.poly(
        [
          [xx, yy],
          [xx + 6, yy + 1],
          [xx + 3, yy + 7]
        ],
        flags[i]
      );
      p.rect(xx, yy, 6, 1, '#a1936a');
    }
  }
  return p.canvas;
}

function tiledLandscape(grid: NonNullable<Region['grid']>, seed: number) {
  const picture = new Pixels(grid.width * TILE, grid.height * TILE),
    rng = random(seed);
  const colors: Record<string, string[]> = {
    g: ['#98ae70', '#9eb377', '#a5b87a'],
    p: ['#d4b989', '#dcbf91', '#ccb481'],
    s: ['#ccb98d', '#decca0', '#c7b28c'],
    w: ['#469599', '#4a9f9f', '#51a59e'],
    b: ['#a67a51', '#bd9260', '#c79e68'],
    c: ['#c4b49a', '#d2c3a7', '#caba9c', '#d7c8aa', '#bfb09b', '#cfc3ae']
  };
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++) {
      const type = grid.terrain[y][x],
        xx = x * TILE,
        yy = y * TILE,
        tones = colors[type];
      picture.rect(xx, yy, TILE, TILE, tones[Math.floor(rng() * tones.length)]);
      if (type === 'g' || type === 'w') {
        for (let dy = 0; dy < TILE; dy += 2)
          for (let dx = 0; dx < TILE; dx += 2) {
            const value =
              Math.sin((xx + dx) * 0.057 + Math.sin((yy + dy) * 0.14)) +
              0.6 * Math.cos((yy + dy) * 0.082 + (xx + dx) * 0.034);
            picture.rect(xx + dx, yy + dy, 2, 2, tones[value < -0.45 ? 0 : value > 0.65 ? 2 : 1]);
          }
      }
      if (type === 'c') {
        picture.rect(xx, yy, TILE, TILE, '#aa9e89');
        for (let row = 0; row < 4; row++)
          for (let col = -1; col < 3; col++) {
            const from = col * 8 + ((row + y * 4) % 2) * 4,
              left = Math.max(0, from),
              right = Math.min(TILE, from + 7);
            if (right <= left) continue;
            picture.rect(xx + left, yy + row * 4, right - left, 3, tones[Math.floor(rng() * tones.length)]);
            if (right - left > 3) picture.rect(xx + left + 1, yy + row * 4, 2, 1, '#e0d2b5');
          }
      } else if (type === 'b') {
        for (let i = 0; i < 4; i++) {
          picture.rect(xx + i * 4, yy, 1, TILE, '#8b6846');
          picture.rect(xx + i * 4 + 1, yy + 1, 1, 13, '#d0ab77');
        }
      } else
        for (let i = 0; i < 4; i++) {
          const px = xx + Math.floor(rng() * 12),
            py = yy + Math.floor(rng() * 14);
          if (type === 'g') {
            picture.rect(px, py + 1, 3, 1, '#869e65');
            picture.rect(px + 2, py - 1, 1, 2, '#91a966');
          } else picture.rect(px, py, type === 'w' ? 4 : 2, 1, type === 'w' ? '#8fc6b6' : '#b7a37a');
        }
    }
  return picture.canvas;
}
