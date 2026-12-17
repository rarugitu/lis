/**
 * The screens around the game (task T15, PRD §5, §6): which one is up, where "back" goes, and the parent gate.
 * No Phaser (CLAUDE.md); src/render/ui.ts draws them and turns presses, clicks and taps into these moves.
 */

/**
 * - `title`: the farm behind the logo and the "press any button / touch anywhere" picture.
 * - `play`: the game runs; every other screen freezes the world (D60).
 * - `pause`, `controls`: for everyone. `gate` stands in front of `settings` (with `reset`, its confirm) and the parent
 *   corner (`parent`, `page`).
 */
export type Screen = 'title' | 'play' | 'pause' | 'controls' | 'gate' | 'settings' | 'reset' | 'parent' | 'page';

/** The screens behind the parent gate. */
export type GatedScreen = 'settings' | 'parent';

/** Where ○ / Esc / the back arrow goes from each menu screen; `play` means resume. */
export const BACK: Record<Exclude<Screen, 'title' | 'play'>, Screen> = {
  pause: 'play', controls: 'pause', gate: 'pause', settings: 'pause', reset: 'settings', parent: 'pause', page: 'parent',
};

/** How long a grown-up holds the confirm button, or a finger on the marked spot, to pass the gate (§6, T15). */
export const GATE_HOLD_MS = 3000;

/**
 * The parent gate (§6, T15): opens after an unbroken 3 s hold. Letting go, even for one frame, starts it over, so a
 * child pressing randomly never gets in. Times are real milliseconds (it runs while the world is frozen).
 */
export class ParentGate {
  /** How long the current hold has lasted, ms. */
  held = 0;

  /** One frame: is the confirm button (or the finger on the spot) held, and for how long since the last frame? */
  update(holding: boolean, dtMs: number): boolean {
    if (!holding) { this.held = 0; return false; }
    // A long stall (a hidden tab, a slow frame) must not count as holding.
    this.held += Math.min(Math.max(0, dtMs), 100);
    return this.held >= GATE_HOLD_MS;
  }

  /** 0–1, for the ring that fills around the button picture. */
  get progress(): number { return Math.min(1, this.held / GATE_HOLD_MS); }

  reset() { this.held = 0; }
}
