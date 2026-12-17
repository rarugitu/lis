import { expect, test } from '@playwright/test';
import { boot, lis } from './boot.ts';

test('draws the farm; no debug overlay without ?debug (PRD §4)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  const info = await lis(page, (l) => {
    const s = l.game.scene.getScene('farm');
    return { debug: s.debugLayer, objects: s.children.list.length, texts: s.children.list.filter((o: any) => o.type === 'Text').length };
  });
  expect(info.debug).toBeNull();
  expect(info.texts).toBe(0);
  expect(info.objects).toBeGreaterThan(48 * 48); // a diamond per ground tile, plus the props
  expect(errors).toEqual([]);
});

test('?debug shows the overlay, and the arrow keys pan the camera up to the map edge', async ({ page }) => {
  await boot(page, '?test&debug');
  expect(await lis(page, (l) => l.game.scene.getScene('farm').debugLayer?.list.length)).toBeGreaterThan(100);
  const start = await lis(page, (l) => ({ ...l.game.scene.getScene('farm').cam.scroll }));
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(3500);
  await page.keyboard.up('ArrowLeft');
  const end = await lis(page, (l) => ({ ...l.game.scene.getScene('farm').cam.scroll, camX: l.game.scene.getScene('farm').cameras.main.scrollX }));
  expect(end.x).toBeLessThan(start.x);
  expect(end.x).toBe(-768); // the map's left edge (48 rows × 16 px)
  expect(end.camX).toBe(end.x);
});
