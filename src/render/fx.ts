/**
 * Short effects on world events (T11, PRD §3.3.4, §3.5.3, Appendix B.5): a puff of feathers on a catch, dust where
 * the fox leaps and lands, sparkles and little hearts when the count is exactly right. Each is a sprite that plays
 * its sheet's animation once (hearts float up while they beat) and removes itself. Sparkles are spaced so that
 * nothing flashes more than 3 times per second (T11). Reads events; never changes the world.
 *
 * Reduce motion (setting, D63, D66): no dust and no sparkles; hearts stay where they appear, one at each spot,
 * instead of floating up in a row. The puff of feathers stays, short and in place, since it is how a catch and a
 * release are seen (§6: every event is both seen and heard).
 */
import type Phaser from 'phaser';
import type { App } from '../app/app.ts';
import { getSpec } from '../assets/spec.ts';
import { depthKey, toScreen } from './iso.ts';
import { animLength, pickFrame, showFrame, type CharacterAsset } from './sheets.ts';

/** Above the characters at the same spot. */
const ABOVE = 0.5;
/** At least this long between two sparkles anywhere, ms (under 3 per second). */
export const SPARKLE_GAP_MS = 350;

/** Does the parent's "reduce motion" setting hold (D63, D66)? Read live, so a change applies at once. */
export const calm = (scene: Phaser.Scene): boolean => !!(scene.registry.get('app') as App | undefined)?.settings.reduceMotion;

interface Live { obj: Phaser.GameObjects.Sprite; id: CharacterAsset; anim: string; born: number; life: number; x: number; y: number; rise: number }

export class Effects {
  private scene: Phaser.Scene;
  private live: Live[] = [];
  private queue: { at: number; fn: () => void }[] = [];
  private lastSparkle = -Infinity;
  /** Effects started so far (tests). */
  spawned = 0;

  constructor(scene: Phaser.Scene) { this.scene = scene; }

  /** Play an effect at a world pixel with a depth; `rise` floats it up (px over its life), `life` keeps it longer. */
  spawn(id: CharacterAsset, x: number, y: number, depth: number, now: number, opts: { rise?: number; life?: number } = {}) {
    const anim = getSpec(id).anims[0].name;
    const obj = this.scene.add.sprite(Math.round(x), Math.round(y), id).setDepth(depth);
    const fx: Live = { obj, id, anim, born: now, life: opts.life ?? animLength(id, anim), x, y, rise: opts.rise ?? 0 };
    showFrame(obj, id, pickFrame(id, anim, 0));
    this.live.push(fx);
    this.spawned++;
  }

  /** Run `fn` after `delay` ms. */
  later(now: number, delay: number, fn: () => void) { this.queue.push({ at: now + delay, fn }); }

  /** A sparkle, unless one appeared less than SPARKLE_GAP_MS ago (then it waits its turn). None in reduce motion. */
  sparkle(x: number, y: number, depth: number, now: number) {
    if (calm(this.scene)) return;
    const at = Math.max(now, this.lastSparkle + SPARKLE_GAP_MS);
    this.lastSparkle = at;
    if (at <= now) this.spawn('fx-sparkle', x, y, depth, now);
    else this.later(now, at - now, () => this.spawn('fx-sparkle', x, y, depth, at));
  }

  /** Feathers where a hen was caught (ground tiles). */
  feathers(gx: number, gy: number, now: number) {
    const p = toScreen(gx, gy);
    this.spawn('fx-feathers', p.x, p.y, depthKey(gx, gy) + ABOVE, now);
  }

  /** Dust at the fox's feet. None in reduce motion. */
  dust(gx: number, gy: number, now: number) {
    if (calm(this.scene)) return;
    const p = toScreen(gx, gy);
    for (const dx of [-6, 6]) this.spawn('fx-dust', p.x + dx, p.y + 1, depthKey(gx, gy) + ABOVE, now);
  }

  /** Hearts floating up from a ground point, one after another; in reduce motion one heart that stays put. */
  hearts(gx: number, gy: number, height: number, now: number, n = 3) {
    const p = toScreen(gx, gy);
    if (calm(this.scene)) { this.spawn('fx-heart', p.x, p.y - height, depthKey(gx, gy) + ABOVE, now, { life: 1100 }); return; }
    for (let i = 0; i < n; i++) {
      this.later(now, i * 260, () => this.spawn('fx-heart', p.x + (i - (n - 1) / 2) * 7, p.y - height, depthKey(gx, gy) + ABOVE, now + i * 260, { rise: 14, life: 1100 }));
    }
  }

  update(now: number) {
    for (const q of this.queue.filter((x) => x.at <= now)) q.fn();
    this.queue = this.queue.filter((x) => x.at > now);
    this.live = this.live.filter((fx) => {
      const age = now - fx.born;
      if (age >= fx.life) { fx.obj.destroy(); return false; }
      showFrame(fx.obj, fx.id, pickFrame(fx.id, fx.anim, age));
      if (fx.rise) fx.obj.setY(Math.round(fx.y - (fx.rise * age) / fx.life)).setAlpha(age > fx.life * 0.7 ? 0.6 : 1);
      return true;
    });
  }
}
