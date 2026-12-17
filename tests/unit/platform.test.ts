import { describe, expect, it } from 'vitest';
import { computeScale } from '../../src/app/platform.ts';

describe('whole-number scaling of the 480×270 picture (PRD §4)', () => {
  it('1920×1080: ×4, exactly 480×270', () => {
    expect(computeScale(1920, 1080, 1)).toEqual({ scale: 4, viewW: 480, viewH: 270, cssWidth: 1920, cssHeight: 1080 });
  });
  it('2560×1440: ×5, a little more of the farm', () => {
    expect(computeScale(2560, 1440, 1)).toEqual({ scale: 5, viewW: 512, viewH: 288, cssWidth: 2560, cssHeight: 1440 });
  });
  it('iPad 10th gen (2360×1640 physical, 1180×820 CSS at 2×): ×4, a taller picture fills the 4:3 screen', () => {
    const r = computeScale(1180, 820, 2);
    expect(r).toEqual({ scale: 4, viewW: 590, viewH: 410, cssWidth: 1180, cssHeight: 820 });
    expect(computeScale(2360, 1640, 1)).toMatchObject({ scale: 4, viewW: 590, viewH: 410 });
  });
  it('Windows at 150 %: 1280×720 CSS px is 1920×1080 physical', () => {
    expect(computeScale(1280, 720, 1.5)).toMatchObject({ scale: 4, viewW: 480, viewH: 270 });
  });
  it('a tiny window shrinks the picture smoothly', () => {
    expect(computeScale(300, 200, 1).scale).toBeLessThan(1);
  });
  it('covers the whole window at any size and zoom, by less than one extra game pixel (no black bars)', () => {
    for (const dpr of [1, 1.25, 1.5, 2, 3]) for (let w = 250; w <= 3440; w += 97) for (const h of [Math.round(w * 0.4), Math.round(w * 0.5625), Math.round(w * 0.75), w]) {
      const r = computeScale(w, h, dpr);
      expect(r.viewW).toBeGreaterThanOrEqual(480);
      expect(r.viewH).toBeGreaterThanOrEqual(270);
      if (r.scale >= 1) expect(Number.isInteger(r.scale)).toBe(true);
      for (const [size, win] of [[r.cssWidth, w], [r.cssHeight, h]]) {
        expect(size * dpr).toBeGreaterThanOrEqual(win * dpr - 0.51);
        expect(size * dpr).toBeLessThan(win * dpr + r.scale + 0.51);
      }
    }
  });
});
