/**
 * Task T16: offline size check, persistent storage, the iPad's safe area, and nothing flashing more than 3 times a
 * second (PRD §7, D65–D69).
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FIRST_DOWNLOAD_LIMIT, measure, precacheList } from '../../tools/check-size.ts';
import { requestPersistence } from '../../src/app/storage.ts';
import { CURSOR_HIDE_MS } from '../../src/app/platform.ts';
import { insetsToGame, touchLayout, touchRects } from '../../src/input/touch.ts';
import { BLINK_MS } from '../../src/render/board.ts';
import { SPARKLE_GAP_MS } from '../../src/render/fx.ts';

describe('first download (PRD §7: at most 10 MB, everything precached)', () => {
  let dir = '';
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  const fixture = (files: Record<string, number>, list: string[]) => {
    dir = mkdtempSync(join(tmpdir(), 'lis-size-'));
    for (const [f, n] of Object.entries(files)) {
      mkdirSync(join(dir, f, '..'), { recursive: true });
      writeFileSync(join(dir, f), Buffer.alloc(n));
    }
    writeFileSync(join(dir, 'sw.js'), `var e=[${list.map((u) => `{"revision":"x","url":"${u}"}`).join(',')}];`);
    return dir;
  };

  it('reads the precache list the build injects into sw.js', () => {
    expect(precacheList('var e=[{"revision":"a","url":"index.html"},{"revision":null,"url":"assets/gen/fox.png"}]')).toEqual(['index.html', 'assets/gen/fox.png']);
  });

  it('adds up the precached files and sw.js, by kind', () => {
    const r = measure(fixture({ 'index.html': 1000, 'assets/index-a.js': 50_000, 'assets/gen/fox.png': 3000, 'assets/voice/pl/num-1.m4a': 9000, 'assets/voice/manifest.json': 500 },
      ['index.html', 'assets/index-a.js', 'assets/gen/fox.png', 'assets/voice/pl/num-1.m4a', 'assets/voice/manifest.json']));
    expect(r.missing).toEqual([]);
    expect(r.dangling).toEqual([]);
    expect(r.groups).toMatchObject({ art: 3000, voice: 9500, other: 1000 });
    expect(r.total - r.groups.script).toBe(1000 + 3000 + 9500);
    expect(r.total).toBeLessThanOrEqual(FIRST_DOWNLOAD_LIMIT);
  });

  it('finds a built file the service worker would leave out (it would be missing offline)', () => {
    const r = measure(fixture({ 'index.html': 10, 'assets/font.woff2': 10, 'screenshots/wide.png': 10 }, ['index.html']));
    expect(r.missing).toEqual(['assets/font.woff2']); // the manifest's screenshots may stay out
  });
});

describe('persistent storage (D65)', () => {
  it('asks once when not granted yet, and reports the answer', async () => {
    let asked = 0;
    expect(await requestPersistence({ persisted: async () => false, persist: async () => { asked++; return true; } })).toBe(true);
    expect(asked).toBe(1);
    expect(await requestPersistence({ persisted: async () => true, persist: async () => { asked++; return true; } })).toBe(true);
    expect(asked).toBe(1);
  });
  it('never throws: no API, a refusal or an error is just "not kept"', async () => {
    expect(await requestPersistence(undefined)).toBe(false);
    expect(await requestPersistence({})).toBe(false);
    expect(await requestPersistence({ persist: async () => false })).toBe(false);
    expect(await requestPersistence({ persist: async () => { throw new Error('nope'); } })).toBe(false);
  });
});

describe("the iPad's safe area (D67)", () => {
  it('turns CSS insets into whole game pixels, rounding up', () => {
    // iPad 10th gen on the Home Screen, landscape: status bar 24 px, home indicator 20 px; 2 CSS px per game pixel.
    expect(insetsToGame({ top: 24, right: 0, bottom: 20, left: 0 }, 2)).toEqual({ top: 12, right: 0, bottom: 10, left: 0 });
    expect(insetsToGame({ top: 25, right: Number.NaN, bottom: -3, left: 0.5 }, 2)).toEqual({ top: 13, right: 0, bottom: 0, left: 1 });
  });
  it('keeps every on-screen control inside the safe area', () => {
    const W = 590, H = 410, safe = { top: 12, right: 6, bottom: 10, left: 6 };
    const plain = touchLayout(W, H, { top: 0, right: 0, bottom: 0, left: 0 });
    const moved = touchLayout(W, H, safe);
    for (const r of touchRects(moved)) {
      expect(r.x).toBeGreaterThanOrEqual(safe.left);
      expect(r.y).toBeGreaterThanOrEqual(safe.top);
      expect(r.x + r.w).toBeLessThanOrEqual(W - safe.right);
      expect(r.y + r.h).toBeLessThanOrEqual(H - safe.bottom);
    }
    // Same distances from the safe edges as from the screen's edges without insets.
    expect(moved.wheel).toEqual({ ...plain.wheel, x: plain.wheel.x + 6, y: plain.wheel.y - 10 });
    expect(moved.pause).toEqual({ ...plain.pause, x: plain.pause.x - 6, y: plain.pause.y + 12 });
    expect(moved.buttons.map((b) => [b.x, b.y])).toEqual(plain.buttons.map((b) => [b.x - 6, b.y - 10]));
  });
});

describe('platform and accessibility (PRD §7, task T16)', () => {
  it('the mouse pointer hides after 2 s', () => { expect(CURSOR_HIDE_MS).toBe(2000); });
  it('nothing flashes more than 3 times per second: the "too few" blink and the sparkles', () => {
    // A flash is one pair of opposite changes: on, then off.
    expect(1000 / (2 * BLINK_MS)).toBeLessThanOrEqual(3);
    expect(1000 / SPARKLE_GAP_MS).toBeLessThanOrEqual(3);
  });
});
