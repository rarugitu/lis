/**
 * The fox's rules that don't need the whole world (PRD §3.2): speed with the sack, the pounce's aim assist and its
 * arc. The world (src/sim/world.ts) runs the fox's state machine with them.
 */
import { T, TICK_HZ } from './tuning.ts';
import { facingOf, type Vec } from './geom.ts';
import type { Fox } from './types.ts';

/** Running speed in tiles per second with `hens` in the sack: 2.5% slower per hen, at most 25% (§3.2.4, D5). */
export function foxSpeed(hens: number): number {
  return T.fox_speed * (1 - Math.min(T.sack_slowdown.max, T.sack_slowdown.perHen * Math.max(0, hens)));
}

/** The same in tiles per tick. */
export const foxStep = (hens: number) => foxSpeed(hens) / TICK_HZ;

/**
 * Aim assist (§3.2.2): the nearest of `targets` within `pounce_assist.range` tiles of (x, y) and within
 * ±`pounce_assist.deg` of the facing direction (dirX, dirY, unit length). Null if none.
 */
export function pounceAssistTarget<H extends { x: number; y: number }>(x: number, y: number, dirX: number, dirY: number, targets: readonly H[]): H | null {
  const cos = Math.cos((T.pounce_assist.deg * Math.PI) / 180);
  let best: H | null = null, bestD = Infinity;
  for (const h of targets) {
    const dx = h.x - x, dy = h.y - y, d = Math.hypot(dx, dy);
    if (d > T.pounce_assist.range || d < 1e-6) continue;
    if ((dx * dirX + dy * dirY) / d < cos - 1e-9) continue;
    if (d < bestD) { bestD = d; best = h; }
  }
  return best;
}

/** Height of the pounce arc after `t` of `T.pounceTicks` ticks: a parabola peaking at `T.pounceHeight`. */
export function pounceZ(t: number): number {
  const u = Math.max(0, Math.min(1, t / T.pounceTicks));
  return 4 * T.pounceHeight * u * (1 - u);
}

/**
 * Where the fox should be after `t` ticks of a pounce from `from` that lands at `to`: a straight line at a steady
 * speed, so the landing spot can move (it follows a hen) without the fox jumping.
 */
export function pouncePoint(from: Vec, to: Vec, t: number): Vec {
  const u = Math.max(0, Math.min(1, t / T.pounceTicks));
  return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u };
}

/** Landing spot of a pounce that follows a hen: the hen, but no further than `T.pounceReachMax` from the start. */
export function homingTarget(from: Vec, hen: Vec): Vec {
  const dx = hen.x - from.x, dy = hen.y - from.y, d = Math.hypot(dx, dy);
  if (d <= T.pounceReachMax) return { x: hen.x, y: hen.y };
  return { x: from.x + (dx / d) * T.pounceReachMax, y: from.y + (dy / d) * T.pounceReachMax };
}

export function newFox(x: number, y: number): Fox {
  return { x, y, z: 0, dirX: Math.SQRT1_2, dirY: Math.SQRT1_2, facing: facingOf(1, 1), vx: 0, vy: 0, state: 'idle', stateT: 0, pounce: null, buffered: false, sack: 0, releaseWait: 0 };
}

/** Turn the fox to face a ground direction (any length; zero keeps the old facing). */
export function faceFox(f: Fox, dx: number, dy: number) {
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return;
  f.dirX = dx / len; f.dirY = dy / len;
  f.facing = facingOf(f.dirX, f.dirY);
}

/** The sack's size stage for the art (§3.4.2): 0 = no sack, 1 = 1–4 hens, 2 = 5–8, 3 = 9–12. */
export function sackStage(hens: number): 0 | 1 | 2 | 3 {
  if (hens <= 0) return 0;
  if (hens <= T.sackStages[0]) return 1;
  if (hens <= T.sackStages[1]) return 2;
  return 3;
}
