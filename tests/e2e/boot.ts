/** Shared helpers for the end-to-end tests: boot the game with the ?test hook and read window.__lis. */
import type { Page } from '@playwright/test';

export type Lis = { app: any; game: any };

/** Run a function against window.__lis in the page. */
export const lis = <T>(page: Page, fn: (l: Lis) => T) => page.evaluate(`(${fn.toString()})(window.__lis)`) as Promise<T>;

export async function boot(page: Page, query = '?test') {
  await page.goto('/' + query);
  await page.waitForFunction(() => (window as unknown as { __lis?: Lis }).__lis?.game.scene.isActive('farm'), undefined, { timeout: 30_000 });
}
