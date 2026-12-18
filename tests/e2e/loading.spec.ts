import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';

// The service worker would answer some requests itself; these tests break the requests of the page.
test.use({ serviceWorkers: 'block' });

/** Answer every request for a generated file badly until `fixed` is set. */
async function breakFile(page: Page, file: string, how: { status: number; body: string }) {
  const state = { fixed: false, requests: 0 };
  await page.route(`**/assets/gen/${file}`, (r) => { state.requests++; return state.fixed ? r.continue() : r.fulfill({ ...how, contentType: 'image/png' }); });
  return state;
}

/** Placeholder pictures on the farm: the boxes, and the ground diamonds (`ground-<kind>-0|1`). */
const placeholders = (page: Page) => lis(page, (l) => l.game.scene.getScene('farm').children.list.filter((o: any) => /^box-|^ground-.*-[01]$/.test(o.texture?.key ?? '')).length);
const trees = (page: Page) => lis(page, (l) => l.game.scene.getScene('farm').children.list.filter((o: any) => o.texture?.key === 'prop-tree').length);

for (const [name, how] of [
  ['a server error', { status: 503, body: 'busy' }],
  ['a picture that does not decode', { status: 200, body: 'not a picture' }],
] as const) {
  test(`scenery missing after ${name}: boxes first, then the real art while the game runs (D75)`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const tree = await breakFile(page, 'prop-tree.png', how);
    await boot(page, '?test', { boxes: true });
    expect(await placeholders(page)).toBeGreaterThan(48 * 48);
    await expect.poll(() => tree.requests, { timeout: 20_000 }).toBeGreaterThanOrEqual(3); // it keeps trying
    if (how.status === 503) await page.screenshot({ path: 'test-results/loading-boxes.png' });
    tree.fixed = true;
    await expect.poll(() => placeholders(page), { timeout: 20_000 }).toBe(0);
    expect(await trees(page)).toBeGreaterThan(0);
    if (how.status === 503) await page.screenshot({ path: 'test-results/loading-art.png' });
    expect(errors).toEqual([]);
  });
}

test('a fast connection opens the farm in its real art, never the boxes (D75)', async ({ page }) => {
  // Were there ever boxes? Counted on every frame from the start.
  await page.addInitScript(() => {
    const w = window as any;
    w.__boxes = 0;
    const look = () => {
      const s = w.__lis?.game.scene.getScene('farm');
      if (s?.placeholders?.length) w.__boxes++;
      requestAnimationFrame(look);
    };
    look();
    // Stop the clock, so a slow test machine counts as fast.
    performance.now = () => 0;
  });
  await page.goto('/?test');
  await page.waitForFunction(() => { const s = (window as any).__lis?.game.scene; return s?.isActive('farm') && !s.isActive('load'); }, undefined, { timeout: 20_000 });
  expect(await page.evaluate(() => (window as any).__boxes)).toBe(0);
  expect(await trees(page)).toBeGreaterThan(0);
});

test('a slow connection shows the boxes after 2 s, then swaps the art in when it has downloaded (D75)', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  let requests = 0;
  await page.route('**/assets/gen/prop-tree.png', async (r) => { requests++; await held; await r.continue(); });
  await boot(page, '?test', { boxes: true });
  expect(await page.evaluate(() => performance.now())).toBeGreaterThanOrEqual(2000);
  expect(await placeholders(page)).toBeGreaterThan(48 * 48);
  const tick = await lis(page, (l) => l.app.tick);
  await expect.poll(() => lis(page, (l) => l.app.tick)).toBeGreaterThan(tick); // the game is being played
  release();
  await expect.poll(() => placeholders(page), { timeout: 20_000 }).toBe(0);
  expect(await trees(page)).toBeGreaterThan(0);
  expect(requests).toBe(1); // the download went on; it wasn't started again
});

test('the farm waits for the characters and the UI, which have no placeholders (D75)', async ({ page }) => {
  const broken = [await breakFile(page, 'fox.png', { status: 503, body: 'busy' }), await breakFile(page, 'fox.json', { status: 503, body: 'busy' }), await breakFile(page, 'font.png', { status: 503, body: 'busy' })];
  await page.goto('/?test');
  for (const b of broken) await expect.poll(() => b.requests, { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
  expect(await lis(page, (l) => l.game.scene.isActive('farm'))).toBe(false);
  for (const b of broken) b.fixed = true;
  await page.waitForFunction(() => { const s = (window as any).__lis.game.scene; return s.isActive('farm') && s.getScene('ui').ready; }, undefined, { timeout: 20_000 });
  expect(await placeholders(page)).toBe(0);
  expect(await lis(page, (l) => l.game.textures.exists('fox'))).toBe(true);
});
