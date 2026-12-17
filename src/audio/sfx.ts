/**
 * Every sound effect as sfxr-style parameters (task T13; approach from Żaba). Edit numbers here to tweak a sound;
 * run `npm run sounds:preview` and open http://localhost:5173/art/preview/sounds.html to listen.
 *
 * House style (PRD §6 "no buzzers or sad sounds"): soft attacks (≥ 2 ms), filtered noise, no harsh waves; every
 * pitched note is in the C major pentatonic scale, the key of the music, so effects always fit it; nothing above
 * ~6 kHz carries much energy; everything is loudness-normalized (`level` trims in dB).
 * The feedback cues ("too many", "too few") are curious and playful, never falling or minor (D38).
 */
import { COUNT_MAX, SFX_IDS, type SfxId } from './ids.ts';
import { hashSeed } from './synth/rng.ts';
import { renderSfxDef, type Layer, type SfxDef } from './synth/sfxr.ts';

/** The pentatonic ladder the farmer's count climbs: hen 1 = C4 … hen 12 = D6 (pitch rises with the number). */
export const COUNT_NOTES = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6'] as const;

const marimbaSeq = (notes: string[], step: number, vel = 0.6, decay = 1, at = 0): Layer[] =>
  notes.map((note, i) => ({ type: 'marimba', note, vel, at: at + i * step, gain: Math.pow(decay, i) }));

/** A soft cloth swish (the sack). `up` sweeps bright, otherwise dark. */
const swish = (up: boolean, d = 0.18, gain = 1): Layer => ({
  type: 'noise', color: 'pink', bp: { f: up ? 700 : 1800, to: up ? 1900 : 650, q: 0.7 }, lp: { f: 3500 },
  env: { a: 0.03, h: 0.02, d, r: 0.05 }, gain,
});

/** A soft "pop" (a bubble-like sine flick up). */
const pop = (from: number, to: number, at = 0, gain = 1): Layer => ({
  type: 'tone', wave: 'sine', freq: from, to, at, env: { a: 0.003, d: 0.06, r: 0.02 }, gain,
});

const count = (i: number): SfxDef => ({
  // A marimba note on the count ladder with its octave on top, so even the low numbers sound like a clear tick.
  level: -5,
  layers: [
    { type: 'marimba', note: COUNT_NOTES[i], vel: 0.75 },
    { type: 'marimba', note: COUNT_NOTES[i].replace(/\d/, (o) => String(Number(o) + 1)), vel: 0.5, gain: 0.35 },
    { type: 'woodblock', note: 'C5', vel: 0.5, gain: 0.12 },
  ],
});

const COUNTS = Object.fromEntries(Array.from({ length: COUNT_MAX }, (_, i) => [`sfx-count-${i + 1}`, count(i)])) as Record<Extract<SfxId, `sfx-count-${string}`>, SfxDef>;

export const SFX_DEFS: Record<SfxId, SfxDef> = {
  // ---------------------------------------------------------------- the fox (§3.2)
  'sfx-pounce': {
    level: -4,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 700, to: 2000, q: 0.8 }, lp: { f: 4000 }, env: { a: 0.02, h: 0.03, d: 0.18, r: 0.05 }, gain: 0.7 },
      { type: 'tone', wave: 'sine', freq: 330, to: 700, env: { a: 0.006, h: 0.03, d: 0.14, r: 0.04 }, gain: 0.6 },
      { type: 'tone', wave: 'triangle', freq: 165, to: 350, env: { a: 0.006, h: 0.03, d: 0.12, r: 0.04 }, lp: { f: 1400 }, gain: 0.2 },
    ],
  },
  'sfx-land': {
    level: -7,
    layers: [
      { type: 'tone', wave: 'sine', freq: 180, to: 75, env: { a: 0.003, d: 0.09, r: 0.03 } },
      { type: 'noise', color: 'brown', lp: { f: 700 }, env: { a: 0.003, d: 0.06, r: 0.02 }, gain: 0.5 },
      { type: 'noise', color: 'pink', bp: { f: 1800, q: 0.8 }, lp: { f: 3500 }, am: { rate: 30, depth: 0.6 }, env: { a: 0.005, d: 0.08, r: 0.03 }, gain: 0.15 },
    ],
  },
  'sfx-shake': {
    // Landed on nothing: a quick, funny head-shake "brr", never a fail sound (§3.2.3).
    level: -9,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 1100, q: 0.9 }, lp: { f: 3000 }, am: { rate: 16, depth: 0.85 }, env: { a: 0.02, h: 0.1, d: 0.12, r: 0.05 } },
      { type: 'tone', wave: 'sine', freq: 'G4', vib: { depth: 1.2, rate: 16, decay: 0.2 }, env: { a: 0.01, h: 0.08, d: 0.12, r: 0.04 }, gain: 0.25 },
    ],
  },
  'sfx-step-grass': {
    level: -17,
    layers: [
      { type: 'noise', color: 'white', bp: { f: 2600, q: 0.8 }, lp: { f: 4500 }, am: { rate: 40, depth: 0.5 }, env: { a: 0.006, d: 0.06, r: 0.02 } },
      { type: 'noise', color: 'pink', bp: { f: 1100, q: 0.8 }, env: { a: 0.004, d: 0.05, r: 0.02 }, gain: 0.5 },
    ],
  },
  'sfx-step-path': {
    level: -16,
    layers: [
      { type: 'noise', color: 'brown', lp: { f: 900 }, env: { a: 0.003, d: 0.045, r: 0.015 } },
      { type: 'noise', color: 'pink', bp: { f: 1600, q: 1.2 }, lp: { f: 3500 }, env: { a: 0.002, d: 0.025, r: 0.01 }, gain: 0.35 },
      { type: 'tone', wave: 'sine', freq: 240, to: 150, env: { a: 0.002, d: 0.035, r: 0.01 }, gain: 0.35 },
    ],
  },

  // ---------------------------------------------------------------- hens (§3.3)
  'sfx-cluck': { level: -6, layers: [{ type: 'cluck', note: 'G4', count: 2, gap: 0.14 }] },
  'sfx-alert': {
    // The "!": a little rising "bok?" and a bright ping.
    level: -5,
    layers: [
      { type: 'cluck', note: 'A4', count: 2, gap: 0.1, rise: 4 },
      { type: 'marimba', note: 'E6', vel: 0.6, at: 0.02, gain: 0.35 },
      { type: 'chime', note: 'A6', dur: 0.6, at: 0.03, gain: 0.06 },
    ],
  },
  'sfx-flutter': {
    // Wings flapping as a hen runs off, with a hurried "bok-bok-bok".
    level: -7,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 1300, q: 0.8 }, lp: { f: 3500 }, am: { rate: 13, depth: 0.85 }, env: { a: 0.02, h: 0.18, d: 0.2, r: 0.08 } },
      { type: 'cluck', note: 'A4', count: 3, gap: 0.09, dur: 0.06, at: 0.04, gain: 0.55 },
    ],
  },
  'sfx-rustle': {
    // A hen ducks into a bush or the wheat: a soft, slow leafy swish.
    level: -13,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 900, q: 0.6 }, lp: { f: 2600 }, am: { rate: 7, depth: 0.45 }, env: { a: 0.06, h: 0.1, d: 0.3, r: 0.12 } },
      { type: 'noise', color: 'white', bp: { f: 2600, q: 0.8 }, lp: { f: 4500 }, am: { rate: 19, depth: 0.6 }, env: { a: 0.05, h: 0.05, d: 0.22, r: 0.08 }, gain: 0.25 },
    ],
  },

  // ---------------------------------------------------------------- the sack (§3.4)
  'sfx-catch': {
    // Pop into the sack: a pop, a surprised cluck and two happy marimba notes.
    level: -2,
    layers: [
      pop(320, 900, 0, 0.7),
      swish(true, 0.1, 0.4),
      { type: 'cluck', note: 'C5', count: 2, gap: 0.08, dur: 0.06, rise: 3, at: 0.04, gain: 0.5 },
      ...marimbaSeq(['G5', 'C6'], 0.08, 0.7, 0.9, 0.12),
    ],
  },
  'sfx-sack-full': {
    // The hen bounces off a bulging sack: a soft "bwomp" and two muffled taps (§3.4.3).
    level: -6,
    layers: [
      { type: 'tone', wave: 'sine', freq: 'G3', pitch: [[0, -3], [0.06, 2], [0.3, 0]], vib: { depth: 1.5, rate: 11, decay: 0.15 }, env: { a: 0.008, h: 0.05, d: 0.25, r: 0.05 } },
      { type: 'tone', wave: 'triangle', freq: 'G4', pitch: [[0, -3], [0.06, 2], [0.3, 0]], lp: { f: 1500 }, env: { a: 0.008, h: 0.05, d: 0.2, r: 0.05 }, gain: 0.25 },
      { type: 'woodblock', note: 'G4', vel: 1.2, at: 0.05, gain: 0.25 },
      { type: 'woodblock', note: 'G4', vel: 1.2, at: 0.17, gain: 0.2 },
    ],
  },
  'sfx-release': {
    // One hen hops out: a hop, a flutter and a cluck (§3.4.5).
    level: -4,
    layers: [
      { type: 'tone', wave: 'sine', freq: 400, to: 720, env: { a: 0.004, d: 0.08, r: 0.02 }, gain: 0.6 },
      swish(false, 0.12, 0.4),
      { type: 'noise', color: 'pink', bp: { f: 1300, q: 0.8 }, lp: { f: 3500 }, am: { rate: 13, depth: 0.85 }, at: 0.06, env: { a: 0.02, h: 0.08, d: 0.12, r: 0.05 }, gain: 0.5 },
      { type: 'cluck', note: 'G4', count: 1, at: 0.08, gain: 0.6 },
    ],
  },
  'sfx-sack-open': { level: -8, layers: [swish(true), ...marimbaSeq(['C5', 'E5', 'G5'], 0.07, 0.5, 0.9, 0.05)] },
  'sfx-sack-close': { level: -9, layers: [swish(false), ...marimbaSeq(['G5', 'C5'], 0.08, 0.45, 0.9, 0.04)] },

  // ---------------------------------------------------------------- the farmer, the count, the rewards (§3.1, §3.5, §3.6)
  'sfx-task': {
    // "Listen!": the farmer shows a new task (the voice line follows, T14).
    level: -5,
    layers: [...marimbaSeq(['G5', 'C6'], 0.11, 0.65), { type: 'chime', note: 'G6', dur: 1.1, at: 0.11, gain: 0.1 }],
  },
  'sfx-give': {
    level: -5,
    layers: [swish(true, 0.22, 0.8), ...marimbaSeq(['C5', 'G5'], 0.09, 0.6, 0.9, 0.08)],
  },
  ...COUNTS,
  'sfx-exactly': {
    // Joyful fanfare: a quick marimba run up to a strummed C chord with chimes and a held flute note.
    level: 2,
    layers: [
      ...marimbaSeq(['C5', 'E5', 'G5', 'A5', 'C6'], 0.075, 0.7, 1),
      ...['G4', 'C4', 'E4', 'C5'].map((note, i): Layer => ({ type: 'pluck', note, vel: 0.5, dur: 1.4, at: 0.38 + i * 0.015, gain: 0.55 })),
      { type: 'marimba', note: 'E6', vel: 0.8, at: 0.38, gain: 0.8 },
      { type: 'flute', note: 'G5', dur: 0.75, at: 0.4, gain: 0.35 },
      ...['C6', 'E6', 'G6', 'C7'].map((note, i): Layer => ({ type: 'chime', note, dur: 1.5, at: 0.4 + i * 0.07, gain: 0.2 - i * 0.03 })),
      { type: 'kick', note: 'C3', at: 0.38, gain: 0.25 },
    ],
  },
  'sfx-too-many': {
    // Gentle and curious, a playful "boing-boing" that bounces up: one too many hens hopping about (D38).
    level: -5,
    layers: [
      { type: 'tone', wave: 'triangle', freq: 'G4', pitch: [[0, -4], [0.05, 2], [0.3, 0]], vib: { depth: 1.8, rate: 12, decay: 0.18 }, lp: { f: 2000 }, env: { a: 0.006, h: 0.05, d: 0.25, r: 0.05 }, gain: 0.7 },
      { type: 'tone', wave: 'sine', freq: 'C5', pitch: [[0, -4], [0.05, 2], [0.3, 0]], vib: { depth: 1.8, rate: 12, decay: 0.18 }, at: 0.22, env: { a: 0.006, h: 0.05, d: 0.25, r: 0.05 }, gain: 0.6 },
      ...marimbaSeq(['E5', 'G5'], 0.1, 0.5, 0.9, 0.5),
    ],
  },
  'sfx-too-few': {
    // Gentle and inviting, a rising "hm?": let's find some more (D38).
    level: -5,
    layers: [
      ...marimbaSeq(['C5', 'D5'], 0.12, 0.55, 0.9),
      { type: 'tone', wave: 'sine', freq: 'E5', pitch: [[0, -2], [0.08, 0], [0.25, 0], [0.4, 3]], vib: { depth: 0.25, rate: 6, delay: 0.1 }, at: 0.24, env: { a: 0.03, h: 0.2, d: 0.18, r: 0.08 }, gain: 0.45 },
      { type: 'chime', note: 'G6', dur: 0.9, at: 0.5, gain: 0.06 },
    ],
  },
  'sfx-sack-back': {
    // All the hens go back into the sack (D4): a swish and a little crowd of clucks.
    level: -5,
    layers: [
      swish(false, 0.25, 0.7),
      { type: 'cluck', note: 'G4', count: 2, gap: 0.11, at: 0.05, gain: 0.5 },
      { type: 'cluck', note: 'C5', count: 2, gap: 0.12, at: 0.12, gain: 0.35 },
      pop(260, 600, 0.3, 0.5),
    ],
  },
  'sfx-egg': {
    level: -3,
    layers: [pop(300, 760, 0, 0.6), { type: 'marimba', note: 'E6', vel: 0.7, at: 0.06 }, { type: 'chime', note: 'C7', dur: 1.2, at: 0.06, gain: 0.1 }],
  },
  'sfx-golden-egg': {
    level: 0,
    layers: [
      pop(300, 760, 0, 0.5),
      ...['C6', 'E6', 'G6', 'C7'].map((note, i): Layer => ({ type: 'chime', note, dur: 1.6, at: 0.06 + i * 0.08, gain: 0.32 - i * 0.04 })),
      ...marimbaSeq(['G5', 'C6', 'E6'], 0.08, 0.6, 0.9, 0.06),
    ],
  },
  'sfx-sparkle': {
    level: -8,
    layers: ['G6', 'C7', 'E6', 'A6'].map((note, i): Layer => ({ type: 'chime', note, dur: 1, at: i * 0.06, gain: 0.3 - i * 0.05 })),
  },
  'sfx-evening-total': {
    // A warm, calm "ta-da" for the day's eggs.
    level: -2,
    layers: [
      ...['G4', 'C4', 'E4', 'A4'].map((note, i): Layer => ({ type: 'pluck', note, vel: 0.4, dur: 2, at: i * 0.05, gain: 0.6 })),
      { type: 'flute', note: 'E5', dur: 0.9, at: 0.05, gain: 0.3 },
      { type: 'chime', note: 'C6', dur: 2, at: 0.2, gain: 0.15 },
      { type: 'chime', note: 'G6', dur: 2, at: 0.3, gain: 0.08 },
    ],
  },
  'sfx-day': {
    // Good morning: a sunny marimba run up.
    level: -3,
    layers: [...marimbaSeq(['C5', 'D5', 'E5', 'G5', 'A5', 'C6'], 0.08, 0.6, 0.95), { type: 'chime', note: 'C7', dur: 1.4, at: 0.42, gain: 0.1 }],
  },

  // ---------------------------------------------------------------- menus (T15)
  'ui-move': { level: -12, layers: [{ type: 'marimba', note: 'E5', vel: 0.4 }] },
  'ui-confirm': { level: -7, layers: [...marimbaSeq(['C5', 'G5'], 0.08, 0.6), { type: 'chime', note: 'G6', dur: 1, at: 0.08, gain: 0.08 }] },
  'ui-back': { level: -9, layers: marimbaSeq(['G5', 'C5'], 0.08, 0.5, 0.8) },
  'ui-pause': { level: -8, layers: marimbaSeq(['G5', 'E5', 'C5'], 0.09, 0.5, 0.9) },
  'ui-resume': { level: -8, layers: marimbaSeq(['C5', 'E5', 'G5'], 0.09, 0.5, 0.9) },
};

/** Renders one effect (deterministic: the seed comes from the id). */
export function renderSfx(id: SfxId): Float32Array {
  return renderSfxDef(SFX_DEFS[id], hashSeed(id));
}

/** Compile-time guarantee that every id has a definition, plus a runtime check for tests. */
export const missingSfx = (): string[] => SFX_IDS.filter((id) => !SFX_DEFS[id]);
