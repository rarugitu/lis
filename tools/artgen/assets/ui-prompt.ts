/**
 * Button prompts by controller family (T12, PRD §5), adapted from Żaba's ui-gamepad.ts: the face button in its
 * position's colours and symbol, with no console logos. PlayStation shows shapes (✕ ○ □ △), Xbox the letters
 * A B X Y in their colours, Nintendo B A Y X (south, east, west, north), an unknown pad a diamond of four dots with
 * the pressed one lit, and the keyboard its key (Space, Esc, E, Q). 13×13 each.
 */
import { Pix, type Color } from '../lib/pixel.ts';
import { disc, inkEdge, rrect, shade, stampC } from './ui-draw.ts';

type Pos = 'south' | 'east' | 'west' | 'north';
const POS: Pos[] = ['south', 'east', 'west', 'north'];

const SYMBOL: Record<string, string[]> = {
  cross: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  circle: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  square: ['#####', '#...#', '#...#', '#...#', '#####'],
  triangle: ['..#..', '.#.#.', '.#.#.', '#...#', '#####'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  E: ['###', '#..', '##.', '#..', '###'],
  Q: ['.#.', '#.#', '#.#', '#.#', '.##'],
  R1: ['##...#', '#.#.##', '##...#', '#.#..#', '#.#..#'],
  RB: ['##..##.', '#.#.#.#', '##..##.', '#.#.#.#', '#.#.##.'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
};

interface Face { fill: Color; light: Color; dark: Color; symbol: string; ink: Color }
const dark = (symbol: string, ink: Color): Face => ({ fill: 'ink-2', light: 'stone-0', dark: 'ink', symbol, ink });

const FACES: Record<'ps' | 'xbox' | 'nintendo', Record<Pos, Face>> = {
  // Shapes in their usual colours on dark buttons.
  ps: { south: dark('cross', 'blue-2'), east: dark('circle', 'red-2'), west: dark('square', 'pink'), north: dark('triangle', 'grass-3') },
  // Letters on coloured buttons.
  xbox: {
    south: { fill: 'grass-2', light: 'grass-3', dark: 'grass-1', symbol: 'A', ink: 'white' },
    east: { fill: 'red-1', light: 'red-2', dark: 'red-0', symbol: 'B', ink: 'white' },
    west: { fill: 'blue-1', light: 'blue-2', dark: 'blue-0', symbol: 'X', ink: 'white' },
    north: { fill: 'yellow', light: 'white', dark: 'wheat-1', symbol: 'Y', ink: 'ink' },
  },
  // The same letters in other places, on dark buttons.
  nintendo: { south: dark('B', 'white'), east: dark('A', 'white'), west: dark('Y', 'white'), north: dark('X', 'white') },
};

/** A round face button, 11 px across with its ink rim, centred in 13×13. */
function faceButton(f: Face): Pix {
  const p = new Pix(13, 13);
  disc(p, 1, 1, 11, f.fill);
  shade(p, f.fill, f.light, f.dark);
  inkEdge(p);
  stampC(p, SYMBOL[f.symbol], 6, 6, { '#': f.ink });
  return p;
}

/** An unknown controller: four dots in a diamond, the button's position lit. */
function diamond(pos: Pos): Pix {
  const p = new Pix(13, 13);
  disc(p, 1, 1, 11, 'ink-2');
  inkEdge(p);
  const at: Record<Pos, [number, number]> = { north: [6, 3], south: [6, 9], west: [3, 6], east: [9, 6] };
  for (const k of POS) {
    const [x, y] = at[k];
    const lit = k === pos;
    const c = lit ? 'yellow' : 'stone-1';
    p.set(x, y, c).set(x - 1, y, c).set(x + 1, y, c).set(x, y - 1, c).set(x, y + 1, c);
    if (lit) p.set(x, y, 'white').set(x + 1, y, 'wheat-1').set(x, y + 1, 'wheat-1');
  }
  return p;
}

/** A keyboard key seen from the front: a light cap on a darker base, w×h inside 13×13. */
function keycap(w: number, h: number): Pix {
  const p = new Pix(13, 13);
  const x0 = Math.floor((13 - w) / 2), y0 = Math.floor((13 - h) / 2);
  rrect(p, x0, y0, w, h, 2, 'stone-1');
  rrect(p, x0 + 1, y0, w - 2, h - 2, 1.5, 'stone-3');
  for (let x = x0 + 2; x < x0 + w - 2; x++) p.set(x, y0, 'white');
  return inkEdge(p);
}

function key(pos: Pos | 'start'): Pix {
  if (pos === 'south') {
    // The space bar: wide and flat, no letters.
    const p = keycap(11, 7);
    return p;
  }
  const p = keycap(11, 11);
  if (pos === 'west') stampC(p, SYMBOL.E, 6, 5, { '#': 'ink' });
  else if (pos === 'north') stampC(p, SYMBOL.Q, 6, 5, { '#': 'ink' });
  else {
    // Esc (back and pause): "esc" in tiny letters.
    stampC(p, ['##.##.##', '#..#..#.', '##.##.#.', '#...#.#.', '##.##.##'], 6.5, 5, { '#': 'ink' });
  }
  return p;
}

/** Start / options: a small dark pill with three lines (☰), or + on a Nintendo pad. */
function startButton(family: string): Pix {
  const p = new Pix(13, 13);
  rrect(p, 2, 3, 9, 7, 2.5, 'ink-2');
  inkEdge(p);
  p.set(3, 4, 'stone-0');
  if (family === 'nintendo') p.rect(4, 6, 5, 1, 'white').rect(6, 4, 1, 5, 'white');
  else p.rect(4, 4, 5, 1, 'white').rect(4, 6, 5, 1, 'white').rect(4, 8, 5, 1, 'white');
  return p;
}

/** The left stick seen from above: a dark cap in a grey ring. */
function stick(): Pix {
  const p = new Pix(13, 13);
  disc(p, 1, 1, 11, 'stone-1');
  shade(p, 'stone-1', 'stone-2', 'stone-0');
  disc(p, 3, 3, 7, 'ink-2');
  p.set(5, 4, 'stone-0').set(4, 5, 'stone-0');
  return inkEdge(p);
}

/** The D-pad: a dark cross. */
function dpad(): Pix {
  const p = new Pix(13, 13);
  p.rect(5, 1, 3, 11, 'ink-2').rect(1, 5, 11, 3, 'ink-2');
  inkEdge(p);
  p.set(6, 3, 'stone-0').set(3, 6, 'stone-0').set(9, 6, 'stone-0').set(6, 9, 'stone-0');
  return p;
}

/** A right shoulder button with its name (R1, RB, R), or plain on an unknown pad. */
function shoulder(family: string): Pix {
  const p = new Pix(13, 13);
  rrect(p, 1, 3, 11, 7, 2.5, 'ink-2');
  p.rect(3, 2, 7, 1, 'ink-2');
  inkEdge(p);
  const label = family === 'ps' ? 'R1' : family === 'xbox' ? 'RB' : family === 'nintendo' ? 'R' : null;
  if (label) stampC(p, SYMBOL[label], 6, 6, { '#': 'white' });
  else p.rect(3, 5, 7, 1, 'stone-0');
  return p;
}

export function prompt(family: string, anim: string): Pix {
  if (anim === 'stick') return stick();
  if (anim === 'dpad') return dpad();
  if (anim === 'shoulder') return shoulder(family);
  if (family === 'keys') return key(anim as Pos | 'start');
  if (anim === 'start') return startButton(family);
  const pos = anim as Pos;
  if (family === 'neutral') return diamond(pos);
  return faceButton(FACES[family as keyof typeof FACES][pos]);
}
