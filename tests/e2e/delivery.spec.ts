import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { B, installFakePads, tap } from './fakepad.ts';

/** Wait until a condition holds. `fn` runs in the page with `arg` (the page's CSP forbids string predicates). */
const until = <A>(page: Page, fn: (a: A) => boolean, arg: A, timeout = 20_000) => page.waitForFunction(fn as (a: unknown) => boolean, arg as unknown, { timeout });

test('a task end to end with a fake DualSense and a scripted sack; progress survives a reload (PRD §2, §3.5, §3.6)', async ({ page }) => {
  test.setTimeout(90_000);
  await installFakePads(page);
  await boot(page, '?test&seed=3');
  await page.evaluate(() => (window as any).__pads.connect(0));
  const n: number = await lis(page, (l) => l.app.world.task.n);
  expect(n).toBeGreaterThanOrEqual(3);
  expect(n).toBeLessThanOrEqual(5); // level 1 by default
  // The scripted sack: one hen too many, the fox on the gate spot.
  await lis(page, (l) => { const w = l.app.world; w.fox.sack = w.task.n + 1; w.fox.x = w.gate.x; w.fox.y = w.gate.y; });
  await until(page, () => (window as any).__lis.app.world.canGive(), null);
  await tap(page, 0, B.south); // ✕ gives the sack
  await until(page, () => (window as any).__lis.app.world.delivery?.phase === 'count', null, 5000);
  // The farmer counts hen by hen; mashing ✕ changes nothing.
  for (let i = 0; i < 4; i++) await tap(page, 0, B.south);
  await until(page, () => (window as any).__lis.app.world.delivery?.phase === 'verdict', null);
  expect(await lis(page, (l) => [l.app.world.delivery.counted, l.app.world.delivery.outcome])).toEqual([n + 1, { kind: 'too-many', diff: 1 }]);
  // Every hen comes back into the sack (D4).
  await until(page, (k) => { const w = (window as any).__lis.app.world; return w.delivery === null && w.fox.sack === k; }, n + 1);
  // □ lets one hen out; then give again.
  await tap(page, 0, B.west);
  await until(page, (k) => (window as any).__lis.app.world.fox.sack === k, n, 5000);
  await until(page, () => (window as any).__lis.app.world.canGive(), null, 5000);
  await tap(page, 0, B.south);
  await until(page, () => (window as any).__lis.app.world.delivery?.phase === 'celebrate', null);
  expect(await lis(page, (l) => l.app.world.delivery.reward)).toBe('egg'); // not the first try: a plain egg
  await until(page, () => { const w = (window as any).__lis.app.world; return w.delivery === null && w.task !== null; }, null);
  const after = await lis(page, (l) => ({ progress: l.app.world.progress, saved: JSON.parse(localStorage.getItem('lis.progress') ?? 'null') }));
  expect(after.progress).toMatchObject({ eggs: 1, golden: 0, tasksDone: 1, coopHens: n });
  expect(after.progress.task.n).not.toBe(n);
  expect(after.saved).toEqual(after.progress);

  // Reload: the eggs, the day's progress and the current task are still there.
  await boot(page, '?test&seed=99');
  expect(await lis(page, (l) => l.app.world.progress)).toEqual(after.progress);
});

test('?level=3 sets the counting level and keeps it', async ({ page }) => {
  await boot(page, '?test&level=3');
  expect(await lis(page, (l) => [l.app.world.level, l.app.settings.level])).toEqual([3, 3]);
  await boot(page, '?test');
  expect(await lis(page, (l) => l.app.world.level)).toBe(3);
});
