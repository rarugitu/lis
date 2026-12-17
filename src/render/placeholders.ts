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
  // "!" over an alerted hen (§3.3.2).
  make('ph-alert', 5, 9, (ctx) => {
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(0, 0, 5, 9);
    ctx.fillStyle = '#ffd23a'; ctx.fillRect(1, 1, 3, 4); ctx.fillRect(1, 6, 3, 2);
  });
}
