/**
 * Screen-space overlays drawn over the farm with placeholder shapes (milestone M1): the sack view (§3.4.4).
 * Kids never read: only pictures, digits and dots. The UI art replaces the shapes in task T12; the per-level
 * layouts come with task T08.
 */
import type Phaser from 'phaser';
import type { World } from '../sim/world.ts';
import { T } from '../sim/tuning.ts';

/** Above the farm and its characters. */
export const D_HUD = 2_000_000;

export class Hud {
  private scene: Phaser.Scene;
  private dim: Phaser.GameObjects.Rectangle;
  private panel: Phaser.GameObjects.Rectangle;
  private sackHens: Phaser.GameObjects.Image[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const fixed = <O extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: O, depth = 0) => { o.setScrollFactor(0); o.setDepth(D_HUD + depth); return o; };
    this.dim = fixed(scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.55).setOrigin(0, 0));
    this.panel = fixed(scene.add.rectangle(0, 0, 10, 10, 0xa8743c).setStrokeStyle(2, 0x5c3a1a), 1);
    for (let i = 0; i < T.sack_capacity; i++) this.sackHens.push(fixed(scene.add.image(0, 0, 'ph-hen').setScale(2), 2));
  }

  update(world: World, _time: number) {
    const w = this.scene.scale.width, h = this.scene.scale.height;
    this.updateSackView(world, w, h);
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
}
