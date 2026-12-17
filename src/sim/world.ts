/**
 * The farm simulation (PRD §3): the fox, the hens, the sack, and the farmer's tasks, deliveries and the day.
 * Plain TypeScript at a fixed 60 Hz, deterministic for a seed (CLAUDE.md): no Phaser, no DOM. The renderer reads
 * the state; sounds, effects, voice and rumble are reported as events (`WorldEvent`). Structure from Żaba's world.
 */
import { T } from './tuning.ts';
import { Random } from './rng.ts';
import { parseMap, tileCenter, type FarmMap, type TilePos } from './map.ts';
import { FARM_LAYOUT } from '../data/farm.ts';
import { moveCircle, screenToGround, type Circle, type Vec } from './geom.ts';
import { faceFox, foxStep, homingTarget, newFox, pounceAssistTarget, pounceZ, pouncePoint } from './fox.ts';
import { henFlee, henSpotFree, newHen, pickEntry, startSpots, stepHens, type HenWorld } from './hens.ts';
import {
  countedAt, inQuota, newProgress, nextQuota, outcomeOf, rewardFor, verdictAt,
  type Delivery, type Evening, type Level, type Progress, type Task,
} from './delivery.ts';
import { nextStreak, sackCountedAt, suggestLevelUp } from './levels.ts';
import type { Fox, FoxState, Hen, HenState, PlayerInput, WorldEvent } from './types.ts';

export interface WorldOptions {
  seed?: number;
  map?: FarmMap;
  /** Free hens to keep on the map (default `hens_free`, §3.3.1). Tests use 0 to place hens themselves. */
  hensFree?: number;
  /** Counting level (§6), a parent setting; default 1. */
  level?: Level;
  /** Saved progress to continue from (§3.6.4); default a fresh start. The world changes this object. */
  progress?: Progress;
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
  /**
   * The sack view (§3.4.4): open while not null; `t` counts the ticks it has been open, `counted` the hens counted
   * aloud so far (levels 1 and 2, §6), `seed` places level 3's jumble. The world is frozen.
   */
  sackView: { t: number; counted: number; seed: number } | null = null;
  /** Counting level (§6). Change it with `setLevel`. */
  level: Level;
  /** Eggs and the day's progress: saved by the app whenever `dirty` is set (§3.6.4). */
  readonly progress: Progress;
  /** The progress changed since the app last saved it. */
  dirty = false;
  /** The farmer's count of a delivery, while it plays (§3.5). The fox stands still meanwhile. */
  delivery: Delivery | null = null;
  /** The evening scene after the day's last task (§3.6.3). The world stands still meanwhile. */
  evening: Evening | null = null;
  /** Where the farmer stands with the task board (§3.1.1); a solid circle. */
  readonly farmer: { x: number; y: number };
  /** The gate spot where the fox gives the sack (§3.5.1). */
  readonly gate: { x: number; y: number };
  private started = false;
  private nextId = 1;
  /** Ticks until another hen may wander in. */
  private entryWait = 0;

  constructor(opts: WorldOptions = {}) {
    this.map = opts.map ?? parseMap(FARM_LAYOUT);
    this.rnd = new Random(opts.seed ?? 12345);
    const start = tileCenter(this.map.spots.start);
    this.fox = newFox(start.x, start.y);
    this.farmer = tileCenter(this.map.spots.farmer);
    this.gate = tileCenter(this.map.spots.gate);
    this.level = opts.level ?? 1;
    this.progress = opts.progress ?? newProgress();
    this.hensFree = opts.hensFree ?? T.hens_free;
    for (const p of startSpots(this, this.hensFree)) this.addHen(p.x, p.y);
  }

  /** The farmer's current task (§3.1), or null between tasks and in the evening. */
  get task(): Task | null { return this.progress.task; }

  emit(e: WorldEvent) { this.events.push(e); }

  /**
   * Advance one tick (1/60 s) with the player's input for this tick. While the sack view is open nothing moves
   * (§3.4.4): `time` and every timer stand still, so closing it resumes exactly where it stopped.
   */
  tick(input: PlayerInput) {
    this.events.length = 0;
    if (!this.started) { this.started = true; this.begin(); }
    if (this.evening) { this.stepEvening(input); return; }
    if (this.sackView) {
      // Any button closes it (sticks aren't buttons); that press does nothing else.
      if (input.any) { this.sackView = null; this.emit({ type: 'sack-close' }); }
      else this.stepSackView();
      return;
    }
    if (input.sack && this.canOpenSack()) {
      this.sackView = { t: 0, counted: 0, seed: (this.time * 31 + this.fox.sack * 7919 + 1) >>> 0 };
      this.emit({ type: 'sack-open', sack: this.fox.sack });
      return;
    }
    this.time++;
    if (this.delivery) this.stepDelivery();
    this.stepFox(input);
    stepHens(this);
    this.topUpHens();
  }

  /** The open sack view counts its hens aloud, one per `count_step`, on levels 1 and 2 (§6, voice in T14). */
  private stepSackView() {
    const v = this.sackView!;
    v.t++;
    const due = sackCountedAt(this.level, v.t, this.fox.sack);
    while (v.counted < due) { v.counted++; this.emit({ type: 'count', n: v.counted, extra: false, sack: true }); }
  }

  /** The sack can be looked into whenever the fox is on its feet: not mid-pounce, not while the farmer counts. */
  canOpenSack(): boolean { return this.fox.state !== 'pounce' && !this.delivery; }

  /** What the pounce may aim at and catch: every free hen, hidden ones too (§3.3). */
  pounceTargets(): Target[] { return this.hens; }

  /** Circles the fox can't pass through: the hens on the ground (in the air it passes over them). */
  foxSolids(inAir: boolean): Circle[] {
    const out = this.staticSolids();
    if (!inAir) for (const h of this.hens) out.push({ x: h.x, y: h.y, r: T.henRadius });
    return out;
  }

  /** Solid circles that aren't characters on the loose: the farmer. */
  staticSolids(): Circle[] { return [{ x: this.farmer.x, y: this.farmer.y, r: T.farmerRadius }]; }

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
    if (f.releaseWait > 0) f.releaseWait--;
    if (input.release && f.state !== 'pounce' && f.state !== 'give') this.releaseHen();
    switch (f.state) {
      case 'idle':
      case 'run':
        // On the gate spot with hens, the pounce button gives the sack instead (§3.5.1).
        if (input.pounce && this.canGive()) { this.give(); break; }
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
      case 'catch':
        if (input.pounce) f.buffered = true;
        if (f.stateT >= (f.state === 'shake' ? T.shakeTicks : T.catchTicks)) this.afterLanding(moving ? move : null);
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

  /**
   * Leap `pounce_range` tiles the way the fox faces, bending toward the nearest hen in the assist cone (§3.2.2). A
   * hen right next to the fox is grabbed instead, without a leap (D70).
   */
  private startPounce(dir: Vec | null) {
    const f = this.fox;
    if (this.grab()) return;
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

  /**
   * Grab the nearest hen within `grabRadius` of the fox, whichever way it faces (D70): it goes straight into the
   * sack, as after a pounce that caught it. Hidden hens too, like the pounce (§3.3.3). With a full sack nothing is
   * grabbed, so the pounce runs as before and the hen bounces off it (§3.4.3).
   */
  private grab(): boolean {
    const f = this.fox;
    if (f.sack >= T.sack_capacity) return false;
    let hen: Hen | null = null, best = Infinity;
    for (const h of this.hens) {
      const d = Math.hypot(h.x - f.x, h.y - f.y);
      if (d <= T.grabRadius && d < best) { best = d; hen = h; }
    }
    if (!hen) return false;
    faceFox(f, hen.x - f.x, hen.y - f.y);
    this.removeHen(hen.id);
    f.sack++;
    f.buffered = false;
    f.pounce = null;
    f.z = 0;
    f.state = 'catch'; f.stateT = 0;
    this.emit({ type: 'catch', henId: hen.id, x: hen.x, y: hen.y, sack: f.sack });
    return true;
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
    const result = this.landPounce(p.henId);
    f.pounce = null;
    this.moveFox(0, 0); // landed next to a hen it didn't catch: step off it
    f.vx = 0; f.vy = 0;
    if (result === 'miss') this.emit({ type: 'miss', x: f.x, y: f.y });
    // A pounce pressed in the air starts at once (no head-shake or catch pause: the child is already trying again, D20).
    if (f.buffered) this.startPounce(move);
    else { f.state = result === 'caught' ? 'catch' : 'shake'; f.stateT = 0; }
  }

  /**
   * A pounce landed: it catches the hen it was aimed at if that hen is within `catchRadius`, else the nearest hen
   * that is (hidden ones too, §3.3.3). A full sack leaves the hen free: it bounces off (§3.4.3).
   */
  private landPounce(aimedAt: number | null): 'caught' | 'full' | 'miss' {
    const f = this.fox;
    const inReach = this.hens.filter((h) => Math.hypot(h.x - f.x, h.y - f.y) <= T.catchRadius);
    const hen = inReach.find((h) => h.id === aimedAt)
      ?? inReach.sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))[0];
    if (!hen) return 'miss';
    if (f.sack >= T.sack_capacity) {
      henFlee(this, hen, 'released');
      this.emit({ type: 'sack-full', henId: hen.id, x: hen.x, y: hen.y });
      return 'full';
    }
    this.removeHen(hen.id);
    f.sack++;
    this.emit({ type: 'catch', henId: hen.id, x: hen.x, y: hen.y, sack: f.sack });
    return 'caught';
  }

  /**
   * Let exactly one hen out of the sack, behind the fox, at most one per `release_cooldown` (§3.4.5). It starts in
   * `released`: it hops away, flees for 2 s, then pecks. If there's no room behind the fox, nothing happens.
   */
  releaseHen(): boolean {
    const f = this.fox;
    if (f.sack <= 0 || f.releaseWait > 0) return false;
    const back = Math.atan2(-f.dirY, -f.dirX);
    for (const d of [T.releaseDistance, T.releaseDistance + 0.35]) {
      for (const da of [0, 1, -1, 2, -2, 3, -3, 4]) {
        const a = back + (da * Math.PI) / 4;
        const x = f.x + Math.cos(a) * d, y = f.y + Math.sin(a) * d;
        if (!henSpotFree(this, x, y)) continue;
        const h = this.addHen(x, y);
        henFlee(this, h, 'released');
        f.sack--;
        f.releaseWait = T.release_cooldown;
        this.emit({ type: 'release', henId: h.id, x, y, sack: f.sack });
        return true;
      }
    }
    return false;
  }

  /** Control returns after a shake or a catch; a buffered pounce starts now. */
  private afterLanding(move: Vec | null) {
    if (this.fox.buffered) this.startPounce(move);
    else this.setFox('idle');
  }

  // ------------------------------------------------------------------ tasks, delivery and the day (§3.1, §3.5, §3.6)

  /** The first tick: announce the saved task, or start one, or the evening if the day was over. */
  private begin() {
    const p = this.progress;
    if (p.tasksDone >= T.tasks_per_day) this.startEvening();
    else if (!p.task || !inQuota(this.level, p.task.n)) this.startTask();
    else this.emit({ type: 'task', n: p.task.n });
  }

  /**
   * Change the counting level (§6). The current task keeps its N; the next task comes from the new level's range
   * (task T15). Only a saved task found outside the range when the world starts is replaced (`begin`).
   */
  setLevel(level: Level) {
    if (level !== this.level) {
      // A new level starts a new run toward the next suggestion (§6, D24).
      this.progress.streak = 0;
      this.progress.levelUp = false;
      this.dirty = true;
    }
    this.level = level;
  }

  /**
   * The parent erased the progress (settings, task T15): eggs, days, the coop yard and the task start over; the hens
   * in the sack go back to being free (the sack empties), the hens on the map stay where they are.
   */
  resetProgress() {
    Object.assign(this.progress, newProgress());
    this.delivery = null;
    this.evening = null;
    this.sackView = null;
    const f = this.fox;
    f.sack = 0; f.state = 'idle'; f.stateT = 0; f.z = 0; f.buffered = false; f.pounce = null;
    this.dirty = true;
    if (this.started) this.startTask();
  }

  /** A new task: N within the level's range, never the same N twice in a row (§3.1.1). */
  private startTask() {
    const n = nextQuota(this.rnd, this.level, this.progress.lastN);
    this.progress.task = { n, deliveries: 0 };
    this.progress.lastN = n;
    this.dirty = true;
    this.emit({ type: 'task', n });
  }

  /**
   * Is the fox at the farmer with at least one hen, so the pounce button gives the sack (§3.5.1)? On the gate spot,
   * or anywhere within `giveRadius` of the farmer, from any side (D71).
   */
  canGive(): boolean {
    const f = this.fox;
    return !this.delivery && !this.evening && !!this.task && f.sack >= 1 && (f.state === 'idle' || f.state === 'run')
      && this.inGiveZone(f.x, f.y);
  }

  /**
   * The tiles to mark as the give zone on the ground (D71): the gate spot first, then every open tile around the
   * farmer whose middle is in the zone. The fox can't stand on blocked ones (the run's fence behind him).
   */
  giveTiles(): TilePos[] {
    const out: TilePos[] = [{ ...this.map.spots.gate }];
    const f = this.map.spots.farmer;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = f.x + dx, y = f.y + dy;
      if ((dx === 0 && dy === 0) || this.map.tiles[y]?.[x]?.blocked !== false) continue;
      if (x === this.map.spots.gate.x && y === this.map.spots.gate.y) continue;
      const c = tileCenter({ x, y });
      if (this.inGiveZone(c.x, c.y)) out.push({ x, y });
    }
    return out;
  }

  /** Is ground point (x, y) where the sack can be given: the gate spot, or next to the farmer (D71)? */
  inGiveZone(x: number, y: number): boolean {
    return Math.hypot(x - this.gate.x, y - this.gate.y) <= T.gateRadius
      || Math.hypot(x - this.farmer.x, y - this.farmer.y) <= T.giveRadius;
  }

  /** Hand over the whole sack (D3); the farmer starts counting. */
  private give() {
    const f = this.fox, task = this.task!;
    task.deliveries++;
    const hens = f.sack;
    f.sack = 0;
    this.delivery = { task, hens, outcome: outcomeOf(hens, task.n), first: task.deliveries === 1, phase: 'count', t: 0, phaseT: 0, counted: 0, reward: null };
    f.state = 'give'; f.stateT = 0; f.buffered = false; f.pounce = null;
    faceFox(f, this.farmer.x - f.x, this.farmer.y - f.y);
    this.dirty = true;
    this.emit({ type: 'give', hens, n: task.n });
  }

  /**
   * The farmer's count (§3.5.2): one hen per `count_step` onto the board, extras beside it; then the outcome
   * (§3.5.3). Exactly N: the hens go to the coop, an egg (golden on the first try), next task. Otherwise every hen
   * goes back into the sack (D4). Nothing here reads input, so mashing can't skip it.
   */
  private stepDelivery() {
    const d = this.delivery!;
    d.t++; d.phaseT++;
    const phase = (p: Delivery['phase']) => { d.phase = p; d.phaseT = 0; };
    switch (d.phase) {
      case 'count': {
        const due = countedAt(d.t, d.hens);
        while (d.counted < due) { d.counted++; this.emit({ type: 'count', n: d.counted, extra: d.counted > d.task.n }); }
        if (d.t >= verdictAt(d.hens)) {
          phase('verdict');
          const { kind, diff } = d.outcome;
          this.emit(kind === 'exact' ? { type: 'exactly', n: d.task.n } : { type: kind, diff: Math.abs(diff) });
          this.countStreak(d);
        }
        break;
      }
      case 'verdict':
        if (d.phaseT < T.verdictTicks) break;
        if (d.outcome.kind === 'exact') { phase('celebrate'); this.reward(d); } else phase('back');
        break;
      case 'back':
        if (d.phaseT < T.sackBackTicks) break;
        this.fox.sack = d.hens;
        this.endDelivery();
        this.emit({ type: 'sack-back', hens: d.hens });
        break;
      case 'celebrate':
        if (d.phaseT < T.celebrateTicks) break;
        this.endDelivery();
        if (this.progress.tasksDone >= T.tasks_per_day) this.startEvening();
        else this.startTask();
        break;
    }
  }

  /**
   * The level-up suggestion (§6): after `levelUpStreak` exact first-try deliveries in a row the flag rises for the
   * parent screen (task T15). It never changes the level, and stays up until the level changes or the parent screen
   * clears it (D24).
   */
  private countStreak(d: Delivery) {
    const p = this.progress;
    p.streak = nextStreak(p.streak, d.outcome, d.first);
    this.dirty = true;
    if (!p.levelUp && suggestLevelUp(this.level, p.streak)) {
      p.levelUp = true;
      this.emit({ type: 'level-up', level: this.level });
    }
  }

  /** The parent saw the suggestion and kept the level: lower the flag and start a new run (task T15). */
  clearLevelUp() {
    this.progress.levelUp = false;
    this.progress.streak = 0;
    this.dirty = true;
  }

  private endDelivery() {
    this.delivery = null;
    this.fox.state = 'idle'; this.fox.stateT = 0;
  }

  /** An exact delivery: an egg, or a golden egg for a first try (§3.6.1, D6); the hens stay in the coop yard. */
  private reward(d: Delivery) {
    const p = this.progress;
    d.reward = rewardFor(d.first);
    if (d.reward === 'golden') p.golden++; else p.eggs++;
    p.dayEggs.push(d.reward);
    p.coopHens += d.hens;
    p.tasksDone++;
    p.task = null;
    this.dirty = true;
    this.emit({ type: d.reward === 'golden' ? 'golden-egg' : 'egg', total: p.dayEggs.length });
  }

  /** After `tasks_per_day` tasks: the evening counts the day's eggs one by one (§3.6.3, D7). */
  private startEvening() {
    this.evening = { eggs: [...this.progress.dayEggs], t: 0, shown: 0, done: false };
    this.sackView = null;
    if (this.fox.state === 'give') this.endDelivery();
    this.emit({ type: 'evening', eggs: this.evening.eggs.length });
  }

  /** Ticks into the evening when the count is done, and when a button may start the next day. */
  eveningDoneAt(): number { return ((this.evening?.eggs.length ?? 0) + 1) * T.eveningEggStep; }

  private stepEvening(input: PlayerInput) {
    const e = this.evening!;
    e.t++;
    const due = Math.min(e.eggs.length, Math.floor(e.t / T.eveningEggStep));
    while (e.shown < due) { e.shown++; this.emit({ type: 'evening-egg', n: e.shown, golden: e.eggs[e.shown - 1] === 'golden' }); }
    if (!e.done && e.t >= this.eveningDoneAt()) { e.done = true; this.emit({ type: 'evening-total', n: e.eggs.length }); }
    if (e.done && e.t >= this.eveningDoneAt() + T.eveningHoldTicks && input.any) this.newDay();
  }

  /** A new day: the coop yard empties, the day's eggs start again, a new task (§3.6.3). */
  private newDay() {
    const p = this.progress;
    p.day++;
    p.tasksDone = 0;
    p.dayEggs = [];
    p.coopHens = 0;
    this.evening = null;
    this.dirty = true;
    this.emit({ type: 'day', day: p.day });
    this.startTask();
  }
}
