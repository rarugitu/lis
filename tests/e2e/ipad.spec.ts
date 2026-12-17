import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { B, installFakePads, tap } from './fakepad.ts';

// Chromium pretending to be an iPad 10th gen (D13). Safari itself still needs a real iPad.
test.use({
  viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
});

type Point = { x: number; y: number };

/** Wait until a condition holds. `fn` runs in the page with `arg` (the page's CSP forbids string predicates). */
const until = <A>(page: Page, fn: (a: A) => boolean, arg: A, timeout = 20_000) => page.waitForFunction(fn as (a: unknown) => boolean, arg as unknown, { timeout });

async function start(page: Page): Promise<CDPSession> {
  await installFakePads(page);
  await boot(page, '?test&seed=7');
  return page.context().newCDPSession(page);
}

/** Screen positions (CSS pixels) of the controls. */
const controls = (page: Page) => lis(page, (l) => {
  const t = l.game.scene.getScene('farm').touch.layout, k = innerWidth / l.app.platform.viewW;
  const at = (c: any, dx = 0, dy = 0) => ({ x: (c.x + dx) * k, y: (c.y + dy) * k });
  return { left: at(t.wheel, -20), right: at(t.wheel, 20), up: at(t.wheel, 0, -20), upRight: at(t.wheel, 15, -15), pounce: at(t.buttons[0]), release: at(t.buttons[1]), sack: at(t.buttons[2]), pause: at(t.pause) };
});
/** Screen position (CSS pixels) of a ground point, lifted `lift` game pixels (a hen's body). */
const screenOf = (page: Page, g: Point, lift = 0) => page.evaluate(([gx, gy, lf]) => {
  const l = (window as any).__lis, cam = l.game.scene.getScene('farm').cameras.main, k = innerWidth / l.app.platform.viewW;
  return { x: ((gx - gy) * 16 - cam.scrollX) * k, y: ((gx + gy) * 8 - lf - cam.scrollY) * k };
}, [g.x, g.y, lift] as const);
const fingers = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: Point[]) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
const fox = (page: Page) => lis(page, (l) => { const f = l.app.world.fox; return { x: f.x as number, y: f.y as number, state: f.state as string, sack: f.sack as number }; });
/** The fox's position across the screen: ground x − y (screen left is smaller). */
const across = async (page: Page) => { const f = await fox(page); return f.x - f.y; };
/** Put a hen that sits tired for a long while at a ground point; returns its id. */
const sittingHen = (page: Page, g: Point) => page.evaluate(([x, y]) => { const h = (window as any).__lis.app.world.addHen(x, y, 'tired'); h.stateT = -3600; return h.id as number; }, [g.x, g.y] as const);

test('the touch controls show on an iPad; the wheel and the buttons work together (§5)', async ({ page }) => {
  const cdp = await start(page);
  expect(await lis(page, (l) => [l.app.platform.touchControls, l.app.input.touch.enabled])).toEqual([true, true]);
  const c = await controls(page);
  const x0 = await across(page);
  await fingers(cdp, 'touchStart', c.left);
  await until(page, (x) => { const f = (window as any).__lis.app.world.fox; return x - (f.x - f.y) > 1.5; }, x0, 5000);
  expect(await lis(page, (l) => l.app.input.active)).toBe('touch');
  await fingers(cdp, 'touchStart', c.left, c.pounce);
  await until(page, () => (window as any).__lis.app.world.fox.state === 'pounce', null, 3000);
  // Sliding to the other side of the wheel turns the fox around.
  await fingers(cdp, 'touchEnd', c.left);
  await page.waitForTimeout(600);
  await fingers(cdp, 'touchMove', c.right);
  await page.waitForTimeout(300);
  const x1 = await across(page);
  await until(page, (x) => { const f = (window as any).__lis.app.world.fox; return (f.x - f.y) - x > 1; }, x1, 5000);
  await fingers(cdp, 'touchEnd');
  await page.waitForTimeout(150);
  const x2 = await across(page);
  await page.waitForTimeout(300);
  expect(await across(page)).toBe(x2);
  // One thumb on the line between two quarters lights both and runs diagonally (up-right: ground −y).
  const f0 = await fox(page);
  await fingers(cdp, 'touchStart', c.upRight);
  await until(page, (y) => y - (window as any).__lis.app.world.fox.y > 1, f0.y, 5000);
  expect(await lis(page, (l) => ['up', 'right'].map((d) => l.game.scene.getScene('farm').touch.lit.get(d).visible))).toEqual([true, true]);
  await fingers(cdp, 'touchEnd');
  const f1 = await fox(page);
  expect(Math.abs(f1.x - f0.x)).toBeLessThan(0.3);
});

test('tap-to-move: a tap on the ground runs the fox there; touching the wheel cancels a run (§5)', async ({ page }) => {
  const cdp = await start(page);
  const f = await fox(page);
  const goal = { x: f.x - 4, y: f.y + 5 }; // the yard, down-left on the screen
  const p = await screenOf(page, goal);
  await page.touchscreen.tap(p.x, p.y);
  expect(await lis(page, (l) => l.app.tapMove.goal?.kind)).toBe('ground');
  await until(page, () => (window as any).__lis.game.scene.getScene('farm').touch.marker.visible, null, 3000);
  await until(page, () => !(window as any).__lis.app.tapMove.active, null, 10_000);
  const end = await fox(page);
  expect(Math.hypot(end.x - goal.x, end.y - goal.y)).toBeLessThan(0.3);
  // A run around the farmhouse, cut short by the wheel.
  const q = await screenOf(page, { x: 17.5, y: 14.5 });
  await page.touchscreen.tap(q.x, q.y);
  await page.waitForTimeout(300);
  await fingers(cdp, 'touchStart', (await controls(page)).up);
  await page.waitForTimeout(50);
  await fingers(cdp, 'touchEnd');
  expect(await lis(page, (l) => l.app.tapMove.active)).toBe(false);
});

test('a tapped hen is chased and caught without pressing pounce (§5)', async ({ page }) => {
  await start(page);
  const f = await fox(page);
  const at = { x: f.x - 5, y: f.y - 1 }; // on the yard, left on the screen
  const id = await sittingHen(page, at);
  const p = await screenOf(page, at, 5);
  await page.touchscreen.tap(p.x, p.y);
  expect(await lis(page, (l) => l.app.tapMove.goal)).toEqual({ kind: 'hen', id });
  await until(page, (h) => (window as any).__lis.app.world.fox.sack === 1 && !(window as any).__lis.app.world.hen(h), id, 10_000);
  expect(await lis(page, (l) => l.app.inputSeen.pounce)).toBeGreaterThanOrEqual(1); // pressed by tap-to-move, not by a finger
});

test('a full task played by touch only: tap hens, tap the gate, press the big button (§5)', async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  const n: number = await lis(page, (l) => l.app.world.task.n);
  const f = await fox(page);
  // The hens wander far off; a few sit down near the farm for the test.
  for (let i = 0; i < n; i++) await sittingHen(page, { x: f.x - 3 + i * 1.2, y: f.y + 4 + (i % 2) });
  for (let caught = 0; caught < n; caught++) {
    const h = await lis(page, (l) => { const w = l.app.world; return w.hens.filter((x: any) => x.state === 'tired').sort((a: any, b: any) => Math.hypot(a.x - w.fox.x, a.y - w.fox.y) - Math.hypot(b.x - w.fox.x, b.y - w.fox.y))[0]; });
    const p = await screenOf(page, h, 5);
    await page.touchscreen.tap(p.x, p.y);
    await until(page, (k) => (window as any).__lis.app.world.fox.sack === k && !(window as any).__lis.app.tapMove.active, caught + 1, 15_000);
  }
  // The gate: tap the glowing spot, then the big button gives the sack.
  const g = await lis(page, (l) => l.app.world.gate);
  const gp = await screenOf(page, g);
  await page.touchscreen.tap(gp.x, gp.y);
  await until(page, () => (window as any).__lis.app.world.canGive(), null, 10_000);
  await page.touchscreen.tap((await controls(page)).pounce.x, (await controls(page)).pounce.y);
  await until(page, () => (window as any).__lis.app.world.delivery?.phase === 'celebrate', null, 20_000);
  expect(await lis(page, (l) => l.app.world.delivery.reward)).toBe('golden');
  // The release and sack buttons and pause reach the game too.
  const c = await controls(page);
  for (const b of [c.release, c.sack, c.pause]) await page.touchscreen.tap(b.x, b.y);
  await until(page, () => { const s = (window as any).__lis.app.inputSeen; return s.release >= 1 && s.sack >= 1 && s.pause >= 1; }, null, 5000);
});

test('long press and double tap do nothing at the system level (§5)', async ({ page }) => {
  const cdp = await start(page);
  await page.evaluate(() => {
    const seen: [string, boolean][] = (window as any).__seen = [];
    for (const t of ['touchstart', 'contextmenu', 'selectstart']) window.addEventListener(t, (e) => seen.push([t, e.defaultPrevented]));
  });
  const c = await controls(page);
  await fingers(cdp, 'touchStart', c.left);
  await page.waitForTimeout(1500);
  expect(await lis(page, (l) => [...l.app.input.touch.held])).toEqual(['left']); // still steering
  await fingers(cdp, 'touchEnd');
  // A double tap on the farm.
  for (let i = 0; i < 2; i++) { await fingers(cdp, 'touchStart', { x: 600, y: 300 }); await fingers(cdp, 'touchEnd'); await page.waitForTimeout(60); }
  await page.waitForTimeout(300);
  const seen = await page.evaluate(() => (window as any).__seen as [string, boolean][]);
  expect(seen.filter(([t]) => t === 'touchstart').length).toBe(3);
  expect(seen.every(([, prevented]) => prevented)).toBe(true);
  expect(await page.evaluate(() => [window.visualViewport?.scale ?? 1, document.getSelection()?.toString() ?? ''])).toEqual([1, '']);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('canvas')!).touchAction)).toBe('none');
});

test('a controller press takes the emphasis away from the touch controls (§5)', async ({ page }) => {
  await start(page);
  await until(page, () => (window as any).__lis.game.scene.getScene('farm').touch.emphasis > 0.85, null, 5000);
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.west);
  await until(page, () => (window as any).__lis.game.scene.getScene('farm').touch.emphasis < 0.6, null, 5000);
  expect(await lis(page, (l) => l.app.input.active)).toContain('pad:0');
});
