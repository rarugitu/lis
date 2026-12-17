/**
 * Which sound plays when (task T13): turns the simulation's events and state into effects and music. Runs after
 * every simulation tick (App.step). It only reads the world; it never changes game rules.
 *
 * - Every `WorldEvent` has a sound (the evening's is its music). Hen sounds are panned and get quieter with distance
 *   from the fox, so a hen wandering in out of sight is only a faint cluck.
 * - Footsteps while the fox runs, on grass or on the path and yard (§3.2).
 * - A hen that starts to run away flutters; the sack clucks now and then while it holds hens (§3.4.2).
 * - Music: the farm theme by day, alternating with its variation at every finished task; the evening theme in the
 *   evening (D37).
 */
import type { FarmMap } from '../sim/map.ts';
import type { Fox, Hen, HenState, WorldEvent } from '../sim/types.ts';
import { countSfx, type MusicId, type SfxId } from './ids.ts';
import type { PlayOpts } from './engine.ts';
import { makeRng } from './synth/rng.ts';

/** What the director drives: the audio engine, or a fake in tests. */
export interface SoundOut {
  play(id: SfxId, opts?: PlayOpts): void;
  setMusic(id: MusicId | null, fadeMs?: number): void;
}

/** The parts of the world the director reads (World satisfies it). */
export interface SoundWorld {
  readonly events: readonly WorldEvent[];
  readonly fox: Pick<Fox, 'x' | 'y' | 'state' | 'sack'>;
  readonly hens: readonly Pick<Hen, 'id' | 'x' | 'y' | 'state'>[];
  readonly map: Pick<FarmMap, 'tiles' | 'cols' | 'rows'>;
  readonly evening: unknown;
  readonly delivery: unknown;
  readonly sackView: unknown;
}

/** Ticks between footsteps while running (a light trot, ~5 steps a second at 60 Hz). */
export const STEP_TICKS = 12;
/** The sack clucks every 4–9 s while it holds hens. */
const SACK_CLUCK_MIN = 4 * 60, SACK_CLUCK_MAX = 9 * 60;
/** At most one flutter this often (a flock scattering shouldn't roar). */
const FLUTTER_GAP = 15;
/** Crossfades (ms). */
const FADE_DAY = 3000, FADE_EVENING = 2500;

export class SoundDirector {
  private dayTheme: MusicId = 'mus-farm';
  private stepT = STEP_TICKS - 2;
  private stepFoot = 0;
  private sackCluckT = SACK_CLUCK_MIN;
  private flutterT = 0;
  private henStates = new Map<number, HenState>();
  private rng = makeRng(0x11ce);
  private readonly out: SoundOut;

  constructor(out: SoundOut) { this.out = out; }

  /** The music the scene wants right now. */
  music(w: SoundWorld): MusicId {
    return w.evening ? 'mus-evening' : this.dayTheme;
  }

  /** After each simulation tick. */
  step(w: SoundWorld) {
    for (const e of w.events) this.onEvent(e, w);
    this.out.setMusic(this.music(w), w.evening ? FADE_EVENING : FADE_DAY);
    if (w.sackView || w.evening) return; // the world stands still
    this.footsteps(w);
    this.flutters(w);
    this.sackClucks(w);
  }

  private onEvent(e: WorldEvent, w: SoundWorld) {
    const play = (id: SfxId, opts?: PlayOpts) => this.out.play(id, opts);
    switch (e.type) {
      case 'pounce': play('sfx-pounce'); break;
      case 'land': play('sfx-land'); break;
      case 'miss': play('sfx-shake'); break;
      case 'alert': { const h = w.hens.find((q) => q.id === e.henId); play('sfx-alert', h ? this.at(w, h.x, h.y) : {}); break; }
      case 'hide': play('sfx-rustle', this.at(w, e.x, e.y)); break;
      case 'hen-enter': {
        const h = w.hens.find((q) => q.id === e.henId);
        const s = h ? this.at(w, h.x, h.y) : { pan: 0, volume: 0.25 };
        play('sfx-cluck', { ...s, volume: s.volume * 0.6 });
        break;
      }
      case 'catch': play('sfx-catch', this.at(w, e.x, e.y)); break;
      case 'sack-full': play('sfx-sack-full', this.at(w, e.x, e.y)); break;
      case 'release': play('sfx-release', this.at(w, e.x, e.y)); break;
      case 'sack-open': play('sfx-sack-open'); break;
      case 'sack-close': play('sfx-sack-close'); break;
      case 'task': play('sfx-task'); break;
      case 'give': play('sfx-give'); break;
      case 'count': play(countSfx(e.n)); break;
      case 'exactly': play('sfx-exactly'); break;
      case 'too-many': play('sfx-too-many'); break;
      case 'too-few': play('sfx-too-few'); break;
      case 'sack-back': play('sfx-sack-back'); break;
      case 'egg':
      case 'golden-egg':
        play(e.type === 'egg' ? 'sfx-egg' : 'sfx-golden-egg');
        // A task is done: the next one gets the other version of the farm theme (D37).
        this.dayTheme = this.dayTheme === 'mus-farm' ? 'mus-farm-b' : 'mus-farm';
        break;
      case 'evening': break; // its sound is the evening theme (step() crossfades to it)
      case 'evening-egg':
        play(countSfx(e.n), { volume: 0.9 });
        if (e.golden) play('sfx-sparkle');
        break;
      case 'evening-total': play('sfx-evening-total'); break;
      case 'level-up': break; // a flag for the parent screen (D24), not something the child hears
      case 'day':
        play('sfx-day');
        this.dayTheme = 'mus-farm';
        break;
      default: {
        const never: never = e; // a new event type needs a sound
        void never;
      }
    }
  }

  /** Pan and volume for a sound at a ground position: left/right on the screen, quieter far from the fox. */
  at(w: SoundWorld, x: number, y: number): { pan: number; volume: number } {
    const { fox } = w;
    // The isometric screen's x grows with (x − y) on the ground.
    const pan = Math.max(-0.7, Math.min(0.7, ((x - y) - (fox.x - fox.y)) / 14));
    const dist = Math.hypot(x - fox.x, y - fox.y);
    const volume = Math.max(0.25, Math.min(1, 1.15 - dist / 18));
    return { pan, volume };
  }

  private footsteps(w: SoundWorld) {
    const { fox } = w;
    if (fox.state !== 'run') { this.stepT = STEP_TICKS - 2; return; } // the first step comes right away
    if (++this.stepT < STEP_TICKS) return;
    this.stepT = 0;
    const row = w.map.tiles[Math.floor(fox.y)];
    const ground = row?.[Math.floor(fox.x)]?.ground ?? 'grass';
    // Grass, wheat and bushes rustle; the path and the yard are packed earth.
    const id: SfxId = ground === 'path' || ground === 'yard' ? 'sfx-step-path' : 'sfx-step-grass';
    this.stepFoot ^= 1;
    this.out.play(id, { volume: this.stepFoot ? 1 : 0.85, pan: this.stepFoot ? 0.08 : -0.08 });
  }

  private flutters(w: SoundWorld) {
    if (this.flutterT > 0) this.flutterT--;
    const seen = new Set<number>();
    for (const h of w.hens) {
      seen.add(h.id);
      const was = this.henStates.get(h.id);
      if (h.state === 'flee' && was !== undefined && was !== 'flee' && this.flutterT === 0) {
        this.out.play('sfx-flutter', this.at(w, h.x, h.y));
        this.flutterT = FLUTTER_GAP;
      }
      this.henStates.set(h.id, h.state);
    }
    for (const id of this.henStates.keys()) if (!seen.has(id)) this.henStates.delete(id);
  }

  private sackClucks(w: SoundWorld) {
    if (w.fox.sack <= 0 || w.delivery) { this.sackCluckT = SACK_CLUCK_MIN; return; }
    if (--this.sackCluckT > 0) return;
    this.sackCluckT = SACK_CLUCK_MIN + Math.floor(this.rng() * (SACK_CLUCK_MAX - SACK_CLUCK_MIN));
    this.out.play('sfx-cluck', { volume: 0.5, rate: 1.05 + this.rng() * 0.15 });
  }
}
