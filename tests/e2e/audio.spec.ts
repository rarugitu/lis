/** Sound in a real browser (task T13): generated while the game starts, silent until a gesture, then events play. */
import { expect, test } from '@playwright/test';
import { boot, lis } from './boot.ts';

test('sounds are generated at start, unlock on the first gesture and follow the game', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await boot(page, '?test&seed=3');
  await page.waitForFunction(() => (window as any).__lis.app.audio.ready, undefined, { timeout: 15_000 });
  const genMs = await lis(page, (l) => l.app.audio.genMs as number);
  console.log(`[audio] browser generation: ${genMs.toFixed(0)} ms`);
  // The farm theme is chosen at once; it starts as soon as the browser allows sound (after a gesture on a real
  // browser; headless Chromium may allow it straight away, so that part is covered by the unit tests).
  expect(await lis(page, (l) => l.app.audio.musicId)).toBe('mus-farm');

  await page.locator('canvas').click({ position: { x: 20, y: 20 } });
  await page.waitForFunction(() => (window as any).__lis.app.audio.running, undefined, { timeout: 5_000 });

  // A pounce: the whoosh, then the landing and a head-shake (nothing to catch where it lands).
  await page.keyboard.press('Space');
  await page.waitForFunction(() => {
    const s = (window as any).__lis.app.audio.started as Map<string, number>;
    return s.has('sfx-pounce') && s.has('sfx-land');
  }, undefined, { timeout: 5_000 });
  // Running: footsteps.
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(() => {
    const s = (window as any).__lis.app.audio.started as Map<string, number>;
    return s.has('sfx-step-grass') || s.has('sfx-step-path');
  }, undefined, { timeout: 5_000 });
  await page.keyboard.up('ArrowLeft');

  // A hidden tab mutes everything.
  await lis(page, (l) => l.app.setHidden(true));
  expect(await lis(page, (l) => l.app.audio.hidden)).toBe(true);
  await lis(page, (l) => l.app.setHidden(false));
  expect(errors).toEqual([]);
});
