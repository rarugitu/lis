/**
 * The characters as placeholder shapes (milestone M1): the fox, its shadow and its facing mark, depth-sorted with
 * the props by their ground position (src/render/iso.ts). The character art replaces them in task T11.
 * Reads the world; never changes it.
 */
import type Phaser from 'phaser';
import type { Fox } from '../sim/types.ts';
import { T } from '../sim/tuning.ts';
import { depthKey, toScreen } from './iso.ts';

/** Small depth offsets that keep the parts of one character in order. */
const EPS = 0.001;

/** Screen offset in pixels of a ground offset (dx, dy) from (x, y). */
function screenOffset(dx: number, dy: number) {
  const a = toScreen(0, 0), b = toScreen(dx, dy);
  return { x: b.x - a.x, y: b.y - a.y };
}

export class FoxView {
  readonly shadow: Phaser.GameObjects.Image;
  readonly body: Phaser.GameObjects.Image;
  readonly nose: Phaser.GameObjects.Image;
  readonly tail: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    this.shadow = scene.add.image(0, 0, 'ph-shadow');
    this.tail = scene.add.image(0, 0, 'ph-tail').setOrigin(0.5, 0.7);
    this.body = scene.add.image(0, 0, 'ph-fox').setOrigin(0.5, 0.85);
    this.nose = scene.add.image(0, 0, 'ph-nose');
  }

  update(f: Fox, time: number) {
    const ground = toScreen(f.x, f.y);
    const at = toScreen(f.x, f.y, f.z);
    const d = depthKey(f.x, f.y);
    const lift = Math.min(1, f.z / T.pounceHeight);
    this.shadow.setPosition(Math.round(ground.x), Math.round(ground.y)).setScale(1 - 0.45 * lift).setDepth(d - 2 * EPS);
    // A little bob while running, a wobble while shaking its head.
    const bob = f.state === 'run' ? Math.round(Math.abs(Math.sin(f.stateT * 0.5))) : 0;
    const wob = f.state === 'shake' ? Math.round(Math.sin(f.stateT * 1.2) * 2) : 0;
    this.body.setPosition(Math.round(at.x) + wob, Math.round(at.y) - bob).setDepth(d);
    const head = screenOffset(f.dirX * 0.32, f.dirY * 0.32);
    // The facing mark sits in front of the body when the fox faces down the screen, behind it when it faces up.
    this.nose.setPosition(Math.round(at.x + head.x) + wob, Math.round(at.y - 6 + head.y * 1.4) - bob).setDepth(d + (head.y >= 0 ? EPS : -EPS));
    const tail = screenOffset(-f.dirX * 0.38, -f.dirY * 0.38);
    this.tail.setPosition(Math.round(at.x + tail.x), Math.round(at.y - 3 + tail.y) - bob + Math.round(Math.sin(time / 180))).setDepth(d + (tail.y >= 0 ? EPS : -EPS));
  }
}
