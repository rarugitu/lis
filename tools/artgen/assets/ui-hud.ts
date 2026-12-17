/**
 * The pictures the child reads instead of text (T12, PRD §3.1, §3.4, §3.5, §4, §6, Appendix B.6): the farmer's
 * task board and its post, digits in three sizes, the difference signs, ten-frame slots, dots and hen icons, level
 * 3's "too many" and "too few" arrows, the star and the eggs, the sack view (panel, nests, big hens), the screen-edge
 * pointers, the hen's "!", the gate and tap-to-move rings, and the give bubble at the gate.
 * Palette names only (Appendix C); light from the top-left (AT-06); an ink outline on everything that sits on the
 * farm, so it reads on grass, path, yard and wheat alike.
 */
import { Pix, type Color } from '../lib/pixel.ts';
import type { FrameCtx, FrameResult } from '../lib/types.ts';
import { blitC, disc, glyphPix, inkEdge, oval, rrDist, rrect, scale2x, shade } from './ui-draw.ts';
import { glyphOf } from './ui-font.ts';
import { drawHen } from './hen.ts';
import { POINTER_DIRS } from '../../../src/assets/spec.ts';

// ---------------------------------------------------------------- digits

/**
 * Chunky digits, 10×14 with 3 px strokes and round corners, so a 4-year-old can tell 6 from 8 on a TV from the sofa
 * (§3.1.2). `ui-digit` draws them as they are, `ui-digit-big` doubles them with Scale2x (smooth curves, no blocks).
 */
const DIGIT: Record<string, string[]> = {
  '0': ['..######..', '.########.', '###....###', '###....###', '###....###', '###....###', '###....###', '###....###', '###....###', '###....###', '###....###', '###....###', '.########.', '..######..'],
  '1': ['...####...', '..#####...', '.######...', '.##.###...', '....###...', '....###...', '....###...', '....###...', '....###...', '....###...', '....###...', '....###...', '.#########', '.#########'],
  '2': ['..######..', '.########.', '###....###', '.......###', '.......###', '......###.', '.....###..', '....###...', '...###....', '..###.....', '.###......', '###.......', '##########', '##########'],
  '3': ['..######..', '.########.', '###....###', '.......###', '.......###', '....#####.', '....#####.', '.......###', '.......###', '.......###', '###....###', '###....###', '.########.', '..######..'],
  '4': ['......###.', '.....####.', '....#####.', '...######.', '..###.###.', '.###..###.', '###...###.', '##########', '##########', '......###.', '......###.', '......###.', '......###.', '......###.'],
  '5': ['##########', '##########', '###.......', '###.......', '###.......', '########..', '#########.', '.......###', '.......###', '.......###', '###....###', '###....###', '.########.', '..######..'],
  '6': ['...#####..', '..######..', '.###......', '###.......', '###.......', '########..', '#########.', '###....###', '###....###', '###....###', '###....###', '###....###', '.########.', '..######..'],
  '7': ['##########', '##########', '.......###', '......###.', '......###.', '.....###..', '.....###..', '....###...', '....###...', '...###....', '...###....', '...###....', '...###....', '...###....'],
  '8': ['..######..', '.########.', '###....###', '###....###', '###....###', '.########.', '.########.', '###....###', '###....###', '###....###', '###....###', '###....###', '.########.', '..######..'],
  '9': ['..######..', '.########.', '###....###', '###....###', '###....###', '###....###', '###....###', '.#########', '..########', '.......###', '.......###', '......###.', '..######..', '..#####...'],
};

/** White digit with a cream underside and an ink outline (`outline` px thick), centred in a w×h frame. */
function digitPic(mask: Pix, w: number, h: number, outline: number): Pix {
  const q = new Pix(mask.w + outline * 2, mask.h + outline * 2);
  q.blit(mask.swap({ m: 'white' }), outline, outline);
  // The underside of each stroke in cream, a light pixel row on the top-left: a little depth.
  const src = q.clone();
  for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) {
    if (src.get(x, y) === null) continue;
    if (src.get(x, y + 1) === null || (outline > 1 && src.get(x, y + 2) === null)) q.set(x, y, 'cream');
  }
  for (let i = 0; i < outline; i++) q.outline('ink');
  const p = new Pix(w, h);
  return p.blit(q, Math.floor((w - q.w) / 2), Math.floor((h - q.h) / 2));
}

const digitMask = (d: string) => glyphPix(DIGIT[d], { '#': 'm' });

export const digit = (d: string) => digitPic(digitMask(d), 14, 18, 1);
export const digitBig = (d: string) => digitPic(scale2x(digitMask(d)), 26, 34, 2);
/** The small digits (egg totals) are the font's, outlined; the zero without the font's slash. */
export const digitSmall = (d: string) => {
  if (d === '0') return digitPic(glyphPix('.###./#...#/#...#/#...#/#...#/#...#/.###.'.split('/'), { '#': 'm' }), 9, 11, 1);
  const g = glyphOf(d);
  const b = g.bounds()!;
  const m = new Pix(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1);
  m.blit(g.swap({ white: 'm' }), -b.x0, -b.y0);
  return digitPic(m, 9, 11, 1);
};

// ---------------------------------------------------------------- the task board

/**
 * ui-board: a wooden sign, 9-slice with 8 px corners: an ink edge, a darker frame lit on the top and left, a light
 * face and a nail in each corner. The edges are the same along their length, so stretching keeps them crisp.
 */
export function board(): Pix {
  const W = 24, H = 24, R = 5;
  const p = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rrDist(x, y, 0, 0, W, H, R);
    if (d <= 0.2) continue;
    const layer = Math.floor(d);
    const lit = Math.min(x, y) <= Math.min(W - 1 - x, H - 1 - y);
    let c: Color;
    if (layer <= 0) c = 'ink';
    else if (layer === 1) c = lit ? 'wood-3' : 'wood-1';
    else if (layer === 2) c = 'wood-2';
    else if (layer === 3) c = lit ? 'wood-1' : 'wood-3';
    else c = 'wood-4';
    p.set(x, y, c);
  }
  for (const [x, y] of [[4, 4], [19, 4], [4, 19], [19, 19]]) p.set(x, y, 'stone-1').set(x + (x < 12 ? -0 : 0), y - 1, 'stone-3');
  return p;
}

/** ui-post: the board's post, from the ground (anchor) up behind the board. */
export function post(): Pix {
  const p = new Pix(8, 48);
  p.ellipse(3.5, 45, 3, 1.2, 'shadow');
  p.rect(2, 2, 4, 44, 'wood-2');
  for (let y = 2; y < 46; y++) { p.set(2, y, 'wood-3'); p.set(5, y, 'wood-1'); }
  for (const y of [9, 22, 35]) p.set(4, y, 'wood-1');
  p.rect(2, 45, 4, 1, 'wood-1');
  const q = p.clone();
  q.outline('ink', ['shadow']);
  return q;
}

/** ui-sign: the difference badge's sign (§3.5.5): a yellow minus (too many: take away), a blue plus (too few). */
export function sign(v: string): Pix {
  const p = new Pix(14, 14);
  const minus = v === 'minus';
  const [fill, light, dark] = minus ? ['yellow', 'white', 'wheat-1'] : ['blue-2', 'water-3', 'blue-1'];
  disc(p, 1, 1, 12, fill);
  shade(p, fill, light, dark);
  inkEdge(p);
  p.rect(4, 6, 6, 2, 'ink');
  if (!minus) p.rect(6, 4, 2, 6, 'ink');
  return p;
}

/** ui-slot: a ten-frame cell sunk into the board (shade on its top and left): empty, or yellow for the extras. */
export function slot(v: string): Pix {
  const p = new Pix(12, 12);
  const extra = v === 'extra';
  rrect(p, 1, 1, 10, 10, 2, extra ? 'wheat-1' : 'wood-2');
  rrect(p, 2, 2, 8, 8, 1.5, extra ? 'wheat-3' : 'cream');
  // Sunk in: the rim's top and left fall into shade.
  for (let i = 2; i < 10; i++) { p.set(i, 2, extra ? 'wheat-2' : 'sand-1'); p.set(2, i, extra ? 'wheat-2' : 'sand-1'); }
  return inkEdge(p, extra ? 'wheat-0' : 'wood-1');
}

/** ui-dot: the dots that show N (§3.1.2): a round red counter, or a faint one for a blinking empty slot. */
export function dot(v: string): Pix {
  const p = new Pix(9, 9);
  const on = v === 'on';
  disc(p, 2, 2, 5, on ? 'red-1' : 'sand-1');
  p.set(3, 3, on ? 'red-2' : 'sand-2');
  p.set(5, 6, on ? 'red-0' : 'sand-0').set(6, 5, on ? 'red-0' : 'sand-0');
  return p.outline(on ? 'ink' : 'sand-0');
}

/** A small white hen seen from the side, facing right: the counting picture on the board, the edges and buttons. */
export function miniHen(): Pix {
  return glyphPix([
    '.....rr..',
    '....wwww.',
    '....wkwwo',
    'w...wwwr.',
    'ww.wwwww.',
    'wwwwwwcw.',
    '.wwwccww.',
    '..wwwww..',
    '...o.o...',
  ], { w: 'white', r: 'red-1', k: 'ink', o: 'orange', c: 'cream' });
}

/** ui-hen: the hen icon on the slots and beside the board; `glow` stands in a soft yellow halo (an extra, §3.5.3). */
export function henIcon(v: string): Pix {
  const p = new Pix(14, 14);
  if (v === 'glow') {
    disc(p, 1, 1, 12, 'yellow');
    disc(p, 3, 3, 8, 'wheat-3');
  }
  const h = miniHen().outline('ink');
  blitC(p, h, 6.5, 6.5);
  return p;
}

/** ui-mark: level 3's verdict (D25): a yellow arrow up (too many) or a blue arrow down (too few). */
export function mark(v: string): Pix {
  const up = v === 'many';
  const [fill, light, dark] = up ? ['yellow', 'white', 'wheat-1'] : ['blue-2', 'water-3', 'blue-1'];
  // Head: 8 rows widening to 15 px; shaft: 7 px wide, 10 rows. Drawn pointing up, flipped for down, then lit.
  const q = new Pix(20, 22);
  for (let r = 0; r < 8; r++) q.rect(9 - r, 2 + r, 2 * r + 1, 1, fill);
  q.rect(6, 10, 7, 10, fill);
  const p = up ? q : flipY(q);
  shade(p, fill, light, dark);
  return p.outline('ink');
}

function flipY(src: Pix): Pix {
  const p = new Pix(src.w, src.h);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) p.set(x, src.h - 1 - y, src.get(x, y));
  return p;
}

/** ui-star: for exactly N: a round-cornered yellow star with a shine. */
export function star(): Pix {
  const p = new Pix(17, 17);
  const cx = 8, cy = 8.8, R = 7.6, r = 3.8;
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? R : r;
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  const inside = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) if (inside(x + 0.5, y + 0.5)) p.set(x, y, 'yellow');
  shade(p, 'yellow', 'white', 'wheat-1');
  p.set(7, 5, 'white').set(7, 6, 'white').set(6, 7, 'white');
  inkEdge(p);
  return p;
}

// ---------------------------------------------------------------- eggs

/** An egg of w×h (narrower at the top), plain or golden; `empty` is its see-through shadow for a day's slot. */
function eggShape(p: Pix, x0: number, y0: number, w: number, h: number, c: Color) {
  for (let y = 0; y < h; y++) {
    const t = (y + 0.5) / h; // 0 top, 1 bottom
    const k = 2 * t - 1;
    // Wider below the middle.
    const half = (w / 2) * Math.sqrt(Math.max(0, 1 - k * k)) * (0.86 + 0.14 * t) + 0.25;
    for (let x = 0; x < w; x++) if (Math.abs(x + 0.5 - w / 2) <= half) p.set(x0 + x, y0 + y, c);
  }
}

export function egg(v: string, W: number, H: number): Pix {
  const p = new Pix(W, H);
  const w = W - 4, h = H - 3;
  if (v === 'empty') { eggShape(p, 2, 1, w, h, 'shadow'); return p; }
  const gold = v === 'golden';
  const [fill, light, dark] = gold ? ['yellow', 'wheat-3', 'wheat-1'] : ['white', null, 'stone-2'];
  eggShape(p, 2, 1, w, h, fill);
  // Shade the lower right third, a shine on the upper left.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (p.get(x, y) !== fill) continue;
    const nx = (x + 0.5 - W / 2) / (w / 2), ny = (y + 0.5 - (1 + h / 2)) / (h / 2);
    if (nx * 0.6 + ny * 0.8 > 0.55) p.set(x, y, gold ? 'wheat-2' : 'cream');
    if (nx * 0.6 + ny * 0.8 > 0.85 && dark) p.set(x, y, dark);
  }
  const sx = Math.round(W / 2 - w * 0.18), sy = Math.round(1 + h * 0.3);
  const shine = light ?? 'white';
  p.set(sx, sy, gold ? 'white' : shine).set(sx, sy + 1, gold ? light! : shine);
  if (W > 16) p.set(sx, sy + 2, gold ? light! : shine).set(sx + 1, sy - 1, gold ? light! : shine);
  return inkEdge(p);
}

// ---------------------------------------------------------------- the sack view

/** ui-sack: the sack view's panel, 9-slice: burlap with a rope hem and a stitch in each corner. */
export function sackPanel(): Pix {
  const W = 24, H = 24, R = 6;
  const p = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rrDist(x, y, 0, 0, W, H, R);
    if (d <= 0.2) continue;
    const layer = Math.floor(d);
    const lit = Math.min(x, y) <= Math.min(W - 1 - x, H - 1 - y);
    let c: Color;
    if (layer <= 0) c = 'ink';
    else if (layer === 1) c = lit ? 'wood-2' : 'wood-1';
    else if (layer === 2) c = 'wood-1';
    else if (layer === 3) c = lit ? 'wood-2' : 'wood-3';
    else c = 'wood-3';
    p.set(x, y, c);
  }
  for (const [x, y] of [[5, 5], [18, 5], [5, 18], [18, 18]]) p.set(x, y, 'wheat-3').set(x + 1, y + 1, 'wheat-2');
  return p;
}

/** ui-cell: a straw nest in the sack view, where one hen sits. */
export function cell(): Pix {
  const p = new Pix(28, 28);
  oval(p, 2, 13, 24, 13, 'wheat-1');
  oval(p, 5, 15, 18, 8, 'wood-2');
  // Straws round the rim.
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const x = Math.round(13.5 + Math.cos(a) * 11.4), y = Math.round(19 + Math.sin(a) * 6);
    p.set(x, y, i % 3 === 0 ? 'wheat-3' : i % 3 === 1 ? 'wheat-2' : 'wheat-0');
  }
  shade(p, 'wheat-1', 'wheat-2', 'wheat-0');
  return inkEdge(p, 'wood-1');
}

const SACK_HEN: Record<string, [string, 'S' | 'SE', number]> = {
  stand: ['idle', 'SE', 0], sit: ['sit', 'S', 0], peck: ['peck', 'SE', 1], look: ['idle', 'S', 1],
};
/** ui-sack-hen: the hens in the sack view, from the hen's own model at about twice its size. */
export function sackHen(v: string): Pix {
  const [anim, facing, frame] = SACK_HEN[v];
  return drawHen(anim, facing, frame, { w: 28, h: 28, anchor: [14, 24], scale: 1.75 }).pix;
}

// ---------------------------------------------------------------- never lost (§4)

/** A tiny house for the house pointer: red roof, cream walls, a door. */
function miniHouse(): Pix {
  return glyphPix([
    '....r....',
    '...rrr...',
    '..rrRrr..',
    '.rrrrrrr.',
    'rrrrrrrrr',
    '.ccwwwcc.',
    '.cwcddcc.',
    '.ccccdcc.',
    '.ccccdcc.',
  ], { r: 'red-1', R: 'red-2', c: 'cream', w: 'water-2', d: 'wood-1' });
}

const DIR_ANGLE: Record<string, number> = Object.fromEntries(POINTER_DIRS.map((d, i) => [d, (i * Math.PI) / 4]));

/**
 * ui-pointer: a round badge at the screen's edge with a hen or the house in it and an orange nub pointing at it
 * (8 screen directions, so nothing is rotated at runtime, AT-05); the nub bobs outward.
 */
export function pointer(v: string, frame: number): Pix {
  const [kind, dir] = v.split('-');
  const a = DIR_ANGLE[dir];
  const S = 24, c = 11.5;
  const p = new Pix(S, S);
  const ca = Math.cos(a), sa = Math.sin(a);
  // The nub: a triangle from inside the badge out to its tip; it bobs in and out by a pixel.
  const tip = 11 - frame, base = 5, half = 5.5;
  const nub = new Pix(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - (c + 0.5), dy = y + 0.5 - (c + 0.5);
    const along = dx * ca + dy * sa, across = -dx * sa + dy * ca;
    if (along < base || along > tip) continue;
    if (Math.abs(across) <= (half * (tip - along)) / (tip - base)) nub.set(x, y, 'orange');
  }
  shade(nub, 'orange', 'fox-3', 'fox-1');
  const badge = new Pix(S, S);
  disc(badge, 5, 5, 14, 'water-2');
  disc(badge, 6, 6, 12, 'water-3');
  const shape = new Pix(S, S).blit(nub, 0, 0).blit(badge, 0, 0);
  inkEdge(shape);
  p.blit(shape, 0, 0);
  // Ink between the badge and the nub, so the nub reads as its own shape.
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (badge.get(x, y) === null || nub.get(x, y) === null) continue;
    if (Math.hypot(x - c, y - c) > 6.2) p.set(x, y, 'ink');
  }
  blitC(p, kind === 'hen' ? miniHen() : miniHouse(), c, c + 0.5);
  return p;
}

/** ui-alert: the "!" over a hen that has seen the fox (§3.3.2). */
export function alertMark(): Pix {
  const p = new Pix(7, 12);
  p.rect(2, 1, 3, 6, 'yellow').rect(2, 8, 3, 2, 'yellow');
  p.set(2, 1, 'white').set(2, 2, 'white').set(2, 8, 'white');
  p.set(4, 6, 'wheat-1').set(4, 9, 'wheat-1');
  return p.outline('ink');
}

/** A 2:1 diamond ring inside a 32×16 frame, `inset` px in from its edge, `thick` rows wide. */
function diamondRing(inset: number, rings: Color[]): Pix {
  const p = new Pix(32, 16);
  const cx = 16, cy = 8;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
    // Distance in rows from the diamond's edge (2:1).
    const d = (16 - inset * 2) / 2 - (Math.abs(x + 0.5 - cx) / 2 + Math.abs(y + 0.5 - cy));
    if (d < 0) continue;
    const k = Math.floor(d);
    if (k < rings.length && rings[k]) p.set(x, y, rings[k]);
  }
  return p;
}

/** ui-gate: the ring that glows on the gate spot (§3.5.1); the game pulses it. */
export const gateRing = () => diamondRing(1, ['yellow', 'yellow', 'white']);
/** ui-tap: where a tap-to-move run is going (D28). */
export const tapRing = () => diamondRing(3, ['white', 'white']);

// ---------------------------------------------------------------- give

/** A hen's head peeking out (4×4, facing right; flip for left). */
const HEN_HEAD = ['.rr.', 'wwww', 'wkwo', 'cww.'];
const HEN_KEY: Record<string, Color> = { r: 'red-1', w: 'white', k: 'ink', o: 'orange', c: 'cream' };

/**
 * The fox's sack as a picture, `k` = 1 (13×14) or bigger: a round burlap bag, a rope round its gathered neck and a
 * frilled opening, lit from the top-left; `heads` hens peek out of it (0–2).
 */
export function sackPic(k = 1, heads = 0): Pix {
  const W = Math.round(13 * k), top = heads ? 4 : 0, H = Math.round(14 * k) + top;
  const q0 = new Pix(W, H - top);
  const q = q0;
  oval(q, 1, Math.round(5 * k), W - 2, H - 1 - Math.round(5 * k), 'wood-3');
  q.rect(Math.round(4.5 * k), Math.round(3 * k), W - 2 * Math.round(4.5 * k), Math.round(3 * k), 'wood-3');
  oval(q, Math.round(3 * k), Math.round(1.2 * k), W - 2 * Math.round(3 * k), Math.max(3, Math.round(2.6 * k)), 'wood-3');
  shade(q, 'wood-3', 'wood-4', 'wood-2');
  // The rope round the neck.
  const ry = Math.round(4.4 * k);
  for (let x = 0; x < W; x++) for (let y = ry; y < ry + Math.max(1, Math.round(k)); y++) if (q.get(x, y) !== null) q.set(x, y, 'wood-1');
  // The dark opening.
  const oy = Math.round(1.8 * k);
  for (let x = Math.round(4.5 * k); x < W - Math.round(4.5 * k); x++) q.set(x, oy, 'wood-0');
  // A couple of burlap stitches on the body.
  q.set(Math.round(3.5 * k), Math.round(9 * k), 'wood-2').set(Math.round(W - 4 * k), Math.round(10.5 * k), 'wood-2');
  const cx = Math.floor(W / 2);
  const r = new Pix(W, H);
  r.blit(q, 0, top);
  if (heads >= 1) r.stamp(HEN_HEAD, cx - (heads === 2 ? 4 : 2), top + oy - 3, HEN_KEY);
  if (heads >= 2) r.stamp(HEN_HEAD, cx + 1, top + oy - 4, HEN_KEY, true);
  const p = new Pix(W + 2, H + 2);
  p.blit(r, 1, 1);
  return p.outline('ink');
}

/** The sack with a yellow arrow toward the farmer: "give" (§3.5.1). */
export function givePic(big = false): Pix {
  const k = big ? 1.5 : 1;
  const sack = sackPic(k, 1);
  const len = Math.round(8 * k), head = Math.round(4 * k);
  const W = sack.w + len + 1, H = sack.h;
  const p = new Pix(W, H);
  p.blit(sack, 0, 0);
  // A chunky arrow pointing right.
  const ax = sack.w - 1, ay = Math.round(H * 0.58);
  const arrow = new Pix(W, H);
  const t = Math.round(k);
  arrow.rect(ax, ay - t, len - head + 1, 2 * t + 1, 'yellow');
  for (let i = 0; i <= head; i++) arrow.rect(ax + len - head + i, ay - (head - i), 1, 2 * (head - i) + 1, 'yellow');
  shade(arrow, 'yellow', 'white', 'wheat-1');
  arrow.outline('ink');
  return p.blit(arrow, 0, 0);
}

/** ui-give: a speech bubble over the fox at the gate; `prompt` leaves a round spot on the left for the button. */
export function giveBubble(v: string): Pix {
  const W = 44;
  const p = new Pix(W, 24);
  const b = new Pix(W, 24);
  rrect(b, 1, 1, W - 2, 19, 5, 'white');
  // The tail, down to the fox.
  b.rect(W / 2 - 2, 20, 4, 1, 'white').rect(W / 2 - 1, 21, 2, 1, 'white');
  for (let x = 2; x < W - 2; x++) if (b.get(x, 19) === 'white') b.set(x, 19, 'cream');
  inkEdge(b);
  p.blit(b, 0, 0);
  const pic = givePic();
  if (v === 'prompt') {
    disc(p, 3, 4, 13, 'cream');
    blitC(p, pic, 29, 10);
  } else blitC(p, pic, (W - 1) / 2, 10);
  return p;
}

// ---------------------------------------------------------------- evening

/** ui-next: "go on" in the evening (D22): a green round button with a play triangle that gently swells. */
export function next(frame: number): Pix {
  const p = new Pix(24, 24);
  const d = frame === 0 ? 20 : 22;
  const o = (24 - d) / 2;
  disc(p, o, o, d, 'grass-2');
  shade(p, 'grass-2', 'grass-3', 'grass-1');
  inkEdge(p);
  for (let y = 0; y < 11; y++) {
    const w = Math.round((5.5 - Math.abs(y - 5)) * 1.6);
    p.rect(9, 6 + y, w + 1, 1, 'white');
  }
  return p;
}

// ---------------------------------------------------------------- generators

const res = (pix: Pix): FrameResult => ({ pix });

export const hudGenerators = {
  'ui-board': () => board(),
  'ui-post': () => post(),
  'ui-digit': (c: FrameCtx) => digit(c.variant ?? '0'),
  'ui-digit-big': (c: FrameCtx) => digitBig(c.variant ?? '0'),
  'ui-digit-small': (c: FrameCtx) => digitSmall(c.variant ?? '0'),
  'ui-sign': (c: FrameCtx) => sign(c.variant ?? 'minus'),
  'ui-slot': (c: FrameCtx) => slot(c.variant ?? 'empty'),
  'ui-dot': (c: FrameCtx) => dot(c.variant ?? 'on'),
  'ui-hen': (c: FrameCtx) => henIcon(c.variant ?? 'plain'),
  'ui-mark': (c: FrameCtx) => mark(c.variant ?? 'many'),
  'ui-star': () => star(),
  'ui-egg': (c: FrameCtx) => egg(c.variant ?? 'egg', 12, 14),
  'ui-egg-big': (c: FrameCtx) => egg(c.variant ?? 'egg', 24, 28),
  'ui-sack': () => sackPanel(),
  'ui-cell': () => cell(),
  'ui-sack-hen': (c: FrameCtx) => res(sackHen(c.variant ?? 'stand')),
  'ui-pointer': (c: FrameCtx) => pointer(c.variant ?? 'hen-e', c.frame),
  'ui-alert': () => alertMark(),
  'ui-gate': () => gateRing(),
  'ui-tap': () => tapRing(),
  'ui-give': (c: FrameCtx) => giveBubble(c.variant ?? 'prompt'),
  'ui-next': (c: FrameCtx) => next(c.frame),
};
