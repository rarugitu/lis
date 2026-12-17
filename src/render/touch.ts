/**
 * The iPad's on-screen controls (PRD §5, D8, task T09), ported from Żaba: draws the direction wheel, the pounce
 * button (it shows the give picture at the gate), the release and sack buttons and pause, and turns fingers into
 * presses. A tap anywhere else on the farm is tap-to-move: the app works out whether it meant a spot, a hen or the
 * gate (src/sim/tapmove.ts). Placeholder pictures until T12.
 */
import type Phaser from 'phaser';
import type { App } from '../app/app.ts';
import { TOUCH_KEY } from '../input/input.ts';
import { touchLayout, touchTarget, wheelDirs, type Dir, type TouchBtn, type TouchLayout } from '../input/touch.ts';
import { toGround, toScreen } from './iso.ts';
import { HEN_BODY_LIFT } from './actors.ts';
import { D_HUD } from './hud.ts';

/** The pictures on the buttons (§5: pictures, not words): the fox pouncing, a hen hopping out, the sack. */
const PICTURE: Record<TouchBtn, { key: string; scale: number }> = {
  south: { key: 'ph-fox', scale: 2 },
  west: { key: 'ph-pic-release', scale: 1 },
  north: { key: 'ph-sack-3', scale: 1 },
};

type Img = Phaser.GameObjects.Image;

export class TouchControls {
  private scene: Phaser.Scene;
  private app: App;
  layout: TouchLayout;
  private wheel: Img;
  private lit = new Map<Dir, Img>();
  private buttons = new Map<TouchBtn, { base: Img; pic: Img }>();
  private pause: Img;
  /** Where a tap-to-move run is going, on the ground. */
  readonly marker: Img;
  /** Fingers steering on the wheel, with their current directions. */
  private steering = new Map<number, Dir[]>();
  private size = { w: 0, h: 0 };

  constructor(scene: Phaser.Scene, app: App) {
    this.scene = scene;
    this.app = app;
    app.input.touch.enabled = true;
    const fixed = (img: Img, dz: number) => img.setScrollFactor(0).setDepth(D_HUD + dz);
    this.wheel = fixed(scene.add.image(0, 0, 'ph-wheel'), 8);
    for (const d of ['up', 'down', 'left', 'right'] as const) this.lit.set(d, fixed(scene.add.image(0, 0, `ph-wheel-${d}`), 8.1));
    for (const btn of Object.keys(PICTURE) as TouchBtn[]) {
      const big = btn === 'south';
      this.buttons.set(btn, { base: fixed(scene.add.image(0, 0, big ? 'ph-btn-big' : 'ph-btn-small'), 8), pic: fixed(scene.add.image(0, 0, PICTURE[btn].key).setScale(PICTURE[btn].scale), 8.1) });
    }
    this.pause = fixed(scene.add.image(0, 0, 'ph-pause'), 8);
    this.marker = scene.add.image(0, 0, 'ph-tap').setOrigin(0.5, 0).setDepth(-999_998).setVisible(false);
    this.layout = touchLayout(scene.scale.width, scene.scale.height);
    this.resize();

    const canvas = scene.game.canvas;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, (e) => { this.steering.delete(e.pointerId); app.input.touch.release(e.pointerId); });
  }

  /** Lay the controls out for the picture's size. */
  resize() {
    const { width: w, height: h } = this.scene.scale;
    this.size = { w, h };
    const l = this.layout = touchLayout(w, h);
    this.wheel.setPosition(l.wheel.x, l.wheel.y);
    for (const img of this.lit.values()) img.setPosition(l.wheel.x, l.wheel.y);
    this.pause.setPosition(l.pause.x, l.pause.y);
    for (const { btn, x, y } of l.buttons) { const b = this.buttons.get(btn)!; b.base.setPosition(x, y); b.pic.setPosition(x, y); }
  }

  private down(e: PointerEvent) {
    // The title and the menus take their own taps (src/render/ui.ts, task T15): no presses, no tap-to-move.
    if (this.app.screen !== 'play') return;
    const p = this.app.platform.toGame(e);
    if (!p) return;
    const { world, input } = this.app;
    const target = touchTarget(this.layout, p.x, p.y);
    if (target === 'pause') input.touch.press(e.pointerId, ['start']);
    else if (target === 'wheel') this.steer(e.pointerId, p);
    else if (target) input.touch.press(e.pointerId, [target]);
    // Off the controls: while the sack view or the evening is up a tap is any button (it closes the view, or starts
    // the next day when the evening is done); on the farm it is tap-to-move. Nothing while the farmer counts (D21).
    else if (world.sackView) input.touch.press(e.pointerId, ['north']);
    else if (world.evening) input.touch.press(e.pointerId, ['south']);
    else if (!world.delivery) {
      const cam = this.scene.cameras.main;
      const sx = cam.scrollX + p.x, sy = cam.scrollY + p.y;
      this.app.tapAt(toGround(sx, sy), toGround(sx, sy + HEN_BODY_LIFT));
    }
  }

  private move(e: PointerEvent) {
    if (!this.steering.has(e.pointerId)) return;
    const p = this.app.platform.toGame(e);
    if (p) this.steer(e.pointerId, p);
  }

  private steer(finger: number, p: { x: number; y: number }) {
    const { x, y } = this.layout.wheel;
    const dirs = wheelDirs(p.x - x, p.y - y, this.steering.get(finger) ?? []);
    this.steering.set(finger, dirs);
    this.app.input.touch.press(finger, dirs);
  }

  /** Once per frame. */
  update(time: number) {
    const app = this.app, world = app.world;
    if (this.scene.scale.width !== this.size.w || this.scene.scale.height !== this.size.h) this.resize();
    if (app.hidden) { this.steering.clear(); app.input.touch.clear(); }
    const held = app.input.touch.held;
    // Two fingers can press opposite quarters; they cancel out, as they do for the fox.
    for (const [d, img] of this.lit) {
      const opp = d === 'up' ? 'down' : d === 'down' ? 'up' : d === 'left' ? 'right' : 'left';
      img.setVisible(held.has(d) && !held.has(opp));
    }
    const give = world.canGive();
    for (const [btn, b] of this.buttons) {
      const big = btn === 'south';
      b.base.setTexture(`${big ? 'ph-btn-big' : 'ph-btn-small'}${held.has(btn) ? '-down' : ''}`);
      // At the gate with hens the big button shows the give picture, and gently pulses (§3.5.1).
      if (big) b.pic.setTexture(give ? 'ph-give' : 'ph-fox').setScale(give ? 2 + 0.15 * Math.sin(time / 150) : 2);
    }
    this.updateMarker(time);
    this.fade();
  }

  /** A ring on the ground where a tap-to-move run is going: the spot, the chased hen, or the gate. */
  private updateMarker(time: number) {
    const { world, tapMove } = this.app;
    const g = tapMove.goal;
    const at = !g ? null : g.kind === 'ground' ? tapMove.path.at(-1) ?? null : g.kind === 'gate' ? world.gate : world.hen(g.id) ?? null;
    this.marker.setVisible(!!at);
    if (!at) return;
    const p = toScreen(at.x, at.y);
    this.marker.setPosition(Math.round(p.x), Math.round(p.y - 8)).setAlpha(0.6 + 0.3 * Math.sin(time / 120));
  }

  /**
   * See-through while the fox is underneath, and fainter while a controller or the keyboard drives the fox (a
   * controller press takes the emphasis away from the touch controls, as in Żaba).
   */
  private fade() {
    const { world, input } = this.app;
    const cam = this.scene.cameras.main;
    const f = toScreen(world.fox.x, world.fox.y, world.fox.z);
    const fox = { x: f.x - cam.scrollX, y: f.y - 6 - cam.scrollY };
    const inUse = input.active === TOUCH_KEY || input.active === null;
    const ease = (imgs: Img[], c: { x: number; y: number; r: number }) => {
      const covered = Math.hypot(fox.x - c.x, fox.y - c.y) < c.r + 6;
      const target = covered ? 0.35 : inUse ? 0.95 : 0.45;
      for (const img of imgs) img.setAlpha(img.alpha + (target - img.alpha) * 0.2);
    };
    ease([this.wheel, ...this.lit.values()], this.layout.wheel);
    ease([this.pause], this.layout.pause);
    for (const c of this.layout.buttons) { const b = this.buttons.get(c.btn)!; ease([b.base, b.pic], c); }
  }

  /** Alpha of the wheel (for tests): high while the touch screen drives the fox. */
  get emphasis(): number { return this.wheel.alpha; }
}
