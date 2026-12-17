/**
 * Input layer (PRD §5): turns controllers and the keyboard into one `PlayerInput` per simulation tick for the one
 * fox, plus menu navigation. Ported from Żaba and cut down to one player. The iPad's on-screen controls (task T09)
 * are one more controller, "touch".
 *
 * - Every controller and the keyboard are read; the last one that pressed a button (or pushed a stick past the
 *   dead zone, D15) drives the fox, so a second device can take over at any time (one fox, whoever presses).
 * - Polled once per rendered frame; "just pressed" edges are kept until the next simulation step consumes them,
 *   so nothing is lost on 120 Hz screens, and a key pressed and released within one frame still counts.
 */
import { NO_INPUT, type PlayerInput } from '../sim/types.ts';
import { decodeHat, familyOf, modelKey, profileFor, type Btn, type Family, type Profile } from './profiles.ts';
import { TouchPad } from './touch.ts';

export interface Controller {
  /** Stable key for this physical connection: "pad:<index>:<id>", or "keyboard". */
  key: string;
  index: number;
  id: string;
  family: Family;
  model: string;
  connected: boolean;
  held: Set<Btn>;
  /** Buttons pressed since the last simulation step consumed them. */
  pressed: Set<Btn>;
  /** Movement direction (unit length or zero). */
  mx: number;
  my: number;
  /** Navigation directions this frame (with key-repeat), for menus. */
  nav: Set<'up' | 'down' | 'left' | 'right'>;
  navHeld: string;
  navRepeatAt: number;
  pad: Gamepad | null;
  lastActive: number;
  /** Stick hysteresis state: true while the stick counts as pushed. */
  stickOn: boolean;
  /** Per-axis resting values (calibration); NaN = this axis is not a stick (rests near ±1). */
  rest: number[];
  /** Per-axis last value and since when it hasn't changed (for re-calibrating a stick that rests off-centre). */
  still: { v: number; since: number }[];
}

export interface MenuInput {
  up: boolean; down: boolean; left: boolean; right: boolean;
  confirm: boolean; back: boolean; start: boolean;
  /** Which controller produced it ("keyboard" for keys). */
  from: string | null;
}

/**
 * Stick hysteresis thresholds, both above the PRD's minimum dead zone of 0.25 (§5, task T02): a push must pass
 * STICK_ON to start moving and drop below STICK_OFF to stop, so drift and a worn stick never move the fox.
 */
export const DEAD_ZONE = 0.25;
export const STICK_ON = 0.5;
export const STICK_OFF = 0.35;
/** A stick resting closer to the centre than this, still for AXIS_SETTLE_MS, is re-centred there. */
export const AXIS_REST_MAX = 0.45;
export const AXIS_SETTLE_MS = 600;

/** Virtual controllers that duplicate real ones (Steam Input, vJoy, ViGEm). */
export const VIRTUAL_PAD = /steam virtual|vjoy|vigem|virtual gamepad|virtual controller/i;

/** The controller's buttons for each fox action (PRD §5 "No dead buttons": every shoulder and trigger pounces). */
export const BUTTON_MAP = {
  pounce: ['south', 'l1', 'r1', 'l2', 'r2'],
  release: ['west'],
  sack: ['north'],
  back: ['east'],
  pause: ['start'],
} as const satisfies Record<string, readonly Btn[]>;

/** The keyboard (PRD §5): WASD or arrows move, Space pounces, E releases, Q opens the sack, Esc pauses. */
export const KEYBOARD_KEY = 'keyboard';

/** Button pictures by family (PRD §5, T12): shapes, letters, a neutral diamond, keyboard keys, or none (touch). */
export type Prompts = 'ps' | 'xbox' | 'nintendo' | 'neutral' | 'keys' | 'touch';

/**
 * The prompts for whoever drives the fox (D15): the active controller's family (an unknown pad gets the neutral
 * diamond), the keyboard's keys, or touch (the on-screen buttons carry their own pictures). Before anyone has
 * pressed anything: the first connected controller's family, else the keys.
 */
export function promptsFor(active: string | null, controllers: readonly { key: string; family: Family; connected: boolean }[]): Prompts {
  const c = controllers.find((x) => x.key === active && x.connected) ?? (active ? undefined : controllers.find((x) => x.connected && x.key.startsWith('pad:')));
  if (!c) return active === TOUCH_KEY ? 'touch' : 'keys';
  if (c.key === TOUCH_KEY) return 'touch';
  if (c.key === KEYBOARD_KEY) return 'keys';
  return c.family === 'generic' ? 'neutral' : c.family;
}
/** The on-screen controls as a controller (task T09). */
export const TOUCH_KEY = 'touch';
export const KEYBOARD_MAP: [code: string, btn: Btn][] = [
  ['KeyW', 'up'], ['ArrowUp', 'up'], ['KeyS', 'down'], ['ArrowDown', 'down'],
  ['KeyA', 'left'], ['ArrowLeft', 'left'], ['KeyD', 'right'], ['ArrowRight', 'right'],
  ['Space', 'south'], ['KeyE', 'west'], ['KeyQ', 'north'], ['Escape', 'start'],
];

/** Keys the game uses, so the browser doesn't also scroll the page or open Firefox's quick find. */
const GAME_KEYS = new Set([...KEYBOARD_MAP.map(([k]) => k), 'Tab', 'Enter', 'Backspace']);

/** Soft rumble on a catch (PRD §5), where the browser supports it. */
export type RumbleKind = 'catch';
export const RUMBLE: Record<RumbleKind, { strength: number; ms: number }> = {
  catch: { strength: 0.5, ms: 120 },
};

const EMPTY_MENU: MenuInput = { up: false, down: false, left: false, right: false, confirm: false, back: false, start: false, from: null };

export interface InputOptions {
  /** Saved button mappings, by controller model (none yet; kept from Żaba for a later setup screen). */
  savedProfiles?: () => Record<string, Profile>;
  getGamepads?: () => (Gamepad | null)[];
}

export class InputManager {
  controllers = new Map<string, Controller>();
  /** The controller (or "keyboard") that drives the fox: the last one that pressed something. */
  active: string | null = null;
  /** Rumble on or off (a setting will switch it, task T15). */
  rumbleEnabled = true;
  /** The on-screen controls (task T09): fingers on the wheel and the buttons. */
  readonly touch = new TouchPad();
  private opts: InputOptions;
  private keysHeld = new Set<string>();
  /** Keys pressed during the current frame (swapped in by poll, so scene update order doesn't matter). */
  private keysPressed = new Set<string>();
  private pendingKeys = new Set<string>();
  private now = 0;
  /** Called after a press has been read (Chromium counts a gamepad press as a user gesture: start audio). */
  onGesture: (() => void) | null = null;
  onConnect: ((c: Controller) => void) | null = null;
  onDisconnect: ((c: Controller) => void) | null = null;

  constructor(opts: InputOptions = {}) {
    this.opts = opts;
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
      if (e.repeat) return;
      this.keyDown(e.code);
      this.onGesture?.();
    });
    window.addEventListener('keyup', (e) => this.keyUp(e.code));
    window.addEventListener('blur', () => this.keysHeld.clear());
    // Safari only counts a controller as a gesture at the moment it connects.
    window.addEventListener('gamepadconnected', () => this.onGesture?.());
  }

  /** A key went down / up (KeyboardEvent.code). Called by the window listeners, and by tests. */
  keyDown(code: string) { this.keysHeld.add(code); this.pendingKeys.add(code); }
  keyUp(code: string) { this.keysHeld.delete(code); }

  /** The controller that drives the fox, if any. */
  get activeController(): Controller | undefined {
    return this.active ? this.controllers.get(this.active) : undefined;
  }

  /** Family of the active controller, for button prompts (keyboard counts as generic). */
  get family(): Family { return this.activeController?.family ?? 'generic'; }

  /** Which button pictures to show (T12): the active controller's family, the keyboard's keys, or touch. */
  get prompts(): Prompts { return promptsFor(this.active, [...this.controllers.values()]); }

  private pads(): (Gamepad | null)[] {
    if (this.opts.getGamepads) return this.opts.getGamepads();
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    return Array.from(navigator.getGamepads());
  }

  /** Read every controller and the keyboard. Call once per rendered frame. */
  poll(nowMs: number) {
    this.now = nowMs;
    this.keysPressed = this.pendingKeys;
    this.pendingKeys = new Set();
    for (const c of this.controllers.values()) c.nav.clear();
    const seen = new Set<string>();
    const saved = this.opts.savedProfiles?.() ?? {};
    let gesture = false;
    for (const pad of this.pads()) {
      if (!pad || !pad.connected) continue;
      if (VIRTUAL_PAD.test(pad.id)) continue;
      const key = `pad:${pad.index}:${pad.id}`;
      seen.add(key);
      let c = this.controllers.get(key);
      if (!c) {
        c = {
          key, index: pad.index, id: pad.id, family: familyOf(pad.id), model: modelKey(pad.id), connected: true,
          held: new Set(), pressed: new Set(), mx: 0, my: 0, nav: new Set(), navHeld: '', navRepeatAt: 0, pad, lastActive: nowMs, stickOn: false,
          rest: pad.axes.map((v) => (pad.mapping !== 'standard' && Math.abs(v) > 0.9 ? NaN : Math.abs(v) < AXIS_REST_MAX ? v : 0)), still: pad.axes.map((v) => ({ v, since: nowMs })),
        };
        this.controllers.set(key, c);
        this.onConnect?.(c);
      }
      c.pad = pad;
      c.connected = true;
      const prof = profileFor(pad, saved);
      const held = new Set<Btn>();
      for (const [b, i] of Object.entries(prof.buttons) as [Btn, number][]) {
        const btn = pad.buttons[i];
        if (!btn) continue;
        const v = typeof btn === 'object' ? btn.value : Number(btn);
        const isTrigger = b === 'l2' || b === 'r2';
        if (btn.pressed && (!isTrigger || v > 0.5 || v === 0)) held.add(b);
      }
      if (prof.hatAxis !== undefined && pad.axes[prof.hatAxis] !== undefined) {
        const h = decodeHat(pad.axes[prof.hatAxis]);
        if (h.up) held.add('up'); if (h.down) held.add('down'); if (h.left) held.add('left'); if (h.right) held.add('right');
      }
      let takeOver = false;
      for (const b of held) if (!c.held.has(b)) { c.pressed.add(b); if (b !== 'home') { gesture = true; takeOver = true; } }
      c.held = held;
      // Either stick or the D-pad moves (§5 "no dead buttons"). Sticks use a radial dead zone with hysteresis.
      this.calibrate(c, pad, nowMs);
      const ax = (i: number) => {
        const v = pad.axes[i];
        const r = c.rest[i];
        if (v === undefined || Number.isNaN(r)) return 0; // missing, or not a stick (rests near ±1)
        return Math.max(-1, Math.min(1, v - (r ?? 0)));
      };
      const lx = ax(prof.axes.lx), ly = ax(prof.axes.ly);
      const rx = ax(prof.axes.rx), ry = ax(prof.axes.ry);
      const useLeft = Math.hypot(lx, ly) >= Math.hypot(rx, ry);
      const sx = useLeft ? lx : rx, sy = useLeft ? ly : ry;
      const mag = Math.hypot(sx, sy);
      const wasOn = c.stickOn;
      c.stickOn = c.stickOn ? mag > STICK_OFF : mag > STICK_ON;
      // D15: a deliberate stick push also picks this controller (a child's first move is often the stick).
      if (c.stickOn && !wasOn) takeOver = true;
      let dx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      let dy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
      if (dx === 0 && dy === 0 && c.stickOn) { dx = sx; dy = sy; }
      [c.mx, c.my] = unit(dx, dy);
      if (held.size || dx || dy) c.lastActive = nowMs;
      if (takeOver) this.active = key;
      this.updateNav(c);
    }
    for (const c of [...this.controllers.values()]) {
      if (c.key === KEYBOARD_KEY || c.key === TOUCH_KEY || seen.has(c.key)) continue;
      c.connected = false;
      c.held.clear();
      this.controllers.delete(c.key);
      if (this.active === c.key) this.active = null;
      this.onDisconnect?.(c);
    }
    this.pollKeyboard(nowMs);
    if (this.touch.enabled) this.pollTouch(nowMs);
    if (gesture) this.onGesture?.();
  }

  /**
   * Stick calibration: a stick that sits still near the centre for a while becomes the new centre, so a stick
   * that rests off-centre after a push (worn springs, some Bluetooth pads) doesn't keep the fox running.
   */
  private calibrate(c: Controller, pad: Gamepad, nowMs: number) {
    pad.axes.forEach((v, i) => {
      const s = (c.still[i] ??= { v, since: nowMs });
      if (c.rest[i] === undefined) c.rest[i] = pad.mapping !== 'standard' && Math.abs(v) > 0.9 ? NaN : 0;
      if (Math.abs(v - s.v) > 0.02) { s.v = v; s.since = nowMs; return; }
      if (nowMs - s.since < AXIS_SETTLE_MS) return;
      // Still for a while near the centre: this is where the stick rests. (An axis first seen at ±1 on a
      // non-standard pad — probably a trigger — becomes usable once it is seen resting at the centre.)
      if (Number.isNaN(c.rest[i])) { if (Math.abs(v) < 0.1) c.rest[i] = v; return; }
      if (Math.abs(v) < AXIS_REST_MAX) c.rest[i] = v;
    });
  }

  /**
   * The keyboard as one more controller: its movement keys are a D-pad, its other keys buttons (§5).
   * Keys pressed since the last frame count even if already released, so quick taps are never lost.
   */
  private pollKeyboard(nowMs: number) {
    const held = new Set<Btn>(), tapped = new Set<Btn>();
    for (const [code, b] of KEYBOARD_MAP) {
      if (this.keysHeld.has(code)) held.add(b);
      if (this.keysPressed.has(code)) tapped.add(b);
    }
    let c = this.controllers.get(KEYBOARD_KEY);
    if (!c) {
      if (!held.size && !tapped.size) return;
      c = { key: KEYBOARD_KEY, index: -1, id: 'Keyboard', family: 'generic', model: KEYBOARD_KEY, connected: true, held: new Set(), pressed: new Set(), mx: 0, my: 0, nav: new Set(), navHeld: '', navRepeatAt: 0, pad: null, lastActive: nowMs, stickOn: false, rest: [], still: [] };
      this.controllers.set(KEYBOARD_KEY, c);
    }
    let takeOver = tapped.size > 0;
    for (const b of tapped) c.pressed.add(b);
    for (const b of held) if (!c.held.has(b)) { c.pressed.add(b); takeOver = true; }
    c.held = held;
    const dx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    const dy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
    [c.mx, c.my] = unit(dx, dy);
    if (held.size) c.lastActive = nowMs;
    if (takeOver) this.active = KEYBOARD_KEY;
  }

  /**
   * The on-screen controls as one more controller (task T09): the wheel's arrows are a D-pad, the buttons face
   * buttons. A finger's tap that comes and goes within one frame still counts. A touch takes over the fox (D15).
   */
  private pollTouch(nowMs: number) {
    const held = this.touch.held, tapped = this.touch.takeTaps();
    if (!this.controllers.has(TOUCH_KEY) && !held.size && !tapped.size) return;
    const c = this.touchController(nowMs);
    let takeOver = tapped.size > 0;
    for (const b of tapped) c.pressed.add(b);
    for (const b of held) if (!c.held.has(b)) { c.pressed.add(b); takeOver = true; }
    c.held = held;
    // Opposite arrows (two fingers) cancel out, like on a D-pad.
    const dx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    const dy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
    [c.mx, c.my] = unit(dx, dy);
    if (held.size) c.lastActive = nowMs;
    if (takeOver) this.active = TOUCH_KEY;
  }

  private touchController(nowMs: number): Controller {
    let c = this.controllers.get(TOUCH_KEY);
    if (!c) {
      c = { key: TOUCH_KEY, index: -1, id: 'Touch screen', family: 'generic', model: TOUCH_KEY, connected: true, held: new Set(), pressed: new Set(), mx: 0, my: 0, nav: new Set(), navHeld: '', navRepeatAt: 0, pad: null, lastActive: nowMs, stickOn: false, rest: [], still: [] };
      this.controllers.set(TOUCH_KEY, c);
    }
    return c;
  }

  /** Tap-to-move started from the screen: the touch screen drives the fox now (D15, task T09). */
  touchTakeOver() {
    this.touchController(this.now).lastActive = this.now;
    this.active = TOUCH_KEY;
  }

  private updateNav(c: Controller) {
    const dir = c.held.has('up') || c.my < -0.6 ? 'up' : c.held.has('down') || c.my > 0.6 ? 'down'
      : c.held.has('left') || c.mx < -0.6 ? 'left' : c.held.has('right') || c.mx > 0.6 ? 'right' : '';
    if (!dir) { c.navHeld = ''; return; }
    if (dir !== c.navHeld) { c.navHeld = dir; c.navRepeatAt = this.now + 400; c.nav.add(dir); }
    else if (this.now >= c.navRepeatAt) { c.navRepeatAt = this.now + 140; c.nav.add(dir); }
  }

  /**
   * The fox's input for one simulation tick, from the active controller. Consumes every "just pressed" edge
   * (also on the other controllers, so an old press never fires later).
   */
  takePlayerInput(): PlayerInput {
    const c = this.activeController;
    const inp: PlayerInput = c ? toPlayerInput(c.mx, c.my, c.pressed) : { ...NO_INPUT };
    for (const o of this.controllers.values()) o.pressed.clear();
    return inp;
  }

  /**
   * Menu input for this frame (task T02): stick or D-pad to move, South to confirm, East to go back, Start;
   * arrows or WASD, Enter or Space, Esc or Backspace on the keyboard. Consumes the presses.
   */
  takeMenuInput(): MenuInput {
    const m: MenuInput = { ...EMPTY_MENU };
    for (const c of this.controllers.values()) {
      if (c.key === KEYBOARD_KEY) continue;
      const before = m.up || m.down || m.left || m.right || m.confirm || m.back || m.start;
      if (c.nav.has('up')) m.up = true;
      if (c.nav.has('down')) m.down = true;
      if (c.nav.has('left')) m.left = true;
      if (c.nav.has('right')) m.right = true;
      if (c.pressed.has('south')) m.confirm = true;
      if (c.pressed.has('east')) m.back = true;
      if (c.pressed.has('start')) m.start = true;
      if (!before && (m.up || m.down || m.left || m.right || m.confirm || m.back || m.start)) m.from = c.key;
    }
    const kp = this.keysPressed;
    const shift = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight');
    const k = { ...EMPTY_MENU };
    k.up = kp.has('ArrowUp') || kp.has('KeyW') || (kp.has('Tab') && shift);
    k.down = kp.has('ArrowDown') || kp.has('KeyS') || (kp.has('Tab') && !shift);
    k.left = kp.has('ArrowLeft') || kp.has('KeyA');
    k.right = kp.has('ArrowRight') || kp.has('KeyD');
    k.confirm = kp.has('Enter') || kp.has('NumpadEnter') || kp.has('Space');
    k.back = kp.has('Escape') || kp.has('Backspace');
    if (k.up || k.down || k.left || k.right || k.confirm || k.back) {
      m.from ??= KEYBOARD_KEY;
      m.up ||= k.up; m.down ||= k.down; m.left ||= k.left; m.right ||= k.right; m.confirm ||= k.confirm; m.back ||= k.back;
    }
    this.clearPresses();
    return m;
  }

  /** Forget every press not yet consumed (e.g. when a menu opens or closes). */
  clearPresses() {
    for (const c of this.controllers.values()) { c.pressed.clear(); c.nav.clear(); }
    this.keysPressed.clear();
  }

  /** Was any key at all pressed this frame (the title's "any button", task T15)? */
  get anyKeyPressed(): boolean { return this.keysPressed.size > 0; }

  /** Was this key pressed this frame (KeyboardEvent.code)? */
  keyPressed(code: string): boolean { return this.keysPressed.has(code); }

  /** Is this key held down (KeyboardEvent.code)? */
  keyHeld(code: string): boolean { return this.keysHeld.has(code); }

  /** A short, soft rumble on the active controller where the browser supports it (PRD §5); off by setting. */
  rumble(kind: RumbleKind) {
    if (!this.rumbleEnabled) return;
    const { strength, ms } = RUMBLE[kind];
    const act = (this.activeController?.pad as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null | undefined)?.vibrationActuator;
    if (!act?.playEffect) return;
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength * 0.6, weakMagnitude: strength }).catch(() => {});
  }
}

/** Scale a direction to unit length; (0, 0) stays (0, 0). */
export function unit(dx: number, dy: number): [number, number] {
  const len = Math.hypot(dx, dy);
  return len < 1e-9 ? [0, 0] : [dx / len, dy / len];
}

/** One controller's state as fox actions (§5 table). */
export function toPlayerInput(mx: number, my: number, pressed: ReadonlySet<Btn>): PlayerInput {
  const any = (bs: readonly Btn[]) => bs.some((b) => pressed.has(b));
  return {
    mx, my,
    pounce: any(BUTTON_MAP.pounce),
    release: any(BUTTON_MAP.release),
    sack: any(BUTTON_MAP.sack),
    back: any(BUTTON_MAP.back),
    pause: any(BUTTON_MAP.pause),
    // The Home/PS button is never needed and never counts (§5); sticks are not buttons.
    any: [...pressed].some((b) => b !== 'home'),
  };
}
