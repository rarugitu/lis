/**
 * Shared helpers for the scenery generators (ported from Żaba's scenery-lib, adapted to isometric tiles).
 * Everything is deterministic and uses palette colour names only.
 */
import { Pix, bayer, hashSeed, rng, valueNoise, type Color } from '../lib/pixel.ts';

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const frac = (v: number) => v - Math.floor(v);

/** Small hash in [0,1) for per-item choices. */
export function hash01(...parts: (string | number)[]): number {
  return rng(hashSeed(...parts))();
}

/**
 * Value noise over a ground tile's (u, v), with period 1 in both: tiles built from it join seamlessly in any
 * arrangement. `cells` is the number of noise cells per tile side.
 */
export function uvNoise(name: string, cells = 4): (u: number, v: number) => number {
  const n = valueNoise(hashSeed('ground', name), cells);
  return (u, v) => n(u * cells, v * cells);
}

/** Pixel-space value noise (not tileable) for props. */
export function pixNoise(name: string, cell = 3): (x: number, y: number) => number {
  const n = valueNoise(hashSeed('prop', name), 64);
  return (x, y) => n(x / cell, y / cell);
}

/**
 * Corner field of a ground transition tile in [0,1] (1 = the layer's terrain). Corners: bit 1 N (u 0, v 0),
 * 2 E (u 1, v 0), 4 S (u 1, v 1), 8 W (u 0, v 1). Smoothstep weights make the field flat at each edge, so along a
 * shared edge it depends only on that edge's two corners: neighbouring tiles join seamlessly.
 */
export function cornerField(mask: number, u: number, v: number): number {
  const su = smooth(u), sv = smooth(v);
  const n = mask & 1, e = (mask >> 1) & 1, s = (mask >> 2) & 1, w = (mask >> 3) & 1;
  return (1 - su) * (1 - sv) * n + su * (1 - sv) * e + su * sv * s + (1 - su) * sv * w;
}

// ---------- Foliage (trees, bushes) ----------

export interface Clump { x: number; y: number; r: number }
export interface Ramp { dark: Color; shade: Color; mid: Color; light: Color; hi: Color }

export const LEAF: Ramp = { dark: 'grass-0', shade: 'grass-1', mid: 'grass-2', light: 'grass-3', hi: 'grass-4' };
export const FOREST: Ramp = { dark: 'forest-0', shade: 'forest-1', mid: 'forest-2', light: 'forest-3', hi: 'grass-2' };
export const FOREST_DARK: Ramp = { dark: 'forest-0', shade: 'forest-0', mid: 'forest-1', light: 'forest-2', hi: 'forest-3' };

/** Which clump owns a pixel: the front-most (last in the list) whose disc covers it. */
export function clumpAt(clumps: Clump[], x: number, y: number, edgeJitter?: (x: number, y: number) => number) {
  let best = -1, bx = 0, by = 0, br = 1;
  for (let i = 0; i < clumps.length; i++) {
    const c = clumps[i];
    const dx = x + 0.5 - c.x, dy = y + 0.5 - c.y;
    const r = c.r + (edgeJitter ? edgeJitter(x, y) : 0);
    if (dx * dx + dy * dy <= r * r) { best = i; bx = c.x; by = c.y; br = c.r; }
  }
  return best < 0 ? null : { i: best, nx: (x + 0.5 - bx) / br, ny: (y + 0.5 - by) / br };
}

/** Paint leafy clumps lit from the top-left; pixels just behind a nearer clump get its shadow. */
export function paintFoliage(p: Pix, clumps: Clump[], ramp: Ramp, opts: { seed: string; jitter?: number; underside?: boolean }) {
  const jit = pixNoise(opts.seed + '-jit', 1.5);
  const edgeJitter = opts.jitter ? (x: number, y: number) => (jit(x, y) - 0.5) * opts.jitter! : undefined;
  const owner = (x: number, y: number) => clumpAt(clumps, x, y, edgeJitter);
  const speck = pixNoise(opts.seed + '-speck', 1.2);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const o = owner(x, y);
    if (!o) continue;
    const { nx, ny } = o;
    const lit = -(nx * 0.6 + ny * 0.8);
    const d = Math.sqrt(nx * nx + ny * ny);
    let c: Color = ramp.mid;
    if (d > 0.45 && lit > 0.2) c = ramp.light;
    if (d > 0.7 && lit > 0.55) c = ramp.hi;
    if (d > 0.55 && lit < -0.15) c = ramp.shade;
    if (d > 0.82 && lit < -0.5) c = ramp.dark;
    const s = speck(x, y);
    if (c === ramp.mid && s > 0.7 && lit > -0.2 && bayer(x, y) < 0.4) c = ramp.light;
    if (c === ramp.mid && s < 0.3 && bayer(x, y) < 0.4) c = ramp.shade;
    const n1 = owner(x - 1, y - 1), n2 = owner(x, y - 2);
    if ((n1 && n1.i > o.i) || (n2 && n2.i > o.i && n2.ny > 0.6)) c = c === ramp.light || c === ramp.hi ? ramp.mid : ramp.shade;
    p.set(x, y, c);
  }
  if (opts.underside) {
    const src = p.clone();
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const v = src.get(x, y);
      if (v === null || v === 'shadow') continue;
      if (src.get(x, y + 1) === null) p.set(x, y, ramp.dark);
      else if (src.get(x, y + 2) === null && v !== ramp.hi) p.set(x, y, ramp.shade);
    }
  }
}

/** Soft ground shadow ellipse in the see-through shadow tone, under whatever is already drawn. */
export function groundShadow(p: Pix, cx: number, cy: number, rx: number, ry: number) {
  p.ellipse(cx, cy, rx, ry, 'shadow', (x, y) => p.get(x, y) === null);
}

/** Clear a 1 px border so nothing touches the frame edge (AG-05). */
export function clearBorder(p: Pix) {
  for (let x = 0; x < p.w; x++) { p.set(x, 0, null); p.set(x, p.h - 1, null); }
  for (let y = 0; y < p.h; y++) { p.set(0, y, null); p.set(p.w - 1, y, null); }
}
