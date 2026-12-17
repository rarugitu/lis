/**
 * Paths for tap-to-move (PRD §5, D8, task T09): A* on the collision grid with 8 neighbours and no cutting corners
 * past blocking tiles, the nearest reachable tile for a target that can't be reached, and straightening a path where
 * the fox can run straight. Plain TypeScript, no Phaser (CLAUDE.md).
 */
import { circleBlocked, type Circle, type Vec } from './geom.ts';
import { isBlocked, type FarmMap, type TilePos } from './map.ts';

/** Is the tile at (x, y) closed to the path (outside the map counts as closed)? */
export type BlockedFn = (x: number, y: number) => boolean;

/** The map's collision grid, plus any extra closed tiles (the farmer's spot). */
export function blockedFn(map: FarmMap, extra: readonly TilePos[] = []): BlockedFn {
  const closed = new Set(extra.map((t) => t.y * map.cols + t.x));
  return (x, y) => isBlocked(map, x, y) || closed.has(y * map.cols + x);
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** The open tiles a step from (x, y) reaches: diagonals only when both tiles beside the diagonal are open. */
function* steps(blocked: BlockedFn, x: number, y: number) {
  for (const [dx, dy] of NEIGHBOURS) {
    const nx = x + dx, ny = y + dy;
    if (blocked(nx, ny)) continue;
    if (dx && dy && (blocked(x + dx, y) || blocked(x, y + dy))) continue; // no corner cutting
    yield { x: nx, y: ny, cost: dx && dy ? Math.SQRT2 : 1 };
  }
}

/** Every tile reachable on foot from `from` (8 neighbours, no corner cutting), by key y * cols + x. */
export function reachable(cols: number, blocked: BlockedFn, from: TilePos): Set<number> {
  const seen = new Set<number>();
  if (blocked(from.x, from.y)) return seen;
  seen.add(from.y * cols + from.x);
  const q: TilePos[] = [from];
  while (q.length) {
    const t = q.pop()!;
    for (const n of steps(blocked, t.x, t.y)) {
      const k = n.y * cols + n.x;
      if (!seen.has(k)) { seen.add(k); q.push(n); }
    }
  }
  return seen;
}

/** The reachable tile whose centre is nearest to the point `to` (ties: the one nearer to `from`). */
export function nearestReachable(cols: number, blocked: BlockedFn, from: TilePos, to: Vec): TilePos | null {
  let best: TilePos | null = null, bestD = Infinity, bestF = Infinity;
  for (const k of reachable(cols, blocked, from)) {
    const x = k % cols, y = Math.floor(k / cols);
    const d = Math.hypot(x + 0.5 - to.x, y + 0.5 - to.y), f = Math.hypot(x - from.x, y - from.y);
    if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && f < bestF)) { best = { x, y }; bestD = d; bestF = f; }
  }
  return best;
}

/** A small binary heap of tile keys ordered by score. */
class Heap {
  private items: { k: number; f: number }[] = [];
  get size() { return this.items.length; }
  push(k: number, f: number) {
    const a = this.items;
    a.push({ k, f });
    for (let i = a.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]]; i = p;
    }
  }
  pop(): number {
    const a = this.items, top = a[0].k, last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

/**
 * A* from tile `from` to tile `to` (8 neighbours, diagonals cost √2, no corner cutting). Returns the tiles from
 * `from` to `to`, both included, or null when `to` can't be reached.
 */
export function aStar(cols: number, rows: number, blocked: BlockedFn, from: TilePos, to: TilePos): TilePos[] | null {
  if (blocked(from.x, from.y) || blocked(to.x, to.y)) return null;
  const key = (x: number, y: number) => y * cols + x;
  const h = (x: number, y: number) => { const dx = Math.abs(x - to.x), dy = Math.abs(y - to.y); return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy); };
  const g = new Float64Array(cols * rows).fill(Infinity);
  const came = new Int32Array(cols * rows).fill(-1);
  const done = new Uint8Array(cols * rows);
  const open = new Heap();
  const start = key(from.x, from.y), goal = key(to.x, to.y);
  g[start] = 0;
  open.push(start, h(from.x, from.y));
  while (open.size) {
    const k = open.pop();
    if (done[k]) continue;
    done[k] = 1;
    if (k === goal) break;
    const x = k % cols, y = Math.floor(k / cols);
    for (const n of steps(blocked, x, y)) {
      const nk = key(n.x, n.y);
      const ng = g[k] + n.cost;
      if (ng < g[nk] - 1e-9) { g[nk] = ng; came[nk] = k; open.push(nk, ng + h(n.x, n.y)); }
    }
  }
  if (!done[goal]) return null;
  const out: TilePos[] = [];
  for (let k = goal; k !== -1; k = came[k]) out.push({ x: k % cols, y: Math.floor(k / cols) });
  return out.reverse();
}

/**
 * Can a circle of radius `r` go straight from `a` to `b` without touching a blocking tile or a solid circle?
 * Checked in small steps along the line.
 */
export function lineClear(map: FarmMap, blocked: BlockedFn, a: Vec, b: Vec, r: number, solids: readonly Circle[] = []): boolean {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(len / 0.1));
  for (let i = 1; i <= n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n, y = a.y + ((b.y - a.y) * i) / n;
    if (circleBlocked(map, x, y, r)) return false;
    for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (!blocked(tx, ty)) continue;
      const px = Math.max(tx, Math.min(tx + 1, x)), py = Math.max(ty, Math.min(ty + 1, y));
      if (Math.hypot(x - px, y - py) < r) return false;
    }
    for (const c of solids) if (Math.hypot(x - c.x, y - c.y) < r + c.r) return false;
  }
  return true;
}

export interface PlanOptions {
  /** The runner's radius (the fox's), so a straightened path keeps clear of corners. */
  radius: number;
  /** Extra closed tiles for the path (the farmer's spot), and solid circles a straight run must miss (the farmer). */
  closed?: readonly TilePos[];
  solids?: readonly Circle[];
}

/**
 * A path for tap-to-move from the point `from` to the point `to` (§5): waypoints to run through, ending at `to`
 * when it can be reached, else at the centre of the nearest reachable tile. Straightened: a waypoint is skipped when
 * the runner can go straight past it. Empty when already there; null when nothing is reachable at all.
 */
export function planPath(map: FarmMap, from: Vec, to: Vec, opts: PlanOptions): Vec[] | null {
  const blocked = blockedFn(map, opts.closed);
  const solids = opts.solids ?? [];
  let start = { x: Math.floor(from.x), y: Math.floor(from.y) };
  // Pushed against a wall the runner can stand a little inside a closed tile's square: start from the nearest open one.
  if (blocked(start.x, start.y)) {
    const open = NEIGHBOURS.map(([dx, dy]) => ({ x: start.x + dx, y: start.y + dy })).filter((t) => !blocked(t.x, t.y))
      .sort((a, b) => Math.hypot(a.x + 0.5 - from.x, a.y + 0.5 - from.y) - Math.hypot(b.x + 0.5 - from.x, b.y + 0.5 - from.y));
    if (!open.length) return null;
    start = open[0];
  }
  let goal = { x: Math.floor(to.x), y: Math.floor(to.y) };
  let end: Vec = { x: to.x, y: to.y };
  const reach = reachable(map.cols, blocked, start);
  if (!reach.has(goal.y * map.cols + goal.x)) {
    const near = nearestReachable(map.cols, blocked, start, to);
    if (!near) return null;
    goal = near;
    end = { x: near.x + 0.5, y: near.y + 0.5 };
  } else if (!lineClear(map, blocked, end, end, opts.radius, solids)) {
    // The tapped point is too close to a wall or the farmer for the fox to stand on: its tile's centre.
    end = { x: goal.x + 0.5, y: goal.y + 0.5 };
  }
  const tiles = aStar(map.cols, map.rows, blocked, start, goal);
  if (!tiles) return null;
  const pts: Vec[] = tiles.slice(1, -1).map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 }));
  pts.push(end);
  return straighten(map, blocked, from, pts, opts.radius, solids);
}

/** Drop the waypoints the runner can go straight past (string pulling). */
export function straighten(map: FarmMap, blocked: BlockedFn, from: Vec, pts: readonly Vec[], r: number, solids: readonly Circle[] = []): Vec[] {
  const out: Vec[] = [];
  let at = from, i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !lineClear(map, blocked, at, pts[j], r, solids)) j--;
    out.push(pts[j]);
    at = pts[j];
    i = j + 1;
  }
  return out;
}
