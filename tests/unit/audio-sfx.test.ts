import { describe, expect, it } from 'vitest';
import { COUNT_MAX, SFX_IDS, countSfx, type SfxId } from '../../src/audio/ids.ts';
import { COUNT_NOTES, SFX_DEFS, missingSfx, renderSfx } from '../../src/audio/sfx.ts';
import { energyAbove, estimateF0, maxStep } from '../../src/audio/synth/analysis.ts';
import { SR, loudness, mean, noteFreq, noteToMidi, peak } from '../../src/audio/synth/core.ts';
import type { Layer } from '../../src/audio/synth/sfxr.ts';

const rendered = new Map<SfxId, Float32Array>(SFX_IDS.map((id) => [id, renderSfx(id)]));

describe('sound effects', () => {
  it('has a definition for every id in SFX_IDS', () => {
    expect(missingSfx()).toEqual([]);
  });

  describe.each(SFX_IDS)('%s', (id) => {
    const x = rendered.get(id)!;
    it('is finite, normalized and DC-free', () => {
      expect(x.length).toBeGreaterThan(SR * 0.05);
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peak(x)).toBeLessThanOrEqual(0.9);
      expect(peak(x)).toBeGreaterThan(0.02);
      expect(Math.abs(mean(x))).toBeLessThan(0.002);
    });
    it('is soft: little energy above 8 kHz, no hard steps', () => {
      expect(energyAbove(x, 8000)).toBeLessThan(0.01);
      expect(maxStep(x)).toBeLessThan(0.25);
    });
    it('has a sensible loudness', () => {
      const l = loudness(x);
      expect(l).toBeGreaterThan(0.01);
      expect(l).toBeLessThan(0.26);
    });
    it('starts and ends in silence (no clicks)', () => {
      expect(Math.abs(x[0])).toBeLessThan(1e-3);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-3);
    });
  });

  it('is deterministic', () => {
    for (const id of ['sfx-catch', 'sfx-cluck', 'sfx-count-7', 'sfx-exactly', 'sfx-step-grass'] as SfxId[]) {
      expect(renderSfx(id)).toEqual(rendered.get(id));
    }
  });
});

describe('the farmer\'s count', () => {
  it.each(Array.from({ length: COUNT_MAX }, (_, i) => [i + 1, COUNT_NOTES[i]]))('hen %i ticks on %s', (n, note) => {
    const x = rendered.get(countSfx(n as number))!;
    const f0 = estimateF0(x, Math.round(0.02 * SR), 2048, 150, 2000);
    expect(Math.abs(f0 / noteFreq(note as string) - 1)).toBeLessThan(0.02);
  });
  it('the pitch rises with every number, on the C major pentatonic scale', () => {
    const midis = COUNT_NOTES.map(noteToMidi);
    for (let i = 1; i < midis.length; i++) expect(midis[i]).toBeGreaterThan(midis[i - 1]);
    for (const m of midis) expect([0, 2, 4, 7, 9]).toContain(m % 12);
  });
  it('countSfx clamps to the sack\'s 1–12', () => {
    expect(countSfx(0)).toBe('sfx-count-1');
    expect(countSfx(5)).toBe('sfx-count-5');
    expect(countSfx(13)).toBe('sfx-count-12');
  });
});

describe('gentle feedback (PRD §6: no buzzers or sad sounds, D38)', () => {
  const PENTA = new Set([0, 2, 4, 7, 9]);
  const pitched = (l: Layer): string[] => {
    const out: string[] = [];
    if ('note' in l && typeof l.note === 'string') out.push(l.note);
    if ('freq' in l && typeof l.freq === 'string') out.push(l.freq);
    if ('to' in l && typeof l.to === 'string') out.push(l.to);
    return out;
  };
  it('every named note in every effect is in the C major pentatonic scale, the key of the music', () => {
    for (const id of SFX_IDS) {
      for (const l of SFX_DEFS[id].layers) {
        for (const n of pitched(l)) expect(PENTA.has(noteToMidi(n) % 12), `${id} ${n}`).toBe(true);
      }
    }
  });
  it.each(['sfx-too-many', 'sfx-too-few', 'sfx-shake', 'sfx-sack-full', 'sfx-sack-back'] as SfxId[])('%s uses no buzzy waves and ends no lower than it starts', (id) => {
    const layers = SFX_DEFS[id].layers;
    for (const l of layers) if (l.type === 'tone') expect(['sine', 'triangle']).toContain(l.wave);
    const notes = layers.filter((l) => l.type === 'marimba' || l.type === 'tone' && typeof l.freq === 'string')
      .sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
      .flatMap(pitched).map(noteToMidi);
    if (notes.length >= 2) expect(notes.at(-1)!).toBeGreaterThanOrEqual(notes[0]);
  });
  it('the cues for a wrong delivery are no louder than the joyful "exactly"', () => {
    const l = (id: SfxId) => loudness(rendered.get(id)!);
    expect(l('sfx-too-many')).toBeLessThan(l('sfx-exactly'));
    expect(l('sfx-too-few')).toBeLessThan(l('sfx-exactly'));
  });
});
