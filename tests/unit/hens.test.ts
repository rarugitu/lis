import { describe, expect, it } from 'vitest';
import { World } from '../../src/sim/world.ts';
import { circleBlocked, dist, screenToGround } from '../../src/sim/geom.ts';
import { henMaxStep } from '../../src/sim/hens.ts';
import { Random } from '../../src/sim/rng.ts';
import { T, TICK_HZ } from '../../src/sim/tuning.ts';
import type { Hen } from '../../src/sim/types.ts';
import { input, roomWorld, run, STICK } from './helpers.ts';

/** A room world with one hen at (x, y), the fox at the room's middle (10.5, 10.5). */
function oneHen(x: number, y: number, extra: [number, number, string][] = [], state: Hen['state'] = 'peck') {
  const w = roomWorld({}, 21, extra);
  const h = w.addHen(x, y, state);
  return { w, h };
}

/** Random fox input that often chases the nearest hen: a stress test for the hens. */
function chaser(w: World, rnd: Random) {
  let stick = { mx: 0, my: 0 }, hold = 0, wander = 0, at = { x: w.fox.x, y: w.fox.y };
  return () => {
    if (hold-- <= 0) {
      hold = rnd.int(5, 60);
      // Stuck behind a fence or the pond chasing a hen on the far side: wander off for a while.
      if (dist(at.x, at.y, w.fox.x, w.fox.y) < 0.3) wander = 3;
      at = { x: w.fox.x, y: w.fox.y };
      const near = [...w.hens].sort((a, b) => dist(a.x, a.y, w.fox.x, w.fox.y) - dist(b.x, b.y, w.fox.x, w.fox.y))[0];
      if (near && wander-- <= 0 && rnd.chance(0.7)) {
        // Screen direction toward the hen (the inverse of screenToGround).
        const gx = near.x - w.fox.x, gy = near.y - w.fox.y, l = Math.hypot(gx, gy) || 1;
        stick = { mx: (gx - gy) / l * Math.SQRT1_2, my: (gx + gy) / l * Math.SQRT1_2 };
      } else stick = rnd.pick(Object.values(STICK));
    }
    return input({ ...stick });
  };
}

describe('hen states (§3.3 diagram)', () => {
  it('peck → alert when the fox comes within 4 tiles: freezes with a "!" event, then flees', () => {
    const { w, h } = oneHen(15.5, 10.5);
    run(w, 30);
    expect(h.state).toBe('peck');
    w.fox.x = 15.5 - T.hen_alert_radius + 0.1; // just inside the radius
    run(w, 1);
    expect(h.state).toBe('alert');
    expect(w.events).toContainEqual({ type: 'alert', henId: h.id });
    const x = h.x, y = h.y;
    run(w, T.henAlertTicks - 1);
    expect(h.state).toBe('alert');
    expect([h.x, h.y]).toEqual([x, y]);
    run(w, 1);
    expect(h.state).toBe('flee');
    run(w, 30);
    expect(dist(h.x, h.y, w.fox.x, w.fox.y)).toBeGreaterThan(T.hen_alert_radius);
  });
  it('a hen further than 4 tiles keeps pecking', () => {
    const { w, h } = oneHen(15.5, 10.5);
    w.fox.x = 15.5 - T.hen_alert_radius - 0.6;
    run(w, 30);
    expect(h.state).toBe('peck');
  });
  it('flee → tired after hen_flee_time; tired stays put for hen_tired_time, then pecks', () => {
    const { w, h } = oneHen(12.5, 10.5, [], 'flee');
    h.willHide = false;
    run(w, T.hen_flee_time - 1);
    expect(h.state).toBe('flee');
    run(w, 1);
    expect(h.state).toBe('tired');
    const x = h.x, y = h.y;
    // The fox walks right up to it: a tired hen doesn't flee.
    w.fox.x = h.x - 0.8; w.fox.y = h.y;
    run(w, T.hen_tired_time - 1);
    expect(h.state).toBe('tired');
    expect([h.x, h.y]).toEqual([x, y]);
    run(w, 1);
    expect(h.state).toBe('peck');
  });
  it('released: flees for 2 s, then pecks', () => {
    const { w, h } = oneHen(11.5, 10.5, [], 'released');
    run(w, T.henReleasedTicks - 1);
    expect(h.state).toBe('released');
    expect(dist(h.x, h.y, 10.5, 10.5)).toBeGreaterThan(2);
    run(w, 1);
    expect(h.state).toBe('peck');
  });
  it('a fleeing hen near cover ducks in; it comes out after the fox has left', () => {
    // A row of bushes just past the hen.
    const extra: [number, number, string][] = [];
    for (let y = 2; y < 19; y++) extra.push([14, y, 'b']);
    const { w, h } = oneHen(13.2, 10.5, extra);
    w.fox.x = 10.5;
    run(w, 1);
    expect(h.state).toBe('alert');
    h.stateT = T.henAlertTicks - 1;
    let hidden = false;
    for (let i = 0; i < 40 && !hidden; i++) {
      run(w, 1);
      if (h.state === 'flee') h.willHide = true; // the roll said yes
      hidden = h.state === 'hide';
    }
    expect(hidden).toBe(true);
    expect(Math.floor(h.x)).toBe(14);
    expect(w.events.some((e) => e.type === 'hide')).toBe(true);
    // The fox stays near: the hen stays hidden.
    run(w, s5());
    expect(h.state).toBe('hide');
    // The fox goes away: after a moment the hen comes out and pecks.
    w.fox.x = 3.5; w.fox.y = 3.5;
    run(w, T.henHideCalmTicks - 1);
    expect(h.state).toBe('hide');
    run(w, 1);
    expect(h.state).toBe('peck');
  });
  it('runs along a wall instead of into a corner', () => {
    const { w, h } = oneHen(2, 2, [], 'flee');
    h.willHide = false;
    w.fox.x = 4.5; w.fox.y = 4.5; // straight "away" is the corner at (1, 1)
    for (let i = 0; i < TICK_HZ; i++) {
      const x = h.x, y = h.y;
      run(w, 1);
      expect(dist(x, y, h.x, h.y), `tick ${i}`).toBeGreaterThan(henMaxStep * 0.5);
    }
    expect(dist(h.x, h.y, 1, 1)).toBeGreaterThan(2.5);
  });
});

const s5 = () => 5 * TICK_HZ;

describe('hens on the farm (fuzz)', () => {
  it('never faster than 80% of the fox, never overlapping, never off walkable ground; every flee ends in time', () => {
    const w = new World({ seed: 5 });
    const rnd = new Random(8);
    const next = chaser(w, rnd);
    const fleeStart = new Map<number, number>();
    let flees = 0, tired = 0;
    const last = new Map<number, { x: number; y: number }>();
    for (let i = 0; i < 12_000; i++) {
      w.tick(next());
      for (const h of w.hens) {
        const p = last.get(h.id);
        if (p) expect(dist(p.x, p.y, h.x, h.y), `hen ${h.id} tick ${i}`).toBeLessThanOrEqual(henMaxStep + 1e-9);
        last.set(h.id, { x: h.x, y: h.y });
        expect(circleBlocked(w.map, h.x, h.y, T.henRadius)).toBe(false);
        if (h.state === 'flee') { if (!fleeStart.has(h.id)) { fleeStart.set(h.id, i); flees++; } expect(i - fleeStart.get(h.id)!).toBeLessThan(T.hen_flee_time + TICK_HZ); }
        else if (fleeStart.has(h.id)) { fleeStart.delete(h.id); expect(['tired', 'hide']).toContain(h.state); if (h.state === 'tired') tired++; }
      }
      for (let a = 0; a < w.hens.length; a++) {
        const h = w.hens[a];
        expect(dist(h.x, h.y, w.fox.x, w.fox.y), `fox overlaps hen ${h.id} at tick ${i}`).toBeGreaterThanOrEqual(T.foxRadius + T.henRadius - 1e-6);
        for (let b = a + 1; b < w.hens.length; b++) expect(dist(h.x, h.y, w.hens[b].x, w.hens[b].y), `hens overlap at tick ${i}`).toBeGreaterThanOrEqual(2 * T.henRadius - 1e-6);
      }
    }
    expect(flees).toBeGreaterThan(20);
    expect(tired).toBeGreaterThan(5);
    expect(henMaxStep * TICK_HZ).toBeCloseTo(0.8 * T.fox_speed, 9);
  }, 30_000); // a long fuzz run: give it room on a busy machine
  it('keeps 15 free hens: removed hens are back within 10 s, entering far from the fox', () => {
    const w = new World({ seed: 3 });
    expect(w.hens).toHaveLength(T.hens_free);
    for (const h of w.hens.slice(0, 12)) w.removeHen(h.id);
    expect(w.hens).toHaveLength(3);
    let entered = 0;
    for (let i = 0; i < 10 * TICK_HZ; i++) {
      run(w, 1);
      for (const e of w.events) if (e.type === 'hen-enter') {
        entered++;
        const h = w.hen(e.henId)!;
        expect(dist(h.x, h.y, w.fox.x, w.fox.y)).toBeGreaterThanOrEqual(T.henEntryMinFoxDistance);
      }
    }
    expect(entered).toBe(12);
    expect(w.hens).toHaveLength(T.hens_free);
  });
  it('same seed, same input: same hens', () => {
    const play = () => {
      const w = new World({ seed: 21 });
      const rnd = new Random(4);
      const next = chaser(w, rnd);
      for (let i = 0; i < 3000; i++) w.tick(next());
      return w.hens.map((h) => [h.id, h.x, h.y, h.state]);
    };
    expect(play()).toEqual(play());
  });
  it('the pounce assist aims at real hens', () => {
    const { w, h } = oneHen(10.5 + T.grabRadius + 0.15, 10.5, [], 'tired'); // beyond the grab (D74)
    const g = screenToGround(STICK.downRight.mx, STICK.downRight.my); // ground +x
    expect(g.x).toBeCloseTo(1, 9);
    run(w, 1, STICK.downRight);
    run(w, 1, { pounce: true });
    expect(w.fox.pounce?.henId).toBe(h.id);
  });
});
