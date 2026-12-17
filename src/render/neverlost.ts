/**
 * "Never lost" (PRD §4, task T08) as plain functions of the picture, with no Phaser so they can be unit-tested:
 * which free hens get an icon at the screen edge and where it sits, when the house icon shows, and when the fox (or
 * a hen near it) is hidden behind something and needs an outline. Screen values are world pixels (src/render/iso.ts)
 * unless they say "view" (pixels of the picture, 0..viewW, 0..viewH).
 */
import { POINTER_DIRS } from '../assets/spec.ts';
import { T } from '../sim/tuning.ts';
import type { FarmMap, Tile } from '../sim/map.ts';
import { toGround, toScreen, type Point } from './iso.ts';

/** A rectangle in view pixels. */
export interface Rect { x: number; y: number; w: number; h: number }

/** The visible part of the world: top-left in world pixels and the picture's size. */
export interface View { x: number; y: number; w: number; h: number }

/** Edge icons keep this far from the picture's edge (view pixels): their centre, so a 14 px badge fits. */
export const EDGE_INSET = 10;
/** A thing counts as on screen when the middle of its body (this far above its feet) is inside the picture. */
const BODY_LIFT = 5;

/** Is a ground point's body on screen? */
export function onScreen(view: View, gx: number, gy: number, margin = 0): boolean {
  const p = toScreen(gx, gy);
  const x = p.x - view.x, y = p.y - BODY_LIFT - view.y;
  return x >= -margin && y >= -margin && x < view.w + margin && y < view.h + margin;
}

/** The rectangle edge icons run along (view pixels). */
const innerRect = (view: View) => ({ l: EDGE_INSET, t: EDGE_INSET, r: view.w - EDGE_INSET, b: view.h - EDGE_INSET });

/** Where the ray from `from` toward `to` (view pixels) leaves the inset rectangle; `from` is moved inside first. */
export function edgePoint(view: View, from: Point, to: Point): Point {
  const { l, t, r, b } = innerRect(view);
  const fx = Math.max(l, Math.min(r, from.x)), fy = Math.max(t, Math.min(b, from.y));
  const dx = to.x - fx, dy = to.y - fy;
  let k = Infinity;
  if (dx > 1e-9) k = Math.min(k, (r - fx) / dx);
  if (dx < -1e-9) k = Math.min(k, (l - fx) / dx);
  if (dy > 1e-9) k = Math.min(k, (b - fy) / dy);
  if (dy < -1e-9) k = Math.min(k, (t - fy) / dy);
  if (!Number.isFinite(k)) return { x: fx, y: fy };
  return { x: fx + dx * k, y: fy + dy * k };
}

/** Distance along the inset rectangle's edge, clockwise from its top-left corner, and back. */
function perimeter(view: View) {
  const { l, t, r, b } = innerRect(view);
  const w = r - l, h = b - t, total = 2 * (w + h);
  const toT = (p: Point) => {
    const d = [Math.abs(p.y - t), Math.abs(p.x - r), Math.abs(p.y - b), Math.abs(p.x - l)];
    const side = d.indexOf(Math.min(...d));
    return side === 0 ? p.x - l : side === 1 ? w + (p.y - t) : side === 2 ? w + h + (r - p.x) : 2 * w + h + (b - p.y);
  };
  const toP = (s: number): Point => {
    s = ((s % total) + total) % total;
    if (s < w) return { x: l + s, y: t };
    if (s < w + h) return { x: r, y: t + s - w };
    if (s < 2 * w + h) return { x: r - (s - w - h), y: b };
    return { x: l, y: b - (s - 2 * w - h) };
  };
  return { total, toT, toP };
}

const hits = (p: Point, r: number, boxes: readonly Rect[]) => boxes.some((q) => p.x + r > q.x && p.x - r < q.x + q.w && p.y + r > q.y && p.y - r < q.y + q.h);

/**
 * Slide a point on the edge along it until a badge of radius `r` there overlaps none of `avoid` (the HUD and the
 * touch controls), and none of the badges already `placed`. The nearest free spot wins; if there is none, it stays.
 */
export function slideClear(view: View, p: Point, r: number, avoid: readonly Rect[], placed: readonly Point[] = []): Point {
  const boxes = [...avoid, ...placed.map((q) => ({ x: q.x - r, y: q.y - r, w: 2 * r, h: 2 * r }))];
  if (!hits(p, r, boxes)) return p;
  const { total, toT, toP } = perimeter(view);
  const t0 = toT(p);
  for (let d = 2; d < total / 2; d += 2) {
    for (const s of [t0 + d, t0 - d]) { const q = toP(s); if (!hits(q, r, boxes)) return q; }
  }
  return p;
}

export interface EdgeIcon {
  /** The hen's id (edge hens), or -1 for the house. */
  id: number;
  /** The badge's centre in view pixels. */
  x: number;
  y: number;
  /** Direction from the badge to the thing, radians (0 = right, clockwise on screen). */
  angle: number;
}

/** Badge radius in view pixels, for overlap checks. */
export const EDGE_R = 8;

/**
 * Edge icons for the free hens off screen (§4): the `T.edgeHens` nearest to the fox (ground distance), each on the
 * picture's edge where the line from the fox to the hen leaves it. Hens on screen get none.
 */
export function edgeHens(view: View, fox: Point, hens: readonly { id: number; x: number; y: number }[], avoid: readonly Rect[] = []): EdgeIcon[] {
  const off = hens.filter((h) => !onScreen(view, h.x, h.y))
    .map((h) => ({ h, d: Math.hypot(h.x - fox.x, h.y - fox.y) }))
    .sort((a, b) => a.d - b.d || a.h.id - b.h.id)
    .slice(0, T.edgeHens);
  const placed: Point[] = [];
  return off.map(({ h }) => {
    const icon = pointAt(view, fox, h, avoid, placed);
    placed.push(icon);
    return { id: h.id, ...icon };
  });
}

/** The house icon (§4): only while the sack holds a hen and the farm (its gate spot) is off screen. */
export function houseIcon(view: View, fox: Point, sack: number, farm: Point, avoid: readonly Rect[] = []): EdgeIcon | null {
  if (sack <= 0 || onScreen(view, farm.x, farm.y)) return null;
  return { id: -1, ...pointAt(view, fox, farm, avoid, []) };
}

function pointAt(view: View, fox: Point, target: Point, avoid: readonly Rect[], placed: readonly Point[]) {
  const f = toScreen(fox.x, fox.y), t = toScreen(target.x, target.y);
  const from = { x: f.x - view.x, y: f.y - BODY_LIFT - view.y }, to = { x: t.x - view.x, y: t.y - BODY_LIFT - view.y };
  const p = slideClear(view, edgePoint(view, from, to), EDGE_R, avoid, placed);
  return { x: Math.round(p.x), y: Math.round(p.y), angle: Math.atan2(to.y - p.y, to.x - p.x) };
}

// ------------------------------------------------------------------ outlines (§4)

/**
 * Does a prop drawn in front of the ground point (x, y) cover the screen point `lift` pixels above it? A prop is the
 * tile's diamond swept up by its height (`heightOf`, 0 for no prop), and it is in front when its tile's centre is
 * further down the screen (depth key, src/render/iso.ts) than the point.
 */
export function coveredAt(map: FarmMap, x: number, y: number, lift: number, heightOf: (t: Tile) => number): boolean {
  const s = toScreen(x, y);
  const g = toGround(s.x, s.y - lift);
  const depth = x + y;
  for (let ty = Math.floor(g.y) - 1; ty <= Math.floor(g.y) + 3; ty++) {
    for (let tx = Math.floor(g.x) - 1; tx <= Math.floor(g.x) + 3; tx++) {
      const tile = map.tiles[ty]?.[tx];
      if (!tile) continue;
      const h = heightOf(tile);
      if (h <= 0 || tx + ty + 1 <= depth) continue;
      // Shifting the point down the screen by s ∈ [0, h] moves it by s/16 tiles along (1, 1) on the ground.
      const lo = Math.max(0, tx - g.x, ty - g.y), hi = Math.min(h / 16, tx + 1 - g.x, ty + 1 - g.y);
      if (lo < hi) return true;
    }
  }
  return false;
}

/** The fox's or a hen's body is hidden when the middle of its body is covered (it then shows as an outline, §4). */
export const hiddenBehind = (map: FarmMap, x: number, y: number, bodyLift: number, heightOf: (t: Tile) => number) => coveredAt(map, x, y, bodyLift, heightOf);

/** The edge pointer's variant for an angle on the screen (radians, 0 = right, clockwise): 8 drawn directions. */
export function pointerVariant(kind: 'hen' | 'house', angle: number): string {
  const i = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  return `${kind}-${POINTER_DIRS[i]}`;
}
