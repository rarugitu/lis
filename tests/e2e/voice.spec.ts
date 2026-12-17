/**
 * The farmer's voice in a real browser (task T14): the clips listed in the manifest load for the browser's
 * language, and the task announcement plays once the sound is unlocked. The manifest and clips here are a small
 * fixture served by the test (short tones; the real clips are the owner's to approve), so the test doesn't depend
 * on clips being committed. Service workers are blocked so every request reaches the routes below.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot, lis } from './boot.ts';

test.use({ serviceWorkers: 'block' });

/** A short mono 16-bit WAV tone; decodeAudioData reads it whatever the file is called. */
function tone(ms = 250, hz = 440, rate = 22050): Buffer {
  const n = Math.round((rate * ms) / 1000);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 8000), 44 + i * 2);
  return b;
}

const IDS = ['hello', 'task-3', 'task-4', 'task-5', 'num-1', 'num-2', 'num-3', 'exactly'];
const manifest = {
  version: 1, format: 'm4a', mime: 'audio/mp4', languages: ['pl', 'en'], lines: IDS,
  clips: Object.fromEntries(['pl', 'en'].map((lang) => [lang, Object.fromEntries(IDS.map((id) => [id, { file: `${lang}/${id}.m4a`, durationMs: 250 }]))])),
  credits: [],
};

/** Serve the fixture (or no manifest at all: a 404); returns the clip paths the game asked for. */
async function serveVoice(page: Page, body: unknown = manifest, missing = false): Promise<string[]> {
  const asked: string[] = [];
  await page.route('**/assets/voice/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/assets/voice/manifest.json') {
      return missing ? route.fulfill({ status: 404, body: 'not found' }) : route.fulfill({ json: body });
    }
    asked.push(path);
    return route.fulfill({ body: tone(), contentType: 'audio/mp4' });
  });
  return asked;
}

const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
};

test('the task announcement plays: greeting first, then "N hens!" (English browser)', async ({ page }) => {
  const errors = errorsOf(page);
  const asked = await serveVoice(page);
  await boot(page, '?test&seed=3');
  await page.waitForFunction(() => (window as any).__lis.app.voice.loaded.size === 8, undefined, { timeout: 20_000 });
  expect(await lis(page, (l) => l.app.voice.lang)).toBe('en');
  expect(asked.sort()).toEqual(IDS.map((id) => `/assets/voice/en/${id}.m4a`).sort());

  const n = await lis(page, (l) => l.app.world.task.n as number);
  // The announcement waits for the sound to unlock (D46): the first gesture.
  await page.locator('canvas').click({ position: { x: 20, y: 20 } });
  await page.waitForFunction((id) => (window as any).__lis.app.audio.spoken.has(id), `task-${n}`, { timeout: 10_000 });
  expect(await lis(page, (l) => [...l.app.audio.spoken.keys()])).toEqual(['hello', `task-${n}`]);
  expect(errors).toEqual([]);
});

test.describe('a Polish browser', () => {
  test.use({ locale: 'pl-PL' });
  test('loads the Polish clips', async ({ page }) => {
    const asked = await serveVoice(page);
    await boot(page, '?test&seed=3');
    await page.waitForFunction(() => (window as any).__lis.app.voice.loaded.size === 8, undefined, { timeout: 20_000 });
    expect(await lis(page, (l) => l.app.voice.lang)).toBe('pl');
    expect(asked.every((p) => p.startsWith('/assets/voice/pl/'))).toBe(true);
  });
});

test('no manifest: the game plays on without a voice or errors', async ({ page }) => {
  const errors = errorsOf(page);
  await serveVoice(page, null, true);
  await boot(page, '?test&seed=3');
  await page.waitForFunction(() => (window as any).__lis.app.audio.ready, undefined, { timeout: 20_000 });
  await page.waitForFunction(() => { const v = (window as any).__lis.app.voice; return v.lang !== null && !v.loading; }, undefined, { timeout: 10_000 });
  await page.locator('canvas').click({ position: { x: 20, y: 20 } });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => (window as any).__lis.app.audio.started.has('sfx-pounce'), undefined, { timeout: 5_000 });
  expect(await lis(page, (l) => l.app.voice.loaded.size)).toBe(0);
  expect(await lis(page, (l) => l.app.audio.spoken.size)).toBe(0);
  expect(errors).toEqual([]);
});
