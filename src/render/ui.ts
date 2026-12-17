/**
 * The title, pause, parent gate, settings, controls picture and parent corner (task T15, PRD §5, §6), ported from
 * Żaba's ui.ts. A scene of its own above the farm. Pictures first, short labels for parents (CLAUDE.md "Kids never
 * read"). Every screen works with a controller alone (stick or D-pad to move, ✕ to confirm, ○ to go back, Options to
 * resume), the keyboard alone (arrows or WASD, Space or Enter, Esc), the mouse alone, and touch alone.
 * The screen state lives in the app (`app.screen`, src/app/screens.ts); this scene draws it and drives it.
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';
import { BACK, ParentGate, type GatedScreen, type Screen } from '../app/screens.ts';
import { loadVoiceCredits, pages, PAGE_KEYS, PAGE_TITLE, type PageKey, type TextKey, type VoiceCredit } from '../app/i18n.ts';
import { LANGS } from '../app/storage.ts';
import type { Level } from '../sim/delivery.ts';
import { TOUCH_KEY } from '../input/input.ts';
import type { Family } from '../input/profiles.ts';
import { makeUiTextures, promptKey, type IconName } from './ui-textures.ts';
import { addText, CREAM, LINE_H, SIZE, textWidth, wrap } from './ui-text.ts';

interface Item {
  icon: IconName;
  label: () => string;
  /** The value as text; with `left`/`right` it shows arrows and changes both ways. */
  value?: () => string;
  /** A volume 0–1, shown as ten steps. */
  volume?: () => number;
  /** An on/off switch. */
  toggle?: () => boolean;
  /** A star on the icon: the level-up suggestion (D24). */
  badge?: () => boolean;
  /** Behind the parent gate (a lock on the icon). */
  locked?: boolean;
  confirm?: () => void;
  left?: () => void;
  right?: () => void;
}

/** A place on the screen that a click or a tap acts on; `focus` is the item it belongs to. */
interface Hit { x: number; y: number; w: number; h: number; focus?: number; act: (p: { x: number; y: number }) => void }

const PAGE_ICON: Record<PageKey, IconName> = { connect: 'controls', install: 'install', trouble: 'trouble', levels: 'level', credits: 'credits', about: 'about' };
const VOLUME_STEPS = 10;
/** How long the mouse's pause icon stays after the mouse last moved (the pointer hides after 2 s, platform.ts). */
const MOUSE_SHOW_MS = 2000;

export class UIScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private mousePause!: Phaser.GameObjects.Image;
  /** The focused item on the current screen. */
  focus = 0;
  private items: Item[] = [];
  private hits: Hit[] = [];
  private dirty = true;
  private lastScreen: Screen | '' = '';
  /** The focus each screen had when it was left, restored when coming back to it. */
  private memory: Partial<Record<Screen, number>> = {};
  /** The parent gate (§6): `target` is where it leads; once passed it stays open until the game resumes (D61). */
  readonly gate = new ParentGate();
  gateTarget: GatedScreen = 'settings';
  gateOpen = false;
  private gatePointer: number | null = null;
  private gateSpot = { x: 0, y: 0, r: 20 };
  /** The parent corner page that is open, and how far it is scrolled (lines). */
  pageKey: PageKey = 'connect';
  scroll = 0;
  private pageMax = 0;
  private toast = '';
  private toastUntil = 0;
  /** A finger on a menu: where it went down and whether it has moved (scrolled) since. */
  private finger: { id: number; y: number; scroll: number; moved: boolean } | null = null;
  private lastMouse = -1e9;
  private now = 0;
  private voice: VoiceCredit[] = [];
  /** Things that move every frame (the focus pulse, the title's prompt, the gate's ring). */
  private animated: ((t: number) => void)[] = [];

  /** Starts with the game, above the farm (main.ts lists it after the farm scene). */
  constructor() { super({ key: 'ui', active: true }); }

  get app(): App { return this.registry.get('app') as App; }
  private tr(k: TextKey, vars?: Record<string, string | number>) { return this.app.i18n.t(k, vars); }
  private get W() { return this.scale.width; }
  private get H() { return this.scale.height; }
  private get calm() { return this.app.settings.reduceMotion; }

  create() {
    makeUiTextures(this);
    this.layer = this.add.container(0, 0);
    this.mousePause = this.add.image(0, 0, 'ph-ui-pause').setVisible(false);
    this.scale.on(Phaser.Scale.Events.RESIZE, () => { this.dirty = true; });
    document.addEventListener('fullscreenchange', () => { this.dirty = true; });
    const canvas = this.game.canvas;
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => { if (this.finger?.id === e.pointerId) this.finger = null; if (this.gatePointer === e.pointerId) this.gatePointer = null; });
    canvas.addEventListener('wheel', (e) => { if (this.app.screen === 'page') this.scrollBy(Math.sign(e.deltaY)); }, { passive: true });
    void loadVoiceCredits().then((c) => { this.voice = c; this.dirty = true; });
  }

  // ------------------------------------------------------------------ the frame

  update(time: number, delta: number) {
    const app = this.app;
    this.now = time;
    if (app.screen !== this.lastScreen) this.arrive();
    switch (app.screen) {
      case 'title': this.titleInput(); break;
      case 'play': break; // Options, Esc and the pause icon reach the app as the fox's pause (app.ts)
      case 'gate': this.gateInput(delta); break;
      default: this.menuInput(); break;
    }
    if (app.screen !== this.lastScreen) this.arrive();
    this.items = this.buildItems();
    if (this.focus >= this.items.length) this.focus = Math.max(0, this.items.length - 1);
    if (this.toast && time > this.toastUntil) { this.toast = ''; this.dirty = true; }
    if (this.dirty) { this.dirty = false; this.render(); }
    for (const f of this.animated) f(time);
    // On a desktop the mouse gets a pause icon while it moves (D64); tablets have their own (touch controls).
    const showMouse = app.screen === 'play' && !app.platform.touchControls && time - this.lastMouse < MOUSE_SHOW_MS;
    this.mousePause.setVisible(showMouse).setPosition(this.W - 14, 52);
  }

  /** A new screen is up: restore its focus, reset what belongs to the old one. */
  private arrive() {
    const app = this.app;
    this.lastScreen = app.screen;
    this.focus = this.memory[app.screen] ?? 0;
    this.gate.reset();
    this.gatePointer = null;
    if (app.screen === 'play' || app.screen === 'title') { this.gateOpen = false; this.memory = {}; this.toast = ''; }
    if (app.screen === 'pause') this.memory = { pause: this.memory.pause };
    this.dirty = true;
  }

  private go(screen: Screen, back = false) {
    const app = this.app;
    this.memory[app.screen] = this.focus;
    if (!back) { delete this.memory[screen]; this.scroll = 0; }
    if (screen === 'play') { app.resume(); return; }
    app.screen = screen;
  }

  /** ○, Esc, Backspace or the back arrow: one screen back; from pause, back to the game. */
  back() {
    const s = this.app.screen;
    if (s === 'title' || s === 'play') return;
    const to = BACK[s];
    if (to !== 'play') this.app.audio.play('ui-back');
    this.go(to, true);
  }

  /** Settings and the parent corner sit behind the gate (§6, D61). */
  private openGated(target: GatedScreen) {
    this.gateTarget = target;
    this.go(this.gateOpen ? target : 'gate');
  }

  // ------------------------------------------------------------------ controller and keyboard

  /** The title: any button on any controller, any key, starts the game (and unlocks the sound). */
  private titleInput() {
    const inp = this.app.input;
    const pressed = [...inp.controllers.values()].some((c) => c.key !== TOUCH_KEY && [...c.pressed].some((b) => b !== 'home'));
    if (pressed || inp.anyKeyPressed) this.app.start();
    else inp.clearPresses();
  }

  /** The gate: hold ✕ (any controller), Space or Enter, or the mouse or a finger on the spot, for 3 s (§6). */
  private gateInput(delta: number) {
    const app = this.app, inp = app.input;
    const pad = [...inp.controllers.values()].some((c) => !!c.pad && c.held.has('south'));
    const key = inp.keyHeld('Space') || inp.keyHeld('Enter') || inp.keyHeld('NumpadEnter');
    const m = inp.takeMenuInput();
    if (m.start) { app.resume(); return; }
    if (m.back) { this.back(); return; }
    if (this.gate.update(pad || key || this.gatePointer !== null, delta)) {
      this.gateOpen = true;
      app.audio.play('ui-confirm');
      this.go(this.gateTarget);
    }
  }

  private menuInput() {
    const app = this.app;
    const m = app.input.takeMenuInput();
    if (m.start) { app.resume(); return; }
    if (m.back) { this.back(); return; }
    const screen = app.screen;
    if (screen === 'page') {
      if (m.down) this.scrollBy(1);
      if (m.up) this.scrollBy(-1);
      if (m.confirm) this.back();
      return;
    }
    if (screen === 'controls') { if (m.confirm) this.back(); return; }
    const n = this.items.length;
    if (!n) return;
    const across = screen === 'pause' || screen === 'reset';
    const prev = across ? m.left || m.up : m.up, next = across ? m.right || m.down : m.down;
    if (prev || next) {
      this.focus = (this.focus + (prev ? n - 1 : 1)) % n;
      app.audio.play('ui-move');
      this.dirty = true;
    }
    const it = this.items[this.focus];
    if (!across && (m.left || m.right) && it) {
      const f = m.left ? it.left : it.right;
      if (f) { f(); app.audio.play('ui-move'); this.dirty = true; }
    }
    if (m.confirm && it) this.activate(it);
  }

  /** Confirm on an item: its action, or the next value. */
  private activate(it: Item) {
    const f = it.confirm ?? it.right;
    if (!f) return;
    this.app.audio.play('ui-confirm');
    f();
    this.dirty = true;
  }

  private scrollBy(d: number) {
    const s = Math.max(0, Math.min(this.pageMax, this.scroll + d));
    if (s !== this.scroll) { this.scroll = s; this.dirty = true; }
  }

  // ------------------------------------------------------------------ mouse and touch

  private onDown(e: PointerEvent) {
    const app = this.app;
    const p = app.platform.toGame(e);
    if (!p) return;
    const mouse = e.pointerType === 'mouse';
    if (mouse) this.lastMouse = this.now;
    if (app.screen === 'play') {
      if (mouse && this.mousePause.visible && Math.hypot(p.x - this.mousePause.x, p.y - this.mousePause.y) <= 11) app.openPause();
      return;
    }
    if (app.screen === 'gate' && this.inSpot(p)) { this.gatePointer = e.pointerId; return; }
    if (mouse) {
      if (e.button !== 0) return;
      if (app.screen === 'title') app.start();
      else this.click(p);
      return;
    }
    // A finger acts when it lifts, so it can scroll a page first (and browsers allow fullscreen and sound then).
    if (this.finger) return;
    this.finger = { id: e.pointerId, y: p.y, scroll: this.scroll, moved: false };
    this.hover(p);
  }

  private onMove(e: PointerEvent) {
    const app = this.app;
    const p = app.platform.toGame(e);
    if (e.pointerType === 'mouse') this.lastMouse = this.now;
    if (!p) return;
    if (this.gatePointer === e.pointerId && !this.inSpot(p)) this.gatePointer = null;
    if (app.screen === 'play' || app.screen === 'title') return;
    const f = this.finger;
    if (f && f.id === e.pointerId) {
      if (Math.abs(p.y - f.y) > 6) f.moved = true;
      if (f.moved && app.screen === 'page') {
        const s = Math.max(0, Math.min(this.pageMax, f.scroll + Math.round((f.y - p.y) / LINE_H)));
        if (s !== this.scroll) { this.scroll = s; this.dirty = true; }
      }
      return;
    }
    if (e.pointerType === 'mouse') this.hover(p);
  }

  private onUp(e: PointerEvent) {
    if (this.gatePointer === e.pointerId) this.gatePointer = null;
    const f = this.finger;
    if (!f || f.id !== e.pointerId) return;
    this.finger = null;
    const app = this.app;
    const p = app.platform.toGame(e);
    if (f.moved || !p) return;
    if (app.screen === 'title') app.start();
    else if (app.screen !== 'play') this.click(p);
  }

  private hitAt(p: { x: number; y: number }) { return this.hits.find((h) => p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h); }

  private hover(p: { x: number; y: number }) {
    const h = this.hitAt(p);
    if (h?.focus !== undefined && h.focus !== this.focus) { this.focus = h.focus; this.dirty = true; }
  }

  private click(p: { x: number; y: number }) {
    const h = this.hitAt(p);
    if (!h) return;
    if (h.focus !== undefined) this.focus = h.focus;
    h.act(p);
    this.dirty = true;
  }

  private inSpot(p: { x: number; y: number }) { return Math.hypot(p.x - this.gateSpot.x, p.y - this.gateSpot.y) <= this.gateSpot.r + 6; }

  // ------------------------------------------------------------------ what each screen holds

  private buildItems(): Item[] {
    const app = this.app;
    const s = app.settings;
    switch (app.screen) {
      case 'pause': return [
        { icon: 'resume', label: () => this.tr('pause.resume'), confirm: () => app.resume() },
        { icon: 'controls', label: () => this.tr('pause.controls'), confirm: () => this.go('controls') },
        { icon: 'settings', label: () => this.tr('pause.settings'), locked: true, badge: () => app.levelUp, confirm: () => this.openGated('settings') },
        { icon: 'parent', label: () => this.tr('pause.parent'), locked: true, confirm: () => this.openGated('parent') },
      ];
      case 'settings': {
        const lv = s.level;
        const setLevel = (l: number) => {
          if (l < 1 || l > 3 || l === s.level) return;
          app.setLevel(l as Level);
          // The current task keeps its N (D62): say when the new level starts.
          if (app.world.task) this.showToast(this.tr('settings.levelNext', { n: l }));
        };
        const step = (k: 'music' | 'sfx' | 'voice', d: number) => () => app.updateSettings({ [k]: Math.round(Math.max(0, Math.min(1, s[k] + d / VOLUME_STEPS)) * VOLUME_STEPS) / VOLUME_STEPS });
        const lang = (d: number) => () => app.updateSettings({ lang: LANGS[(LANGS.indexOf(s.lang) + d + LANGS.length) % LANGS.length] });
        const flip = (k: 'rumble' | 'reduceMotion') => () => app.updateSettings({ [k]: !s[k] });
        const list: Item[] = [
          { icon: 'level', label: () => this.tr('settings.level'), value: () => `${s.level} · ${this.tr(`level.${s.level}` as TextKey)}`, badge: () => app.levelUp,
            left: () => setLevel(s.level - 1), right: () => setLevel(s.level + 1) },
        ];
        if (app.levelUp && lv < 3) list.push(
          { icon: 'star', label: () => this.tr('settings.levelUpTake', { n: lv + 1 }), confirm: () => setLevel(lv + 1) },
          { icon: 'keep', label: () => this.tr('settings.levelUpKeep', { n: lv }), confirm: () => app.dismissLevelUp() },
        );
        list.push(
          { icon: 'language', label: () => this.tr('settings.language'), left: lang(-1), right: lang(1),
            value: () => (s.lang === 'auto' ? `${this.tr('value.auto')} (${this.tr(`value.${app.lang}`)})` : this.tr(`value.${s.lang}`)) },
          { icon: 'music', label: () => this.tr('settings.music'), volume: () => s.music, left: step('music', -1), right: step('music', 1) },
          { icon: 'sfx', label: () => this.tr('settings.sfx'), volume: () => s.sfx, left: step('sfx', -1), right: step('sfx', 1) },
          { icon: 'voice', label: () => this.tr('settings.voice'), volume: () => s.voice, left: step('voice', -1), right: step('voice', 1) },
          { icon: 'rumble', label: () => this.tr('settings.rumble'), toggle: () => s.rumble, confirm: flip('rumble'), left: flip('rumble'), right: flip('rumble') },
          { icon: 'motion', label: () => this.tr('settings.motion'), toggle: () => s.reduceMotion, confirm: flip('reduceMotion'), left: flip('reduceMotion'), right: flip('reduceMotion') },
        );
        // Fullscreen on a desktop only (T15): an iPad plays full screen from the Home Screen.
        if (!app.platform.touchControls && document.fullscreenEnabled) {
          const fs = () => { void app.platform.setFullscreen(!app.platform.fullscreen).then(() => { this.dirty = true; }); };
          list.push({ icon: 'fullscreen', label: () => this.tr('settings.fullscreen'), toggle: () => app.platform.fullscreen, confirm: fs, left: fs, right: fs });
        }
        list.push({ icon: 'reset', label: () => this.tr('settings.reset'), confirm: () => this.go('reset') });
        return list;
      }
      case 'reset': return [
        { icon: 'keep', label: () => this.tr('reset.no'), confirm: () => this.back() },
        { icon: 'reset', label: () => this.tr('reset.yes'), confirm: () => { app.resetProgress(); this.go('settings', true); this.showToast(this.tr('reset.done')); } },
      ];
      case 'parent': {
        const list: Item[] = PAGE_KEYS.map((k) => ({ icon: PAGE_ICON[k], label: () => this.tr(PAGE_TITLE[k]), confirm: () => { this.pageKey = k; this.go('page'); } }));
        if (app.platform.canInstall) list.splice(2, 0, { icon: 'install', label: () => this.tr('parent.installNow'), confirm: () => { void app.platform.install().then(() => { this.dirty = true; }); } });
        return list;
      }
      default: return [];
    }
  }

  private showToast(s: string) { this.toast = s; this.toastUntil = this.now + 2500; this.dirty = true; }

  // ------------------------------------------------------------------ drawing

  private render() {
    const app = this.app;
    this.layer.removeAll(true);
    this.hits = [];
    this.animated = [];
    if (app.screen === 'play') return;
    const { W, H } = this;
    this.layer.add(this.add.rectangle(0, 0, W, H, 0x101418, app.screen === 'title' ? 0.25 : 0.5).setOrigin(0));
    switch (app.screen) {
      case 'title': this.drawTitle(); break;
      case 'pause': this.drawPause(); break;
      case 'gate': this.drawGate(); break;
      case 'settings': this.drawList(this.tr('settings.title')); break;
      case 'parent': this.drawList(this.tr('parent.title')); break;
      case 'reset': this.drawReset(); break;
      case 'controls': this.drawControls(); break;
      case 'page': this.drawPage(); break;
    }
    if (app.screen !== 'title' && app.screen !== 'pause') this.backButton();
    if (this.toast) {
      const w = textWidth(this.toast, SIZE.label) + 16;
      this.layer.add(this.add.rectangle(Math.round(W / 2 - w / 2), H - 24, w, 17, 0x101418, 0.85).setOrigin(0));
      this.layer.add(addText(this, W / 2, H - 21, this.toast, { color: CREAM, align: 'center' }));
    }
  }

  private img(x: number, y: number, key: string, scale = 1) {
    const i = this.add.image(Math.round(x), Math.round(y), key).setScale(scale);
    this.layer.add(i);
    return i;
  }

  private panel(x: number, y: number, w: number, h: number) {
    const p = this.add.nineslice(Math.round(x), Math.round(y), 'ph-ui-panel', undefined, w, h, 6, 6, 6, 6).setOrigin(0);
    this.layer.add(p);
    return p;
  }

  private text(x: number, y: number, s: string, o: Parameters<typeof addText>[4] = {}) {
    const t = addText(this, x, y, s, o);
    this.layer.add(t);
    return t;
  }

  /** A pulsing yellow frame around the focused thing (still with reduce motion). */
  private focusFrame(x: number, y: number, w: number, h: number) {
    const f = this.add.nineslice(Math.round(x), Math.round(y), 'ph-ui-focus', undefined, w, h, 6, 6, 6, 6).setOrigin(0);
    this.layer.add(f);
    if (!this.calm) this.animated.push((t) => f.setAlpha(0.7 + 0.3 * Math.sin(t / 160)));
  }

  private backButton() {
    this.panel(4, 4, 22, 22);
    this.img(15, 15, 'ph-ui-icon-back');
    this.hits.push({ x: 0, y: 0, w: 30, h: 30, act: () => this.back() });
  }

  /** The title (T15): the farm behind, the logo, and "press any button / touch anywhere" as pictures. */
  private drawTitle() {
    const { W, H } = this;
    const logo = this.img(W / 2, H * 0.36, 'ph-ui-logo', 2);
    const tablet = this.app.platform.touchControls;
    const pics = tablet ? ['ph-ui-press-touch'] : ['ph-ui-press-pad', 'ph-ui-press-key'];
    const gap = 100;
    const imgs = pics.map((k, i) => this.img(W / 2 + (i - (pics.length - 1) / 2) * gap, H * 0.74, k, 2));
    if (this.calm) return;
    const y0 = logo.y;
    this.animated.push((t) => {
      logo.setY(Math.round(y0 + Math.sin(t / 500) * 2));
      const down = Math.floor(t / 450) % 2 === 1;
      imgs.forEach((im, i) => im.setTexture(`${pics[i]}${down ? '-down' : ''}`));
    });
  }

  /** Pause: big picture buttons; the focused one's short label below for parents (T15). */
  private drawPause() {
    const { W, H } = this;
    const n = this.items.length, bw = 40, gap = 12;
    const x0 = Math.round(W / 2 - (n * bw + (n - 1) * gap) / 2), y0 = Math.round(H / 2 - bw / 2);
    this.img(W / 2, y0 - 28, 'ph-ui-act-pause', 2);
    this.items.forEach((it, i) => {
      const x = x0 + i * (bw + gap);
      this.panel(x, y0, bw, bw);
      this.img(x + bw / 2, y0 + bw / 2, `ph-ui-icon-${it.icon}`, 2);
      if (it.locked) this.img(x + bw - 4, y0 + 4, 'ph-ui-icon-lock');
      if (it.badge?.()) this.img(x + 4, y0 + 4, 'ph-ui-icon-star');
      if (i === this.focus) this.focusFrame(x - 3, y0 - 3, bw + 6, bw + 6);
      this.hits.push({ x, y: y0, w: bw, h: bw, focus: i, act: () => this.activate(it) });
    });
    const label = this.items[this.focus]?.label() ?? '';
    this.text(W / 2, y0 + bw + 10, label, { color: CREAM, align: 'center', shadow: true, size: SIZE.label });
  }

  /** The parent gate: a marked spot with the button to hold, and a ring that fills in 3 s (§6, D61). */
  private drawGate() {
    const app = this.app;
    const { W, H } = this;
    const w = Math.min(W - 40, 280), h = 160, x0 = Math.round(W / 2 - w / 2), y0 = Math.round(H / 2 - h / 2);
    this.panel(x0, y0, w, h);
    this.img(x0 + 16, y0 + 15, 'ph-ui-icon-lock');
    this.text(x0 + 28, y0 + 9, this.tr('gate.title'), { bold: true, size: SIZE.title });
    const cx = Math.round(W / 2), cy = y0 + 76;
    this.gateSpot = { x: cx, y: cy, r: 20 };
    this.img(cx, cy, 'ph-ui-gate-spot');
    const tablet = app.platform.touchControls;
    const fam = this.family();
    const pads = [...app.input.controllers.values()].some((c) => c.pad);
    // In the spot: a finger on a tablet; otherwise the controller's ✕ when one is connected, else the space bar.
    if (tablet) this.img(cx, cy, 'ph-ui-press-touch');
    else if (pads) this.img(cx, cy, promptKey(fam, 'south'), 2);
    else this.img(cx, cy, 'ph-ui-press-key', 0.75);
    // The other ways, small, beside the spot.
    const others: string[] = tablet ? (pads ? [promptKey(fam, 'south')] : []) : pads ? ['ph-ui-press-key', 'ph-ui-press-touch'] : [promptKey(fam, 'south'), 'ph-ui-press-touch'];
    others.forEach((k, i) => this.img(cx + 44 + i * 26, cy, k, k === 'ph-ui-press-key' ? 0.5 : k === 'ph-ui-press-touch' ? 0.6 : 1));
    this.text(W / 2, y0 + h - 34, this.tr(tablet ? 'gate.touch' : 'gate.hold'), { align: 'center', size: SIZE.body });
    const ring = this.add.graphics();
    this.layer.add(ring);
    this.animated.push(() => {
      ring.clear();
      const p = this.gate.progress;
      if (p <= 0) return;
      ring.lineStyle(4, 0xffd23a, 1).beginPath().arc(cx, cy, 24, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2, false).strokePath();
    });
    this.hits.push({ x: cx - 26, y: cy - 26, w: 52, h: 52, act: () => {} });
  }

  /** Settings or the parent corner: one row per item, icon, label and value (T15). */
  private drawList(title: string) {
    const { W, H } = this;
    const rowH = 17, w = Math.min(W - 40, 340);
    const h = 30 + this.items.length * rowH + 6;
    const x0 = Math.round(W / 2 - w / 2), y0 = Math.max(4, Math.round(H / 2 - h / 2));
    this.panel(x0, y0, w, h);
    this.text(x0 + 12, y0 + 8, title, { bold: true, size: SIZE.title });
    this.items.forEach((it, i) => {
      const y = y0 + 28 + i * rowH;
      if (i === this.focus) this.focusFrame(x0 + 4, y - 3, w - 8, rowH + 3);
      this.img(x0 + 16, y + 6, `ph-ui-icon-${it.icon}`);
      if (it.badge?.()) this.img(x0 + 21, y + 1, 'ph-ui-icon-star', 0.6);
      this.text(x0 + 28, y, it.label(), { size: SIZE.label });
      const right = x0 + w - 14;
      let valueLeft = right;
      if (it.volume) {
        const v = Math.round(it.volume() * VOLUME_STEPS);
        valueLeft = right - VOLUME_STEPS * 6 - 16;
        this.text(valueLeft, y - 1, '‹', { size: SIZE.title, bold: true });
        for (let k = 0; k < VOLUME_STEPS; k++) this.img(valueLeft + 10 + k * 6, y + 6, k < v ? 'ph-ui-pip-on' : 'ph-ui-pip-off');
        this.text(right, y - 1, '›', { size: SIZE.title, bold: true, align: 'right' });
      } else if (it.toggle) {
        valueLeft = right - 17;
        this.img(right - 8, y + 6, it.toggle() ? 'ph-ui-switch-on' : 'ph-ui-switch-off');
        this.text(right - 22, y, this.tr(it.toggle() ? 'value.on' : 'value.off'), { size: SIZE.body, align: 'right', color: '#5c3a1a' });
      } else if (it.value) {
        const s = it.left ? `‹  ${it.value()}  ›` : it.value();
        valueLeft = right - textWidth(s, SIZE.label);
        this.text(right, y, s, { size: SIZE.label, align: 'right', color: '#2d6b3b' });
      }
      const split = (valueLeft + right) / 2;
      this.hits.push({ x: x0 + 4, y: y - 2, w: w - 8, h: rowH, focus: i, act: (p) => {
        const inValue = p.x >= valueLeft - 6 && (it.left || it.right);
        if (inValue && p.x < split && it.left) { it.left(); this.app.audio.play('ui-move'); } else if (inValue && it.right) { it.right(); this.app.audio.play('ui-move'); } else this.activate(it);
      } });
    });
  }

  /** Reset progress, asked first; "No" is selected (D64). */
  private drawReset() {
    const { W, H } = this;
    const w = Math.min(W - 40, 300), h = 120, x0 = Math.round(W / 2 - w / 2), y0 = Math.round(H / 2 - h / 2);
    this.panel(x0, y0, w, h);
    this.img(x0 + 16, y0 + 16, 'ph-ui-icon-reset');
    wrap(this.tr('reset.question'), w - 48, SIZE.label).forEach((l, i) => this.text(x0 + 28, y0 + 10 + i * 13, l, { size: SIZE.label }));
    this.text(x0 + 28, y0 + 44, this.tr('reset.note'), { size: SIZE.body });
    const bw = Math.round((w - 36) / 2), by = y0 + h - 40;
    this.items.forEach((it, i) => {
      const bx = x0 + 12 + i * (bw + 12);
      this.panel(bx, by, bw, 28);
      this.img(bx + 14, by + 14, `ph-ui-icon-${it.icon}`);
      this.text(bx + 26, by + 8, it.label(), { size: SIZE.label });
      if (i === this.focus) this.focusFrame(bx - 3, by - 3, bw + 6, 34);
      this.hits.push({ x: bx, y: by, w: bw, h: 28, focus: i, act: () => this.activate(it) });
    });
  }

  /** The controller family for prompts: the one in use, else any connected, else the DualSense's (§5). */
  private family(): Family {
    const inp = this.app.input;
    const c = inp.activeController?.pad ? inp.activeController : [...inp.controllers.values()].find((x) => x.pad);
    return c && c.family !== 'generic' ? c.family : c ? 'generic' : 'ps';
  }

  /** A keycap with its label, centred on (cx, cy); returns its width. */
  private key(cx: number, cy: number, label: string) {
    const w = Math.max(13, textWidth(label, SIZE.small) + 8);
    const x = Math.round(cx - w / 2);
    this.layer.add(this.add.nineslice(x, Math.round(cy - 7), 'ph-ui-key', undefined, w, 14, 4, 4, 4, 4).setOrigin(0));
    this.text(cx, cy - 6, label, { size: SIZE.small, align: 'center' });
    return w;
  }

  /** What each action looks like and what to press for it: controller, keyboard and touch (T15). */
  private drawControls() {
    const { W, H } = this;
    const fam = this.family();
    const w = Math.min(W - 40, 420), rowH = 25, rows = 6;
    const h = 44 + rows * rowH, x0 = Math.round(W / 2 - w / 2), y0 = Math.max(30, Math.round(H / 2 - h / 2));
    this.panel(x0, y0, w, h);
    this.text(x0 + 12, y0 + 8, this.tr('controls.title'), { bold: true, size: SIZE.title });
    const colPad = x0 + Math.round(w * 0.46), colKeys = x0 + Math.round(w * 0.66), colTouch = x0 + Math.round(w * 0.88);
    for (const [x, k] of [[colPad, 'controls.controller'], [colKeys, 'controls.keyboard'], [colTouch, 'controls.touch']] as const) {
      this.text(x, y0 + 12, this.tr(k), { size: SIZE.small, align: 'center', color: '#5c3a1a' });
    }
    const prompt = (b: Parameters<typeof promptKey>[1]) => promptKey(fam, b);
    const table: { act: string; label: TextKey; pad: string[]; keys: string[]; touch: string[] }[] = [
      { act: 'move', label: 'action.move', pad: ['ph-ui-prompt-stick', 'ph-ui-prompt-dpad'], keys: ['W A S D', '← ↑ ↓ →'], touch: ['ph-ui-touch-wheel', 'ph-ui-touch-tap'] },
      { act: 'pounce', label: 'action.pounce', pad: [prompt('south'), 'ph-ui-prompt-shoulder'], keys: [this.tr('key.space')], touch: ['ph-ui-touch-big'] },
      { act: 'release', label: 'action.release', pad: [prompt('west')], keys: ['E'], touch: ['ph-ui-touch-release'] },
      { act: 'sack', label: 'action.sack', pad: [prompt('north')], keys: ['Q'], touch: ['ph-ui-touch-sack'] },
      { act: 'pause', label: 'action.pause', pad: [prompt('start')], keys: ['Esc'], touch: ['ph-ui-touch-pause'] },
      { act: 'back', label: 'action.back', pad: [prompt('east')], keys: ['Esc'], touch: ['ph-ui-icon-back'] },
    ];
    table.forEach((r, i) => {
      const cy = y0 + 40 + i * rowH;
      if (i > 0) this.layer.add(this.add.rectangle(x0 + 10, cy - 12, w - 20, 1, 0xc89a5a, 0.6).setOrigin(0));
      this.img(x0 + 20, cy, `ph-ui-act-${r.act}`);
      this.text(x0 + 34, cy - 6, this.tr(r.label), { size: SIZE.label });
      r.pad.forEach((k, j) => this.img(colPad + (j - (r.pad.length - 1) / 2) * 17, cy, k));
      if (r.keys.length === 1) this.key(colKeys, cy, r.keys[0]);
      else {
        // Two keycaps side by side, centred on the column together.
        const ws = r.keys.map((k) => Math.max(13, textWidth(k, SIZE.small) + 8));
        let x = colKeys - (ws[0] + ws[1] + 4) / 2;
        r.keys.forEach((k, j) => { this.key(x + ws[j] / 2, cy, k); x += ws[j] + 4; });
      }
      r.touch.forEach((k, j) => this.img(colTouch + (j - (r.touch.length - 1) / 2) * 19, cy, k));
    });
  }

  /** A parent corner page: wrapped text, scrolled by up/down, the mouse wheel, a finger, or the arrows. */
  private drawPage() {
    const app = this.app;
    const { W, H } = this;
    // Clear of the back arrow at the top left.
    const w = Math.min(W - 68, 440), x0 = Math.round(W / 2 - w / 2), y0 = 8, h = H - 16;
    this.panel(x0, y0, w, h);
    this.img(x0 + 16, y0 + 15, `ph-ui-icon-${PAGE_ICON[this.pageKey]}`);
    this.text(x0 + 28, y0 + 8, this.tr(PAGE_TITLE[this.pageKey]), { bold: true, size: SIZE.title });
    const text = pages(app.lang, app.version, this.voice)[this.pageKey];
    const lines = wrap(text, w - 44, SIZE.body);
    const visible = Math.floor((h - 36) / LINE_H);
    this.pageMax = Math.max(0, lines.length - visible);
    this.scroll = Math.min(this.scroll, this.pageMax);
    lines.slice(this.scroll, this.scroll + visible).forEach((l, i) => this.text(x0 + 14, y0 + 28 + i * LINE_H, l, { size: SIZE.body }));
    const ax = x0 + w - 14;
    if (this.scroll > 0) {
      this.img(ax, y0 + 34, 'ph-ui-icon-up');
      this.hits.push({ x: ax - 12, y: y0 + 22, w: 24, h: 24, act: () => this.scrollBy(-3) });
    }
    if (this.scroll < this.pageMax) {
      this.img(ax, y0 + h - 14, 'ph-ui-icon-down');
      this.hits.push({ x: ax - 12, y: y0 + h - 26, w: 24, h: 24, act: () => this.scrollBy(3) });
    }
  }
}
