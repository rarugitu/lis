import { describe, expect, it } from 'vitest';
import { aStar, blockedFn, lineClear, nearestReachable, planPath, reachable } from '../../src/sim/path.ts';
import { pickTap, TapMove, type TapGoal } from '../../src/sim/tapmove.ts';
import { parseMap, tileCenter } from '../../src/sim/map.ts';
import { FARM_LAYOUT } from '../../src/data/farm.ts';
import { World } from '../../src/sim/world.ts';
import { Random } from '../../src/sim/rng.ts';
import { T } from '../../src/sim/tuning.ts';
import { input, room, roomWorld, STICK } from './helpers.ts';
import type { PlayerInput } from '../../src/sim/types.ts';

const farm = parseMap(FARM_LAYOUT);
const R = T.foxRadius + 0.05;

/** Run the world with tap-to-move steering for up to `max` ticks, or until the run ends. Returns the ticks used. */
function drive(w: World, tm: TapMove, max: number, each: (i: number) => Partial<PlayerInput> = () => ({})): number {
  let i = 0;
  for (; i < max && tm.active; i++) w.tick(tm.steer(w, input(each(i))));
  return i;
}

describe('A* on the collision grid (§5, task T09)', () => {
  it('finds the shortest 8-neighbour path in the open', () => {
    const m = room(21);
    const b = blockedFn(m);
    const p = aStar(m.cols, m.rows, b, { x: 2, y: 2 }, { x: 12, y: 7 })!;
    expect(p[0]).toEqual({ x: 2, y: 2 });
    expect(p.at(-1)).toEqual({ x: 12, y: 7 });
    expect(p).toHaveLength(11); // 5 diagonal steps and 5 straight ones
    for (let i = 1; i < p.length; i++) expect(Math.max(Math.abs(p[i].x - p[i - 1].x), Math.abs(p[i].y - p[i - 1].y))).toBe(1);
  });
  it('never cuts a corner past a blocking tile', () => {
    // Two rocks touching at a corner: the diagonal between them is closed.
    const m = room(21, [[10, 10, 'r'], [11, 11, 'r']]);
    const b = blockedFn(m);
    const p = aStar(m.cols, m.rows, b, { x: 11, y: 10 }, { x: 10, y: 11 })!;
    expect(p.length).toBeGreaterThan(2);
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], c = p[i], dx = c.x - a.x, dy = c.y - a.y;
      if (dx && dy) { expect(b(a.x + dx, a.y)).toBe(false); expect(b(a.x, a.y + dy)).toBe(false); }
      expect(b(c.x, c.y)).toBe(false);
    }
    // A single rock: running diagonally past its corner is not allowed either.
    const one = room(21, [[10, 10, 'r']]);
    const q = aStar(one.cols, one.rows, blockedFn(one), { x: 9, y: 10 }, { x: 10, y: 9 })!;
    expect(q).toHaveLength(3);
  });
  it('an unreachable target goes to the nearest reachable tile', () => {
    // A closed fence pen in the middle of a room.
    const pen: [number, number, string][] = [];
    for (let i = 6; i <= 12; i++) pen.push([i, 6, '#'], [i, 12, '#'], [6, i, '#'], [12, i, '#']);
    const m = room(21, pen);
    const b = blockedFn(m);
    expect(aStar(m.cols, m.rows, b, { x: 2, y: 2 }, { x: 9, y: 9 })).toBeNull();
    expect(reachable(m.cols, b, { x: 2, y: 2 }).has(9 * m.cols + 9)).toBe(false);
    const near = nearestReachable(m.cols, b, { x: 2, y: 2 }, { x: 9.5, y: 7.5 })!;
    expect(near).toEqual({ x: 9, y: 5 });
    const p = planPath(m, { x: 2.5, y: 2.5 }, { x: 9.5, y: 9.5 }, { radius: R })!;
    const end = p.at(-1)!;
    expect(b(Math.floor(end.x), Math.floor(end.y))).toBe(false);
    expect(Math.hypot(end.x - 9.5, end.y - 9.5)).toBeLessThanOrEqual(4.01); // just outside the fence
    // A tap on the pond goes to its shore.
    const pond = planPath(farm, tileCenter(farm.spots.start), { x: 37.5, y: 36.5 }, { radius: R })!;
    const shore = pond.at(-1)!;
    expect(farm.blocked[Math.floor(shore.y)][Math.floor(shore.x)]).toBe(false);
    expect(Math.hypot(shore.x - 37.5, shore.y - 36.5)).toBeLessThan(7);
  });
  it('straightened paths keep clear of walls, and the whole farm is reachable from the start', () => {
    const start = tileCenter(farm.spots.start);
    const b = blockedFn(farm, [farm.spots.farmer]);
    const rnd = new Random(5);
    for (let i = 0; i < 200; i++) {
      const to = { x: rnd.range(1, 47), y: rnd.range(1, 47) };
      const p = planPath(farm, start, to, { radius: R, closed: [farm.spots.farmer] });
      expect(p).not.toBeNull();
      let at = start;
      for (const q of p!) { expect(lineClear(farm, b, at, q, T.foxRadius)).toBe(true); at = q; }
    }
  });
});

describe('tap-to-move in the world (§5)', () => {
  it('a tap anywhere reachable gets the fox there without getting stuck (farm map, 60 taps)', () => {
    const w = new World({ seed: 3, hensFree: 0 });
    const tm = new TapMove();
    const rnd = new Random(11);
    const b = blockedFn(farm, [farm.spots.farmer]);
    const reach = reachable(farm.cols, b, farm.spots.start);
    let taps = 0;
    while (taps < 60) {
      const to = { x: rnd.range(2, 46), y: rnd.range(2, 46) };
      if (!reach.has(Math.floor(to.y) * farm.cols + Math.floor(to.x))) continue;
      taps++;
      tm.start(w, { kind: 'ground', ...to });
      const end = tm.path.at(-1)!;
      const ticks = drive(w, tm, 60 * 40);
      expect(tm.active).toBe(false);
      expect(ticks).toBeLessThan(60 * 40);
      expect(Math.hypot(w.fox.x - end.x, w.fox.y - end.y)).toBeLessThan(0.25);
      expect(Math.hypot(w.fox.x - to.x, w.fox.y - to.y)).toBeLessThan(0.9);
    }
  });
  it('an unreachable tap (the hens\' run, the pond) ends on the nearest reachable tile', () => {
    const w = new World({ seed: 3, hensFree: 0 });
    const tm = new TapMove();
    for (const to of [{ x: 25.5, y: 21.5 }, { x: 37.5, y: 36.5 }]) {
      tm.start(w, { kind: 'ground', ...to });
      const end = tm.path.at(-1)!;
      drive(w, tm, 60 * 40);
      expect(Math.hypot(w.fox.x - end.x, w.fox.y - end.y)).toBeLessThan(0.25);
      expect(farm.blocked[Math.floor(w.fox.y)][Math.floor(w.fox.x)]).toBe(false);
    }
  });
  it('a tapped hen is chased and caught without pressing pounce', () => {
    for (const state of ['peck', 'tired', 'flee'] as const) {
      for (let seed = 1; seed <= 5; seed++) {
        const w = roomWorld({ seed }, 25);
        w.tick(input());
        const h = w.addHen(w.fox.x + 6, w.fox.y - 5, state);
        const tm = new TapMove();
        tm.start(w, { kind: 'hen', id: h.id });
        drive(w, tm, 60 * 30);
        expect(w.fox.sack).toBe(1);
        expect(w.hen(h.id)).toBeUndefined();
        expect(tm.active).toBe(false);
      }
    }
  });
  it('a tapped hen behind a fence is chased around it', () => {
    const fence: [number, number, string][] = [];
    for (let i = 3; i <= 18; i++) fence.push([i, 8, '#']);
    const w = roomWorld({ seed: 2 }, 21, fence);
    w.tick(input());
    const h = w.addHen(10.5, 4.5, 'tired');
    h.stateT = -60 * 60; // stays sitting
    const tm = new TapMove();
    tm.start(w, { kind: 'hen', id: h.id });
    drive(w, tm, 60 * 20);
    expect(w.fox.sack).toBe(1);
  });
  it('a tap on the gate takes the fox there; then the give prompt works as usual', () => {
    const w = new World({ seed: 3, hensFree: 0 });
    w.tick(input());
    w.fox.x = 10.5; w.fox.y = 30.5; w.fox.sack = 3;
    const tm = new TapMove();
    tm.start(w, pickTap(w, w.gate));
    expect(tm.goal).toEqual({ kind: 'gate' });
    drive(w, tm, 60 * 20);
    expect(w.canGive()).toBe(true);
    w.tick(input({ pounce: true }));
    expect(w.delivery).not.toBeNull();
  });
  it('moving by hand cancels a run; buttons don\'t', () => {
    const w = roomWorld();
    w.tick(input());
    const tm = new TapMove();
    tm.start(w, { kind: 'ground', x: 3.5, y: 3.5 });
    w.tick(tm.steer(w, input({ release: true })));
    expect(tm.active).toBe(true);
    const out = tm.steer(w, input(STICK.left));
    expect(tm.active).toBe(false);
    expect([out.mx, out.my]).toEqual([STICK.left.mx, STICK.left.my]);
  });
  it('what a tap means: a hen near it, the gate or the farmer, else the ground', () => {
    const w = roomWorld();
    w.tick(input());
    const h = w.addHen(5.5, 15.5);
    const at = (x: number, y: number): TapGoal => pickTap(w, { x, y });
    expect(at(5.5 + 0.8, 15.5 - 0.6)).toEqual({ kind: 'hen', id: h.id });
    expect(at(w.gate.x + 0.3, w.gate.y)).toEqual({ kind: 'gate' });
    expect(at(w.farmer.x, w.farmer.y + 0.5)).toEqual({ kind: 'gate' });
    expect(at(15.5, 15.5)).toEqual({ kind: 'ground', x: 15.5, y: 15.5 });
  });
});
