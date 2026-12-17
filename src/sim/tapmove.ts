/**
 * Tap-to-move (PRD §5, D8, task T09): a tap on the ground runs the fox there around obstacles, a tap on a hen chases
 * it and pounces by itself in range, a tap on the coop gate takes the fox to the gate spot. It turns a goal into the
 * same `PlayerInput` a controller gives, one tick at a time, so the world's rules don't know about taps.
 * Plain TypeScript, deterministic (ticks, no clocks); no Phaser (CLAUDE.md).
 */
import { T } from './tuning.ts';
import { groundToScreen, type Vec } from './geom.ts';
import { blockedFn, lineClear, planPath, type BlockedFn } from './path.ts';
import type { PlayerInput } from './types.ts';
import type { World } from './world.ts';

export type TapGoal =
  | { kind: 'ground'; x: number; y: number }
  | { kind: 'hen'; id: number }
  | { kind: 'gate' };

/**
 * What a tap at a ground point means (§5): a hen when one is within `tapHenRadius` of `body` (the tap lifted to the
 * hens' feet, so a tap on a hen's body counts), the gate when it is on the gate spot or the farmer, else the ground.
 */
export function pickTap(world: World, ground: Vec, body: Vec = ground): TapGoal {
  let hen: { id: number; d: number } | null = null;
  for (const h of world.pounceTargets()) {
    const d = Math.hypot(h.x - body.x, h.y - body.y);
    if (d <= T.tapHenRadius && (!hen || d < hen.d)) hen = { id: h.id, d };
  }
  if (hen) return { kind: 'hen', id: hen.id };
  const near = (p: Vec) => Math.hypot(p.x - ground.x, p.y - ground.y) <= T.tapGateRadius;
  if (near(world.gate) || near(world.farmer)) return { kind: 'gate' };
  return { kind: 'ground', x: ground.x, y: ground.y };
}

export class TapMove {
  /** The current goal, or null when the fox isn't running anywhere by itself. */
  goal: TapGoal | null = null;
  /** Waypoints still to run through (ground tiles); the last one is where the run ends. */
  path: Vec[] = [];
  /** Ticks until a chase plans its path again. */
  private replan = 0;
  /** Ticks without getting closer to the next waypoint, and how many times it planned again because of it. */
  private stall = 0;
  private stalls = 0;
  private best = Infinity;
  private blocked: BlockedFn | null = null;

  /** Start running toward a goal (replaces the old one). */
  start(world: World, goal: TapGoal) {
    this.goal = goal;
    this.blocked = blockedFn(world.map, [world.map.spots.farmer]);
    this.stalls = 0;
    this.plan(world);
  }

  cancel() { this.goal = null; this.path = []; }

  get active(): boolean { return this.goal !== null; }

  /** Where the goal is now: the tapped point, the chased hen, or the gate spot. Null when the hen is gone. */
  private target(world: World): Vec | null {
    const g = this.goal;
    if (!g) return null;
    if (g.kind === 'ground') return g;
    if (g.kind === 'gate') return world.gate;
    return world.hen(g.id) ?? null;
  }

  private plan(world: World) {
    const to = this.target(world);
    const p = to && planPath(world.map, world.fox, to, { radius: T.foxRadius + 0.05, closed: [world.map.spots.farmer], solids: world.staticSolids() });
    if (!p) { this.cancel(); return; }
    this.path = p;
    this.replan = T.tapReplanTicks;
    this.stall = 0;
    this.best = Infinity;
  }

  /**
   * This tick's input: the player's own, steered toward the goal while a run is on. Moving by hand (the wheel, a
   * stick, the keys) cancels the run; so does anything that stops the fox running (the farmer counting, the sack
   * view, the evening). Buttons pass through.
   */
  steer(world: World, input: PlayerInput): PlayerInput {
    if (!this.goal) return input;
    if (input.mx !== 0 || input.my !== 0 || world.delivery || world.evening || world.sackView) { this.cancel(); return input; }
    const f = world.fox;
    if (f.state !== 'idle' && f.state !== 'run') return input; // in the air or landing: carry on afterwards
    const to = this.target(world);
    if (!to) { this.cancel(); return input; }
    const g = this.goal;

    if (g.kind === 'hen') {
      const d = Math.hypot(to.x - f.x, to.y - f.y);
      const clear = lineClear(world.map, this.blocked!, f, to, T.foxRadius, world.staticSolids());
      // In range with nothing in between: pounce at it. A full sack still pounces (the hen bounces off, §3.4.3).
      if (clear && d <= T.tapPounceRange) {
        if (f.sack >= T.sack_capacity) this.cancel();
        return this.toward(input, to.x - f.x, to.y - f.y, true);
      }
      if (--this.replan <= 0) this.plan(world);
      // In plain view, run straight at it; else along the path.
      if (clear) return this.toward(input, to.x - f.x, to.y - f.y);
    }

    // Drop the waypoints reached; the last one ends the run.
    while (this.path.length && Math.hypot(this.path[0].x - f.x, this.path[0].y - f.y) < (this.path.length > 1 ? T.tapWaypointReach : T.tapArriveReach)) {
      this.path.shift();
      this.best = Infinity;
    }
    if (!this.path.length) {
      if (g.kind === 'hen') { this.plan(world); return input; }
      this.cancel();
      return input;
    }
    const next = this.path[0];
    const d = Math.hypot(next.x - f.x, next.y - f.y);
    // Never stuck (§3.2.5): no progress for a while plans again; a few times in a row gives up.
    if (d < this.best - 0.02) { this.best = d; this.stall = 0; }
    else if (++this.stall > T.tapStallTicks) {
      if (++this.stalls > T.tapStallsMax) { this.cancel(); return input; }
      this.plan(world);
      return input;
    }
    return this.toward(input, next.x - f.x, next.y - f.y);
  }

  /** The input with a screen-relative push along a ground direction (and the pounce button, if asked). */
  private toward(input: PlayerInput, gx: number, gy: number, pounce = false): PlayerInput {
    const s = groundToScreen(gx, gy), len = Math.hypot(s.x, s.y);
    if (len < 1e-9) return input;
    return { ...input, mx: s.x / len, my: s.y / len, pounce: input.pounce || pounce, any: input.any || pounce };
  }
}
