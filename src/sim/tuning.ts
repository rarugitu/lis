/**
 * Tuning values in one place (CLAUDE.md: the only place for tuning values). Times are in simulation ticks
 * (60 per second, PRD §7); distances are in ground tiles. Task T04 adds the PRD §3.7 gameplay parameters.
 */
export const TICK_HZ = 60;
export const s = (seconds: number) => Math.round(seconds * TICK_HZ);

export const T = {
  // ---- Picture (PRD §4 "Resolution") ----
  /** The smallest picture in game pixels; it is scaled up by whole numbers and always fits on the screen. */
  viewW: 480,
  viewH: 270,
} as const;
