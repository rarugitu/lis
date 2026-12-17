/** The generated UI art in the game (task T12, PRD Appendix B.6, D55–D59). */
import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { B, installFakePads, tap } from './fakepad.ts';

/** Texture keys of every visible object in the farm and the menus. */
const shownKeys = (page: Page) => lis(page, (l) => {
  const keys = new Set<string>();
  const walk = (o: any) => {
    if (!o.visible) return;
    if (o.texture?.key) keys.add(o.texture.key);
    if (o.list) for (const c of o.list) walk(c);
  };
  for (const s of ['farm', 'ui']) for (const o of l.game.scene.getScene(s).children.list) walk(o);
  return [...keys];
});

test('the HUD, the board, the gate and the sack view draw with the UI art, no placeholders (T12, D55)', async ({ page }) => {
  await boot(page, '?test&seed=3&level=1');
  await lis(page, (l) => { const w = l.app.world; w.fox.sack = w.task.n + 1; w.fox.x = w.gate.x; w.fox.y = w.gate.y; });
  await page.waitForFunction(() => (window as any).__lis.app.world.canGive());
  await page.waitForTimeout(200);
  const play = await shownKeys(page);
  for (const k of ['ui-board', 'ui-digit', 'ui-slot', 'ui-hen', 'ui-egg', 'ui-give', 'ui-prompt', 'ui-gate', 'ui-post']) expect(play, k).toContain(k);
  expect(play.filter((k) => k.startsWith('ph-'))).toEqual([]);
  await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => (window as any).__lis.app.world.sackView !== null);
  await page.waitForTimeout(200);
  const sack = await shownKeys(page);
  for (const k of ['ui-sack', 'ui-cell', 'ui-sack-hen']) expect(sack, k).toContain(k);
  expect(sack.filter((k) => k.startsWith('ph-'))).toEqual([]);
});

test('the menus draw with the UI art and the pixel font (T12, D59)', async ({ page }) => {
  await boot(page, '?test&seed=3', { title: true });
  await page.waitForTimeout(300);
  const title = await shownKeys(page);
  expect(title).toEqual(expect.arrayContaining(['logo-big', 'ui-press']));
  await lis(page, (l) => { l.app.start(); l.app.openPause(); });
  await page.waitForTimeout(300);
  await lis(page, (l) => { const u = l.game.scene.getScene('ui'); u.gateOpen = true; l.app.screen = 'settings'; });
  await page.waitForTimeout(300);
  const settings = await shownKeys(page);
  expect(settings).toEqual(expect.arrayContaining(['ui-panel', 'ui-focus', 'ui-icon', 'ui-pip', 'ui-switch', 'font']));
  expect(settings.filter((k) => k.startsWith('ph-'))).toEqual([]);
});

test('the give prompt matches the controller in use: shapes, letters, a neutral diamond, the keys (§5, D57)', async ({ page }) => {
  await installFakePads(page);
  await boot(page, '?test&seed=3');
  const shown = async () => {
    await lis(page, (l) => { const w = l.app.world; w.fox.sack = 2; w.fox.x = w.gate.x; w.fox.y = w.gate.y; });
    await page.waitForFunction(() => (window as any).__lis.app.world.canGive());
    await page.waitForTimeout(100);
    return lis(page, (l) => l.game.scene.getScene('farm').gate.shown);
  };
  await page.keyboard.press('KeyW');
  expect(await shown()).toEqual({ family: 'keys' });
  const pads: [string, string][] = [
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'ps'],
    ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xbox'],
    ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'nintendo'],
    ['Some Pad (STANDARD GAMEPAD Vendor: 1234 Product: 5678)', 'neutral'],
  ];
  for (const [i, [id, family]] of pads.entries()) {
    await page.evaluate(([n, s]) => (window as any).__pads.connect(n, s), [i, id] as [number, string]);
    await tap(page, i, B.r3);
    expect(await shown(), id).toEqual({ family });
  }
});
