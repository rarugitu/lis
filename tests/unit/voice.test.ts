/**
 * The farmer's voice (task T14): which line each event says, when it waits, the language, and loading the clips
 * from the manifest (a fake one here; the real one, once promoted, is checked at the end).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICE_IDS, VoiceDirector, voiceLines, type VoiceOut, type VoiceWorld } from '../../src/audio/voice.ts';
import { parseManifest, VoiceBank, type VoiceSink } from '../../src/audio/voicebank.ts';
import { browserLang, resolveLang } from '../../src/app/lang.ts';
import type { WorldEvent } from '../../src/sim/types.ts';
import type { World } from '../../src/sim/world.ts';
import { roomWorld, run } from './helpers.ts';

const ROOT = new URL('../../', import.meta.url);

/** A fake engine: a line "plays" for `ticks` director steps; locked until `running`. */
class FakeVoice implements VoiceOut {
  said: string[] = [];
  clips = new Set<string>(VOICE_IDS);
  running = true;
  left = 0;
  ticks: number;
  constructor(ticks = 3) { this.ticks = ticks; }
  playVoice(id: string) {
    if (!this.running || !this.clips.has(id)) return false;
    this.said.push(id);
    this.left = this.ticks;
    return true;
  }
  hasVoice(id: string) { return this.clips.has(id); }
  get speaking() { return this.left > 0; }
  tick() { if (this.left > 0) this.left--; }
}

const world = (events: WorldEvent[], day = 1, tasksDone = 0): VoiceWorld => ({ events, progress: { day, tasksDone } });

/** Step the director once per tick, like App.step. */
function steps(d: VoiceDirector, out: FakeVoice, worlds: VoiceWorld[]) {
  for (const w of worlds) { out.tick(); d.step(w); }
}

describe('voice lines (D43)', () => {
  it('the ids match tools/voicegen/lines.json', () => {
    const lines = JSON.parse(readFileSync(new URL('tools/voicegen/lines.json', ROOT), 'utf8')).lines as { id: string }[];
    expect(lines.map((l) => l.id)).toEqual([...VOICE_IDS]);
  });

  it('maps events to lines', () => {
    const ids = (e: WorldEvent, first = false) => voiceLines(e, first).map((l) => `${l.id}:${l.mode}`);
    expect(ids({ type: 'task', n: 5 })).toEqual(['task-5:hold']);
    expect(ids({ type: 'task', n: 3 }, true)).toEqual(['hello:hold', 'task-3:hold']);
    for (let n = 1; n <= 12; n++) {
      expect(ids({ type: 'count', n, extra: n > 4 })).toEqual([`num-${n}:now`]); // extras are counted aloud
      expect(ids({ type: 'count', n, extra: false, sack: true })).toEqual([`num-${n}:now`]); // the sack view, levels 1–2
    }
    expect(ids({ type: 'exactly', n: 4 })).toEqual(['exactly:next']);
    expect(ids({ type: 'too-many', diff: 2 })).toEqual(['too-many:next']);
    expect(ids({ type: 'too-few', diff: 1 })).toEqual(['too-few:next']);
    expect(ids({ type: 'evening-total', n: 5 })).toEqual(['goodbye:next']);
    for (const e of [{ type: 'evening-egg', n: 2, golden: false }, { type: 'day', day: 2 }, { type: 'give', hens: 3, n: 3 },
      { type: 'pounce', x: 0, y: 0, henId: null }, { type: 'egg', total: 1 }] as WorldEvent[]) expect(ids(e)).toEqual([]);
    // Nothing outside the clips: no task line below 3 or above 10, no number above 12.
    expect(ids({ type: 'task', n: 11 })).toEqual([]);
    expect(ids({ type: 'count', n: 13, extra: true })).toEqual([]);
  });
});

describe('VoiceDirector', () => {
  it('greets at the start of a day, then announces the task; later tasks only announce', () => {
    const out = new FakeVoice();
    const d = new VoiceDirector(out);
    steps(d, out, [world([{ type: 'task', n: 4 }]), ...Array.from({ length: 10 }, () => world([]))]);
    expect(out.said).toEqual(['hello', 'task-4']); // the task waited for the greeting to end
    steps(d, out, [world([{ type: 'task', n: 5 }], 1, 1), ...Array.from({ length: 5 }, () => world([], 1, 1))]);
    // The same day's first task again (the level changed before any task was done): no second greeting.
    steps(d, out, [world([{ type: 'task', n: 3 }], 1, 0), ...Array.from({ length: 5 }, () => world([], 1, 0))]);
    // A new day greets again.
    steps(d, out, [world([{ type: 'day', day: 2 }, { type: 'task', n: 6 }], 2, 0), ...Array.from({ length: 10 }, () => world([], 2, 0))]);
    expect(out.said).toEqual(['hello', 'task-4', 'task-5', 'task-3', 'hello', 'task-6']);
  });

  it('counts the moment each hen lands, cutting off the number before; the outcome waits for the last one', () => {
    const out = new FakeVoice(5);
    const d = new VoiceDirector(out);
    for (let n = 1; n <= 4; n++) {
      steps(d, out, [world([{ type: 'count', n, extra: n > 3 }], 1, 1)]);
      expect(out.said.at(-1)).toBe(`num-${n}`); // said at once although num-(n-1) was still playing
      steps(d, out, [world([], 1, 1), world([], 1, 1)]);
    }
    steps(d, out, [world([{ type: 'too-many', diff: 1 }], 1, 1)]);
    expect(out.said.at(-1)).toBe('num-4'); // "four" is still being said
    steps(d, out, Array.from({ length: 5 }, () => world([], 1, 1)));
    expect(out.said).toEqual(['num-1', 'num-2', 'num-3', 'num-4', 'too-many']);
  });

  it('holds the task announcement until the sound is unlocked, drops other lines meanwhile', () => {
    const out = new FakeVoice(2);
    out.running = false;
    const d = new VoiceDirector(out);
    steps(d, out, [world([{ type: 'task', n: 7 }]), ...Array.from({ length: 30 }, () => world([]))]);
    expect(out.said).toEqual([]);
    expect(d.waiting).toEqual(['hello', 'task-7']);
    out.running = true; // the first tap
    steps(d, out, Array.from({ length: 10 }, () => world([])));
    expect(out.said).toEqual(['hello', 'task-7']);

    out.running = false;
    steps(d, out, [world([{ type: 'exactly', n: 7 }], 1, 1), ...Array.from({ length: 5 }, () => world([], 1, 1))]);
    expect(d.waiting).toEqual([]); // not a held line: gone
    // A newer line replaces a held one that never got its turn.
    steps(d, out, [world([{ type: 'task', n: 3 }], 1, 1), world([{ type: 'task', n: 8 }], 1, 1)]);
    expect(d.waiting).toEqual(['task-8']);
    out.running = true;
    steps(d, out, Array.from({ length: 5 }, () => world([], 1, 1)));
    expect(out.said).toEqual(['hello', 'task-7', 'task-8']);
  });

  it('a missing clip is skipped once loading is over, so the task is still announced', () => {
    const out = new FakeVoice(2);
    out.clips.delete('hello');
    let loading = true;
    const d = new VoiceDirector(out, () => loading);
    steps(d, out, [world([{ type: 'task', n: 5 }]), world([])]);
    expect(d.waiting).toEqual(['hello', 'task-5']); // "hello" may still arrive
    loading = false;
    steps(d, out, [world([])]);
    expect(out.said).toEqual(['task-5']);
  });

  it('with no clips at all nothing is said and nothing waits', () => {
    const out = new FakeVoice();
    out.clips.clear();
    const d = new VoiceDirector(out);
    steps(d, out, [world([{ type: 'task', n: 5 }, { type: 'count', n: 1, extra: false }, { type: 'exactly', n: 5 }])]);
    expect(out.said).toEqual([]);
    expect(d.waiting).toEqual([]);
  });

  it('follows a real day: greeting, task, the count in sync, the outcome, the next task', () => {
    const w = roomWorld();
    const out = new FakeVoice(20); // a clip lasts a third of a second
    const d = new VoiceDirector(out);
    const tick = (inp = {}) => { run(w, 1, inp); out.tick(); d.step(w as World); };
    tick();
    for (let i = 0; i < 60; i++) tick();
    const n = w.task!.n;
    expect(out.said).toEqual(['hello', `task-${n}`]);
    // Deliver one hen too many (D3): the farmer counts each one as it lands, extras too.
    w.fox.x = w.gate.x; w.fox.y = w.gate.y; w.fox.state = 'idle'; w.fox.sack = n + 1;
    const landed: string[] = [];
    tick({ pounce: true });
    for (let i = 0; w.delivery && i < 10_000; i++) {
      tick();
      for (const e of w.events) if (e.type === 'count') landed.push(`num-${e.n}`), expect(out.said.at(-1)).toBe(`num-${e.n}`);
    }
    for (let i = 0; i < 60; i++) tick();
    expect(landed).toEqual(Array.from({ length: n + 1 }, (_, i) => `num-${i + 1}`));
    expect(out.said).toEqual(['hello', `task-${n}`, ...landed, 'too-many']);
  });
});

describe('language (D45)', () => {
  it('a Polish browser gets Polish, every other browser English', () => {
    expect(browserLang(['pl-PL', 'en-US'])).toBe('pl');
    expect(browserLang(['pl'])).toBe('pl');
    expect(browserLang(['PL_pl'])).toBe('pl');
    expect(browserLang(['en-GB', 'pl-PL'])).toBe('en');
    expect(browserLang(['de-DE'])).toBe('en');
    expect(browserLang(['plx'])).toBe('en');
    expect(browserLang([])).toBe('en');
  });

  it('the setting wins; auto, unset or odd values follow the browser', () => {
    expect(resolveLang('en', ['pl-PL'])).toBe('en');
    expect(resolveLang('pl', ['en-US'])).toBe('pl');
    for (const s of ['auto', undefined, null, 'de', 3, {}]) {
      expect(resolveLang(s, ['pl-PL'])).toBe('pl');
      expect(resolveLang(s, ['en-US'])).toBe('en');
    }
  });
});

// ---------------------------------------------------------------- loading the clips

const clip = (lang: string, id: string) => ({ file: `${lang}/${id}.m4a`, text: id, durationMs: 500, bytes: 6000, engine: 'voxcpm' });
const FAKE_MANIFEST = {
  version: 1, format: 'm4a', mime: 'audio/mp4', codec: 'aac', channels: 1, sampleRate: 44100, loudnessLufs: -16,
  languages: ['pl', 'en'], lines: [...VOICE_IDS],
  clips: {
    pl: Object.fromEntries(['task-5', 'num-1', 'hello'].map((id) => [id, clip('pl', id)])),
    en: Object.fromEntries(['task-5', 'num-1'].map((id) => [id, clip('en', id)])),
  },
  credits: [{ engine: 'VoxCPM2', model: 'openbmb/VoxCPM2', licence: 'Apache-2.0', url: 'https://huggingface.co/openbmb/VoxCPM2' }],
};

class FakeSink implements VoiceSink {
  clips = new Map<string, number>();
  cleared = 0;
  async loadVoice(id: string, source: string | ArrayBuffer) {
    if (typeof source === 'string' || source.byteLength === 0) return false;
    this.clips.set(id, new Uint8Array(source)[0]);
    return true;
  }
  clearVoices() { this.cleared++; this.clips.clear(); }
}

/** A fake server: the manifest, and clips whose first byte says the language (1 = pl, 2 = en). */
function server(manifest: unknown, opts: { fail?: string[] } = {}) {
  const asked: string[] = [];
  const fetch = async (url: string): Promise<Response> => {
    asked.push(url);
    if (opts.fail?.some((f) => url.endsWith(f))) return new Response('nope', { status: 404 });
    if (url === '/assets/voice/manifest.json') {
      if (manifest instanceof Error) throw manifest;
      if (manifest === undefined) return new Response('not found', { status: 404 });
      return new Response(typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
    }
    const m = /^\/assets\/voice\/(pl|en)\/[a-z0-9-]+\.m4a$/.exec(url);
    if (!m) return new Response('', { status: 404 });
    return new Response(new Uint8Array([m[1] === 'pl' ? 1 : 2, 0, 0, 0]));
  };
  return { fetch, asked };
}

describe('VoiceBank', () => {
  it('loads the clips of one language, and swaps them when the language changes', async () => {
    const sink = new FakeSink();
    const srv = server(FAKE_MANIFEST);
    const bank = new VoiceBank(sink, { fetch: srv.fetch });
    expect(await bank.setLanguage('pl')).toBe(3);
    expect([...sink.clips.keys()].sort()).toEqual(['hello', 'num-1', 'task-5']);
    expect([...sink.clips.values()]).toEqual([1, 1, 1]);
    expect(await bank.setLanguage('pl')).toBe(3); // same language: nothing reloads
    expect(srv.asked.filter((u) => u.endsWith('manifest.json'))).toHaveLength(1);
    expect(await bank.setLanguage('en')).toBe(2);
    expect([...sink.clips.keys()].sort()).toEqual(['num-1', 'task-5']); // no Polish "hello" left behind
    expect([...sink.clips.values()]).toEqual([2, 2]);
    expect(bank.lang).toBe('en');
    expect(bank.loading).toBe(false);
  });

  it('quick language changes end on the last one asked for', async () => {
    const sink = new FakeSink();
    const bank = new VoiceBank(sink, { fetch: server(FAKE_MANIFEST).fetch });
    const a = bank.setLanguage('pl');
    const b = bank.setLanguage('en');
    expect(bank.loading).toBe(true);
    await Promise.all([a, b]);
    expect([...sink.clips.values()]).toEqual([2, 2]);
    expect(bank.loading).toBe(false);
  });

  it.each([
    ['no manifest', undefined],
    ['a network error', new Error('offline')],
    ['not JSON (the dev server\'s index.html)', '<!doctype html><title>Lis</title>'],
    ['JSON that is not a manifest', { hello: 'world' }],
    ['null', null],
  ])('%s: no clips, no error', async (_, manifest) => {
    const sink = new FakeSink();
    const bank = new VoiceBank(sink, { fetch: server(manifest).fetch });
    await expect(bank.setLanguage('pl')).resolves.toBe(0);
    expect(sink.clips.size).toBe(0);
    expect(bank.loading).toBe(false);
  });

  it('a clip that fails to load leaves just that line silent', async () => {
    const sink = new FakeSink();
    const bank = new VoiceBank(sink, { fetch: server(FAKE_MANIFEST, { fail: ['pl/hello.m4a'] }).fetch });
    expect(await bank.setLanguage('pl')).toBe(2);
    expect(bank.loaded.has('hello')).toBe(false);
  });

  it('ignores unknown lines and paths that would leave the voice folder', () => {
    const m = parseManifest({
      clips: {
        pl: { 'num-1': { file: 'pl/num-1.m4a' }, 'num-2': { file: '../../secret.m4a' }, 'num-3': { file: 'https://x.example/a.m4a' }, 'num-99': { file: 'pl/num-99.m4a' }, 'num-4': {} },
        de: { 'num-1': { file: 'de/num-1.m4a' } },
      },
    });
    expect(m?.clips).toEqual({ pl: { 'num-1': { file: 'pl/num-1.m4a' } } });
    expect(parseManifest(FAKE_MANIFEST)?.credits[0].engine).toBe('VoxCPM2');
  });
});

// ---------------------------------------------------------------- the real clips, once the owner promoted them

const MANIFEST = new URL('public/assets/voice/manifest.json', ROOT);
const real = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : null;

describe.skipIf(!real)('public/assets/voice (T14)', () => {
  it('has every line in both languages, each file present, under 1.5 MB in all', () => {
    const m = parseManifest(real)!;
    expect(m).not.toBeNull();
    expect(real.lines).toEqual([...VOICE_IDS]);
    let total = 0;
    for (const lang of ['pl', 'en'] as const) {
      for (const id of VOICE_IDS) {
        const c = m.clips[lang]?.[id];
        expect(c, `${lang}/${id} in the manifest`).toBeDefined();
        const file = new URL(`public/assets/voice/${c!.file}`, ROOT);
        expect(existsSync(file), `${c!.file} exists`).toBe(true);
        total += statSync(file).size;
      }
    }
    expect(total).toBeLessThan(1_500_000); // the generator's budget (voicegen.py BUDGET_BYTES)
  });
});
