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

test('?debug shows the overlay', async ({ page }) => {
  await boot(page, '?test&debug');
  expect(await lis(page, (l) => l.game.scene.getScene('farm').debugLayer?.list.length)).toBeGreaterThan(100);
  // The grab circle (D74) is drawn round the fox.
  const at = await lis(page, (l) => { const s = l.game.scene.getScene('farm'); return { x: s.grabCircle.x - s.target.x, y: s.grabCircle.y - s.target.y }; });
  expect(Math.abs(at.x)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(at.y)).toBeLessThanOrEqual(0.5);
  await page.screenshot({ path: 'test-results/debug-grab-circle.png' });
});

test('the keyboard runs the fox and the camera follows it (PRD §3.2, §4)', async ({ page }) => {
  await boot(page, '?test&seed=1');
  const before = await lis(page, (l) => ({ fox: { ...l.app.world.fox }, cam: { ...l.game.scene.getScene('farm').cam.scroll } }));
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(1200);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(400);
  const after = await lis(page, (l) => ({ fox: { ...l.app.world.fox }, cam: { ...l.game.scene.getScene('farm').cam.scroll }, camX: l.game.scene.getScene('farm').cameras.main.scrollX }));
  // Left on the screen is the ground's (−1, +1) diagonal.
  expect(after.fox.x).toBeLessThan(before.fox.x - 1);
  expect(after.fox.y).toBeGreaterThan(before.fox.y + 1);
  expect(after.fox.facing).toBe('W');
  expect(after.cam.x).toBeLessThan(before.cam.x - 20);
  expect(after.camX).toBe(after.cam.x);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => ['pounce', 'shake'].includes((window as any).__lis.app.world.fox.state), undefined, { timeout: 5000 });
});
