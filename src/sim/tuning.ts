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

  // ---- Hens (§3.3, task T05) ----
  /** A hen is a circle on the ground grid, smaller than the fox. */
  henRadius: 0.22,
  /** Walking speed while pecking, tiles per second. */
  henWalkSpeed: 0.8,
  /** How far a pecking hen wanders in one go, tiles. */
  henWanderRange: 2.5,
  /** How long a hen stands and pecks between walks. */
  henPeckMin: s(1),
  henPeckMax: s(3.5),
  /** How long an alerted hen freezes with a "!" before it runs. */
  henAlertTicks: s(0.4),
  /** Zigzag while fleeing: the swing either side of "straight away from the fox", and the time for one swing. */
  henZigzagDeg: 35,
  henZigzagPeriod: s(0.7),
  /** A fleeing hen picks a new heading this often. */
  henSteerTicks: 5,
  /** How far ahead a fleeing hen looks for open ground, tiles. */
  henLookAhead: 3,
  /** The chance that a fleeing hen ducks into cover it passes, and how close the cover must be (tiles). */
  henHideChance: 0.6,
  henHideReach: 1.3,
  /** A hidden hen comes out once the fox has been beyond `hen_alert_radius` this long. */
  henHideCalmTicks: s(1),
  /** A hen let out of the sack flees this long, then pecks (§3.3.5). */
  henReleasedTicks: s(2),
  /** New hens wander in at least this far from the fox, out of view (§3.3.1, task T05). */
  henEntryMinFoxDistance: 12,
  /** At most one new hen this often. */
  henEntryInterval: s(0.5),
  /** At the start, hens are spread at least this far from the fox. */
  henStartMinFoxDistance: 7,

  // ---- Catching and the sack (§3.2.2, §3.4, task T06) ----
  /** A pounce catches a hen whose centre is this close to where the fox lands ("on or next to", task T06). */
  catchRadius: 0.75,
  /**
   * The pounce button grabs a hen this close to the fox, in any direction, without a leap (D70, D74): small children
   * press the button next to a hen instead of aiming. Measured centre to centre, tiles. Keep it below
   * `pounce_assist.range`, or nothing is left for the leap. Shown as a circle with ?debug.
   */
  grabRadius: 1.8,
  /** The short pause after a catch while the hen goes into the sack. */
  catchTicks: s(0.25),
  /** A released hen appears this far behind the fox, tiles. */
  releaseDistance: 0.65,
  /** Sack size stages: the largest hen count of stages 1 and 2 (§3.4.2: 1–4, 5–8, 9–12). */
  sackStages: [4, 8] as const,

  // ---- Tasks, delivery and the day (§3.1, §3.5, §3.6, task T07) ----
  /** Standing this close to the middle of the gate tile counts as standing on the gate spot (§3.5.1). */
  gateRadius: 0.7,
  /**
   * The fox can give the sack from anywhere this close to the farmer (centre to centre, tiles), not only on the gate
   * spot: from every side he can be reached from (D71). 1.5 takes in the tiles next to his, diagonals too.
   */
  giveRadius: 1.5,
  /** The farmer is a solid circle at his spot. */
  farmerRadius: 0.35,
  /** After the last hen is counted, the farmer pauses this long before saying how it went. */
  verdictDelay: s(0.6),
  /** How long the board shows the outcome (§3.5.3). */
  verdictTicks: s(2),
  /** Too many or too few: the hens going back into the sack (D4). */
  sackBackTicks: s(0.8),
  /** Exactly: the hens run into the coop, celebration and the egg (§3.5.3, §3.6.1). */
  celebrateTicks: s(3),
  /** The evening scene counts the day's eggs one per this (§3.6.3). */
  eveningEggStep: s(0.8),
  /** After the last egg, the evening waits this long before a button starts the next day. */
  eveningHoldTicks: s(1.5),

  // ---- Counting levels and the HUD (§4 "Never lost", §6, task T08) ----
  /** Exact first-try deliveries in a row before the parent screen suggests the next level (§6). */
  levelUpStreak: 3,
  /** Edge icons point at this many of the nearest free hens off screen (§4). */
  edgeHens: 3,

  // ---- Tap-to-move (§5, D8, task T09) ----
  /** A tap this close to a hen (tiles, measured at its feet) chases it: generous, small fingers miss. */
  tapHenRadius: 1.1,
  /** A tap this close to the gate spot or the farmer takes the fox to the gate spot. */
  tapGateRadius: 1,
  /** A chase plans its path again this often (task T09: every 0.25 s). */
  tapReplanTicks: s(0.25),
  /** A chased hen this close, with nothing in between, gets pounced on (within the pounce's aim assist, §3.2.2). */
  tapPounceRange: 1.7,
  /** A waypoint counts as passed this close, and the run's end as reached this close (tiles). */
  tapWaypointReach: 0.3,
  tapArriveReach: 0.12,
  /** No closer to the next waypoint for this long: plan again; this many times in a row: give up. */
  tapStallTicks: s(0.5),
  tapStallsMax: 3,
} as const;
