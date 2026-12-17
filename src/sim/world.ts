/**
 * The farm simulation (PRD §3): the fox, and (from tasks T05–T07) the hens, the sack and the farmer's tasks.
 * Plain TypeScript at a fixed 60 Hz, deterministic for a seed (CLAUDE.md): no Phaser, no DOM. The renderer reads
 * the state; sounds, effects, voice and rumble are reported as events (`WorldEvent`). Structure from Żaba's world.
 */
import { T } from './tuning.ts';
import { Random } from './rng.ts';
import { parseMap, tileCenter, type FarmMap } from './map.ts';
import { FARM_LAYOUT } from '../data/farm.ts';
import { moveCircle, screenToGround, type Circle, type Vec } from './geom.ts';
import { faceFox, foxStep, homingTarget, newFox, pounceAssistTarget, pounceZ, pouncePoint } from './fox.ts';
import { newHen, pickEntry, startSpots, stepHens, type HenWorld } from './hens.ts';
import type { Fox, FoxState, Hen, HenState, PlayerInput, WorldEvent } from './types.ts';

export interface WorldOptions {
  seed?: number;
  map?: FarmMap;
  /** Free hens to keep on the map (default `hens_free`, §3.3.1). Tests use 0 to place hens themselves. */
  hensFree?: number;
}

/** Something the pounce can aim at. */
export interface Target { id: number; x: number; y: number }

export class World implements HenWorld {
  readonly map: FarmMap;
  readonly rnd: Random;
  /** Ticks run so far. */
  time = 0;
  /** What happened during the last tick. */
  events: WorldEvent[] = [];
  readonly fox: Fox;
  /** The free hens on the map (§3.3). Hens in the sack or the coop are only counted. */
  hens: Hen[] = [];
  /** How many free hens the map keeps (§3.3.1). */
  readonly hensFree: number;
  private nextId = 1;
  /** Ticks until another hen may wander in. */
  private entryWait = 0;

  constructor(opts: WorldOptions = {}) {
    this.map = opts.map ?? parseMap(FARM_LAYOUT);
    this.rnd = new Random(opts.seed ?? 12345);
    const start = tileCenter(this.map.spots.start);
    this.fox = newFox(start.x, start.y);
    this.hensFree = opts.hensFree ?? T.hens_free;
    for (const p of startSpots(this, this.hensFree)) this.addHen(p.x, p.y);
  }

  emit(e: WorldEvent) { this.events.push(e); }

  /** Advance one tick (1/60 s) with the player's input for this tick. */
  tick(input: PlayerInput) {
    this.time++;
    this.events.length = 0;
    this.stepFox(input);
    stepHens(this);
    this.topUpHens();
  }

  /** What the pounce may aim at and catch: every free hen, hidden ones too (§3.3). */
  pounceTargets(): Target[] { return this.hens; }

  /** Circles the fox can't pass through: the hens on the ground (in the air it passes over them). */
  foxSolids(inAir: boolean): Circle[] {
    const out = this.staticSolids();
    if (!inAir) for (const h of this.hens) out.push({ x: h.x, y: h.y, r: T.henRadius });
    return out;
  }

  /** Solid circles that aren't characters on the loose (the farmer, T07). */
  staticSolids(): Circle[] { return []; }

  // ------------------------------------------------------------------ hens (§3.3)

  /** Put a hen on the map (start of the game, a new hen wandering in, a hen let out of the sack, tests). */
  addHen(x: number, y: number, state: HenState = 'peck'): Hen {
    const h = newHen(this.nextId++, x, y, state);
    h.wait = this.rnd.int(T.henPeckMin, T.henPeckMax);
    this.hens.push(h);
    return h;
  }

  removeHen(id: number) { this.hens = this.hens.filter((h) => h.id !== id); }

  hen(id: number): Hen | undefined { return this.hens.find((h) => h.id === id); }

  /** Keep `hensFree` hens on the map: new ones wander in from the forest edge, out of view (§3.3.1, D16). */
  private topUpHens() {
    if (this.entryWait > 0) this.entryWait--;
    if (this.hens.length >= this.hensFree || this.entryWait > 0) return;
    const p = pickEntry(this);
    if (!p) return;
    const h = this.addHen(p.x, p.y);
    h.wait = 0; // walk in straight away
    this.entryWait = T.henEntryInterval;
    this.emit({ type: 'hen-enter', henId: h.id });
  }

  // ------------------------------------------------------------------ the fox (§3.2)

  private setFox(state: FoxState) {
    if (this.fox.state !== state) { this.fox.state = state; this.fox.stateT = 0; }
  }

  private stepFox(input: PlayerInput) {
    const f = this.fox;
    f.stateT++;
    const move = screenToGround(input.mx, input.my);
    const moving = Math.hypot(move.x, move.y) > 0.01;
    f.vx = 0; f.vy = 0;
    switch (f.state) {
      case 'idle':
      case 'run':
        if (input.pounce) { this.startPounce(moving ? move : null); break; }
        if (moving) {
          faceFox(f, move.x, move.y);
          this.moveFox(move.x * foxStep(f.sack), move.y * foxStep(f.sack));
          this.setFox('run');
        } else this.setFox('idle');
        break;
      case 'pounce':
        if (input.pounce) f.buffered = true;
        this.stepPounce(moving ? move : null);
        break;
      case 'shake':
        if (input.pounce) f.buffered = true;
        if (f.stateT >= T.shakeTicks) this.afterLanding(moving ? move : null);
        break;
      default:
        break;
    }
  }

  private moveFox(dx: number, dy: number, inAir = false) {
    const f = this.fox;
    const p = moveCircle(this.map, f.x, f.y, dx, dy, T.foxRadius, this.foxSolids(inAir));
    f.vx = p.x - f.x; f.vy = p.y - f.y;
    f.x = p.x; f.y = p.y;
  }

  /** Leap `pounce_range` tiles the way the fox faces, bending toward the nearest hen in the assist cone (§3.2.2). */
  private startPounce(dir: Vec | null) {
    const f = this.fox;
    if (dir) faceFox(f, dir.x, dir.y);
    const target = pounceAssistTarget(f.x, f.y, f.dirX, f.dirY, this.pounceTargets());
    f.pounce = {
      fromX: f.x, fromY: f.y,
      toX: f.x + f.dirX * T.pounce_range, toY: f.y + f.dirY * T.pounce_range,
      t: 0, henId: target?.id ?? null,
    };
    f.buffered = false;
    f.state = 'pounce'; f.stateT = 0;
    this.emit({ type: 'pounce', x: f.x, y: f.y, henId: f.pounce.henId });
  }

  /** Where the current pounce lands: on its hen while the hen is still there, else straight ahead. */
  pounceLanding(): Vec | null {
    const p = this.fox.pounce;
    if (!p) return null;
    const from = { x: p.fromX, y: p.fromY };
    const hen = p.henId !== null ? this.pounceTargets().find((h) => h.id === p.henId) : undefined;
    return hen ? homingTarget(from, hen) : { x: p.toX, y: p.toY };
  }

  private stepPounce(move: Vec | null) {
    const f = this.fox, p = f.pounce!;
    p.t++;
    const to = this.pounceLanding()!;
    const want = pouncePoint({ x: p.fromX, y: p.fromY }, to, p.t);
    faceFox(f, to.x - p.fromX, to.y - p.fromY);
    this.moveFox(want.x - f.x, want.y - f.y, true);
    f.z = pounceZ(p.t);
    if (p.t < T.pounceTicks) return;
    f.z = 0;
    this.emit({ type: 'land', x: f.x, y: f.y });
    const caught = this.landPounce();
    f.pounce = null;
    this.moveFox(0, 0); // landed next to a hen it didn't catch: step off it
    f.vx = 0; f.vy = 0;
    if (caught) return;
    this.emit({ type: 'miss', x: f.x, y: f.y });
    // A pounce pressed in the air starts at once (no head-shake, the child is already trying again, D20).
    if (f.buffered) this.startPounce(move);
    else { f.state = 'shake'; f.stateT = 0; }
  }

  /** Did the pounce that just landed catch something? (T06.) */
  protected landPounce(): boolean { return false; }

  /** Control returns after a shake or a catch; a buffered pounce starts now. */
  private afterLanding(move: Vec | null) {
    if (this.fox.buffered) this.startPounce(move);
    else this.setFox('idle');
  }
}
