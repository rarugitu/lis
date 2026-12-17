import { expect, test } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { B, installFakePads, tap } from './fakepad.ts';

test('a fake DualSense press of ✕ reaches PlayerInput.pounce (PRD §5)', async ({ page }) => {
  await installFakePads(page);
  await boot(page);
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.south);
  await page.waitForFunction(() => (window as any).__lis.app.inputSeen.pounce === 1, undefined, { timeout: 5000 });
  expect(await lis(page, (l) => l.app.input.active)).toContain('pad:0:');
  expect(await lis(page, (l) => l.app.input.family)).toBe('ps');
  // Every shoulder button and trigger pounces too.
  for (const b of [B.l1, B.r1, B.l2, B.r2]) await tap(page, 0, b);
  await page.waitForFunction(() => (window as any).__lis.app.inputSeen.pounce === 5, undefined, { timeout: 5000 });
  // Holding the stick moves; the input reaches the simulation tick as a unit vector.
  await page.evaluate(() => (window as any).__pads.axis(0, 0, -1));
  await page.waitForTimeout(100);
  expect(await lis(page, (l) => [l.app.lastInput.mx, l.app.lastInput.my])).toEqual([-1, 0]);
});

test('the keyboard takes over: Space pounces (PRD §5)', async ({ page }) => {
  await installFakePads(page);
  await boot(page);
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.west);
  await page.waitForFunction(() => (window as any).__lis.app.inputSeen.release === 1, undefined, { timeout: 5000 });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => (window as any).__lis.app.inputSeen.pounce === 1, undefined, { timeout: 5000 });
  expect(await lis(page, (l) => l.app.input.active)).toBe('keyboard');
});

test('?padtest shows the controller diagnostics', async ({ page }) => {
  await installFakePads(page);
  await boot(page, '?test&padtest');
  await page.evaluate(() => (window as any).__pads.connect(0));
  await expect(page.locator('pre')).toContainText('DualSense', { timeout: 5000 });
});
