/**
 * Placeholder pictures for the title, the menus, the parent gate and the controls picture (task T15). Drawn by code
 * into canvas textures, pixel-exact; the UI art (T12) replaces them by drawing textures with the same keys. Every key
 * starts with `ph-ui-` (listed in `UI_TEXTURE_KEYS`):
 *
 * - frames: `ph-ui-panel`, `ph-ui-focus` (24×24, nine-sliced 6 px), `ph-ui-key`, `ph-ui-key-down` (keycaps, 12×12,
 *   nine-sliced 4 px), `ph-ui-pip-on|off` (volume steps), `ph-ui-switch-on|off`;
 * - the title: `ph-ui-logo`, `ph-ui-press-pad|key|touch` and their `-down` frames (the press-any-button picture);
 * - icons, 13×13: `ph-ui-icon-<name>` for the names in `ICONS`;
 * - controller prompts, 13×13: `ph-ui-prompt-<ps|xbox|nintendo|generic>-<south|east|west|north|start>`, and
 *   `ph-ui-prompt-stick`, `ph-ui-prompt-dpad`, `ph-ui-prompt-shoulder`;
 * - the controls picture, 16×16: `ph-ui-act-<move|pounce|release|sack|pause|back>` (what the fox does) and
 *   `ph-ui-touch-<wheel|big|release|sack|pause|tap>` (the on-screen controls);
 * - the gate's marked spot `ph-ui-gate-spot` (41×41), and the desktop pause icon `ph-ui-pause` (19×19).
 */
import type Phaser from 'phaser';
import type { Family } from '../input/profiles.ts';

const C = {
  ink: '#2a1a10', cream: '#fbf1e0', paper: '#f4e2c0', wood: '#a8743c', woodDark: '#5c3a1a', orange: '#ff8c1a',
  yellow: '#ffd23a', green: '#4fa83c', red: '#d8503c', blue: '#4a8fd0', grey: '#8c8c84', white: '#ffffff', pink: '#ff8ad8',
  psBlue: '#7ab8ff', psRed: '#ff6b6b', psGreen: '#4fd1a0',
};

export const ICONS = [
  'resume', 'controls', 'settings', 'parent', 'lock', 'back', 'level', 'language', 'music', 'sfx', 'voice', 'rumble',
  'motion', 'fullscreen', 'reset', 'star', 'install', 'trouble', 'credits', 'about', 'up', 'down', 'keep',
] as const;
export type IconName = (typeof ICONS)[number];

export const PROMPT_FAMILIES: readonly Family[] = ['ps', 'xbox', 'nintendo', 'generic'];
export const PROMPT_BUTTONS = ['south', 'east', 'west', 'north', 'start'] as const;
export type PromptButton = (typeof PROMPT_BUTTONS)[number];
export const ACTS = ['move', 'pounce', 'release', 'sack', 'pause', 'back'] as const;
export const TOUCH_PICS = ['wheel', 'big', 'release', 'sack', 'pause', 'tap'] as const;

/** Every texture key this module makes (for T12, which replaces them, and for the tests). */
export const UI_TEXTURE_KEYS: string[] = [
  'ph-ui-panel', 'ph-ui-focus', 'ph-ui-key', 'ph-ui-key-down', 'ph-ui-pip-on', 'ph-ui-pip-off', 'ph-ui-switch-on', 'ph-ui-switch-off',
  'ph-ui-logo', ...['pad', 'key', 'touch'].flatMap((k) => [`ph-ui-press-${k}`, `ph-ui-press-${k}-down`]),
  ...ICONS.map((n) => `ph-ui-icon-${n}`),
  ...PROMPT_FAMILIES.flatMap((f) => PROMPT_BUTTONS.map((b) => `ph-ui-prompt-${f}-${b}`)),
  'ph-ui-prompt-stick', 'ph-ui-prompt-dpad', 'ph-ui-prompt-shoulder',
  ...ACTS.map((a) => `ph-ui-act-${a}`), ...TOUCH_PICS.map((t) => `ph-ui-touch-${t}`),
  'ph-ui-gate-spot', 'ph-ui-pause',
];

type Ctx = CanvasRenderingContext2D;

const px = (ctx: Ctx, x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

/** A filled disc, row by row (crisp at every scale), with an outline ring when `ring` is given. */
function disc(ctx: Ctx, cx: number, cy: number, r: number, fill: string, ring?: string) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d > r) continue;
    px(ctx, x, y, 1, 1, ring && d > r - 1.2 ? ring : fill);
  }
}

/** Draw a picture from rows of characters; `.` is empty, other characters look up `pal`. */
function bitmap(ctx: Ctx, rows: string[], pal: Record<string, string>, ox = 0, oy = 0) {
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) px(ctx, ox + x, oy + y, 1, 1, pal[ch]); }));
}

/** A dark one-pixel outline around everything already drawn. */
function outline(ctx: Ctx, w: number, h: number, color = C.ink) {
  const d = ctx.getImageData(0, 0, w, h).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => solid(x + dx, y + dy))) px(ctx, x, y, 1, 1, color);
  }
}

const PAL = { '#': C.ink, o: C.orange, w: C.cream, y: C.yellow, g: C.green, r: C.red, b: C.blue, n: C.wood, d: C.woodDark, k: C.grey, p: C.pink };

const FOX_HEAD = [
  '#...........#', '##.........##', '#o#.......#o#', '#oo#######oo#', '#ooooooooooo#', '#oo#ooooo#oo#', '#ooooooooooo#',
  '#wwoooooooww#', '.#wwwo#owww#.', '..#www#www#..', '...##www##...', '.....###.....',
];

/** 3×5 letters for the controller prompts. */
const LETTERS: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', X: '101101010101101', Y: '101101010010010', '+': '000010111010000',
};
function letter(ctx: Ctx, ch: string, ox: number, oy: number, color: string) {
  const bits = LETTERS[ch];
  for (let i = 0; i < 15; i++) if (bits[i] === '1') px(ctx, ox + (i % 3), oy + Math.floor(i / 3), 1, 1, color);
}

/** A sack (brown, tied at the top) inside a w×h box at (ox, oy). */
function sack(ctx: Ctx, ox: number, oy: number, s = 1) {
  disc(ctx, ox + 6 * s, oy + 9 * s, 5.5 * s, C.wood, C.ink);
  px(ctx, ox + 4 * s, oy + 2 * s, 4 * s, 2 * s, C.ink);
  px(ctx, ox + 5 * s, oy + 2 * s, 2 * s, 1 * s, C.wood);
}

/** A small hen (white, red comb) with its body at (ox, oy). */
function hen(ctx: Ctx, ox: number, oy: number) {
  disc(ctx, ox + 3, oy + 4, 3, C.cream, C.ink);
  disc(ctx, ox + 5.5, oy + 1.5, 2, C.cream, C.ink);
  px(ctx, ox + 5, oy - 1, 2, 1, C.red);
  px(ctx, ox + 7, oy + 1, 1, 1, C.yellow);
  px(ctx, ox + 5, oy + 1, 1, 1, C.ink);
}

/** An arrow pointing in a direction, inside a 13×13 icon. */
function arrow(ctx: Ctx, dir: 'up' | 'down' | 'left' | 'right', color: string, cx = 6, cy = 6, len = 5) {
  for (let i = 0; i < len; i++) {
    const w = 2 * i + 1;
    if (dir === 'up') px(ctx, cx - i, cy - len + 1 + i, w, 1, color);
    if (dir === 'down') px(ctx, cx - i, cy + len - 1 - i, w, 1, color);
    if (dir === 'left') px(ctx, cx - len + 1 + i, cy - i, 1, w, color);
    if (dir === 'right') px(ctx, cx + len - 1 - i, cy - i, 1, w, color);
  }
}

const ICON_DRAW: Record<IconName, (ctx: Ctx) => void> = {
  resume: (ctx) => { for (let i = 0; i < 6; i++) px(ctx, 3 + i, 1 + i, 1, 11 - 2 * i, C.green); outline(ctx, 13, 13); },
  controls: (ctx) => {
    px(ctx, 1, 3, 11, 6, C.cream); px(ctx, 1, 9, 3, 2, C.cream); px(ctx, 9, 9, 3, 2, C.cream);
    outline(ctx, 13, 13);
    px(ctx, 3, 5, 3, 1, C.ink); px(ctx, 4, 4, 1, 3, C.ink);
    px(ctx, 9, 4, 1, 1, C.green); px(ctx, 8, 6, 1, 1, C.blue); px(ctx, 10, 6, 1, 1, C.red);
  },
  settings: (ctx) => {
    disc(ctx, 6.5, 6.5, 5, C.grey);
    for (const [x, y] of [[5, 0], [5, 11], [0, 5], [11, 5]]) px(ctx, x, y, 3, 2 + (y === 5 ? 1 : 0) - (y === 5 ? 1 : 0), C.grey);
    px(ctx, 0, 5, 2, 3, C.grey); px(ctx, 11, 5, 2, 3, C.grey); px(ctx, 5, 0, 3, 2, C.grey); px(ctx, 5, 11, 3, 2, C.grey);
    outline(ctx, 13, 13);
    disc(ctx, 6.5, 6.5, 2, C.ink);
  },
  parent: (ctx) => {
    disc(ctx, 4, 3, 2.5, C.orange); px(ctx, 1, 6, 6, 6, C.blue);
    disc(ctx, 9.5, 6.5, 2, C.orange); px(ctx, 7, 9, 5, 3, C.green);
    outline(ctx, 13, 13);
  },
  lock: (ctx) => {
    px(ctx, 2, 6, 9, 6, C.yellow); px(ctx, 3, 2, 1, 4, C.grey); px(ctx, 9, 2, 1, 4, C.grey); px(ctx, 4, 1, 5, 1, C.grey);
    outline(ctx, 13, 13); px(ctx, 6, 8, 1, 2, C.ink);
  },
  back: (ctx) => { arrow(ctx, 'left', C.cream, 6, 6, 5); px(ctx, 6, 5, 6, 3, C.cream); outline(ctx, 13, 13); },
  level: (ctx) => { px(ctx, 1, 8, 3, 4, C.green); px(ctx, 5, 5, 3, 7, C.yellow); px(ctx, 9, 1, 3, 11, C.orange); outline(ctx, 13, 13); },
  language: (ctx) => {
    px(ctx, 1, 1, 11, 8, C.cream); px(ctx, 3, 9, 2, 2, C.cream); outline(ctx, 13, 13);
    px(ctx, 3, 3, 7, 1, C.ink); px(ctx, 3, 6, 5, 1, C.ink);
  },
  music: (ctx) => { px(ctx, 7, 1, 1, 8, C.ink); px(ctx, 8, 1, 3, 1, C.ink); px(ctx, 10, 2, 1, 2, C.ink); disc(ctx, 5, 9.5, 2.5, C.blue, C.ink); },
  sfx: (ctx) => {
    px(ctx, 1, 4, 3, 5, C.cream); for (let i = 0; i < 4; i++) px(ctx, 4 + i, 3 - i, 1, 7 + 2 * i, C.cream);
    outline(ctx, 13, 13); px(ctx, 10, 4, 1, 5, C.ink); px(ctx, 12, 2, 1, 9, C.ink);
  },
  voice: (ctx) => {
    disc(ctx, 5, 5, 4, C.orange); px(ctx, 1, 0, 8, 2, C.wood); outline(ctx, 13, 13);
    px(ctx, 4, 6, 3, 1, C.ink); px(ctx, 10, 3, 1, 5, C.ink); px(ctx, 12, 1, 1, 9, C.ink);
  },
  rumble: (ctx) => {
    px(ctx, 3, 4, 7, 5, C.cream); outline(ctx, 13, 13);
    for (const x of [0, 12]) { px(ctx, x, 3, 1, 2, C.ink); px(ctx, x, 8, 1, 2, C.ink); }
  },
  motion: (ctx) => {
    disc(ctx, 6.5, 6.5, 5, C.cream, C.ink);
    for (let i = 0; i < 4; i++) px(ctx, 4 + i * 2, 5 + (i % 2 ? 2 : 0), 2, 1, C.blue);
    for (let i = 0; i < 9; i++) px(ctx, 2 + i, 2 + i, 1, 1, C.red);
  },
  fullscreen: (ctx) => {
    for (const [x, y] of [[1, 1], [9, 1], [1, 9], [9, 9]]) { px(ctx, x, y + (y === 1 ? 0 : 2), 3, 1, C.cream); px(ctx, x + (x === 1 ? 0 : 2), y, 1, 3, C.cream); }
    outline(ctx, 13, 13);
  },
  reset: (ctx) => {
    for (let a = 0.6; a < Math.PI * 1.8; a += 0.08) px(ctx, Math.round(6 + Math.cos(a) * 4.5), Math.round(6 + Math.sin(a) * 4.5), 1, 1, C.cream);
    arrow(ctx, 'down', C.cream, 10, 4, 3);
    outline(ctx, 13, 13);
  },
  star: (ctx) => {
    bitmap(ctx, ['......y......', '.....yyy.....', '.....yyy.....', 'yyyyyyyyyyyyy', '.yyyyyyyyyyy.', '..yyyyyyyyy..', '...yyyyyyy...',
      '...yyyyyyy...', '..yyyy.yyyy..', '..yyy...yyy..', '.yy.......yy.'], PAL, 0, 1);
    outline(ctx, 13, 13);
  },
  install: (ctx) => { px(ctx, 5, 0, 3, 5, C.green); arrow(ctx, 'down', C.green, 6, 6, 4); px(ctx, 1, 11, 11, 1, C.cream); px(ctx, 1, 9, 1, 2, C.cream); px(ctx, 11, 9, 1, 2, C.cream); outline(ctx, 13, 13); },
  trouble: (ctx) => {
    bitmap(ctx, ['..yyyyy..', '.yy...yy.', '.....yy..', '....yy...', '....yy...', '.........', '....yy...', '....yy...'], PAL, 2, 2);
    outline(ctx, 13, 13);
  },
  credits: (ctx) => {
    bitmap(ctx, ['.rrr...rrr.', 'rrrrr.rrrrr', 'rrrrrrrrrrr', 'rrrrrrrrrrr', '.rrrrrrrrr.', '..rrrrrrr..', '...rrrrr...', '....rrr....', '.....r.....'], PAL, 1, 2);
    outline(ctx, 13, 13);
  },
  about: (ctx) => { disc(ctx, 6.5, 6.5, 6, C.blue, C.ink); px(ctx, 6, 3, 1, 1, C.cream); px(ctx, 6, 5, 1, 5, C.cream); px(ctx, 5, 5, 1, 1, C.cream); px(ctx, 5, 10, 3, 1, C.cream); },
  up: (ctx) => { arrow(ctx, 'up', C.wood, 6, 6, 5); outline(ctx, 13, 13); },
  down: (ctx) => { arrow(ctx, 'down', C.wood, 6, 6, 5); outline(ctx, 13, 13); },
  keep: (ctx) => { for (let i = 0; i < 4; i++) px(ctx, 1 + i, 6 + i, 2, 1, C.green); for (let i = 0; i < 7; i++) px(ctx, 5 + i, 9 - i, 2, 1, C.green); outline(ctx, 13, 13); },
};

/** A controller prompt: the button's picture for the family (PlayStation shapes, Xbox and Nintendo letters). */
function prompt(ctx: Ctx, fam: Family, b: PromptButton) {
  if (b === 'start') {
    // Options / Menu / +: a small pill with three lines (a plus for Nintendo).
    px(ctx, 1, 3, 11, 7, C.ink); px(ctx, 0, 4, 13, 5, C.ink); px(ctx, 2, 4, 9, 5, C.grey);
    if (fam === 'nintendo') letter(ctx, '+', 5, 4, C.white);
    else for (const y of [4, 6, 8]) px(ctx, 4, y, 5, 1, C.white);
    return;
  }
  disc(ctx, 6.5, 6.5, 6.5, '#3a3a44', C.ink);
  if (fam === 'ps') {
    if (b === 'south') for (let i = 0; i < 6; i++) { px(ctx, 4 + i, 4 + i, 1, 1, C.psBlue); px(ctx, 9 - i, 4 + i, 1, 1, C.psBlue); }
    if (b === 'east') { for (let a = 0; a < Math.PI * 2; a += 0.15) px(ctx, Math.round(6 + Math.cos(a) * 3), Math.round(6 + Math.sin(a) * 3), 1, 1, C.psRed); }
    if (b === 'west') { px(ctx, 4, 4, 5, 1, C.pink); px(ctx, 4, 8, 5, 1, C.pink); px(ctx, 4, 4, 1, 5, C.pink); px(ctx, 8, 4, 1, 5, C.pink); }
    if (b === 'north') { for (let i = 0; i < 5; i++) { px(ctx, 6 - Math.floor(i / 1.3), 3 + i, 1, 1, C.psGreen); px(ctx, 6 + Math.floor(i / 1.3), 3 + i, 1, 1, C.psGreen); } px(ctx, 3, 8, 7, 1, C.psGreen); }
  } else if (fam === 'xbox') {
    const [ch, col] = ({ south: ['A', C.green], east: ['B', C.red], west: ['X', C.blue], north: ['Y', C.yellow] } as const)[b];
    letter(ctx, ch, 5, 4, col);
  } else if (fam === 'nintendo') {
    letter(ctx, ({ south: 'B', east: 'A', west: 'Y', north: 'X' } as const)[b], 5, 4, C.white);
  } else {
    // Neutral: four dots in a diamond, the one to press lit.
    const at = { north: [6, 2], south: [6, 10], west: [2, 6], east: [10, 6] } as const;
    for (const [k, [x, y]] of Object.entries(at)) px(ctx, x - 1, y - 1, 2, 2, k === b ? C.yellow : C.grey);
  }
}

/** Make every `ph-ui-*` texture once per game. */
export function makeUiTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  if (tex.exists('ph-ui-panel')) return;
  const make = (key: string, w: number, h: number, draw: (ctx: Ctx) => void) => {
    if (tex.exists(key)) return; // already drawn (by the UI art, T12)
    const t = tex.createCanvas(key, w, h);
    if (!t) return;
    t.context.imageSmoothingEnabled = false;
    draw(t.context);
    t.refresh();
  };
  // Frames.
  make('ph-ui-panel', 24, 24, (ctx) => {
    px(ctx, 1, 0, 22, 24, C.ink); px(ctx, 0, 1, 24, 22, C.ink);
    px(ctx, 1, 1, 22, 22, C.woodDark); px(ctx, 2, 2, 20, 20, C.paper); px(ctx, 2, 2, 20, 1, C.cream);
  });
  make('ph-ui-focus', 24, 24, (ctx) => {
    px(ctx, 1, 0, 22, 24, C.ink); px(ctx, 0, 1, 24, 22, C.ink); px(ctx, 1, 1, 22, 22, C.yellow); ctx.clearRect(4, 4, 16, 16);
    px(ctx, 3, 3, 18, 1, C.ink); px(ctx, 3, 20, 18, 1, C.ink); px(ctx, 3, 3, 1, 18, C.ink); px(ctx, 20, 3, 1, 18, C.ink);
  });
  for (const [key, top] of [['ph-ui-key', C.cream], ['ph-ui-key-down', C.yellow]] as const) {
    make(key, 12, 12, (ctx) => { px(ctx, 1, 0, 10, 12, C.ink); px(ctx, 0, 1, 12, 10, C.ink); px(ctx, 1, 1, 10, 10, C.grey); px(ctx, 1, 1, 10, 8, top); });
  }
  make('ph-ui-pip-on', 5, 9, (ctx) => { px(ctx, 0, 0, 5, 9, C.ink); px(ctx, 1, 1, 3, 7, C.green); });
  make('ph-ui-pip-off', 5, 9, (ctx) => { px(ctx, 0, 0, 5, 9, C.ink); px(ctx, 1, 1, 3, 7, '#d8c8a8'); });
  make('ph-ui-switch-on', 17, 9, (ctx) => { px(ctx, 1, 0, 15, 9, C.ink); px(ctx, 0, 1, 17, 7, C.ink); px(ctx, 1, 1, 15, 7, C.green); disc(ctx, 12.5, 4.5, 3.5, C.cream); });
  make('ph-ui-switch-off', 17, 9, (ctx) => { px(ctx, 1, 0, 15, 9, C.ink); px(ctx, 0, 1, 17, 7, C.ink); px(ctx, 1, 1, 15, 7, C.grey); disc(ctx, 4.5, 4.5, 3.5, C.cream); });

  // The logo: "Lis" in big blocky letters with the fox's ears on the dot of the i.
  make('ph-ui-logo', 96, 52, (ctx) => {
    const L = ['1.....', '1.....', '1.....', '1.....', '1.....', '1.....', '111111'];
    const I = ['.', '.', '1', '1', '1', '1', '1'];
    const S = ['.11111', '1.....', '1.....', '.1111.', '.....1', '.....1', '11111.'];
    const U = 6, top = 9;
    const draw = (rows: string[], ox: number) => rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '1') px(ctx, ox + x * U, top + y * U, U, U, C.orange); }));
    draw(L, 4); draw(I, 45); draw(S, 56);
    bitmap(ctx, FOX_HEAD, PAL, 42, 7);
    outline(ctx, 96, 52);
    // A light band across the letters.
    for (const [x, w] of [[4, 6], [45, 6], [62, 24]] as const) px(ctx, x, top + 3 * U + 2, w, 2, C.yellow);
  });
  // Press any button: a controller with ✕ lit, the space bar, a finger tapping (each with a pressed frame).
  for (const down of [false, true]) {
    const sfx = down ? '-down' : '';
    make(`ph-ui-press-pad${sfx}`, 34, 22, (ctx) => {
      px(ctx, 2, 2, 30, 12, C.cream); px(ctx, 2, 14, 8, 6, C.cream); px(ctx, 24, 14, 8, 6, C.cream);
      outline(ctx, 34, 22);
      px(ctx, 6, 7, 5, 1, C.ink); px(ctx, 8, 5, 1, 5, C.ink);
      px(ctx, 25, 4, 2, 2, C.grey); px(ctx, 22, 7, 2, 2, C.grey); px(ctx, 28, 7, 2, 2, C.grey);
      disc(ctx, 26, 11, down ? 2.5 : 3, down ? C.yellow : C.psBlue, C.ink);
    });
    make(`ph-ui-press-key${sfx}`, 40, 16, (ctx) => {
      const y = down ? 2 : 0;
      px(ctx, 1, y, 38, 14, C.ink); px(ctx, 0, y + 1, 40, 12, C.ink);
      px(ctx, 1, y + 1, 38, 12, C.grey); px(ctx, 1, y + 1, 38, down ? 11 : 9, down ? C.yellow : C.cream);
    });
    make(`ph-ui-press-touch${sfx}`, 24, 28, (ctx) => {
      const y = down ? 3 : 0;
      if (down) for (let a = 0; a < Math.PI * 2; a += 0.12) px(ctx, Math.round(9 + Math.cos(a) * 7), Math.round(4 + Math.sin(a) * 3), 1, 1, C.yellow);
      px(ctx, 7, 2 + y, 5, 14, C.cream); px(ctx, 12, 9 + y, 4, 8, C.cream); px(ctx, 16, 10 + y, 4, 8, C.cream);
      px(ctx, 5, 13 + y, 2, 5, C.cream); px(ctx, 6, 16 + y, 14, 7, C.cream);
      outline(ctx, 24, 28);
    });
  }
  for (const name of ICONS) make(`ph-ui-icon-${name}`, 13, 13, ICON_DRAW[name]);
  for (const fam of PROMPT_FAMILIES) for (const b of PROMPT_BUTTONS) make(`ph-ui-prompt-${fam}-${b}`, 13, 13, (ctx) => prompt(ctx, fam, b));
  make('ph-ui-prompt-stick', 13, 13, (ctx) => { disc(ctx, 6.5, 6.5, 6.5, C.grey, C.ink); disc(ctx, 6.5, 6.5, 3.5, '#3a3a44', C.ink); });
  make('ph-ui-prompt-dpad', 13, 13, (ctx) => { px(ctx, 4, 0, 5, 13, C.ink); px(ctx, 0, 4, 13, 5, C.ink); px(ctx, 5, 1, 3, 11, '#3a3a44'); px(ctx, 1, 5, 11, 3, '#3a3a44'); });
  make('ph-ui-prompt-shoulder', 13, 13, (ctx) => { px(ctx, 1, 3, 11, 6, '#3a3a44'); px(ctx, 2, 2, 9, 1, '#3a3a44'); outline(ctx, 13, 13); px(ctx, 3, 5, 7, 1, C.grey); });

  // What the fox does (the controls picture).
  make('ph-ui-act-move', 16, 16, (ctx) => { arrow(ctx, 'up', C.cream, 7, 4, 4); arrow(ctx, 'down', C.cream, 7, 11, 4); arrow(ctx, 'left', C.cream, 3, 7, 4); arrow(ctx, 'right', C.cream, 12, 7, 4); outline(ctx, 16, 16); });
  make('ph-ui-act-pounce', 16, 16, (ctx) => { bitmap(ctx, FOX_HEAD, PAL, 3, 4); for (let i = 0; i < 3; i++) px(ctx, i * 2, 2 - (i % 2), 1, 1, C.cream); px(ctx, 0, 6, 2, 1, C.cream); px(ctx, 0, 9, 2, 1, C.cream); });
  make('ph-ui-act-release', 16, 16, (ctx) => { sack(ctx, 0, 3); hen(ctx, 8, 2); });
  make('ph-ui-act-sack', 16, 16, (ctx) => { sack(ctx, 2, 2); disc(ctx, 8, 10, 2.5, C.cream, C.ink); px(ctx, 8, 10, 1, 1, C.ink); });
  make('ph-ui-act-pause', 16, 16, (ctx) => { px(ctx, 4, 3, 3, 10, C.cream); px(ctx, 9, 3, 3, 10, C.cream); outline(ctx, 16, 16); });
  make('ph-ui-act-back', 16, 16, (ctx) => { arrow(ctx, 'left', C.cream, 7, 8, 6); px(ctx, 7, 7, 7, 3, C.cream); outline(ctx, 16, 16); });
  // The on-screen controls (the controls picture's touch column).
  const ring = (ctx: Ctx, r: number) => disc(ctx, 7.5, 7.5, r, 'rgba(251,241,224,0.85)', C.ink);
  make('ph-ui-touch-wheel', 16, 16, (ctx) => { ring(ctx, 7.5); arrow(ctx, 'up', C.ink, 7, 4, 3); arrow(ctx, 'down', C.ink, 7, 11, 3); arrow(ctx, 'left', C.ink, 4, 7, 3); arrow(ctx, 'right', C.ink, 11, 7, 3); });
  make('ph-ui-touch-big', 16, 16, (ctx) => { ring(ctx, 7.5); bitmap(ctx, ['#.....#', '#o###o#', '#ooooo#', '.#w#w#.', '..###..'], PAL, 4, 5); });
  make('ph-ui-touch-release', 16, 16, (ctx) => { ring(ctx, 6); hen(ctx, 4, 5); });
  make('ph-ui-touch-sack', 16, 16, (ctx) => { ring(ctx, 6); disc(ctx, 7.5, 8.5, 3.5, C.wood, C.ink); px(ctx, 6, 4, 3, 1, C.ink); });
  make('ph-ui-touch-pause', 16, 16, (ctx) => { ring(ctx, 6); px(ctx, 5, 5, 2, 6, C.ink); px(ctx, 9, 5, 2, 6, C.ink); });
  make('ph-ui-touch-tap', 16, 16, (ctx) => { px(ctx, 6, 1, 3, 9, C.cream); px(ctx, 4, 8, 8, 6, C.cream); outline(ctx, 16, 16); px(ctx, 1, 2, 2, 1, C.yellow); px(ctx, 12, 2, 2, 1, C.yellow); px(ctx, 1, 5, 2, 1, C.yellow); px(ctx, 12, 5, 2, 1, C.yellow); });
  // The parent gate's marked spot, and the mouse's pause icon on a desktop.
  make('ph-ui-gate-spot', 41, 41, (ctx) => { disc(ctx, 20.5, 20.5, 20.5, C.paper, C.ink); disc(ctx, 20.5, 20.5, 17, C.cream, C.wood); });
  make('ph-ui-pause', 19, 19, (ctx) => { disc(ctx, 9.5, 9.5, 9.5, 'rgba(251,241,224,0.8)', C.ink); px(ctx, 6, 5, 3, 9, C.ink); px(ctx, 10, 5, 3, 9, C.ink); });
}

/** The prompt texture for a family and button (task T15's controls picture and gate). */
export const promptKey = (fam: Family, b: PromptButton) => `ph-ui-prompt-${fam}-${b}`;
