/** Task T15: the title, pause, the parent gate, settings and the parent corner, with each kind of input alone. */
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { B, installFakePads, tap } from './fakepad.ts';

/** Wait until a condition holds. `fn` runs in the page with `arg` (the page's CSP forbids string predicates). */
const until = <A>(page: Page, fn: (a: A) => boolean, arg: A, timeout = 10_000) => page.waitForFunction(fn as (a: unknown) => boolean, arg as unknown, { timeout });
const screenIs = (page: Page, s: string, timeout = 5000) => until(page, (x) => (window as any).__lis.app.screen === x, s, timeout);
/** A key press, then a frame or two (two presses of one key in the same frame count once). */
const key = async (page: Page, k: string) => { await page.keyboard.press(k); await page.waitForTimeout(80); };
const app = (page: Page) => lis(page, (l) => ({
  screen: l.app.screen as string, tick: l.app.tick as number, time: l.app.world.time as number, paused: l.app.audio.paused as boolean,
  level: l.app.world.level as number, n: l.app.world.task?.n as number, focus: l.game.scene.getScene('ui').focus as number,
}));

/** CSS position of a menu item (by index), the back arrow, the gate's spot or the mouse's pause icon. */
const where = async (page: Page, what: number | 'back' | 'spot' | 'mouse-pause') => {
  await page.waitForTimeout(120); // the menu is drawn on the next frame
  return page.evaluate((w) => {
    const l = (window as any).__lis, u = l.game.scene.getScene('ui'), k = innerWidth / l.app.platform.viewW;
    if (w === 'spot') return { x: u.gateSpot.x * k, y: u.gateSpot.y * k };
    if (w === 'mouse-pause') return { x: u.mousePause.x * k, y: u.mousePause.y * k };
    const h = w === 'back' ? u.hits.find((x: any) => x.focus === undefined && x.x === 0 && x.y === 0) : u.hits.find((x: any) => x.focus === w);
    return { x: (h.x + h.w / 2) * k, y: (h.y + h.h / 2) * k };
  }, what);
};

test('keyboard alone: title, pause freezes the world, the gate needs 3 s, the level applies from the next task', async ({ page }) => {
  test.setTimeout(90_000);
  await boot(page, '?test&seed=3&level=3', { title: true });
  // The title: the world waits.
  expect((await app(page)).screen).toBe('title');
  await page.waitForTimeout(300);
  expect((await app(page)).tick).toBe(0);
  await page.keyboard.press('KeyK'); // any key
  await screenIs(page, 'play');
  await until(page, () => (window as any).__lis.app.world.task !== null, null);
  await lis(page, (l) => { l.app.world.progress.task.n = 9; });

  // Esc pauses: the world stops and the game's sounds are paused.
  await page.keyboard.press('Escape');
  await screenIs(page, 'pause');
  const frozen = await app(page);
  expect(frozen.paused).toBe(true);
  expect(frozen.focus).toBe(0); // resume is selected
  await page.waitForTimeout(400);
  expect((await app(page)).time).toBe(frozen.time);

  // Settings sit behind the gate: letting go early does nothing.
  await key(page, 'ArrowRight');
  await key(page, 'ArrowRight');
  await until(page, () => (window as any).__lis.game.scene.getScene('ui').focus === 2, null);
  await page.keyboard.press('Space');
  await screenIs(page, 'gate');
  await page.keyboard.down('Space');
  await page.waitForTimeout(1500);
  await page.keyboard.up('Space');
  await page.waitForTimeout(300);
  expect((await app(page)).screen).toBe('gate');
  const t0 = Date.now();
  await page.keyboard.down('Space');
  await screenIs(page, 'settings', 6000);
  expect(Date.now() - t0).toBeGreaterThanOrEqual(2900);
  await page.keyboard.up('Space');

  // Level 3 → 1: the current task keeps its 9.
  await key(page, 'ArrowLeft');
  await key(page, 'ArrowLeft');
  await until(page, () => (window as any).__lis.app.world.level === 1, null);
  expect(await lis(page, (l) => [l.app.settings.level, l.app.world.task.n])).toEqual([1, 9]);
  await page.keyboard.press('Escape');
  await screenIs(page, 'pause');
  await page.keyboard.press('Escape');
  await screenIs(page, 'play');
  expect((await app(page)).paused).toBe(false);

  // Deliver the 9: the next task is from level 1's range.
  await lis(page, (l) => { const w = l.app.world; w.fox.sack = 9; w.fox.x = w.gate.x; w.fox.y = w.gate.y; });
  await until(page, () => (window as any).__lis.app.world.canGive(), null);
  await page.keyboard.press('Space');
  await until(page, () => { const w = (window as any).__lis.app.world; return !w.delivery && w.task && w.progress.tasksDone === 1; }, null, 30_000);
  const n = (await app(page)).n;
  expect(n).toBeGreaterThanOrEqual(3);
  expect(n).toBeLessThanOrEqual(5);
});

test('a DualSense alone: start, pause, controls picture, gate, language', async ({ page }) => {
  test.setTimeout(60_000);
  await installFakePads(page);
  await boot(page, '?test&seed=3', { title: true });
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.south);
  await screenIs(page, 'play');
  await tap(page, 0, B.start);
  await screenIs(page, 'pause');
  await tap(page, 0, B.right);
  await tap(page, 0, B.south);
  await screenIs(page, 'controls');
  await tap(page, 0, B.east);
  await screenIs(page, 'pause');
  expect((await app(page)).focus).toBe(1); // back where it was
  await tap(page, 0, B.right);
  await tap(page, 0, B.south);
  await screenIs(page, 'gate');
  // Hold ✕ for 3 s.
  await page.evaluate(() => (window as any).__pads.press(0, 0, true));
  await screenIs(page, 'settings', 6000);
  await page.evaluate(() => (window as any).__pads.press(0, 0, false));
  // Down to the language, right: Polish.
  await tap(page, 0, B.down);
  await tap(page, 0, B.right);
  await until(page, () => (window as any).__lis.app.settings.lang === 'pl', null);
  expect(await lis(page, (l) => l.app.lang)).toBe('pl');
  await tap(page, 0, B.east);
  await screenIs(page, 'pause');
  // Once passed, the gate stays open until the game resumes (D61).
  await tap(page, 0, B.right);
  await tap(page, 0, B.south);
  await screenIs(page, 'parent');
  await tap(page, 0, B.start); // Options resumes from anywhere
  await screenIs(page, 'play');
});

test('the mouse alone: start, the pause icon, the gate held on its spot, a parent corner page', async ({ page }) => {
  test.setTimeout(60_000);
  await boot(page, '?test&seed=3', { title: true });
  await page.mouse.click(400, 300);
  await screenIs(page, 'play');
  await page.mouse.move(500, 500);
  await page.mouse.move(520, 510);
  const p = await where(page, 'mouse-pause');
  expect(await lis(page, (l) => l.game.scene.getScene('ui').mousePause.visible)).toBe(true);
  await page.mouse.click(p.x, p.y);
  await screenIs(page, 'pause');
  const parent = await where(page, 3);
  await page.mouse.click(parent.x, parent.y);
  await screenIs(page, 'gate');
  const spot = await where(page, 'spot');
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect((await app(page)).screen).toBe('gate');
  await page.mouse.down();
  await screenIs(page, 'parent', 6000);
  await page.mouse.up();
  const credits = await where(page, 4);
  await page.mouse.click(credits.x, credits.y);
  await screenIs(page, 'page');
  expect(await lis(page, (l) => l.game.scene.getScene('ui').pageKey)).toBe('credits');
  const back = await where(page, 'back');
  await page.mouse.click(back.x, back.y);
  await screenIs(page, 'parent');
  await page.mouse.click(back.x, back.y);
  await screenIs(page, 'pause');
  const play = await where(page, 0);
  await page.mouse.click(play.x, play.y);
  await screenIs(page, 'play');
});

test.describe('touch alone on an iPad', () => {
  test.use({
    viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  const fingers = (cdp: CDPSession, type: 'touchStart' | 'touchEnd', ...points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });

  test('tap to start, the pause icon, a finger on the gate, a setting, back to the game; menu taps never move the fox', async ({ page }) => {
    test.setTimeout(60_000);
    await boot(page, '?test&seed=7', { title: true });
    const cdp = await page.context().newCDPSession(page);
    await page.touchscreen.tap(590, 410);
    await screenIs(page, 'play');
    expect(await lis(page, (l) => l.app.tapMove.goal)).toBeNull();
    const pause = await lis(page, (l) => { const t = l.game.scene.getScene('farm').touch.layout.pause, k = innerWidth / l.app.platform.viewW; return { x: t.x * k, y: t.y * k }; });
    await page.touchscreen.tap(pause.x, pause.y);
    await screenIs(page, 'pause');
    const settings = await where(page, 2);
    await page.touchscreen.tap(settings.x, settings.y);
    await screenIs(page, 'gate');
    // A finger lifted early does nothing; one kept on the circle for 3 s opens settings.
    const spot = await where(page, 'spot');
    await fingers(cdp, 'touchStart', spot);
    await page.waitForTimeout(1000);
    await fingers(cdp, 'touchEnd');
    await page.waitForTimeout(200);
    expect((await app(page)).screen).toBe('gate');
    await fingers(cdp, 'touchStart', spot);
    await screenIs(page, 'settings', 6000);
    await fingers(cdp, 'touchEnd');
    // Rumble is the sixth row on a tablet (no fullscreen there).
    const labels = await lis(page, (l) => l.game.scene.getScene('ui').items.map((i: any) => i.icon));
    const rumble = await where(page, labels.indexOf('rumble'));
    await page.touchscreen.tap(rumble.x, rumble.y);
    await until(page, () => (window as any).__lis.app.settings.rumble === false, null);
    expect(await lis(page, (l) => l.app.input.rumbleEnabled)).toBe(false);
    const back = await where(page, 'back');
    await page.touchscreen.tap(back.x, back.y);
    await screenIs(page, 'pause');
    const play = await where(page, 0);
    await page.touchscreen.tap(play.x, play.y);
    await screenIs(page, 'play');
    await page.waitForTimeout(300);
    expect(await lis(page, (l) => [l.app.tapMove.goal, l.app.inputSeen.pounce])).toEqual([null, 0]);
  });
});
