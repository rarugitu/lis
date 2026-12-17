/**
 * The 2:1 isometric projection (PRD §4, §7 "Isometric model"). The simulation works on the flat ground grid
 * (x, y in tiles, height z in tiles); only the renderer projects it to the screen.
 *
 * Ground x runs down-right on the screen, ground y down-left; tile (0, 0)'s top corner is the screen origin.
 * A ground tile is a 32×16 px diamond. One tile of height lifts a sprite 16 px up the screen.
 */

export const TILE_W = 32;
export const TILE_H = 16;
const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;
/** Screen pixels per tile of height (z). */
export const Z_PX = 16;

export interface Point { x: number; y: number }

/** Ground position (tiles) and height (tiles) → screen pixel in world space. */
export function toScreen(x: number, y: number, z = 0): Point {
  return { x: (x - y) * HALF_W, y: (x + y) * HALF_H - z * Z_PX };
}

/** Screen pixel in world space → ground position (tiles), on the ground (z = 0). Used by tap-to-move (task T09). */
export function toGround(sx: number, sy: number): Point {
  return { x: sy / TILE_H + sx / TILE_W, y: sy / TILE_H - sx / TILE_W };
}

/**
 * Depth key: things further down the screen draw in front. On the 2:1 grid "further down" is a larger x + y, and
 * height doesn't change it (a pouncing fox stays in front of what it is in front of on the ground).
 * Use the ground point an object stands on: a sprite's feet, or the centre of a one-tile prop.
 */
export function depthKey(x: number, y: number): number {
  return x + y;
}

/** The map's bounding rectangle on the screen, in world pixels. */
export interface Bounds { left: number; top: number; right: number; bottom: number }

export function mapBounds(cols: number, rows: number): Bounds {
  return { left: -rows * HALF_W, top: 0, right: cols * HALF_W, bottom: (cols + rows) * HALF_H };
}
