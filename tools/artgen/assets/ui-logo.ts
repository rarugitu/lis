/**
 * logo (96×40, T12): "Lis" in chunky fox-orange letters with an ink outline and a drop shadow; the dot over the i
 * is the fox's face. Adapted from Żaba's ui-logo.ts.
 */
import { Pix } from '../lib/pixel.ts';
import { rrect } from './ui-draw.ts';
import { foxFace } from './ui-appicon.ts';

const W = 96, H = 40;

/** Letter shapes as a mask ('m'). */
function letters(): Pix {
  const m = new Pix(W, H);
  // L: a tall stem and a foot.
  rrect(m, 10, 5, 8, 30, 3, 'm');
  rrect(m, 10, 27, 22, 8, 3, 'm');
  // i: a stem (the dot is the fox, drawn later).
  rrect(m, 38, 16, 8, 19, 3, 'm');
  // s: drawn as a mask, 22×19, 6–7 px strokes.
  const S = [
    '......#########.......',
    '....#############.....',
    '...###############....',
    '..######.....######...',
    '..#####.......####....',
    '..#####...............',
    '..#######.............',
    '...###########........',
    '....#############.....',
    '......#############...',
    '..........##########..',
    '..............#######.',
    '...............######.',
    '..####.........######.',
    '.#####.........######.',
    '.#######.....#######..',
    '..#################...',
    '...###############....',
    '.....###########......',
  ];
  m.stamp(S, 54, 16, { '#': 'm' });
  return m;
}

export function logo(): Pix {
  const p = new Pix(W, H);
  const m = letters();
  const body = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (m.get(x, y) === null) continue;
    const up = m.get(x, y - 1) === null || m.get(x, y - 2) === null;
    const left = m.get(x - 1, y) === null;
    const down = m.get(x, y + 1) === null || m.get(x, y + 2) === null;
    const right = m.get(x + 1, y) === null;
    let c = 'fox-1';
    if (down || right) c = 'fox-0';
    else if (up || left) c = 'fox-2';
    body.set(x, y, c);
  }
  // Shine dots near each letter's top-left.
  for (const [x, y] of [[12, 7], [40, 18], [58, 18]] as [number, number][]) if (body.get(x, y)) body.set(x, y, 'fox-3');
  const o = body.clone();
  o.outline('ink');
  const shadow = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (o.get(x, y) !== null) { shadow.set(x, y + 1, 'ink'); shadow.set(x, y + 2, 'forest-0'); }
  p.blit(shadow, 0, 0).blit(o, 0, 0);
  // The fox's face dots the i.
  const face = foxFace(16);
  p.blit(face, 34, 1);
  return p;
}
