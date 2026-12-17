import { describe, expect, it } from 'vitest';
import { World, type Target } from '../../src/sim/world.ts';
import { circleBlocked, facingDir, facingOf, FACINGS, groundToScreen, moveCircle, screenToGround } from '../../src/sim/geom.ts';
import { foxSpeed, pounceAssistTarget } from '../../src/sim/fox.ts';
import { isBlocked } from '../../src/sim/map.ts';
import { Random } from '../../src/sim/rng.ts';
import { s, T } from '../../src/sim/tuning.ts';
import { toScreen } from '../../src/render/iso.ts';
import { input, roomWorld, run, STICK } from './helpers.ts';

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

describe('screen-relative input (§3.2.1, D19)', () => {
  it('stick up moves up the screen: the ground (−1, −1) diagonal', () => {
    const g = screenToGround(0, -1);
    expect(close(g.x, -Math.SQRT1_2) && close(g.y, -Math.SQRT1_2)).toBe(true);
    const a = toScreen(10, 10), b = toScreen(10 + g.x, 10 + g.y);
    expect(close(b.x, a.x)).toBe(true);
    expect(b.y).toBeLessThan(a.y);
  });
  it('stick right moves right on the screen, diagonals run along the ground axes', () => {
    const r = screenToGround(1, 0), a = toScreen(10, 10), b = toScreen(10 + r.x, 10 + r.y);
    expect(close(b.y, a.y)).toBe(true);
    expect(b.x).toBeGreaterThan(a.x);
    const dr = screenToGround(STICK.downRight.mx, STICK.downRight.my);
    expect(close(dr.x, 1) && close(dr.y, 0)).toBe(true);
    const ul = screenToGround(STICK.upLeft.mx, STICK.upLeft.my);
    expect(close(ul.x, -1) && close(ul.y, 0)).toBe(true);
  });
  it('keeps the length and has an exact inverse', () => {
    const rnd = new Random(3);
    for (let i = 0; i < 100; i++) {
      const mx = rnd.range(-1, 1), my = rnd.range(-1, 1);
      const g = screenToGround(mx, my), back = groundToScreen(g.x, g.y);
      expect(close(Math.hypot(g.x, g.y), Math.hypot(mx, my))).toBe(true);
      expect(close(back.x, mx) && close(back.y, my)).toBe(true);
    }
  });
  it('8 facings, named after screen directions', () => {
    const want = { up: 'N', upRight: 'NE', right: 'E', downRight: 'SE', down: 'S', downLeft: 'SW', left: 'W', upLeft: 'NW' } as const;
    for (const [k, f] of Object.entries(want)) {
      const st = STICK[k as keyof typeof STICK], g = screenToGround(st.mx, st.my);
      expect(facingOf(g.x, g.y), k).toBe(f);
      const d = facingDir(f);
      expect(close(d.x, g.x) && close(d.y, g.y), k).toBe(true);
    }
    expect(FACINGS).toHaveLength(8);
  });
});

describe('running (§3.2.1, §3.2.4)', () => {
  it('runs at 4 tiles/s with an empty sack', () => {
    const w = roomWorld();
    const x0 = w.fox.x, y0 = w.fox.y;
    run(w, 60, STICK.right);
    expect(Math.hypot(w.fox.x - x0, w.fox.y - y0)).toBeCloseTo(4, 6);
    expect(w.fox.state).toBe('run');
    expect(w.fox.facing).toBe('E');
    run(w, 1);
    expect(w.fox.state).toBe('idle');
  });
  it('is 2.5% slower per hen in the sack, never below 75%', () => {
    for (let n = 0; n <= 14; n++) {
      expect(foxSpeed(n)).toBeCloseTo(4 * Math.max(0.75, 1 - 0.025 * n), 9);
      const w = roomWorld();
      w.fox.sack = n;
      const x0 = w.fox.x, y0 = w.fox.y;
      run(w, 30, STICK.down);
      expect(Math.hypot(w.fox.x - x0, w.fox.y - y0)).toBeCloseTo(foxSpeed(n) / 2, 6);
    }
    expect(foxSpeed(12)).toBeCloseTo(3, 9);
  });
});

describe('collision (§3.2.5)', () => {
  it('pushing diagonally into a wall slides along it', () => {
    // A wall along x = 15 (a column of rocks). Stick down-right is ground +x; down is the (+1, +1) diagonal.
    const extra: [number, number, string][] = [];
    for (let y = 2; y < 19; y++) extra.push([15, y, 'r']);
    const w = roomWorld({}, 21, extra);
    run(w, 120, STICK.downRight); // straight into the wall: stops at it
    expect(w.fox.x).toBeCloseTo(15 - T.foxRadius, 6);
    const y0 = w.fox.y;
    run(w, 30, STICK.down); // diagonally into the wall: slides along it at cos 45° of the speed
    expect(w.fox.x).toBeCloseTo(15 - T.foxRadius, 6);
    expect(w.fox.y - y0).toBeCloseTo((T.fox_speed / 2) * Math.SQRT1_2, 2);
  });
  it('rolls around a corner instead of stopping on it', () => {
    const w = roomWorld({}, 21, [[12, 10, 'T']]);
    w.fox.x = 11.5; w.fox.y = 9.95; // west of the tree, just above its top edge
    run(w, 60, STICK.downRight); // ground +x: grazes the tree's corner
    expect(w.fox.x).toBeGreaterThan(13);
  });
  it('can\'t pass between two tiles that only touch at a corner', () => {
    const map = roomWorld({}, 21, [[10, 10, 'r'], [11, 11, 'r']]).map;
    const p = moveCircle(map, 11.5, 10.5, -1.0, 1.0, T.foxRadius);
    expect(p.x > 11 || p.y < 11).toBe(true); // still on the north-east side of the corner
  });
  it('10,000 ticks of random input on the farm never leave the fox in a blocking tile or stuck', () => {
    const w = new World({ seed: 11 });
    const rnd = new Random(99);
    const sticks = [...Object.values(STICK), { mx: 0, my: 0 }];
    let stick: { mx: number; my: number } = sticks[0], hold = 0;
    const tiles = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      if (hold-- <= 0) { stick = rnd.chance(0.3) ? { mx: rnd.range(-1, 1), my: rnd.range(-1, 1) } : rnd.pick(sticks); hold = rnd.int(1, 90); }
      const len = Math.hypot(stick.mx, stick.my) || 1;
      w.tick(input({ mx: stick.mx / len, my: stick.my / len, pounce: rnd.chance(0.02) }));
      const f = w.fox;
      expect(isBlocked(w.map, f.x, f.y), `tick ${i}`).toBe(false);
      expect(circleBlocked(w.map, f.x, f.y, T.foxRadius), `tick ${i} at ${f.x},${f.y}`).toBe(false);
      tiles.add(`${Math.floor(f.x)},${Math.floor(f.y)}`);
      if (i % 50 === 0) {
        // Not stuck: some direction always leads away.
        const free = Object.values(STICK).some((d) => { const g = screenToGround(d.mx, d.my); const p = moveCircle(w.map, f.x, f.y, g.x * 0.1, g.y * 0.1, T.foxRadius); return Math.hypot(p.x - f.x, p.y - f.y) > 0.05; });
        expect(free, `tick ${i}`).toBe(true);
      }
    }
    expect(tiles.size).toBeGreaterThan(100);
  });
});

/** A world with fixed pounce targets (the hens arrive in T05). */
class TargetWorld extends World {
  targets: Target[] = [];
  override pounceTargets() { return this.targets; }
}

describe('pounce (§3.2.2, §3.2.3)', () => {
  it('leaps 1.5 tiles the way the fox faces, with a height arc, then shakes its head for 0.3 s', () => {
    const w = roomWorld();
    run(w, 1, STICK.right);
    const x0 = w.fox.x, y0 = w.fox.y;
    run(w, 1, { pounce: true });
    expect(w.fox.state).toBe('pounce');
    expect(w.events.map((e) => e.type)).toEqual(['pounce']);
    let maxZ = 0;
    for (let i = 1; i < T.pounceTicks; i++) { run(w, 1); maxZ = Math.max(maxZ, w.fox.z); expect(w.fox.state).toBe('pounce'); }
    expect(maxZ).toBeCloseTo(T.pounceHeight, 1);
    run(w, 1);
    expect(w.fox.z).toBe(0);
    expect(Math.hypot(w.fox.x - x0, w.fox.y - y0)).toBeCloseTo(T.pounce_range, 6);
    expect(w.fox.state).toBe('shake');
    expect(w.events.map((e) => e.type)).toEqual(['land', 'miss']);
    run(w, T.shakeTicks - 1, STICK.left);
    expect(w.fox.state).toBe('shake'); // no control while shaking
    run(w, 1);
    expect(w.fox.state).toBe('idle');
    expect(T.shakeTicks).toBe(s(0.3));
  });
  it('a pounce into a fence stops at the fence', () => {
    const extra: [number, number, string][] = [];
    for (let y = 2; y < 19; y++) extra.push([11, y, '#']);
    const w = roomWorld({}, 21, extra);
    run(w, 1, STICK.downRight);
    run(w, 1, { pounce: true });
    run(w, T.pounceTicks);
    expect(w.fox.x).toBeLessThanOrEqual(11 - T.foxRadius + 1e-9);
  });
  it('aim assist picks the nearest target in the ±45°, 2-tile cone and ignores the rest', () => {
    const at = (deg: number, d: number, id: number): Target => ({ id, x: d * Math.cos((deg * Math.PI) / 180), y: d * Math.sin((deg * Math.PI) / 180) });
    // Facing +x from the origin.
    expect(pounceAssistTarget(0, 0, 1, 0, [at(0, 1.5, 1), at(30, 1.0, 2), at(-44, 1.9, 3)])?.id).toBe(2);
    expect(pounceAssistTarget(0, 0, 1, 0, [at(50, 0.5, 1), at(-46, 1, 2), at(180, 1, 3), at(0, 2.05, 4)])).toBeNull();
    expect(pounceAssistTarget(0, 0, 1, 0, [at(45, 2, 1)])?.id).toBe(1); // the edge counts
    expect(pounceAssistTarget(0, 0, 1, 0, [at(50, 0.5, 1), at(10, 1.8, 2)])?.id).toBe(2);
  });
  it('the leap bends toward the target and lands on it', () => {
    const w = new TargetWorld({ seed: 1, map: roomWorld().map });
    run(w, 1, STICK.right); // facing E = ground (1, −1)/√2
    const f = w.fox;
    const d = screenToGround(1, 0);
    // A target 1.2 tiles away, 35° off the facing.
    const a = (35 * Math.PI) / 180;
    const tx = f.x + 1.2 * (d.x * Math.cos(a) - d.y * Math.sin(a)), ty = f.y + 1.2 * (d.x * Math.sin(a) + d.y * Math.cos(a));
    w.targets = [{ id: 5, x: tx, y: ty }];
    run(w, 1, { pounce: true });
    expect(f.pounce?.henId).toBe(5);
    run(w, T.pounceTicks);
    expect(Math.hypot(f.x - tx, f.y - ty)).toBeLessThan(1e-6);
  });
  it('a pounce pressed in the air starts on landing; one pressed while shaking starts when the shake ends', () => {
    const w = roomWorld();
    run(w, 1, { pounce: true });
    run(w, 5);
    run(w, 1, { pounce: true }); // buffered
    run(w, T.pounceTicks - 7);
    expect(w.fox.state).toBe('pounce');
    expect(w.fox.pounce?.t).toBe(T.pounceTicks - 1);
    run(w, 1); // lands and leaps again
    expect(w.events.map((e) => e.type)).toEqual(['land', 'miss', 'pounce']);
    expect(w.fox.state).toBe('pounce');
    expect(w.fox.pounce?.t).toBe(0);
    run(w, T.pounceTicks);
    expect(w.fox.state).toBe('shake');
    run(w, 3, { pounce: true });
    run(w, T.shakeTicks - 4);
    expect(w.fox.state).toBe('shake');
    run(w, 1);
    expect(w.fox.state).toBe('pounce');
  });
});
