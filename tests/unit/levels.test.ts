import { describe, expect, it } from 'vitest';
import {
  cornerBoard, frameCell, frameRows, jumble, JUMBLE_GAP, JUMBLE_H, JUMBLE_W, levelRules, nextStreak, sackCountedAt, suggestLevelUp, wrongFeedback,
} from '../../src/sim/levels.ts';
import { outcomeOf, sanitizeProgress, type Level } from '../../src/sim/delivery.ts';
import { T } from '../../src/sim/tuning.ts';
import type { World } from '../../src/sim/world.ts';
import type { WorldEvent } from '../../src/sim/types.ts';
import { roomWorld, run } from './helpers.ts';

describe('what each counting level shows (§6 table)', () => {
  it('task shown as: digit and dots on levels 1 and 2, the digit only on level 3', () => {
    expect([1, 2, 3].map((l) => levelRules(l as Level).dots)).toEqual([true, true, false]);
    expect(cornerBoard(1, 4, 0)).toEqual({ n: 4, cells: 4, filled: 0, extras: 0 });
    expect(cornerBoard(2, 7, 0)).toEqual({ n: 7, cells: 7, filled: 0, extras: 0 });
    expect(cornerBoard(3, 9, 0)).toEqual({ n: 9, cells: 0, filled: 0, extras: 0 });
  });
  it('while hunting, level 1 fills the corner ten-frame with each catch and puts extras beside it', () => {
    expect(cornerBoard(1, 4, 1).filled).toBe(1);
    expect(cornerBoard(1, 4, 4)).toEqual({ n: 4, cells: 4, filled: 4, extras: 0 });
    expect(cornerBoard(1, 4, 6)).toEqual({ n: 4, cells: 4, filled: 4, extras: 2 });
    expect(cornerBoard(1, 3, 12).extras).toBe(9);
    // Level 2 has no counter, level 3 neither.
    expect(cornerBoard(2, 4, 6)).toMatchObject({ filled: 0, extras: 0 });
    expect(cornerBoard(3, 4, 6)).toMatchObject({ filled: 0, extras: 0 });
  });
  it('the sack: a tidy ten-frame counted aloud on levels 1 and 2, a jumble with no count on level 3', () => {
    expect([1, 2, 3].map((l) => levelRules(l as Level).sackLayout)).toEqual(['frame', 'frame', 'jumble']);
    expect([1, 2, 3].map((l) => levelRules(l as Level).sackCount)).toEqual([true, true, false]);
    expect(sackCountedAt(2, T.count_step * 3, 5)).toBe(3);
    expect(sackCountedAt(2, T.count_step * 30, 5)).toBe(5);
    expect(sackCountedAt(3, T.count_step * 30, 5)).toBe(0);
  });
  it('a wrong delivery: the difference as hens with a sign on levels 1 and 2, only too many / too few on level 3', () => {
    expect(wrongFeedback(1, outcomeOf(6, 4))).toEqual({ kind: 'difference', sign: '-', count: 2 });
    expect(wrongFeedback(2, outcomeOf(3, 6))).toEqual({ kind: 'difference', sign: '+', count: 3 });
    expect(wrongFeedback(3, outcomeOf(9, 4))).toEqual({ kind: 'mark', tooMany: true });
    expect(wrongFeedback(3, outcomeOf(1, 4))).toEqual({ kind: 'mark', tooMany: false });
    for (const l of [1, 2, 3] as Level[]) expect(wrongFeedback(l, outcomeOf(5, 5))).toBeNull();
  });
});

describe('the sack view layouts (§3.4.4)', () => {
  it('rows of five: two rows up to 10 hens, a third row for 11–12', () => {
    expect([1, 5, 10, 11, 12].map(frameRows)).toEqual([2, 2, 2, 3, 3]);
    expect([0, 4, 5, 9, 10, 11].map(frameCell)).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 1 }, { x: 4, y: 1 }, { x: 0, y: 2 }, { x: 1, y: 2 }]);
  });
  it('the jumble fits the frame, keeps hens apart, is not in rows, and holds still for a seed', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const j = jumble(T.sack_capacity, seed);
      expect(j).toHaveLength(T.sack_capacity);
      for (const c of j) { expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x).toBeLessThanOrEqual(JUMBLE_W - 1); expect(c.y).toBeGreaterThanOrEqual(0); expect(c.y).toBeLessThanOrEqual(JUMBLE_H - 1); }
      j.forEach((a, i) => j.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(JUMBLE_GAP)));
      expect(new Set(j.map((c) => Math.round(c.y * 100))).size).toBeGreaterThan(3);
      expect(jumble(T.sack_capacity, seed)).toEqual(j);
    }
  });
  it('opening the sack on levels 1 and 2 fires `count` events one by one; level 3 counts nothing', () => {
    for (const level of [1, 2, 3] as Level[]) {
      const w = roomWorld({ level });
      run(w, 1);
      w.fox.sack = 4;
      run(w, 1, { sack: true });
      expect(w.sackView).not.toBeNull();
      const counts: WorldEvent[] = [];
      for (let i = 0; i < T.count_step * 6; i++) { run(w, 1); counts.push(...w.events.filter((e) => e.type === 'count')); }
      if (level === 3) expect(counts).toEqual([]);
      else expect(counts).toEqual([1, 2, 3, 4].map((n) => ({ type: 'count', n, extra: false, sack: true })));
      expect(w.sackView!.counted).toBe(level === 3 ? 0 : 4);
      run(w, 1, { pounce: true });
      expect(w.sackView).toBeNull();
    }
  });
});

/** Put the fox on the gate spot with `hens`, give, and run until the farmer is done. Returns the events. */
function deliver(w: World, hens: number): WorldEvent[] {
  w.progress.tasksDone = 0; // never reach the evening here
  w.fox.x = w.gate.x; w.fox.y = w.gate.y; w.fox.state = 'idle'; w.fox.sack = hens;
  const events: WorldEvent[] = [];
  run(w, 1, { pounce: true });
  expect(w.delivery).not.toBeNull();
  for (let i = 0; w.delivery && i < 10_000; i++) { run(w, 1); events.push(...w.events); }
  w.fox.sack = 0;
  return events;
}
const exact = (w: World) => deliver(w, w.task!.n);
const wrong = (w: World) => deliver(w, w.task!.n + 1);
const ups = (ev: WorldEvent[]) => ev.filter((e) => e.type === 'level-up');

describe('the level-up suggestion (§6)', () => {
  it('the streak counts exact first tries and drops to 0 on anything else', () => {
    expect(nextStreak(0, outcomeOf(4, 4), true)).toBe(1);
    expect(nextStreak(2, outcomeOf(4, 4), true)).toBe(3);
    expect(nextStreak(2, outcomeOf(4, 4), false)).toBe(0);
    expect(nextStreak(2, outcomeOf(5, 4), true)).toBe(0);
    expect([suggestLevelUp(1, 2), suggestLevelUp(1, 3), suggestLevelUp(2, 3), suggestLevelUp(3, 9)]).toEqual([false, true, true, false]);
  });
  it('rises after exactly 3 exact first-try deliveries in a row, once, and never changes the level', () => {
    const w = roomWorld({ level: 1 });
    run(w, 1);
    expect(ups(exact(w))).toEqual([]);
    expect(ups(exact(w))).toEqual([]);
    expect(w.progress.levelUp).toBe(false);
    expect(ups(exact(w))).toEqual([{ type: 'level-up', level: 1 }]);
    expect(w.progress.levelUp).toBe(true);
    expect(w.level).toBe(1);
    expect(ups(exact(w))).toEqual([]); // raised once
    expect(w.progress.levelUp).toBe(true);
  });
  it('resets on a miss: a wrong delivery, and the exact retry after it, start the run again', () => {
    const w = roomWorld({ level: 2 });
    run(w, 1);
    exact(w); exact(w);
    expect(w.progress.streak).toBe(2);
    wrong(w);
    expect(w.progress.streak).toBe(0);
    exact(w); // the same task, second try: an egg, but no streak
    expect(w.progress.streak).toBe(0);
    exact(w); exact(w);
    expect(w.progress.levelUp).toBe(false);
    expect(ups(exact(w))).toHaveLength(1);
  });
  it('never on level 3; changing the level or dismissing it lowers the flag', () => {
    const w3 = roomWorld({ level: 3 });
    run(w3, 1);
    for (let i = 0; i < 4; i++) expect(ups(exact(w3))).toEqual([]);
    expect(w3.progress.levelUp).toBe(false);
    const w = roomWorld({ level: 1 });
    run(w, 1);
    exact(w); exact(w); exact(w);
    w.setLevel(2);
    expect(w.progress).toMatchObject({ levelUp: false, streak: 0 });
    exact(w); exact(w); exact(w);
    expect(w.progress.levelUp).toBe(true);
    w.clearLevelUp();
    expect(w.progress).toMatchObject({ levelUp: false, streak: 0 });
  });
  it('the streak and the flag are saved with the progress', () => {
    expect(sanitizeProgress({ streak: 2, levelUp: true })).toMatchObject({ streak: 2, levelUp: true });
    expect(sanitizeProgress({ streak: -1, levelUp: 'yes' })).toMatchObject({ streak: 0, levelUp: false });
    expect(sanitizeProgress(null)).toMatchObject({ streak: 0, levelUp: false });
  });
});
