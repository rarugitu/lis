/**
 * Task T16, platform polish (PRD §7): the screen stays on during play only, a hidden tab pauses and mutes, the mouse
 * pointer hides, fullscreen on a desktop, the iPad's Home Screen setup, and reduce motion in play.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { until } from './day.ts';

/** A fake Screen Wake Lock: counts what is held (a headless browser has no screen to keep on). */
async function fakeWakeLock(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __wake: { held: number; requests: number } };
    w.__wake = { held: 0, requests: 0 };
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        async request() {
          w.__wake.requests++;
          w.__wake.held++;
          const listeners: (() => void)[] = [];
          let released = false;
          return {
            get released() { return released; },
            addEventListener: (_t: string, f: () => void) => listeners.push(f),
            async release() { if (released) return; released = true; w.__wake.held--; for (const f of listeners) f(); },
          };
        },
      },
    });
  });
}
const held = (page: Page) => page.evaluate(() => (window as any).__wake.held as number);
/** Pretend the tab was hidden or shown again. */
const setHiddenTab = (page: Page, hidden: boolean) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('the screen stays on during play only; a hidden tab pauses, mutes and lets it sleep (§7, D39, D60)', async ({ page }) => {
  await fakeWakeLock(page);
  await boot(page, '?test&seed=3', { title: true });
  await page.waitForTimeout(300);
  expect(await held(page)).toBe(0); // the title lets the screen sleep
  await page.keyboard.press('KeyK');
  await until(page, () => (window as any).__wake.held === 1, null, 5000);
  await page.keyboard.press('Escape');
  await until(page, () => (window as any).__lis.app.screen === 'pause' && (window as any).__wake.held === 0, null, 5000);
  await page.keyboard.press('Escape');
  await until(page, () => (window as any).__lis.app.screen === 'play' && (window as any).__wake.held === 1, null, 5000);

  // Hidden: paused, muted, the lock let go; the world stands still.
  await setHiddenTab(page, true);
  await until(page, () => (window as any).__wake.held === 0, null, 5000);
  const hidden = await lis(page, (l) => ({ screen: l.app.screen, muted: l.app.audio.hidden, paused: l.app.audio.paused, time: l.app.world.time }));
  expect(hidden).toMatchObject({ screen: 'pause', muted: true, paused: true });
  await page.waitForTimeout(300);
  expect(await lis(page, (l) => l.app.world.time)).toBe(hidden.time);
  // Back: the sound comes back, the game waits in pause (D60), and the screen may still sleep until play resumes.
  await setHiddenTab(page, false);
  await page.waitForTimeout(300);
  expect(await lis(page, (l) => [l.app.screen, l.app.audio.hidden])).toEqual(['pause', false]);
  expect(await held(page)).toBe(0);
  await page.keyboard.press('Escape');
  await until(page, () => (window as any).__wake.held === 1, null, 5000);
});

test('the mouse pointer hides after 2 s without moving', async ({ page }) => {
  await boot(page, '?test&seed=3');
  const hiddenCursor = () => page.evaluate(() => document.body.classList.contains('no-cursor'));
  await page.mouse.move(300, 300);
  await page.mouse.move(320, 310);
  expect(await hiddenCursor()).toBe(false);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('canvas')!).cursor)).not.toBe('none');
  await page.waitForTimeout(1500);
  expect(await hiddenCursor()).toBe(false);
  await page.waitForTimeout(800);
  expect(await hiddenCursor()).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('canvas')!).cursor)).toBe('none');
});

test('fullscreen from the settings on a desktop (D64)', async ({ page }) => {
  test.setTimeout(30_000);
  await boot(page, '?test&seed=3');
  await page.keyboard.press('Escape');
  await until(page, () => (window as any).__lis.app.screen === 'pause', null);
  for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80); }
  await page.keyboard.press('Space');
  await page.keyboard.down('Space');
  await until(page, () => (window as any).__lis.app.screen === 'settings', null, 6000);
  await page.keyboard.up('Space');
  // The fullscreen row comes after reduce motion: level, language, music, effects, voice, rumble, motion, fullscreen.
  for (let i = 0; i < 7; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80); }
  await page.keyboard.press('Enter');
  await until(page, () => !!document.fullscreenElement, null, 5000);
  expect(await lis(page, (l) => l.app.platform.fullscreen)).toBe(true);
  await page.keyboard.press('Enter');
  await until(page, () => !document.fullscreenElement, null, 5000);
});

test('reduce motion: no dust or sparkles and a still sack in play; the feathers of a catch stay (D66)', async ({ page }) => {
  await boot(page, '?test&seed=3');
  const fx = () => lis(page, (l) => l.game.scene.getScene('farm').fx.spawned as number);
  await lis(page, (l) => l.app.updateSettings({ reduceMotion: true }));
  const before = await fx();
  await page.keyboard.press('Space'); // a pounce into nothing: no dust
  await until(page, () => (window as any).__lis.app.world.fox.state !== 'pounce' && (window as any).__lis.app.world.fox.state !== 'land', null, 5000);
  await page.waitForTimeout(400);
  expect(await fx()).toBe(before);
  // A catch: one puff of feathers; the sack shows but keeps still.
  await lis(page, (l) => { const w = l.app.world, f = w.fox; const h = w.addHen(f.x + f.dirX * 1.4, f.y + f.dirY * 1.4, 'tired'); h.stateT = -3600; });
  await page.keyboard.press('Space');
  await until(page, () => (window as any).__lis.app.world.fox.sack === 1, null, 5000);
  await page.waitForTimeout(500);
  expect(await fx()).toBe(before + 1);
  const frames = new Set<string>();
  for (let i = 0; i < 20; i++) { frames.add(await lis(page, (l) => String(l.game.scene.getScene('farm').foxView.sack.frame.name))); await page.waitForTimeout(150); }
  expect(frames.size).toBe(1);
  // Back to full motion: dust on the next pounce.
  await lis(page, (l) => l.app.updateSettings({ reduceMotion: false }));
  await page.keyboard.press('Space');
  await until(page, (n) => (window as any).__lis.game.scene.getScene('farm').fx.spawned > n, before + 1, 5000);
});

test.describe('on an iPad', () => {
  test.use({
    viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });

  test('ready for the Home Screen: standalone, full screen with the controls in the safe area, no rubber-band scrolling', async ({ page, request }) => {
    await boot(page, '?test&seed=3');
    const head = await page.evaluate(() => ({
      viewport: document.querySelector('meta[name=viewport]')?.getAttribute('content') ?? '',
      capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.getAttribute('content'),
      bar: document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]')?.getAttribute('content'),
      touchIcon: !!document.querySelector('link[rel=apple-touch-icon]'),
      manifest: document.querySelector('link[rel=manifest]')?.getAttribute('href'),
    }));
    expect(head.viewport).toContain('viewport-fit=cover');
    expect(head.viewport).toContain('user-scalable=no');
    expect(head).toMatchObject({ capable: 'yes', bar: 'black-translucent', touchIcon: true, manifest: '/manifest.webmanifest' });
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ display: 'standalone', orientation: 'landscape', start_url: '/', scope: '/' });
    // Nothing scrolls or bounces: the page is exactly the screen, overscroll and touch gestures are off.
    const css = await page.evaluate(() => {
      const s = (el: Element) => getComputedStyle(el);
      return {
        overflow: s(document.body).overflow, overscroll: s(document.documentElement).overscrollBehaviorY, touch: s(document.body).touchAction,
        scrollH: document.documentElement.scrollHeight, scrollW: document.documentElement.scrollWidth,
      };
    });
    expect(css).toMatchObject({ overflow: 'hidden', overscroll: 'none', touch: 'none', scrollH: 820, scrollW: 1180 });
    await page.mouse.wheel(0, 500);
    expect(await page.evaluate(() => [scrollX, scrollY])).toEqual([0, 0]);
    // The safe area (zero in this browser) is measured and the controls sit inside it.
    expect(await lis(page, (l) => l.game.scene.getScene('farm').touch.layout.pause.y)).toBe(17);
  });
});
