import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { lis } from './boot.ts';
import { B, installFakePads, tap } from './fakepad.ts';
import { playDay, until } from './day.ts';

/**
 * PRD §7 "PWA and offline", task T16: after one visit, the game launches and plays a whole day with no server at
 * all, and what the first visit stored stays under 10 MB. Uses its own preview server so it can be stopped (a real
 * outage, not browser emulation), on the suite's port + 6 (4179 next to the usual 4173).
 */
const farmActive = () => (window as any).__lis?.game.scene.isActive('farm') && (window as any).__lis.game.scene.isActive('ui');

async function startServer(port: number): Promise<ChildProcess> {
  const p = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--bypass-lock'], { stdio: 'pipe', detached: true });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return p; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start');
}

test('works offline after the first visit: launches, plays a full day, shows the privacy page (PRD §7)', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const port = Number(new URL(baseURL!).port) + 6;
  const url = `http://127.0.0.1:${port}/?test&seed=21`;
  await installFakePads(page);
  const server = await startServer(port);
  let stored = 0;
  try {
    await page.goto(url);
    await page.waitForFunction(farmActive, undefined, { timeout: 30_000 });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    // What the first visit stored for offline play (PRD §7: at most 10 MB; `npm run size` checks the build too).
    stored = await page.evaluate(async () => {
      let n = 0;
      for (const key of await caches.keys()) {
        const c = await caches.open(key);
        for (const req of await c.keys()) n += (await (await c.match(req))!.arrayBuffer()).byteLength;
      }
      return n;
    });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20_000 });
    await page.waitForFunction(farmActive, undefined, { timeout: 30_000 });
  } finally {
    process.kill(-server.pid!, 'SIGTERM');
  }
  console.log(`stored for offline play: ${(stored / 1_000_000).toFixed(2)} MB`);
  test.info().annotations.push({ type: 'size', description: `stored for offline play: ${(stored / 1_000_000).toFixed(2)} MB` });
  expect(stored).toBeGreaterThan(500_000);
  expect(stored).toBeLessThanOrEqual(10_000_000);

  await new Promise((r) => setTimeout(r, 800));
  let serverGone = false;
  try { await fetch(`http://127.0.0.1:${port}/`); } catch { serverGone = true; }
  expect(serverGone).toBe(true);
  // No server now: the service worker serves everything, the generated art too.
  await page.reload();
  await page.waitForFunction(farmActive, undefined, { timeout: 30_000 });
  expect(await lis(page, (l) => l.game.renderer.type)).toBe(2);
  expect(await lis(page, (l) => l.game.textures.exists('fox') && l.game.textures.exists('hen') && l.game.textures.exists('farmer'))).toBe(true);
  // And the whole day plays.
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.south);
  await until(page, () => (window as any).__lis.app.screen === 'play' && !!(window as any).__lis.app.world.task, null);
  await playDay(page);
  // The privacy page is there offline too.
  await page.goto(`http://127.0.0.1:${port}/privacy.html`);
  await expect(page.locator('h1')).toContainText('privacy');
});
