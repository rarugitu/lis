import { expect, test } from '@playwright/test';
import { boot, lis } from './boot.ts';

test('loads with WebGL, a canvas and no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await boot(page);
  await expect(page.locator('canvas')).toHaveCount(1);
  expect(await lis(page, (l) => l.game.renderer.type)).toBe(2); // Phaser.WEBGL
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('1920×1080: the 480×270 picture at ×4 fills the window (PRD §4)', async ({ page }) => {
  await boot(page);
  expect(await lis(page, (l) => [l.app.platform.scale, l.app.platform.viewW, l.app.platform.viewH, l.game.scale.width, l.game.scale.height]))
    .toEqual([4, 480, 270, 480, 270]);
  const box = await page.locator('canvas').boundingBox();
  expect(box).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
});

test.describe('iPad 10th gen', () => {
  test.use({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 });
  test('a taller picture fills the 4:3 screen without black bars (PRD §4)', async ({ page }) => {
    await boot(page);
    expect(await lis(page, (l) => [l.app.platform.scale, l.game.scale.width, l.game.scale.height])).toEqual([4, 590, 410]);
    const box = await page.locator('canvas').boundingBox();
    expect(box).toEqual({ x: 0, y: 0, width: 1180, height: 820 });
  });
});

test('the manifest and the privacy page are served', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Lis', short_name: 'Lis', display: 'standalone', orientation: 'landscape', categories: ['games', 'kids'] });
  await page.goto('/privacy.html');
  await expect(page.locator('h1')).toContainText('Lis');
});
