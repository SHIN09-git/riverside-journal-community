export type XY = [number, number];
export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function noise(x: number, y: number, seed: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1597334677);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export class Pixels {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  constructor(w: number, h: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    this.ctx.fillStyle = c;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  line(x1: number, y1: number, x2: number, y2: number, c: string) {
    let x = Math.round(x1),
      y = Math.round(y1);
    const endX = Math.round(x2),
      endY = Math.round(y2);
    const dx = Math.abs(endX - x),
      dy = -Math.abs(endY - y),
      sx = x < endX ? 1 : -1,
      sy = y < endY ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.rect(x, y, 1, 1, c);
      if (x === endX && y === endY) break;
      const e = 2 * err;
      if (e >= dy) {
        err += dy;
        x += sx;
      }
      if (e <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  oval(cx: number, cy: number, rx: number, ry: number, c: string) {
    for (let dy = -Math.floor(ry); dy <= ry; dy++) {
      const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
      this.rect(cx - span, cy + dy, span * 2 + 1, 1, c);
    }
  }
  poly(points: XY[], c: string) {
    const ys = points.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      const cuts: number[] = [];
      for (let j = 0; j < points.length; j++) {
        const [x1, y1] = points[j],
          [x2, y2] = points[(j + 1) % points.length];
        if ((y1 <= y + 0.5 && y2 > y + 0.5) || (y2 <= y + 0.5 && y1 > y + 0.5))
          cuts.push(x1 + ((y + 0.5 - y1) * (x2 - x1)) / (y2 - y1));
      }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2)
        this.rect(Math.ceil(cuts[i]), y, Math.ceil(cuts[i + 1]) - Math.ceil(cuts[i]), 1, c);
    }
  }
  stamp(rows: string[], palette: Record<string, string>, x = 0, y = 0) {
    rows.forEach((row, dy) =>
      [...row].forEach((ch, dx) => {
        if (palette[ch]) this.rect(x + dx, y + dy, 1, 1, palette[ch]);
      })
    );
  }
}
