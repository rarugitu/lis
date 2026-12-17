/**
 * Tuning values in one place (CLAUDE.md: the only place for tuning values). Times are in simulation ticks
 * (60 per second, PRD §7); distances are in ground tiles; speeds in tiles per second.
 *
 * The PRD §3.7 parameters keep their PRD names (snake_case); everything else is camelCase.
 */
export const TICK_HZ = 60;
export const s = (seconds: number) => Math.round(seconds * TICK_HZ);

export const T = {
  // ---- PRD §3.7 tuning parameters ----
  /** Hens a task can ask for on counting levels 1 / 2 / 3 (D9). */
  quota_range: { 1: [3, 5], 2: [3, 8], 3: [3, 10] } as Record<1 | 2 | 3, readonly [number, number]>,
  /** Most hens the sack holds (§3.4). */
  sack_capacity: 12,
  /** Free hens kept on the map (§3.3.1). */
  hens_free: 15,
  /** Tasks before the evening scene (§3.6, D7). */
  tasks_per_day: 5,
  /** Running speed with an empty sack, tiles per second (§3.2.1). */
  fox_speed: 4,
  /** Speed lost per hen carried, and at most (§3.2.4, D5). */
  sack_slowdown: { perHen: 0.025, max: 0.25 },
  /** Length of the pounce, tiles (§3.2.2). */
  pounce_range: 1.5,
  /** How far the pounce bends toward a hen: half-angle of the cone in degrees, and reach in tiles (§3.2.2). */
  pounce_assist: { deg: 45, range: 2 },
  /** Distance at which a hen notices the fox, tiles (§3.3.2). */
  hen_alert_radius: 4,
  /** How fast a fleeing hen runs, as a share of the fox's empty-sack speed (§3.3.2). */
  hen_flee_speed: 0.8,
  /** How long a hen runs before it tires (§3.3). */
  hen_flee_time: s(3),
  /** How long a tired hen sits (§3.3). */
  hen_tired_time: s(3),
  /** Shortest gap between two releases (§3.4.5). */
  release_cooldown: s(0.4),
  /** Time per hen when the farmer counts (§3.5.2). */
  count_step: s(0.6),

  // ---- Picture (PRD §4 "Resolution") ----
  /** The smallest picture in game pixels; it is scaled up by whole numbers and always fits on the screen. */
  viewW: 480,
  viewH: 270,

  // ---- Map checks (task T03) ----
  /** Hen spawn tiles lie at least this many tiles from the farmer's spot, out of sight of the farm (D16). */
  henSpawnMinDistance: 19,
  /** At least this many hen spawn tiles (more than `hens_free`, §3.7). */
  henSpawnsMin: 15,

  // ---- The fox (§3.2, task T04) ----
  /** The fox is a circle on the ground grid; it fits through a one-tile gap. */
  foxRadius: 0.3,
  /** Time in the air for a pounce. */
  pounceTicks: s(0.35),
  /** Height of the pounce arc at its top, tiles. */
  pounceHeight: 0.5,
  /**
   * A pounce aimed at a hen follows it while in the air (the "bend" of §3.2.2), but never lands further than this
   * from where it started.
   */
  pounceReachMax: 2.6,
  /** The head-shake after a pounce that lands on nothing (§3.2.3). */
  shakeTicks: s(0.3),
} as const;
