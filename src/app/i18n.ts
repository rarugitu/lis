/**
 * Parent-facing text in Polish and English (task T15, CLAUDE.md "Kids never read"). Ported from Żaba's i18n.ts.
 * Only the menus' short labels and the parent corner's pages are text; everything during play is pictures, digits and
 * dots. Nothing here is a link: the address is plain text and nothing leaves the game (T15).
 */
import type { Lang } from './storage.ts';

export type LangCode = 'pl' | 'en';

/** The language to show: the parent's choice, or Polish when the browser's first language is Polish (T15). */
export function resolveLang(pref: Lang, navLangs: readonly string[] = browserLangs()): LangCode {
  if (pref === 'pl' || pref === 'en') return pref;
  return (navLangs[0] ?? 'en').toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

function browserLangs(): readonly string[] {
  const nav = globalThis.navigator;
  return nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
}

const en = {
  'pause.resume': 'Play',
  'pause.controls': 'Controls',
  'pause.settings': 'Settings (grown-ups)',
  'pause.parent': 'Parent corner (grown-ups)',
  'gate.title': 'For grown-ups',
  'gate.hold': 'Hold for 3 seconds to go on.',
  'gate.touch': 'Keep a finger on the circle for 3 seconds.',
  'settings.title': 'Settings',
  'settings.level': 'Counting level',
  'settings.levelUp': 'Ready for level {n}: 3 right first tries in a row',
  'settings.levelUpTake': 'Move up to level {n}',
  'settings.levelUpKeep': 'Stay on level {n}',
  'settings.levelNext': 'Level {n} starts with the next task',
  'settings.language': 'Language',
  'settings.music': 'Music',
  'settings.sfx': 'Sound effects',
  'settings.voice': 'Farmer\'s voice',
  'settings.rumble': 'Rumble',
  'settings.motion': 'Reduce motion',
  'settings.fullscreen': 'Full screen',
  'settings.reset': 'Reset progress',
  'level.1': 'Show me',
  'level.2': 'Count with me',
  'level.3': 'On my own',
  'value.on': 'On',
  'value.off': 'Off',
  'value.auto': 'Automatic',
  'value.pl': 'Polski',
  'value.en': 'English',
  'reset.question': 'Erase all eggs and start again from day 1?',
  'reset.note': 'The settings stay as they are.',
  'reset.no': 'No, keep them',
  'reset.yes': 'Yes, erase',
  'reset.done': 'Progress erased',
  'controls.title': 'Controls',
  'controls.controller': 'Controller',
  'controls.keyboard': 'Keyboard',
  'controls.touch': 'Touch',
  'action.move': 'Move',
  'action.pounce': 'Pounce, give',
  'action.release': 'Release a hen',
  'action.sack': 'Look in the sack',
  'action.pause': 'Pause',
  'action.back': 'Back in menus',
  'key.space': 'Space',
  'parent.title': 'Parent corner',
  'parent.connect': 'Connecting a DualSense',
  'parent.install': 'Installing the game',
  'parent.installNow': 'Install the game now',
  'parent.trouble': 'Troubleshooting',
  'parent.levels': 'The counting levels',
  'parent.credits': 'Credits and licences',
  'parent.about': 'About',
  'hint.back': 'Back',
};

type Dict = typeof en;
export type TextKey = keyof Dict;

const pl: Dict = {
  'pause.resume': 'Graj dalej',
  'pause.controls': 'Sterowanie',
  'pause.settings': 'Ustawienia (dla dorosłych)',
  'pause.parent': 'Kącik rodzica (dla dorosłych)',
  'gate.title': 'Dla dorosłych',
  'gate.hold': 'Przytrzymaj przez 3 sekundy, aby przejść dalej.',
  'gate.touch': 'Przytrzymaj palec na kółku przez 3 sekundy.',
  'settings.title': 'Ustawienia',
  'settings.level': 'Poziom liczenia',
  'settings.levelUp': 'Gotowe na poziom {n}: 3 dobre dostawy z rzędu',
  'settings.levelUpTake': 'Przejdź na poziom {n}',
  'settings.levelUpKeep': 'Zostań na poziomie {n}',
  'settings.levelNext': 'Poziom {n} zacznie się od następnego zadania',
  'settings.language': 'Język',
  'settings.music': 'Muzyka',
  'settings.sfx': 'Efekty dźwiękowe',
  'settings.voice': 'Głos rolnika',
  'settings.rumble': 'Wibracje',
  'settings.motion': 'Mniej ruchu',
  'settings.fullscreen': 'Pełny ekran',
  'settings.reset': 'Wyzeruj postępy',
  'level.1': 'Pokaż mi',
  'level.2': 'Policz ze mną',
  'level.3': 'Samodzielnie',
  'value.on': 'Wł.',
  'value.off': 'Wył.',
  'value.auto': 'Automatycznie',
  'value.pl': 'Polski',
  'value.en': 'English',
  'reset.question': 'Usunąć wszystkie jajka i zacząć od dnia 1?',
  'reset.note': 'Ustawienia zostaną bez zmian.',
  'reset.no': 'Nie, zostaw',
  'reset.yes': 'Tak, usuń',
  'reset.done': 'Postępy usunięte',
  'controls.title': 'Sterowanie',
  'controls.controller': 'Kontroler',
  'controls.keyboard': 'Klawiatura',
  'controls.touch': 'Dotyk',
  'action.move': 'Ruch',
  'action.pounce': 'Skok, oddaj',
  'action.release': 'Wypuść kurę',
  'action.sack': 'Zajrzyj do worka',
  'action.pause': 'Pauza',
  'action.back': 'Wstecz w menu',
  'key.space': 'Spacja',
  'parent.title': 'Kącik rodzica',
  'parent.connect': 'Podłączanie DualSense',
  'parent.install': 'Instalowanie gry',
  'parent.installNow': 'Zainstaluj grę teraz',
  'parent.trouble': 'Rozwiązywanie problemów',
  'parent.levels': 'Poziomy liczenia',
  'parent.credits': 'Autorzy i licencje',
  'parent.about': 'O grze',
  'hint.back': 'Wstecz',
};

export const DICTS: Record<LangCode, Dict> = { en, pl };

/** The AI credit (T15): Żaba's wording, adapted to include the voice. Exact text. */
export const AI_CREDIT = {
  en: 'Art, sound and voice are generated by code written with Claude (Anthropic).',
  pl: 'Grafika, dźwięk i głos są generowane przez kod napisany z pomocą AI (Claude, Anthropic).',
} as const;

/** The game's address, shown as plain text (D12); there are no links in the game. */
export const ADDRESS = 'lis.pieszy.dev';

/** One speech engine as `public/assets/voice/manifest.json` credits it (T14, D44). */
export interface VoiceCredit { engine: string; model?: string; licence: string }

export type PageKey = 'connect' | 'install' | 'trouble' | 'levels' | 'credits' | 'about';
export const PAGE_KEYS: readonly PageKey[] = ['connect', 'install', 'trouble', 'levels', 'credits', 'about'];
export const PAGE_TITLE: Record<PageKey, TextKey> = {
  connect: 'parent.connect', install: 'parent.install', trouble: 'parent.trouble', levels: 'parent.levels', credits: 'parent.credits', about: 'parent.about',
};

/** The speech engines named in the credits: the voice manifest's, or the PRD's choice before any clip exists (D14). */
function voiceEngines(credits: readonly VoiceCredit[], lang: LangCode): string {
  if (credits.length) return credits.map((c) => `${c.engine} (${c.licence})`).join(lang === 'pl' ? ' i ' : ' and ');
  return lang === 'pl'
    ? 'otwarty silnik mowy: VoxCPM2 (Apache-2.0) albo Chatterbox Multilingual (MIT)'
    : 'an open-source speech engine: VoxCPM2 (Apache-2.0) or Chatterbox Multilingual (MIT)';
}

/**
 * The parent corner's pages (T15): plain text, wrapped by the renderer; a blank line starts a paragraph.
 * `voice` is the credits list from the voice manifest, empty until the clips exist.
 */
export function pages(lang: LangCode, version: string, voice: readonly VoiceCredit[] = []): Record<PageKey, string> {
  const engines = voiceEngines(voice, lang);
  if (lang === 'pl') return {
    connect: [
      'Kontroler paruje się raz, w ustawieniach Bluetooth systemu, a nie w grze. Potem wystarczy nacisnąć na nim dowolny przycisk, gdy gra jest otwarta.',
      '',
      'Tryb parowania: przytrzymaj jednocześnie przycisk Create (na lewo od panelu dotykowego) i przycisk PS, aż listwa świetlna zacznie szybko migać.',
      '',
      'Mac: Ustawienia systemowe → Bluetooth, potem połącz „DualSense Wireless Controller”. Działa też kabel USB-C.',
      '',
      'iPad: Ustawienia → Bluetooth, potem stuknij „DualSense Wireless Controller” w sekcji Inne urządzenia. Potrzebny jest iPadOS 14.5 lub nowszy.',
      '',
      'Po sparowaniu z Makiem albo iPadem konsola PS5 odzyska kontroler dopiero po jednorazowym podłączeniu go kablem.',
      '',
      'Przeglądarka pokazuje kontroler grze dopiero po naciśnięciu przycisku. Liskiem steruje ten kontroler (albo klawiatura), na którym ostatnio coś naciśnięto.',
    ].join('\n'),
    install: [
      'Gra działa w zwykłej karcie przeglądarki. Zainstalowana otwiera się jak aplikacja, wypełnia cały ekran i działa bez internetu.',
      '',
      'Safari na iPadzie: stuknij przycisk Udostępnij → Do ekranu początkowego, a potem otwieraj grę z jej ikony.',
      '',
      'Safari na Macu (macOS Sonoma lub nowszy): menu Plik → Dodaj do Docka.',
      '',
      'Chrome i Edge: użyj opcji „Zainstaluj grę teraz” w Kąciku rodzica (gdy przeglądarka na to pozwala) albo ikony instalacji na pasku adresu.',
      '',
      'Po pierwszej wizycie wszystko zostaje zapisane na tym urządzeniu i gra działa bez internetu. Aktualizacje pobierają się same i działają od następnego uruchomienia.',
      '',
      'Safari może usunąć dane stron, których nie otwierano przez kilka tygodni. Zainstalowana gra lepiej chroni zebrane jajka.',
    ].join('\n'),
    trouble: [
      'Kontroler nie reaguje: naciśnij na nim dowolny przycisk przy otwartej grze i sprawdź, czy okno gry jest na wierzchu. Na iPadzie sprawdź w Ustawienia → Bluetooth, czy kontroler jest połączony.',
      '',
      'Przycisk PS otwiera Launchpad albo inną aplikację: na Macu wyłącz to w Ustawienia systemowe → Kontrolery gier, na iPadzie w Ustawienia → Ogólne → Kontroler gier.',
      '',
      'Nie ma dźwięku: przeglądarki włączają dźwięk dopiero po stuknięciu, kliknięciu albo naciśnięciu klawisza. Sprawdź głośności w Ustawieniach gry, głośność urządzenia i, na iPadzie, tryb cichy.',
      '',
      'Ekran gaśnie: podczas gry Lis prosi system, by nie wygaszał ekranu. Jeśli ekran i tak ciemnieje, sprawdź Automatyczną blokadę (iPad) albo ustawienia energii.',
      '',
      'Zniknęły jajka: Safari może usunąć dane stron, których dawno nie otwierano. Zainstaluj grę, aby je zachować.',
      '',
      'Przyciski na ekranie: pokazują się na tabletach. Gdy dziecko gra kontrolerem albo klawiaturą, bledną, ale zostają.',
    ].join('\n'),
    levels: [
      'Poziom liczenia decyduje, jak bardzo gra pomaga. Wybierz go w Ustawieniach; obowiązuje od następnego zadania.',
      '',
      '1 Pokaż mi (3–5 kur): zadanie to cyfra, kropki i głos rolnika. Mała ramka dziesiątkowa w rogu ekranu zapełnia się z każdą złapaną kurą. Po złej dostawie widać dokładną różnicę w kurach.',
      '',
      '2 Policz ze mną (3–8 kur): cyfra, kropki i głos, ale bez licznika podczas łapania. Zajrzenie do worka ustawia kury w ramce i liczy je na głos. Po złej dostawie widać różnicę.',
      '',
      '3 Samodzielnie (3–10 kur): tylko cyfra i głos. W worku kury są pomieszane, a po złej dostawie widać tylko „za dużo” albo „za mało”.',
      '',
      'Worek mieści 12 kur na każdym poziomie, więc zawsze można złapać za dużo: wygrywa liczenie.',
      '',
      'Po 3 dostawach z rzędu, dobrych za pierwszym razem, Ustawienia podpowiedzą następny poziom. Poziom nigdy nie zmienia się sam.',
    ].join('\n'),
    credits: [
      'Lis: gra w liczenie o lisku, który pomaga rolnikowi łapać uciekające kury. Dla dzieci w wieku około 4–7 lat.',
      '',
      AI_CREDIT.pl,
      '',
      'Kod: licencja MIT. Grafika, muzyka, efekty dźwiękowe i głos rolnika: CC0 (domena publiczna).',
      '',
      'Silnik gry: Phaser 4 (licencja MIT).',
      '',
      `Głos rolnika: ${engines}. Głos zaprojektowano z opisu słownego; nie nagrano ani nie skopiowano głosu żadnej prawdziwej osoby.`,
      '',
      'Prywatność: gra niczego nie zbiera. Bez kont, reklam, śledzenia i ciasteczek. Jajka i ustawienia zostają na tym urządzeniu.',
    ].join('\n'),
    about: [
      `Lis, wersja ${version}`,
      '',
      `Adres: ${ADDRESS} (wpisz go w przeglądarce; w grze nie ma linków)`,
      '',
      AI_CREDIT.pl,
    ].join('\n'),
  };
  return {
    connect: [
      'Pair the controller once, in the system\'s Bluetooth settings, not in the game. After that, just press any button on it while the game is open.',
      '',
      'Pairing mode: hold the Create button (left of the touch pad) and the PS button together until the light bar flashes quickly.',
      '',
      'Mac: System Settings → Bluetooth, then connect "DualSense Wireless Controller". A USB-C cable works too.',
      '',
      'iPad: Settings → Bluetooth, then tap "DualSense Wireless Controller" under Other Devices. It needs iPadOS 14.5 or newer.',
      '',
      'After pairing with a Mac or an iPad, a PS5 gets the controller back only once it is plugged in by cable.',
      '',
      'The browser shows a controller to the game only after a button press. The fox follows whichever controller (or the keyboard) pressed something last.',
    ].join('\n'),
    install: [
      'The game works in a normal browser tab. Installed, it opens like an app, fills the screen and works without the internet.',
      '',
      'Safari on an iPad: tap the Share button → Add to Home Screen, then open the game from its icon.',
      '',
      'Safari on a Mac (macOS Sonoma or newer): File menu → Add to Dock.',
      '',
      'Chrome and Edge: use "Install the game now" in the Parent corner (when the browser offers it), or the install icon in the address bar.',
      '',
      'After the first visit everything is saved on this device and the game plays without the internet. Updates download by themselves and apply the next time the game starts.',
      '',
      'Safari may delete the data of websites that haven\'t been opened for a few weeks. An installed game keeps the eggs safer.',
    ].join('\n'),
    trouble: [
      'The controller does nothing: press any button on it with the game open, and make sure the game\'s window is in front. On an iPad, check in Settings → Bluetooth that the controller is connected.',
      '',
      'The PS button opens Launchpad or another app: on a Mac, turn that off in System Settings → Game Controllers; on an iPad, in Settings → General → Game Controller.',
      '',
      'No sound: browsers allow sound only after a tap, a click or a key press. Check the volumes in the game\'s Settings, the device\'s volume and, on an iPad, silent mode.',
      '',
      'The screen goes dark: during play Lis asks the system to keep the screen on. If it still dims, check Auto-Lock (iPad) or the energy settings.',
      '',
      'The eggs are gone: Safari may delete the data of websites that haven\'t been opened for a long time. Install the game to keep them.',
      '',
      'The on-screen buttons: they show on tablets. While a child plays with a controller or the keyboard they fade, but they stay.',
    ].join('\n'),
    levels: [
      'The counting level decides how much the game helps. Pick it in Settings; it applies from the next task.',
      '',
      '1 Show me (3–5 hens): the task is a digit, dots and the farmer\'s voice. A small ten-frame in the corner fills with each hen caught. A wrong delivery shows the exact difference as hens.',
      '',
      '2 Count with me (3–8 hens): digit, dots and voice, but no counter while hunting. Looking in the sack lines the hens up in a ten-frame and counts them aloud. A wrong delivery shows the difference.',
      '',
      '3 On my own (3–10 hens): the digit and the voice only. The sack shows a jumble of hens, and a wrong delivery shows only "too many" or "too few".',
      '',
      'The sack holds 12 hens on every level, so catching too many is always possible: counting is what wins.',
      '',
      'After 3 deliveries in a row that are right on the first try, Settings suggest the next level. The level never changes by itself.',
    ].join('\n'),
    credits: [
      'Lis: a counting game about a fox who helps the farmer catch the runaway hens. For children aged about 4–7.',
      '',
      AI_CREDIT.en,
      '',
      'Code: MIT licence. Art, music, sound effects and the farmer\'s voice: CC0 (public domain).',
      '',
      'Game engine: Phaser 4 (MIT licence).',
      '',
      `The farmer's voice: ${engines}. The voice was designed from a written description; no real person's voice was recorded or copied.`,
      '',
      'Privacy: the game collects nothing. No accounts, ads, tracking or cookies. Eggs and settings stay on this device.',
    ].join('\n'),
    about: [
      `Lis, version ${version}`,
      '',
      `Address: ${ADDRESS} (type it into the browser; the game has no links)`,
      '',
      AI_CREDIT.en,
    ].join('\n'),
  };
}

/** The current language and its texts. `{name}` in a text is filled from `vars`. */
export class I18n {
  lang: LangCode = 'en';
  set(pref: Lang) { this.lang = resolveLang(pref); }
  t(key: TextKey, vars: Record<string, string | number> = {}): string {
    const s = DICTS[this.lang][key] ?? en[key] ?? key;
    return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  }
}

/** The voice manifest's credits (T14, D44), or none when the clips don't exist yet. Never throws. */
export async function loadVoiceCredits(url = 'assets/voice/manifest.json'): Promise<VoiceCredit[]> {
  try {
    const r = await fetch(url);
    if (!r.ok) return [];
    const m = (await r.json()) as { credits?: unknown };
    if (!Array.isArray(m.credits)) return [];
    return m.credits.filter((c): c is VoiceCredit => !!c && typeof c.engine === 'string' && typeof c.licence === 'string')
      .map((c) => ({ engine: c.engine, model: typeof c.model === 'string' ? c.model : undefined, licence: c.licence }));
  } catch { return []; }
}
