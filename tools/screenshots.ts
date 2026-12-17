/**
 * Capture the manifest's wide screenshots (D58) from the running game, ported from Żaba's tools/screenshots.ts:
 *   npm run build && npx vite preview --port 4173 &   then   npm run screenshots
 * Writes public/screenshots/farm-wide.png and sack-wide.png at 1920×1080 (the 480×270 picture at ×4). The service
 * worker doesn't precache them (vite.config.ts).
 */
import { chromium, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

delete process.env.WAYLAND_DISPLAY;
const URL = process.env.LIS_URL ?? 'http://localhost:4173/?test&seed=3&level=1';
mkdirSync('public/screenshots', { recursive: true });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lis = any;
const lis = <T>(page: Page, fn: (l: Lis) => T) => page.evaluate(fn as never) as Promise<T>;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(URL);
await page.waitForFunction(() => (window as Lis).__lis?.game.scene.isActive('farm'), undefined, { timeout: 60_000 });
await page.evaluate(() => { localStorage.clear(); });
await page.goto(URL);
await page.waitForFunction(() => (window as Lis).__lis?.game.scene.isActive('ui'), undefined, { timeout: 60_000 });
await page.waitForTimeout(500);
await lis(page, () => (window as Lis).__lis.app.start());
// Hunting near the farm with three hens in the sack: the task board, the corner board filling up, hens about.
await lis(page, () => {
  const w = (window as Lis).__lis.app.world;
  w.fox.sack = 3;
  w.fox.x = w.gate.x + 4;
  w.fox.y = w.gate.y + 3;
});
await page.waitForTimeout(1200);
await page.screenshot({ path: 'public/screenshots/farm-wide.png' });
// The sack view counting the hens one by one.
await lis(page, () => { const w = (window as Lis).__lis.app.world; w.fox.sack = w.task.n - 1; });
await page.keyboard.press('KeyQ');
await page.waitForTimeout(3500);
await page.screenshot({ path: 'public/screenshots/sack-wide.png' });
await browser.close();
console.log('screenshots written to public/screenshots/');
