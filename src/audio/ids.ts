/**
 * Every sound ID in Lis (task T13, PRD §6 feedback rules, §7 "Art and sound"). Shared by the generator
 * (`src/audio/sfx.ts`, `src/audio/music/`), the engine, the preview page and the tests. Everything is synthesized by
 * Lis's own code and CC0: there are no audio files behind these IDs.
 */

/** The farmer's count goes up to the sack's capacity (12, §3.4.2): one rising tick per counted hen. */
export const COUNT_MAX = 12;

export const MUSIC_IDS = [
  /** Daytime farm theme (~2:30 loop). */
  'mus-farm',
  /** Its variation (~1:30 loop), alternated with the main theme task by task (D37). */
  'mus-farm-b',
  /** Calm evening theme while the fox and the farmer count the day's eggs (§3.6.3). */
  'mus-evening',
] as const;

export const SFX_IDS = [
  // ---- the fox (§3.2)
  'sfx-pounce', 'sfx-land', 'sfx-shake', 'sfx-step-grass', 'sfx-step-path',
  // ---- hens (§3.3)
  'sfx-cluck', 'sfx-alert', 'sfx-flutter', 'sfx-rustle',
  // ---- the sack (§3.4)
  'sfx-catch', 'sfx-sack-full', 'sfx-release', 'sfx-sack-open', 'sfx-sack-close',
  // ---- the farmer, the count and the rewards (§3.1, §3.5, §3.6)
  'sfx-task', 'sfx-give',
  'sfx-count-1', 'sfx-count-2', 'sfx-count-3', 'sfx-count-4', 'sfx-count-5', 'sfx-count-6',
  'sfx-count-7', 'sfx-count-8', 'sfx-count-9', 'sfx-count-10', 'sfx-count-11', 'sfx-count-12',
  'sfx-exactly', 'sfx-too-many', 'sfx-too-few', 'sfx-sack-back',
  'sfx-egg', 'sfx-golden-egg', 'sfx-sparkle', 'sfx-evening-total', 'sfx-day',
  // ---- menus (T15)
  'ui-move', 'ui-confirm', 'ui-back', 'ui-pause', 'ui-resume',
] as const;

export type SfxId = (typeof SFX_IDS)[number];
export type MusicId = (typeof MUSIC_IDS)[number];

/** The count tick for hen number `n` (clamped to 1–12): its pitch rises with the number. */
export const countSfx = (n: number): SfxId => `sfx-count-${Math.min(COUNT_MAX, Math.max(1, Math.round(n)))}` as SfxId;
