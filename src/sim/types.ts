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
  /** Hens in the sack (T06). */
  sack: number;
}

/** Things that happened during a tick, for sound, effects, voice and rumble. Cleared at the start of each tick. */
export type WorldEvent =
  | { type: 'pounce'; x: number; y: number; henId: number | null }
  | { type: 'land'; x: number; y: number }
  | { type: 'miss'; x: number; y: number };
