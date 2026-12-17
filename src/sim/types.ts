/**
 * Types shared by the simulation and the input layer. No Phaser, no DOM (CLAUDE.md).
 */
import type { Facing } from './geom.ts';

/**
 * The player's input for one simulation tick (PRD §5).
 * Movement is screen-relative (stick up = up the screen, §3.2), already dead-zoned, and either zero or of unit
 * length: the fox has one running speed, so only the direction matters. Button fields mean "pressed this tick".
 */
export interface PlayerInput {
  /** Movement direction: +x right, +y down the screen. Length 0 or 1. */
  mx: number;
  my: number;
  /** Pounce; also "give" at the coop gate and "confirm" (✕, L1, R1, L2, R2; Space). */
  pounce: boolean;
  /** Release one hen from the sack (□; E). */
  release: boolean;
  /** Look in the sack, or close it (△; Q). */
  sack: boolean;
  /** Back (○). */
  back: boolean;
  /** Pause (Options; Esc). */
  pause: boolean;
  /** Any button pressed this tick (never the Home button, never a stick). */
  any: boolean;
}

export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({ mx: 0, my: 0, pounce: false, release: false, sack: false, back: false, pause: false, any: false });

// ---------------------------------------------------------------------------------------------------------------
// The world's state (task T04 on). Positions are ground tiles (floats), z is height in tiles, times are ticks.

/**
 * The fox's states (§3.2), for the rules and for the art (T11):
 * idle, run, pounce (in the air), catch (landed on a hen), shake (landed on nothing, 0.3 s), give (handing over the
 * sack and watching the farmer count, T07).
 */
export type FoxState = 'idle' | 'run' | 'pounce' | 'catch' | 'shake' | 'give';

export interface Pounce {
  fromX: number; fromY: number;
  /** Where it lands if it doesn't follow a hen. */
  toX: number; toY: number;
  /** Ticks in the air so far, out of `T.pounceTicks`. */
  t: number;
  /** The hen the pounce bends toward (aim assist, §3.2.2), if any. */
  henId: number | null;
}

export interface Fox {
  x: number;
  y: number;
  /** Height in tiles (the pounce arc). */
  z: number;
  /** Facing as a ground direction of unit length, and as one of the 8 art directions. */
  dirX: number;
  dirY: number;
  facing: Facing;
  /** Ground movement in the last tick, tiles (for the camera and the art). */
  vx: number;
  vy: number;
  state: FoxState;
  /** Ticks in the current state. */
  stateT: number;
  pounce: Pounce | null;
  /** A pounce pressed while pouncing or shaking: it starts as soon as the fox can (§3.2.2, task T04). */
  buffered: boolean;
  /** Hens in the sack (§3.4). */
  sack: number;
  /** Ticks until the next hen may be released (`release_cooldown`, §3.4.5). */
  releaseWait: number;
}

/**
 * The hens' states (§3.3 diagram): peck (wanders and pecks), alert (froze with a "!"), flee (zigzags away), tired
 * (sits and pants), hide (in a bush or the wheat, only the head showing), released (just let out of the sack: flees
 * for 2 s, then pecks). Being in the sack or in the coop isn't a state: those hens leave the map.
 */
export type HenState = 'peck' | 'alert' | 'flee' | 'tired' | 'hide' | 'released';

export interface Hen {
  id: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  facing: Facing;
  /** Ground movement in the last tick, tiles. */
  vx: number;
  vy: number;
  state: HenState;
  stateT: number;
  /** peck: where it is walking to, or null while it stands and pecks. */
  goal: { x: number; y: number } | null;
  /** peck: ticks of pecking left before it walks again. */
  wait: number;
  /** flee: the current heading (unit length). */
  headX: number;
  headY: number;
  /** flee: this hen's zigzag phase, so a flock doesn't swing in step. */
  zig: number;
  /** flee: will it duck into cover it passes? Rolled when it starts to flee. */
  willHide: boolean;
  /** The cover tile it is running into or hiding in. */
  cover: { x: number; y: number } | null;
  /** hide: ticks the fox has been away. */
  calm: number;
}

/** Things that happened during a tick, for sound, effects, voice and rumble. Cleared at the start of each tick. */
export type WorldEvent =
  | { type: 'pounce'; x: number; y: number; henId: number | null }
  | { type: 'land'; x: number; y: number }
  | { type: 'miss'; x: number; y: number }
  /** A hen noticed the fox: show "!" (§3.3.2). */
  | { type: 'alert'; henId: number }
  /** A hen ducked into cover: the leaves rustle (§3.3.3). */
  | { type: 'hide'; henId: number; x: number; y: number }
  /** A new hen wandered in from the forest edge (§3.3.1). */
  | { type: 'hen-enter'; henId: number }
  /** A pounce caught a hen: it popped into the sack, which now holds `sack` (cluck, feathers, rumble; §3.3.4). */
  | { type: 'catch'; henId: number; x: number; y: number; sack: number }
  /** A pounce landed on a hen but the sack is full: the hen bounced off (§3.4.3). */
  | { type: 'sack-full'; henId: number; x: number; y: number }
  /** One hen let out of the sack, which now holds `sack` (§3.4.5). */
  | { type: 'release'; henId: number; x: number; y: number; sack: number }
  /** The sack view opened (the world freezes) or closed (§3.4.4). */
  | { type: 'sack-open'; sack: number }
  | { type: 'sack-close' }
  /** The farmer asks for N hens: the board shows it, he says it (§3.1). Also fired when a saved task resumes. */
  | { type: 'task'; n: number }
  /** The fox handed over the sack at the gate (§3.5.1). */
  | { type: 'give'; hens: number; n: number }
  /**
   * The farmer counted hen number `n` onto the board; `extra` when it goes beside the board (§3.5.2). With `sack`,
   * it is the count of the hens in the open sack view instead (levels 1 and 2, §6; voice in T14).
   */
  | { type: 'count'; n: number; extra: boolean; sack?: boolean }
  /** The outcome (§3.5.3). `diff` is how many too many or too few (positive). */
  | { type: 'exactly'; n: number }
  | { type: 'too-many'; diff: number }
  | { type: 'too-few'; diff: number }
  /** After a wrong delivery, every hen went back into the sack (D4). */
  | { type: 'sack-back'; hens: number }
  /** The reward for an exact delivery (§3.6.1, D6); `total` counts today's eggs. */
  | { type: 'egg'; total: number }
  | { type: 'golden-egg'; total: number }
  /** The evening scene began; then each egg is counted; then the total (§3.6.3). */
  | { type: 'evening'; eggs: number }
  | { type: 'evening-egg'; n: number; golden: boolean }
  | { type: 'evening-total'; n: number }
  /** A new day began. */
  | { type: 'day'; day: number }
  /** The level-up suggestion was raised for the parent screen (§6, task T08); `level` is the current level. */
  | { type: 'level-up'; level: 1 | 2 | 3 };
