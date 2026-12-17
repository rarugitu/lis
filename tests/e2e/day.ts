/**
 * A whole day played with a fake DualSense (task T16): used by the full-day test and by the offline test.
 * Hens are caught for real where it matters (a pounce with ✕); the rest of each sack is scripted so the day takes
 * about a minute. Delivering, counting, the eggs, the evening and the next day all run as in play.
 */
import { expect, type Page } from '@playwright/test';
import { lis } from './boot.ts';
import { B, tap } from './fakepad.ts';

/** Wait until a condition holds. `fn` runs in the page with `arg` (the page's CSP forbids string predicates). */
export const until = <A>(page: Page, fn: (a: A) => boolean, arg: A, timeout = 20_000) =>
  page.waitForFunction(fn as (a: unknown) => boolean, arg as unknown, { timeout });

/** A sitting hen just ahead of the fox; ✕ pounces on it. Resolves once it is in the sack. */
export async function catchOne(page: Page) {
  const before: number = await lis(page, (l) => l.app.world.fox.sack);
  await lis(page, (l) => { const w = l.app.world, f = w.fox; const h = w.addHen(f.x + f.dirX * 1.4, f.y + f.dirY * 1.4, 'tired'); h.stateT = -3600; });
  await tap(page, 0, B.south);
  await until(page, (k) => (window as any).__lis.app.world.fox.sack === k, before + 1, 5000);
}

/** Put `hens` in the sack and the fox on the gate spot, give with ✕, and wait for the farmer's verdict. */
export async function give(page: Page, hens: number): Promise<string> {
  await lis(page, (l) => { const w = l.app.world; w.fox.x = w.gate.x; w.fox.y = w.gate.y; });
  await page.evaluate((k) => { (window as any).__lis.app.world.fox.sack = k; }, hens);
  await until(page, () => (window as any).__lis.app.world.canGive(), null);
  await tap(page, 0, B.south);
  await until(page, () => { const d = (window as any).__lis.app.world.delivery; return d?.phase === 'verdict' || d?.phase === 'celebrate'; }, null, 30_000);
  return lis(page, (l) => l.app.world.delivery.outcome.kind as string);
}

/**
 * Play today's five tasks (D7), the evening and the press that starts the next day. Task 1 catches a hen with a real
 * pounce; task 2 is first given one hen short (too few, D4), then right. Returns the progress at the end.
 */
export async function playDay(page: Page) {
  const start = await lis(page, (l) => ({ day: l.app.world.progress.day as number, eggs: l.app.world.progress.eggs as number, golden: l.app.world.progress.golden as number }));
  expect(await lis(page, (l) => l.app.world.progress.tasksDone)).toBe(0);
  for (let t = 1; t <= 5; t++) {
    const n: number = await lis(page, (l) => l.app.world.task.n);
    if (t === 1) await catchOne(page);
    if (t === 2) {
      expect(await give(page, n - 1)).toBe('too-few');
      // The farmer hands every hen back (D4); the fox may give again.
      await until(page, (k) => { const w = (window as any).__lis.app.world; return w.delivery === null && w.fox.sack === k; }, n - 1);
    }
    expect(await give(page, n)).toBe('exact');
    if (t < 5) await until(page, (k) => { const w = (window as any).__lis.app.world; return !w.delivery && w.task && w.progress.tasksDone === k; }, t, 30_000);
  }
  // The evening counts the day's eggs (§3.6.3); after a pause any button starts the next day (D22).
  await until(page, () => !!(window as any).__lis.app.world.evening, null, 30_000);
  expect(await lis(page, (l) => l.app.world.progress.dayEggs.length)).toBe(5);
  await until(page, () => (window as any).__lis.app.world.evening.done, null, 30_000);
  for (let i = 0; i < 40 && (await lis(page, (l) => !!l.app.world.evening)); i++) await tap(page, 0, B.south);
  await until(page, (d) => { const w = (window as any).__lis.app.world; return !w.evening && w.progress.day === d && !!w.task; }, start.day + 1, 10_000);
  const end = await lis(page, (l) => l.app.world.progress);
  // Five eggs: golden for each exact first try, a plain one for the second task (too few first, D6).
  expect(end.golden - start.golden).toBe(4);
  expect(end.eggs - start.eggs).toBe(1);
  expect(end.tasksDone).toBe(0);
  return end;
}
