/**
 * The farmer's tasks, the delivery and the day (PRD §2, §3.1, §3.5, §3.6): pure rules and the saved progress.
 * The world (src/sim/world.ts) runs them tick by tick.
 */
import { T } from './tuning.ts';
import type { Random } from './rng.ts';

/** Counting level (§6, D9): 1 "Show me", 2 "Count with me", 3 "On my own". A parent setting. */
export type Level = 1 | 2 | 3;
export const LEVELS: readonly Level[] = [1, 2, 3];

export type EggKind = 'egg' | 'golden';

export type OutcomeKind = 'exact' | 'too-many' | 'too-few';
/** How a delivery went (§3.5.3). `diff` is delivered − asked: positive too many, negative too few. */
export interface Outcome { kind: OutcomeKind; diff: number }

export function outcomeOf(delivered: number, asked: number): Outcome {
  const diff = delivered - asked;
  return { kind: diff === 0 ? 'exact' : diff > 0 ? 'too-many' : 'too-few', diff };
}

/** N for a new task: random within the level's `quota_range`, never the same as the last one (§3.1.1). */
export function nextQuota(rnd: Random, level: Level, prev: number | null): number {
  const [lo, hi] = T.quota_range[level];
  const options: number[] = [];
  for (let n = lo; n <= hi; n++) if (n !== prev) options.push(n);
  return rnd.pick(options);
}

export const inQuota = (level: Level, n: number) => n >= T.quota_range[level][0] && n <= T.quota_range[level][1];

/** An exact delivery earns an egg; a golden egg instead when it was the task's first delivery (§3.6.1, D6). */
export const rewardFor = (firstDelivery: boolean): EggKind => (firstDelivery ? 'golden' : 'egg');

export interface Task {
  /** How many hens the farmer asks for. */
  n: number;
  /** Deliveries made for this task so far. */
  deliveries: number;
}

/** The farmer's count, step by step (§3.5). Phases: count → verdict → back (wrong) or celebrate (exact). */
export interface Delivery {
  task: Task;
  /** Hens handed over. */
  hens: number;
  outcome: Outcome;
  /** Was it the task's first delivery (golden egg if exact)? */
  first: boolean;
  phase: 'count' | 'verdict' | 'back' | 'celebrate';
  /** Ticks since the hand-over, and since the current phase began. */
  t: number;
  phaseT: number;
  /** Hens counted so far: the first `min(counted, n)` stand on the board's slots, the rest beside it. */
  counted: number;
  /** The egg earned (celebrate only). */
  reward: EggKind | null;
}

/** Hens counted `t` ticks after the hand-over: one per `count_step`, the first one `count_step` in (§3.5.2). */
export const countedAt = (t: number, hens: number) => Math.min(hens, Math.floor(t / T.count_step));

/** Ticks from the hand-over until the farmer says how it went. */
export const verdictAt = (hens: number) => hens * T.count_step + T.verdictDelay;

/** The evening scene (§3.6.3): the day's eggs counted one by one, then a button starts the next day. */
export interface Evening {
  eggs: EggKind[];
  t: number;
  /** Eggs shown so far. */
  shown: number;
  /** All counted; a button now starts the next day. */
  done: boolean;
}

/** Everything saved on the device (§3.6.4): eggs, and the day's progress. The counting level is a setting. */
export interface Progress {
  /** Totals over all days. */
  eggs: number;
  golden: number;
  /** Day number, from 1. */
  day: number;
  /** Tasks finished today. */
  tasksDone: number;
  /** Today's eggs in order, for the evening count. */
  dayEggs: EggKind[];
  /** Hens returned to the coop yard today (§3.6.2). */
  coopHens: number;
  /** The task in progress, if any. */
  task: Task | null;
  /** The last N asked, so the next task differs (§3.1.1). */
  lastN: number | null;
  /** Exact first-try deliveries in a row on the current level (§6, task T08). */
  streak: number;
  /** The parent screen should suggest the next counting level (§6); never changes the level by itself (D24). */
  levelUp: boolean;
}

export const newProgress = (): Progress => ({ eggs: 0, golden: 0, day: 1, tasksDone: 0, dayEggs: [], coopHens: 0, task: null, lastN: null, streak: 0, levelUp: false });

/** Make saved progress safe to use: anything missing or broken falls back to a fresh start for that field. */
export function sanitizeProgress(raw: unknown): Progress {
  const p = newProgress();
  if (!raw || typeof raw !== 'object') return p;
  const r = raw as Record<string, unknown>;
  const count = (v: unknown, min = 0) => (typeof v === 'number' && Number.isInteger(v) && v >= min ? v : null);
  p.eggs = count(r.eggs) ?? 0;
  p.golden = count(r.golden) ?? 0;
  p.day = count(r.day, 1) ?? 1;
  p.tasksDone = Math.min(T.tasks_per_day, count(r.tasksDone) ?? 0);
  p.dayEggs = Array.isArray(r.dayEggs) ? r.dayEggs.filter((e): e is EggKind => e === 'egg' || e === 'golden').slice(0, T.tasks_per_day) : [];
  p.coopHens = count(r.coopHens) ?? 0;
  const t = r.task as Record<string, unknown> | null | undefined;
  const n = count(t?.n, 1), d = count(t?.deliveries);
  p.task = n !== null && d !== null ? { n, deliveries: d } : null;
  p.lastN = count(r.lastN, 1);
  p.streak = count(r.streak) ?? 0;
  p.levelUp = r.levelUp === true;
  return p;
}
