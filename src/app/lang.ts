/**
 * The game's language for the farmer's voice (task T14) and, later, the parent screens (T15): Polish or English
 * (PRD §6, D2). The parent's setting wins; "auto" (or no setting yet) follows the browser: Polish for a Polish
 * browser, English for everything else (D45).
 */

export const LANGS = ['pl', 'en'] as const;
export type Lang = (typeof LANGS)[number];
/** The parent's choice in the settings (T15): a language, or follow the browser. */
export type LangSetting = 'auto' | Lang;

/** The browser's preferred languages, most preferred first (empty outside a browser). */
export function browserLanguages(): readonly string[] {
  const nav = globalThis.navigator as Navigator | undefined;
  if (!nav) return [];
  if (nav.languages?.length) return nav.languages;
  return nav.language ? [nav.language] : [];
}

/** The browser's first preferred language decides: Polish (`pl`, `pl-PL`, …) → pl, anything else → en. */
export function browserLang(langs: readonly string[] = browserLanguages()): Lang {
  return /^pl(?:[-_]|$)/i.test(langs[0] ?? '') ? 'pl' : 'en';
}

/** The language to use: the setting when it names one, else the browser's. Never throws on odd saved values. */
export function resolveLang(setting: unknown, langs: readonly string[] = browserLanguages()): Lang {
  return setting === 'pl' || setting === 'en' ? setting : browserLang(langs);
}
