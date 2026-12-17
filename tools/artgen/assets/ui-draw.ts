/** Small drawing helpers shared by the UI generators (ui*.ts), ported from Żaba. */
import { Pix, type Color } from '../lib/pixel.ts';

/** Filled disc of integer diameter d whose bounding box starts at (x0, y0). */
export function disc(p: Pix, x0: number, y0: number, d: number, c: Color): Pix {
  p.ellipse(x0 + (d - 1) / 2, y0 + (d - 1) / 2, d / 2, d / 2, c);
  return p;
}

/** Filled ellipse inside the box (x0, y0, w, h). */
export function oval(p: Pix, x0: number, y0: number, w: number, h: number, c: Color, only?: (x: number, y: number) => boolean): Pix {
  p.ellipse(x0 + (w - 1) / 2, y0 + (h - 1) / 2, w / 2, h / 2, c, only);
  return p;
}

/** Inset distance of a pixel inside a rounded rectangle (negative = outside). */
export function rrDist(x: number, y: number, x0: number, y0: number, w: number, h: number, r: number): number {
  const px = x - x0 + 0.5, py = y - y0 + 0.5;
  const ax = px < r ? r - px : px > w - r ? px - (w - r) : 0;
  const ay = py < r ? r - py : py > h - r ? py - (h - r) : 0;
  if (ax > 0 && ay > 0) return r - Math.hypot(ax, ay);
  return Math.min(px, w - px, py, h - py);
}

/** Filled rounded rectangle. */
export function rrect(p: Pix, x0: number, y0: number, w: number, h: number, r: number, c: Color): Pix {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (rrDist(x, y, x0, y0, w, h, r) > 0) p.set(x, y, c);
  }
  return p;
}

/** Thick line drawn by stamping a disc of diameter d along it. */
export function brush(p: Pix, x0: number, y0: number, x1: number, y1: number, d: number, c: Color): Pix {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
    p.ellipse(cx, cy, d / 2, d / 2, c);
  }
  return p;
}

/**
 * Light from the top-left: pixels of color `c` whose upper or left neighbor is not `c` (and not another
 * protected color) get `light`; pixels whose lower or right neighbor is not `c` get `dark`.
 */
export function shade(p: Pix, c: Color, light: Color | null, dark: Color | null, opts: { leftLight?: boolean; rightDark?: boolean } = {}): Pix {
  const src = p.clone();
  const out = (x: number, y: number) => src.get(x, y) === null;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (src.get(x, y) !== c) continue;
    if (dark && (out(x, y + 1) || (opts.rightDark !== false && out(x + 1, y)))) p.set(x, y, dark);
    else if (light && (out(x, y - 1) || (opts.leftLight !== false && out(x - 1, y)))) p.set(x, y, light);
  }
  return p;
}

/** Stamp rows with a key, centered on (cx, cy). */
export function stampC(p: Pix, rows: string[], cx: number, cy: number, key: Record<string, Color>): Pix {
  const w = Math.max(...rows.map((r) => r.length));
  return p.stamp(rows, Math.round(cx - (w - 1) / 2), Math.round(cy - (rows.length - 1) / 2), key);
}

/** Inner outline: opaque pixels that touch transparency (4-neighborhood) become `c`. Keeps the shape's size. */
export function inkEdge(p: Pix, c: Color = 'ink'): Pix {
  const src = p.clone();
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (src.get(x, y) === null) continue;
    if (src.get(x + 1, y) === null || src.get(x - 1, y) === null || src.get(x, y + 1) === null || src.get(x, y - 1) === null) p.set(x, y, c);
  }
  return p;
}

/** Scale2x (EPX): doubles a picture and rounds its diagonal steps, so enlarged shapes stay smooth (no blocks). */
export function scale2x(src: Pix): Pix {
  const p = new Pix(src.w * 2, src.h * 2);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const P = src.get(x, y), A = src.get(x, y - 1), B = src.get(x + 1, y), C = src.get(x - 1, y), D = src.get(x, y + 1);
    let e0 = P, e1 = P, e2 = P, e3 = P;
    if (C === A && C !== D && A !== B) e0 = A;
    if (A === B && A !== C && B !== D) e1 = B;
    if (D === C && D !== B && C !== A) e2 = C;
    if (B === D && B !== A && D !== C) e3 = D;
    p.set(2 * x, 2 * y, e0).set(2 * x + 1, 2 * y, e1).set(2 * x, 2 * y + 1, e2).set(2 * x + 1, 2 * y + 1, e3);
  }
  return p;
}

/** A picture from text rows, '#' = `c` (or a key), centred in a new w×h canvas. */
export function glyphPix(rows: string[], key: Record<string, Color>): Pix {
  const w = Math.max(...rows.map((r) => r.length));
  return new Pix(w, rows.length).stamp(rows, 0, 0, key);
}

/** Copy `src` centred on (cx, cy) of `p` (cx, cy may be .5 for even sizes). */
export function blitC(p: Pix, src: Pix, cx: number, cy: number, opts: { flipX?: boolean } = {}): Pix {
  return p.blit(src, Math.round(cx - (src.w - 1) / 2), Math.round(cy - (src.h - 1) / 2), opts);
}
