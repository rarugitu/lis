/**
 * Ground geometry for the simulation: screen-relative directions, the 8 facings, and circles that slide along
 * blocking tiles (PRD §3.2.1, §3.2.5). Plain TypeScript, no Phaser (CLAUDE.md).
 */
import { isBlocked, type FarmMap } from './map.ts';

export interface Vec { x: number; y: number }
export interface Circle { x: number; y: number; r: number }

const R = Math.SQRT1_2;

/**
 * Screen-relative direction (+x right, +y down the screen) → ground direction, keeping its length (§3.2.1).
 * Stick up is up the screen, the ground's (−1, −1) diagonal; stick right is (1, −1). The screen's diagonals map
 * to the ground axes, so diagonal keys run along fences and rows of tiles (D19).
 */
export function screenToGround(mx: number, my: number): Vec {
  return { x: (mx + my) * R, y: (my - mx) * R };
}

/** The inverse of `screenToGround`: a ground direction as a screen-relative one (for tap-to-move, art, camera). */
export function groundToScreen(gx: number, gy: number): Vec {
  return { x: (gx - gy) * R, y: (gx + gy) * R };
}

/** The 8 facings, named after screen directions: N is up the screen, E is right (§3.2.1, art in T11). */
export const FACINGS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Facing = (typeof FACINGS)[number];

/** The facing nearest to a ground direction. A zero direction gives S. */
export function facingOf(gx: number, gy: number): Facing {
  if (Math.abs(gx) < 1e-9 && Math.abs(gy) < 1e-9) return 'S';
  const sv = groundToScreen(gx, gy);
  const a = Math.atan2(sv.x, -sv.y); // 0 = up the screen, clockwise
  return FACINGS[(Math.round(a / (Math.PI / 4)) % 8 + 8) % 8];
}

/** A facing as a ground direction of unit length. */
export function facingDir(f: Facing): Vec {
  const a = FACINGS.indexOf(f) * (Math.PI / 4);
  return screenToGround(Math.sin(a), -Math.cos(a));
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Does a circle overlap a blocking tile (or the outside of the map)? Touching doesn't count. */
export function circleBlocked(map: FarmMap, x: number, y: number, r: number): boolean {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (!isBlocked(map, tx, ty)) continue;
      const px = clamp(x, tx, tx + 1), py = clamp(y, ty, ty + 1);
      if ((x - px) ** 2 + (y - py) ** 2 < r * r - 1e-9) return true;
    }
  }
  return false;
}

/**
 * Push a circle out of the blocking tile it overlaps most (the nearest closest point first, so a flat wall never
 * pushes sideways at a seam between two tiles), then out of solid circles. Returns the new centre.
 */
function pushOut(map: FarmMap, x: number, y: number, r: number, solids: readonly Circle[]): Vec {
  let best: { px: number; py: number; d: number; tx: number; ty: number } | null = null;
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (!isBlocked(map, tx, ty)) continue;
      const px = clamp(x, tx, tx + 1), py = clamp(y, ty, ty + 1);
      const d = Math.hypot(x - px, y - py);
      if (d < r && (!best || d < best.d)) best = { px, py, d, tx, ty };
    }
  }
  if (best && best.d > 1e-9) {
    x = best.px + ((x - best.px) / best.d) * r;
    y = best.py + ((y - best.py) / best.d) * r;
  } else if (best) {
    // The centre is inside the tile: leave by the nearest side.
    const { tx, ty } = best;
    const out = [[tx - r - x, 0], [tx + 1 + r - x, 0], [0, ty - r - y], [0, ty + 1 + r - y]] as const;
    const [ox, oy] = out.reduce((a, b) => (Math.hypot(...b) < Math.hypot(...a) ? b : a));
    x += ox; y += oy;
  }
  for (const c of solids) {
    const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy), min = r + c.r;
    if (d >= min) continue;
    const nx = d > 1e-9 ? dx / d : 1, ny = d > 1e-9 ? dy / d : 0;
    x = c.x + nx * min; y = c.y + ny * min;
  }
  return { x, y };
}

/**
 * Move a circle by (dx, dy) on the ground, sliding along blocking tiles and solid circles instead of stopping dead
 * (§3.2.5). The move is split into steps shorter than half the radius, so nothing is ever tunnelled through. A step
 * never ends overlapping a blocking tile, nor deeper inside a solid circle than it started (a circle that starts
 * inside one is pushed out).
 */
export function moveCircle(map: FarmMap, x: number, y: number, dx: number, dy: number, r: number, solids: readonly Circle[] = []): Vec {
  const len = Math.hypot(dx, dy);
  const n = Math.max(1, Math.ceil(len / (r * 0.5)));
  const sx = dx / n, sy = dy / n;
  let cx = x, cy = y;
  for (let i = 0; i < n; i++) {
    let p: Vec = { x: cx + sx, y: cy + sy };
    for (let k = 0; k < 6; k++) {
      const q = pushOut(map, p.x, p.y, r, solids);
      const moved = q.x !== p.x || q.y !== p.y;
      p = q;
      if (!moved) break;
    }
    const from = { x: cx, y: cy };
    if (!stepOk(map, from, p, r, solids)) {
      // Squeezed between tiles and solids: try each axis alone, else stay.
      const tries = [{ x: cx + sx, y: cy }, { x: cx, y: cy + sy }];
      p = tries.find((t) => stepOk(map, from, t, r, solids)) ?? from;
    }
    cx = p.x; cy = p.y;
  }
  return { x: cx, y: cy };
}

/** A step is fine if it doesn't enter a blocking tile and doesn't go deeper into any solid circle. */
export function stepOk(map: FarmMap, from: Vec, to: Vec, r: number, solids: readonly Circle[]): boolean {
  if (circleBlocked(map, to.x, to.y, r) && !circleBlocked(map, from.x, from.y, r)) return false;
  for (const c of solids) {
    const d = Math.hypot(to.x - c.x, to.y - c.y);
    if (d < r + c.r - 1e-9 && d < Math.hypot(from.x - c.x, from.y - c.y) - 1e-9) return false;
  }
  return true;
}

/** How far a circle can travel in a straight line before it would touch a blocking tile, up to `max`. */
export function clearance(map: FarmMap, x: number, y: number, dx: number, dy: number, r: number, max: number, step = 0.25): number {
  for (let d = step; d <= max + 1e-9; d += step) if (circleBlocked(map, x + dx * d, y + dy * d, r)) return d - step;
  return max;
}
