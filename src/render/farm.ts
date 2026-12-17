/**
 * The farm scene (PRD §4). For now a placeholder: the picture filled with one colour and a small "Lis" label.
 * Task T03 draws the isometric farm here.
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';

export class FarmScene extends Phaser.Scene {
  private label!: Phaser.GameObjects.Text;

  constructor() { super('farm'); }

  get app(): App { return this.registry.get('app') as App; }

  create() {
    this.cameras.main.setBackgroundColor('#4f8a3c');
    this.label = this.add.text(0, 0, 'Lis', { fontFamily: 'system-ui, sans-serif', fontSize: '16px', color: '#fbf7ef' })
      .setOrigin(0.5).setResolution(1);
    this.place();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.place());
  }

  update(time: number, delta: number) {
    this.app.frame(time, delta);
  }

  private place() {
    this.label.setPosition(Math.round(this.scale.width / 2), Math.round(this.scale.height / 2));
  }
}
