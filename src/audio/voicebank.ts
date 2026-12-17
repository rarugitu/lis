/**
 * The farmer's voice clips (task T14, PRD §7 voice clips, D44, D47): reads `assets/voice/manifest.json` (written by
 * `tools/voicegen/voicegen.py promote`) and loads the clips of one language into the audio engine under their line
 * ids. No manifest, a broken one, or a clip that won't load just means those lines stay silent: the game never
 * waits for the voice and never fails because of it.
 */
import { LANGS, type Lang } from '../app/lang.ts';
import { VOICE_IDS, type VoiceId } from './voice.ts';

export interface VoiceClip { file: string; text?: string; durationMs?: number; bytes?: number; engine?: string }

/** The parts of the manifest the game uses (the generator writes more: format, loudness, …). */
export interface VoiceManifest {
  version: number;
  lines: string[];
  clips: Partial<Record<Lang, Partial<Record<VoiceId, VoiceClip>>>>;
  credits: { engine: string; model: string; licence: string; url: string }[];
}

/** Where the manifest lives, under the site's base URL. */
export const VOICE_DIR = 'assets/voice/';

/** A clip path inside `assets/voice/`: `<lang>/<line id>.<ext>`, nothing that could leave the folder. */
const SAFE_FILE = /^[a-z]{2}\/[a-z0-9-]+\.(?:m4a|mp3|mp4|aac|ogg|wav)$/;

/** Check a manifest read from disk; null when it isn't one. Unknown lines and unsafe paths are left out. */
export function parseManifest(raw: unknown): VoiceManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!r.clips || typeof r.clips !== 'object') return null;
  const clips: VoiceManifest['clips'] = {};
  for (const lang of LANGS) {
    const src = (r.clips as Record<string, unknown>)[lang];
    if (!src || typeof src !== 'object') continue;
    const out: Partial<Record<VoiceId, VoiceClip>> = {};
    for (const id of VOICE_IDS) {
      const c = (src as Record<string, unknown>)[id] as Record<string, unknown> | undefined;
      if (c && typeof c === 'object' && typeof c.file === 'string' && SAFE_FILE.test(c.file)) {
        out[id] = { ...c, file: c.file } as VoiceClip;
      }
    }
    clips[lang] = out;
  }
  const lines = Array.isArray(r.lines) ? r.lines.filter((l): l is string => typeof l === 'string') : [];
  const credits = Array.isArray(r.credits) ? r.credits.filter((c) => c && typeof c === 'object') as VoiceManifest['credits'] : [];
  return { version: typeof r.version === 'number' ? r.version : 0, lines, clips, credits };
}

/** What the bank loads clips into: the audio engine, or a fake in tests. */
export interface VoiceSink {
  loadVoice(id: string, source: string | ArrayBuffer): Promise<boolean>;
  clearVoices(): void;
}

export interface VoiceBankOptions {
  /** The site's base URL (Vite's `BASE_URL`, `/` by default). */
  base?: string;
  fetch?: (url: string) => Promise<Response>;
}

export class VoiceBank {
  readonly #sink: VoiceSink;
  readonly #base: string;
  readonly #fetch: (url: string) => Promise<Response>;
  #manifest: Promise<VoiceManifest | null> | null = null;
  #lang: Lang | null = null;
  #gen = 0;
  #busy = 0;
  #chain: Promise<unknown> = Promise.resolve();
  /** Line ids loaded for the current language. */
  readonly loaded = new Set<VoiceId>();

  constructor(sink: VoiceSink, opts: VoiceBankOptions = {}) {
    this.#sink = sink;
    this.#base = opts.base ?? '/';
    this.#fetch = opts.fetch ?? ((url) => globalThis.fetch(url));
  }

  /** The language whose clips are loaded (or loading); null before the first `setLanguage`. */
  get lang(): Lang | null { return this.#lang; }

  /** The manifest or clips are still being fetched (the voice director keeps the task announcement meanwhile). */
  get loading(): boolean { return this.#busy > 0; }

  /** The manifest, fetched once; null when there is none or it is broken. */
  manifest(): Promise<VoiceManifest | null> {
    this.#manifest ??= (async () => {
      try {
        const res = await this.#fetch(`${this.#base}${VOICE_DIR}manifest.json`);
        if (!res.ok) return null;
        return parseManifest(await res.json());
      } catch { return null; }
    })();
    return this.#manifest;
  }

  /**
   * Load the clips of a language (and drop the other language's). Does nothing if that language is already
   * loaded or loading. Loads run one after another, so a clip of the old language never lands after the switch;
   * a language replaced before its turn is skipped. Resolves with how many clips loaded.
   */
  setLanguage(lang: Lang): Promise<number> {
    if (lang === this.#lang) return this.#chain.then(() => this.loaded.size);
    this.#lang = lang;
    const gen = ++this.#gen;
    this.#busy++;
    const job = this.#chain.then(() => this.#load(lang, gen)).finally(() => { this.#busy--; });
    this.#chain = job.catch(() => 0);
    return job;
  }

  async #load(lang: Lang, gen: number): Promise<number> {
    const m = await this.manifest();
    if (gen !== this.#gen) return 0; // another language was asked for meanwhile
    this.#sink.clearVoices();
    this.loaded.clear();
    const clips = m?.clips[lang];
    if (!clips) return 0;
    await Promise.all(Object.entries(clips).map(async ([id, clip]) => {
      const data = await this.#fetchClip(clip!.file);
      if (data && await this.#sink.loadVoice(id, data)) this.loaded.add(id as VoiceId);
    }));
    return this.loaded.size;
  }

  async #fetchClip(file: string): Promise<ArrayBuffer | null> {
    try {
      const res = await this.#fetch(`${this.#base}${VOICE_DIR}${file}`);
      return res.ok ? await res.arrayBuffer() : null;
    } catch { return null; }
  }
}
