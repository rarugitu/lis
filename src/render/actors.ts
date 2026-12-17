/**
 * The characters as placeholder shapes (milestone M1): the fox, its shadow and its facing mark, depth-sorted with
 * the props by their ground position (src/render/iso.ts). The character art replaces them in task T11.
 * Reads the world; never changes it.
 */
import type Phaser from 'phaser';
import type { Fox, Hen } from '../sim/types.ts';
import type { FarmMap } from '../sim/map.ts';
import { T } from '../sim/tuning.ts';
import { sackStage } from '../sim/fox.ts';
import { depthKey, toScreen } from './iso.ts';
import { BOXES, outlineTexture } from './placeholders.ts';

/** Outlines of hidden characters draw above every prop, below the board and the HUD (§4 "never lost"). */
export const D_OUTLINE = 800_000;
/** The middle of a character's body above its feet, pixels (the point that decides whether it is hidden). */
export const FOX_BODY_LIFT = 7;
export const HEN_BODY_LIFT = 5;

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
  /** The sack on the fox's back: hidden when empty, three sizes (§3.4.1, §3.4.2). */
  readonly sack: Phaser.GameObjects.Image;
  /** Ticks left of the sack's bulge after a full-sack pounce (§3.4.3). */
  bulge = 0;
  /** The fox's outline, shown when something hides it (§4). */
  readonly outline: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    this.shadow = scene.add.image(0, 0, 'ph-shadow');
    this.tail = scene.add.image(0, 0, 'ph-tail').setOrigin(0.5, 0.7);
    this.sack = scene.add.image(0, 0, 'ph-sack-1').setOrigin(0.5, 1);
    this.body = scene.add.image(0, 0, 'ph-fox').setOrigin(0.5, 0.85);
    this.nose = scene.add.image(0, 0, 'ph-nose');
    this.outline = scene.add.image(0, 0, outlineTexture(scene, 'ph-fox', '#ffe14d', 'rgba(255,150,60,0.6)')).setDisplayOrigin(9, 14.6).setDepth(D_OUTLINE).setVisible(false);
  }

  /** `hidden`: something stands in front of the fox, so its outline shows over it (§4). */
  update(f: Fox, time: number, hidden = false) {
    const ground = toScreen(f.x, f.y);
    const at = toScreen(f.x, f.y, f.z);
    const d = depthKey(f.x, f.y);
    const lift = Math.min(1, f.z / T.pounceHeight);
    this.shadow.setPosition(Math.round(ground.x), Math.round(ground.y)).setScale(1 - 0.45 * lift).setDepth(d - 2 * EPS);
    // A little bob while running, a wobble while shaking its head.
    const bob = f.state === 'run' ? Math.round(Math.abs(Math.sin(f.stateT * 0.5))) : 0;
    const wob = f.state === 'shake' ? Math.round(Math.sin(f.stateT * 1.2) * 2) : 0;
    this.body.setPosition(Math.round(at.x) + wob, Math.round(at.y) - bob).setDepth(d);
    // The outline texture has a one-pixel border all round: its origin is the body's, one pixel further in.
    this.outline.setVisible(hidden).setPosition(this.body.x, this.body.y);
    const head = screenOffset(f.dirX * 0.32, f.dirY * 0.32);
    // The facing mark sits in front of the body when the fox faces down the screen, behind it when it faces up.
    this.nose.setPosition(Math.round(at.x + head.x) + wob, Math.round(at.y - 6 + head.y * 1.4) - bob).setDepth(d + (head.y >= 0 ? EPS : -EPS));
    const tail = screenOffset(-f.dirX * 0.38, -f.dirY * 0.38);
    this.tail.setPosition(Math.round(at.x + tail.x), Math.round(at.y - 3 + tail.y) - bob + Math.round(Math.sin(time / 180))).setDepth(d + (tail.y >= 0 ? EPS : -EPS));
    const stage = sackStage(f.sack);
    this.sack.setVisible(stage > 0);
    if (stage > 0) {
      // On its back: behind the body when the fox faces down the screen, in front when it faces up. It wiggles.
      const back = screenOffset(-f.dirX * 0.2, -f.dirY * 0.2);
      const wiggle = Math.round(Math.sin(time / 140 + f.sack) * (time % 2000 < 500 ? 1 : 0));
      if (this.bulge > 0) this.bulge--;
      this.sack.setTexture(`ph-sack-${stage}`).setScale(this.bulge > 0 ? 1.25 : 1)
        .setPosition(Math.round(at.x + back.x) + wiggle + wob, Math.round(at.y - 5 + back.y) - bob)
        .setDepth(d + (back.y >= 0 ? 1.5 * EPS : -1.5 * EPS));
    }
  }
}

interface HenSprites { shadow: Phaser.GameObjects.Image; body: Phaser.GameObjects.Image; alert: Phaser.GameObjects.Image; outline: Phaser.GameObjects.Image }

/** The free hens: white shapes, a "!" when alert, sitting when tired, only the head when hiding (§3.3). */
export class HenViews {
  private sprites = new Map<number, HenSprites>();
  private scene: Phaser.Scene;
  private map: FarmMap;
  constructor(scene: Phaser.Scene, map: FarmMap) { this.scene = scene; this.map = map; }

  /** `hidden`: hens near the fox that something hides; they show as outlines (§4). */
  update(hens: readonly Hen[], time: number, hidden: ReadonlySet<number> = new Set()) {
    const seen = new Set<number>();
    for (const h of hens) {
      seen.add(h.id);
      let s = this.sprites.get(h.id);
      if (!s) {
        s = {
          shadow: this.scene.add.image(0, 0, 'ph-shadow').setScale(0.7),
          body: this.scene.add.image(0, 0, 'ph-hen').setOrigin(0.5, 1),
          alert: this.scene.add.image(0, 0, 'ph-alert').setOrigin(0.5, 1),
          outline: this.scene.add.image(0, 0, 'ph-hen').setOrigin(0.5, 1).setDepth(D_OUTLINE).setVisible(false),
        };
        this.sprites.set(h.id, s);
      }
      const p = toScreen(h.x, h.y);
      const d = depthKey(h.x, h.y);
      const px = Math.round(p.x), py = Math.round(p.y);
      const right = toScreen(h.dirX, h.dirY).x - toScreen(0, 0).x >= 0;
      s.body.setFlipX(!right);
      if (h.state === 'hide') {
        // Only the head, above the leaves of its bush or wheat.
        const t = this.map.tiles[Math.floor(h.y)]?.[Math.floor(h.x)];
        const kind = t?.ground === 'wheat' ? 'wheat' : 'bush';
        const top = BOXES[kind]?.h ?? 6;
        const peek = Math.round(Math.sin(time / 300 + h.id) * 1);
        s.body.setTexture('ph-hen-head').setPosition(px, py - top + 2 + peek).setDepth(d + 0.01);
        s.shadow.setVisible(false);
      } else {
        const tex = h.state === 'tired' ? 'ph-hen-tired' : h.state === 'peck' && !h.goal && (h.wait + h.id) % 40 < 12 ? 'ph-hen-peck' : 'ph-hen';
        // Running hens bob; tired hens pant.
        const bob = h.state === 'flee' || h.state === 'released' ? Math.round(Math.abs(Math.sin(h.stateT * 0.6))) : 0;
        s.body.setTexture(tex).setPosition(px, py - bob).setDepth(d);
        if (h.state === 'tired') s.body.setScale(1, 1 + 0.08 * Math.sin(time / 110));
        else s.body.setScale(1);
        s.shadow.setVisible(true).setPosition(px, py).setDepth(d - 2 * EPS);
      }
      s.alert.setVisible(h.state === 'alert').setPosition(px, py - 14).setDepth(d + 2 * EPS);
      const out = hidden.has(h.id) && h.state !== 'hide';
      s.outline.setVisible(out);
      if (out) s.outline.setTexture(outlineTexture(this.scene, s.body.texture.key, '#ffffff', 'rgba(255,255,255,0.45)')).setDisplayOrigin(7, 13).setFlipX(s.body.flipX).setScale(s.body.scaleX, s.body.scaleY).setPosition(s.body.x, s.body.y);
    }
    for (const [id, s] of this.sprites) {
      if (seen.has(id)) continue;
      s.shadow.destroy(); s.body.destroy(); s.alert.destroy(); s.outline.destroy();
      this.sprites.delete(id);
    }
  }
}
