import { describe, expect, it } from 'vitest';
import { depthKey, mapBounds, toGround, toScreen, Z_PX } from '../../src/render/iso.ts';
import { clampScroll, FollowCamera } from '../../src/render/camera.ts';
import { computeScale } from '../../src/app/platform.ts';

describe('2:1 isometric projection (PRD §4)', () => {
  it('a ground tile is a 32×16 diamond', () => {
    expect(toScreen(0, 0)).toEqual({ x: 0, y: 0 });
    expect(toScreen(1, 0)).toEqual({ x: 16, y: 8 }); // right corner
    expect(toScreen(0, 1)).toEqual({ x: -16, y: 8 }); // left corner
    expect(toScreen(1, 1)).toEqual({ x: 0, y: 16 }); // bottom corner
  });
  it('stick up is up the screen: the (−1, −1) ground diagonal', () => {
    const a = toScreen(10, 10), b = toScreen(9, 9);
    expect(b.x).toBe(a.x);
    expect(b.y).toBeLessThan(a.y);
  });
  it('height lifts things up the screen', () => {
    expect(toScreen(3, 4, 1).y).toBe(toScreen(3, 4).y - Z_PX);
    expect(toScreen(3, 4, 1).x).toBe(toScreen(3, 4).x);
  });
  it('ground → screen → ground round-trips within 0.01 tiles across the map', () => {
    for (let y = 0; y <= 48; y += 0.37) for (let x = 0; x <= 48; x += 0.37) {
      const s = toScreen(x, y);
      const g = toGround(s.x, s.y);
      expect(Math.abs(g.x - x)).toBeLessThan(0.01);
      expect(Math.abs(g.y - y)).toBeLessThan(0.01);
    }
  });
});

describe('depth key', () => {
  // A one-tile box at tile (10, 10) sorts by its centre; a small object by the ground point it stands on.
  const box = depthKey(10.5, 10.5);
  it('an object in front of a box (further down the screen) draws over it', () => {
    for (const [x, y] of [[10.5, 11.3], [11.3, 10.5], [11.2, 11.2]]) expect(depthKey(x, y)).toBeGreaterThan(box);
  });
  it('an object behind a box (further up the screen) draws under it', () => {
    for (const [x, y] of [[10.5, 9.7], [9.7, 10.5], [9.8, 9.8]]) expect(depthKey(x, y)).toBeLessThan(box);
  });
  it('a box in front of another box draws over it, one behind draws under it', () => {
    expect(depthKey(10.5, 11.5)).toBeGreaterThan(box);
    expect(depthKey(11.5, 10.5)).toBeGreaterThan(box);
    expect(depthKey(9.5, 10.5)).toBeLessThan(box);
    expect(depthKey(10.5, 9.5)).toBeLessThan(box);
  });
});

describe('camera (PRD §4)', () => {
  const b = mapBounds(48, 48);
  const views = [
    ['480×270', 480, 270],
    ['the iPad\'s 4:3 picture', computeScale(1180, 820, 2).viewW, computeScale(1180, 820, 2).viewH],
  ] as const;
  it('the map spans 1536×768 pixels', () => {
    expect(b).toEqual({ left: -768, top: 0, right: 768, bottom: 768 });
  });
  for (const [name, w, h] of views) {
    it(`clamps at all four map edges at ${name}`, () => {
      const inside = (s: { x: number; y: number }) => {
        expect(s.x).toBeGreaterThanOrEqual(b.left);
        expect(s.y).toBeGreaterThanOrEqual(b.top);
        expect(s.x + w).toBeLessThanOrEqual(b.right);
        expect(s.y + h).toBeLessThanOrEqual(b.bottom);
        expect(Number.isInteger(s.x) && Number.isInteger(s.y)).toBe(true);
      };
      expect(clampScroll(-5000, 0, w, h, b).x).toBe(b.left); // left edge
      expect(clampScroll(5000, 0, w, h, b).x).toBe(b.right - w); // right edge
      expect(clampScroll(0, -5000, w, h, b).y).toBe(b.top); // top edge
      expect(clampScroll(0, 5000, w, h, b).y).toBe(b.bottom - h); // bottom edge
      for (const [x, y] of [[-768, 384], [768, 384], [0, 0], [0, 768], [0, 384], [-700, 10], [700, 760]]) inside(clampScroll(x, y, w, h, b));
      // Following a target that runs off every edge keeps the view inside.
      const cam = new FollowCamera();
      cam.snap({ x: 0, y: 384 }, w, h, b);
      for (const dir of [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }]) {
        for (let i = 0; i < 300; i++) inside(cam.update(16, { x: dir.x * 2000, y: 384 + dir.y * 2000 }, dir, w, h, b));
      }
    });
  }
  it('centres the map when the picture is larger than it', () => {
    expect(clampScroll(0, 0, 2000, 1000, b)).toEqual({ x: -1000, y: -116 });
  });
  it('follows smoothly and looks ahead in the direction of travel', () => {
    const cam = new FollowCamera();
    cam.snap({ x: 0, y: 384 }, 480, 270, b);
    const s0 = cam.update(16, { x: 40, y: 384 }, { x: 1, y: 0 }, 480, 270, b);
    expect(s0.x + 240).toBeGreaterThan(0);
    expect(s0.x + 240).toBeLessThan(40); // not there in one frame
    for (let i = 0; i < 300; i++) cam.update(16, { x: 40, y: 384 }, { x: 1, y: 0 }, 480, 270, b);
    expect(cam.cx).toBeGreaterThan(40 + 40); // settled ahead of the target
    for (let i = 0; i < 300; i++) cam.update(16, { x: 40, y: 384 }, { x: 0, y: 0 }, 480, 270, b);
    expect(cam.cx).toBeCloseTo(40, 0); // stands still: centred again
  });
});
