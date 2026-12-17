/**
 * What the farmer says when (task T14, PRD §6, §7 voice clips, D43, D46): turns the simulation's events into voice
 * lines. Runs after every simulation tick (App.step), next to the SoundDirector. It only reads the world.
 *
 * - `task` announces the task ("Pięć kur!"); the first task of a day is greeted first ("Dzień dobry, lisku!").
 * - Every `count` says its number the tick the hen lands on the board, extras too, and the open sack view counts
 *   aloud on levels 1 and 2 (D26). A number cuts off whatever is still being said, so the count stays in sync.
 * - The outcomes ("Dokładnie!", "Za dużo!", "Za mało!") and the evening's "Dobranoc, lisku!" after the egg count
 *   wait for the line being said to finish.
 * - Lines that can't play yet because the sound is still locked (no gesture yet), paused, or the clips are still
 *   loading are dropped, except the task announcement and its greeting: they wait and play as soon as they can,
 *   unless a newer line replaces them (D46).
 */
import type { WorldEvent } from '../sim/types.ts';

/** Every voice line id (tools/voicegen/lines.json, D43). */
export const VOICE_IDS = [
  'num-1', 'num-2', 'num-3', 'num-4', 'num-5', 'num-6', 'num-7', 'num-8', 'num-9', 'num-10', 'num-11', 'num-12',
  'task-3', 'task-4', 'task-5', 'task-6', 'task-7', 'task-8', 'task-9', 'task-10',
  'exactly', 'too-many', 'too-few', 'hello', 'goodbye',
] as const;
export type VoiceId = (typeof VOICE_IDS)[number];

const isVoiceId = (id: string): id is VoiceId => (VOICE_IDS as readonly string[]).includes(id);

/** What the voice director drives: the audio engine, or a fake in tests. */
export interface VoiceOut {
  playVoice(id: string, opts?: { volume?: number }): boolean;
  hasVoice(id: string): boolean;
  /** A voice line is playing right now. */
  readonly speaking: boolean;
}

/** The parts of the world the voice director reads (World satisfies it). */
export interface VoiceWorld {
  readonly events: readonly WorldEvent[];
  readonly progress: { readonly day: number; readonly tasksDone: number };
}

/**
 * How a line is said: `now` cuts off the line being said (the count), `next` waits for it to end, and `hold`
 * also waits for the sound to be unlocked and the clip loaded (the task announcement).
 */
export type VoiceMode = 'now' | 'next' | 'hold';
export interface VoiceLine { id: VoiceId; mode: VoiceMode }

/** The line for the number n (1–12), if there is one. */
export function numLine(n: number): VoiceId | null {
  const id = `num-${n}`;
  return isVoiceId(id) ? id : null;
}

/** The task announcement for n (3–10), if there is one. */
export function taskLine(n: number): VoiceId | null {
  const id = `task-${n}`;
  return isVoiceId(id) ? id : null;
}

/**
 * The lines one event says. `firstOfDay` is true for a `task` that starts a day (none of the day's tasks done and
 * not greeted yet today).
 */
export function voiceLines(e: WorldEvent, firstOfDay = false): VoiceLine[] {
  switch (e.type) {
    case 'task': {
      const out: VoiceLine[] = [];
      if (firstOfDay) out.push({ id: 'hello', mode: 'hold' });
      const t = taskLine(e.n);
      if (t) out.push({ id: t, mode: 'hold' });
      return out;
    }
    case 'count': { // the farmer's count and the sack view's (levels 1 and 2), extras included
      const id = numLine(e.n);
      return id ? [{ id, mode: 'now' }] : [];
    }
    case 'exactly': return [{ id: 'exactly', mode: 'next' }];
    case 'too-many': return [{ id: 'too-many', mode: 'next' }];
    case 'too-few': return [{ id: 'too-few', mode: 'next' }];
    case 'evening-total': return [{ id: 'goodbye', mode: 'next' }];
    default: return [];
  }
}

export class VoiceDirector {
  /** Lines waiting for the one being said to end (or, for `hold`, for the sound and the clip). */
  private queue: VoiceLine[] = [];
  /** The day already greeted. */
  private greetedDay = -1;
  private readonly out: VoiceOut;
  private readonly loading: () => boolean;

  /** `loading` tells whether clips may still arrive (the manifest or clips are being fetched). */
  constructor(out: VoiceOut, loading: () => boolean = () => false) {
    this.out = out;
    this.loading = loading;
  }

  /** Lines still waiting (for tests). */
  get waiting(): readonly VoiceId[] { return this.queue.map((l) => l.id); }

  /** After each simulation tick. */
  step(w: VoiceWorld) {
    let fresh: VoiceLine[] | null = null;
    for (const e of w.events) {
      let first = false;
      if (e.type === 'task' && w.progress.tasksDone === 0 && this.greetedDay !== w.progress.day) {
        first = true;
        this.greetedDay = w.progress.day;
      }
      for (const line of voiceLines(e, first)) {
        if (line.mode === 'now') {
          // The count: say it at once (it cuts off the line being said) and forget anything still waiting.
          fresh = [];
          this.queue = [];
          this.out.playVoice(line.id);
        } else {
          (fresh ??= []).push(line);
        }
      }
    }
    // Newer lines replace older ones still waiting: the farmer never catches up on stale lines.
    if (fresh) this.queue = fresh;
    this.pump();
  }

  /** Say the next waiting line once nothing else is being said. */
  private pump() {
    while (this.queue.length && !this.out.speaking) {
      const line = this.queue[0];
      if (this.out.playVoice(line.id)) { this.queue.shift(); return; }
      // A held line waits for the sound to unlock or its clip to arrive; a clip that will never come is skipped.
      if (line.mode === 'hold' && (this.out.hasVoice(line.id) || this.loading())) return;
      this.queue.shift(); // can't be said now: drop it
    }
  }
}
