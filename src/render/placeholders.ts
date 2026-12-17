/**
 * Placeholder shapes (milestone M1 ships with them, docs/tasks/README.md): pixel-exact 2:1 diamonds and upright
 * boxes drawn into canvas textures, so edges stay crisp at every scale. The generated art replaces them (T10).
 */
import type Phaser from 'phaser';
import type { Ground, PropKind } from '../sim/map.ts';
import { TILE_H, TILE_W } from './iso.ts';

/** Half-width in pixels of row r (0..15) of a 32×16 pixel diamond. */
const rowHalf = (r: number) => (r < TILE_H / 2 ? 2 * (r + 1) : 2 * (TILE_H - r));

function diamond(ctx: CanvasRenderingContext2D, oy: number, color: string, rows: [number, number] = [0, TILE_H], side: 'both' | 'left' | 'right' = 'both') {
  ctx.fillStyle = color;
  for (let r = rows[0]; r < rows[1]; r++) {
    const hw = rowHalf(r);
    const x0 = side === 'right' ? TILE_W / 2 : TILE_W / 2 - hw;
    const x1 = side === 'left' ? TILE_W / 2 : TILE_W / 2 + hw;
    ctx.fillRect(x0, oy + r, x1 - x0, 1);
  }
}

export const GROUND_COLORS: Record<Ground | 'gate', [string, string]> = {
  grass: ['#6aa84f', '#65a24b'],
  path: ['#c9a66b', '#c4a066'],
  yard: ['#b89a6a', '#b39565'],
  wheat: ['#c8a83c', '#c2a238'],
  bush: ['#5a9444', '#568f41'],
  forest: ['#2f5a2a', '#2c5628'],
  water: ['#4a8fd0', '#4a8fd0'],
  run: ['#d8c690', '#d2c08a'],
  gate: ['#f0d878', '#f0d878'],
};

/** Upright placeholder boxes: height in pixels and top / left / right face colours. */
export const BOXES: Record<PropKind | 'bush' | 'wheat', { h: number; top: string; left: string; right: string } | null> = {
  forest: { h: 30, top: '#2a5226', left: '#22441f', right: '#1b371a' },
  tree: { h: 24, top: '#4f9a3c', left: '#3f7f30', right: '#326726' },
  rock: { h: 8, top: '#a8a8a0', left: '#8c8c84', right: '#75756e' },
  fence: { h: 10, top: '#b07c44', left: '#94683a', right: '#7c5630' },
  house: { h: 28, top: '#b0443a', left: '#dccbaa', right: '#c3b394' },
  coop: { h: 18, top: '#8a5a30', left: '#c89050', right: '#b07a40' },
  bush: { h: 7, top: '#3f8a3a', left: '#347432', right: '#2b6229' },
  wheat: { h: 6, top: '#e0c050', left: '#c8a83c', right: '#b39530' },
  flowers: null,
};

/** Make every placeholder texture once per game: ground-<kind>-<0|1>, ground-flowers-<0|1>, box-<kind>. */
export function makePlaceholderTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  if (tex.exists('ground-grass-0')) return;
  const make = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const t = tex.createCanvas(key, w, h);
    if (!t) return;
    draw(t.context);
    t.refresh();
  };
  for (const [kind, colors] of Object.entries(GROUND_COLORS)) {
    colors.forEach((c, i) => make(`ground-${kind}-${i}`, TILE_W, TILE_H, (ctx) => diamond(ctx, 0, c)));
  }
  [0, 1].forEach((i) => make(`ground-flowers-${i}`, TILE_W, TILE_H, (ctx) => {
    diamond(ctx, 0, GROUND_COLORS.grass[i]);
    for (const [x, y, c] of [[10, 6, '#f4e04d'], [19, 5, '#e8505b'], [15, 10, '#fbf7ef'], [22, 9, '#f4e04d'], [8, 9, '#e8505b']] as const) {
      ctx.fillStyle = c; ctx.fillRect(x, y, 2, 1);
    }
  }));
  for (const [kind, b] of Object.entries(BOXES)) {
    if (!b) continue;
    make(`box-${kind}`, TILE_W, TILE_H + b.h, (ctx) => {
      // Sides: the lower half of the ground diamond swept up by the box height, then the top face.
      for (let s = b.h; s >= 1; s--) {
        diamond(ctx, s, b.left, [TILE_H / 2, TILE_H], 'left');
        diamond(ctx, s, b.right, [TILE_H / 2, TILE_H], 'right');
      }
      diamond(ctx, 0, b.top);
    });
  }
}

/** Fill an ellipse pixel row by pixel row (crisp at every scale). */
function ellipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color;
  for (let y = -ry; y < ry; y++) {
    const t = (y + 0.5) / ry;
    const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
    if (hw > 0) ctx.fillRect(Math.round(cx - hw), Math.round(cy + y), hw * 2, 1);
  }
}

/** Placeholder colours of the characters (task T04 on); the character art replaces them (T11). */
export const ACTOR_COLORS = {
  fox: '#e2742a', foxDark: '#9c4416', foxLight: '#fbf1e0',
  hen: '#fbf7ef', henShade: '#d8d0c0', comb: '#e0403a', beak: '#f0b030', eye: '#2a1a10',
} as const;

/**
 * Character placeholders (milestone M1): ph-shadow (a ground shadow), ph-fox (the fox's body; its origin is the
 * point between its feet), ph-nose (the facing mark), ph-tail.
 */
export function makeActorTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  if (tex.exists('ph-fox')) return;
  const make = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const t = tex.createCanvas(key, w, h);
    if (!t) return;
    draw(t.context);
    t.refresh();
  };
  make('ph-shadow', 16, 6, (ctx) => ellipse(ctx, 8, 3, 8, 3, 'rgba(0,0,0,0.35)'));
  make('ph-fox', 16, 16, (ctx) => {
    ellipse(ctx, 8, 10, 7, 5, ACTOR_COLORS.foxDark);
    ellipse(ctx, 8, 9, 6, 5, ACTOR_COLORS.fox);
    ellipse(ctx, 8, 11, 3, 2, ACTOR_COLORS.foxLight);
    // ears
    ctx.fillStyle = ACTOR_COLORS.fox;
    ctx.fillRect(4, 2, 2, 3); ctx.fillRect(10, 2, 2, 3);
    ctx.fillStyle = ACTOR_COLORS.foxDark;
    ctx.fillRect(4, 1, 2, 1); ctx.fillRect(10, 1, 2, 1);
  });
  make('ph-nose', 4, 4, (ctx) => { ellipse(ctx, 2, 2, 2, 2, ACTOR_COLORS.foxLight); ctx.fillStyle = '#2a1a10'; ctx.fillRect(1, 1, 2, 2); });
  make('ph-tail', 8, 6, (ctx) => { ellipse(ctx, 4, 3, 4, 3, ACTOR_COLORS.fox); ellipse(ctx, 5, 3, 2, 2, ACTOR_COLORS.foxLight); });

  // Hens face right; the renderer flips them. Origin: the point between the feet (0.5, 1).
  const c = ACTOR_COLORS;
  const henHead = (ctx: CanvasRenderingContext2D, x: number, y: number) => {
    ellipse(ctx, x, y, 2, 2, c.hen);
    ctx.fillStyle = c.comb; ctx.fillRect(x - 1, y - 3, 2, 1); ctx.fillRect(x, y - 4, 1, 1);
    ctx.fillStyle = c.beak; ctx.fillRect(x + 2, y - 1, 2, 1);
    ctx.fillStyle = c.eye; ctx.fillRect(x + 1, y - 1, 1, 1);
  };
  make('ph-hen', 12, 12, (ctx) => {
    ellipse(ctx, 5, 8, 5, 3, c.henShade);
    ellipse(ctx, 5, 7, 4, 3, c.hen);
    ctx.fillStyle = c.beak; ctx.fillRect(4, 11, 1, 1); ctx.fillRect(6, 11, 1, 1);
    henHead(ctx, 8, 5);
  });
  make('ph-hen-peck', 12, 12, (ctx) => {
    ellipse(ctx, 5, 8, 5, 3, c.henShade);
    ellipse(ctx, 5, 7, 4, 3, c.hen);
    ctx.fillStyle = c.beak; ctx.fillRect(4, 11, 1, 1); ctx.fillRect(6, 11, 1, 1);
    henHead(ctx, 8, 8);
  });
  // Tired: sits flat, eyes shut.
  make('ph-hen-tired', 12, 12, (ctx) => {
    ellipse(ctx, 5, 10, 5, 2, c.henShade);
    ellipse(ctx, 5, 9, 5, 2, c.hen);
    ellipse(ctx, 8, 7, 2, 2, c.hen);
    ctx.fillStyle = c.comb; ctx.fillRect(7, 4, 2, 1);
    ctx.fillStyle = c.beak; ctx.fillRect(10, 7, 2, 1);
    ctx.fillStyle = c.eye; ctx.fillRect(8, 7, 2, 1);
  });
  // Hiding: only the head pokes out of the leaves (§3.3.3).
  make('ph-hen-head', 8, 7, (ctx) => henHead(ctx, 3, 4));
  // The sack on the fox's back in its three sizes (§3.4.2), hen heads peeking out of the bigger ones.
  for (const [stage, rx, ry] of [[1, 4, 3], [2, 5, 4], [3, 6, 5]] as const) {
    make(`ph-sack-${stage}`, 14, 14, (ctx) => {
      ellipse(ctx, 7, 14 - ry - 1, rx + 1, ry + 1, '#5c3a1a');
      ellipse(ctx, 7, 14 - ry - 1, rx, ry, '#a8743c');
      ctx.fillStyle = '#5c3a1a'; ctx.fillRect(6, 14 - 2 * ry - 2, 3, 2);
      if (stage >= 2) { ctx.fillStyle = c.hen; ctx.fillRect(4, 14 - 2 * ry - 3, 2, 2); ctx.fillStyle = c.comb; ctx.fillRect(4, 14 - 2 * ry - 4, 2, 1); }
      if (stage >= 3) { ctx.fillStyle = c.hen; ctx.fillRect(9, 14 - 2 * ry - 3, 2, 2); ctx.fillStyle = c.comb; ctx.fillRect(9, 14 - 2 * ry - 4, 2, 1); }
    });
  }
  make('ph-feather', 3, 2, (ctx) => { ctx.fillStyle = c.hen; ctx.fillRect(0, 0, 3, 1); ctx.fillRect(1, 1, 1, 1); });
  // A small hen icon for the board, the extras and the difference (§3.5).
  make('ph-hen-icon', 9, 8, (ctx) => {
    ellipse(ctx, 4, 5, 4, 3, c.henShade); ellipse(ctx, 4, 5, 3, 2, c.hen);
    ellipse(ctx, 6, 3, 2, 2, c.hen);
    ctx.fillStyle = c.comb; ctx.fillRect(5, 0, 2, 1);
    ctx.fillStyle = c.beak; ctx.fillRect(8, 3, 1, 1);
    ctx.fillStyle = c.eye; ctx.fillRect(6, 2, 1, 1);
  });
  // A glow behind extra hens (§3.5.3).
  make('ph-glow', 13, 12, (ctx) => { ellipse(ctx, 6.5, 6, 6, 6, 'rgba(255,230,90,0.55)'); ellipse(ctx, 6.5, 6, 4, 4, 'rgba(255,240,150,0.6)'); });
  // The board's dots and empty slots (§3.1.2 ten-frame).
  make('ph-dot', 7, 7, (ctx) => { ellipse(ctx, 3.5, 3.5, 3, 3, '#4a2c10'); });
  make('ph-slot', 9, 8, (ctx) => { ctx.fillStyle = '#7a5428'; ctx.fillRect(0, 0, 9, 8); ctx.fillStyle = '#c89a5a'; ctx.fillRect(1, 1, 7, 6); });
  // Eggs: a plain one and a golden one (§3.6.1).
  make('ph-egg', 8, 10, (ctx) => { ellipse(ctx, 4, 5.5, 4, 4.5, '#8a7a60'); ellipse(ctx, 4, 5.5, 3, 3.5, '#fbf3e0'); ctx.fillStyle = '#ffffff'; ctx.fillRect(2, 3, 1, 2); });
  make('ph-egg-gold', 8, 10, (ctx) => { ellipse(ctx, 4, 5.5, 4, 4.5, '#9a6a10'); ellipse(ctx, 4, 5.5, 3, 3.5, '#ffd23a'); ctx.fillStyle = '#fff6c0'; ctx.fillRect(2, 3, 1, 2); });
  // A star for an exact delivery.
  make('ph-star', 11, 11, (ctx) => {
    const rows = ['.....#.....', '....###....', '....###....', '###########', '.#########.', '..#######..', '...#####...', '..###.###..', '.###...###.', '.##.....##.', '...........'];
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') { ctx.fillStyle = '#ffd23a'; ctx.fillRect(x, y, 1, 1); } }));
  });
  // The farmer (§3.1.1): straw hat, blue overalls. Origin: between the feet.
  make('ph-farmer', 14, 26, (ctx) => {
    ctx.fillStyle = '#2a4a80'; ctx.fillRect(4, 16, 3, 10); ctx.fillRect(8, 16, 3, 10);
    ctx.fillStyle = '#3a64b0'; ctx.fillRect(3, 11, 9, 8);
    ctx.fillStyle = '#d0503a'; ctx.fillRect(3, 9, 9, 3); ctx.fillRect(1, 10, 2, 6); ctx.fillRect(12, 10, 2, 6);
    ctx.fillStyle = '#f0c8a0'; ctx.fillRect(4, 3, 7, 6); ctx.fillRect(1, 15, 2, 2); ctx.fillRect(12, 15, 2, 2);
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(5, 5, 1, 1); ctx.fillRect(9, 5, 1, 1);
    ctx.fillStyle = '#e8c860'; ctx.fillRect(1, 2, 13, 2); ctx.fillRect(4, 0, 7, 2);
  });
  // The give prompt over the fox at the gate (§3.5.1): a sack and an arrow.
  make('ph-give', 15, 11, (ctx) => {
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(0, 0, 15, 11);
    ctx.fillStyle = '#ffd23a'; ctx.fillRect(1, 1, 13, 9);
    ellipse(ctx, 5, 6, 3, 3, '#a8743c'); ctx.fillStyle = '#5c3a1a'; ctx.fillRect(4, 2, 3, 1);
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(9, 5, 3, 1); ctx.fillRect(11, 4, 1, 3); ctx.fillRect(12, 5, 1, 1);
  });
  // "Press to go on" in the evening: a play triangle.
  make('ph-next', 11, 11, (ctx) => {
    ellipse(ctx, 5.5, 5.5, 5.5, 5.5, '#ffd23a');
    ctx.fillStyle = '#2a1a10';
    for (let y = 0; y < 5; y++) ctx.fillRect(4, 3 + y, y < 3 ? y + 1 : 5 - y, 1);
  });
  // A diamond that glows on the gate spot (§3.5.1).
  make('ph-gate-glow', TILE_W, TILE_H, (ctx) => diamond(ctx, 0, 'rgba(255,240,120,0.9)'));
  // "!" over an alerted hen (§3.3.2).
  make('ph-alert', 5, 9, (ctx) => {
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(0, 0, 5, 9);
    ctx.fillStyle = '#ffd23a'; ctx.fillRect(1, 1, 3, 4); ctx.fillRect(1, 6, 3, 2);
  });
}

/** 3×5 pixel digits and signs for the placeholder board and HUD (kids read digits, not words). */
const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111',
  '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001010010010',
  '8': '111101111101111', '9': '111101111001111', '+': '000010111010000', '-': '000000111000000',
};
export const GLYPH_W = 5;
export const GLYPH_H = 7;

/** glyph-<ch>: a white 3×5 glyph with a dark outline, 5×7 pixels; tint it for colour. */
export function makeGlyphTextures(scene: Phaser.Scene) {
  if (scene.textures.exists('glyph-0')) return;
  for (const [ch, bits] of Object.entries(GLYPHS)) {
    const t = scene.textures.createCanvas(`glyph-${ch}`, GLYPH_W, GLYPH_H);
    if (!t) continue;
    const ctx = t.context;
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < 3 && y < 5 && bits[y * 3 + x] === '1';
    ctx.fillStyle = '#2a1a10';
    for (let y = -1; y <= 5; y++) for (let x = -1; x <= 3; x++) {
      if (!on(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => on(x + dx, y + dy))) ctx.fillRect(x + 1, y + 1, 1, 1);
    }
    ctx.fillStyle = '#ffffff';
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (on(x, y)) ctx.fillRect(x + 1, y + 1, 1, 1);
    t.refresh();
  }
}

/**
 * HUD placeholders for the counting levels and "never lost" (task T08; the UI art replaces them in T12):
 * ph-badge (a round badge for edge icons), ph-arrow (a pointer that turns toward what the badge points at, drawn
 * pointing right), ph-house-icon (the farm), ph-mark-many / ph-mark-few (level 3's "too many" and "too few": an
 * arrow up in yellow, an arrow down in blue, the colours of the − and + of levels 1 and 2), ph-cell (a ten-frame cell
 * in the sack view).
 */
export function makeHudTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  if (tex.exists('ph-badge')) return;
  const make = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const t = tex.createCanvas(key, w, h);
    if (!t) return;
    draw(t.context);
    t.refresh();
  };
  make('ph-badge', 15, 15, (ctx) => { ellipse(ctx, 7.5, 7.5, 7.5, 7.5, '#2a1a10'); ellipse(ctx, 7.5, 7.5, 6.5, 6.5, '#fbf1e0'); });
  make('ph-arrow', 6, 9, (ctx) => {
    const rows = ['#.....', '##....', '#o#...', '#oo#..', '#ooo#.', '#oo#..', '#o#...', '##....', '#.....'];
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') { ctx.fillStyle = ch === '#' ? '#2a1a10' : '#ff9a2a'; ctx.fillRect(x, y, 1, 1); } }));
  });
  make('ph-house-icon', 11, 10, (ctx) => {
    ctx.fillStyle = '#b0443a';
    for (let y = 0; y < 5; y++) ctx.fillRect(5 - y, y, 1 + 2 * y, 1);
    ctx.fillStyle = '#dccbaa'; ctx.fillRect(1, 5, 9, 5);
    ctx.fillStyle = '#6a4420'; ctx.fillRect(4, 6, 3, 4);
  });
  const arrow = (ctx: CanvasRenderingContext2D, up: boolean, fill: string) => {
    for (let r = 0; r < 7; r++) {
      const y = up ? r : 13 - r;
      ctx.fillStyle = '#2a1a10'; ctx.fillRect(6 - r - 1, y, 2 * r + 3, 1);
    }
    for (let r = 0; r < 6; r++) {
      const y = up ? r + 1 : 12 - r;
      ctx.fillStyle = fill; ctx.fillRect(6 - r, y, 2 * r + 1, 1);
    }
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(3, up ? 7 : 0, 7, 7);
    ctx.fillStyle = fill; ctx.fillRect(4, up ? 7 : 1, 5, 6);
  };
  make('ph-mark-many', 13, 14, (ctx) => arrow(ctx, true, '#ffe070'));
  make('ph-mark-few', 13, 14, (ctx) => arrow(ctx, false, '#9fe8ff'));
  make('ph-cell', 26, 24, (ctx) => { ctx.fillStyle = '#5c3a1a'; ctx.fillRect(0, 0, 26, 24); ctx.fillStyle = '#c89a5a'; ctx.fillRect(2, 2, 22, 20); });
}

/**
 * An outline of a texture (§4 "never lost"): a ring of `ring` one pixel wide around its opaque pixels and a
 * see-through `fill`, as `<key>-outline`, made the first time it is asked for (one colour pair per key). Drawn above
 * the props, it shows a character hidden behind a tree or the farmhouse. Works for any single-frame texture, so the
 * character art (T11) can use it too.
 */
export function outlineTexture(scene: Phaser.Scene, key: string, ring = '#ffe14d', fill = 'rgba(255,240,170,0.45)'): string {
  const out = `${key}-outline`;
  const tex = scene.textures;
  if (tex.exists(out)) return out;
  const src = tex.get(key).getSourceImage() as HTMLCanvasElement | HTMLImageElement;
  const w = src.width, h = src.height;
  const t = tex.createCanvas(out, w + 2, h + 2);
  if (!t) return key;
  const ctx = t.context;
  ctx.drawImage(src, 1, 1);
  const data = ctx.getImageData(0, 0, w + 2, h + 2).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w + 2 && y < h + 2 && data[(y * (w + 2) + x) * 4 + 3] > 40;
  ctx.clearRect(0, 0, w + 2, h + 2);
  for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 2; x++) {
    if (solid(x, y)) { ctx.fillStyle = fill; ctx.fillRect(x, y, 1, 1); continue; }
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => solid(x + dx, y + dy))) { ctx.fillStyle = ring; ctx.fillRect(x, y, 1, 1); }
  }
  t.refresh();
  return out;
}

/**
 * The iPad's on-screen controls as placeholders (task T09; the UI art replaces them in T12). Pictures only (§5):
 * ph-wheel (the direction wheel: four quarters with an arrow each, r = 34), ph-wheel-<up|down|left|right> (a lit
 * quarter), ph-btn-big / ph-btn-small and their -down variants (the round buttons, r = 22 and 13), ph-pic-release (a
 * hen hopping out of the sack), ph-pause, and ph-tap (where a tap-to-move run is going, on the ground).
 */
export const WHEEL_R = 34;
export function makeTouchTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  if (tex.exists('ph-wheel')) return;
  const make = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const t = tex.createCanvas(key, w, h);
    if (!t) return;
    draw(t.context);
    t.refresh();
  };
  const R = WHEEL_R, S = 2 * R + 1;
  /** Paint every pixel of a disc of radius r around (c, c) with color(dx, dy), or skip it when that gives null. */
  const disc = (ctx: CanvasRenderingContext2D, c: number, r: number, color: (dx: number, dy: number, d: number) => string | null) => {
    for (let y = 0; y < 2 * c + 1; y++) for (let x = 0; x < 2 * c + 1; x++) {
      const dx = x - c, dy = y - c, d = Math.hypot(dx, dy);
      if (d > r + 0.5) continue;
      const col = color(dx, dy, d);
      if (col) { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); }
    }
  };
  const quarter = (dx: number, dy: number): 'up' | 'down' | 'left' | 'right' => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  make('ph-wheel', S, S, (ctx) => {
    disc(ctx, R, R, (dx, dy, d) => {
      if (d > R - 1.5) return '#2a1a10';
      if (d < 6) return d > 4.5 ? '#2a1a10' : 'rgba(251,241,224,0.75)';
      if (Math.abs(Math.abs(dx) - Math.abs(dy)) < 1) return 'rgba(42,26,16,0.7)'; // the lines between quarters
      return 'rgba(251,241,224,0.45)';
    });
    // An arrow in each quarter.
    ctx.fillStyle = '#2a1a10';
    for (let i = 0; i < 6; i++) {
      const w = 2 * i + 1, o = R - 26 + i;
      ctx.fillRect(R - (w - 1) / 2, o, w, 1); // up
      ctx.fillRect(R - (w - 1) / 2, 2 * R - o, w, 1); // down
      ctx.fillRect(o, R - (w - 1) / 2, 1, w); // left
      ctx.fillRect(2 * R - o, R - (w - 1) / 2, 1, w); // right
    }
  });
  for (const dir of ['up', 'down', 'left', 'right'] as const) {
    make(`ph-wheel-${dir}`, S, S, (ctx) => disc(ctx, R, R - 1.5, (dx, dy, d) => (d >= 6 && quarter(dx, dy) === dir ? 'rgba(255,210,58,0.55)' : null)));
  }
  for (const [key, r] of [['ph-btn-big', 22], ['ph-btn-small', 13]] as const) {
    make(key, 2 * r + 1, 2 * r + 1, (ctx) => disc(ctx, r, r, (_x, _y, d) => (d > r - 1.5 ? '#2a1a10' : 'rgba(251,241,224,0.7)')));
    make(`${key}-down`, 2 * r + 1, 2 * r + 1, (ctx) => disc(ctx, r, r, (_x, _y, d) => (d > r - 1.5 ? '#2a1a10' : 'rgba(255,210,58,0.9)')));
  }
  // A hen hopping out of the sack, with an arrow out (release one hen, §3.4.5).
  make('ph-pic-release', 18, 16, (ctx) => {
    ellipse(ctx, 6, 11, 6, 5, '#5c3a1a'); ellipse(ctx, 6, 11, 5, 4, '#a8743c');
    ctx.fillStyle = '#5c3a1a'; ctx.fillRect(5, 5, 3, 2);
    const c = ACTOR_COLORS;
    ellipse(ctx, 13, 5, 4, 3, c.henShade); ellipse(ctx, 13, 5, 3, 2, c.hen);
    ellipse(ctx, 15, 3, 2, 2, c.hen);
    ctx.fillStyle = c.comb; ctx.fillRect(14, 0, 2, 1);
    ctx.fillStyle = c.beak; ctx.fillRect(17, 3, 1, 1);
    ctx.fillStyle = c.eye; ctx.fillRect(15, 2, 1, 1);
  });
  make('ph-pause', 23, 23, (ctx) => {
    disc(ctx, 11, 11, (_x, _y, d) => (d > 9.5 ? '#2a1a10' : 'rgba(251,241,224,0.7)'));
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(7, 6, 3, 11); ctx.fillRect(13, 6, 3, 11);
  });
  // A ring on the ground where the fox runs to.
  make('ph-tap', TILE_W, TILE_H, (ctx) => {
    diamond(ctx, 0, 'rgba(255,255,255,0.85)');
    for (let r = 2; r < TILE_H - 2; r++) {
      const hw = rowHalf(r) - 4;
      if (hw > 0) ctx.clearRect(TILE_W / 2 - hw, r, 2 * hw, 1);
    }
  });
}
