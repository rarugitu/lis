/**
 * Screen-space overlays drawn over the farm with placeholder shapes (milestone M1): a small copy of the task board
 * in the corner (§3.1.3), the eggs and the day's progress (§3.6), the sack view (§3.4.4) and the evening scene
 * (§3.6.3). Kids never read: only pictures, digits and dots. The UI art replaces the shapes in task T12; the
 * per-level layouts and the corner ten-frame of level 1 come with task T08.
 */
import type Phaser from 'phaser';
import type { World } from '../sim/world.ts';
import { T } from '../sim/tuning.ts';
import { Digits } from './digits.ts';

/** Above the farm and its characters. */
export const D_HUD = 2_000_000;

type Fixed = Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth;

export class Hud {
  private scene: Phaser.Scene;
  // Corner board
  private corner: Phaser.GameObjects.Rectangle;
  private cornerDigit: Digits;
  private cornerDots: Phaser.GameObjects.Image[] = [];
  // Eggs and the day
  private eggIcon: Phaser.GameObjects.Image;
  private eggDigits: Digits;
  private goldIcon: Phaser.GameObjects.Image;
  private goldDigits: Digits;
  private dayDots: Phaser.GameObjects.Image[] = [];
  // Sack view
  private dim: Phaser.GameObjects.Rectangle;
  private panel: Phaser.GameObjects.Rectangle;
  private sackHens: Phaser.GameObjects.Image[] = [];
  // Evening
  private night: Phaser.GameObjects.Rectangle;
  private nightEggs: Phaser.GameObjects.Image[] = [];
  private nightDigits: Digits;
  private next: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const fixed = <O extends Fixed>(o: O, depth = 0) => { o.setScrollFactor(0); o.setDepth(D_HUD + depth); return o; };
    this.corner = fixed(scene.add.rectangle(4, 4, 10, 10, 0xc89a5a).setOrigin(0, 0).setStrokeStyle(2, 0x6a4420));
    this.cornerDigit = new Digits(scene, 2, D_HUD + 1, true);
    for (let i = 0; i < 10; i++) this.cornerDots.push(fixed(scene.add.image(0, 0, 'ph-dot'), 1));
    this.eggIcon = fixed(scene.add.image(0, 0, 'ph-egg'));
    this.eggDigits = new Digits(scene, 2, D_HUD, true);
    this.goldIcon = fixed(scene.add.image(0, 0, 'ph-egg-gold'));
    this.goldDigits = new Digits(scene, 2, D_HUD, true);
    for (let i = 0; i < T.tasks_per_day; i++) this.dayDots.push(fixed(scene.add.image(0, 0, 'ph-egg').setScale(0.75)));

    this.dim = fixed(scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.55).setOrigin(0, 0), 10);
    this.panel = fixed(scene.add.rectangle(0, 0, 10, 10, 0xa8743c).setStrokeStyle(2, 0x5c3a1a), 11);
    for (let i = 0; i < T.sack_capacity; i++) this.sackHens.push(fixed(scene.add.image(0, 0, 'ph-hen').setScale(2), 12));

    this.night = fixed(scene.add.rectangle(0, 0, 10, 10, 0x101838, 0.72).setOrigin(0, 0), 20);
    for (let i = 0; i < T.tasks_per_day; i++) this.nightEggs.push(fixed(scene.add.image(0, 0, 'ph-egg').setScale(3), 21));
    this.nightDigits = new Digits(scene, 5, D_HUD + 21, true);
    this.next = fixed(scene.add.image(0, 0, 'ph-next').setScale(2), 21);
  }

  update(world: World, time: number) {
    const w = this.scene.scale.width, h = this.scene.scale.height;
    this.updateCorner(world);
    this.updateEggs(world, w);
    this.updateSackView(world, w, h);
    this.updateEvening(world, w, h, time);
  }

  /** The task in the corner while hunting (§3.1.3): the digit and N dots in rows of five. */
  private updateCorner(world: World) {
    const n = world.task?.n ?? world.delivery?.task.n ?? 0;
    const on = n > 0 && !world.evening;
    const rows = n > 5 ? 2 : 1;
    const gx = 8 + this.cornerDigit.width('10') + 5;
    const hgt = Math.max(this.cornerDigit.height + 8, rows * 8 + 8);
    this.corner.setVisible(on).setSize(gx - 4 + 5 * 8 + 3, hgt);
    if (on) this.cornerDigit.show(String(n), 8 + this.cornerDigit.width('10') / 2, 4 + (hgt - this.cornerDigit.height) / 2, 'center');
    else this.cornerDigit.hide();
    this.cornerDots.forEach((d, i) => d.setVisible(on && i < n).setPosition(gx + (i % 5) * 8 + 4, 4 + (hgt - rows * 8) / 2 + Math.floor(i / 5) * 8 + 4));
  }

  /** Egg totals in the top-right corner, and today's eggs as a row below them (§3.6). */
  private updateEggs(world: World, w: number) {
    const p = world.progress;
    const right = w - 6;
    const eggText = String(p.eggs), goldText = String(p.golden);
    this.goldDigits.show(goldText, right, 6, 'right');
    this.goldIcon.setPosition(right - this.goldDigits.width(goldText) - 8, 13);
    const ex = right - this.goldDigits.width(goldText) - 20;
    this.eggDigits.show(eggText, ex, 6, 'right');
    this.eggIcon.setPosition(ex - this.eggDigits.width(eggText) - 8, 13);
    this.dayDots.forEach((d, i) => {
      const egg = p.dayEggs[i];
      d.setPosition(right - 4 - (T.tasks_per_day - 1 - i) * 9, 30).setTexture(egg === 'golden' ? 'ph-egg-gold' : 'ph-egg').setAlpha(egg ? 1 : 0.25).setTint(egg ? 0xffffff : 0x000000);
    });
  }

  /** The sack view (§3.4.4): the hens in rows of five, a third row for 11–12. Layout per level is task T08's. */
  private updateSackView(world: World, w: number, h: number) {
    const open = !!world.sackView;
    this.dim.setVisible(open).setSize(w, h);
    this.panel.setVisible(open);
    const n = world.fox.sack;
    const cell = 30, rows = Math.max(1, Math.ceil(n / 5));
    this.panel.setSize(5 * cell + 16, rows * cell + 16).setPosition(Math.round(w / 2), Math.round(h / 2));
    this.sackHens.forEach((img, i) => {
      img.setVisible(open && i < n);
      const r = Math.floor(i / 5), c = i % 5;
      img.setPosition(Math.round(w / 2 + (c - 2) * cell), Math.round(h / 2 + (r - (rows - 1) / 2) * cell));
    });
  }

  /** The evening (§3.6.3): the day's eggs appear one by one with their count; then a button goes on. */
  private updateEvening(world: World, w: number, h: number, time: number) {
    const e = world.evening;
    this.night.setVisible(!!e).setSize(w, h);
    const n = e?.eggs.length ?? 0;
    this.nightEggs.forEach((img, i) => {
      img.setVisible(!!e && i < (e?.shown ?? 0)).setTexture(e?.eggs[i] === 'golden' ? 'ph-egg-gold' : 'ph-egg')
        .setPosition(Math.round(w / 2 + (i - (n - 1) / 2) * 34), Math.round(h / 2 + 10));
    });
    if (e && e.shown > 0) this.nightDigits.show(String(e.shown), w / 2, h / 2 - 60, 'center');
    else this.nightDigits.hide();
    const ready = !!e && e.done && e.t >= world.eveningDoneAt() + T.eveningHoldTicks;
    this.next.setVisible(ready).setPosition(Math.round(w / 2), Math.round(h - 40)).setScale(2 + 0.2 * Math.sin(time / 200));
  }
}
