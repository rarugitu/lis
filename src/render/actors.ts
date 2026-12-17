/**
 * The fox and the free hens, drawn from the generated sheets (T11, PRD §3.2–§3.4, Appendix B.5): facing from the
 * sim's 8 directions (NW, W and SW mirrored, D31), the animation from the sim's state and events (anims.ts), the
 * sack on the fox's back by its size stage, shadows that shrink as the fox leaps, and hens hiding with only the
 * head over the leaves. Depth-sorted with the props by their ground position (src/render/iso.ts).
 * Reads the world; never changes it.
 */
import type Phaser from 'phaser';
import type { Fox, Hen } from '../sim/types.ts';
import type { FarmMap } from '../sim/map.ts';
import type { World } from '../sim/world.ts';
import { sackStage } from '../sim/fox.ts';
import { depthKey, toScreen } from './iso.ts';
import { foxAnim, foxShadow, henAnim, sackVariant, type FoxOneShot } from './anims.ts';
import { pickFrame, pointOf, showFrame } from './sheets.ts';
import { frameIndex, getSpec } from '../assets/spec.ts';
import { outlineSheet } from './sheets.ts';
import { uiImage } from './ui-art.ts';
import { calm } from './fx.ts';

/** Outlines of hidden characters draw above every prop, below the board and the HUD (§4 "never lost"). */
export const D_OUTLINE = 800_000;
/** The middle of a character's body above its feet, pixels (the point that decides whether it is hidden). */
export const FOX_BODY_LIFT = 7;
export const HEN_BODY_LIFT = 5;

/** Small depth offsets that keep the parts of one character in order. */
const EPS = 0.001;

/**
 * The sack wriggles in short bursts (§3.4.2): this long out of every `SACK_CYCLE` ms, and after a catch. In reduce
 * motion it keeps still (D66); its size still shows how full it is.
 */
const SACK_WRIGGLE = 540;
const SACK_CYCLE = 2600;

export class FoxView {
  readonly shadow: Phaser.GameObjects.Image;
  readonly body: Phaser.GameObjects.Sprite;
  /** The sack on the fox's back: hidden when empty, three sizes (§3.4.1, §3.4.2). */
  readonly sack: Phaser.GameObjects.Sprite;
  /** Time of the last catch or full-sack bounce: the sack wriggles hard for a moment (§3.4.3). */
  private jiggleAt = -Infinity;
  private oneShot: FoxOneShot | null = null;
  /** The fox's outline, shown when something hides it (§4): the same frame as the body, as a ring. */
  readonly outline: Phaser.GameObjects.Sprite;
  /** What the fox shows now (tests and screenshots). */
  anim = 'idle';

  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.shadow = scene.add.image(0, 0, 'shadow-fox', 0).setOrigin(0.5, 0.5);
    this.sack = scene.add.sprite(0, 0, 'fox-sack', 0);
    this.body = scene.add.sprite(0, 0, 'fox', 0);
    this.outline = scene.add.sprite(0, 0, outlineSheet(scene, 'fox', '#ffe14d', 'rgba(255,150,60,0.6)'), 0).setDepth(D_OUTLINE).setVisible(false);
  }

  /** A hen just went in or bounced off a full sack. */
  jiggle(now: number) { this.jiggleAt = now; }
  /** One hen was let out (§3.4.5): the fox looks back as it hops out. */
  released(now: number) { this.oneShot = { anim: 'release', at: now }; }

  /** `hidden`: something stands in front of the fox, so its outline shows over it (§4). */
  update(world: World, now: number, hidden = false) {
    const f: Fox = world.fox;
    const ground = toScreen(f.x, f.y);
    const at = toScreen(f.x, f.y, f.z);
    const d = depthKey(f.x, f.y);
    const pick = foxAnim(f, { now, delivery: world.delivery, sackT: world.sackView?.t ?? null, evening: !!world.evening, oneShot: this.oneShot });
    this.anim = pick.anim;
    const fr = pickFrame('fox', pick.anim, pick.ms, world.evening ? 'S' : f.facing, null, pick.frame);
    // After a miss the fox shakes its head (§3.2.3): a quick side-to-side of its idle frames.
    const shake = f.state === 'shake' && pick.anim === 'idle' ? (Math.floor(now / 100) % 2 ? 1 : -1) : 0;
    showFrame(this.body, 'fox', fr);
    this.body.setPosition(Math.round(at.x) + shake, Math.round(at.y)).setDepth(d);
    this.outline.setVisible(hidden);
    if (hidden) { showFrame(this.outline, 'fox', fr); this.outline.setPosition(this.body.x, this.body.y); }
    const shadowSpec = getSpec('shadow-fox');
    this.shadow.setFrame(frameIndex(shadowSpec, 'still', 0, null, foxShadow(f.z))).setPosition(Math.round(ground.x), Math.round(ground.y)).setDepth(d - 2 * EPS);

    const variant = sackVariant(sackStage(f.sack));
    this.sack.setVisible(!!variant);
    if (variant) {
      const p = pointOf('fox', pick.anim, fr, 'sack') ?? { x: 0, y: -10 };
      const still = calm(this.scene);
      const hard = !still && now - this.jiggleAt < 400;
      const wriggle = !still && (hard || (now + f.sack * 311) % SACK_CYCLE < SACK_WRIGGLE);
      showFrame(this.sack, 'fox-sack', pickFrame('fox-sack', wriggle ? 'wriggle' : 'still', now - (hard ? this.jiggleAt : 0), 'S', variant));
      // On its back: behind the fox when it faces down the screen, in front of it when it faces across or away.
      const away = fr.facing === 'S' || fr.facing === 'SE';
      this.sack.setFlipX(fr.flip).setPosition(Math.round(at.x) + p.x + shake, Math.round(at.y) + p.y + 3).setDepth(d + (away ? -EPS : EPS));
    }
  }
}

interface HenSprites { shadow: Phaser.GameObjects.Image; body: Phaser.GameObjects.Sprite; alert: Phaser.GameObjects.Image; outline: Phaser.GameObjects.Sprite }

/** The free hens (§3.3): white hens on the sheet, a "!" when alert, sitting when tired, only the head when hiding. */
export class HenViews {
  private sprites = new Map<number, HenSprites>();
  private scene: Phaser.Scene;
  private map: FarmMap;
  constructor(scene: Phaser.Scene, map: FarmMap) { this.scene = scene; this.map = map; }

  /** `hidden`: hens near the fox that something hides; they show as outlines (§4). */
  update(hens: readonly Hen[], now: number, hidden: ReadonlySet<number> = new Set()) {
    const seen = new Set<number>();
    for (const h of hens) {
      seen.add(h.id);
      let s = this.sprites.get(h.id);
      if (!s) {
        s = {
          shadow: this.scene.add.image(0, 0, 'shadow-hen', 0),
          body: this.scene.add.sprite(0, 0, 'hen', 0),
          alert: uiImage(this.scene, 0, 0, 'ui-alert'),
          outline: this.scene.add.sprite(0, 0, outlineSheet(this.scene, 'hen', '#ffffff', 'rgba(255,255,255,0.45)'), 0).setDepth(D_OUTLINE).setVisible(false),
        };
        this.sprites.set(h.id, s);
      }
      const p = toScreen(h.x, h.y);
      let d = depthKey(h.x, h.y);
      let px = Math.round(p.x), py = Math.round(p.y);
      const pick = henAnim(h, now);
      const fr = pickFrame('hen', pick.anim, pick.ms, h.facing, null, pick.frame);
      showFrame(s.body, 'hen', fr);
      if (h.state === 'hide') {
        // Only the head, over the leaves of its bush or the ears of the wheat, in front of them.
        const tx = Math.floor(h.cover?.x ?? h.x), ty = Math.floor(h.cover?.y ?? h.y);
        const wheat = this.map.tiles[ty]?.[tx]?.ground === 'wheat';
        py -= wheat ? 7 : 9;
        d = depthKey(tx + 0.5, ty + 0.5) + 0.05;
      }
      s.body.setPosition(px, py).setDepth(d);
      s.shadow.setVisible(h.state !== 'hide').setPosition(px, Math.round(p.y)).setDepth(d - 2 * EPS);
      s.alert.setVisible(h.state === 'alert').setPosition(px, py - 14).setDepth(d + 2 * EPS);
      const out = hidden.has(h.id) && h.state !== 'hide';
      s.outline.setVisible(out);
      if (out) { showFrame(s.outline, 'hen', fr); s.outline.setPosition(s.body.x, s.body.y); }
    }
    for (const [id, s] of this.sprites) {
      if (seen.has(id)) continue;
      s.shadow.destroy(); s.body.destroy(); s.alert.destroy(); s.outline.destroy();
      this.sprites.delete(id);
    }
  }

  /** The hen sprite with this id (tests). */
  sprite(id: number) { return this.sprites.get(id)?.body ?? null; }
}
