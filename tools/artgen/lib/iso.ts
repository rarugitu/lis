/**
 * Isometric helpers for the generator (PRD §4, Appendix B): the 2:1 projection of src/render/iso.ts at pixel
 * level, and a tiny ray caster that draws boxes, roofs and planks in ground coordinates, so buildings, fences and
 * gates come out with exact 2:1 edges and correct overlaps.
 *
 * Ground x runs down-right on the screen, ground y down-left, height z up; one tile is 32×16 px and one tile of
 * height is 16 px. A pixel is sampled at its centre.
 */
import { Pix, type Color } from './pixel.ts';

export const TW = 32;
export const TH = 16;
export const ZPX = 16;

/** Ground point (z = 0) under the centre of pixel (px, py), when ground (0, 0) is at pixel corner (ox, oy). */
export function groundAt(px: number, py: number, ox: number, oy: number): { gx: number; gy: number } {
  const sx = px + 0.5 - ox, sy = py + 0.5 - oy;
  return { gx: sy / TH + sx / TW, gy: sy / TH - sx / TW };
}

/** Screen pixel position (corner coordinates) of a ground point. */
export function screenAt(gx: number, gy: number, gz: number, ox: number, oy: number): { x: number; y: number } {
  return { x: ox + (gx - gy) * (TW / 2), y: oy + (gx + gy) * (TH / 2) - gz * ZPX };
}

/**
 * Position inside a 32×16 ground diamond whose top (N) corner is at pixel corner (16, 0): u runs N→E (ground x),
 * v runs N→W (ground y), both 0..1 inside. Pixel centres never fall on a diamond edge, so 2×2 diamonds tile
 * the plane exactly (each row is 2, 6, …, 30, 30, …, 2 px wide).
 */
export function tileUV(px: number, py: number): { u: number; v: number } {
  const { gx, gy } = groundAt(px, py, 16, 0);
  return { u: gx, v: gy };
}

export const inTile = (px: number, py: number) => {
  const { u, v } = tileUV(px, py);
  return u >= 0 && u < 1 && v >= 0 && v < 1;
};

// ---------- Ray caster ----------

/** Where a view ray hit a surface: t is the hit's height z; (a, b) are the surface's own coordinates in tiles. */
export interface Hit { t: number; a: number; b: number; x: number; y: number; z: number }

export interface Surface {
  /** Hit test for the view ray through ground point (gx, gy, 0) toward the viewer, along (1, 1, 1). */
  hit(gx: number, gy: number): Hit | null;
  /** Colour at the hit; (px, py) is the pixel, for dithering. */
  color(h: Hit, px: number, py: number): Color;
}

type Shade = (h: Hit, px: number, py: number) => Color;

const within = (v: number, lo: number, hi: number) => v >= lo - 1e-9 && v <= hi + 1e-9;

/** Horizontal rectangle at height z: a along x, b along y. */
export function topFace(x0: number, x1: number, y0: number, y1: number, z: number, color: Shade): Surface {
  return {
    hit(gx, gy) {
      const x = gx + z, y = gy + z;
      return within(x, x0, x1) && within(y, y0, y1) ? { t: z, a: x - x0, b: y - y0, x, y, z } : null;
    },
    color,
  };
}

/** Wall at y = Y facing +y (the left-hand face on the screen): a along x, b = height. */
export function leftFace(x0: number, x1: number, Y: number, z0: number, z1: number, color: Shade): Surface {
  return {
    hit(gx, gy) {
      const t = Y - gy, x = gx + t;
      return within(x, x0, x1) && within(t, z0, z1) ? { t, a: x - x0, b: t - z0, x, y: Y, z: t } : null;
    },
    color,
  };
}

/** Wall at x = X facing +x (the right-hand face on the screen): a along y, b = height. */
export function rightFace(y0: number, y1: number, X: number, z0: number, z1: number, color: Shade): Surface {
  return {
    hit(gx, gy) {
      const t = X - gx, y = gy + t;
      return within(y, y0, y1) && within(t, z0, z1) ? { t, a: y - y0, b: t - z0, x: X, y, z: t } : null;
    },
    color,
  };
}

/** A box seen from the front: top, left (+y) and right (+x) faces. */
export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: { top: Shade; left: Shade; right: Shade }): Surface[] {
  return [topFace(x0, x1, y0, y1, z1, c.top), leftFace(x0, x1, y1, z0, z1, c.left), rightFace(y0, y1, x1, z0, z1, c.right)];
}

/**
 * Gable roof with the ridge along x at y = yr, height zr, falling with slope s (height per tile) to both sides,
 * over x0..x1 and y0..y1. Returns the front slope (facing +y), the back slope, and the gable triangle at x = gx1
 * (right-hand face) from the wall top zw up to the roof line.
 */
export function gableRoof(o: { x0: number; x1: number; y0: number; y1: number; yr: number; zr: number; s: number; gx1: number; gy0: number; gy1: number; zw: number },
  c: { front: Shade; back: Shade; gable: Shade }): Surface[] {
  const front: Surface = {
    hit(gx, gy) {
      const t = (o.zr - o.s * (gy - o.yr)) / (1 + o.s), x = gx + t, y = gy + t;
      return within(x, o.x0, o.x1) && within(y, o.yr, o.y1) ? { t, a: x - o.x0, b: y - o.yr, x, y, z: t } : null;
    },
    color: c.front,
  };
  const back: Surface = {
    hit(gx, gy) {
      if (Math.abs(1 - o.s) < 1e-6) return null;
      const t = (o.zr - o.s * (o.yr - gy)) / (1 - o.s), x = gx + t, y = gy + t;
      return within(x, o.x0, o.x1) && within(y, o.y0, o.yr) ? { t, a: x - o.x0, b: o.yr - y, x, y, z: t } : null;
    },
    color: c.back,
  };
  const gable: Surface = {
    hit(gx, gy) {
      const t = o.gx1 - gx, y = gy + t;
      if (!within(y, o.gy0, o.gy1) || t < o.zw) return null;
      if (t > o.zr - o.s * Math.abs(y - o.yr)) return null;
      return { t, a: y - o.gy0, b: t - o.zw, x: o.gx1, y, z: t };
    },
    color: c.gable,
  };
  return [front, back, gable];
}

/**
 * Render surfaces into a canvas: for every pixel the front-most hit wins (largest t along the view ray).
 * Ground (0, 0, 0) is at pixel corner (ox, oy). `ground` colours pixels that hit nothing (e.g. a cast shadow).
 */
export function raycast(p: Pix, surfaces: Surface[], ox: number, oy: number, ground?: (gx: number, gy: number, px: number, py: number) => Color) {
  for (let py = 0; py < p.h; py++) for (let px = 0; px < p.w; px++) {
    const { gx, gy } = groundAt(px, py, ox, oy);
    let best: Hit | null = null, bs: Surface | null = null;
    for (const s of surfaces) {
      const h = s.hit(gx, gy);
      if (h && (!best || h.t > best.t + 1e-9)) { best = h; bs = s; }
    }
    if (best && bs) {
      const c = bs.color(best, px, py);
      if (c !== null) p.set(px, py, c);
    } else if (ground) {
      const c = ground(gx, gy, px, py);
      if (c !== null) p.set(px, py, c);
    }
  }
}

/** A solid colour shader. */
export const flat = (c: Color): Shade => () => c;
