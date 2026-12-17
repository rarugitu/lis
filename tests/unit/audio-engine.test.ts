/**
 * AudioEngine against a minimal fake Web Audio API (ported from Żaba): init/progress, the gesture gate, the master
 * limiter, voice cap, pause and hidden, ducking, voice clips, and sample-accurate, seamless music scheduling.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCompiled } from '../../src/audio/music/index.ts';
import type { SfxId } from '../../src/audio/ids.ts';

class FakeParam {
  value: number;
  events: [string, number, number][] = [];
  constructor(v = 1) { this.value = v; }
  setValueAtTime(v: number, t: number) { this.events.push(['set', v, t]); this.value = v; return this; }
  linearRampToValueAtTime(v: number, t: number) { this.events.push(['ramp', v, t]); this.value = v; return this; }
  setTargetAtTime(v: number, t: number) { this.events.push(['target', v, t]); this.value = v; return this; }
  cancelScheduledValues() { return this; }
}
class FakeNode {
  ctx: FakeCtx;
  kind = 'node';
  outputs: FakeNode[] = [];
  constructor(ctx: FakeCtx) { this.ctx = ctx; }
  connect<T extends FakeNode>(n: T): T { this.outputs.push(n); return n; }
  disconnect() { this.outputs = []; }
}
class FakeGain extends FakeNode { gain = new FakeParam(1); kind = 'gain'; }
class FakeBuffer {
  data: Float32Array[];
  sampleRate: number;
  constructor(ch: number, len: number, sr: number) { this.data = Array.from({ length: ch }, () => new Float32Array(len)); this.sampleRate = sr; }
  get length() { return this.data[0].length; }
  get duration() { return this.length / this.sampleRate; }
  getChannelData(c: number) { return this.data[c]; }
}
class FakeSource extends FakeNode {
  kind = 'source';
  buffer: FakeBuffer | null = null;
  loop = false;
  playbackRate = new FakeParam(1);
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  start(when = 0) { this.startedAt = when; this.ctx.sources.push(this); }
  stop(when = 0) { this.stoppedAt = when; }
}
class FakeCtx {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 0;
  sampleRate = 48000;
  destination = new FakeNode(this);
  sources: FakeSource[] = [];
  listeners: (() => void)[] = [];
  static last: FakeCtx;
  constructor() { FakeCtx.last = this; }
  addEventListener(_: string, f: () => void) { this.listeners.push(f); }
  async resume() { this.state = 'running'; this.listeners.forEach((f) => f()); }
  createGain() { return new FakeGain(this); }
  createBufferSource() { return new FakeSource(this); }
  createBuffer(ch: number, len: number, sr: number) { return new FakeBuffer(ch, len, sr); }
  createStereoPanner() { return Object.assign(new FakeNode(this), { pan: new FakeParam(0) }); }
  createConvolver() { return Object.assign(new FakeNode(this), { buffer: null, normalize: true }); }
  createDynamicsCompressor() {
    const p = () => new FakeParam(0);
    return Object.assign(new FakeNode(this), { kind: 'limiter', threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() });
  }
  async decodeAudioData(data: ArrayBuffer) { return new FakeBuffer(1, data.byteLength, 44100); }
}

const g = globalThis as { AudioContext?: unknown };
const saved = g.AudioContext;
beforeAll(() => { g.AudioContext = FakeCtx; });
afterAll(() => { g.AudioContext = saved; });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const { AudioEngine } = await import('../../src/audio/engine.ts');

/** Every path from a node to the speakers. */
function paths(n: FakeNode, dest: FakeNode, seen: FakeNode[] = []): FakeNode[][] {
  if (n === dest) return [[...seen, n]];
  if (seen.includes(n)) return [];
  return n.outputs.flatMap((o) => paths(o, dest, [...seen, n]));
}

describe('AudioEngine', () => {
  const engine = new AudioEngine();
  let ctx: FakeCtx;
  const progress: number[] = [];

  it('init generates everything, reports progress and yields', async () => {
    const t0 = performance.now();
    await engine.init((p) => progress.push(p));
    ctx = FakeCtx.last;
    expect(progress.length).toBeGreaterThan(3);
    expect(progress.at(-1)).toBe(1);
    for (let i = 1; i < progress.length; i++) expect(progress[i]).toBeGreaterThanOrEqual(progress[i - 1]);
    // Timing is report-only in CI (shared runners have unpredictable speed); asserted locally.
    const ms = performance.now() - t0;
    console.log(`[audio] engine init: ${ms.toFixed(0)} ms (generation ${engine.genMs.toFixed(0)} ms)`);
    if (!process.env.CI) expect(ms).toBeLessThan(3000);
    expect(engine.ready).toBe(true);
    expect(engine.running).toBe(false);
  });

  it('is silent until resumed by a gesture', async () => {
    engine.play('sfx-catch');
    engine.setMusic('mus-farm');
    expect(ctx.sources.length).toBe(0);
    expect(await engine.resume()).toBe(true);
    expect(engine.running).toBe(true);
    // pending music starts as soon as the context runs
    expect(ctx.sources.length).toBeGreaterThan(0);
  });

  it('schedules music notes sample-accurately at origin + note time', () => {
    const ct = getCompiled('mus-farm');
    const first = ctx.sources.filter((s) => s.buffer && s.buffer.length > 1);
    const origin = first[0].startedAt! - ct.notes[0].time;
    for (let i = 0; i < first.length; i++) expect(first[i].startedAt!).toBeCloseTo(origin + ct.notes[i].time, 9);
  });

  it('wraps seamlessly into the next loop cycle', async () => {
    const ct = getCompiled('mus-evening');
    ctx.currentTime += 1;
    const before = ctx.sources.length;
    engine.setMusic('mus-evening', 10);
    const origin = ctx.sources[before].startedAt! - ct.notes[0].time;
    // jump to just before the loop point, then walk across it
    for (let t = origin + ct.length - 0.25; t < origin + ct.length + 0.6; t += 0.2) {
      ctx.currentTime = t;
      await wait(50);
    }
    const starts = ctx.sources.slice(before).map((s) => s.startedAt!);
    const second = starts.find((t) => t >= origin + ct.length - 1e-9)!;
    expect(second).toBeCloseTo(origin + ct.length + ct.notes[0].time, 9);
  });

  it('sends everything through one master limiter (nothing harsh or loud, PRD §6)', () => {
    const lim = engine.limiter as unknown as FakeNode & { threshold: FakeParam; ratio: FakeParam; attack: FakeParam };
    expect(lim.kind).toBe('limiter');
    expect(lim.threshold.value).toBeLessThanOrEqual(-6);
    expect(lim.ratio.value).toBeGreaterThanOrEqual(8);
    expect(lim.attack.value).toBeLessThanOrEqual(0.005);
    expect(lim.outputs).toEqual([ctx.destination]);
    ctx.currentTime += 1;
    const n0 = ctx.sources.length;
    engine.play('sfx-exactly', { pan: 0.5 });
    const fresh = ctx.sources.slice(n0 - 3); // a few music notes and the effect
    for (const s of fresh) {
      const ps = paths(s, ctx.destination);
      expect(ps.length).toBeGreaterThan(0);
      for (const p of ps) expect(p.at(-2)).toBe(lim);
    }
  });

  it('caps simultaneous effect voices', () => {
    const ids: SfxId[] = ['sfx-pounce', 'sfx-land', 'sfx-shake', 'sfx-cluck', 'sfx-alert', 'sfx-flutter', 'sfx-rustle', 'sfx-catch',
      'sfx-sack-full', 'sfx-release', 'sfx-task', 'sfx-give', 'sfx-count-1', 'sfx-count-2', 'sfx-egg', 'sfx-day'];
    ctx.currentTime += 1;
    const n0 = ctx.sources.length;
    for (const id of ids) engine.play(id);
    const started = ctx.sources.slice(n0);
    expect(started.length).toBe(ids.length);
    expect(started.filter((s) => s.stoppedAt === null).length).toBeLessThanOrEqual(12);
  });

  it('does not stack the same effect within 30 ms', () => {
    ctx.currentTime += 1;
    const n0 = ctx.sources.length;
    engine.play('sfx-step-grass');
    engine.play('sfx-step-grass');
    expect(ctx.sources.length - n0).toBe(1);
  });

  it('pausing silences the music and the game, but menu sounds still play', () => {
    ctx.currentTime += 1;
    engine.setPaused(true);
    const n0 = ctx.sources.length;
    engine.play('sfx-catch');
    expect(ctx.sources.length).toBe(n0);
    engine.play('ui-move');
    expect(ctx.sources.length).toBe(n0 + 1);
    engine.setPaused(false);
  });

  it('hidden mutes and blocks new effects', () => {
    ctx.currentTime += 1;
    engine.setHidden(true);
    const n0 = ctx.sources.length;
    engine.play('sfx-pounce');
    engine.play('ui-move');
    expect(ctx.sources.length).toBe(n0);
    engine.setHidden(false);
    engine.play('sfx-pounce');
    expect(ctx.sources.length).toBe(n0 + 1);
  });

  it('plays voice clips through the same limiter, one line at a time (T14 hook)', async () => {
    expect(engine.playVoice('pl-3')).toBe(false); // not loaded yet
    expect(await engine.loadVoice('pl-3', new ArrayBuffer(8000))).toBe(true);
    expect(await engine.loadVoice('pl-4', new ArrayBuffer(9000))).toBe(true);
    ctx.currentTime += 1;
    expect(engine.playVoice('pl-3')).toBe(true);
    const a = ctx.sources.at(-1)!;
    expect(engine.playVoice('pl-4')).toBe(true);
    const b = ctx.sources.at(-1)!;
    expect(a.stoppedAt).not.toBeNull(); // the farmer doesn't talk over himself
    for (const p of paths(b, ctx.destination)) expect(p.at(-2)).toBe(engine.limiter as unknown as FakeNode);
    expect(engine.speaking).toBe(true);
    b.onended?.();
    expect(engine.speaking).toBe(false); // the line ended: the next phrase may start
    expect(engine.spoken.get('pl-3')).toBe(1);
    engine.setPaused(true);
    expect(engine.playVoice('pl-3')).toBe(false);
    engine.setPaused(false);
    expect(engine.playVoice('pl-4')).toBe(true);
    engine.clearVoices(); // the language changed
    expect(engine.speaking).toBe(false);
    expect(engine.hasVoice('pl-3')).toBe(false);
    expect(engine.playVoice('pl-3')).toBe(false);
  });

  it('volume settings are clamped and applied', () => {
    engine.setSettings({ music: 2, sfx: -1, voice: Number.NaN });
    expect(engine.settings).toEqual({ music: 1, sfx: 0, voice: 0, muted: false });
    engine.setSettings({ music: 0.5, sfx: 0.8, voice: 1 });
    engine.setMusic(null);
    expect(engine.musicId).toBeNull();
  });
});

describe('iPad Silent Mode', () => {
  it('asks to play like a media app before the sound starts', async () => {
    const nav = globalThis.navigator as unknown as { audioSession?: { type: string } };
    const session = { type: 'auto' };
    Object.defineProperty(nav, 'audioSession', { value: session, configurable: true });
    try {
      void new AudioEngine().init();
      expect(session.type).toBe('playback');
    } finally { delete nav.audioSession; }
  });
});
