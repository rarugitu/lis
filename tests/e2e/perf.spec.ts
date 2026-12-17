import { expect, test } from '@playwright/test';
import { boot, lis } from './boot.ts';
import { installFakePads } from './fakepad.ts';

/**
 * Performance smoke check (PRD §7, D13, task T16) in the test browser: a busy chase for 10 s with 15 hens around the
 * fox, the fox running in circles and pouncing, the farmer in view, and feathers, dust, hearts and sparkles all the
 * time. Reports the frame rate, slow frames and memory.
 *
 * The test browser draws WebGL in software (SwiftShader), so it is much slower than a real iPad or Mac. In CI
 * (GitHub Actions sets CI=true) the frame rate is REPORT-ONLY, as in Żaba: shared runners render at unpredictable
 * speeds. The real 60 fps check is the owner's, on the reference iPad (docs/release-checklist.md). Memory is
 * asserted everywhere.
 */
const REPORT_ONLY_FPS = !!process.env.CI;

test('frame rate in a busy chase: 15 hens, the fox, the farmer and effects', async ({ page }) => {
  test.setTimeout(60_000);
  await installFakePads(page);
  await boot(page, '?test&seed=5');
  await page.evaluate(() => (window as any).__pads.connect(0));
  // All 15 free hens around the fox, near the farm, so all of them are on screen with the farmer.
  const setup = await lis(page, (l) => {
    const w = l.app.world, f = w.fox;
    f.x = w.gate.x - 3; f.y = w.gate.y + 3;
    w.hens.forEach((h: any, i: number) => { const a = (i / w.hens.length) * Math.PI * 2; h.x = f.x + Math.cos(a) * 3.5; h.y = f.y + Math.sin(a) * 3.5; });
    return { hens: w.hens.length };
  });
  expect(setup.hens).toBe(15);

  const result = await page.evaluate(() => new Promise<{ fps: number; p95: number; worst: number; heap: number; onScreen: number; effects: number }>((resolve) => {
    const l = (window as any).__lis, pads = (window as any).__pads, farm = l.game.scene.getScene('farm');
    const w = l.app.world;
    const times: number[] = [];
    const t0 = performance.now();
    let last = t0, k = 0, onScreen = 0;
    const fx0 = farm.fx.spawned;
    const busy = setInterval(() => {
      k++;
      // The stick goes round in a circle; ✕ pounces every second.
      const a = k * 0.35;
      pads.axis(0, 0, Math.cos(a)); pads.axis(0, 1, Math.sin(a));
      pads.press(0, 0, k % 6 === 0);
      // Effects on top of the ones the play makes: feathers, hearts and the board's sparkles.
      const now = farm.time.now;
      farm.fx.feathers(w.fox.x + 1, w.fox.y, now);
      if (k % 3 === 0) farm.fx.hearts(w.farmer.x, w.farmer.y, 40, now);
      if (k % 2 === 0) farm.sparkles(now, 3);
      // Hens that ran too far are brought back into view.
      for (const h of w.hens) if (Math.hypot(h.x - w.fox.x, h.y - w.fox.y) > 7) { h.x = w.fox.x + (h.x - w.fox.x) * 0.4; h.y = w.fox.y + (h.y - w.fox.y) * 0.4; }
    }, 160);
    const loop = () => {
      const t = performance.now();
      times.push(t - last);
      last = t;
      if (t - t0 < 10_000) { requestAnimationFrame(loop); return; }
      clearInterval(busy);
      pads.axis(0, 0, 0); pads.axis(0, 1, 0); pads.press(0, 0, false);
      const cam = farm.cameras.main.worldView;
      for (const h of w.hens) { const x = (h.x - h.y) * 16, y = (h.x + h.y) * 8; if (cam.contains(x, y)) onScreen++; }
      const sorted = times.slice(1).sort((p, q) => p - q);
      resolve({
        fps: times.length / ((t - t0) / 1000), p95: sorted[Math.floor(sorted.length * 0.95)], worst: sorted[sorted.length - 1],
        heap: (performance as any).memory?.usedJSHeapSize ?? 0, onScreen, effects: farm.fx.spawned - fx0,
      });
    };
    requestAnimationFrame(loop);
  }));
  const summary = `frame rate: ${result.fps.toFixed(1)} fps, 95th percentile frame ${result.p95.toFixed(1)} ms, worst ${result.worst.toFixed(1)} ms, `
    + `JS heap: ${(result.heap / 1048576).toFixed(1)} MB, ${result.onScreen} hens on screen, ${result.effects} effects`;
  console.log(summary);
  test.info().annotations.push({ type: 'performance', description: summary });
  expect(result.onScreen).toBeGreaterThanOrEqual(12);
  expect(result.effects).toBeGreaterThan(50);
  if (REPORT_ONLY_FPS) {
    if (result.fps <= 30) test.info().annotations.push({ type: 'warning', description: `low frame rate in CI (${result.fps.toFixed(1)} fps), not failing` });
  } else {
    expect(result.fps).toBeGreaterThan(30);
  }
  expect(result.heap / 1048576).toBeLessThan(300);
});
