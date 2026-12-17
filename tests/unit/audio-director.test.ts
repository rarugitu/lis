/** Which sound plays when (task T13): every world event has a sound, footsteps by ground, music by scene. */
import { afterEach, describe, expect, it } from 'vitest';
import { SoundDirector, STEP_TICKS, type SoundOut, type SoundWorld } from '../../src/audio/director.ts';
import { SFX_IDS, type MusicId, type SfxId } from '../../src/audio/ids.ts';
import type { PlayOpts } from '../../src/audio/engine.ts';
import type { WorldEvent } from '../../src/sim/types.ts';
import type { World } from '../../src/sim/world.ts';
import { DEFAULT_SETTINGS, KEY, store } from '../../src/app/storage.ts';
import { input, room, roomWorld, STICK } from './helpers.ts';

class FakeOut implements SoundOut {
  plays: { id: SfxId; opts?: PlayOpts }[] = [];
  music: MusicId | null = null;
  play(id: SfxId, opts?: PlayOpts) { this.plays.push({ id, opts }); }
  setMusic(id: MusicId | null) { this.music = id; }
  ids() { return this.plays.map((p) => p.id); }
}

const MAP = room();
const fakeWorld = (o: Partial<{ -readonly [K in keyof SoundWorld]: SoundWorld[K] }> = {}): { -readonly [K in keyof SoundWorld]: SoundWorld[K] } => ({
  events: [], fox: { x: 10.5, y: 10.5, state: 'idle', sack: 0 }, hens: [], map: MAP, evening: null, delivery: null, sackView: null, ...o,
});

/** One of every world event: adding an event type to the sim without a sound here fails to compile. */
const EVERY_EVENT: { [K in WorldEvent['type']]: Extract<WorldEvent, { type: K }> } = {
  pounce: { type: 'pounce', x: 10, y: 10, henId: null },
  land: { type: 'land', x: 10, y: 10 },
  miss: { type: 'miss', x: 10, y: 10 },
  alert: { type: 'alert', henId: 1 },
  hide: { type: 'hide', henId: 1, x: 12, y: 9 },
  'hen-enter': { type: 'hen-enter', henId: 1 },
  catch: { type: 'catch', henId: 1, x: 11, y: 10, sack: 1 },
  'sack-full': { type: 'sack-full', henId: 1, x: 11, y: 10 },
  release: { type: 'release', henId: 1, x: 11, y: 10, sack: 0 },
  'sack-open': { type: 'sack-open', sack: 3 },
  'sack-close': { type: 'sack-close' },
  task: { type: 'task', n: 4 },
  give: { type: 'give', hens: 4, n: 4 },
  count: { type: 'count', n: 3, extra: false },
  exactly: { type: 'exactly', n: 4 },
  'too-many': { type: 'too-many', diff: 1 },
  'too-few': { type: 'too-few', diff: 2 },
  'sack-back': { type: 'sack-back', hens: 3 },
  egg: { type: 'egg', total: 1 },
  'golden-egg': { type: 'golden-egg', total: 2 },
  evening: { type: 'evening', eggs: 5 },
  'evening-egg': { type: 'evening-egg', n: 2, golden: true },
  'evening-total': { type: 'evening-total', n: 5 },
  day: { type: 'day', day: 2 },
  'level-up': { type: 'level-up', level: 2 },
};

describe('SoundDirector', () => {
  it.each(Object.values(EVERY_EVENT))('$type has its sound', (e) => {
    const out = new FakeOut();
    const d = new SoundDirector(out);
    const hens = [{ id: 1, x: 12, y: 9, state: 'peck' as const }];
    d.step(fakeWorld({ events: [e], hens, evening: e.type === 'evening' ? {} : null }));
    if (e.type === 'evening') expect(out.music).toBe('mus-evening');
    else if (e.type === 'level-up') expect(out.plays).toEqual([]); // a parent-screen flag (D24), silent
    else expect(out.plays.length).toBeGreaterThan(0);
    for (const id of out.ids()) expect(SFX_IDS).toContain(id);
  });

  it('the farmer\'s count ticks one note higher for every hen, extras too', () => {
    const out = new FakeOut();
    const d = new SoundDirector(out);
    for (let n = 1; n <= 12; n++) d.step(fakeWorld({ events: [{ type: 'count', n, extra: n > 5 }] }));
    expect(out.ids()).toEqual(Array.from({ length: 12 }, (_, i) => `sfx-count-${i + 1}`));
  });

  it('the outcomes: a fanfare for exactly, gentle cues otherwise', () => {
    const out = new FakeOut();
    const d = new SoundDirector(out);
    d.step(fakeWorld({ events: [EVERY_EVENT['too-many'], EVERY_EVENT['too-few'], EVERY_EVENT.exactly] }));
    expect(out.ids()).toEqual(['sfx-too-many', 'sfx-too-few', 'sfx-exactly']);
  });

  it('music: the farm theme by day, its variation after each finished task, the evening theme at night (D37)', () => {
    const out = new FakeOut();
    const d = new SoundDirector(out);
    const w = fakeWorld();
    d.step(w);
    expect(out.music).toBe('mus-farm');
    d.step({ ...w, events: [EVERY_EVENT.egg] });
    expect(out.music).toBe('mus-farm-b');
    d.step({ ...w, events: [EVERY_EVENT['golden-egg']] });
    expect(out.music).toBe('mus-farm');
    d.step({ ...w, events: [EVERY_EVENT.egg] });
    d.step({ ...w, events: [EVERY_EVENT.evening], evening: {} });
    expect(out.music).toBe('mus-evening');
    d.step({ ...w, events: [EVERY_EVENT.day] });
    expect(out.music).toBe('mus-farm');
  });

  it('hen sounds are panned and quieter far away', () => {
    const d = new SoundDirector(new FakeOut());
    const w = fakeWorld();
    const near = d.at(w, 11.5, 10.5), far = d.at(w, 40, 10.5);
    expect(far.volume).toBeLessThan(near.volume);
    expect(far.volume).toBeGreaterThan(0);
    expect(d.at(w, 16, 10.5).pan).toBeGreaterThan(0); // +x on the ground is to the right on the screen
    expect(d.at(w, 10.5, 16).pan).toBeLessThan(0);
  });

  it('a hen that starts to run away flutters, at most every quarter second', () => {
    const out = new FakeOut();
    const d = new SoundDirector(out);
    const hen = (id: number, state: 'peck' | 'flee') => ({ id, x: 12, y: 10, state });
    d.step(fakeWorld({ hens: [hen(1, 'peck'), hen(2, 'peck')] }));
    d.step(fakeWorld({ hens: [hen(1, 'flee'), hen(2, 'flee')] }));
    expect(out.ids().filter((i) => i === 'sfx-flutter')).toHaveLength(1);
    d.step(fakeWorld({ hens: [hen(1, 'flee'), hen(2, 'flee')] }));
    expect(out.ids().filter((i) => i === 'sfx-flutter')).toHaveLength(1);
  });

  it('the sack clucks now and then while it holds hens, not while the farmer counts', () => {
    const out = new FakeOut();
    const d = new SoundDirector(out);
    const w = fakeWorld({ fox: { x: 10.5, y: 10.5, state: 'idle', sack: 3 } });
    for (let i = 0; i < 60 * 20; i++) d.step(w);
    const clucks = out.ids().filter((i) => i === 'sfx-cluck').length;
    expect(clucks).toBeGreaterThanOrEqual(2);
    expect(clucks).toBeLessThanOrEqual(5);
    const out2 = new FakeOut();
    const d2 = new SoundDirector(out2);
    for (let i = 0; i < 60 * 20; i++) d2.step({ ...w, delivery: {} });
    expect(out2.ids()).not.toContain('sfx-cluck');
  });
});

describe('footsteps (§3.2)', () => {
  const steps = (w: World, ticks: number, stick: { mx: number; my: number } | null) => {
    const out = new FakeOut();
    const d = new SoundDirector(out);
    for (let i = 0; i < ticks; i++) {
      w.tick(input(stick ?? {}));
      d.step(w);
    }
    return out.ids().filter((id) => id.startsWith('sfx-step'));
  };

  it('on grass while running, about five a second', () => {
    const s = steps(roomWorld(), 60, STICK.left);
    expect(s.length).toBeGreaterThanOrEqual(Math.floor(60 / STEP_TICKS) - 1);
    expect(s.length).toBeLessThanOrEqual(Math.ceil(60 / STEP_TICKS) + 1);
    // (the start tile is the farmyard's packed earth: from there on it's grass)
    expect(new Set(s.slice(2))).toEqual(new Set(['sfx-step-grass']));
  });

  it('on the path while running', () => {
    const extra: [number, number, string][] = [];
    for (let y = 3; y < 20; y++) for (let x = 1; x < 20; x++) if (!(x === 10 && y === 10)) extra.push([x, y, '.']);
    const s = steps(roomWorld({}, 21, extra), 60, STICK.left);
    expect(s.length).toBeGreaterThan(0);
    expect(new Set(s)).toEqual(new Set(['sfx-step-path']));
  });

  it('none while standing still', () => {
    expect(steps(roomWorld(), 120, null)).toEqual([]);
  });
});

describe('volume settings in lis.settings', () => {
  const g = globalThis as { localStorage?: unknown };
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const fakeStorage = (data: Record<string, string>) => ({
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => { data[k] = v; },
  });
  afterEach(() => {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
    else delete g.localStorage;
  });

  it('defaults, keeps the level, and clamps bad values', () => {
    const data: Record<string, string> = {};
    Object.defineProperty(globalThis, 'localStorage', { value: fakeStorage(data), configurable: true });
    expect(store.loadSettings()).toEqual(DEFAULT_SETTINGS);
    data[KEY.settings] = JSON.stringify({ level: 2 }); // saved before T13
    expect(store.loadSettings()).toEqual({ ...DEFAULT_SETTINGS, level: 2 });
    data[KEY.settings] = JSON.stringify({ level: 3, music: 3, sfx: 'loud', voice: 0.25 });
    expect(store.loadSettings()).toEqual({ ...DEFAULT_SETTINGS, level: 3, music: 1, sfx: DEFAULT_SETTINGS.sfx, voice: 0.25 });
    store.saveSettings({ ...DEFAULT_SETTINGS, level: 1, music: 0.2, sfx: 0.4, voice: 0.6 });
    expect(JSON.parse(data[KEY.settings])).toEqual({ ...DEFAULT_SETTINGS, level: 1, music: 0.2, sfx: 0.4, voice: 0.6 });
  });
});
