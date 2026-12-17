/**
 * App icons (T12, APP_ICONS in src/assets/spec.ts), adapted from Żaba's ui-appicon.ts: the fox's face drawn at
 * 32×32 (and a simpler 16×16 one for the smallest favicon), enlarged by whole numbers so the pixels stay crisp.
 * Icons with a background sit on meadow green; the maskable one keeps the whole face inside the middle 80 % circle
 * that every launcher shape keeps (checked in tests/unit/ui-art.test.ts).
 */
import { Pix } from '../lib/pixel.ts';
import { encodeRGBA, rgba } from '../lib/palette.ts';
import { APP_ICONS } from '../../../src/assets/spec.ts';
import type { ExtraFile } from '../lib/types.ts';
import { shade } from './ui-draw.ts';

/** Fill a triangle (pixel centres inside). */
function tri(p: Pix, a: [number, number], b: [number, number], c: [number, number], col: string) {
  const s = (p1: [number, number], p2: [number, number], x: number, y: number) => (x - p2[0]) * (p1[1] - p2[1]) - (p1[0] - p2[0]) * (y - p2[1]);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const px = x + 0.5, py = y + 0.5;
    const e1 = s(a, b, px, py), e2 = s(b, c, px, py), e3 = s(c, a, px, py);
    const neg = e1 < 0 || e2 < 0 || e3 < 0, pos = e1 > 0 || e2 > 0 || e3 > 0;
    if (!(neg && pos)) p.set(x, y, col);
  }
}

/**
 * The fox's face from the front, `size` 32 or 16: big ears with dark tips, an orange head lit from the top-left,
 * white cheeks and muzzle, dark eyes with a shine, a dark nose. Mirror-symmetric except for the light.
 */
export function foxFace(size: 32 | 16): Pix {
  const k = size / 32;
  const q = new Pix(size, size);
  const S = (v: number) => v * k;
  const ell = (cx: number, cy: number, rx: number, ry: number, c: string) => q.ellipse(S(cx) - 0.5, S(cy) - 0.5, S(rx), S(ry), c);
  // Ears.
  for (const side of [-1, 1]) {
    const m = (x: number) => 16 + side * (x - 16);
    tri(q, [S(m(4.5)), S(2.5)], [S(m(3)), S(17)], [S(m(15)), S(10)], 'fox-1');
  }
  // Head and cheek tufts.
  ell(16, 18.5, 12, 9.5, 'fox-1');
  for (const side of [-1, 1]) tri(q, [S(16 + side * 15.5), S(22)], [S(16 + side * 8), S(14)], [S(16 + side * 6), S(28)], 'fox-1');
  shade(q, 'fox-1', 'fox-2', 'fox-0');
  // A lighter forehead.
  ell(13, 13.5, 5, 3, 'fox-2');
  // Ear insides and tips.
  for (const side of [-1, 1]) {
    const m = (x: number) => 16 + side * (x - 16);
    tri(q, [S(m(5.5)), S(5.5)], [S(m(5)), S(14)], [S(m(11.5)), S(10.5)], 'wood-0');
    tri(q, [S(m(4.5)), S(2.5)], [S(m(4.2)), S(6.5)], [S(m(7.5)), S(5.8)], 'ink-2');
  }
  // White cheeks and muzzle.
  for (const side of [-1, 1]) ell(16 + side * 6.5, 23, 6.5, 4, 'white');
  ell(16, 24, 4.5, 4.5, 'white');
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (q.get(x, y) === 'white' && (q.get(x, y + 1) === null || q.get(x + 1, y + 1) === null) && x >= size / 2) q.set(x, y, 'cream');
  }
  // Eyes, nose and a smile.
  if (size === 32) {
    for (const ex of [10, 20]) { q.rect(ex, 15, 2, 4, 'ink'); q.set(ex, 15, 'white'); }
    q.rect(14, 22, 4, 2, 'ink').set(14, 22, 'stone-0');
    q.set(15, 24, 'ink').set(16, 24, 'ink').set(14, 25, 'ink').set(17, 25, 'ink');
    q.set(7, 21, 'pink').set(8, 21, 'pink').set(23, 21, 'pink').set(24, 21, 'pink');
  } else {
    for (const ex of [5, 10]) q.rect(ex, 7, 1, 2, 'ink');
    q.rect(7, 11, 2, 1, 'ink');
  }
  q.outline('ink');
  return q;
}

function upscale(art: Pix, scale: number, size: number, background: boolean): Buffer {
  const data = new Uint8Array(size * size * 4);
  if (background) {
    const bg = rgba('grass-2');
    for (let i = 0; i < size * size; i++) data.set(bg, i * 4);
  }
  const off = Math.floor((size - art.w * scale) / 2);
  for (let y = 0; y < art.h; y++) for (let x = 0; x < art.w; x++) {
    const c = art.get(x, y);
    if (c === null) continue;
    const v = rgba(c);
    for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) data.set(v, ((off + y * scale + j) * size + off + x * scale + i) * 4);
  }
  return encodeRGBA(size, size, data);
}

export function appIcons(): ExtraFile[] {
  const big = foxFace(32);
  const small = foxFace(16);
  return APP_ICONS.map((ic) => {
    const art = 'simplified' in ic && ic.simplified ? small : big;
    const bg = 'background' in ic && ic.background === true;
    if (!bg && art.w * ic.scale !== ic.size) throw new Error(`${ic.file}: ${art.w}×${ic.scale} != ${ic.size}`);
    return { path: `public/icons/${ic.file}`, bytes: upscale(art, ic.scale, ic.size, bg) };
  });
}
