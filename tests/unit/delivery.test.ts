import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { World } from '../../src/sim/world.ts';
import { countedAt, newProgress, nextQuota, outcomeOf, sanitizeProgress, verdictAt, type Level } from '../../src/sim/delivery.ts';
import { Random } from '../../src/sim/rng.ts';
import { T } from '../../src/sim/tuning.ts';
import type { PlayerInput, WorldEvent } from '../../src/sim/types.ts';
import { dist, groundToScreen } from '../../src/sim/geom.ts';
import { KEY, store } from '../../src/app/storage.ts';
import { input, roomWorld, run, STICK } from './helpers.ts';

/** Put the fox on the gate spot with `hens` in the sack, and give. Returns the events of the whole delivery. */
function deliver(w: World, hens: number, mash = false): WorldEvent[] {
  w.fox.x = w.gate.x; w.fox.y = w.gate.y; w.fox.state = 'idle'; w.fox.sack = hens;
  const events: WorldEvent[] = [];
  run(w, 1, { pounce: true });
  events.push(...w.events);
  expect(w.delivery).not.toBeNull();
  for (let i = 0; w.delivery && i < 10_000; i++) { run(w, 1, mash ? { pounce: true, release: true, sack: true } : {}); events.push(...w.events); }
  return events;
}

/** A started world (the first tick sets the task). */
function started(opts: Parameters<typeof roomWorld>[0] = {}) {
  const w = roomWorld(opts);
  run(w, 1);
  return w;
}

describe('tasks (§3.1)', () => {
  it('1,000 tasks per level stay within its range and never repeat N back to back', () => {
    const rnd = new Random(1);
    for (const level of [1, 2, 3] as Level[]) {
      const [lo, hi] = T.quota_range[level];
      let prev: number | null = null;
      const seen = new Set<number>();
      for (let i = 0; i < 1000; i++) {
        const n = nextQuota(rnd, level, prev);
        expect(n).toBeGreaterThanOrEqual(lo);
        expect(n).toBeLessThanOrEqual(hi);
        expect(n).not.toBe(prev);
        seen.add(n); prev = n;
      }
      expect(seen.size).toBe(hi - lo + 1);
    }
    expect(T.quota_range).toEqual({ 1: [3, 5], 2: [3, 8], 3: [3, 10] });
  });
  it('the world announces a task on its first tick, within the level', () => {
    const w = roomWorld({ level: 3 });
    run(w, 1);
    expect(w.task).not.toBeNull();
    expect(w.events).toContainEqual({ type: 'task', n: w.task!.n });
    expect(w.task!.n).toBeGreaterThanOrEqual(3);
    expect(w.task!.n).toBeLessThanOrEqual(10);
  });
  it('outcome and difference', () => {
    expect(outcomeOf(4, 4)).toEqual({ kind: 'exact', diff: 0 });
    expect(outcomeOf(7, 4)).toEqual({ kind: 'too-many', diff: 3 });
    expect(outcomeOf(3, 4)).toEqual({ kind: 'too-few', diff: -1 });
  });
});

describe('giving the sack (§3.5.1)', () => {
  it('on the gate spot with hens, the pounce button gives instead of pouncing', () => {
    const w = started();
    w.fox.x = w.gate.x; w.fox.y = w.gate.y; w.fox.sack = 2;
    expect(w.canGive()).toBe(true);
    run(w, 1, { pounce: true });
    expect(w.fox.state).toBe('give');
    expect(w.fox.sack).toBe(0);
    expect(w.events).toContainEqual({ type: 'give', hens: 2, n: w.task!.n });
    expect(w.events.some((e) => e.type === 'pounce')).toBe(false);
  });
  it('walking past the gate never delivers; an empty sack never gives', () => {
    const w = started();
    w.fox.x = w.gate.x - 3; w.fox.y = w.gate.y + 0.2; w.fox.sack = 3;
    run(w, 90, STICK.downRight); // ground +x, straight over the gate spot
    expect(w.fox.x).toBeGreaterThan(w.gate.x + 2);
    expect(w.delivery).toBeNull();
    expect(w.fox.sack).toBe(3);
    w.fox.x = w.gate.x; w.fox.y = w.gate.y; w.fox.sack = 0;
    expect(w.canGive()).toBe(false);
    run(w, 1, { pounce: true });
    expect(w.fox.state).toBe('pounce');
  });
  it('next to the farmer, on any side, the pounce button gives too (D71)', () => {
    for (let k = 0; k < 8; k++) {
      const w = started();
      const a = (k * Math.PI) / 4;
      w.fox.x = w.farmer.x + Math.cos(a) * (T.giveRadius - 0.05);
      w.fox.y = w.farmer.y + Math.sin(a) * (T.giveRadius - 0.05);
      w.fox.sack = 2;
      expect(w.canGive()).toBe(true);
      run(w, 1, { pounce: true });
      expect(w.fox.state).toBe('give');
      expect(w.events).toContainEqual({ type: 'give', hens: 2, n: w.task!.n });
    }
  });
  it('on the farm the give zone is the gate spot and the open tiles beside and in front of the farmer (D71)', () => {
    const w = new World({ seed: 1, hensFree: 0 });
    const tiles = w.giveTiles();
    expect(tiles[0]).toEqual(w.map.spots.gate);
    const f = w.map.spots.farmer;
    // The run's fence stands behind him, so not all eight; but more than the gate spot, on more than one side.
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(new Set(tiles.map((t) => Math.sign(t.x - f.x) + ',' + Math.sign(t.y - f.y))).size).toBe(tiles.length);
    for (const t of tiles) {
      expect(w.map.tiles[t.y][t.x].blocked).toBe(false);
      w.fox.x = t.x + 0.5; w.fox.y = t.y + 0.5; w.fox.sack = 1; w.fox.state = 'idle';
      run(w, 1);
      expect(w.canGive()).toBe(true);
    }
  });
  it('a little further from the farmer, off the gate spot, the button pounces', () => {
    const w = started();
    w.fox.x = w.farmer.x + T.giveRadius + 0.1; w.fox.y = w.farmer.y; w.fox.sack = 2;
    expect(w.canGive()).toBe(false);
    run(w, 1, { pounce: true });
    expect(w.fox.state).toBe('pounce');
  });
  it('away from the gate the pounce button pounces', () => {
    const w = started();
    w.fox.sack = 3;
    run(w, 1, { pounce: true });
    expect(w.fox.state).toBe('pounce');
  });
});

describe('the farmer\'s count and the outcomes (§3.5)', () => {
  it('counts one hen per count_step, numbers in order, extras beside the board; can\'t be skipped by mashing', () => {
    for (const mash of [false, true]) {
      const w = started();
      const n = w.task!.n, hens = n + 2;
      w.fox.x = w.gate.x; w.fox.y = w.gate.y; w.fox.sack = hens;
      run(w, 1, { pounce: true });
      const counts: { t: number; n: number; extra: boolean }[] = [];
      let verdict = -1;
      for (let t = 1; t <= verdictAt(hens) + 5; t++) {
        run(w, 1, mash ? { pounce: true, release: true, sack: true, mx: 1 } : {});
        for (const e of w.events) {
          if (e.type === 'count') counts.push({ t, n: e.n, extra: e.extra });
          if (e.type === 'too-many') { verdict = t; expect(e.diff).toBe(2); }
        }
        expect(w.fox.state).toBe('give');
        expect(w.sackView).toBeNull();
      }
      expect(counts.map((c) => c.t)).toEqual([...Array(hens)].map((_, k) => (k + 1) * T.count_step));
      expect(counts.map((c) => c.n)).toEqual([...Array(hens)].map((_, k) => k + 1));
      expect(counts.filter((c) => c.extra).map((c) => c.n)).toEqual([n + 1, n + 2]);
      expect(counts[hens - 1].t).toBe(T.count_step * hens); // the count takes count_step × hens
      expect(verdict).toBe(verdictAt(hens));
      expect(countedAt(T.count_step * 3 - 1, 9)).toBe(2);
    }
  });
  it('exactly N completes the task', () => {
    const w = started();
    const n = w.task!.n;
    const ev = deliver(w, n);
    expect(ev).toContainEqual({ type: 'exactly', n });
    expect(w.progress.tasksDone).toBe(1);
    expect(w.progress.coopHens).toBe(n);
    expect(w.fox.sack).toBe(0);
    expect(w.task!.n).not.toBe(n); // the next task, never the same N
    expect(ev.filter((e) => e.type === 'task')).toHaveLength(1);
  });
  for (const d of [1, -1, 3, -3]) {
    it(`N ${d > 0 ? '+' : '−'} ${Math.abs(d)} returns every hen to the sack`, () => {
      const w = started({ level: 3 });
      w.progress.task = { n: 6, deliveries: 0 };
      const ev = deliver(w, 6 + d);
      expect(ev).toContainEqual({ type: d > 0 ? 'too-many' : 'too-few', diff: Math.abs(d) });
      expect(ev).toContainEqual({ type: 'sack-back', hens: 6 + d });
      expect(w.fox.sack).toBe(6 + d);
      expect(w.fox.state).toBe('idle');
      expect(w.task).toEqual({ n: 6, deliveries: 1 });
      expect(w.progress.tasksDone).toBe(0);
      expect(w.progress.eggs + w.progress.golden).toBe(0);
    });
  }
});

describe('rewards (§3.6.1, D6)', () => {
  it('a golden egg only when the task\'s first delivery was exact', () => {
    const w = started();
    let n = w.task!.n;
    let ev = deliver(w, n);
    expect(ev.some((e) => e.type === 'golden-egg')).toBe(true);
    expect(w.progress).toMatchObject({ golden: 1, eggs: 0, dayEggs: ['golden'] });
    n = w.task!.n;
    deliver(w, n + 1); // wrong first
    ev = deliver(w, n);
    expect(ev).toContainEqual({ type: 'egg', total: 2 });
    expect(w.progress).toMatchObject({ golden: 1, eggs: 1, dayEggs: ['golden', 'egg'] });
  });
});

describe('the day (§3.6.3, D7)', () => {
  it('after the fifth task the evening counts the day\'s eggs, then a button starts a new day', () => {
    const w = started();
    for (let i = 0; i < T.tasks_per_day; i++) {
      if (i === 2) deliver(w, w.task!.n + 1);
      deliver(w, w.task!.n);
    }
    expect(w.evening).not.toBeNull();
    expect(w.task).toBeNull();
    const eggs: WorldEvent[] = [];
    const x = w.fox.x, hens = JSON.stringify(w.hens);
    for (let t = 0; !w.evening!.done; t++) { run(w, 1, { pounce: t % 3 === 0 }); eggs.push(...w.events); }
    expect(eggs.filter((e) => e.type === 'evening-egg').map((e) => e.type === 'evening-egg' && e.golden)).toEqual([true, true, false, true, true]);
    expect(eggs).toContainEqual({ type: 'evening-total', n: 5 });
    expect([w.fox.x, JSON.stringify(w.hens)]).toEqual([x, hens]); // the world stands still in the evening
    run(w, T.eveningHoldTicks - 1, { pounce: true }); // too early: still the evening
    expect(w.evening).not.toBeNull();
    run(w, 1, { pounce: true });
    expect(w.evening).toBeNull();
    expect(w.events).toContainEqual({ type: 'day', day: 2 });
    expect(w.progress).toMatchObject({ day: 2, tasksDone: 0, dayEggs: [], coopHens: 0, golden: 4, eggs: 1 });
    expect(w.task).not.toBeNull();
  });
});

describe('saving (§3.6.4)', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
  });
  afterEach(() => { delete (globalThis as { localStorage?: unknown }).localStorage; });

  it('progress survives a reload: eggs, the day\'s tasks, the coop and the current task', () => {
    const w = started();
    deliver(w, w.task!.n);
    deliver(w, w.task!.n + 1);
    expect(w.dirty).toBe(true);
    store.saveProgress(w.progress);
    expect(mem.has(KEY.progress)).toBe(true);
    const saved = JSON.parse(JSON.stringify(w.progress));
    const again = roomWorld({ seed: 99, progress: store.loadProgress() });
    run(again, 1);
    expect(again.progress).toEqual(saved);
    expect(again.events).toContainEqual({ type: 'task', n: saved.task.n });
    // A golden egg is no longer possible for that task: its first delivery was wrong.
    const ev = deliver(again, saved.task.n);
    expect(ev.some((e) => e.type === 'egg')).toBe(true);
  });
  it('a finished day reloads into the evening', () => {
    const w = roomWorld({ progress: { ...newProgress(), tasksDone: 5, dayEggs: ['egg', 'egg', 'golden', 'egg', 'egg'] } });
    run(w, 1);
    expect(w.evening?.eggs).toHaveLength(5);
  });
  it('settings: the counting level, default 1', () => {
    expect(store.loadSettings().level).toBe(1);
    store.saveSettings({ ...store.loadSettings(), level: 3 });
    expect(store.loadSettings().level).toBe(3);
    mem.set(KEY.settings, '{"level":7}');
    expect(store.loadSettings().level).toBe(1);
  });
  it('broken saves fall back to a fresh start', () => {
    mem.set(KEY.progress, '{not json');
    expect(store.loadProgress()).toEqual(newProgress());
    expect(sanitizeProgress({ eggs: -1, golden: 2.5, day: 0, tasksDone: 9, dayEggs: ['egg', 'x'], task: { n: 'a' } }))
      .toEqual({ ...newProgress(), tasksDone: 5, dayEggs: ['egg'] });
  });
  it('a saved task outside a new level\'s range is replaced', () => {
    const w = roomWorld({ level: 1, progress: { ...newProgress(), task: { n: 9, deliveries: 2 }, lastN: 9 } });
    run(w, 1);
    expect(w.task!.n).toBeLessThanOrEqual(5);
    w.setLevel(3);
    expect(w.task!.n).toBeLessThanOrEqual(5); // still fine on level 3: kept
  });
});

describe('a whole day with input only', () => {
  it('a simple bot catches, releases extras, delivers and finishes the day in an open room', () => {
    const w = roomWorld({ hensFree: 15, seed: 5 });
    const stickTo = (gx: number, gy: number) => {
      const l = Math.hypot(gx, gy) || 1;
      const s = groundToScreen(gx / l, gy / l);
      return { mx: s.x, my: s.y };
    };
    let ticks = 0, wrong = 0;
    const seen = new Set<string>();
    while (w.progress.day === 1 && ticks < 60 * 60 * 15) {
      ticks++;
      const f = w.fox;
      let inp: Partial<PlayerInput> = {};
      if (w.evening) inp = { pounce: ticks % 10 === 0 };
      else if (w.delivery || !w.task) inp = {};
      else if (f.sack > w.task.n) inp = { release: ticks % 30 === 0 };
      else if (f.sack === w.task.n || (f.sack > 0 && wrong === 0 && ticks > 1500)) {
        // Sometimes deliver too few on purpose, to see the farmer hand them back.
        inp = w.canGive() ? { pounce: true } : stickTo(w.gate.x - f.x, w.gate.y - f.y);
      } else {
        const h = [...w.hens].sort((a, b) => dist(a.x, a.y, f.x, f.y) - dist(b.x, b.y, f.x, f.y))[0];
        if (h) {
          const gx = h.x - f.x, gy = h.y - f.y, d = Math.hypot(gx, gy);
          const facing = (gx * f.dirX + gy * f.dirY) / (d || 1);
          inp = d < 1.6 && facing > 0.8 ? { pounce: true } : stickTo(gx, gy);
        }
      }
      w.tick(input(inp));
      for (const e of w.events) {
        seen.add(e.type);
        if (e.type === 'too-few' || e.type === 'too-many') wrong++;
      }
    }
    expect(w.progress.day).toBe(2);
    expect(w.progress.eggs + w.progress.golden).toBe(5);
    for (const t of ['catch', 'give', 'count', 'exactly', 'too-few', 'sack-back', 'egg', 'golden-egg', 'evening', 'evening-egg', 'evening-total', 'day', 'task', 'alert']) expect(seen, t).toContain(t);
    expect(ticks / 60 / 60).toBeLessThan(15); // minutes of play
  });
});
