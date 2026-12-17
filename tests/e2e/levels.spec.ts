import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';

/** Wait until a condition holds. `fn` runs in the page with `arg` (the page's CSP forbids string predicates). */
const until = <A>(page: Page, fn: (a: A) => boolean, arg: A, timeout = 20_000) => page.waitForFunction(fn as (a: unknown) => boolean, arg as unknown, { timeout });

test('each counting level shows its row of the §6 table (task T08)', async ({ page }) => {
  test.setTimeout(90_000);
  const seen: Record<number, unknown> = {};
  for (const level of [1, 2, 3]) {
    await boot(page, `?test&seed=3&level=${level}`);
    // While hunting: two hens too many in the sack.
    const n: number = await lis(page, (l) => { const w = l.app.world; w.fox.sack = w.task.n + 2; return w.task.n; });
    await page.waitForTimeout(100);
    const corner = await lis(page, (l) => l.game.scene.getScene('farm').hud.cornerShown);
    // Looking in the sack.
    await page.keyboard.press('KeyQ');
    await until(page, (k) => (window as any).__lis.app.world.sackView?.counted >= k || (window as any).__lis.app.world.level === 3, 3);
    await page.waitForTimeout(700);
    const sack = await lis(page, (l) => l.game.scene.getScene('farm').hud.sackShown);
    await page.keyboard.press('KeyQ');
    await until(page, () => (window as any).__lis.app.world.sackView === null, null, 5000);
    // A wrong delivery.
    await lis(page, (l) => { const w = l.app.world; w.fox.x = w.gate.x; w.fox.y = w.gate.y; });
    await until(page, () => (window as any).__lis.app.world.canGive(), null, 5000);
    await page.keyboard.press('Space');
    await until(page, () => (window as any).__lis.app.world.delivery?.phase === 'verdict', null);
    await page.waitForTimeout(100);
    const wrong = await lis(page, (l) => l.game.scene.getScene('farm').board.feedback);
    seen[level] = { corner, sack, wrong, n };
    expect(corner.n).toBe(n);
  }
  const n = (l: number) => (seen[l] as { n: number }).n;
  expect(seen[1]).toMatchObject({ corner: { cells: n(1), filled: n(1), extras: 2 }, sack: { layout: 'frame' }, wrong: { kind: 'difference', sign: '-', count: 2 } });
  expect((seen[1] as any).sack.count).toBeGreaterThanOrEqual(3);
  expect(seen[2]).toMatchObject({ corner: { cells: n(2), filled: 0, extras: 0 }, sack: { layout: 'frame' }, wrong: { kind: 'difference', sign: '-', count: 2 } });
  expect((seen[2] as any).sack.count).toBeGreaterThanOrEqual(3);
  expect(seen[3]).toMatchObject({ corner: { cells: 0, filled: 0, extras: 0 }, sack: { layout: 'jumble', count: 0 }, wrong: { kind: 'mark', tooMany: true } });
});

test('never lost: edge icons for hens off screen, the house while carrying hens away from the farm (§4)', async ({ page }) => {
  await boot(page, '?test&seed=3');
  // Hens start out of sight of the farm (D16), so at the start there are edge icons and no house.
  await until(page, () => (window as any).__lis.game.scene.getScene('farm').hud.edges.length === 3, null, 5000);
  expect(await lis(page, (l) => l.game.scene.getScene('farm').hud.houseAt)).toBeNull();
  // Far from the farm with a hen in the sack: the house icon.
  await lis(page, (l) => { const w = l.app.world; w.fox.x = 6.5; w.fox.y = 40.5; w.fox.sack = 1; });
  await until(page, () => !!(window as any).__lis.game.scene.getScene('farm').hud.houseAt, null, 5000);
  // Behind the farmhouse the fox shows as an outline.
  await lis(page, (l) => { const w = l.app.world; w.fox.x = 17.5; w.fox.y = 17.5; });
  await until(page, () => (window as any).__lis.game.scene.getScene('farm').foxHidden === true, null, 5000);
  expect(await lis(page, (l) => l.game.scene.getScene('farm').foxView.outline.visible)).toBe(true);
});

test('never lost: a hen behind the forest edge shows as an outline, however far from the fox (D72)', async ({ page }) => {
  await boot(page, '?test&seed=3');
  // The fox 7 tiles away on open grass; a hen on the spawn row by the bottom forest edge, behind its trees.
  const id = await lis(page, (l) => {
    const w = l.app.world;
    w.fox.x = 24.5; w.fox.y = 38.5;
    const h = w.hens[0];
    h.x = 18.5; h.y = 44.5; h.state = 'tired'; h.stateT = 0;
    return h.id;
  });
  await until(page, (hen: number) => (window as any).__lis.game.scene.getScene('farm').hiddenHens.has(hen), id, 5000);
  expect(await page.evaluate((hen) => (window as any).__lis.game.scene.getScene('farm').henViews.sprites.get(hen).outline.visible, id)).toBe(true);
  expect(await lis(page, (l) => l.game.scene.getScene('farm').foxHidden)).toBe(false);
});
