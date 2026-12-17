/**
 * The camera (PRD §4): follows a target smoothly, looks a little ahead in the direction of travel, and never shows
 * past the map's edge. Plain TypeScript (no Phaser) so it can be unit-tested; FarmScene copies `scroll` into
 * Phaser's camera. All values are screen pixels in world space (src/render/iso.ts).
 *
 * D17: the map is a diamond, so the camera keeps inside the diamond's bounding rectangle; the corners of that
 * rectangle outside the diamond show the forest colour.
 */
import type { Bounds, Point } from './iso.ts';

/** How far ahead the camera looks when the target moves, in screen pixels (less vertically: the picture is wide). */
export const LOOK_AHEAD_X = 48;
export const LOOK_AHEAD_Y = 28;
/** Time constants of the smoothing, in seconds: how quickly the camera catches up, and how quickly it turns. */
export const FOLLOW_TAU = 0.12;
export const LOOK_TAU = 0.6;

/**
 * Top-left scroll position for a view of viewW×viewH centred on (cx, cy), kept inside the bounds.
 * If the view is larger than the map in one direction, the map is centred in that direction. Whole pixels.
 */
export function clampScroll(cx: number, cy: number, viewW: number, viewH: number, b: Bounds): Point {
  const axis = (c: number, view: number, lo: number, hi: number) =>
    hi - lo <= view ? Math.round((lo + hi - view) / 2) : Math.round(Math.max(lo, Math.min(hi - view, c - view / 2)));
  return { x: axis(cx, viewW, b.left, b.right), y: axis(cy, viewH, b.top, b.bottom) };
}

export class FollowCamera {
  /** Smoothed centre of the view. */
  cx = 0;
  cy = 0;
  /** Smoothed look-ahead offset. */
  lookX = 0;
  lookY = 0;
  /** Top-left of the view, whole pixels, inside the map. */
  scroll: Point = { x: 0, y: 0 };

  /** Jump straight to a target (no smoothing), e.g. at the start. */
  snap(target: Point, viewW: number, viewH: number, bounds: Bounds) {
    this.lookX = 0; this.lookY = 0;
    this.cx = target.x; this.cy = target.y;
    this.clamp(viewW, viewH, bounds);
  }

  /**
   * Move toward the target. `dir` is the target's direction of travel on the screen (any length; zero when it
   * stands still). Returns the new scroll position.
   */
  update(dtMs: number, target: Point, dir: Point, viewW: number, viewH: number, bounds: Bounds): Point {
    const dt = Math.max(0, dtMs) / 1000;
    const len = Math.hypot(dir.x, dir.y);
    const wantX = len > 1e-6 ? (dir.x / len) * LOOK_AHEAD_X : 0;
    const wantY = len > 1e-6 ? (dir.y / len) * LOOK_AHEAD_Y : 0;
    const kl = 1 - Math.exp(-dt / LOOK_TAU);
    this.lookX += (wantX - this.lookX) * kl;
    this.lookY += (wantY - this.lookY) * kl;
    const kf = 1 - Math.exp(-dt / FOLLOW_TAU);
    this.cx += (target.x + this.lookX - this.cx) * kf;
    this.cy += (target.y + this.lookY - this.cy) * kf;
    return this.clamp(viewW, viewH, bounds);
  }

  /** Keep the centre where the view fits in the map, so turning back at an edge reacts at once. */
  private clamp(viewW: number, viewH: number, b: Bounds): Point {
    const fit = (c: number, view: number, lo: number, hi: number) => (hi - lo <= view ? (lo + hi) / 2 : Math.max(lo + view / 2, Math.min(hi - view / 2, c)));
    this.cx = fit(this.cx, viewW, b.left, b.right);
    this.cy = fit(this.cy, viewH, b.top, b.bottom);
    this.scroll = clampScroll(this.cx, this.cy, viewW, viewH, b);
    return this.scroll;
  }
}
