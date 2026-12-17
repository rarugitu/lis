/**
 * Lis audio runtime (task T13, PRD §7 "Art and sound"; ported from Żaba's engine). Web Audio only; no Phaser.
 *
 * - init() creates the AudioContext (it stays suspended until a user gesture) and generates every sound in ~10 ms
 *   slices, yielding between slices so the game keeps drawing meanwhile (D39).
 * - Music is sequenced live from pre-rendered note samples with sample-accurate AudioBufferSourceNode.start(when)
 *   calls and a short look-ahead, so loops are seamless and tails ring naturally across the loop point.
 * - Graph: effects → sfx bus ──────────────┐
 *          notes → track → duck → music bus ┼→ master (mute: hidden, paused) → limiter → speakers
 *          voice clips (T14) → voice bus ───┤
 *          music/sfx buses → reverb send ───┘
 *   The master limiter keeps the sum soft however many sounds overlap (PRD §6: nothing harsh or loud), and at
 *   most MAX_SFX_VOICES effects play at once.
 *
 * Unlocking: browsers allow sound only after a user gesture. The engine listens for pointer and key presses and
 * `gamepadconnected` itself; Chrome's controller-press gesture is only visible to the game's getGamepads() loop,
 * so the app also calls resume() on a controller press (InputManager.onGesture).
 */
import type { MusicId, SfxId } from './ids.ts';
import { buildJobs } from './bank.ts';
import { getCompiled } from './music/index.ts';
import { DAMP_SEC, type CompiledNote, type CompiledTrack } from './music/types.ts';
import { SR } from './synth/core.ts';
import { makeRng } from './synth/rng.ts';

/** Volumes 0–1 (saved in `lis.settings`, edited in the settings screen, T15). */
export interface AudioSettings { music: number; sfx: number; voice: number; muted?: boolean }

export interface PlayOpts {
  /** Gain on top of the effects volume (0–2). */
  volume?: number;
  /** Stereo position −1 … 1. */
  pan?: number;
  /** Playback rate (pitch); effects that repeat a lot get a tiny random variation when unset. */
  rate?: number;
}

const MAX_SFX_VOICES = 12;
const LOOKAHEAD = 0.3;
const TICK_MS = 40;
const SLICE_MS = 10;
/** Bus trims: music sits under the effects. Slider values are squared (perceptual). */
const MUSIC_TRIM = 1.6;
const SFX_TRIM = 1.0;
const VOICE_TRIM = 1.0;
const REVERB_MUSIC = 0.2;
const REVERB_SFX = 0.07;
/** Effects that repeat a lot get a tiny random pitch variation unless the caller sets a rate. */
const VARY = new Set<SfxId>(['sfx-step-grass', 'sfx-step-path', 'sfx-land', 'sfx-pounce', 'sfx-cluck', 'sfx-flutter', 'sfx-rustle', 'sfx-shake']);
/** Celebrations duck the music under them for this long (s), so the fanfare is heard clearly. */
const DUCK: Partial<Record<SfxId, number>> = { 'sfx-exactly': 2.2, 'sfx-golden-egg': 1.6, 'sfx-evening-total': 2 };
const DUCK_LEVEL = 0.35;
/** While the farmer speaks (T14), the music dips a little. */
const VOICE_DUCK = 0.6;

interface Voice { id: SfxId; src: AudioBufferSourceNode; gain: GainNode; end: number }

interface Player {
  track: CompiledTrack;
  out: GainNode;
  pans: Map<number, AudioNode>;
  origin: number;
  cycle: number;
  idx: number;
  /** Stop scheduling notes that start after this time (fade-out end). */
  endAt: number;
  done: boolean;
}

/** Linear resampling (only used for the reverb impulse response when the context rate differs). */
function resample(src: Float32Array, from: number, to: number): Float32Array {
  const out = new Float32Array(Math.max(1, Math.round((src.length * to) / from)));
  const ratio = from / to;
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio, i0 = Math.floor(x), f = x - i0;
    out[i] = (src[i0] ?? 0) * (1 - f) + (src[i0 + 1] ?? 0) * f;
  }
  return out;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

function yieldToLoop(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') return setTimeout(resolve, 0);
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(0);
  });
}

export class AudioEngine {
  #ctx: AudioContext | null = null;
  #initPromise: Promise<void> | null = null;
  #ready = false;
  #sfx = new Map<SfxId, AudioBuffer>();
  #notes = new Map<string, AudioBuffer>();
  #clips = new Map<string, AudioBuffer>();
  #master!: GainNode;
  #limiter!: DynamicsCompressorNode;
  #musicBus!: GainNode;
  #duck!: GainNode;
  #sfxBus!: GainNode;
  #voiceBus!: GainNode;
  #reverb!: ConvolverNode;
  #voices: Voice[] = [];
  #speech: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  #players: Player[] = [];
  #lastPlay = new Map<SfxId, number>();
  #musicId: MusicId | null = null;
  #settings: Required<AudioSettings> = { music: 0.5, sfx: 0.8, voice: 1, muted: false };
  #paused = false;
  #hidden = false;
  #rng = makeRng(0x5eed);
  #unlockEvents = ['pointerdown', 'mousedown', 'touchend', 'keydown', 'click', 'gamepadconnected'];
  /** How long generation took (ms), for the report and the preview page. */
  genMs = 0;
  /** Effects actually started, by id (a cheap diagnostic for the end-to-end tests). */
  readonly started = new Map<string, number>();
  /** Voice lines actually started, by line id, in order of first use (the same kind of diagnostic, T14). */
  readonly spoken = new Map<string, number>();

  init(onProgress?: (p: number) => void): Promise<void> {
    this.#initPromise ??= this.#init(onProgress);
    return this.#initPromise;
  }

  async #init(onProgress?: (p: number) => void): Promise<void> {
    const Ctx = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) {
      onProgress?.(1);
      return; // no Web Audio: the game runs silently
    }
    // iPad: without this, Silent Mode mutes Web Audio although Safari shows the tab as playing.
    const session = (globalThis.navigator as (Navigator & { audioSession?: { type: string } }) | undefined)?.audioSession;
    if (session) try { session.type = 'playback'; } catch { /* keep the default */ }
    let ctx: AudioContext;
    try {
      // Run the context at our synthesis rate (44.1 kHz); the browser resamples to the device (e.g. 48 kHz on Macs).
      // The convolver (reverb) requires its buffer rate to match the context rate exactly.
      try { ctx = new Ctx({ latencyHint: 'interactive', sampleRate: SR }); }
      catch { ctx = new Ctx({ latencyHint: 'interactive' }); }
    } catch {
      onProgress?.(1);
      return;
    }
    this.#ctx = ctx;
    this.#buildGraph(ctx);
    ctx.addEventListener('statechange', () => this.#onState());
    this.#installUnlock();

    const t0 = performance.now();
    const jobs = buildJobs();
    let sliceStart = performance.now();
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      if (job.kind === 'ir') {
        const ir = job.run();
        try {
          // If the context couldn't run at SR, resample the impulse response to the context rate.
          const rate = ctx.sampleRate;
          const chans = rate === SR ? ir : ir.map((ch) => resample(ch, SR, rate));
          const b = ctx.createBuffer(2, chans[0].length, rate);
          b.getChannelData(0).set(chans[0]);
          b.getChannelData(1).set(chans[1]);
          this.#reverb.normalize = false;
          this.#reverb.buffer = b;
        } catch (e) {
          // Never let the reverb stop the sound: play dry instead.
          console.warn('reverb disabled', e);
        }
      } else {
        const data = job.run();
        const b = ctx.createBuffer(1, data.length, SR);
        b.getChannelData(0).set(data);
        if (job.kind === 'sfx') this.#sfx.set(job.id, b);
        else this.#notes.set(job.id, b);
      }
      if (performance.now() - sliceStart > SLICE_MS) {
        onProgress?.((i + 1) / jobs.length);
        await yieldToLoop();
        sliceStart = performance.now();
      }
    }
    this.genMs = performance.now() - t0;
    this.#ready = true;
    onProgress?.(1);
    setInterval(() => this.#tick(), TICK_MS);
    this.#onState();
  }

  #buildGraph(ctx: AudioContext): void {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    limiter.connect(ctx.destination);
    this.#limiter = limiter;
    this.#master = ctx.createGain();
    this.#master.connect(limiter);
    this.#reverb = ctx.createConvolver();
    this.#reverb.connect(this.#master);
    this.#musicBus = ctx.createGain();
    this.#musicBus.connect(this.#master);
    const mSend = ctx.createGain();
    mSend.gain.value = REVERB_MUSIC;
    this.#musicBus.connect(mSend).connect(this.#reverb);
    this.#duck = ctx.createGain();
    this.#duck.connect(this.#musicBus);
    this.#sfxBus = ctx.createGain();
    this.#sfxBus.connect(this.#master);
    const sSend = ctx.createGain();
    sSend.gain.value = REVERB_SFX;
    this.#sfxBus.connect(sSend).connect(this.#reverb);
    this.#voiceBus = ctx.createGain();
    this.#voiceBus.connect(this.#master);
    this.#applyGains(true);
  }

  #installUnlock(): void {
    if (typeof window === 'undefined') return;
    for (const ev of this.#unlockEvents) window.addEventListener(ev, this.#unlock, { capture: true, passive: true });
  }

  #unlock = (): void => {
    void this.resume();
  };

  /** Call from inside any user-gesture handler (and on a controller press): starts the sound if it may. */
  async resume(): Promise<boolean> {
    const ctx = this.#ctx;
    if (!ctx || ctx.state === 'closed') return false;
    if (ctx.state === 'running') return true;
    try {
      // Safari/iOS: starting a silent buffer synchronously inside the gesture unlocks output.
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      s.connect(ctx.destination);
      s.start(0);
    } catch { /* ignore */ }
    try {
      // Chrome keeps resume() pending until a gesture arrives; don't wait for it forever.
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 300))]);
    } catch { /* not allowed yet */ }
    return this.running;
  }

  /** The sound is on: a gesture unlocked it. */
  get running(): boolean {
    return this.#ctx?.state === 'running';
  }

  /** Every sound has been generated. */
  get ready(): boolean {
    return this.#ready;
  }

  /** The master limiter (for tests). */
  get limiter(): DynamicsCompressorNode | null {
    return this.#ctx ? this.#limiter : null;
  }

  get musicId(): MusicId | null {
    return this.#musicId;
  }

  #onState(): void {
    if (!this.running || !this.#ready) return;
    if (typeof window !== 'undefined') {
      for (const ev of this.#unlockEvents) window.removeEventListener(ev, this.#unlock, { capture: true });
    }
    const playing = this.#players.some((p) => !p.done && p.endAt === Infinity);
    if (this.#musicId && !playing) this.#switchMusic(600);
  }

  // ---------------------------------------------------------------- effects

  play(id: SfxId, opts: PlayOpts = {}): void {
    const ctx = this.#ctx;
    if (!ctx || !this.running || this.#hidden) return;
    if (this.#paused && !id.startsWith('ui-')) return; // menus still click while the game is paused
    const buf = this.#sfx.get(id);
    if (!buf) return;
    const now = ctx.currentTime;
    const last = this.#lastPlay.get(id);
    if (last !== undefined && now - last < 0.03) return; // identical sounds stacking only get louder
    this.#lastPlay.set(id, now);
    this.#reapVoices(now);
    while (this.#voices.length >= MAX_SFX_VOICES) this.#stopVoice(this.#voices.shift()!, now);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = opts.rate ?? (VARY.has(id) ? 1 + (this.#rng() * 2 - 1) * 0.05 : 1);
    src.playbackRate.value = Math.min(4, Math.max(0.25, rate));
    const gain = ctx.createGain();
    gain.gain.value = Math.min(2, Math.max(0, opts.volume ?? 1));
    src.connect(gain);
    if (opts.pan !== undefined && opts.pan !== 0) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.min(1, Math.max(-1, opts.pan));
      gain.connect(p).connect(this.#sfxBus);
    } else {
      gain.connect(this.#sfxBus);
    }
    src.start(now);
    const voice: Voice = { id, src, gain, end: now + buf.duration / src.playbackRate.value };
    src.onended = () => {
      gain.disconnect();
      const i = this.#voices.indexOf(voice);
      if (i >= 0) this.#voices.splice(i, 1);
    };
    this.#voices.push(voice);
    this.started.set(id, (this.started.get(id) ?? 0) + 1);
    const duck = DUCK[id];
    if (duck) this.#duckMusic(DUCK_LEVEL, duck);
  }

  #duckMusic(level: number, seconds: number): void {
    const now = this.#ctx!.currentTime;
    const d = this.#duck.gain;
    d.cancelScheduledValues(now);
    d.setValueAtTime(d.value, now);
    d.linearRampToValueAtTime(level, now + 0.12);
    d.setValueAtTime(level, now + seconds);
    d.linearRampToValueAtTime(1, now + seconds + 0.8);
  }

  #stopVoice(v: Voice, now: number): void {
    try {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(v.gain.gain.value, now);
      v.gain.gain.linearRampToValueAtTime(0, now + 0.03);
      v.src.stop(now + 0.035);
    } catch { /* already stopped */ }
  }

  #reapVoices(now: number): void {
    this.#voices = this.#voices.filter((v) => v.end > now);
  }

  // ---------------------------------------------------------------- voice clips (T14)

  /**
   * Decode a voice clip once and keep it under `id` (T14 loads them from `public/assets/voice/manifest.json`).
   * Resolves false when there is no Web Audio or the file can't be fetched or decoded; the game then stays silent
   * for that line.
   */
  async loadVoice(id: string, source: string | ArrayBuffer): Promise<boolean> {
    const ctx = this.#ctx;
    if (!ctx) return false;
    try {
      const data = typeof source === 'string' ? await (await fetch(source)).arrayBuffer() : source;
      this.#clips.set(id, await ctx.decodeAudioData(data));
      return true;
    } catch { return false; }
  }

  hasVoice(id: string): boolean {
    return this.#clips.has(id);
  }

  /** Forget every loaded clip (the language changed; T14's VoiceBank loads the new one). Stops the line playing. */
  clearVoices(): void {
    this.stopVoice();
    this.#clips.clear();
  }

  /** A voice line is playing right now (the voice director waits for it before the next phrase). */
  get speaking(): boolean {
    return this.#speech !== null;
  }

  /**
   * Play a loaded voice clip through the voice bus (its own volume), the master mute and the limiter. One farmer,
   * one mouth: a new line stops the one still playing. The music dips a little while he speaks. Returns whether it
   * started.
   */
  playVoice(id: string, opts: { volume?: number } = {}): boolean {
    const ctx = this.#ctx;
    const buf = this.#clips.get(id);
    if (!ctx || !buf || !this.running || this.#hidden || this.#paused) return false;
    const now = ctx.currentTime;
    this.stopVoice();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = Math.min(2, Math.max(0, opts.volume ?? 1));
    src.connect(gain).connect(this.#voiceBus);
    src.start(now);
    const speech = { src, gain };
    src.onended = () => {
      gain.disconnect();
      if (this.#speech === speech) this.#speech = null;
    };
    this.#speech = speech;
    this.spoken.set(id, (this.spoken.get(id) ?? 0) + 1);
    this.#duckMusic(VOICE_DUCK, buf.duration);
    return true;
  }

  /** Stop the voice line that is playing, if any (short fade, no click). */
  stopVoice(): void {
    const ctx = this.#ctx, s = this.#speech;
    if (!ctx || !s) return;
    this.#speech = null;
    const now = ctx.currentTime;
    try {
      s.gain.gain.cancelScheduledValues(now);
      s.gain.gain.setValueAtTime(s.gain.gain.value, now);
      s.gain.gain.linearRampToValueAtTime(0, now + 0.04);
      s.src.stop(now + 0.05);
    } catch { /* already stopped */ }
  }

  // ---------------------------------------------------------------- music

  /** Crossfade to a looping track (or to silence with null). Remembered until the sound is unlocked. */
  setMusic(id: MusicId | null, fadeMs = 1500): void {
    if (id === this.#musicId) return;
    this.#musicId = id;
    if (this.running && this.#ready) this.#switchMusic(fadeMs);
  }

  #switchMusic(fadeMs: number): void {
    const ctx = this.#ctx!;
    const now = ctx.currentTime;
    const fade = Math.max(0.02, fadeMs / 1000);
    let fadingOut = false;
    for (const p of this.#players) {
      if (p.done || p.endAt !== Infinity) continue;
      fadingOut = true;
      p.endAt = now + fade;
      const g = p.out.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + fade);
      setTimeout(() => p.out.disconnect(), (fade + 3) * 1000);
    }
    if (!this.#musicId) return;
    const p = this.#newPlayer(getCompiled(this.#musicId), now + 0.05, this.#duck);
    const g = p.out.gain;
    g.setValueAtTime(0, now);
    g.linearRampToValueAtTime(1, now + (fadingOut ? fade : Math.min(fade, 0.6)));
    this.#schedule(p, now, now + LOOKAHEAD);
  }

  #newPlayer(track: CompiledTrack, origin: number, dest: AudioNode): Player {
    const ctx = this.#ctx!;
    const out = ctx.createGain();
    out.connect(dest);
    const p: Player = { track, out, pans: new Map(), origin, cycle: 0, idx: 0, endAt: Infinity, done: false };
    this.#players = this.#players.filter((q) => !q.done);
    this.#players.push(p);
    return p;
  }

  #tick(): void {
    const ctx = this.#ctx;
    if (!ctx || !this.running) return;
    const now = ctx.currentTime;
    for (const p of this.#players) this.#schedule(p, now, now + LOOKAHEAD);
    this.#players = this.#players.filter((p) => !p.done);
  }

  #schedule(p: Player, now: number, horizon: number): void {
    const { notes, length, loop } = p.track;
    if (p.done || notes.length === 0) return;
    // After a long stall (hidden tab, suspended context) jump straight to the current loop cycle.
    if (loop && p.origin + (p.cycle + 1) * length < now) {
      p.cycle = Math.floor((now - p.origin) / length);
      p.idx = 0;
    }
    for (;;) {
      if (p.idx >= notes.length) {
        if (!loop) { p.done = true; return; }
        p.idx = 0;
        p.cycle++;
      }
      const n = notes[p.idx];
      const when = p.origin + p.cycle * length + n.time;
      if (when >= horizon) return;
      if (when > p.endAt) { p.done = true; return; }
      if (when >= now - 0.02) this.#playNote(p, n, Math.max(when, now));
      p.idx++;
    }
  }

  #playNote(p: Player, n: CompiledNote, when: number): void {
    const ctx = this.#ctx!;
    const buf = this.#notes.get(n.key);
    if (!buf) return;
    let pan = p.pans.get(n.pan);
    if (!pan) {
      if (n.pan === 0) pan = p.out;
      else {
        const sp = ctx.createStereoPanner();
        sp.pan.value = n.pan;
        sp.connect(p.out);
        pan = sp;
      }
      p.pans.set(n.pan, pan);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = n.gain;
    src.connect(g).connect(pan);
    src.start(when);
    if (n.stop !== undefined && n.stop < buf.duration) {
      g.gain.setValueAtTime(n.gain, when + n.stop);
      g.gain.linearRampToValueAtTime(0, when + n.stop + DAMP_SEC);
      src.stop(when + n.stop + DAMP_SEC + 0.01);
    }
    src.onended = () => g.disconnect();
  }

  // ---------------------------------------------------------------- settings / state

  setSettings(s: AudioSettings): void {
    this.#settings = { music: clamp01(s.music), sfx: clamp01(s.sfx), voice: clamp01(s.voice), muted: !!s.muted };
    this.#applyGains();
  }

  get settings(): Readonly<Required<AudioSettings>> {
    return this.#settings;
  }

  /** Paused (T15's pause screen): music and game sounds go quiet; menu sounds (`ui-*`) still play. */
  setPaused(paused: boolean): void {
    if (paused === this.#paused) return;
    this.#paused = paused;
    const ctx = this.#ctx;
    if (ctx && paused) {
      const now = ctx.currentTime;
      for (const v of this.#voices) if (!v.id.startsWith('ui-')) this.#stopVoice(v, now);
      this.#voices = this.#voices.filter((v) => v.id.startsWith('ui-'));
      this.stopVoice();
    }
    this.#applyGains();
  }

  /** A hidden tab (or the app in the background) mutes everything. */
  setHidden(hidden: boolean): void {
    if (hidden === this.#hidden) return;
    this.#hidden = hidden;
    this.#applyGains();
  }

  get paused(): boolean { return this.#paused; }
  get hidden(): boolean { return this.#hidden; }

  #applyGains(immediate = false): void {
    const ctx = this.#ctx;
    if (!ctx) return;
    const { music, sfx, voice, muted } = this.#settings;
    const now = ctx.currentTime;
    const set = (param: AudioParam, v: number, tau: number) => {
      if (immediate) param.value = v;
      else {
        param.cancelScheduledValues(now);
        param.setTargetAtTime(v, now, tau);
      }
    };
    set(this.#musicBus.gain, this.#paused ? 0 : MUSIC_TRIM * music * music, this.#paused ? 0.15 : 0.1);
    set(this.#sfxBus.gain, SFX_TRIM * sfx * sfx, 0.05);
    set(this.#voiceBus.gain, VOICE_TRIM * voice * voice, 0.05);
    set(this.#master.gain, muted || this.#hidden ? 0 : 1, 0.04);
  }
}
