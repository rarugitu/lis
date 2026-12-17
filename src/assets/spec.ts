/**
 * Asset templates (PRD Appendix B, rules AT-01…AT-10) as data.
 *
 * The single source of truth shared by:
 *  - the art generator (tools/artgen), which draws sheets that match it,
 *  - the validator (AG-05), which checks generated and artist sheets against it,
 *  - the game (src/render/), which finds frames, anchors and footprints here.
 *
 * Sheet layout (AT-07): rows are variant × animation × facing, in the order listed here; columns are frames.
 * Sheet width = cols × w, where cols = the largest frame count of the asset.
 *
 * An asset marked `planned` is a template for a later task: the generator exports its artist template but draws no
 * sheet yet, and the game doesn't load it. (None is planned since the UI art, T12.)
 */

/** The 8 facings, named by screen direction (S = toward the viewer, E = screen right). AT-04. */
export type Facing8 = 'S' | 'SE' | 'E' | 'NE' | 'N' | 'NW' | 'W' | 'SW';
/** The 5 facings that are drawn; NW, W and SW are NE, E and SE mirrored at runtime (D31). */
export type Facing = 'S' | 'SE' | 'E' | 'NE' | 'N';
export const DRAWN_FACINGS: readonly Facing[] = ['S', 'SE', 'E', 'NE', 'N'];
export const MIRRORED: Readonly<Record<'NW' | 'W' | 'SW', Facing>> = { NW: 'NE', W: 'E', SW: 'SE' };

export interface AnimSpec {
  name: string;
  /** Facings drawn for this animation; empty = not directional. */
  facings: Facing[];
  frames: number;
  /** Time per frame in ms (whole 60 Hz ticks, AT-08). 0 = static. */
  ms: number;
  /** true = loop, false = play once, 'hold' = play once and hold the last frame. */
  loop: boolean | 'hold';
}

export type AssetGroup = 'character' | 'shadow' | 'ground' | 'decal' | 'prop' | 'fx' | 'ui' | 'icon';

export interface AssetSpec {
  id: string;
  group: AssetGroup;
  w: number;
  h: number;
  /**
   * Where the asset touches the ground, from the frame's top-left (AT-02): a character's feet, the centre of a
   * prop's ground footprint, the centre of a ground diamond. Depth follows this point's ground position.
   */
  anchor: [number, number];
  anims: AnimSpec[];
  /** Named variants (tile masks, colours, shapes). Each variant repeats all animation rows. */
  variants?: string[];
  /** Attachment points stored per frame in the JSON (AT-03). */
  points?: string[];
  /** Ground tiles fill their diamond edge to edge; everything else keeps a transparent 1 px border (AG-05). */
  tile?: boolean;
  /** Ground footprint of a prop in tiles [along x, along y]; default [1, 1]. Larger props are drawn in strips (D33). */
  footprint?: [number, number];
  /** A prop that can hide the fox or a hen (T08 draws their outline when they are behind it). */
  hides?: boolean;
  /** Ground hitbox ellipse [w, h] in pixels, centred on the anchor (characters). */
  hitbox?: [number, number];
  /** Template only, drawn by a later task. */
  planned?: string;
}

const A = (name: string, facings: readonly Facing[], frames: number, ms: number, loop: boolean | 'hold' = false): AnimSpec =>
  ({ name, facings: [...facings], frames, ms, loop });
const F5 = DRAWN_FACINGS;
const S: Facing[] = ['S'];
const SSE: Facing[] = ['S', 'SE'];
const NONE: Facing[] = [];
const still = [A('still', NONE, 1, 0)];

/**
 * Variants of a ground layer: corner masks 1–15 (bit 1 N, 2 E, 4 S, 8 W corner, D32; mask 0 is never drawn), plus
 * three more fully covered tiles with different details, so large areas don't repeat.
 */
export const MASKS = [...Array.from({ length: 15 }, (_, i) => String(i + 1)), '15b', '15c', '15d'];
export const FULL_VARIANTS = ['15', '15b', '15c', '15d'] as const;

/**
 * Ground layers, bottom to top (D32). Grass is the base under everything; each other layer is a set of 15 corner
 * tiles drawn over it on the "dual grid" whose tile corners sit on map tile centres.
 */
export const GROUND_LAYERS = ['forest', 'soil', 'yard', 'run', 'path', 'water'] as const;
export type GroundLayer = (typeof GROUND_LAYERS)[number];

/**
 * Layers that continue underneath another layer's corners, so no strip of grass shows between them: the yard runs
 * on under the path and under the hens' run.
 */
export const GROUND_UNDER: Partial<Record<GroundLayer, readonly GroundLayer[]>> = { path: ['yard'], run: ['yard'] };

const groundLayer = (layer: GroundLayer, anims = still): AssetSpec =>
  ({ id: `ground-${layer}`, group: 'ground', tile: true, w: 32, h: 16, anchor: [16, 8], variants: MASKS, anims });

/** Connection masks of a fence: bit 1 NE (−y), 2 SE (+x), 4 SW (+y), 8 NW (−x) neighbour. */
export const FENCE_MASKS = Array.from({ length: 16 }, (_, i) => String(i));

/** Digit variants of the digit sheets. */
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** The 8 screen directions an edge pointer can point in (E = right, clockwise). */
export const POINTER_DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const;
const POINTERS = ['hen', 'house'].flatMap((k) => POINTER_DIRS.map((d) => `${k}-${d}`));

/** Prompt pictures by controller family (src/input/profiles.ts) plus the keyboard. */
export const PROMPT_FAMILIES = ['ps', 'xbox', 'nintendo', 'neutral', 'keys'] as const;
export type PromptFamily = (typeof PROMPT_FAMILIES)[number];

/** Pictograms for the parent screens (T15). */
export const UI_ICONS = [
  'level', 'language', 'music', 'effects', 'voice', 'rumble', 'motion', 'fullscreen', 'reset', 'back', 'controls', 'parent', 'play', 'pause', 'resume',
  'settings', 'lock', 'star', 'install', 'trouble', 'credits', 'about', 'up', 'down', 'keep',
] as const;
export type UiIcon = (typeof UI_ICONS)[number];

/** Prompt pictures: the face buttons, start, and for the controls picture the stick, the D-pad and a shoulder button. */
export const PROMPT_BUTTONS = ['south', 'east', 'west', 'north', 'start', 'stick', 'dpad', 'shoulder'] as const;
export type PromptButton = (typeof PROMPT_BUTTONS)[number];
/** "Press any button" on the title and at the parent gate: a controller, the space bar, a finger. */
export const PRESS = ['pad', 'key', 'touch'] as const;
/** What the fox does, for the controls picture (T15). */
export const ACTS = ['move', 'pounce', 'release', 'sack', 'pause', 'back'] as const;
/** The on-screen controls in small, for the controls picture's touch column. */
export const TOUCH_MINI = ['wheel', 'big', 'release', 'sack', 'pause', 'tap'] as const;
const PROMPT_ANIMS = () => PROMPT_BUTTONS.map((b) => A(b, NONE, 1, 0));
const UPDOWN = () => [A('up', NONE, 1, 0), A('pressed', NONE, 1, 0)];

export const ASSETS: AssetSpec[] = [
  // ---------- B.3 Ground (32×16 diamonds) ----------
  { id: 'ground-grass', group: 'ground', tile: true, w: 32, h: 16, anchor: [16, 8], variants: ['0', '1', '2', '3', '4', '5'], anims: still },
  groundLayer('forest'),
  groundLayer('soil'),
  groundLayer('yard'),
  groundLayer('run'),
  groundLayer('path'),
  groundLayer('water', [A('ripple', NONE, 3, 400, true)]),
  { id: 'decal-gate', group: 'decal', w: 32, h: 16, anchor: [16, 8], anims: still },

  // ---------- B.4 Props ----------
  { id: 'prop-house', group: 'prop', w: 128, h: 128, anchor: [64, 96], footprint: [4, 3], hides: true, anims: still },
  { id: 'prop-coop', group: 'prop', w: 96, h: 80, anchor: [48, 56], footprint: [3, 2], hides: true, anims: still },
  { id: 'prop-fence', group: 'prop', w: 32, h: 32, anchor: [16, 24], variants: FENCE_MASKS, anims: still },
  { id: 'prop-gate', group: 'prop', w: 32, h: 32, anchor: [16, 24], variants: ['x', 'y'], anims: [A('closed', NONE, 1, 0), A('open', NONE, 1, 0)] },
  { id: 'prop-tree', group: 'prop', w: 48, h: 56, anchor: [24, 48], hides: true, variants: ['apple', 'pear', 'blossom'], anims: [A('still', NONE, 1, 0), A('shake', NONE, 2, 83)] },
  { id: 'prop-forest-tree', group: 'prop', w: 40, h: 56, anchor: [20, 48], hides: true, variants: ['pine', 'pine-tall', 'round', 'round-dark'], anims: still },
  { id: 'prop-bush', group: 'prop', w: 32, h: 24, anchor: [16, 16], hides: true, variants: ['a', 'b', 'berry', 'hen'], anims: [A('still', NONE, 1, 0), A('rustle', NONE, 2, 83)] },
  { id: 'prop-wheat', group: 'prop', w: 32, h: 32, anchor: [16, 24], hides: true, variants: ['a', 'b', 'c'], anims: [A('still', NONE, 1, 0), A('rustle', NONE, 3, 83)] },
  { id: 'prop-rock', group: 'prop', w: 32, h: 24, anchor: [16, 16], variants: ['a', 'b'], anims: still },
  { id: 'prop-flowers', group: 'prop', w: 32, h: 20, anchor: [16, 12], variants: ['yellow', 'pink', 'white', 'mixed'], anims: still },
  { id: 'prop-reeds', group: 'prop', w: 16, h: 24, anchor: [8, 20], anims: [A('sway', NONE, 2, 600, true)] },
  { id: 'prop-lily', group: 'prop', w: 16, h: 10, anchor: [8, 5], variants: ['pad', 'flower'], anims: still },

  // ---------- B.5 Characters, shadows and effects (T11) ----------
  {
    id: 'fox', group: 'character', w: 32, h: 32, anchor: [16, 27], hitbox: [14, 7], points: ['sack', 'head'],
    anims: [
      A('idle', F5, 4, 200, true), A('run', F5, 6, 67, true),
      A('pounce-crouch', F5, 2, 67), A('pounce-air', F5, 2, 100, true), A('pounce-land', F5, 2, 83),
      A('catch', F5, 3, 83), A('give', SSE, 4, 100, 'hold'), A('release', SSE, 3, 83),
      A('look', SSE, 3, 100, 'hold'), A('happy', S, 4, 100), A('oops', S, 3, 117),
    ],
  },
  { id: 'fox-sack', group: 'character', w: 20, h: 20, anchor: [10, 18], variants: ['empty', 'few', 'many', 'full'], anims: [A('still', NONE, 1, 0), A('wriggle', NONE, 2, 133, true)] },
  {
    id: 'hen', group: 'character', w: 16, h: 16, anchor: [8, 13], hitbox: [8, 4], points: ['head'],
    anims: [
      A('idle', F5, 2, 300, true), A('peck', F5, 3, 100), A('walk', F5, 4, 100, true), A('run', F5, 4, 67, true),
      A('flap', F5, 2, 67, true), A('hide', SSE, 2, 250, true), A('sit', S, 2, 400, true),
    ],
  },
  {
    id: 'farmer', group: 'character', w: 24, h: 40, anchor: [12, 37], hitbox: [10, 5], points: ['hand', 'head'],
    anims: [
      A('idle', F5, 2, 400, true), A('walk', F5, 4, 133, true), A('count', SSE, 2, 150), A('point', SSE, 2, 200, 'hold'), A('shrug', SSE, 2, 200, 'hold'),
      A('cheer', S, 4, 100), A('give-back', SSE, 3, 117), A('wave', S, 4, 133, true),
    ],
  },
  { id: 'shadow-fox', group: 'shadow', w: 20, h: 6, anchor: [10, 3], variants: ['l', 'm', 's'], anims: still },
  { id: 'shadow-hen', group: 'shadow', w: 10, h: 4, anchor: [5, 2], variants: ['l', 's'], anims: still },
  { id: 'shadow-farmer', group: 'shadow', w: 16, h: 5, anchor: [8, 2], anims: still },
  { id: 'fx-feathers', group: 'fx', w: 16, h: 16, anchor: [8, 12], anims: [A('play', NONE, 5, 50)] },
  { id: 'fx-dust', group: 'fx', w: 8, h: 6, anchor: [4, 5], anims: [A('play', NONE, 4, 50)] },
  { id: 'fx-sparkle', group: 'fx', w: 7, h: 7, anchor: [3, 3], anims: [A('play', NONE, 4, 67)] },
  { id: 'fx-heart', group: 'fx', w: 7, h: 6, anchor: [3, 5], anims: [A('beat', NONE, 2, 200, true)] },

  // ---------- B.6 UI (T12) ----------
  // Kids never read: every picture here is a picture, a digit or dots. Anchors of screen pictures are their origin.
  { id: 'ui-board', group: 'ui', w: 24, h: 24, anchor: [0, 0], anims: still },
  { id: 'ui-post', group: 'ui', w: 8, h: 48, anchor: [4, 46], anims: still },
  { id: 'ui-digit', group: 'ui', w: 14, h: 18, anchor: [7, 9], variants: DIGITS, anims: still },
  { id: 'ui-digit-big', group: 'ui', w: 26, h: 34, anchor: [13, 17], variants: DIGITS, anims: still },
  { id: 'ui-digit-small', group: 'ui', w: 9, h: 11, anchor: [4, 5], variants: DIGITS, anims: still },
  { id: 'ui-sign', group: 'ui', w: 14, h: 14, anchor: [7, 7], variants: ['minus', 'plus'], anims: still },
  { id: 'ui-slot', group: 'ui', w: 12, h: 12, anchor: [6, 6], variants: ['empty', 'extra'], anims: still },
  { id: 'ui-dot', group: 'ui', w: 9, h: 9, anchor: [4, 4], variants: ['on', 'off'], anims: still },
  { id: 'ui-hen', group: 'ui', w: 14, h: 14, anchor: [7, 7], variants: ['plain', 'glow'], anims: still },
  { id: 'ui-mark', group: 'ui', w: 20, h: 22, anchor: [10, 11], variants: ['many', 'few'], anims: still },
  { id: 'ui-star', group: 'ui', w: 17, h: 17, anchor: [8, 8], anims: still },
  { id: 'ui-egg', group: 'ui', w: 12, h: 14, anchor: [6, 7], variants: ['egg', 'golden', 'empty'], anims: still },
  { id: 'ui-egg-big', group: 'ui', w: 24, h: 28, anchor: [12, 14], variants: ['egg', 'golden'], anims: still },
  { id: 'ui-sack', group: 'ui', w: 24, h: 24, anchor: [0, 0], anims: still },
  { id: 'ui-cell', group: 'ui', w: 28, h: 28, anchor: [14, 14], anims: still },
  { id: 'ui-sack-hen', group: 'ui', w: 28, h: 28, anchor: [14, 14], variants: ['stand', 'sit', 'peck', 'look'], anims: still },
  { id: 'ui-pointer', group: 'ui', w: 24, h: 24, anchor: [12, 12], variants: POINTERS, anims: [A('bob', NONE, 2, 250, true)] },
  { id: 'ui-alert', group: 'ui', w: 7, h: 12, anchor: [3, 11], anims: still },
  { id: 'ui-gate', group: 'ui', w: 32, h: 16, anchor: [16, 8], anims: still },
  { id: 'ui-tap', group: 'ui', w: 32, h: 16, anchor: [16, 8], anims: still },
  { id: 'ui-give', group: 'ui', w: 44, h: 24, anchor: [22, 23], variants: ['prompt', 'plain'], anims: still },
  {
    // Button prompts by controller family (§5): the face buttons south, east, west, north, then start. No logos.
    // The stick, the D-pad and the shoulder button for the controls picture (T15).
    id: 'ui-prompt', group: 'ui', w: 13, h: 13, anchor: [6, 6], variants: [...PROMPT_FAMILIES], anims: PROMPT_ANIMS(),
  },
  // The same twice as big, for the parent gate's spot (drawn, not scaled: AT-05).
  { id: 'ui-prompt-big', group: 'ui', w: 26, h: 26, anchor: [13, 13], variants: [...PROMPT_FAMILIES], anims: PROMPT_ANIMS() },
  { id: 'ui-next', group: 'ui', w: 24, h: 24, anchor: [12, 12], anims: [A('pulse', NONE, 2, 400, true)] },
  { id: 'ui-panel', group: 'ui', w: 24, h: 24, anchor: [0, 0], anims: still },
  { id: 'ui-focus', group: 'ui', w: 24, h: 24, anchor: [0, 0], anims: [A('pulse', NONE, 2, 250, true)] },
  { id: 'ui-touch-wheel', group: 'ui', w: 66, h: 66, anchor: [33, 33], variants: ['none', 'up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right'], anims: still },
  { id: 'ui-touch-pounce', group: 'ui', w: 46, h: 46, anchor: [23, 23], variants: ['pounce', 'give'], anims: [A('up', NONE, 1, 0), A('pressed', NONE, 1, 0)] },
  { id: 'ui-touch-small', group: 'ui', w: 28, h: 28, anchor: [14, 14], variants: ['release', 'sack', 'back'], anims: [A('up', NONE, 1, 0), A('pressed', NONE, 1, 0)] },
  { id: 'ui-touch-pause', group: 'ui', w: 24, h: 24, anchor: [12, 12], anims: [A('up', NONE, 1, 0), A('pressed', NONE, 1, 0)] },
  { id: 'ui-icon', group: 'icon', w: 16, h: 16, anchor: [8, 8], variants: [...UI_ICONS], anims: still },
  { id: 'ui-icon-big', group: 'icon', w: 32, h: 32, anchor: [16, 16], variants: [...UI_ICONS], anims: still },
  { id: 'logo', group: 'ui', w: 96, h: 40, anchor: [48, 20], anims: still },
  { id: 'logo-big', group: 'ui', w: 192, h: 80, anchor: [96, 40], anims: still },
  // ---- Menu pieces (T15's screens) ----
  { id: 'ui-key', group: 'ui', w: 12, h: 14, anchor: [0, 0], anims: still },
  { id: 'ui-pip', group: 'ui', w: 5, h: 9, anchor: [2, 4], variants: ['on', 'off'], anims: still },
  { id: 'ui-switch', group: 'ui', w: 19, h: 11, anchor: [9, 5], variants: ['on', 'off'], anims: still },
  { id: 'ui-press', group: 'ui', w: 72, h: 48, anchor: [36, 24], variants: [...PRESS], anims: UPDOWN() },
  { id: 'ui-press-small', group: 'ui', w: 24, h: 24, anchor: [12, 12], variants: [...PRESS], anims: still },
  { id: 'ui-act', group: 'ui', w: 16, h: 16, anchor: [8, 8], variants: [...ACTS], anims: still },
  { id: 'ui-touch-mini', group: 'ui', w: 16, h: 16, anchor: [8, 8], variants: [...TOUCH_MINI], anims: still },
  { id: 'ui-gate-spot', group: 'ui', w: 43, h: 43, anchor: [21, 21], anims: still },
];

/**
 * Font (T12): fixed 6×11 cells generated as a bitmap font, proportionally spaced, with every Polish letter in both
 * cases; ported from Żaba. Parent screens only (kids never read).
 */
export const FONT = {
  id: 'font',
  cellW: 6,
  cellH: 11,
  capHeight: 7,
  xHeight: 5,
  /** Baseline row (0-based) inside the cell: caps occupy rows 2..8, descenders rows 9..10, accents rows 0..1. */
  baseline: 8,
  chars:
    ' !"#%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]_abcdefghijklmnopqrstuvwxyz' +
    'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ…–—·•→←↑↓×©„”“’‹›✕○§',
  /** Glyphs per row in the sheet. */
  perRow: 16,
} as const;

/** The Latin alphabet with every Polish letter, in capitals (the font test renders it in both cases). */
export const ALPHABET = 'AĄBCĆDEĘFGHIJKLŁMNŃOÓPQRSŚTUVWXYZŹŻ';

/**
 * App icons (T12): a 32×32 fox face (and a simpler 16×16 one for the small favicon) enlarged by whole numbers.
 * The maskable icon sits on a grass background with the face inside the middle 80 % circle (the safe zone).
 */
export const APP_ICONS = [
  { file: 'icon-192.png', size: 192, scale: 6 },
  { file: 'icon-512.png', size: 512, scale: 16 },
  { file: 'icon-maskable-512.png', size: 512, scale: 11, background: true },
  { file: 'apple-touch-icon.png', size: 180, scale: 5, background: true },
  { file: 'favicon-32.png', size: 32, scale: 1 },
  { file: 'favicon-16.png', size: 16, scale: 1, simplified: true },
] as const;

// ---------- Helpers shared by generator, validator and game ----------

export function getSpec(id: string): AssetSpec {
  const s = ASSETS.find((a) => a.id === id);
  if (!s) throw new Error(`Unknown asset id: ${id}`);
  return s;
}

/** Assets the generator draws now (not `planned`). */
export const DRAWN_ASSETS = ASSETS.filter((a) => !a.planned);

export interface Row { variant: string | null; anim: AnimSpec; facing: Facing | null; row: number }

/** Every row of a sheet, in layout order (AT-07). */
export function sheetRows(spec: AssetSpec): Row[] {
  const rows: Row[] = [];
  for (const variant of spec.variants ?? [null]) {
    for (const anim of spec.anims) {
      for (const facing of anim.facings.length ? anim.facings : [null]) rows.push({ variant, anim, facing, row: rows.length });
    }
  }
  return rows;
}

export function sheetCols(spec: AssetSpec): number {
  return Math.max(...spec.anims.map((a) => a.frames));
}

export function sheetSize(spec: AssetSpec): { w: number; h: number; cols: number; rows: number } {
  const cols = sheetCols(spec);
  const rows = sheetRows(spec).length;
  return { w: cols * spec.w, h: rows * spec.h, cols, rows };
}

/**
 * Frame index (row-major) of an animation frame. Pass a drawn facing; for NW, W and SW use `toDrawn` first and
 * mirror the sprite (AT-04).
 */
export function frameIndex(spec: AssetSpec, anim: string, frame = 0, facing: Facing | null = null, variant: string | null = null): number {
  const cols = sheetCols(spec);
  const r = sheetRows(spec).find((x) =>
    x.anim.name === anim &&
    (x.facing === null || x.facing === facing || (facing === null && x.facing === x.anim.facings[0])) &&
    (spec.variants ? x.variant === (variant ?? spec.variants[0]) : true),
  );
  if (!r) throw new Error(`No row for ${spec.id}:${anim}:${facing ?? '-'}:${variant ?? '-'}`);
  return r.row * cols + Math.max(0, Math.min(r.anim.frames - 1, frame));
}

/** Animation key as used in JSON and code: `<id>:<animation>:<facing>` or `<id>/<variant>:<animation>:<facing>` (AT-09). */
export const animKey = (id: string, anim: string, facing: Facing | null, variant: string | null = null) =>
  `${id}${variant ? `/${variant}` : ''}:${anim}:${facing ?? '-'}`;

/** A drawn facing and whether to mirror it (AT-04, D31). */
export function toDrawn(f: Facing8): { facing: Facing; flip: boolean } {
  return f in MIRRORED ? { facing: MIRRORED[f as keyof typeof MIRRORED], flip: true } : { facing: f as Facing, flip: false };
}

const FACING_RING: readonly Facing8[] = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];

/** The facing for a direction on the screen (x right, y down). Zero length gives S. */
export function facingFromScreen(sx: number, sy: number): Facing8 {
  if (sx === 0 && sy === 0) return 'S';
  // Screen y is squashed 2:1; undo it so the 8 sectors are even on the ground.
  const a = Math.atan2(sy * 2, sx);
  return FACING_RING[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}

/** The facing for a direction on the ground grid (x down-right, y down-left on the screen). */
export function facingFromGround(gx: number, gy: number): Facing8 {
  return facingFromScreen(gx - gy, (gx + gy) / 2);
}
