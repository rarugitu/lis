/**
 * 16×16 pictograms for the parent screens (T12 for T15; `ui-icon` variants), adapted from Żaba's ui-icons.ts to
 * Lis's palette. Drawn inside 2..13, then outlined in ink (1..14), so the frame's border stays clear.
 */
import { Pix } from '../lib/pixel.ts';
import { disc, oval, rrect, shade } from './ui-draw.ts';
import { miniHen } from './ui-hud.ts';

const N = 16;
const finish = (p: Pix) => p.outline('ink');

function speaker(p: Pix, c = 'stone-2'): void {
  p.rect(2, 6, 3, 4, c);
  for (let x = 5; x <= 8; x++) {
    const h = x - 4;
    p.rect(x, 6 - h, 1, 4 + h * 2, c);
  }
  shade(p, c, 'white', 'stone-1');
}

/** A play triangle, `x0` its left edge. */
function triangle(p: Pix, x0: number, c: string, light: string, dark: string): void {
  for (let y = 2; y <= 13; y++) {
    const w = Math.floor((6 - Math.abs(y - 7.5)) * 1.55);
    p.rect(x0, y, w + 1, 1, c);
  }
  shade(p, c, light, dark);
}

const ICONS: Record<string, () => Pix> = {
  /** The counting level: three columns of dots, one, two and three high, like steps. */
  level() {
    const p = new Pix(N, N);
    for (let col = 0; col < 3; col++) {
      for (let k = 0; k <= col; k++) {
        const x = 2 + col * 4, y = 10 - k * 4;
        rrect(p, x, y, 4, 4, 1.2, 'red-1');
        p.set(x + 1, y + 1, 'red-2');
        p.set(x + 2, y + 2, 'red-0');
      }
    }
    return finish(p);
  },
  /** Language: two speech bubbles, one behind the other. */
  language() {
    const p = new Pix(N, N);
    rrect(p, 2, 2, 9, 7, 2, 'blue-2');
    p.set(4, 9, 'blue-2').set(4, 10, 'blue-2').set(5, 9, 'blue-2');
    shade(p, 'blue-2', 'water-3', 'blue-1');
    const q = new Pix(N, N);
    rrect(q, 6, 6, 8, 6, 2, 'white');
    q.set(11, 12, 'white').set(11, 13, 'white').set(10, 12, 'white');
    shade(q, 'white', null, 'stone-2');
    q.outline('ink');
    p.outline('ink');
    p.blit(q, 0, 0);
    // A line of "words" in each bubble.
    p.rect(4, 4, 4, 1, 'white').rect(8, 8, 4, 1, 'stone-1').rect(8, 10, 2, 1, 'stone-1');
    return p;
  },
  music() {
    const p = new Pix(N, N);
    oval(p, 2, 10, 5, 4, 'purple');
    oval(p, 9, 9, 5, 4, 'purple');
    p.rect(6, 4, 1, 7, 'purple').rect(13, 3, 1, 7, 'purple');
    p.line(6, 3, 13, 2, 'purple').line(6, 4, 13, 3, 'purple');
    shade(p, 'purple', 'lilac', 'blue-0');
    return finish(p);
  },
  /** Sound effects: a speaker with a little burst. */
  effects() {
    const p = new Pix(N, N);
    speaker(p);
    for (const [x, y] of [[11, 4], [13, 7], [11, 11], [12, 2], [13, 12]] as [number, number][]) p.set(x, y, 'yellow');
    p.set(11, 7, 'yellow').set(12, 7, 'yellow').set(10, 5, 'yellow').set(10, 10, 'yellow');
    return finish(p);
  },
  /** The farmer's voice: his face with a straw hat and sound waves. */
  voice() {
    const p = new Pix(N, N);
    disc(p, 2, 5, 9, 'skin-1');
    shade(p, 'skin-1', 'skin-2', 'skin-0');
    p.rect(2, 4, 9, 2, 'wheat-2').rect(4, 2, 5, 2, 'wheat-2');
    shade(p, 'wheat-2', 'wheat-3', 'wheat-1');
    p.set(5, 8, 'ink').set(8, 8, 'ink');
    p.rect(5, 11, 4, 1, 'wood-1');
    finish(p);
    for (const [x, y] of [[13, 6], [14, 7], [14, 8], [14, 9], [13, 10]] as [number, number][]) p.set(x, y, 'yellow');
    return p;
  },
  rumble() {
    const p = new Pix(N, N);
    rrect(p, 4, 5, 8, 5, 2, 'stone-2');
    oval(p, 4, 7, 3, 5, 'stone-2');
    oval(p, 9, 7, 3, 5, 'stone-2');
    shade(p, 'stone-2', 'white', 'stone-1');
    p.set(6, 7, 'ink-2').set(9, 6, 'red-1').set(10, 7, 'grass-2');
    finish(p);
    for (const [x, y0] of [[1, 4], [2, 5], [13, 4], [14, 5]]) for (let y = y0; y <= y0 + 6; y += 2) p.set(x, y, 'orange');
    return p;
  },
  /** Less motion: a ball with speed lines. */
  motion() {
    const p = new Pix(N, N);
    disc(p, 7, 4, 7, 'red-1');
    shade(p, 'red-1', 'red-2', 'red-0');
    p.set(9, 6, 'white');
    p.rect(3, 5, 3, 1, 'white').rect(2, 8, 4, 1, 'white').rect(3, 11, 3, 1, 'white');
    return finish(p);
  },
  fullscreen() {
    const p = new Pix(N, N);
    for (const [x, y, sx, sy] of [[2, 2, 1, 1], [13, 2, -1, 1], [2, 13, 1, -1], [13, 13, -1, -1]]) {
      for (let i = 0; i < 4; i++) { p.set(x + i * sx, y, 'white'); p.set(x, y + i * sy, 'white'); }
      p.set(x + sx, y + sy, 'white');
    }
    finish(p);
    p.rect(6, 6, 4, 4, 'water-2').set(6, 6, 'water-3');
    return p;
  },
  /** Start over: a round arrow going clockwise, its head at the top right pointing down. */
  reset() {
    const p = new Pix(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x + 0.5 - 7.5, y + 0.5 - 8.5);
      const a = (Math.atan2(y + 0.5 - 8.5, x + 0.5 - 7.5) * 180) / Math.PI;
      if (d <= 5.6 && d >= 2.8 && !(a > -45 && a < 15)) p.set(x, y, 'blue-1');
    }
    for (let i = 0; i < 3; i++) p.rect(9 + i, 6 + i, 5 - 2 * i, 1, 'blue-1');
    shade(p, 'blue-1', 'blue-2', 'blue-0');
    return finish(p);
  },
  back() {
    const p = new Pix(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
      if (x + 0.5 >= 8 && d <= 5.2 && d >= 2.2) p.set(x, y, 'orange');
    }
    p.rect(5, 3, 4, 3, 'orange').rect(5, 11, 4, 3, 'orange');
    for (let i = 0; i < 4; i++) p.rect(2 + i, 4 - Math.min(i, 2), 1, 2 * Math.min(i, 2) + 1, 'orange');
    shade(p, 'orange', 'fox-3', 'fox-1');
    return finish(p);
  },
  /** Controls: a game pad. */
  controls() {
    const p = new Pix(N, N);
    rrect(p, 2, 5, 12, 6, 3, 'stone-2');
    oval(p, 2, 7, 5, 6, 'stone-2');
    oval(p, 9, 7, 5, 6, 'stone-2');
    shade(p, 'stone-2', 'white', 'stone-1');
    p.rect(3, 7, 3, 1, 'ink-2').rect(4, 6, 1, 3, 'ink-2');
    p.set(10, 6, 'grass-2').set(11, 7, 'red-1').set(9, 7, 'blue-1').set(10, 8, 'yellow');
    return finish(p);
  },
  /** The parent corner: a grown-up and a child. */
  parent() {
    const p = new Pix(N, N);
    disc(p, 3, 2, 5, 'skin-2');
    rrect(p, 2, 8, 7, 6, 2, 'blue-1');
    p.rect(2, 11, 7, 3, 'blue-1');
    shade(p, 'blue-1', 'blue-2', 'blue-0');
    disc(p, 10, 6, 4, 'skin-2');
    rrect(p, 9, 10, 5, 4, 1, 'orange');
    p.rect(9, 12, 5, 2, 'orange');
    shade(p, 'orange', 'fox-3', 'fox-1');
    p.set(4, 2, 'wood-1').set(5, 2, 'wood-1').set(6, 2, 'wood-1').set(3, 3, 'wood-1').set(7, 3, 'wood-1');
    p.set(11, 6, 'fox-1').set(12, 6, 'fox-1').set(10, 7, 'fox-1');
    return finish(p);
  },
  /** Play (start the game): a green triangle. */
  play() {
    const p = new Pix(N, N);
    triangle(p, 4, 'grass-2', 'grass-3', 'grass-1');
    return finish(p);
  },
  pause() {
    const p = new Pix(N, N);
    rrect(p, 3, 2, 4, 12, 1, 'stone-2').rect(3, 2, 4, 12, 'stone-2');
    p.rect(9, 2, 4, 12, 'stone-2');
    shade(p, 'stone-2', 'white', 'stone-1');
    return finish(p);
  },
  /** Back to the farm (resume): a play triangle with a hen riding along. */
  resume() {
    const p = new Pix(N, N);
    triangle(p, 2, 'grass-2', 'grass-3', 'grass-1');
    finish(p);
    const h = miniHen().outline('ink');
    p.blit(h, 6, 5);
    return p;
  },
};

export function icon(name: string): Pix {
  const f = ICONS[name];
  if (!f) throw new Error(`ui-icon: no drawing for "${name}"`);
  return f();
}
