/**
 * Synthesized instruments (task T13; ported from Żaba). Each returns a mono Float32Array at SR, starting
 * and ending at silence, DC-free. Levels are raw (roughly ≤ 1); callers normalize or mix.
 * Timbres are kept deliberately soft: low-passed, few high partials, no hard transients.
 */
import { SR, TAU, fadeEdges, samples, multiply, scale, mixInto } from './core.ts';
import { adsr, curve, expDecay } from './env.ts';
import { dcBlock, onePoleLP, svf } from './filters.ts';
import { additive, dampedSine, noise, osc } from './osc.ts';
import { makeRng } from './rng.ts';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function finish(buf: Float32Array, fadeIn = 0.001, fadeOut = 0.02): Float32Array {
  dcBlock(buf);
  return fadeEdges(buf, fadeIn, fadeOut);
}

// ---------------------------------------------------------------- pluck (Karplus–Strong)

export interface PluckOpts {
  /** 0 = very soft/dark finger pluck, 1 = bright pick. */
  bright?: number;
  /** Time to decay by 60 dB (s). */
  t60?: number;
  /** Rendered length (s). */
  len?: number;
  seed?: number;
  /** Pluck position (0..0.5) – comb-filters the excitation like plucking near the bridge. */
  pos?: number;
}

/** Ukulele-like plucked nylon string: Karplus–Strong with an all-pass fractional delay for exact tuning. */
export function pluck(freq: number, o: PluckOpts = {}): Float32Array {
  const bright = o.bright ?? 0.5;
  const t60 = o.t60 ?? clamp(1.7 * Math.pow(262 / freq, 0.35), 0.5, 3);
  const n = samples(o.len ?? Math.min(t60, 2.0));
  const P = SR / freq;
  const D = P - 0.5; // the 2-point average adds half a sample of delay
  let L = Math.floor(D);
  if (D - L < 0.1) L -= 1;
  const frac = D - L;
  const C = (1 - frac) / (1 + frac);
  const line = new Float64Array(L);
  // Excitation: one period of soft, low-passed noise, comb-filtered by the pluck position.
  const rng = makeRng(o.seed ?? Math.round(freq * 1000));
  const exc = noise('white', L, rng);
  onePoleLP(exc, freq * (1.5 + 12 * bright));
  onePoleLP(exc, freq * (3 + 20 * bright));
  const pp = Math.max(1, Math.round(L * (o.pos ?? 0.22)));
  let m = 0;
  for (let i = 0; i < L; i++) {
    line[i] = exc[i] - 0.7 * exc[(i - pp + L) % L];
    m += line[i];
  }
  m /= L;
  let pk = 0;
  for (let i = 0; i < L; i++) { line[i] -= m; pk = Math.max(pk, Math.abs(line[i])); }
  for (let i = 0; i < L; i++) line[i] /= pk || 1;
  const g = Math.pow(0.001, 1 / (freq * t60));
  const out = new Float32Array(n);
  let idx = 0, prev = 0, apX = 0, apY = 0;
  for (let i = 0; i < n; i++) {
    const v = line[idx];
    const lp = 0.5 * (v + prev);
    prev = v;
    const ap = C * (lp - apY) + apX;
    apX = lp;
    apY = ap;
    line[idx] = ap * g;
    if (++idx === L) idx = 0;
    out[i] = v;
  }
  const soft = svf(out, 'lp', Math.min(6000, freq * (6 + 10 * bright)), 0.6);
  scale(soft, 0.6);
  return finish(soft, 0.0015, 0.04);
}

/** Soft bass pluck (darker, shorter), with a little extra low harmonic body for small speakers. */
export function bassPluck(freq: number, o: { len?: number; seed?: number } = {}): Float32Array {
  const len = o.len ?? 1.3;
  const s = pluck(freq, { bright: 0.2, t60: 1.6, len, seed: o.seed, pos: 0.3 });
  const n = s.length;
  const body = additive(freq, [1, 0.45, 0.2], n);
  multiply(body, expDecay(n, 0.35, 0.006));
  mixInto(s, body, 0, 0.35);
  onePoleLP(s, 1400);
  return finish(s, 0.002, 0.04);
}

// ---------------------------------------------------------------- marimba

export interface MarimbaOpts {
  /** 0..1: mallet hardness / brightness. */
  vel?: number;
  len?: number;
  seed?: number;
}

/** Marimba bar: modal synthesis (fundamental, tuned 4th harmonic, inharmonic ~9.9th) with a soft mallet knock. */
export function marimba(freq: number, o: MarimbaOpts = {}): Float32Array {
  const b = o.vel ?? 0.7;
  const tau = clamp(0.42 * Math.pow(262 / freq, 0.55), 0.12, 0.9);
  const n = samples(o.len ?? Math.min(1.8, tau * 5.5 + 0.05));
  const out = new Float32Array(n);
  dampedSine(out, freq, 1, tau);
  dampedSine(out, freq * 4, 0.22 * b, tau * 0.3);
  dampedSine(out, freq * 9.9, 0.05 * b, tau * 0.12);
  // mallet knock: a few ms of low-passed noise
  const rng = makeRng(o.seed ?? Math.round(freq * 7));
  const kn = samples(0.012);
  const knock = noise('white', kn, rng);
  multiply(knock, expDecay(kn, 0.0025, 0.0005));
  const knockF = svf(knock, 'lp', Math.min(5000, freq * 5), 0.7);
  mixInto(out, knockF, 0, 0.06 * (0.5 + b));
  return finish(out, 0.0015, 0.03);
}

// ---------------------------------------------------------------- flute

export interface FluteOpts {
  vel?: number;
  seed?: number;
  /** Vibrato depth in cents (default 9). */
  vib?: number;
}

/** Soft flute: a few sine harmonics, gentle scoop into pitch, delayed vibrato and breath noise. */
export function flute(freq: number, dur: number, o: FluteOpts = {}): Float32Array {
  const atk = Math.min(0.08, dur * 0.4), rel = 0.14;
  const n = samples(dur + rel);
  const fArr = new Float32Array(n);
  const vib = (o.vib ?? 9) / 1200;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const scoop = -0.18 / 12 * Math.exp(-t / 0.035);
    const vAmt = clamp((t - 0.22) / 0.3, 0, 1) * vib;
    fArr[i] = freq * Math.pow(2, scoop + vAmt * Math.sin(TAU * 5.1 * t));
  }
  const tone = additive(fArr, [1, 0.14, 0.05, 0.02], n);
  const rng = makeRng(o.seed ?? Math.round(freq * 13 + dur * 1000));
  const br = svf(noise('white', n, rng), 'bp', Math.min(9000, freq * 2), 0.9);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    tone[i] += br[i] * (0.05 + 0.22 * Math.exp(-t / 0.03));
  }
  multiply(tone, adsr({ a: atk, h: Math.max(0, dur - atk), r: rel }, SR, n));
  onePoleLP(tone, 5000);
  return finish(tone, 0.002, 0.01);
}

// ---------------------------------------------------------------- percussion

/** Shaker: band-passed noise burst. `accent` makes it a little longer and louder. */
export function shaker(o: { accent?: boolean; seed?: number } = {}): Float32Array {
  const n = samples(0.13);
  const rng = makeRng(o.seed ?? 77);
  let x = noise('white', n, rng);
  x = svf(x, 'bp', 4800, 0.8);
  x = svf(x, 'lp', 7500, 0.6);
  const e = new Float32Array(n);
  const A = samples(o.accent ? 0.012 : 0.008);
  const tau = o.accent ? 0.035 : 0.022;
  for (let i = 0; i < n; i++) {
    const a = i < A ? 0.5 - 0.5 * Math.cos((Math.PI * i) / A) : 1;
    e[i] = a * Math.exp(-Math.max(0, i - A) / (tau * SR));
  }
  multiply(x, e);
  scale(x, o.accent ? 1 : 0.7);
  return finish(x, 0.001, 0.01);
}

/** Woodblock: a short, hollow two-mode "tok". */
export function woodblock(freq: number, o: { seed?: number; decay?: number } = {}): Float32Array {
  const n = samples(0.2);
  const out = new Float32Array(n);
  const d = o.decay ?? 1;
  dampedSine(out, freq, 1, 0.032 * d);
  dampedSine(out, freq * 2.47, 0.3, 0.012 * d);
  const rng = makeRng(o.seed ?? Math.round(freq));
  const cn = samples(0.006);
  const click = noise('white', cn, rng);
  multiply(click, expDecay(cn, 0.001, 0.0003));
  mixInto(out, svf(click, 'lp', 3500, 0.7), 0, 0.12);
  return finish(out, 0.0008, 0.02);
}

/** Very soft kick: sine with a quick pitch drop. */
export function kick(o: { tone?: number } = {}): Float32Array {
  const n = samples(0.32);
  const base = o.tone ?? 50;
  const f = curve(n, [[0, base * 2.6], [0.055, base * 1.05], [0.32, base]], true);
  const x = osc('sine', f, n);
  multiply(x, expDecay(n, 0.1, 0.003));
  onePoleLP(x, 400);
  return finish(x, 0.002, 0.03);
}

// ---------------------------------------------------------------- bassoon

/** "Bassoon": filtered sawtooth with a nasal formant, a goofy scoop up into pitch; best staccato. */
export function bassoon(freq: number, dur: number, o: { vel?: number } = {}): Float32Array {
  const rel = 0.06;
  const n = samples(dur + rel);
  const fArr = new Float32Array(n);
  const cut = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const scoop = (-0.45 / 12) * Math.exp(-t / 0.025);
    const vib = clamp((t - 0.18) / 0.2, 0, 1) * 0.004 * Math.sin(TAU * 4.6 * t);
    fArr[i] = freq * Math.pow(2, scoop + vib);
    cut[i] = Math.min(4000, freq * (3.2 + 3 * Math.exp(-t / 0.05)));
  }
  const src = osc('saw', fArr, n);
  const body = svf(src, 'lp', cut, 0.9);
  const f1 = svf(src, 'bp', 480, 3.2);
  const f2 = svf(src, 'bp', 1200, 5);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = body[i] * 0.75 + f1[i] * 0.45 + f2[i] * 0.12;
  const a = 0.018;
  multiply(out, adsr({ a, d: Math.max(0.01, dur - a), s: 0.65, r: rel }, SR, n));
  onePoleLP(out, 3200);
  return finish(out, 0.002, 0.01);
}

// ---------------------------------------------------------------- FM chimes

/** FM bell/chime. Modulation index falls fast so only the attack shimmers. */
export function chime(freq: number, o: { len?: number; ratio?: number; index?: number } = {}): Float32Array {
  const n = samples(o.len ?? 2.2);
  const ratio = o.ratio ?? 3.5;
  const idx0 = (o.index ?? 1.4) * clamp(Math.pow(700 / freq, 0.6), 0.35, 1.5);
  const out = new Float32Array(n);
  const fm = freq * ratio;
  let pc = 0, pm = 0, pc2 = 0;
  const kI = Math.exp(-1 / (0.18 * SR));
  const kA = Math.exp(-1 / (0.75 * SR));
  const kA2 = Math.exp(-1 / (0.3 * SR));
  let I = idx0, A = 1, A2 = 0.18;
  for (let i = 0; i < n; i++) {
    const v = Math.sin(TAU * pc + (I + 0.15) * Math.sin(TAU * pm));
    out[i] = v * A + Math.sin(TAU * pc2) * A2;
    pc += freq / SR; if (pc >= 1) pc -= 1;
    pm += fm / SR; if (pm >= 1) pm -= 1;
    pc2 += (freq * 2.005) / SR; if (pc2 >= 1) pc2 -= 1;
    I *= kI; A *= kA; A2 *= kA2;
  }
  onePoleLP(out, 7000);
  return finish(out, 0.003, 0.05);
}

// ---------------------------------------------------------------- hen cluck

export interface CluckOpts {
  /** Syllables ("bok", "bok-bok", …). */
  count?: number;
  /** Seconds between syllable starts. */
  gap?: number;
  /** Each syllable's length (s). */
  dur?: number;
  /** Pitch change per syllable, semitones (a rising "bok-bok-BOK?"). */
  rise?: number;
  seed?: number;
}

/**
 * A hen's "bok": a short syllable whose pitch flicks up and falls off, from a narrow glottal pulse train through
 * two "o" formants (≈620 Hz and ≈1150 Hz) and a soft "b" onset. Kept low-passed and rounded so it is friendly,
 * never a squawk. The steady part of each syllable sits near `freq`.
 */
export function henCluck(freq: number, o: CluckOpts = {}): Float32Array {
  const count = o.count ?? 1, gap = o.gap ?? 0.13, dur = o.dur ?? 0.085, rise = o.rise ?? 0;
  const rel = 0.04;
  const total = (count - 1) * gap + dur + rel;
  const n = samples(total);
  const out = new Float32Array(n);
  const rng = makeRng(o.seed ?? 0x626f6b);
  for (let k = 0; k < count; k++) {
    const m = samples(dur + rel);
    const f0 = freq * Math.pow(2, (rise * k + (rng() - 0.5) * 0.6) / 12);
    // Pitch: a quick flick up, then a fall as the beak closes.
    const semis = curve(m, [[0, 2], [0.012, 5], [dur * 0.55, 1], [dur, -4], [dur + rel, -6]]);
    const fArr = new Float32Array(m);
    for (let i = 0; i < m; i++) fArr[i] = f0 * Math.pow(2, semis[i] / 12);
    const pulse = osc('square', fArr, m, { duty: 0.18 });
    const sine = osc('sine', fArr, m);
    const f1 = svf(pulse, 'bp', 620, 3);
    const f2 = svf(pulse, 'bp', 1150, 4);
    const syl = new Float32Array(m);
    const env = adsr({ a: 0.006, h: dur * 0.25, d: dur * 0.75, s: 0.15, r: rel }, SR, m);
    for (let i = 0; i < m; i++) syl[i] = (f1[i] + f2[i] * 0.5 + sine[i] * 0.25) * env[i];
    // "b": a tiny low thump at the onset.
    const bn = samples(0.01);
    const thump = svf(noise('pink', bn, rng), 'lp', 900, 0.7);
    multiply(thump, expDecay(bn, 0.003, 0.001));
    mixInto(syl, thump, 0, 0.4);
    mixInto(out, syl, samples(k * gap), Math.pow(0.92, k));
  }
  const soft = svf(out, 'lp', 2600, 0.7);
  return finish(soft, 0.002, 0.012);
}

// ---------------------------------------------------------------- small helpers for effects

/** Bubble "bloop": a sine whose pitch rises quickly, with a fast decay. */
export function bubble(freq: number, dur = 0.06): Float32Array {
  const n = samples(dur + 0.02);
  const f = curve(n, [[0, freq], [dur, freq * 2.2]], true);
  const x = osc('sine', f, n);
  multiply(x, adsr({ a: 0.003, d: dur, s: 0, r: 0.015 }, SR, n));
  return finish(x, 0.001, 0.005);
}
