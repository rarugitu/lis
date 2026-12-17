/**
 * Browser platform glue: whole-number scaling of the picture (PRD §4 "Resolution"), mouse pointer,
 * Screen Wake Lock (§7 "Screen awake"), fullscreen, install prompt, visibility and the iPad's safe area (task T16).
 * Ported from Żaba.
 */
import { T } from '../sim/tuning.ts';
import { insetsToGame, isTablet, safeArea, tabletEnv, type Insets } from '../input/touch.ts';

/** How long the mouse pointer stays after the mouse stops (task T16). */
export const CURSOR_HIDE_MS = 2000;

export interface View {
  /** Physical pixels per game pixel. */
  scale: number;
  /** Picture size in game pixels: at least 480×270, and enough to cover the window (§4: no black bars). */
  viewW: number;
  viewH: number;
  /** Canvas size in CSS pixels. It can reach past the window by less than one game pixel. */
  cssWidth: number;
  cssHeight: number;
}

/**
 * Largest whole scale at which 480×270 fits, in PHYSICAL pixels (below 1× the picture shrinks smoothly).
 * The space left over is filled by showing more of the farm, not by a border (§4): an iPad's 4:3 screen
 * gets a taller picture.
 */
export function computeScale(cssW: number, cssH: number, dpr: number): View {
  // Browsers round the CSS size, so at odd zoom levels the product can miss the real size by a fraction.
  const physW = Math.max(1, Math.round(cssW * dpr)), physH = Math.max(1, Math.round(cssH * dpr));
  const fit = Math.min(physW / T.viewW, physH / T.viewH);
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  const cover = (phys: number, min: number) => Math.max(min, Math.ceil(phys / scale - 1e-6));
  const viewW = cover(physW, T.viewW), viewH = cover(physH, T.viewH);
  return { scale, viewW, viewH, cssWidth: (viewW * scale) / dpr, cssHeight: (viewH * scale) / dpr };
}

export class Platform {
  /** Show the on-screen controls (§5, task T09): on a tablet (iPad), or anywhere with ?touch for trying them out. */
  readonly touchControls = typeof navigator !== 'undefined' && typeof location !== 'undefined' && typeof screen !== 'undefined'
    && (isTablet(tabletEnv()) || new URLSearchParams(location.search).has('touch'));
  scale = 1;
  /** Current picture size in game pixels. */
  viewW: number = T.viewW;
  viewH: number = T.viewH;
  private canvas: HTMLCanvasElement | null = null;
  /** Reads `env(safe-area-inset-*)`: an invisible box padded by the insets. */
  private safeProbe: HTMLElement | null = null;
  private cursorTimer = 0;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private wantWake = false;
  deferredInstall: (Event & { prompt?: () => Promise<void> }) | null = null;
  installed = false;
  onVisibility: ((hidden: boolean) => void) | null = null;
  /** The picture changed size: resize the canvas and the cameras. */
  onResize: ((viewW: number, viewH: number) => void) | null = null;

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.style.imageRendering = 'pixelated';
    const probe = this.safeProbe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
      + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.appendChild(probe);
    const fit = () => this.fit();
    window.addEventListener('resize', fit);
    // Moving the window to another screen changes devicePixelRatio.
    const watchDpr = () => {
      const mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      mq.addEventListener('change', () => { fit(); watchDpr(); }, { once: true });
    };
    watchDpr();
    fit();
    // Hide the mouse pointer after 2 s without movement.
    window.addEventListener('mousemove', () => {
      document.body.classList.remove('no-cursor');
      clearTimeout(this.cursorTimer);
      this.cursorTimer = window.setTimeout(() => document.body.classList.add('no-cursor'), CURSOR_HIDE_MS);
    });
    document.body.classList.add('no-cursor');
    // A long press on a tablet opens system popups (copy, translate, look up) in spite of user-select: none.
    // Cancelling the touch stops them, and double-tap zoom (§5); the game itself reads pointer events.
    for (const t of ['touchstart', 'selectstart', 'contextmenu']) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('visibilitychange', () => {
      this.onVisibility?.(document.hidden);
      if (!document.hidden && this.wantWake) void this.acquireWake();
    });
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.deferredInstall = e; });
    window.addEventListener('appinstalled', () => { this.installed = true; this.deferredInstall = null; });
    this.installed = matchMedia('(display-mode: standalone)').matches;
  }

  fit() {
    if (!this.canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const r = computeScale(window.innerWidth, window.innerHeight, dpr);
    this.scale = r.scale;
    // The safe area before the layout that uses it (the touch controls, task T16). It changes only with the
    // window's size (turning the iPad), which lays the controls out again.
    Object.assign(safeArea, this.measureSafe(r.scale / dpr));
    if (r.viewW !== this.viewW || r.viewH !== this.viewH) {
      this.viewW = r.viewW;
      this.viewH = r.viewH;
      this.onResize?.(r.viewW, r.viewH);
    }
    this.canvas.style.width = `${r.cssWidth}px`;
    this.canvas.style.height = `${r.cssHeight}px`;
  }

  /** The safe area in game pixels (`k`: CSS pixels per game pixel); see `safeArea` in src/input/touch.ts. */
  private measureSafe(k: number): Insets {
    if (!this.safeProbe) return { top: 0, right: 0, bottom: 0, left: 0 };
    const cs = getComputedStyle(this.safeProbe);
    return insetsToGame({ top: parseFloat(cs.paddingTop), right: parseFloat(cs.paddingRight), bottom: parseFloat(cs.paddingBottom), left: parseFloat(cs.paddingLeft) }, k);
  }

  /** Map a mouse event to picture coordinates (0..viewW, 0..viewH), or null if outside. */
  toGame(e: MouseEvent): { x: number; y: number } | null {
    if (!this.canvas) return null;
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * this.viewW;
    const y = ((e.clientY - r.top) / r.height) * this.viewH;
    if (x < 0 || y < 0 || x >= this.viewW || y >= this.viewH) return null;
    return { x, y };
  }

  /** Keep the screen on during play (§7 "Screen awake"): controller input may not count as activity. */
  setKeepAwake(on: boolean) {
    if (on === this.wantWake) return;
    this.wantWake = on;
    if (on) void this.acquireWake();
    else { void this.wakeLock?.release().catch(() => {}); this.wakeLock = null; }
  }

  private async acquireWake() {
    if (this.wakeLock || document.hidden) return;
    try {
      const wl = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void>; addEventListener: (t: string, f: () => void) => void }> } }).wakeLock?.request('screen');
      if (!wl) return;
      this.wakeLock = wl;
      wl.addEventListener('release', () => { this.wakeLock = null; });
      if (!this.wantWake) { void wl.release(); this.wakeLock = null; }
    } catch { /* not allowed now; retried on the next visibility change */ }
  }

  get fullscreen(): boolean { return !!document.fullscreenElement; }

  /** Needs a user gesture; in Chrome/Edge a controller press counts. */
  async setFullscreen(on: boolean): Promise<boolean> {
    try {
      if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (!on && document.fullscreenElement) await document.exitFullscreen();
      return true;
    } catch { return false; }
  }

  get canInstall(): boolean { return !!this.deferredInstall?.prompt; }

  async install(): Promise<void> {
    const e = this.deferredInstall;
    if (!e?.prompt) return;
    await e.prompt();
    this.deferredInstall = null;
  }
}
