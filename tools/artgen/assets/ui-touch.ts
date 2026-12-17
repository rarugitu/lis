/**
 * The iPad's on-screen controls (T12, PRD §5, D8, D29), ported from Żaba's ui-touch.ts: the direction wheel (a
 * circle cut into four quarters, the pressed ones lit), the big pounce button (a paw; at the gate the give
 * picture), the small buttons (a hen hopping out of the sack, the sack to look in, back) and pause. Pictures only.
 * Every button comes up and pressed: pressed, the face sinks and turns yellow.
 */
import { Pix } from '../lib/pixel.ts';
import { blitC, disc, inkEdge, oval, shade, stampC } from './ui-draw.ts';
import { givePic, miniHen, sackPic } from './ui-hud.ts';

const ARROW: Record<string, string[]> = {
  up: ['....#....', '...###...', '..#####..', '.#######.', '#########'],
  down: ['#########', '.#######.', '..#####..', '...###...', '....#....'],
  left: ['....#', '...##', '..###', '.####', '#####', '.####', '..###', '...##', '....#'],
  right: ['#....', '##...', '###..', '####.', '#####', '####.', '###..', '##...', '#....'],
};

/** A round, slightly raised button of diameter d: a darker base shows below its face; pressed, the face sinks. */
export function roundKey(size: number, d: number, pressed: boolean): Pix {
  const p = new Pix(size, size);
  const o = (size - d) / 2;
  disc(p, o, o, d, pressed ? 'orange' : 'stone-2');
  const face = new Pix(size, size);
  disc(face, o + 1, o + (pressed ? 1 : 0), d - 2, pressed ? 'yellow' : 'cream');
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (face.get(x, y) !== null && p.get(x, y) !== null) p.set(x, y, face.get(x, y));
  return inkEdge(p);
}

/** ui-touch-wheel: four quarters with an arrow each; `lit` names the pressed quarter(s), like 'up' or 'up-left'. */
export function touchWheel(lit: string): Pix {
  const size = 66, c = (size - 1) / 2;
  const p = roundKey(size, 64, false);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = p.get(x, y);
    if (v === null || v === 'ink') continue;
    const dx = x - c, dy = y - c, ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.abs(ax - ay) < 1) { p.set(x, y, 'stone-1'); continue; }
    const quarter = ax > ay ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
    if (lit.split('-').includes(quarter)) p.set(x, y, v === 'stone-2' ? 'orange' : 'yellow');
  }
  for (const [dir, dx, dy] of [['up', 0, -20], ['down', 0, 20], ['left', -20, 0], ['right', 20, 0]] as const) {
    const on = lit.split('-').includes(dir);
    stampC(p, ARROW[dir], c + dx, c + dy, { '#': on ? 'fox-0' : 'ink-2' });
  }
  const hub = new Pix(size, size);
  disc(hub, c - 4.5, c - 4.5, 10, 'stone-2');
  shade(hub, 'stone-2', 'stone-3', 'stone-1');
  inkEdge(hub);
  return p.blit(hub, 0, 0);
}

/** A fox's paw print: the pounce (§3.2.2). */
function paw(): Pix {
  const p = new Pix(22, 22);
  const pad = 'fox-1', light = 'fox-2', dark = 'fox-0';
  oval(p, 5, 10, 12, 10, pad);
  for (const [x, y] of [[2, 5], [7, 1], [12, 1], [17, 5]] as [number, number][]) oval(p, x, y, 4, 6, pad);
  // The toes lean outward a little: shave their inner bottom corners.
  shade(p, pad, light, dark);
  p.set(8, 12, 'fox-3').set(9, 12, 'fox-3').set(8, 13, 'fox-3');
  return p.outline('ink');
}

/** The sack with a hen peeking out: look in the sack (§3.4.4). */
const sackLook = () => sackPic(1.25, 1);

/** A hen hopping out of the sack: release one hen (§3.4.5). */
function release(): Pix {
  const p = new Pix(22, 20);
  p.blit(sackPic(1, 0), 0, 4);
  // The hop: a dotted arc from the sack's mouth up to the hen.
  for (const [x, y] of [[8, 5], [10, 3]] as [number, number][]) p.set(x, y, 'white');
  p.blit(miniHen().outline('ink'), 11, 0);
  return p;
}

/** A U-turn arrow pointing left: back (menus, T15). */
function backArrow(): Pix {
  const p = new Pix(18, 16);
  // The bend: a thick half ring on the right.
  for (let y = 0; y < 16; y++) for (let x = 0; x < 18; x++) {
    const d = Math.hypot(x + 0.5 - 10, y + 0.5 - 8.5);
    if (x + 0.5 >= 10 && d <= 6.5 && d >= 3) p.set(x, y, 'orange');
  }
  p.rect(5, 2, 5, 4, 'orange').rect(6, 11, 4, 4, 'orange');
  // The head, pointing left, on the upper arm.
  for (let i = 0; i < 5; i++) p.rect(1 + i, 4 - i, 1, 2 * i + 1, 'orange');
  shade(p, 'orange', 'fox-3', 'fox-1');
  return p.outline('ink');
}

function onButton(size: number, d: number, pressed: boolean, pic: Pix | null): Pix {
  const p = roundKey(size, d, pressed);
  if (pic) blitC(p, pic, (size - 1) / 2, (size - 1) / 2 + (pressed ? 1 : 0));
  return p;
}

/** ui-touch-pounce: the big button (r 22): the paw, or at the gate the give picture (D29). */
export function touchPounce(variant: string, pressed: boolean): Pix {
  return onButton(46, 44, pressed, variant === 'give' ? givePic(true) : paw());
}

/** ui-touch-small: release, sack and back (r 13). */
export function touchSmall(variant: string, pressed: boolean): Pix {
  const pic = variant === 'release' ? release() : variant === 'sack' ? sackLook() : backArrow();
  return onButton(28, 26, pressed, pic);
}

/** ui-touch-pause: pause, top right (r 11). */
export function touchPause(pressed: boolean): Pix {
  const p = roundKey(24, 22, pressed);
  const dy = pressed ? 1 : 0;
  const bars = new Pix(24, 24).rect(8, 7 + dy, 3, 9, 'ink-2').rect(13, 7 + dy, 3, 9, 'ink-2');
  return p.blit(bars, 0, 0);
}


