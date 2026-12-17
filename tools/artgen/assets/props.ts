/**
 * Organic props (PRD Appendix B.4): orchard and forest trees, bushes (with a hen peeking out), wheat, rocks,
 * flowers, reeds and lily pads. No outlines on scenery, light from the top-left, soft shadows in the one
 * see-through tone (AT-06). The hen's head in a bush is a character part, so it gets the ink outline.
 */
import { Pix, bayer, rng, hashSeed, type Color } from '../lib/pixel.ts';
import { box, raycast, type Hit } from '../lib/iso.ts';
import type { GeneratorModule } from '../lib/types.ts';
import { FOREST, FOREST_DARK, LEAF, clearBorder, groundShadow, paintFoliage, pixNoise, type Clump, type Ramp } from './lib.ts';

// ---------- Orchard tree (48×56, anchor 24,48) ----------

function trunk(p: Pix, cx: number, base: number, top: number, w: number, dark = false) {
  for (let y = top; y <= base; y++) {
    const flare = y > base - 3 ? base - y < 1 ? 2 : 1 : 0;
    for (let x = Math.round(cx - w / 2 - flare); x < Math.round(cx + w / 2 + flare); x++) {
      const k = (x - (cx - w / 2 - flare)) / (w + 2 * flare);
      if (dark) p.set(x, y, k < 0.35 ? 'wood-2' : k < 0.7 ? 'wood-1' : 'wood-0');
      else p.set(x, y, k < 0.3 ? 'wood-3' : k < 0.7 ? 'wood-2' : 'wood-1');
    }
  }
}

const ORCHARD_CLUMPS: Clump[] = [
  { x: 15, y: 24, r: 8 }, { x: 33, y: 25, r: 8 }, { x: 24, y: 13, r: 9 },
  { x: 16, y: 17, r: 7.5 }, { x: 31, y: 16, r: 8 }, { x: 24, y: 24, r: 10 },
];

function orchardTree(variant: string, frame: number, anim: string): Pix {
  const p = new Pix(48, 56);
  groundShadow(p, 26, 48.5, 13, 4);
  trunk(p, 24, 48, 30, 5);
  // A branch fork showing under the canopy.
  p.set(21, 31, 'wood-2').set(20, 30, 'wood-2').set(27, 31, 'wood-1').set(28, 30, 'wood-1');
  const dx = anim === 'shake' ? [1, -1][frame] : 0;
  const ramp: Ramp = variant === 'blossom'
    ? { dark: 'grass-1', shade: 'grass-2', mid: 'grass-3', light: 'grass-4', hi: 'white' }
    : LEAF;
  const f = new Pix(48, 56);
  paintFoliage(f, ORCHARD_CLUMPS.map((c) => ({ ...c, x: c.x + dx })), ramp, { seed: 'orchard', jitter: 1.4, underside: true });
  p.blit(f, 0, 0);
  // Fruit or blossom on the canopy, more on the lit side.
  const r = rng(hashSeed('fruit', variant));
  const n = variant === 'blossom' ? 22 : 11;
  for (let i = 0; i < n; i++) {
    const x = Math.round(9 + r() * 30 + dx), y = Math.round(7 + r() * 24);
    const here = f.get(x, y), below = f.get(x, y + 1), right = f.get(x + 1, y);
    if (!here || !below || !right || here === ramp.dark) continue;
    if (variant === 'apple') { p.set(x, y, 'red-2').set(x + 1, y, 'red-1').set(x, y + 1, 'red-1').set(x + 1, y + 1, 'red-0'); }
    else if (variant === 'pear') { p.set(x, y, 'wheat-3').set(x + 1, y, 'wheat-2').set(x, y + 1, 'wheat-2').set(x + 1, y + 1, 'wheat-1').set(x, y - 1, 'grass-4'); }
    else { p.set(x, y, r() < 0.5 ? 'pink' : 'white'); if (r() < 0.5) p.set(x + 1, y, 'pink'); }
  }
  clearBorder(p);
  return p;
}

// ---------- Forest trees (40×56, anchor 20,48) ----------

function pine(p: Pix, cx: number, top: number, base: number, halfW: number, ramp: Ramp, seed: string) {
  const tiers = 4;
  const noise = pixNoise(seed, 1.5);
  const h = base - top;
  // Bottom tier first, so each tier above overlaps the one below and the lower tiers' wide skirts stay visible.
  for (let t = tiers - 1; t >= 0; t--) {
    const t0 = top + (h * t) / (tiers + 0.6), t1 = top + (h * (t + 1.6)) / (tiers + 0.6);
    const w = halfW * (0.45 + (0.55 * (t + 1)) / tiers);
    for (let y = Math.floor(t0); y <= Math.ceil(t1); y++) {
      const k = (y - t0) / (t1 - t0);
      if (k < 0 || k > 1) continue;
      const half = w * Math.min(1, k * 1.05) + (k > 0.85 ? (noise(cx, y) - 0.5) * 1.5 : 0);
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const nx = (x + 0.5 - cx) / Math.max(1, half);
        // Lit on the left, shaded on the right, darker underside of each tier.
        let c: Color = ramp.mid;
        if (nx < -0.25) c = ramp.light;
        if (nx < -0.65 && k > 0.3 && k < 0.8) c = ramp.hi;
        if (nx > 0.35) c = ramp.shade;
        if (k > 0.86) c = nx < -0.2 ? ramp.shade : ramp.dark;
        if (c === ramp.mid && noise(x * 2, y * 2) > 0.68 && bayer(x, y) < 0.5) c = ramp.light;
        p.set(x, y, c);
      }
    }
  }
}

function forestTree(variant: string): Pix {
  const p = new Pix(40, 56);
  groundShadow(p, 22, 48.5, 12, 3.5);
  if (variant === 'pine' || variant === 'pine-tall') {
    trunk(p, 20, 48, 40, 4, true);
    if (variant === 'pine') pine(p, 20, 8, 44, 15, FOREST, 'pine-a');
    else pine(p, 20, 2, 44, 12.5, FOREST_DARK, 'pine-b');
  } else {
    trunk(p, 20, 48, 36, 4, true);
    const clumps: Clump[] = variant === 'round'
      ? [{ x: 12, y: 30, r: 8 }, { x: 28, y: 30, r: 8 }, { x: 20, y: 17, r: 9 }, { x: 13, y: 22, r: 7.5 }, { x: 27, y: 21, r: 7.5 }, { x: 20, y: 28, r: 9.5 }]
      : [{ x: 13, y: 31, r: 7.5 }, { x: 27, y: 29, r: 8 }, { x: 19, y: 15, r: 8.5 }, { x: 12, y: 22, r: 7.5 }, { x: 28, y: 19, r: 7.5 }, { x: 20, y: 25, r: 10 }];
    const f = new Pix(40, 56);
    paintFoliage(f, clumps, variant === 'round' ? FOREST : FOREST_DARK, { seed: 'forest-' + variant, jitter: 0.8, underside: true });
    p.blit(f, 0, 0);
  }
  clearBorder(p);
  return p;
}

// ---------- Bush (32×24, anchor 16,16) ----------

const BUSH: Record<string, Clump[]> = {
  a: [{ x: 10, y: 13, r: 6 }, { x: 22, y: 13, r: 6.5 }, { x: 16, y: 8, r: 6.5 }, { x: 16, y: 14, r: 7 }],
  b: [{ x: 9, y: 14, r: 5.5 }, { x: 23, y: 12, r: 6 }, { x: 14, y: 8, r: 6 }, { x: 20, y: 7, r: 5 }, { x: 16, y: 14, r: 7 }],
};

/** A hen's head peeking out of the bush, facing right: white, red comb and wattle, orange beak. */
const HEN_HEAD = [
  '..rr...',
  '.rrrr..',
  '.wwww..',
  'wwwkwo.',
  'wwwwwoo',
  'cwwwr..',
  '.cwwr..',
];
const HEN_KEY: Record<string, Color> = { r: 'red-1', w: 'white', k: 'ink', o: 'orange', c: 'cream' };

function bush(variant: string, anim: string, frame: number): Pix {
  const p = new Pix(32, 24);
  groundShadow(p, 17, 17.5, 13, 3);
  const dx = anim === 'rustle' ? [1, -1][frame] : 0;
  const clumps = (BUSH[variant] ?? BUSH.a).map((c) => ({ ...c, x: c.x + (c.y < 12 ? dx : 0) }));
  const f = new Pix(32, 24);
  paintFoliage(f, clumps, LEAF, { seed: 'bush-' + (variant === 'b' ? 'b' : 'a'), jitter: 1.1, underside: true });
  p.blit(f, 0, 0);
  if (variant === 'berry') {
    for (const [bx, by] of [[11, 9], [20, 10], [8, 14], [24, 15], [15, 13], [18, 6]] as [number, number][]) {
      const x = bx + (by < 12 ? dx : 0);
      if (f.get(x, by)) { p.set(x, by, 'red-1'); p.set(x - 1, by - 1, 'red-2'); }
    }
  }
  if (variant === 'hen') {
    const head = new Pix(9, 9);
    head.stamp(HEN_HEAD, 1, 1, HEN_KEY);
    head.outline('ink');
    p.blit(head, 15 + dx, 0);
    // Leaves in front of the neck.
    for (const [x, y] of [[16, 8], [17, 8], [19, 9], [20, 8], [18, 9]] as [number, number][]) p.set(x + dx, y, y === 8 ? 'grass-3' : 'grass-2');
  }
  clearBorder(p);
  return p;
}

// ---------- Wheat (32×32, anchor 16,24) ----------

/** Wheat height in tiles: 12 px, so the fox in the field shows from the shoulders up (§4). */
const WHEAT_H = 0.75;

/** Ear marks on the field's top, as an 8×8 pixel pattern (tiles sit on a 16×8 grid, so it joins seamlessly). */
const EARS = [
  '3.......',
  '2...3...',
  '.......2',
  '.3..2...',
  '.2......',
  '.....3..',
  '3....2..',
  '2.......',
];

/**
 * A tile of standing wheat: a block of stalks with a textured top, drawn with the ray caster so neighbouring tiles
 * merge into one field, plus ears sticking up at seeded spots so the top edge is ragged. Variant c has a poppy.
 */
function wheat(variant: string, anim: string, frame: number): Pix {
  const p = new Pix(32, 32);
  const sway = anim === 'rustle' ? [-1, 1, 0][frame] : 0;
  const top = (h: Hit, px: number, py: number): Color => {
    void h;
    const c = EARS[((py % 8) + 8) % 8][((px % 8) + 8) % 8];
    return c === '3' ? 'wheat-3' : c === '2' ? 'wheat-2' : 'wheat-1';
  };
  const left = (h: Hit, px: number): Color => {
    if (h.b > WHEAT_H - 0.12) return px % 3 === 0 ? 'wheat-3' : 'wheat-2';
    if (h.b < 0.1) return 'wheat-0';
    return px % 2 === 0 ? 'wheat-0' : 'wheat-1';
  };
  const right = (h: Hit, px: number): Color => {
    if (h.b > WHEAT_H - 0.12) return px % 3 === 0 ? 'wheat-2' : 'wheat-1';
    return px % 2 === 0 ? 'earth-2' : 'wheat-0';
  };
  raycast(p, box(0, 1, 0, 1, 0, WHEAT_H, { top, left, right }), 16, 16);
  // Ears sticking up out of the top.
  const r = rng(hashSeed('wheat-tips', variant));
  for (let i = 0; i < 9; i++) {
    const u = 0.08 + r() * 0.84, v = 0.08 + r() * 0.84;
    const x = Math.round(16 + (u - v) * 16 + sway), y = Math.round(16 + (u + v) * 8 - WHEAT_H * 16);
    p.set(x, y - 3, 'wheat-3').set(x, y - 2, 'wheat-2').set(x, y - 1, 'wheat-2').set(x + 1, y - 1, 'wheat-1');
  }
  if (variant === 'c') {
    // One poppy among the ears.
    const u = 0.3 + r() * 0.4, v = 0.3 + r() * 0.4;
    const x = Math.round(16 + (u - v) * 16), y = Math.round(16 + (u + v) * 8 - WHEAT_H * 16);
    p.set(x, y - 1, 'red-2').set(x + 1, y - 1, 'red-1').set(x, y, 'red-1').set(x + 1, y, 'red-0');
  }
  clearBorder(p);
  return p;
}

// ---------- Rock (32×24, anchor 16,16) ----------

const rockNoise = pixNoise('rock', 2);

function rockBlob(p: Pix, cx: number, cy: number, rx: number, ry: number, moss: boolean) {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    const d = dx * dx + (dy > 0 ? dy * dy * 1.8 : dy * dy);
    if (d > 1) continue;
    const n = rockNoise(x, y);
    const lit = -(dx * 0.6 + dy * 0.8) + (n - 0.5) * 0.5;
    let c: Color = 'stone-2';
    if (lit > 0.3) c = 'stone-3';
    if (lit < -0.25) c = 'stone-1';
    if (lit < -0.75 || (dy > 0.45 && dx > -0.4)) c = 'stone-1';
    if (dy > 0.62) c = 'stone-0';
    if (lit > 0.8 && bayer(x, y) < 0.5) c = 'white';
    if (moss && dy < -0.35 && n > 0.45 && dx > -0.6 && dx < 0.55) c = lit > 0.5 ? 'grass-4' : 'grass-3';
    p.set(x, y, c);
  }
}

function rock(variant: string): Pix {
  const p = new Pix(32, 24);
  groundShadow(p, 18, 17, 13, 3.5);
  if (variant === 'a') {
    rockBlob(p, 21, 14, 7, 5.5, false);
    rockBlob(p, 13, 12, 9, 8, false);
    p.set(14, 13, 'stone-1').set(15, 14, 'stone-1').set(15, 15, 'stone-1');
  } else {
    rockBlob(p, 16, 12, 11, 8.5, true);
    rockBlob(p, 25, 16, 4, 3, false);
  }
  clearBorder(p);
  return p;
}

// ---------- Flowers (32×20, anchor 16,12) ----------

const FLOWER_COLORS: Record<string, [Color, Color][]> = {
  yellow: [['yellow', 'orange']],
  pink: [['pink', 'yellow']],
  white: [['white', 'yellow']],
  mixed: [['yellow', 'orange'], ['pink', 'yellow'], ['white', 'yellow'], ['lilac', 'yellow']],
};

function flowers(variant: string): Pix {
  const p = new Pix(32, 20);
  const r = rng(hashSeed('flowers', variant));
  const spots: [number, number][] = [];
  for (let i = 0; i < 5; i++) {
    const u = 0.18 + ((i * 0.37 + r() * 0.3) % 1) * 0.64, v = 0.18 + r() * 0.64;
    spots.push([Math.round(16 + (u - v) * 16), Math.round(4 + (u + v) * 8)]);
  }
  spots.sort((a, b) => a[1] - b[1]);
  const colors = FLOWER_COLORS[variant];
  spots.forEach(([x, y], i) => {
    const [petal, eye] = colors[i % colors.length];
    const shade: Color = petal === 'white' ? 'stone-3' : petal === 'yellow' ? 'orange' : petal === 'pink' ? 'red-2' : 'purple';
    // Stem and two leaves.
    p.set(x, y, 'grass-1').set(x, y - 1, 'grass-1').set(x - 1, y, 'grass-3').set(x + 1, y - 1, 'grass-2');
    // A 5-petal blossom, lit at the top-left, shaded at the bottom-right.
    const t = y - 4;
    p.set(x, t - 1, petal).set(x - 1, t, petal).set(x + 1, t, shade).set(x, t + 1, shade).set(x - 1, t - 1, petal).set(x, t, eye);
  });
  clearBorder(p);
  return p;
}

// ---------- Reeds (16×24, anchor 8,20) and lily pads (16×10, anchor 8,5) ----------

function reeds(frame: number): Pix {
  const p = new Pix(16, 24);
  const sway = [0, 1][frame];
  const blades: [number, number, number, Color][] = [[5, 9, -2, 'grass-1'], [7, 4, 1, 'grass-2'], [9, 7, 2, 'grass-3'], [11, 11, 3, 'grass-2'], [8, 12, -1, 'grass-3']];
  for (const [bx, top, lean, c] of blades) {
    for (let y = 20; y >= top; y--) {
      const k = (20 - y) / (20 - top);
      p.set(Math.round(bx + (lean + sway) * k * k), y, c);
    }
  }
  for (const [cx, cy] of [[7, 6], [10, 9]] as [number, number][]) {
    const x = cx + sway;
    p.set(x, cy, 'earth-1').set(x, cy + 1, 'earth-1').set(x, cy + 2, 'earth-0').set(x + 1, cy, 'earth-0').set(x + 1, cy + 1, 'earth-0').set(x, cy - 1, 'grass-2');
  }
  clearBorder(p);
  return p;
}

function lily(variant: string): Pix {
  const p = new Pix(16, 10);
  p.ellipse(7.5, 5, 6, 3, 'grass-2');
  for (let y = 0; y < 10; y++) for (let x = 0; x < 16; x++) {
    if (!p.get(x, y)) continue;
    if (x >= 8 && x <= 13 && Math.abs(y - 5 + (x - 8) * 0.0) < 1 && y >= 4 && y <= 5) p.set(x, y, null); // the notch
  }
  for (let y = 0; y < 10; y++) for (let x = 0; x < 16; x++) {
    const c = p.get(x, y);
    if (!c) continue;
    if (!p.get(x, y + 1)) p.set(x, y, 'grass-1');
    else if (!p.get(x, y - 1) || !p.get(x - 1, y)) p.set(x, y, 'grass-3');
  }
  if (variant === 'flower') {
    p.set(5, 3, 'pink').set(6, 2, 'white').set(7, 3, 'pink').set(6, 3, 'yellow').set(5, 4, 'pink').set(7, 4, 'pink').set(6, 4, 'pink');
  }
  clearBorder(p);
  return p;
}

export const propGenerators: GeneratorModule['generators'] = {
  'prop-tree': ({ variant, anim, frame }) => orchardTree(variant ?? 'apple', frame, anim),
  'prop-forest-tree': ({ variant }) => forestTree(variant ?? 'pine'),
  'prop-bush': ({ variant, anim, frame }) => bush(variant ?? 'a', anim, frame),
  'prop-wheat': ({ variant, anim, frame }) => wheat(variant ?? 'a', anim, frame),
  'prop-rock': ({ variant }) => rock(variant ?? 'a'),
  'prop-flowers': ({ variant }) => flowers(variant ?? 'mixed'),
  'prop-reeds': ({ frame }) => reeds(frame),
  'prop-lily': ({ variant }) => lily(variant ?? 'pad'),
};

