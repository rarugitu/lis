/**
 * Which animation each character plays (T11, PRD §3.2–§3.6, Appendix B.5): pure functions of the sim's state, so
 * a unit test can check that every state maps to an animation that exists. The views (actors.ts, board.ts) turn
 * the answer into a sheet frame with sheets.ts. No Phaser here, and nothing changes the world.
 */
import type { Fox, FoxState, Hen, HenState } from '../sim/types.ts';
import type { Delivery } from '../sim/delivery.ts';
import { T, TICK_HZ } from '../sim/tuning.ts';

/** An animation and how long it has been playing (ms); `frame` forces a frame (the pounce follows its arc). */
export interface AnimPick { anim: string; ms: number; frame?: number }

const msOf = (ticks: number) => (ticks * 1000) / TICK_HZ;

/** A one-off fox animation started by an event (release), with the time it started. */
export interface FoxOneShot { anim: 'release'; at: number }

export interface FoxContext {
  /** Scene time, ms. */
  now: number;
  delivery: Delivery | null;
  /** Ticks the sack view has been open (§3.4.4), or null when it is closed. */
  sackT: number | null;
  evening: boolean;
  oneShot: FoxOneShot | null;
}

/** Ticks of the pounce spent crouching before the fox is drawn in the air. */
const CROUCH_TICKS = 4;
/** The landing frames after a miss, then the head-shake (§3.2.3). */
const LAND_MS = 2 * 83;

export const FOX_STATES: readonly FoxState[] = ['idle', 'run', 'pounce', 'catch', 'shake', 'give'];

export function foxAnim(f: Fox, c: FoxContext): AnimPick {
  if (c.sackT !== null) return { anim: 'look', ms: msOf(c.sackT) };
  if (c.oneShot && c.now - c.oneShot.at < 3 * 83 && (f.state === 'idle' || f.state === 'run')) return { anim: c.oneShot.anim, ms: c.now - c.oneShot.at };
  const t = msOf(f.stateT);
  switch (f.state) {
    case 'idle':
      return { anim: 'idle', ms: c.now };
    case 'run':
      return { anim: 'run', ms: c.now };
    case 'pounce': {
      const p = f.pounce;
      if (!p || p.t < CROUCH_TICKS) return { anim: 'pounce-crouch', ms: msOf(p?.t ?? 0) };
      // Rising, then falling: the frames follow the arc, not the clock.
      return { anim: 'pounce-air', ms: 0, frame: p.t < T.pounceTicks / 2 ? 0 : 1 };
    }
    case 'catch':
      return { anim: 'catch', ms: t };
    case 'shake':
      return t < LAND_MS ? { anim: 'pounce-land', ms: t } : { anim: 'idle', ms: c.now };
    case 'give': {
      const d = c.delivery;
      if (!d || d.phase === 'count' || d.phase === 'back') return { anim: 'give', ms: d ? msOf(d.t) : t };
      if (d.outcome.kind === 'exact') return { anim: 'happy', ms: msOf(d.phaseT) % 800 };
      return { anim: 'oops', ms: msOf(d.phaseT) };
    }
    default:
      return { anim: 'idle', ms: c.now };
  }
}

/** The fox's sack variant for the number of hens in it (§3.4.2): few, many or full; null = no sack. */
export function sackVariant(stage: 0 | 1 | 2 | 3): 'few' | 'many' | 'full' | null {
  return stage === 0 ? null : (['few', 'many', 'full'] as const)[stage - 1];
}

/** The shadow under the fox: smaller the higher it leaps (AT-02). */
export function foxShadow(z: number): 'l' | 'm' | 's' {
  const k = z / T.pounceHeight;
  return k < 0.33 ? 'l' : k < 0.7 ? 'm' : 's';
}

export const HEN_STATES: readonly HenState[] = ['peck', 'alert', 'flee', 'tired', 'hide', 'released'];

/** How long a released hen flaps as it hops out of the sack, ms. */
const HOP_MS = 330;

/** A free hen's animation (§3.3); `now` is scene time in ms. */
export function henAnim(h: Hen, now: number): AnimPick {
  const t = msOf(h.stateT);
  switch (h.state) {
    case 'peck': {
      if (h.goal) return { anim: 'walk', ms: now + h.id * 137 };
      // Standing: a peck now and then, each hen in its own rhythm.
      const cycle = 1400 + (h.id % 5) * 170, k = (now + h.id * 397) % cycle;
      return k < 300 ? { anim: 'peck', ms: k } : { anim: 'idle', ms: now + h.id * 211 };
    }
    case 'alert':
      return { anim: 'flap', ms: t };
    case 'flee':
      return { anim: 'run', ms: now + h.id * 53 };
    case 'released':
      return t < HOP_MS ? { anim: 'flap', ms: t } : { anim: 'run', ms: now + h.id * 53 };
    case 'tired':
      return { anim: 'sit', ms: now + h.id * 131 };
    case 'hide':
      return { anim: 'hide', ms: now + h.id * 173 };
    default:
      return { anim: 'idle', ms: now };
  }
}

/** A farmer's gesture started by an event (a hen counted), with the time it started. */
export interface FarmerContext { now: number; delivery: Delivery | null; evening: boolean; countAt: number | null }

/** The farmer's animation from the delivery's phase (§3.5) and the evening (§3.6.3). */
export function farmerAnim(c: FarmerContext): AnimPick {
  if (c.evening) return { anim: 'wave', ms: c.now };
  const d = c.delivery;
  if (!d) return { anim: 'idle', ms: c.now };
  switch (d.phase) {
    case 'count':
      // Bends for each hen and lifts it to the board; before the first one he waits.
      return c.countAt === null ? { anim: 'idle', ms: c.now } : { anim: 'count', ms: c.now - c.countAt };
    case 'verdict':
      if (d.outcome.kind === 'exact') return { anim: 'cheer', ms: msOf(d.phaseT) % 700 };
      return { anim: d.outcome.kind === 'too-many' ? 'point' : 'shrug', ms: msOf(d.phaseT) };
    case 'back':
      return { anim: 'give-back', ms: msOf(d.phaseT) };
    case 'celebrate':
      return { anim: 'cheer', ms: msOf(d.phaseT) % 700 };
    default:
      return { anim: 'idle', ms: c.now };
  }
}

/**
 * The fox's sack at the farmer's feet during a delivery (§3.5.2): the hens still in it while he counts, empty
 * while he says how it went, full again when they all go back in (D4); null once the hens are in the coop.
 */
export function deliverySackHens(d: Delivery): number | null {
  if (d.phase === 'count') return d.hens - Math.min(d.hens, d.counted);
  if (d.phase === 'back') return d.hens;
  if (d.phase === 'verdict') return 0;
  return null;
}

export { msOf };
