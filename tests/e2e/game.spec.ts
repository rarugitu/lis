/** Task T16: a whole day with a fake DualSense, and the settings surviving a reload. */
import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { B, installFakePads, tap } from './fakepad.ts';
import { playDay, until } from './day.ts';

test('a full day with a fake DualSense: five tasks, the evening, the next day; progress survives a reload (D7, D22, D23)', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await installFakePads(page);
  await boot(page, '?test&seed=11', { title: true });
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.south); // any button leaves the title (D64)
  await until(page, () => (window as any).__lis.app.screen === 'play' && !!(window as any).__lis.app.world.task, null);
  const end = await playDay(page);
  expect(end.day).toBe(2);
  // Reload: the eggs and the new day are still there (D23).
  await boot(page, '?test&seed=12');
  expect(await lis(page, (l) => [l.app.world.progress.day, l.app.world.progress.eggs, l.app.world.progress.golden])).toEqual([2, end.eggs, end.golden]);
  expect(errors).toEqual([]);
});

/** A key press, then a frame or two. */
const key = async (page: Page, k: string, times = 1) => { for (let i = 0; i < times; i++) { await page.keyboard.press(k); await page.waitForTimeout(80); } };
const screenIs = (page: Page, s: string, timeout = 6000) => until(page, (x) => (window as any).__lis.app.screen === x, s, timeout);

test('settings changed in the menus survive a reload (§3.6.4, task T15)', async ({ page }) => {
  test.setTimeout(60_000);
  await boot(page, '?test&seed=3');
  await page.keyboard.press('Escape');
  await screenIs(page, 'pause');
  await key(page, 'ArrowRight', 2);
  await page.keyboard.press('Space');
  await screenIs(page, 'gate');
  await page.keyboard.down('Space');
  await screenIs(page, 'settings');
  await page.keyboard.up('Space');
  // Rows: level, language, music, effects, voice, rumble, reduce motion.
  await key(page, 'ArrowRight'); // level 2
  await key(page, 'ArrowDown');
  await key(page, 'ArrowRight', 2); // automatic → Polish → English
  await key(page, 'ArrowDown');
  await key(page, 'ArrowLeft', 2); // music down two steps
  await key(page, 'ArrowDown', 2);
  await key(page, 'ArrowLeft'); // voice down a step
  await key(page, 'ArrowDown');
  await key(page, 'Space'); // rumble off
  await key(page, 'ArrowDown');
  await key(page, 'Space'); // reduce motion on
  const changed = await lis(page, (l) => ({ ...l.app.settings }));
  expect(changed).toMatchObject({ level: 2, lang: 'en', rumble: false, reduceMotion: true });
  expect(changed.music).toBeLessThan(0.5);
  expect(changed.voice).toBeLessThan(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lis.settings') ?? 'null'))).toEqual(changed);

  await boot(page, '?test&seed=4');
  expect(await lis(page, (l) => ({ ...l.app.settings }))).toEqual(changed);
  expect(await lis(page, (l) => [l.app.world.level, l.app.lang, l.app.audio.settings?.music ?? null])).toEqual([2, 'en', changed.music]);
});
