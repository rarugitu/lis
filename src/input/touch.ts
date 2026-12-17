/**
 * On-screen controls for the iPad (PRD §5, D8, task T09), ported from Żaba: where they are and what a finger on
 * them means. A direction wheel under the left thumb, a big pounce button (also "give") and two small buttons
 * (release one hen, look in the sack) under the right one, and pause at the top right. No drawing here
 * (src/render/touch.ts); everything is in picture pixels. No Phaser (CLAUDE.md).
 */
import type { Btn } from './profiles.ts';

export type Dir = 'up' | 'down' | 'left' | 'right';
/** The buttons, named like the controller's: pounce ✕ (south), release □ (west), sack △ (north). */
export type TouchBtn = 'south' | 'west' | 'north';

/** iPadOS Safari says it is a Mac; only the touch screen gives it away (Macs have none). */
export function isIPad(nav: { userAgent: string; maxTouchPoints?: number }): boolean {
  return /iPad/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/** What `isTablet` looks at; the game passes the real browser in `tabletEnv`. */
export interface TabletEnv {
  userAgent: string;
  maxTouchPoints?: number;
  /** The main pointer is a finger and nothing hovers: `(pointer: coarse) and (hover: none)`. */
  fingerFirst: boolean;
  /** The screen's size in CSS pixels (the whole screen, not the window, so split screen doesn't change it). */
  screenW: number;
  screenH: number;
}

/** A tablet from a shorter side of 600 CSS px; phones (not in v1, §7) are narrower. */
export const TABLET_MIN_SIDE = 600;

/**
 * A tablet held by fingers: an iPad, or another touch-first device with a tablet-sized screen (task T09). Laptops
 * with touch screens don't count (their main pointer is the trackpad), and neither do phones.
 */
export function isTablet(env: TabletEnv): boolean {
  // Size first: an iPhone asking for the desktop site says it is a Mac with a touch screen, just like an iPad does.
  if (Math.min(env.screenW, env.screenH) < TABLET_MIN_SIDE || (env.maxTouchPoints ?? 0) === 0) return false;
  return isIPad(env) || env.fingerFirst;
}

/** The current browser, for `isTablet`. */
export function tabletEnv(): TabletEnv {
  return {
    userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints,
    fingerFirst: typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (hover: none)').matches,
    screenW: screen.width, screenH: screen.height,
  };
}

export interface Circle { x: number; y: number; r: number }

export interface TouchLayout {
  wheel: Circle;
  /** The big pounce button first, then release and the sack. */
  buttons: (Circle & { btn: TouchBtn })[];
  pause: Circle;
}

/** Edges of the screen to keep clear, in game pixels. */
export interface Insets { top: number; right: number; bottom: number; left: number }

/**
 * The screen's safe area in game pixels (task T16): on an iPad added to the Home Screen the picture runs under the
 * status bar and the home indicator (`viewport-fit=cover`), so the controls move in by these. The platform measures
 * them (`Platform.fit`); all zero in a browser tab and on a desktop.
 */
export const safeArea: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** CSS safe-area insets (`env(safe-area-inset-*)`) in game pixels, rounded up: `k` is CSS pixels per game pixel. */
export function insetsToGame(css: Insets, k: number): Insets {
  const g = (v: number) => (Number.isFinite(v) && v > 0 && k > 0 ? Math.ceil(v / k - 1e-6) : 0);
  return { top: g(css.top), right: g(css.right), bottom: g(css.bottom), left: g(css.left) };
}

/**
 * The wheel under the left thumb, the pounce button under the right one with the two small buttons within reach
 * of it (release to its left, the sack above it), pause out of the way at the top right (§5). All of them inside the
 * safe area (`safe`, task T16).
 */
export function touchLayout(viewW: number, viewH: number, safe: Insets = safeArea): TouchLayout {
  const right = viewW - safe.right, bottom = viewH - safe.bottom;
  const px = right - 46, py = bottom - 44;
  return {
    wheel: { x: safe.left + 46, y: bottom - 46, r: 34 },
    buttons: [
      { btn: 'south', x: px, y: py, r: 22 },
      { btn: 'west', x: px - 46, y: py + 20, r: 13 },
      { btn: 'north', x: px + 16, y: py - 48, r: 13 },
    ],
    pause: { x: right - 17, y: safe.top + 17, r: 11 },
  };
}

/** Which control is at a point? Small fingers miss a little, so each reaches a bit past its edge. */
export function touchTarget(l: TouchLayout, x: number, y: number): 'wheel' | 'pause' | TouchBtn | null {
  const far = (c: { x: number; y: number }) => Math.hypot(x - c.x, y - c.y);
  if (far(l.pause) <= l.pause.r + 5) return 'pause';
  if (far(l.wheel) <= l.wheel.r + 8) return 'wheel';
  // The closest edge wins where the margins overlap (the big button is bigger).
  const near = l.buttons.reduce((a, b) => (far(b) - b.r < far(a) - a.r ? b : a));
  return far(near) <= near.r + 6 ? near.btn : null;
}

/** The controls as rectangles in view pixels (with their margins), for the HUD to keep clear of. */
export function touchRects(l: TouchLayout): { x: number; y: number; w: number; h: number }[] {
  return [l.wheel, l.pause, ...l.buttons].map((c) => ({ x: c.x - c.r - 4, y: c.y - c.r - 4, w: 2 * c.r + 8, h: 2 * c.r + 8 }));
}

/** Around the wheel, clockwise from the right: each quarter's arrow, and both arrows between two quarters. */
const AROUND: Dir[][] = [['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up'], ['up'], ['up', 'right']];
/** Half the angle around a dividing line that counts as both quarters; the middle of a quarter is only its arrow. */
const DIAGONAL = 18;
/** How much further than its edge a direction holds on (degrees). */
const STICKY = 5;

/**
 * The directions under a thumb at (dx, dy) from the wheel's centre: one in the middle of a quarter, two near the
 * line between quarters (the fox runs diagonally). Near the hub, and just past an edge, they stay what they were,
 * so a wobbling thumb doesn't make the fox zigzag.
 */
export function wheelDirs(dx: number, dy: number, prev: Dir[]): Dir[] {
  if (Math.hypot(dx, dy) < 5) return prev;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const off = (i: number) => Math.abs(((angle - i * 45 + 540) % 360) - 180);
  const half = (i: number) => (i % 2 ? DIAGONAL : 45 - DIAGONAL);
  const was = AROUND.findIndex((d) => d.join() === prev.join());
  if (was >= 0 && off(was) <= half(was) + STICKY) return prev;
  return AROUND.find((_, i) => off(i) <= half(i)) ?? prev;
}

/** What the on-screen controls are doing; the input manager reads it like a controller. */
export class TouchPad {
  /** Set once the controls are on the screen. */
  enabled = false;
  private fingers = new Map<number, Btn[]>();
  private taps = new Set<Btn>();

  /** A finger went down on, or slid to, these buttons (two on the line between quarters of the wheel, none on its hub). */
  press(finger: number, btns: Btn[]) {
    const before = this.fingers.get(finger) ?? [];
    for (const b of btns) if (!before.includes(b)) this.taps.add(b);
    this.fingers.set(finger, btns);
  }
  release(finger: number) { this.fingers.delete(finger); }
  clear() { this.fingers.clear(); this.taps.clear(); }

  get held(): Set<Btn> { return new Set([...this.fingers.values()].flat()); }
  /** Buttons tapped since the last call, even if the finger is already gone. */
  takeTaps(): Set<Btn> { const t = this.taps; this.taps = new Set(); return t; }
}

/** The wheel's picture for the held directions: opposite quarters cancel out, as they do for the fox. */
export function wheelVariant(held: ReadonlySet<string>): string {
  const v = held.has('up') && !held.has('down') ? 'up' : held.has('down') && !held.has('up') ? 'down' : '';
  const h = held.has('left') && !held.has('right') ? 'left' : held.has('right') && !held.has('left') ? 'right' : '';
  return [v, h].filter(Boolean).join('-') || 'none';
}
