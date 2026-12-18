/** Shared helpers for the end-to-end tests: boot the game with the ?test hook and read window.__lis. */
import type { Page } from '@playwright/test';

export type Lis = { app: any; game: any };

/** Run a function against window.__lis in the page. */
export const lis = <T>(page: Page, fn: (l: Lis) => T) => page.evaluate(`(${fn.toString()})(window.__lis)`) as Promise<T>;

/**
 * Load the game. It opens on the title (task T15); unless `title` is set, the game is started straight away, as if a
 * button had been pressed, so tests begin in play. It waits for the real scenery, not the boxes shown until then
 * (D75), unless `boxes` is set.
 */
export async function boot(page: Page, query = '?test', opts: { title?: boolean; boxes?: boolean } = {}) {
  await page.goto('/' + query);
  await page.waitForFunction((boxes) => {
    const l = (window as unknown as { __lis?: Lis }).__lis;
    return l?.game.scene.isActive('farm') && l.game.scene.isActive('ui') && (boxes || !l.game.scene.isActive('load'));
  }, !!opts.boxes, { timeout: 30_000 });
  if (opts.title) return;
  await lis(page, (l) => l.app.start());
  // The world's first tick sets the task.
  await page.waitForFunction(() => (window as unknown as { __lis: Lis }).__lis.app.tick > 1, undefined, { timeout: 10_000 });
}
