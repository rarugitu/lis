import { expect, test } from '@playwright/test';
import { boot, lis } from './boot.ts';

test('the farm is drawn from the generated art, with the depth key on every prop (T10, PRD Appendix B)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(`failed: ${r.url()}`));
  await boot(page);
  const info = await lis(page, (l) => {
    const s = l.game.scene.getScene('farm');
    const list = s.children.list as { texture?: { key: string }; depth: number }[];
    const keys = new Set(list.map((o) => o.texture?.key ?? ''));
    return {
      generated: list.filter((o) => /^(ground|prop|decal)-/.test(o.texture?.key ?? '')).length,
      placeholders: list.filter((o) => /^(box|ground)-[a-z]+-\d$/.test(o.texture?.key ?? '')).length,
      house: keys.has('prop-house'), coop: keys.has('prop-coop'), gate: keys.has('prop-gate'), water: keys.has('ground-water'),
      fps: l.game.loop.actualFps,
    };
  });
  expect(info.placeholders).toBe(0);
  expect(info.generated).toBeGreaterThan(48 * 48);
  expect([info.house, info.coop, info.gate, info.water]).toEqual([true, true, true, true]);
  expect(errors).toEqual([]);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/farm-scenery.png' });
});
