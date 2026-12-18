import { describe, expect, it } from 'vitest';
import { World } from '../../src/sim/world.ts';
import { faceFox, sackStage } from '../../src/sim/fox.ts';
import { dist } from '../../src/sim/geom.ts';
import { Random } from '../../src/sim/rng.ts';
import { T, TICK_HZ } from '../../src/sim/tuning.ts';
import type { HenState } from '../../src/sim/types.ts';
import { roomWorld, run, STICK } from './helpers.ts';

describe('catching (§3.2.2, §3.3.4)', () => {
  it('a hen inside the assist cone and range (beyond the grab) is caught at least 9 times in 10 (1,000 randomized pounces)', () => {
    const rnd = new Random(2024);
    const states: HenState[] = ['peck', 'alert', 'flee', 'tired', 'released'];
    let caught = 0;
    for (let i = 0; i < 1000; i++) {
      const w = roomWorld({ seed: i });
      const f = w.fox;
      const a = rnd.range(0, Math.PI * 2);
      faceFox(f, Math.cos(a), Math.sin(a));
      const off = rnd.range(-T.pounce_assist.deg, T.pounce_assist.deg) * Math.PI / 180;
      const d = rnd.range(T.grabRadius + 0.02, T.pounce_assist.range); // closer ones are grabbed (D70)
      const h = w.addHen(f.x + Math.cos(a + off) * d, f.y + Math.sin(a + off) * d, rnd.pick(states));
      h.stateT = rnd.int(0, 60);
      run(w, 1, { pounce: true });
      expect(f.pounce?.henId).toBe(h.id);
      run(w, T.pounceTicks);
      if (f.sack === 1) caught++;
    }
    expect(caught).toBeGreaterThanOrEqual(900);
  });
  it('catching removes the hen, fills the sack, fires `catch`, pauses briefly, then gives control back', () => {
    const w = roomWorld();
    const h = w.addHen(10.5 + T.grabRadius + 0.15, 10.5, 'tired'); // beyond the grab: a leap
    run(w, 1, STICK.downRight);
    run(w, 1, { pounce: true });
    run(w, T.pounceTicks);
    expect(w.fox.sack).toBe(1);
    expect(w.hen(h.id)).toBeUndefined();
    expect(w.events).toContainEqual(expect.objectContaining({ type: 'catch', henId: h.id, sack: 1 }));
    expect(w.fox.state).toBe('catch');
    run(w, T.catchTicks);
    expect(w.fox.state).toBe('idle');
  });
  it('a pounce into a bush catches the hen hiding there', () => {
    const w = roomWorld({}, 21, [[12, 10, 'b']]);
    const h = w.addHen(12.5, 10.5, 'hide');
    h.cover = { x: 12, y: 10 };
    run(w, 1, STICK.downRight);
    run(w, 1, { pounce: true });
    run(w, T.pounceTicks);
    expect(w.fox.sack).toBe(1);
  });
  it('the button grabs a hen right next to the fox, whichever way it faces, without a leap (D70)', () => {
    for (let k = 0; k < 8; k++) {
      const w = roomWorld();
      const f = w.fox;
      faceFox(f, 1, 1); // facing away from most of these hens
      const a = (k * Math.PI) / 4;
      const h = w.addHen(f.x + Math.cos(a) * (T.grabRadius - 0.1), f.y + Math.sin(a) * (T.grabRadius - 0.1), 'peck');
      run(w, 1, { pounce: true });
      expect(f.sack).toBe(1);
      expect(w.hen(h.id)).toBeUndefined();
      expect(w.events).toContainEqual(expect.objectContaining({ type: 'catch', henId: h.id, sack: 1 }));
      expect(w.events.some((e) => e.type === 'pounce')).toBe(false);
      expect(f.state).toBe('catch');
      expect(f.dirX * Math.cos(a) + f.dirY * Math.sin(a)).toBeGreaterThan(0.99); // turned to the hen
      run(w, T.catchTicks);
      expect(f.state).toBe('idle');
    }
  });
  it('the grab takes the nearest hen, hidden ones too; beyond `grabRadius` the button leaps as before', () => {
    const w = roomWorld({}, 21, [[11, 10, 'b']]);
    const f = w.fox;
    const hidden = w.addHen(11.3, 10.2, 'hide');
    hidden.cover = { x: 11, y: 10 };
    const far = w.addHen(f.x - 1, f.y, 'peck');
    run(w, 1, { pounce: true });
    expect(w.hen(hidden.id)).toBeUndefined();
    expect(w.hen(far.id)).toBeDefined();
    run(w, T.catchTicks);
    w.removeHen(far.id);
    const ahead = w.addHen(f.x + T.grabRadius + 0.1, f.y, 'tired');
    faceFox(f, 1, 0);
    run(w, 1, { pounce: true });
    expect(f.state).toBe('pounce');
    expect(f.pounce?.henId).toBe(ahead.id);
  });
  it('with a full sack nothing is grabbed: the pounce runs and the hen bounces off (§3.4.3)', () => {
    const w = roomWorld();
    const f = w.fox;
    f.sack = T.sack_capacity;
    faceFox(f, 1, 0);
    const h = w.addHen(f.x + 0.8, f.y, 'tired');
    run(w, 1, { pounce: true });
    expect(f.state).toBe('pounce');
    run(w, T.pounceTicks);
    expect(f.sack).toBe(T.sack_capacity);
    expect(w.hen(h.id)).toBeDefined();
  });
  it('a pounce on nothing catches nothing', () => {
    const w = roomWorld();
    w.addHen(7, 10.5, 'tired'); // behind the fox
    run(w, 1, STICK.downRight);
    run(w, 1, { pounce: true });
    run(w, T.pounceTicks);
    expect(w.fox.sack).toBe(0);
    expect(w.fox.state).toBe('shake');
  });
});

describe('the sack (§3.4)', () => {
  it('never holds more than 12: a pounce on a full sack leaves the hen free and fires `sack-full`', () => {
    const w = roomWorld();
    w.fox.sack = T.sack_capacity;
    const h = w.addHen(12, 10.5, 'tired');
    run(w, 1, STICK.downRight);
    run(w, 1, { pounce: true });
    run(w, T.pounceTicks);
    expect(w.fox.sack).toBe(12);
    expect(w.hen(h.id)?.state).toBe('released');
    expect(w.events).toContainEqual(expect.objectContaining({ type: 'sack-full', henId: h.id }));
    expect(w.events.some((e) => e.type === 'catch')).toBe(false);
    expect(dist(h.x, h.y, w.fox.x, w.fox.y)).toBeGreaterThanOrEqual(T.foxRadius + T.henRadius - 1e-6);
  });
  it('catching up to 12 on the farm, then never more', () => {
    const w = new World({ seed: 9 });
    for (let i = 0; i < 20; i++) {
      const h = w.hens[0];
      w.fox.x = h.x; w.fox.y = h.y; // stand on the hen and pounce (the assist cone doesn't matter when landing on it)
      h.state = 'tired'; h.stateT = 0;
      w.fox.state = 'idle'; w.fox.pounce = null;
      w.fox.x -= w.fox.dirX * 0.6; w.fox.y -= w.fox.dirY * 0.6;
      run(w, 1, { pounce: true });
      run(w, T.pounceTicks + T.shakeTicks);
      expect(w.fox.sack).toBeLessThanOrEqual(12);
    }
    expect(w.fox.sack).toBe(12);
  });
  it('mashing release for 2 s lets out at most 5 hens, one per 0.4 s, each in `released`', () => {
    const w = roomWorld();
    w.fox.sack = 12;
    const out: number[] = [];
    for (let i = 0; i < 2 * TICK_HZ; i++) {
      run(w, 1, { release: true });
      for (const e of w.events) if (e.type === 'release') { out.push(i); expect(w.hen(e.henId)?.state).toBe('released'); }
    }
    expect(out.length).toBeLessThanOrEqual(5);
    expect(out).toEqual([0, 24, 48, 72, 96]);
    expect(w.fox.sack).toBe(7);
    expect(w.hens).toHaveLength(5);
  });
  it('release does nothing with an empty sack', () => {
    const w = roomWorld();
    run(w, 10, { release: true });
    expect(w.hens).toHaveLength(0);
  });
  it('the fox slows down with the real hen count', () => {
    const w = roomWorld();
    w.fox.sack = 8;
    const x0 = w.fox.x, y0 = w.fox.y;
    run(w, 60, STICK.down);
    expect(Math.hypot(w.fox.x - x0, w.fox.y - y0)).toBeCloseTo(4 * 0.8, 6);
  });
  it('size stage changes at 5 and 9 hens; no sack at 0', () => {
    expect([0, 1, 4, 5, 8, 9, 12].map(sackStage)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
});

describe('looking in the sack (§3.4.4)', () => {
  const snapshot = (w: World) => JSON.stringify({ fox: w.fox, hens: w.hens, time: w.time });
  it('freezes the world; any button closes it; then it resumes exactly where it stopped', () => {
    const inputs = (i: number) => ({ ...(i % 50 < 25 ? STICK.left : STICK.up), pounce: i % 37 === 0 });
    const a = new World({ seed: 4 }), b = new World({ seed: 4 });
    run(a, 100, inputs); run(b, 100, inputs);
    a.fox.sack = 3; b.fox.sack = 3;
    run(a, 1, { sack: true });
    expect(a.sackView).not.toBeNull();
    expect(a.events).toContainEqual({ type: 'sack-open', sack: 3 });
    const frozen = snapshot(a);
    run(a, 200, STICK.right); // sticks don't close it, nothing moves
    expect(snapshot(a)).toBe(frozen);
    expect(a.sackView?.t).toBe(200);
    run(a, 1, { pounce: true }); // closes it, and doesn't pounce
    expect(a.sackView).toBeNull();
    expect(a.events).toEqual([{ type: 'sack-close' }]);
    expect(snapshot(a)).toBe(frozen);
    run(a, 300, (i) => inputs(i + 100)); run(b, 300, (i) => inputs(i + 100));
    expect(snapshot(a)).toBe(snapshot(b));
  });
  it('the sack button closes it too', () => {
    const w = roomWorld();
    run(w, 1, { sack: true });
    run(w, 1, { sack: true });
    expect(w.sackView).toBeNull();
  });
});
