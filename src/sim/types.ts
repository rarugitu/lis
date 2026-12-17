/**
 * Types shared by the simulation and the input layer. No Phaser, no DOM (CLAUDE.md).
 */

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
