/**
 * Privacy and safety (CLAUDE.md "Privacy", PRD §7, task T16): nothing is ever fetched from another origin, the
 * Content Security Policy allows only the game's own origin and breaks nothing (WebGL, generated textures, sound and
 * voice decoding, the service worker), and there are no cookies and no links out.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { installFakePads } from './fakepad.ts';
import { give, until } from './day.ts';

/** Every CSP violation the page reports, from the first script on. */
async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
}
const cspViolations = (page: Page) => page.evaluate(() => (window as any).__csp as string[]);

test('no request to any other origin and no CSP violation while playing, in the parent corner and on reload', async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const origin = new URL(baseURL!).origin;
  // The page's requests and the service worker's (Chromium reports both on the context).
  const requests: string[] = [];
  context.on('request', (r) => requests.push(r.url()));
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /Content.Security.Policy/i.test(m.text())) problems.push(m.text()); });
  await watchCsp(page);
  await installFakePads(page);

  await boot(page, '?test&seed=5', { title: true });
  // The policy itself: only our own origin, nothing from anywhere else.
  const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toMatch(/https?:|\*|'unsafe-eval'/);
  expect(await lis(page, (l) => l.game.renderer.type)).toBe(2); // WebGL works under the policy

  await page.keyboard.press('KeyK');
  await until(page, () => (window as any).__lis.app.screen === 'play' && (window as any).__lis.app.audio.running && !!(window as any).__lis.app.world.task, null);
  await page.evaluate(() => (window as any).__pads.connect(0));
  const n: number = await lis(page, (l) => l.app.world.task.n);
  expect(await give(page, n)).toBe('exact');

  // The parent corner's pages (the credits read the voice manifest).
  await page.keyboard.press('Escape');
  await until(page, () => (window as any).__lis.app.screen === 'pause', null);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80); }
  await page.keyboard.press('Space');
  await page.keyboard.down('Space');
  await until(page, () => (window as any).__lis.app.screen === 'parent', null, 6000);
  await page.keyboard.up('Space');
  const pages = await lis(page, (l) => l.game.scene.getScene('ui').items.length as number);
  const seen = new Set<string>();
  for (let i = 0; i < pages; i++) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    if (await lis(page, (l) => l.app.screen === 'page')) {
      seen.add(await lis(page, (l) => l.game.scene.getScene('ui').pageKey));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(80);
  }

  expect([...seen].sort()).toEqual(['about', 'connect', 'credits', 'install', 'levels', 'trouble']);

  // The service worker is in charge after a reload; the game still asks nobody else for anything.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await boot(page, '?test&seed=6');
  await until(page, () => !!navigator.serviceWorker.controller, null);
  await page.waitForTimeout(1000);

  const foreign = requests.filter((u) => !u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== origin);
  expect(foreign, 'requests to other origins').toEqual([]);
  expect(requests.length).toBeGreaterThan(10);
  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  // No links out of the game (the parent corner names the address instead, T15).
  expect(await page.locator('a[href]').count()).toBe(0);
});

test('the privacy page: up to date, its own strict policy, no links out', async ({ page, baseURL }) => {
  await watchCsp(page);
  await page.goto('/privacy.html');
  await expect(page.locator('h1')).toContainText('Lis');
  const text = await page.locator('body').innerText();
  for (const s of ['collects nothing', 'offline', 'voice', 'Lis nic nie zbiera']) expect(text).toContain(s);
  const links = await page.locator('a[href]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  for (const href of links) expect(new URL(href).origin).toBe(new URL(baseURL!).origin);
  expect(await cspViolations(page)).toEqual([]);
});
