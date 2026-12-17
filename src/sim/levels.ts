/**
 * The three counting levels (PRD §6, D9): what the child sees at each level, as pure rules the renderer follows
 * (task T08), the sack view's layouts, and the level-up suggestion. Plain TypeScript, no Phaser (CLAUDE.md).
 */
import { T } from './tuning.ts';
import { rng } from './rng.ts';
import type { Level, Outcome } from './delivery.ts';

/** What a counting level shows (§6 counting-levels table). */
export interface LevelRules {
  /** The task is shown with N dots in a ten-frame next to the digit (levels 1, 2); level 3 shows the digit only. */
  dots: boolean;
  /** While hunting, the corner ten-frame of N slots fills with each catch and extras stand beside it (level 1). */
  liveFrame: boolean;
  /** The sack view lines the hens up in a ten-frame (levels 1, 2) or shows them in a jumble (level 3). */
  sackLayout: 'frame' | 'jumble';
  /** Opening the sack counts the hens aloud, one by one (`count` events; levels 1, 2). */
  sackCount: boolean;
  /** A wrong delivery shows the difference as hen icons with a sign (levels 1, 2), or only "too many"/"too few". */
  wrong: 'difference' | 'mark';
}

const RULES: Record<Level, LevelRules> = {
  1: { dots: true, liveFrame: true, sackLayout: 'frame', sackCount: true, wrong: 'difference' },
  2: { dots: true, liveFrame: false, sackLayout: 'frame', sackCount: true, wrong: 'difference' },
  3: { dots: false, liveFrame: false, sackLayout: 'jumble', sackCount: false, wrong: 'mark' },
};

export const levelRules = (level: Level): LevelRules => RULES[level];

/** The small task board in the screen corner during the hunt (§3.1.3, §6 "While hunting"). */
export interface CornerBoard {
  /** The digit: how many hens the farmer asked for. */
  n: number;
  /** Ten-frame cells next to the digit (0 on level 3: digit only). */
  cells: number;
  /** Of those cells, how many hold a caught hen (level 1's live ten-frame); the rest show a dot. */
  filled: number;
  /** Hens in the sack beyond N, standing beside the board (level 1). */
  extras: number;
}

export function cornerBoard(level: Level, n: number, sack: number): CornerBoard {
  const r = levelRules(level);
  const live = r.liveFrame ? Math.max(0, sack) : 0;
  return { n, cells: r.dots ? n : 0, filled: Math.min(live, n), extras: Math.max(0, live - n) };
}

/**
 * How the farmer's board shows a delivery (§3.5, §6). Levels 1 and 2 put the hens on N slots and stand the extras
 * beside the board, so the difference can be seen; level 3 has no slots (they would show N as dots), so the counted
 * hens just line up beside the digit (D25).
 */
export const boardSlots = (level: Level) => levelRules(level).dots;

/** What the board shows after a wrong delivery (§3.5.5, §6). */
export type WrongFeedback =
  /** The difference as `count` hen icons: "−" too many (take away), "+" too few (catch more). */
  | { kind: 'difference'; sign: '-' | '+'; count: number }
  /** Only whether it was too many or too few (level 3). */
  | { kind: 'mark'; tooMany: boolean };

export function wrongFeedback(level: Level, outcome: Outcome): WrongFeedback | null {
  if (outcome.kind === 'exact') return null;
  const tooMany = outcome.diff > 0;
  if (levelRules(level).wrong === 'mark') return { kind: 'mark', tooMany };
  return { kind: 'difference', sign: tooMany ? '-' : '+', count: Math.abs(outcome.diff) };
}

// ------------------------------------------------------------------ the sack view (§3.4.4, §6)

/** A cell position in the sack view, in cells: column and row of the ten-frame, or a spot in the jumble. */
export interface Cell { x: number; y: number }

/**
 * The tidy ten-frame (§3.4.4): rows of five, two rows for 1–10, a third row for 11–12. Cells of the whole frame
 * (always the full rows, so empty cells show how many more fit in a row), and where hen i (0-based) sits.
 */
export function frameRows(hens: number): number { return hens > 10 ? 3 : 2; }
export const frameCell = (i: number): Cell => ({ x: i % 5, y: Math.floor(i / 5) });

/**
 * The jumble of level 3: `hens` spots scattered over the frame's 5 × 3 cell footprint (centres within
 * 0..JUMBLE_W − 1, 0..JUMBLE_H − 1), never in rows, at least `JUMBLE_GAP` cells apart so each hen can still be
 * counted (best of many random candidates, the one furthest from the others). The same seed gives the same jumble,
 * so it holds still while the view is open.
 */
export const JUMBLE_W = 5;
export const JUMBLE_H = 3;
export const JUMBLE_GAP = 0.7;

export function jumble(hens: number, seed: number): Cell[] {
  const r = rng(seed);
  // Usually the first try works; a crowded try starts again with the next numbers of the same seed.
  for (let attempt = 0; ; attempt++) {
    const out: Cell[] = [];
    let ok = true;
    for (let i = 0; i < hens; i++) {
      let best: Cell = { x: 0, y: 0 }, bestGap = -1;
      for (let k = 0; k < 150; k++) {
        const c = { x: r() * (JUMBLE_W - 1), y: r() * (JUMBLE_H - 1) };
        const gap = out.reduce((m, o) => Math.min(m, Math.hypot(o.x - c.x, o.y - c.y)), Infinity);
        if (gap > bestGap) { bestGap = gap; best = c; }
        if (gap >= JUMBLE_GAP * 1.4) break; // plenty of room: keep it random
      }
      if (bestGap < JUMBLE_GAP) ok = false;
      out.push(best);
    }
    if (ok || attempt >= 50) return out;
  }
}

/** Hens counted aloud `t` ticks after the sack view opened (levels 1, 2): one per `count_step`, as the farmer does. */
export const sackCountedAt = (level: Level, t: number, hens: number) => (levelRules(level).sackCount ? Math.min(hens, Math.floor(t / T.count_step)) : 0);

// ------------------------------------------------------------------ the level-up suggestion (§6)

/**
 * The run of exact first-try deliveries (§6): +1 for an exact first delivery, back to 0 for anything else (a wrong
 * delivery, or an exact one after a wrong one).
 */
export function nextStreak(streak: number, outcome: Outcome, firstDelivery: boolean): number {
  return outcome.kind === 'exact' && firstDelivery ? streak + 1 : 0;
}

/** Should the parent screen suggest moving up a level (§6)? After `levelUpStreak` in a row, and not on level 3. */
export const suggestLevelUp = (level: Level, streak: number) => level < 3 && streak >= T.levelUpStreak;
