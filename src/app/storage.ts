/**
 * Local storage only (PRD §7 "Save data", CLAUDE.md "Privacy"): settings and progress stay on the device.
 * Żaba's storage pattern: read with defaults, never throw (private mode, full storage).
 */
import { LEVELS, sanitizeProgress, type Level, type Progress } from '../sim/delivery.ts';

export interface Settings {
  /** Counting level (§6, D9). The parent corner (task T15) will change it; until then `?level=1|2|3`. */
  level: Level;
}

export const DEFAULT_SETTINGS: Settings = { level: 1 };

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
    const s = { ...DEFAULT_SETTINGS, ...(r && typeof r === 'object' ? r : {}) };
    if (!LEVELS.includes(s.level)) s.level = DEFAULT_SETTINGS.level;
    return s;
  },
  saveSettings(s: Settings) { write(KEY.settings, s); },
  /** Eggs and the day's progress (§3.6.4); a fresh start if nothing (valid) is saved. */
  loadProgress(): Progress { return sanitizeProgress(read(KEY.progress)); },
  saveProgress(p: Progress) { write(KEY.progress, p); },
};
