import { describe, expect, it } from 'vitest';
import { MUSIC_IDS, type MusicId } from '../../src/audio/ids.ts';
import { compileTrack, getCompiled, noteKeysFor, TRACKS } from '../../src/audio/music/index.ts';
import { renderNote } from '../../src/audio/music/notes.ts';
import { mixTrack } from '../../src/audio/music/render.ts';
import { typicalStep } from '../../src/audio/synth/analysis.ts';
import { SR, mean, peak, rms } from '../../src/audio/synth/core.ts';

const bank = new Map(noteKeysFor().map((k) => [k, renderNote(k)]));
const sample = (k: string) => bank.get(k)!;

/** The brief (task T13): tempo and (approximate) loop length in seconds. */
const BRIEF: Record<MusicId, { bpm: number; min: number; max: number }> = {
  'mus-farm': { bpm: 96, min: 120, max: 165 },
  'mus-farm-b': { bpm: 100, min: 75, max: 100 },
  'mus-evening': { bpm: 72, min: 50, max: 75 },
};
const PENTA = new Set([0, 2, 4, 7, 9]);
const DIATONIC = new Set([0, 2, 4, 5, 7, 9, 11]);
const MELODIC = new Set(['flute', 'marimba', 'chime']);

describe.each([...MUSIC_IDS])('%s', (id: MusicId) => {
  const track = TRACKS[id]();
  const ct = getCompiled(id);

  it('follows the brief (tempo, length, loop)', () => {
    const b = BRIEF[id];
    expect(track.bpm).toBe(b.bpm);
    expect(ct.length).toBeGreaterThanOrEqual(b.min);
    expect(ct.length).toBeLessThanOrEqual(b.max);
    expect(ct.loop).toBe(true);
  });

  it('stays in C major; melodies use the C major pentatonic, like the effects', () => {
    for (const e of track.events) {
      if (e.inst === 'shaker' || e.inst === 'kick' || e.inst === 'woodblock') continue;
      const pc = ((e.midi % 12) + 12) % 12;
      expect(DIATONIC.has(pc), `${e.inst} ${e.midi}`).toBe(true);
      if (MELODIC.has(e.inst)) expect(PENTA.has(pc), `${e.inst} ${e.midi} at beat ${e.t}`).toBe(true);
    }
  });

  it('has every note sample it needs and sensible gains', () => {
    for (const n of ct.notes) {
      expect(bank.has(n.key)).toBe(true);
      expect(n.gain).toBeGreaterThan(0);
      expect(n.gain).toBeLessThan(1.5);
      expect(n.time).toBeGreaterThanOrEqual(0);
      expect(n.time).toBeLessThan(ct.length + 0.01);
    }
  });

  it('mixes down cleanly: finite, peak ≤ 1, no DC, seamless loop', () => {
    const [L, R] = mixTrack(ct, sample);
    for (const ch of [L, R]) {
      expect(ch.every(Number.isFinite)).toBe(true);
      expect(peak(ch)).toBeLessThanOrEqual(0.95);
      expect(peak(ch)).toBeGreaterThan(0.2);
      expect(Math.abs(mean(ch))).toBeLessThan(0.003);
      // seamless: the wrap from the last sample to the first is an ordinary step
      expect(Math.abs(ch[ch.length - 1] - ch[0])).toBeLessThanOrEqual(3 * typicalStep(ch));
    }
    // and the level does not jump at the loop point
    const w = Math.round(SR * 2);
    const a = rms(L, 0, w), b = rms(L, L.length - w, L.length);
    expect(a / b).toBeGreaterThan(0.25);
    expect(a / b).toBeLessThan(4);
  });

  it('is deterministic', () => {
    expect(compileTrack(TRACKS[id]())).toEqual(ct);
  });
});

describe('composition', () => {
  const barsOf = (id: MusicId, insts: string[]) => {
    const t = TRACKS[id]();
    const bars = new Map<number, string[]>();
    for (const e of t.events.filter((e) => insts.includes(e.inst))) {
      const b = Math.floor((e.t + 0.05) / 4);
      bars.set(b, [...(bars.get(b) ?? []), `${e.inst}${e.midi}`]);
    }
    return new Set([...bars.values()].map((v) => v.sort().join(',')));
  };
  it('the farm theme has real variety (many distinct melody bars), not a short repeated cell', () => {
    expect(barsOf('mus-farm', ['flute', 'marimba']).size).toBeGreaterThanOrEqual(30);
  });
  it('the variation differs from the main theme, so a 10-minute day does not loop tiresomely (D37)', () => {
    const a = TRACKS['mus-farm'](), b = TRACKS['mus-farm-b']();
    expect(b.bpm).not.toBe(a.bpm);
    const bBars = barsOf('mus-farm-b', ['flute', 'marimba', 'pizz']);
    const aBars = barsOf('mus-farm', ['flute', 'marimba', 'pizz']);
    const fresh = [...bBars].filter((x) => !aBars.has(x));
    expect(fresh.length).toBeGreaterThanOrEqual(16);
    // together the two loops last over 3.5 minutes before either repeats
    expect(getCompiled('mus-farm').length + getCompiled('mus-farm-b').length).toBeGreaterThan(210);
  });
  it('the evening theme is calm: slower than the day and without drums', () => {
    const e = TRACKS['mus-evening']();
    expect(e.bpm).toBeLessThan(TRACKS['mus-farm']().bpm);
    expect(e.events.some((x) => x.inst === 'kick' || x.inst === 'shaker')).toBe(false);
  });
});
