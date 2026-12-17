/**
 * Ground tiles (PRD Appendix B.3): 32×16 diamonds. `ground-grass` is the base under everything; the other layers
 * are 15 corner tiles each (D32), drawn over the grass on the dual grid. Every colour is a function of the
 * position inside the tile (u, v), periodic over the tile, so any two tiles join seamlessly; decorations are kept
 * away from the tile edges. No outlines on scenery (AT-06).
 */
import { Pix, bayer, type Color } from '../lib/pixel.ts';
import { tileUV, TW, TH } from '../lib/iso.ts';
import type { FrameCtx, GeneratorModule } from '../lib/types.ts';
import { cornerField, frac, hash01, uvNoise } from './lib.ts';

/** Pixel offsets in (u, v): one pixel right, one pixel down. */
const DU_X = 1 / TW, DV_X = -1 / TW, DU_Y = 1 / TH, DV_Y = 1 / TH;

/** Distance in tile units from (u, v) to the nearest tile edge (negative outside). */
const edgeDist = (u: number, v: number) => Math.min(u, v, 1 - u, 1 - v);

function eachPixel(fn: (px: number, py: number, u: number, v: number) => Color): Pix {
  const p = new Pix(TW, TH);
  for (let py = 0; py < TH; py++) for (let px = 0; px < TW; px++) {
    const { u, v } = tileUV(px, py);
    if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
    const c = fn(px, py, u, v);
    if (c !== null) p.set(px, py, c);
  }
  return p;
}

// ---------- Grass ----------

const grassFine = uvNoise('grass-fine', 8);

/** The shared grass texture: flat with sparse speckles (identical in every variant, so variants join seamlessly). */
function grassBase(u: number, v: number, px: number, py: number): Color {
  const f = grassFine(u, v);
  if (f > 0.74 && bayer(px, py) < 0.13) return 'grass-3';
  if (f < 0.24 && bayer(px, py) < 0.1) return 'grass-1';
  return 'grass-2';
}

/** A tuft: two light blades over a dark root, about 3×2 px. */
function tuft(p: Pix, x: number, y: number, light: Color = 'grass-3', dark: Color = 'grass-1') {
  p.paint(x, y - 1, light).paint(x + 2, y - 1, light).paint(x + 1, y, light).paint(x + 1, y + 1, dark);
}

/** Pixel position of a point (u, v) inside the tile. */
const pxOf = (u: number, v: number) => ({ x: Math.round(16 + (u - v) * 16 - 0.5), y: Math.round((u + v) * 8 - 0.5) });

/**
 * Six grass variants: the same base with different interior details, placed at random by the game, so the base
 * pattern never shows as a grid: tufts, a light patch, a darker clump, tiny flowers, clover.
 */
function grassTile(variant: number): Pix {
  const p = eachPixel((px, py, u, v) => {
    if (variant === 2) {
      const d = Math.hypot((u - 0.5) * 1.1, v - 0.48);
      if (d < 0.2 || (d < 0.27 && bayer(px, py) < 0.5)) return 'grass-3';
    }
    if (variant === 5) {
      const d = Math.hypot(u - 0.45, (v - 0.55) * 1.2);
      if (d < 0.17) return (px + py) % 3 === 0 ? 'grass-4' : 'grass-3';
    }
    return grassBase(u, v, px, py);
  });
  const tufts = [2, 3, 1, 4, 2, 1][variant];
  for (let i = 0; i < tufts; i++) {
    const u = 0.25 + hash01('tuft', variant, i, 'u') * 0.5, v = 0.25 + hash01('tuft', variant, i, 'v') * 0.5;
    const { x, y } = pxOf(u, v);
    if (variant === 3) tuft(p, x - 1, y, 'grass-1', 'grass-0');
    else tuft(p, x - 1, y, hash01('tuft', variant, i, 'c') < 0.3 ? 'grass-4' : 'grass-3');
  }
  if (variant === 3) tuft(p, 15, 8, 'grass-3', 'grass-1');
  if (variant === 4) {
    for (const [u, v, c] of [[0.35, 0.45, 'white'], [0.62, 0.4, 'yellow'], [0.5, 0.68, 'white']] as const) {
      const { x, y } = pxOf(u, v);
      p.paint(x, y, c).paint(x, y + 1, 'grass-1');
    }
  }
  return p;
}

// ---------- Overlay layers ----------

interface Layer {
  /** How ragged the boundary is (0..1). */
  rough: number;
  noiseCells: number;
  /** Colour inside the layer. `edge` tells which neighbours are outside: up, down, left, right, and the distance to the boundary in px. */
  fill(u: number, v: number, px: number, py: number, edge: Edge, seed: string, frame: number): Color;
  /** Colour of a pixel just outside the layer (null = leave the grass). */
  outside?(u: number, v: number, px: number, py: number, edge: Edge): Color;
}

interface Edge { up: boolean; down: boolean; left: boolean; right: boolean; up2: boolean; up3: boolean; near: number }

const pathNoise = uvNoise('path', 6), yardNoise = uvNoise('yard', 6), soilNoise = uvNoise('soil', 4), runNoise = uvNoise('run', 8);
const forestNoise = uvNoise('forest', 4), waterNoise = uvNoise('water', 3);

/** Pebbles and other details at spots well inside a tile, seeded by the variant so variants differ. */
function spotAt(name: string, seed: string, u: number, v: number, count: number, rad = 0.05): number {
  for (let i = 0; i < count; i++) {
    const cu = 0.25 + hash01(name, seed, i, 'u') * 0.5, cv = 0.25 + hash01(name, seed, i, 'v') * 0.5;
    if (Math.abs(u - cu) < rad && Math.abs(v - cv) < rad) return i + 1;
  }
  return 0;
}

const LAYERS: Record<string, Layer> = {
  path: {
    rough: 0.35, noiseCells: 4,
    fill(u, v, px, py, e, seed) {
      if (e.down || e.right || e.left) return 'sand-0';
      if (e.up) return 'sand-0';
      const n = pathNoise(u, v);
      const pebble = edgeDist(u, v) > 0.18 && e.near > 3 ? spotAt('pebble', seed, u, v, 2, 0.035) : 0;
      if (pebble) return bayer(px, py) < 0.5 ? 'stone-2' : 'stone-3';
      if (n > 0.62 && bayer(px, py) < 0.5) return 'sand-2';
      if (n < 0.3 && bayer(px, py) < 0.2) return 'sand-0';
      return 'sand-1';
    },
    outside(_u, _v, _px, _py, e) { return e.down ? 'grass-1' : null; },
  },
  yard: {
    rough: 0.3, noiseCells: 4,
    fill(u, v, px, py, e, seed) {
      if (e.down || e.left || e.right || e.up) return 'yard-0';
      const stone = edgeDist(u, v) > 0.16 && e.near > 2 ? spotAt('cobble', seed, u, v, 3, 0.045) : 0;
      if (stone) return (px + py) % 2 ? 'yard-2' : 'sand-1';
      const n = yardNoise(u, v);
      if (n > 0.7 && bayer(px, py) < 0.1) return 'yard-2';
      if (n < 0.25 && bayer(px, py) < 0.08) return 'yard-0';
      return 'yard-1';
    },
    outside(_u, _v, _px, _py, e) { return e.down ? 'grass-1' : null; },
  },
  soil: {
    rough: 0.25, noiseCells: 4,
    fill(u, v, px, py, e) {
      if (e.down || e.left || e.right || e.up) return 'earth-1';
      // Furrows along ground x: stripes of constant v, 4 per tile.
      const f = frac(v * 4 + 0.15);
      const n = soilNoise(u, v);
      if (f < 0.22) return 'earth-1';
      if (f < 0.38) return n > 0.7 && bayer(px, py) < 0.5 ? 'earth-1' : 'earth-2';
      if (f > 0.78) return 'earth-3';
      return 'earth-2';
    },
    outside(_u, _v, _px, _py, e) { return e.down ? 'grass-1' : null; },
  },
  run: {
    rough: 0.2, noiseCells: 4,
    fill(u, v, px, py, e) {
      if (e.down || e.left || e.right || e.up) return 'yard-0';
      // Scattered straw: short dashes along ground x, from a lattice of seeded spots.
      const cu = Math.floor(u * 5), cv = Math.floor(v * 5);
      const h = hash01('straw', cu, cv);
      const su = frac(u * 5), sv = frac(v * 5);
      if (h > 0.45 && Math.abs(sv - h) < 0.1 && su > 0.2 && su < 0.75) return h > 0.75 ? 'wheat-2' : 'wheat-1';
      const n = runNoise(u, v);
      if (n > 0.7 && bayer(px, py) < 0.15) return 'sand-2';
      return 'sand-1';
    },
  },
  forest: {
    rough: 0.3, noiseCells: 4,
    fill(u, v, px, py, e) {
      if (e.up || e.left || e.right) return 'forest-3';
      const n = forestNoise(u, v);
      if (n > 0.62 && bayer(px, py) < 0.5) return 'forest-1';
      if (n < 0.3 && bayer(px, py) < 0.3) return 'forest-3';
      return 'forest-2';
    },
  },
  water: {
    rough: 0.2, noiseCells: 3,
    fill(u, v, px, py, e, seed, frame) {
      // Bank: where grass is above (behind) the water, a 2 px earth face drops to the water, then a dark line.
      if (e.up) return 'earth-2';
      if (e.up2) return 'earth-1';
      if (e.up3) return 'water-0';
      if (e.down) return 'water-3';
      if (e.left || e.right) return 'water-2';
      if (e.near <= 2) return 'water-2';
      // Glints: two short horizontal dashes per tile, well inside the water, each lit in one of the frames.
      if (e.near > 3) {
        for (let i = 0; i < 2; i++) {
          const U = 0.22 + hash01('glint', seed, i, 'u') * 0.56, V = 0.22 + hash01('glint', seed, i, 'v') * 0.56;
          const X = 16 + (U - V) * 16, Y = (U + V) * 8;
          const phase = (Math.floor(hash01('glint', seed, i, 'p') * 3) + i) % 3;
          if (py !== Math.floor(Y)) continue;
          if (phase === frame && Math.abs(px + 0.5 - X) <= 1.5) return 'water-3';
          if (phase === (frame + 2) % 3 && Math.abs(px + 0.5 - X) <= 0.5) return 'water-2';
        }
      }
      const n = waterNoise(u, v);
      if (n < 0.22 && bayer(px, py) < 0.12) return 'water-2';
      return 'water-1';
    },
    outside(_u, _v, _px, _py, e) { return e.down ? 'grass-1' : null; },
  },
};

function layerTile(name: string, variant: string, frame: number): Pix {
  const mask = parseInt(variant, 10);
  const L = LAYERS[name];
  const rough = uvNoise(name + '-edge', L.noiseCells);
  const inside = (u: number, v: number) => {
    const cu = Math.min(1, Math.max(0, u)), cv = Math.min(1, Math.max(0, v));
    return cornerField(mask, cu, cv) + (rough(u, v) - 0.5) * L.rough > 0.5;
  };
  const at = (u: number, v: number, dx: number, dy: number) => inside(u + dx * DU_X + dy * DU_Y, v + dx * DV_X + dy * DV_Y);
  const near = (u: number, v: number, wantInside: boolean) => {
    for (let r = 1; r <= 4; r++) {
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) if (at(u, v, dx, dy) !== wantInside) return r;
    }
    return 9;
  };
  return eachPixel((px, py, u, v) => {
    const isIn = inside(u, v);
    if (isIn) {
      const e: Edge = {
        up: !at(u, v, 0, -1), down: !at(u, v, 0, 1), left: !at(u, v, -1, 0), right: !at(u, v, 1, 0),
        up2: !at(u, v, 0, -2), up3: !at(u, v, 0, -3), near: near(u, v, true),
      };
      return L.fill(u, v, px, py, e, variant, frame);
    }
    if (!L.outside) return null;
    const e: Edge = { up: at(u, v, 0, -1), down: at(u, v, 0, 1), left: at(u, v, -1, 0), right: at(u, v, 1, 0), up2: false, up3: false, near: 9 };
    return L.outside(u, v, px, py, e);
  });
}

// ---------- Gate mat ----------

/** A straw mat with a stone rim in front of the coop gate, where the fox gives the sack (§3.5). */
function gateMat(): Pix {
  return eachPixel((px, py, u, v) => {
    const d = edgeDist(u, v);
    if (d < 0.14) return null;
    if (d < 0.2) return (px + py) % 3 === 0 ? 'stone-2' : 'stone-3';
    const stripe = frac((u + v) * 3);
    if (stripe < 0.2) return 'wheat-1';
    return frac(v * 6) < 0.5 ? 'wheat-3' : 'wheat-2';
  });
}

export const groundGenerators: GeneratorModule['generators'] = {
  'ground-grass': ({ variant }: FrameCtx) => grassTile(Number(variant)),
  'ground-forest': ({ variant }) => layerTile('forest', variant ?? '15', 0),
  'ground-soil': ({ variant }) => layerTile('soil', variant ?? '15', 0),
  'ground-yard': ({ variant }) => layerTile('yard', variant ?? '15', 0),
  'ground-run': ({ variant }) => layerTile('run', variant ?? '15', 0),
  'ground-path': ({ variant }) => layerTile('path', variant ?? '15', 0),
  'ground-water': ({ variant, frame }) => layerTile('water', variant ?? '15', frame),
  'decal-gate': () => gateMat(),
};
