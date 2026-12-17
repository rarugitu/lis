/**
 * The hens (PRD §3.3 and its diagram): peck, alert, flee, tired, hide, and released, plus keeping `hens_free` of
 * them on the map. A fleeing hen always tires, so every hen can be caught. Hens are circles that never overlap each
 * other, the fox or the farmer, and never leave walkable ground (they move with `moveCircle`, with the others as
 * solids). Wandering and fleeing follow Żaba's critters.
 */
import { T, TICK_HZ } from './tuning.ts';
import { circleBlocked, clearance, dist, facingOf, moveCircle, stepOk, type Circle, type Vec } from './geom.ts';
import { isCover, type FarmMap, type TilePos } from './map.ts';
import type { Random } from './rng.ts';
import type { Fox, Hen, HenState, WorldEvent } from './types.ts';

/** What the hens need from the world. */
export interface HenWorld {
  readonly map: FarmMap;
  readonly rnd: Random;
  readonly fox: Fox;
  hens: Hen[];
  emit(e: WorldEvent): void;
  /** Other solid circles the hens walk around (the farmer). */
  staticSolids(): Circle[];
}

/** A hen's top speed in tiles per tick: `hen_flee_speed` of the fox's empty-sack speed (§3.3.2). */
export const henMaxStep = (T.hen_flee_speed * T.fox_speed) / TICK_HZ;
const walkStep = T.henWalkSpeed / TICK_HZ;

export function newHen(id: number, x: number, y: number, state: HenState = 'peck'): Hen {
  return { id, x, y, dirX: Math.SQRT1_2, dirY: Math.SQRT1_2, facing: 'S', vx: 0, vy: 0, state, stateT: 0, goal: null, wait: 0, headX: 0, headY: 0, zig: 0, willHide: false, cover: null, calm: 0 };
}

export function setHenState(h: Hen, state: HenState) {
  h.state = state;
  h.stateT = 0;
  h.goal = null;
  if (state !== 'hide') h.cover = null;
  h.calm = 0;
}

/** Can a hen stand here (walkable, not overlapping blocking tiles)? */
export const henFits = (map: FarmMap, x: number, y: number) => !circleBlocked(map, x, y, T.henRadius);

/** Solid circles around hen `h`: the other hens nearby, the fox and the farmer. */
function solidsFor(w: HenWorld, h: Hen): Circle[] {
  const out: Circle[] = [];
  for (const o of w.hens) if (o !== h && Math.abs(o.x - h.x) < 1.5 && Math.abs(o.y - h.y) < 1.5) out.push({ x: o.x, y: o.y, r: T.henRadius });
  out.push({ x: w.fox.x, y: w.fox.y, r: T.foxRadius });
  out.push(...w.staticSolids());
  return out;
}

/** Move a hen by up to `step` tiles along (dx, dy) (unit length), sliding around everything; never faster than its cap. */
function walk(w: HenWorld, h: Hen, dx: number, dy: number, step: number) {
  const solids = solidsFor(w, h);
  const p = moveCircle(w.map, h.x, h.y, dx * step, dy * step, T.henRadius, solids);
  let mx = p.x - h.x, my = p.y - h.y;
  const len = Math.hypot(mx, my);
  if (len > step) { mx *= step / len; my *= step / len; }
  const nx = h.x + mx, ny = h.y + my;
  if (len > step && !stepOk(w.map, h, { x: nx, y: ny }, T.henRadius, solids)) return;
  h.vx = mx; h.vy = my;
  h.x = nx; h.y = ny;
  if (len > 1e-6) face(h, dx, dy);
}

function face(h: Hen, dx: number, dy: number) {
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return;
  h.dirX = dx / len; h.dirY = dy / len;
  h.facing = facingOf(h.dirX, h.dirY);
}

/** One tick for every hen, then top up the flock. */
export function stepHens(w: HenWorld) {
  for (const h of w.hens) stepHen(w, h);
}

function stepHen(w: HenWorld, h: Hen) {
  h.stateT++;
  h.vx = 0; h.vy = 0;
  const fd = dist(h.x, h.y, w.fox.x, w.fox.y);
  const near = fd < T.hen_alert_radius;
  switch (h.state) {
    case 'peck':
      if (near) { setHenState(h, 'alert'); face(h, w.fox.x - h.x, w.fox.y - h.y); w.emit({ type: 'alert', henId: h.id }); break; }
      peck(w, h);
      break;
    case 'alert':
      if (h.stateT >= T.henAlertTicks) henFlee(w, h, 'flee');
      break;
    case 'flee':
      if (h.stateT >= T.hen_flee_time) { setHenState(h, 'tired'); break; }
      flee(w, h, true);
      break;
    case 'released':
      if (h.stateT >= T.henReleasedTicks) { setHenState(h, 'peck'); h.wait = w.rnd.int(T.henPeckMin, T.henPeckMax); break; }
      flee(w, h, false);
      break;
    case 'tired':
      if (h.stateT >= T.hen_tired_time) { setHenState(h, 'peck'); h.wait = w.rnd.int(T.henPeckMin, T.henPeckMax); }
      break;
    case 'hide':
      h.calm = near ? 0 : h.calm + 1;
      if (h.calm >= T.henHideCalmTicks) { setHenState(h, 'peck'); h.wait = w.rnd.int(T.henPeckMin, T.henPeckMax); }
      break;
  }
}

/** Peck: stand and peck for a while, then walk to a spot nearby (§3.3.2). */
function peck(w: HenWorld, h: Hen) {
  if (!h.goal) {
    if (h.wait-- > 0) return;
    h.goal = wanderGoal(w, h);
    if (!h.goal) { h.wait = w.rnd.int(T.henPeckMin, T.henPeckMax); return; }
  }
  const dx = h.goal.x - h.x, dy = h.goal.y - h.y, d = Math.hypot(dx, dy);
  const x0 = h.x, y0 = h.y;
  if (d > 1e-6) walk(w, h, dx / d, dy / d, Math.min(walkStep, d));
  // Arrived, or bumped into something: peck here.
  if (d < walkStep || Math.hypot(h.x - x0, h.y - y0) < walkStep * 0.3) { h.goal = null; h.wait = w.rnd.int(T.henPeckMin, T.henPeckMax); }
}

/** A spot within `henWanderRange` the hen can walk to in a straight line, or null. */
function wanderGoal(w: HenWorld, h: Hen): Vec | null {
  for (let i = 0; i < 8; i++) {
    const a = w.rnd.range(0, Math.PI * 2), r = w.rnd.range(0.6, T.henWanderRange);
    const dx = Math.cos(a), dy = Math.sin(a);
    if (clearance(w.map, h.x, h.y, dx, dy, T.henRadius, r, 0.2) >= r - 0.2) return { x: h.x + dx * r, y: h.y + dy * r };
  }
  return null;
}

/** Start fleeing: an alerted hen, a hen that bounced off a full sack, or one let out of the sack. */
export function henFlee(w: HenWorld, h: Hen, state: 'flee' | 'released') {
  setHenState(h, state);
  h.zig = w.rnd.range(0, Math.PI * 2);
  h.willHide = state === 'flee' && w.rnd.chance(T.henHideChance);
  steer(w, h);
}

/**
 * Flee: zigzag away from the fox at `hen_flee_speed`, choosing among 16 headings the one that goes most "away"
 * while keeping open ground ahead, so a hen runs along a wall rather than into a corner (§3.3.2). A fleeing hen
 * that passes close to cover may duck in (§3.3.3).
 */
function flee(w: HenWorld, h: Hen, canHide: boolean) {
  if (canHide && h.willHide && !h.cover) h.cover = coverNear(w, h);
  if (h.cover) {
    const cx = h.cover.x + 0.5, cy = h.cover.y + 0.5;
    const dx = cx - h.x, dy = cy - h.y, d = Math.hypot(dx, dy);
    const x0 = h.x, y0 = h.y;
    if (d > 1e-6) walk(w, h, dx / d, dy / d, Math.min(henMaxStep, d));
    if (Math.hypot(h.x - cx, h.y - cy) < 0.05) {
      const cover = h.cover;
      setHenState(h, 'hide');
      h.cover = cover;
      w.emit({ type: 'hide', henId: h.id, x: h.x, y: h.y });
      return;
    }
    if (Math.hypot(h.x - x0, h.y - y0) < henMaxStep * 0.2) h.cover = null; // blocked: run on instead
    else return;
  }
  if (h.stateT % T.henSteerTicks === 1) steer(w, h);
  walk(w, h, h.headX, h.headY, henMaxStep);
}

function steer(w: HenWorld, h: Hen) {
  let ax = h.x - w.fox.x, ay = h.y - w.fox.y;
  const al = Math.hypot(ax, ay);
  if (al < 1e-6) { const a = w.rnd.range(0, Math.PI * 2); ax = Math.cos(a); ay = Math.sin(a); } else { ax /= al; ay /= al; }
  const swing = (T.henZigzagDeg * Math.PI / 180) * Math.sin((2 * Math.PI * h.stateT) / T.henZigzagPeriod + h.zig);
  const c = Math.cos(swing), s = Math.sin(swing);
  const wx = ax * c - ay * s, wy = ax * s + ay * c;
  let best = -Infinity;
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8, dx = Math.cos(a), dy = Math.sin(a);
    const clear = clearance(w.map, h.x, h.y, dx, dy, T.henRadius, T.henLookAhead);
    // Open ground ahead counts for more than "straight away": a wall ahead turns the hen along it early.
    const open = clear / T.henLookAhead;
    const score = dx * wx + dy * wy + 2 * open * open - (clear < 0.75 ? 4 : 0);
    if (score > best) { best = score; h.headX = dx; h.headY = dy; }
  }
}

/** A free cover tile within `henHideReach` of the hen, nearest first; no other hen hides there or runs to it. */
function coverNear(w: HenWorld, h: Hen): TilePos | null {
  let best: TilePos | null = null, bestD = Infinity;
  const r = Math.ceil(T.henHideReach);
  for (let ty = Math.floor(h.y) - r; ty <= Math.floor(h.y) + r; ty++) for (let tx = Math.floor(h.x) - r; tx <= Math.floor(h.x) + r; tx++) {
    if (!isCover(w.map, tx, ty) || !henFits(w.map, tx + 0.5, ty + 0.5)) continue;
    const d = dist(h.x, h.y, tx + 0.5, ty + 0.5);
    if (d > T.henHideReach || d >= bestD) continue;
    if (w.hens.some((o) => o !== h && (o.cover?.x === tx && o.cover?.y === ty || dist(o.x, o.y, tx + 0.5, ty + 0.5) < 2 * T.henRadius + 0.05))) continue;
    if (dist(w.fox.x, w.fox.y, tx + 0.5, ty + 0.5) < T.foxRadius + T.henRadius + 0.1) continue;
    best = { x: tx, y: ty }; bestD = d;
  }
  return best;
}

/** Is there room for a new hen at (x, y)? Walkable, and clear of the fox, the other hens and the farmer. */
export function henSpotFree(w: HenWorld, x: number, y: number): boolean {
  if (!henFits(w.map, x, y)) return false;
  if (dist(x, y, w.fox.x, w.fox.y) < T.foxRadius + T.henRadius + 0.02) return false;
  if (w.hens.some((o) => dist(x, y, o.x, o.y) < 2 * T.henRadius + 0.02)) return false;
  return !w.staticSolids().some((c) => dist(x, y, c.x, c.y) < c.r + T.henRadius + 0.02);
}

/**
 * Pick a hen entry tile for a new hen (§3.3.1, D16): a hen spawn tile at least `henEntryMinFoxDistance` from the
 * fox, with room. Null when none has room right now.
 */
export function pickEntry(w: HenWorld): Vec | null {
  const ok = w.map.spots.henSpawns.filter((t) => dist(t.x + 0.5, t.y + 0.5, w.fox.x, w.fox.y) >= T.henEntryMinFoxDistance && henSpotFree(w, t.x + 0.5, t.y + 0.5));
  if (!ok.length) return null;
  const t = w.rnd.pick(ok);
  return { x: t.x + 0.5, y: t.y + 0.5 };
}

/** Spots for the first flock: open grass away from the fox, spread out. */
export function startSpots(w: HenWorld, n: number): Vec[] {
  const tiles: TilePos[] = [];
  for (let y = 0; y < w.map.rows; y++) for (let x = 0; x < w.map.cols; x++) {
    const t = w.map.tiles[y][x];
    if (t.blocked || t.cover || t.ground !== 'grass') continue;
    if (dist(x + 0.5, y + 0.5, w.fox.x, w.fox.y) < T.henStartMinFoxDistance) continue;
    tiles.push({ x, y });
  }
  const out: Vec[] = [];
  for (let tries = 0; out.length < n && tries < n * 50 && tiles.length; tries++) {
    const t = w.rnd.pick(tiles);
    const p = { x: t.x + w.rnd.range(0.3, 0.7), y: t.y + w.rnd.range(0.3, 0.7) };
    if (out.some((o) => dist(o.x, o.y, p.x, p.y) < 1.5) || !henFits(w.map, p.x, p.y)) continue;
    out.push(p);
  }
  return out;
}
