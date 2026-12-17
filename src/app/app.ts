/**
 * The application: owns the simulation, input, audio, settings and platform (CLAUDE.md layout).
 * Phaser scenes read from it; nothing here depends on Phaser.
 */
import { TICK_HZ } from '../sim/tuning.ts';
import { NO_INPUT, type PlayerInput, type WorldEvent } from '../sim/types.ts';
import { InputManager } from '../input/input.ts';
import { Platform } from './platform.ts';
import { World } from '../sim/world.ts';
import type { Level } from '../sim/delivery.ts';
import { store, type Settings } from './storage.ts';
import { pickTap, TapMove, type TapGoal } from '../sim/tapmove.ts';
import type { Vec } from '../sim/geom.ts';
import { AudioEngine } from '../audio/engine.ts';
import { SoundDirector } from '../audio/director.ts';
import { VoiceDirector } from '../audio/voice.ts';
import { VoiceBank } from '../audio/voicebank.ts';
import { resolveLang } from './lang.ts';

/** Longest frame gap the simulation catches up on; after a longer pause it just carries on. */
const MAX_FRAME_MS = 250;

export class App {
  readonly platform = new Platform();
  readonly input: InputManager;
  /** The simulation: the farm, the fox, the hens and the farmer (PRD §3). */
  readonly world: World;
  /** Parent settings (§3.6.4), saved on the device. */
  readonly settings: Settings;
  /** Synthesized music and effects, and the voice clips (T13, T14). `main.ts` starts generating them. */
  readonly audio = new AudioEngine();
  /** Which sound plays when, from the world's events and state (T13). */
  private readonly sound = new SoundDirector(this.audio);
  /** The farmer's voice clips of the current language (T14); `main.ts` loads them after the sounds are made. */
  readonly voice = new VoiceBank(this.audio, { base: import.meta.env.BASE_URL });
  /** What the farmer says when, from the world's events (T14). */
  private readonly speech = new VoiceDirector(this.audio, () => this.voice.loading);
  readonly version: string;
  readonly dev: boolean;
  hidden = false;
  /** Simulation ticks run so far (60 per second, PRD §7). */
  tick = 0;
  /** The input of the latest simulation tick. */
  lastInput: PlayerInput = { ...NO_INPUT };
  /** How many times each button action reached a simulation tick: a cheap diagnostic for the end-to-end tests. */
  readonly inputSeen = { pounce: 0, release: 0, sack: 0, back: 0, pause: 0, any: 0 };
  /** Tap-to-move on the iPad (§5, D8, task T09): steers the fox toward a tapped spot, hen or the gate. */
  readonly tapMove = new TapMove();
  /** World events since the renderer last took them (several ticks can run in one frame). */
  private pending: WorldEvent[] = [];
  private acc = 0;

  constructor(opts: { version: string; dev: boolean; seed?: number; level?: Level; getGamepads?: () => (Gamepad | null)[] }) {
    this.version = opts.version;
    this.dev = opts.dev;
    this.input = new InputManager({ getGamepads: opts.getGamepads });
    this.settings = store.loadSettings();
    if (opts.level && opts.level !== this.settings.level) { this.settings.level = opts.level; store.saveSettings(this.settings); }
    this.world = new World({ seed: opts.seed ?? (Date.now() >>> 0), level: this.settings.level, progress: store.loadProgress() });
    this.audio.setSettings(this.settings);
    // Chromium counts a controller press as a gesture only inside the game's own polling: unlock the sound there.
    this.input.onGesture = () => { void this.audio.resume(); };
  }

  /** Change the music, effects or voice volume (0–1) and save it (the settings screen comes with T15). */
  setVolumes(v: Partial<Pick<Settings, 'music' | 'sfx' | 'voice'>>) {
    Object.assign(this.settings, v);
    store.saveSettings(this.settings);
    this.audio.setSettings(this.settings);
  }

  /**
   * Load the farmer's clips for the language in the settings (`lang`: 'auto' | 'pl' | 'en', T15; auto or unset
   * follows the browser, D45). Call it at start and whenever the language setting changes; it does nothing when
   * the language stays the same. Never throws; without clips the farmer is just silent.
   */
  updateVoiceLanguage(): Promise<number> {
    return this.voice.setLanguage(resolveLang((this.settings as { lang?: unknown }).lang));
  }

  /** Change the counting level (§6) and save it. */
  setLevel(level: Level) {
    this.settings.level = level;
    store.saveSettings(this.settings);
    this.world.setLevel(level);
  }

  /**
   * The level-up suggestion (§6, D24) for the parent screen (task T15): raised after 3 exact first-try deliveries
   * in a row, saved with the progress. It never changes the level; `setLevel` or `dismissLevelUp` lowers it.
   */
  get levelUp(): boolean { return this.world.progress.levelUp; }

  /** The parent kept the level: lower the suggestion; a new run of exact first tries can raise it again. */
  dismissLevelUp() { this.world.clearLevelUp(); }

  /** Called every rendered frame with the elapsed time in ms. Runs fixed 60 Hz steps; returns how many. */
  frame(nowMs: number, deltaMs: number): number {
    this.input.poll(nowMs);
    if (this.hidden) return 0;
    this.acc += Math.min(deltaMs, MAX_FRAME_MS);
    const stepMs = 1000 / TICK_HZ;
    let steps = 0;
    while (this.acc >= stepMs) {
      this.acc -= stepMs;
      this.step(this.input.takePlayerInput());
      steps++;
    }
    return steps;
  }

  /**
   * A tap on the farm (task T09) at a ground point; `body` is the same tap lifted to the hens' feet. Starts a run to
   * the spot, a chase of the hen, or a walk to the gate, and lets the touch screen drive the fox. Returns the goal.
   */
  tapAt(ground: Vec, body: Vec = ground): TapGoal {
    const goal = pickTap(this.world, ground, body);
    this.tapMove.start(this.world, goal);
    this.input.touchTakeOver();
    return goal;
  }

  /** One simulation tick. */
  private step(raw: PlayerInput) {
    this.tick++;
    const input = this.tapMove.steer(this.world, raw);
    this.lastInput = input;
    for (const k of ['pounce', 'release', 'sack', 'back', 'pause', 'any'] as const) if (input[k]) this.inputSeen[k]++;
    this.world.tick(input);
    this.sound.step(this.world);
    this.speech.step(this.world);
    for (const e of this.world.events) {
      this.pending.push(e);
      if (e.type === 'catch') this.input.rumble('catch'); // soft rumble on a catch (§5)
    }
    if (this.pending.length > 1000) this.pending.splice(0, this.pending.length - 1000); // nobody is reading
    // Progress is saved as soon as it changes (§3.6.4): a task done, a new task, a new day.
    if (this.world.dirty) { store.saveProgress(this.world.progress); this.world.dirty = false; }
  }

  /** The world events of the ticks run since the last call, oldest first (for the renderer, sound and voice). */
  takeEvents(): WorldEvent[] {
    const e = this.pending;
    this.pending = [];
    return e;
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.audio.setHidden(hidden);
    if (hidden) this.input.clearPresses();
  }
}
