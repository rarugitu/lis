/**
 * The pieces of T15's menus (T12, PRD Appendix B.6): the keycap 9-slice of the controls picture, volume pips and
 * on/off switches, "press any button" pictures (a controller, the space bar, a finger) for the title and the parent
 * gate, what the fox does and the on-screen controls in small for the controls picture, the gate's marked spot, and
 * the big versions of the logo, the icons and the prompts (enlarged with Scale2x at generation time, AT-05).
 */
import { Pix } from '../lib/pixel.ts';
import { blitC, disc, inkEdge, oval, rrect, scale2x, shade } from './ui-draw.ts';
import { miniHen, sackPic } from './ui-hud.ts';
import { icon } from './ui-icons.ts';
import { prompt } from './ui-prompt.ts';
import { logo } from './ui-logo.ts';
import { roundKey } from './ui-touch.ts';

/** ui-key: a keyboard key for the controls picture, 9-slice with 4 px corners; the label goes on its face. */
export function keycap(): Pix {
  const p = new Pix(12, 14);
  rrect(p, 0, 0, 12, 14, 3, 'stone-1');
  rrect(p, 1, 0, 10, 11, 2, 'stone-3');
  for (let x = 3; x < 9; x++) p.set(x, 1, 'white');
  return inkEdge(p);
}

/** ui-pip: one of the ten volume steps; on is green, off an empty slot. */
export function pip(v: string): Pix {
  const p = new Pix(5, 9);
  rrect(p, 0, 0, 5, 9, 1.2, v === 'on' ? 'grass-2' : 'sand-1');
  if (v === 'on') p.rect(1, 1, 1, 6, 'grass-3').rect(3, 2, 1, 6, 'grass-1');
  else p.rect(1, 1, 3, 1, 'yard-1');
  return inkEdge(p);
}

/** ui-switch: on (green, knob right) or off (grey, knob left). */
export function toggleSwitch(v: string): Pix {
  const on = v === 'on';
  const p = new Pix(19, 11);
  rrect(p, 1, 1, 17, 9, 4.5, on ? 'grass-2' : 'stone-1');
  shade(p, on ? 'grass-2' : 'stone-1', null, on ? 'grass-1' : 'stone-0');
  inkEdge(p);
  const k = new Pix(19, 11);
  disc(k, on ? 9 : 2, 2, 7, 'white');
  shade(k, 'white', null, 'stone-2');
  inkEdge(k);
  p.blit(k, 0, 0);
  if (on) p.set(5, 5, 'white').set(6, 5, 'white').set(4, 4, 'grass-3');
  return p;
}

// ---------------------------------------------------------------- press any button

/** A game controller from the front, `w` wide, the south button lit (`pressed`: sunk and yellow). */
function controller(w: number, h: number, pressed: boolean): Pix {
  const p = new Pix(w, h);
  const gw = Math.round(w * 0.3), gh = Math.round(h * 0.55);
  rrect(p, 0, 0, w, Math.round(h * 0.62), Math.round(h * 0.25), 'stone-3');
  oval(p, 0, h - gh, gw, gh, 'stone-3');
  oval(p, w - gw, h - gh, gw, gh, 'stone-3');
  shade(p, 'stone-3', 'white', 'stone-2');
  inkEdge(p);
  // The D-pad on the left.
  const dx = Math.round(w * 0.22), dy = Math.round(h * 0.3), a = Math.max(1, Math.round(w / 18));
  p.rect(dx - a, dy - 3 * a + a, 2 * a + 1 - (a > 1 ? 1 : 0), 4 * a + 1, 'ink-2').rect(dx - 2 * a, dy - a, 4 * a + 1, 2 * a + 1 - (a > 1 ? 1 : 0), 'ink-2');
  // Four buttons on the right, the south one lit.
  const bx = Math.round(w * 0.76), by = dy, s = Math.max(2, Math.round(w / 12));
  for (const [ox, oy, south] of [[0, -s, false], [-s, 0, false], [s, 0, false], [0, s, true]] as [number, number, boolean][]) {
    const c = south ? (pressed ? 'yellow' : 'blue-1') : 'stone-1';
    const r = south ? Math.max(1, Math.round(s * 0.7)) : Math.max(1, Math.round(s * 0.45));
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r) p.set(bx + ox + x, by + oy + y + (south && pressed ? 1 : 0), c);
  }
  return p;
}

/** The space bar, wide and flat; pressed, it sinks and lights up. */
function spaceBar(w: number, h: number, pressed: boolean): Pix {
  const p = new Pix(w, h + 2);
  const y0 = pressed ? 2 : 0;
  rrect(p, 0, 2, w, h, 3, 'stone-1');
  rrect(p, 1, y0, w - 2, h - 2, 2.5, pressed ? 'yellow' : 'stone-3');
  for (let x = 4; x < w - 4; x++) p.set(x, y0 + 1, 'white');
  return inkEdge(p);
}

const FINGER = [
  '...ww.......',
  '..wwww......',
  '..wwww......',
  '..wwww......',
  '..wwwwww....',
  '..wwwwwwww..',
  '..wwwwwwwwww',
  'wwwwwwwwwwww',
  'wwwwwwwwwwww',
  '.wwwwwwwwwww',
  '.wwwwwwwwww.',
  '..wwwwwwww..',
  '...wwwwwww..',
  '...wwwwwww..',
];

/** A pointing finger tapping; pressed, it is down and rings spread from the tip. */
function finger(pressed: boolean): Pix {
  const f = new Pix(12, 14).stamp(FINGER, 0, 0, { w: 'skin-2' });
  shade(f, 'skin-2', 'white', 'skin-1');
  f.rect(4, 6, 1, 2, 'skin-1').rect(7, 7, 1, 2, 'skin-1');
  const p = new Pix(18, 22);
  p.blit(f.outline('ink'), 2, pressed ? 6 : 3);
  if (pressed) for (const [x, y] of [[1, 3], [2, 1], [8, 1], [9, 3]] as [number, number][]) p.set(x, y, 'yellow');
  return p;
}

/** ui-press: the title's "press any button" pictures, drawn at half size and doubled with Scale2x. */
export function press(v: string, pressed: boolean): Pix {
  const half = new Pix(36, 24);
  if (v === 'pad') blitC(half, controller(30, 19, pressed), 17.5, 11.5);
  else if (v === 'key') blitC(half, spaceBar(30, 9, pressed), 17.5, 11.5);
  else blitC(half, finger(pressed), 17.5, 11.5);
  return scale2x(half);
}

/** ui-press-small: the same pictures small, for the parent gate. */
export function pressSmall(v: string): Pix {
  const p = new Pix(24, 24);
  if (v === 'pad') blitC(p, controller(20, 13, false), 11.5, 11.5);
  else if (v === 'key') blitC(p, spaceBar(20, 7, false), 11.5, 11.5);
  else blitC(p, finger(false), 11.5, 11.5);
  return p;
}

// ---------------------------------------------------------------- the controls picture

/** A small paw. */
function smallPaw(): Pix {
  const p = new Pix(12, 12);
  oval(p, 3, 5, 7, 6, 'fox-1');
  for (const [x, y] of [[0, 2], [3, 0], [7, 0], [9, 2]] as [number, number][]) oval(p, x, y, 3, 4, 'fox-1');
  shade(p, 'fox-1', 'fox-2', 'fox-0');
  return p.outline('ink');
}

/** Four arrows round a dot: move. */
function moveArrows(): Pix {
  const p = new Pix(16, 16);
  for (let i = 0; i < 4; i++) {
    p.rect(7 - i, 1 + i, 2 + 2 * i, 1, 'white').rect(7 - i, 14 - i, 2 + 2 * i, 1, 'white');
    p.rect(1 + i, 7 - i, 1, 2 + 2 * i, 'white').rect(14 - i, 7 - i, 1, 2 + 2 * i, 'white');
  }
  p.rect(7, 7, 2, 2, 'orange');
  return p.outline('ink');
}

/** ui-act: what the fox does, the first column of the controls picture. */
export function act(v: string): Pix {
  const p = new Pix(16, 16);
  switch (v) {
    case 'move': return inside(moveArrows());
    case 'pounce': {
      blitC(p, smallPaw(), 8, 8.5);
      for (const [x, y] of [[1, 3], [2, 1], [13, 1], [14, 3]] as [number, number][]) p.set(x, y, 'yellow');
      return p;
    }
    case 'release': {
      p.blit(sackPic(0.6, 0), 0, 5);
      p.blit(miniHen().outline('ink'), 5, 0);
      return inside(p);
    }
    case 'sack': return inside(blitC(p, sackPic(0.8, 1), 7.5, 7.5));
    case 'pause': return icon('pause');
    default: return icon('back');
  }
}

/** Keep the frame's 1 px border clear (crop anything drawn on it). */
function inside(p: Pix): Pix {
  for (let i = 0; i < p.w; i++) p.set(i, 0, null).set(i, p.h - 1, null);
  for (let i = 0; i < p.h; i++) p.set(0, i, null).set(p.w - 1, i, null);
  return p;
}

/** ui-touch-mini: the on-screen controls in small (the controls picture's touch column). */
export function touchMini(v: string): Pix {
  if (v === 'tap') {
    const p = new Pix(16, 16);
    const f = new Pix(12, 14).stamp(FINGER, 0, 0, { w: 'skin-2' });
    shade(f, 'skin-2', 'white', 'skin-1');
    p.blit(f.outline('ink'), 1, 1);
    p.set(1, 2, 'yellow').set(9, 2, 'yellow');
    return inside(p);
  }
  const p = roundKey(16, 14, false);
  const c = 7.5;
  if (v === 'wheel') {
    p.set(7, 3, 'ink-2').set(8, 3, 'ink-2').rect(6, 4, 4, 1, 'ink-2');
    p.set(7, 12, 'ink-2').set(8, 12, 'ink-2').rect(6, 11, 4, 1, 'ink-2');
    p.set(3, 7, 'ink-2').set(3, 8, 'ink-2').rect(4, 6, 1, 4, 'ink-2');
    p.set(12, 7, 'ink-2').set(12, 8, 'ink-2').rect(11, 6, 1, 4, 'ink-2');
    p.rect(7, 7, 2, 2, 'stone-2');
  } else if (v === 'big') {
    const paw = new Pix(10, 10);
    oval(paw, 2, 4, 6, 5, 'fox-1');
    for (const [x, y] of [[0, 2], [2, 0], [6, 0], [8, 2]] as [number, number][]) paw.rect(x, y, 2, 2, 'fox-1');
    shade(paw, 'fox-1', 'fox-2', 'fox-0');
    blitC(p, paw, c, c);
  } else if (v === 'release') {
    blitC(p, miniHen().outline('ink'), c, c);
  } else if (v === 'sack') {
    blitC(p, sackPic(0.6, 0), c, c + 0.5);
  } else {
    p.rect(5, 4, 2, 7, 'ink-2').rect(9, 4, 2, 7, 'ink-2');
  }
  return p;
}

/** ui-gate-spot: the parent gate's marked spot, a round wooden plate with a dashed ring to hold inside. */
export function gateSpot(): Pix {
  const p = new Pix(43, 43);
  disc(p, 1, 1, 41, 'wood-2');
  shade(p, 'wood-2', 'wood-3', 'wood-1');
  const face = new Pix(43, 43);
  disc(face, 4, 4, 35, 'cream');
  shade(face, 'cream', 'white', 'sand-1');
  p.blit(face, 0, 0);
  for (let y = 0; y < 43; y++) for (let x = 0; x < 43; x++) {
    const d = Math.hypot(x + 0.5 - 21.5, y + 0.5 - 21.5);
    const a = Math.atan2(y + 0.5 - 21.5, x + 0.5 - 21.5);
    if (d >= 14.6 && d <= 15.6 && Math.floor(((a + Math.PI) / (2 * Math.PI)) * 24) % 2 === 0) p.set(x, y, 'sand-0');
  }
  return inkEdge(p);
}

// ---------------------------------------------------------------- big versions

export const promptBig = (family: string, anim: string) => scale2x(prompt(family, anim));
export const iconBig = (name: string) => scale2x(icon(name));
export const logoBig = () => scale2x(logo());
