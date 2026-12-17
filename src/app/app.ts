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
import { requestPersistence, store, type Settings } from './storage.ts';
import { pickTap, TapMove, type TapGoal } from '../sim/tapmove.ts';
import type { Vec } from '../sim/geom.ts';
import { AudioEngine } from '../audio/engine.ts';
import { SoundDirector } from '../audio/director.ts';
import { VoiceDirector } from '../audio/voice.ts';
import { VoiceBank } from '../audio/voicebank.ts';
import { resolveLang } from './lang.ts';
import { I18n, type LangCode } from './i18n.ts';
import type { Screen } from './screens.ts';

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
  /** Parent-facing text in the chosen language (task T15). */
  readonly i18n = new I18n();
  /**
   * The screen that is up (task T15): the title first, then play; the menus freeze the world (D60).
   * The menus themselves are drawn and driven by src/render/ui.ts.
   */
  screen: Screen = 'title';
  hidden = false;
  /** Simulation ticks run so far (60 per second, PRD §7). */
  tick = 0;
  /** The input of the latest simulation tick. */
  lastInput: PlayerInput = { ...NO_INPUT };
  /** How many times each button action reached a simulation tick: a cheap diagnostic for the end-to-end tests. */
  readonly inputSeen = { pounce: 0, release: 0, sack: 0, back: 0, pause: 0, any: 0 };
  /** Tap-to-move on the iPad (§5, D8, task T09): steers the fox toward a tapped spot, hen or the gate. */
  readonly tapMove = new TapMove();
  /** Does the browser keep Lis's data for good (task T16, D65)? null until it has answered. */
  persisted: boolean | null = null;
  /** World events since the renderer last took them (several ticks can run in one frame). */
  private pending: WorldEvent[] = [];
  private acc = 0;

  constructor(opts: { version: string; dev: boolean; seed?: number; level?: Level; getGamepads?: () => (Gamepad | null)[]; title?: boolean }) {
    this.version = opts.version;
    this.dev = opts.dev;
    this.input = new InputManager({ getGamepads: opts.getGamepads });
    this.settings = store.loadSettings();
    if (opts.level && opts.level !== this.settings.level) { this.settings.level = opts.level; store.saveSettings(this.settings); }
    this.world = new World({ seed: opts.seed ?? (Date.now() >>> 0), level: this.settings.level, progress: store.loadProgress() });
    this.audio.setSettings(this.settings);
    this.i18n.set(this.settings.lang);
    this.input.rumbleEnabled = this.settings.rumble;
    if (opts.title === false) this.screen = 'play';
    // Chromium counts a controller press as a gesture only inside the game's own polling: unlock the sound there.
    this.input.onGesture = () => { void this.audio.resume(); };
    // Keep the eggs and the offline game safe from the browser's clean-up (§7, task T16, D65).
    if (!opts.dev) void requestPersistence().then((p) => { this.persisted = p; });
  }

  /** Change the music, effects or voice volume (0–1) and save it. */
  setVolumes(v: Partial<Pick<Settings, 'music' | 'sfx' | 'voice'>>) { this.updateSettings(v); }

  /** Change settings (task T15): saved at once and applied at once. The level goes through `setLevel`. */
  updateSettings(patch: Partial<Omit<Settings, 'level'>>) {
    Object.assign(this.settings, patch);
    store.saveSettings(this.settings);
    this.audio.setSettings(this.settings);
    this.i18n.set(this.settings.lang);
    this.input.rumbleEnabled = this.settings.rumble;
    // The farmer's voice follows the language (voice playback, T14): reloads its clips when the language changed.
    if ('lang' in patch) void this.updateVoiceLanguage();
  }

  /** The language of the parent screens and the farmer's voice: the setting, or the browser's (task T15). */
  get lang(): LangCode { return this.i18n.lang; }

  /** The title's "any button": the game starts (task T15). The sound unlocks on the same gesture. */
  start() {
    if (this.screen !== 'title') return;
    this.screen = 'play';
    this.input.clearPresses();
    void this.audio.resume();
    this.audio.play('ui-confirm');
  }

  /** Pause (Options, Esc, the pause icon): the world stops ticking and the game's sounds go quiet (D60). */
  openPause() {
    if (this.screen !== 'play') return;
    this.screen = 'pause';
    this.audio.setPaused(true);
    this.audio.play('ui-pause');
    this.input.clearPresses();
    this.input.touch.clear();
  }

  /** Back to the game from any menu screen. */
  resume() {
    if (this.screen === 'play' || this.screen === 'title') return;
    this.screen = 'play';
    this.audio.setPaused(false);
    this.audio.play('ui-resume');
    this.input.clearPresses();
    this.input.touch.clear();
  }

  /** Reset progress (settings, after a confirm): eggs, days and the task start over; the settings stay (T15). */
  resetProgress() {
    this.world.resetProgress();
    store.saveProgress(this.world.progress);
    this.world.dirty = false;
  }

  /**
   * Load the farmer's clips for the language in the settings (`lang`: 'auto' | 'pl' | 'en', T15; auto or unset
   * follows the browser, D45). Call it at start and whenever the language setting changes; it does nothing when
   * the language stays the same. Never throws; without clips the farmer is just silent.
   */
  updateVoiceLanguage(): Promise<number> {
    return this.voice.setLanguage(resolveLang(this.settings.lang));
  }

  /** Change the counting level (§6) and save it. */
  setLevel(level: Level) {
    if (level === this.settings.level && level === this.world.level) return;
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
    // Keep the screen on during play (§7); the menus and the title let it sleep.
    this.platform.setKeepAwake(this.screen === 'play' && !this.hidden);
    // Only play runs the world: the title and the menus freeze it (D60).
    if (this.hidden || this.screen !== 'play') return 0;
    this.acc += Math.min(deltaMs, MAX_FRAME_MS);
    const stepMs = 1000 / TICK_HZ;
    let steps = 0;
    while (this.acc >= stepMs && this.screen === 'play') {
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
    // Options, Esc or the pause icon: the menu opens and this tick never reaches the world (T15).
    if (input.pause) { this.acc = 0; this.openPause(); return; }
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
    // Coming back to the game finds it paused, so nobody is surprised by a running fox (D60).
    if (hidden) this.openPause();
  }
}
