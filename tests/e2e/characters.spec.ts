import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';

/** Run a snippet against window.__lis as `l` (the page's CSP forbids string predicates, so build a function). */
const run = <T>(page: Page, body: string) => page.evaluate(`((l) => { ${body} })(window.__lis)`) as Promise<T>;
const until = (page: Page, body: string, timeout = 15_000) => page.waitForFunction(new Function(`const l = window.__lis; return (${body});`) as () => boolean, undefined, { timeout });

/** A screenshot clip round a ground point (tiles), in page pixels. */
async function clipAround(page: Page, gx: number, gy: number, w = 240, h = 200) {
  const p = await page.evaluate(([x, y]) => {
    const l = (window as any).__lis;
    const cam = l.game.scene.getScene('farm').cameras.main;
    const r = l.game.canvas.getBoundingClientRect();
    const k = r.width / l.game.scale.width;
    return { x: r.left + ((x - y) * 16 - cam.scrollX) * cam.zoom * k, y: r.top + ((x + y) * 8 - cam.scrollY) * cam.zoom * k };
  }, [gx, gy]);
  return { x: Math.max(0, p.x - w / 2), y: Math.max(0, p.y - h * 0.65), width: w, height: h };
}

test('the fox, the hens and the farmer are drawn from their sheets (T11, PRD Appendix B.5)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(`failed: ${r.url()}`));
  await boot(page, '?test&seed=3');
  const info = await lis(page, (l) => {
    const s = l.game.scene.getScene('farm');
    const keys = (s.children.list as { texture?: { key: string }; scrollFactorX: number }[]).filter((o) => o.scrollFactorX !== 0).map((o) => o.texture?.key ?? '');
    const count = (k: string) => keys.filter((x) => x === k).length;
    return {
      fox: count('fox'), hens: count('hen'), farmer: count('farmer'), shadows: count('shadow-fox') + count('shadow-hen') + count('shadow-farmer'),
      placeholders: keys.filter((k) => /^ph-(fox|nose|tail|hen|hen-peck|hen-tired|hen-head|farmer|sack-\d|shadow|feather)$/.test(k)).length,
      free: l.app.world.hens.length,
    };
  });
  expect(info.fox).toBe(1);
  expect(info.farmer).toBe(1);
  expect(info.hens).toBeGreaterThanOrEqual(info.free);
  expect(info.shadows).toBeGreaterThanOrEqual(2 + info.free);
  expect(info.placeholders).toBe(0);
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'test-results/t11-farm.png' });
});

test('the fox faces all 8 directions, mirroring NW, W and SW (D31), and its sack grows at 5 and 9 hens (§3.4.2)', async ({ page }) => {
  await boot(page, '?test&seed=3');
  const fox = await lis(page, (l) => ({ x: l.app.world.fox.x, y: l.app.world.fox.y }));
  const seen: Record<string, { frame: number; flip: boolean }> = {};
  for (const f of ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']) {
    await run(page, `l.app.world.fox.facing = '${f}'; l.app.world.fox.sack = 6;`);
    await page.waitForTimeout(100);
    // The idle animation's frame within its row: compare rows (the facing), not the time.
    seen[f] = await run(page, `const b = l.game.scene.getScene('farm').foxView.body; return { frame: Math.floor(Number(b.frame.name) / 6), flip: b.flipX };`);
    await page.screenshot({ path: `test-results/t11-fox-${f}.png`, clip: await clipAround(page, fox.x, fox.y, 200, 160) });
  }
  expect(new Set(['S', 'SE', 'E', 'NE', 'N'].map((f) => seen[f].frame)).size).toBe(5);
  for (const [m, d] of [['NW', 'NE'], ['W', 'E'], ['SW', 'SE']]) expect(seen[m]).toEqual({ frame: seen[d].frame, flip: true });
  for (const f of ['S', 'SE', 'E', 'NE', 'N']) expect(seen[f].flip).toBe(false);

  // The sack's variant is its row pair (still, wriggle) in the sheet: empty, few, many, full.
  const variant: number[] = [];
  for (const n of [0, 1, 4, 5, 8, 9, 12]) {
    await run(page, `l.app.world.fox.sack = ${n};`);
    await page.waitForTimeout(60);
    variant.push(await run(page, `const s = l.game.scene.getScene('farm').foxView.sack; return s.visible ? Math.floor(Number(s.frame.name) / 4) : -1;`));
  }
  expect(variant).toEqual([-1, 1, 1, 2, 2, 3, 3]);
  await page.screenshot({ path: 'test-results/t11-fox-full-sack.png', clip: await clipAround(page, fox.x, fox.y, 200, 160) });
});

test('a pounce plays crouch, air and landing with a shrinking shadow and dust (§3.2.2)', async ({ page }) => {
  await boot(page, '?test&seed=3');
  const fox = await lis(page, (l) => ({ x: l.app.world.fox.x, y: l.app.world.fox.y }));
  await page.keyboard.press('Space');
  await until(page, `l.app.world.fox.state === 'pounce' && l.app.world.fox.pounce.t > 8`, 5000);
  const air = await run<{ anim: string; shadow: number }>(page, `const v = l.game.scene.getScene('farm').foxView; return { anim: v.anim, shadow: Number(v.shadow.frame.name) };`);
  await page.screenshot({ path: 'test-results/t11-pounce.png', clip: await clipAround(page, fox.x + 0.7, fox.y + 0.7, 240, 200) });
  expect(air.anim).toBe('pounce-air');
  expect(air.shadow).toBeGreaterThan(0); // m or s, not the full-size shadow
  await until(page, `l.app.world.fox.state !== 'pounce'`, 5000);
  await page.waitForTimeout(100);
  // Dust where it leapt and where it landed.
  expect(await run<number>(page, `return l.game.scene.getScene('farm').fx.spawned;`)).toBe(4);
});

test('the farmer counts, points, opens his hands, cheers and waves (§3.5, §3.6.3)', async ({ page }) => {
  test.setTimeout(90_000);
  await boot(page, '?test&seed=3');
  const farmer = await lis(page, (l) => ({ x: l.app.world.farmer.x, y: l.app.world.farmer.y }));
  const anim = () => run<string>(page, `return l.game.scene.getScene('farm').farmer.anim;`);
  const shoot = async (name: string) => page.screenshot({ path: `test-results/t11-farmer-${name}.png`, clip: await clipAround(page, farmer.x + 0.3, farmer.y + 0.3, 360, 300) });
  const give = async (extra: number) => {
    await run(page, `const w = l.app.world; w.fox.sack = w.task.n + (${extra}); w.fox.x = w.gate.x; w.fox.y = w.gate.y;`);
    await until(page, `l.app.world.canGive()`);
    await page.keyboard.press('Space');
    await until(page, `l.app.world.delivery?.phase === 'count' && l.app.world.delivery.counted >= 2`);
  };
  // Too many: he points at the extras.
  await give(2);
  expect(['count', 'idle']).toContain(await anim());
  await shoot('count');
  await until(page, `l.app.world.delivery?.phase === 'verdict'`);
  await page.waitForTimeout(300);
  expect(await anim()).toBe('point');
  await shoot('too-many');
  await until(page, `l.app.world.delivery === null`);
  // Too few: he opens his hands.
  await give(-1);
  await until(page, `l.app.world.delivery?.phase === 'verdict'`);
  await page.waitForTimeout(300);
  expect(await anim()).toBe('shrug');
  await shoot('too-few');
  await until(page, `l.app.world.delivery?.phase === 'back'`);
  expect(await anim()).toBe('give-back');
  await until(page, `l.app.world.delivery === null`);
  // Exactly: he cheers, with hearts and sparkles.
  await give(0);
  await until(page, `l.app.world.delivery?.phase === 'verdict'`);
  await page.waitForTimeout(500);
  expect(await anim()).toBe('cheer');
  expect(await run<string>(page, `return l.game.scene.getScene('farm').foxView.anim;`)).toBe('happy');
  await shoot('exactly');
  await until(page, `l.app.world.delivery === null`);
  // The evening: he waves.
  await run(page, `l.app.world.progress.tasksDone = 4;`);
  await give(0);
  await until(page, `l.app.world.evening !== null`, 30_000);
  await page.waitForTimeout(300);
  expect(await anim()).toBe('wave');
  await shoot('evening');
});

test('hens peck, run, sit and hide with only the head showing (§3.3)', async ({ page }) => {
  await boot(page, '?test&seed=3');
  // Put hens in each state next to the fox and look at them.
  const fox = await lis(page, (l) => ({ x: l.app.world.fox.x, y: l.app.world.fox.y }));
  await run(page, `
    const w = l.app.world;
    const states = ['peck', 'alert', 'flee', 'tired', 'released'];
    w.hens.slice(0, 5).forEach((h, i) => { h.x = w.fox.x + 2 + i * 0.8; h.y = w.fox.y + 2 - i * 0.8; h.state = states[i]; h.stateT = 0; h.goal = null; h.wait = 999; h.vx = 0; h.vy = 0; });
  `);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'test-results/t11-hens.png', clip: await clipAround(page, fox.x + 3.5, fox.y + 0.5, 420, 240) });
  const anims = await run<string[]>(page, `
    const v = l.game.scene.getScene('farm').henViews;
    return l.app.world.hens.slice(0, 5).map((h) => { const s = v.sprite(h.id); return s ? s.texture.key : 'none'; });
  `);
  expect(anims).toEqual(['hen', 'hen', 'hen', 'hen', 'hen']);
});

test('a hiding hen shows its head over a bush and over the wheat; the fox in the wheat shows from the shoulders up (§3.3.3, AT-10)', async ({ page }) => {
  await boot(page, '?test&seed=3');
  const spots = await run<{ bush: { x: number; y: number }; wheat: { x: number; y: number } }>(page, `
    const m = l.app.world.map; let bush = null, wheat = null;
    for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
      const g = m.tiles[y][x].ground;
      if (g === 'bush' && !bush && m.tiles[y + 1]?.[x]?.ground !== 'bush') bush = { x, y };
      if (g === 'wheat' && !wheat && m.tiles[y + 1]?.[x + 1]?.ground === 'wheat' && m.tiles[y + 2]?.[x + 2]?.ground === 'wheat') wheat = { x: x + 1, y: y + 1 };
    }
    return { bush, wheat };
  `);
  for (const [name, t] of Object.entries(spots)) {
    await run(page, `
      const w = l.app.world, h = w.hens[0], t = ${JSON.stringify(t)};
      h.x = t.x + 0.5; h.y = t.y + 0.5; h.state = 'hide'; h.stateT = 0; h.cover = { x: t.x, y: t.y }; h.calm = 0;
      w.fox.x = t.x + 2.5; w.fox.y = t.y + 0.5; w.fox.facing = 'SW';
      if (${name === 'wheat'}) { w.fox.x = t.x + 1.5; w.fox.y = t.y + 1.5; w.fox.facing = 'S'; }
    `);
    await page.waitForTimeout(900); // the camera catches up with the fox
    expect(await run<string>(page, `return l.game.scene.getScene('farm').henViews.sprite(l.app.world.hens[0].id).texture.key;`)).toBe('hen');
    await page.screenshot({ path: `test-results/t11-hide-${name}.png`, clip: await clipAround(page, t.x + 0.5, t.y + 1, 260, 220) });
  }
});
