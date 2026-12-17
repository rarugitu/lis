/**
 * Local storage only (PRD §7 "Save data", CLAUDE.md "Privacy"): settings and progress stay on the device.
 * Żaba's storage pattern: read with defaults, never throw (private mode, full storage).
 */
import { LEVELS, sanitizeProgress, type Level, type Progress } from '../sim/delivery.ts';

/** The parent's language choice (task T15): follow the browser, or always Polish or English. */
export type Lang = 'auto' | 'pl' | 'en';
export const LANGS: readonly Lang[] = ['auto', 'pl', 'en'];

export interface Settings {
  /** Counting level (§6, D9), changed in the settings (task T15); `?level=1|2|3` still sets it for development. */
  level: Level;
  /** Volumes 0–1 for music, sound effects and the farmer's voice (T13, D39). */
  music: number;
  sfx: number;
  voice: number;
  /** Language of the parent screens and the farmer's voice (task T15). */
  lang: Lang;
  /** Soft rumble on a catch (§5). */
  rumble: boolean;
  /** Fewer moving things in the menus (task T15, D63); on by default when the system asks for it. */
  reduceMotion: boolean;
}

export const DEFAULT_SETTINGS: Settings = { level: 1, music: 0.5, sfx: 0.8, voice: 1, lang: 'auto', rumble: true, reduceMotion: false };

/** The system's "reduce motion" preference, the default for the setting. */
const systemReducedMotion = () => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

const volume = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** The local storage keys. */
export const KEY = { settings: 'lis.settings', progress: 'lis.progress' } as const;

function read(key: string): unknown {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function write(key: string, value: unknown) {
  try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* private mode / quota: ignore */ }
}

export const store = {
  loadSettings(): Settings {
    const r = read(KEY.settings) as Partial<Settings> | null;
    const s = { ...DEFAULT_SETTINGS, reduceMotion: systemReducedMotion(), ...(r && typeof r === 'object' ? r : {}) };
    if (!LEVELS.includes(s.level)) s.level = DEFAULT_SETTINGS.level;
    for (const k of ['music', 'sfx', 'voice'] as const) s[k] = volume(s[k], DEFAULT_SETTINGS[k]);
    if (!LANGS.includes(s.lang)) s.lang = DEFAULT_SETTINGS.lang;
    for (const k of ['rumble', 'reduceMotion'] as const) if (typeof s[k] !== 'boolean') s[k] = DEFAULT_SETTINGS[k];
    return s;
  },
  saveSettings(s: Settings) { write(KEY.settings, s); },
  /** Eggs and the day's progress (§3.6.4); a fresh start if nothing (valid) is saved. */
  loadProgress(): Progress { return sanitizeProgress(read(KEY.progress)); },
  saveProgress(p: Progress) { write(KEY.progress, p); },
};

/** The parts of `navigator.storage` that `requestPersistence` uses (a fake in tests). */
export interface PersistApi { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> }

/**
 * Ask the browser to keep Lis's data (task T16, D65): the eggs and settings in local storage and the offline game in
 * the service worker's cache, so Safari's clean-up of little-used sites doesn't take them. Asked once per launch,
 * only when not granted yet. Chrome, Edge and Safari decide by themselves without asking anyone; Firefox may ask the
 * grown-up once. Resolves to whether the data is kept; never throws.
 */
export async function requestPersistence(api: PersistApi | undefined = globalThis.navigator?.storage): Promise<boolean> {
  try {
    if (!api?.persist) return false;
    if (await api.persisted?.()) return true;
    return await api.persist();
  } catch { return false; }
}
