/**
 * Placeholder shapes for the scenery (milestone M1 ships with them, docs/tasks/README.md): pixel-exact 2:1 diamonds
 * and upright boxes drawn into canvas textures, so edges stay crisp at every scale. The generated art replaces them
 * (T10) and they stay as its fallback when the sheets are missing. The characters (D50) and the UI (D55) have no
 * placeholders: they need the generated sheets.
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
