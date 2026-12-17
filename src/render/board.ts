/**
 * The farm's furniture for tasks and deliveries (the board as placeholders until T12; the farmer and the hens in
 * the coop yard drawn from their sheets, T11): the farmer, his
 * task board with the digit and the ten-frame of dots (§3.1.2), the count playing hen by hen with extras beside
 * the board (§3.5.2, §3.5.3), the glowing gate spot and the give prompt (§3.5.1), and the hens in the coop yard
 * (§3.6.2). Reads the world; never changes it. What each counting level shows follows src/sim/levels.ts (§6, T08).
 */
import type Phaser from 'phaser';
import type { World } from '../sim/world.ts';
import { T } from '../sim/tuning.ts';
import { depthKey, toScreen } from './iso.ts';
import { Digits } from './digits.ts';
import { boardSlots, wrongFeedback, type WrongFeedback } from '../sim/levels.ts';
import { sackStage } from '../sim/fox.ts';
import { facingOf } from '../sim/geom.ts';
import type { Facing8 } from '../assets/spec.ts';
import { deliverySackHens, farmerAnim, sackVariant } from './anims.ts';
import { pickFrame, pointOf, showFrame } from './sheets.ts';
import { calm } from './fx.ts';

/** World-space overlays: above every character, below the screen HUD. */
export const D_BOARD = 900_000;

const CELL = 10;

/**
 * The empty slots of a "too few" blink this long on and this long off: 2 flashes a second, under the 3 that is the
 * limit for anything flashing (task T16).
 */
export const BLINK_MS = 250;

export class BoardView {
  private panel: Phaser.GameObjects.Rectangle;
  private post: Phaser.GameObjects.Rectangle;
  private digit: Digits;
  private slots: Phaser.GameObjects.Image[] = [];
  private marks: Phaser.GameObjects.Image[] = [];
  private extras: { glow: Phaser.GameObjects.Image; hen: Phaser.GameObjects.Image }[] = [];
  private star: Phaser.GameObjects.Image;
  private egg: Phaser.GameObjects.Image;
  private diff: Digits;
  private diffHens: Phaser.GameObjects.Image[] = [];
  /** Level 3's "too many" / "too few" (§6). */
  private mark: Phaser.GameObjects.Image;
  /** What the board shows for the current wrong delivery, if any (for tests and the voice, T14). */
  feedback: WrongFeedback | null = null;
  /** Top-left of the board, world pixels. */
  private x0: number;
  private y0: number;

  constructor(scene: Phaser.Scene, world: World) {
    const f = toScreen(world.farmer.x, world.farmer.y);
    this.x0 = Math.round(f.x + 10);
    this.y0 = Math.round(f.y - 64);
    const add = <O extends Phaser.GameObjects.Components.Depth>(o: O, dz = 0) => { o.setDepth(D_BOARD + dz); return o; };
    this.post = add(scene.add.rectangle(this.x0 + 6, this.y0 + 20, 3, 40, 0x6a4420).setOrigin(0.5, 0), -1);
    this.panel = add(scene.add.rectangle(this.x0, this.y0, 10, 10, 0xc89a5a).setOrigin(0, 0).setStrokeStyle(2, 0x6a4420));
    this.digit = new Digits(scene, 3, D_BOARD + 1);
    for (let i = 0; i < 10; i++) this.slots.push(add(scene.add.image(0, 0, 'ph-slot').setOrigin(0.5), 1));
    for (let i = 0; i < T.sack_capacity; i++) this.marks.push(add(scene.add.image(0, 0, 'ph-dot').setOrigin(0.5), 2));
    for (let i = 0; i < T.sack_capacity; i++) {
      this.extras.push({ glow: add(scene.add.image(0, 0, 'ph-glow'), 1), hen: add(scene.add.image(0, 0, 'ph-hen-icon'), 2) });
    }
    this.star = add(scene.add.image(0, 0, 'ph-star').setScale(2), 3);
    this.egg = add(scene.add.image(0, 0, 'ph-egg').setScale(2), 3);
    this.diff = new Digits(scene, 2, D_BOARD + 3);
    for (let i = 0; i < T.sack_capacity; i++) this.diffHens.push(add(scene.add.image(0, 0, 'ph-hen-icon'), 3));
    this.mark = add(scene.add.image(0, 0, 'ph-mark-many').setScale(2), 3);
  }

  update(world: World, time: number) {
    const task = world.task ?? world.delivery?.task ?? null;
    const d = world.delivery;
    const n = task?.n ?? 0;
    const visible = !!task && !world.evening;
    // Levels 1 and 2 show N as dots on slots; level 3 shows the digit only (§6), and the counted hens line up beside
    // it without slots, so the board never shows N as dots (D25).
    const slots = boardSlots(world.level);
    const counted = d ? d.counted : 0;
    const digitText = String(n);
    const dw = this.digit.width(digitText);
    const gridX = this.x0 + 6 + Math.max(dw, this.digit.width('10')) + 6;
    const rows = slots ? (n > 5 ? 2 : 1) : Math.max(1, Math.ceil(counted / 5));
    const cols = slots || d ? 5 : 0;
    const w = cols ? gridX - this.x0 + cols * CELL + 4 : gridX - this.x0, h = Math.max(this.digit.height + 8, rows * CELL + 8);
    this.panel.setVisible(visible).setSize(w, h);
    this.post.setVisible(visible);
    if (visible) this.digit.show(digitText, this.x0 + 6 + (this.digit.width('10') - dw) / 2, this.y0 + (h - this.digit.height) / 2);
    else this.digit.hide();

    // The ten-frame: N slots in rows of five. Each shows a dot until the farmer puts a hen on it.
    const back = d?.phase === 'back' ? 1 - d.phaseT / T.sackBackTicks : 1;
    const blink = slots && d?.phase === 'verdict' && d.outcome.kind === 'too-few' && Math.floor(time / BLINK_MS) % 2 === 0;
    const gridY = this.y0 + (h - rows * CELL) / 2;
    for (let i = 0; i < this.marks.length; i++) {
      const cx = gridX + (i % 5) * CELL + CELL / 2, cy = gridY + Math.floor(i / 5) * CELL + CELL / 2;
      const hen = i < counted;
      if (slots) {
        const on = visible && i < n;
        this.slots[i]?.setVisible(on).setPosition(Math.round(cx), Math.round(cy)).setAlpha(blink && i >= counted ? 0.3 : 1);
        this.marks[i].setVisible(on && (!hen || back > 0)).setTexture(hen ? 'ph-hen-icon' : 'ph-dot').setAlpha(hen ? back : blink ? 0.3 : 1)
          .setPosition(Math.round(cx), Math.round(cy));
      } else {
        this.slots[i]?.setVisible(false);
        this.marks[i].setVisible(visible && hen && back > 0).setTexture('ph-hen-icon').setAlpha(back).setPosition(Math.round(cx), Math.round(cy));
      }
    }
    // Extra hens stand beside the board, glowing (§3.5.3).
    const extra = d && slots ? Math.max(0, counted - n) : 0;
    this.extras.forEach((e, i) => {
      const on = visible && i < extra;
      const x = this.x0 + w + 8 + Math.floor(i / 3) * 11, y = this.y0 + 6 + (i % 3) * 9;
      e.hen.setVisible(on).setPosition(x, y).setAlpha(back);
      e.glow.setVisible(on && d?.phase === 'verdict').setPosition(x, y).setAlpha(0.6 + 0.4 * Math.sin(time / 150));
    });

    // The outcome over the board: a star and the egg for exactly N. A wrong one shows the difference as a sign, a
    // digit and hens on levels 1 and 2, only "too many" (arrow up) or "too few" (arrow down) on level 3 (§6).
    const cx = this.x0 + w / 2, top = this.y0 - 14;
    const verdict = d && (d.phase === 'verdict' || d.phase === 'celebrate' || d.phase === 'back');
    const exact = verdict && d!.outcome.kind === 'exact';
    this.star.setVisible(!!exact).setPosition(cx - 12, top).setAngle(Math.sin(time / 200) * 10);
    const reward = d?.phase === 'celebrate' ? d.reward : null;
    this.egg.setVisible(!!reward).setTexture(reward === 'golden' ? 'ph-egg-gold' : 'ph-egg')
      .setPosition(cx + 12, top - Math.round(Math.abs(Math.sin(time / 180)) * 4));
    const fb = verdict && !exact && d!.phase !== 'celebrate' ? wrongFeedback(world.level, d!.outcome) : null;
    this.feedback = fb;
    if (fb?.kind === 'difference') {
      const k = fb.count, text = fb.sign + k;
      const tw = this.diff.width(text), iw = k * 10;
      const x = cx - (tw + 4 + iw) / 2;
      this.diff.show(text, x, top - 7, 'left', fb.sign === '-' ? 0xffe070 : 0x9fe8ff, back);
      this.diffHens.forEach((img, i) => img.setVisible(i < k).setPosition(Math.round(x + tw + 8 + i * 10), top).setAlpha(back));
    } else {
      this.diff.hide();
      for (const img of this.diffHens) img.setVisible(false);
    }
    const bounce = Math.round(Math.abs(Math.sin(time / 160)) * 3) * (fb?.kind === 'mark' && fb.tooMany ? -1 : 1);
    this.mark.setVisible(fb?.kind === 'mark').setTexture(fb?.kind === 'mark' && fb.tooMany ? 'ph-mark-many' : 'ph-mark-few')
      .setPosition(Math.round(cx), top - 6 + bounce).setAlpha(back);
  }
}

/**
 * The farmer (§3.1, §3.5, §3.6.3), drawn from his sheet: he faces the fox, bends to take each hen out of the sack
 * at his feet and lifts it to the board, cheers for exactly N, points at the extras for too many, opens his hands
 * for too few, hands the sack back, and waves in the evening. The sack at his feet shows what is left in it.
 */
export class FarmerView {
  private img: Phaser.GameObjects.Sprite;
  readonly shadow: Phaser.GameObjects.Image;
  private sack: Phaser.GameObjects.Sprite;
  /** The hen he is lifting to the board. */
  private hen: Phaser.GameObjects.Sprite;
  private countAt: number | null = null;
  /** What he shows now (tests and screenshots). */
  anim = 'idle';
  constructor(scene: Phaser.Scene, world: World) {
    const { x, y } = world.farmer;
    const p = toScreen(x, y), d = depthKey(x, y);
    this.shadow = scene.add.image(Math.round(p.x), Math.round(p.y), 'shadow-farmer', 0).setDepth(d - 0.002);
    this.img = scene.add.sprite(Math.round(p.x), Math.round(p.y), 'farmer', 0).setDepth(d);
    this.sack = scene.add.sprite(0, 0, 'fox-sack', 0).setVisible(false);
    this.hen = scene.add.sprite(0, 0, 'hen', 0).setVisible(false);
  }
  /** A hen was counted onto the board (§3.5.2). */
  counted(now: number) { this.countAt = now; }
  update(world: World, now: number) {
    const { farmer, fox } = world;
    const d = world.delivery;
    if (!d) this.countAt = null;
    const p = toScreen(farmer.x, farmer.y), depth = depthKey(farmer.x, farmer.y);
    const pick = farmerAnim({ now, delivery: d, evening: !!world.evening, countAt: this.countAt });
    this.anim = pick.anim;
    // He looks at the fox when it is near (or at the gate during a delivery), else down the screen.
    const near = Math.hypot(fox.x - farmer.x, fox.y - farmer.y) < 7;
    // Counting, pointing and opening his hands, he turns to the board on his right (screen) side.
    const toBoard = ['count', 'point', 'shrug', 'cheer'].includes(pick.anim);
    // He never turns his back on the child: up-screen facings become the side ones.
    const front: Record<string, Facing8> = { N: 'S', NE: 'E', NW: 'W' };
    const toFox = facingOf(fox.x - farmer.x, fox.y - farmer.y);
    const look: Facing8 = world.evening || toBoard || (!near && !d) ? 'S' : front[toFox] ?? toFox;
    const fr = pickFrame('farmer', pick.anim, pick.ms, look, null, pick.frame);
    showFrame(this.img, 'farmer', fr);
    this.img.setPosition(Math.round(p.x), Math.round(p.y));
    // The sack stands at his feet on the board side while he counts; after a wrong count it hops back onto the
    // fox (D4, D52).
    const hens = d ? deliverySackHens(d) : null;
    this.sack.setVisible(hens !== null);
    if (hens !== null) {
      const k = d!.phase === 'back' ? Math.min(1, d!.phaseT / T.sackBackTicks) : 0;
      const fx = farmer.x + 0.55, fy = farmer.y - 0.05;
      const sx = fx + (fox.x - fx) * k, sy = fy + (fox.y - fy) * k;
      const sp = toScreen(sx, sy);
      const variant = sackVariant(sackStage(hens)) ?? 'empty';
      // It wriggles while it holds hens; reduce motion keeps it still (D66).
      showFrame(this.sack, 'fox-sack', pickFrame('fox-sack', variant === 'empty' || calm(this.img.scene) ? 'still' : 'wriggle', now, 'S', variant));
      this.sack.setPosition(Math.round(sp.x), Math.round(sp.y - Math.sin(k * Math.PI) * 10)).setDepth(depthKey(sx, sy));
    }
    // The hen in his hand on its way to the board.
    const hand = pick.anim === 'count' ? pointOf('farmer', 'count', fr, 'hand') : null;
    this.hen.setVisible(!!hand && pick.ms < 300);
    if (hand) {
      showFrame(this.hen, 'hen', pickFrame('hen', 'flap', pick.ms, fr.flip ? 'SW' : 'SE'));
      this.hen.setPosition(Math.round(p.x) + hand.x, Math.round(p.y) + hand.y + 6).setDepth(depth + 0.001);
    }
  }
}

/** The gate spot glows (§3.5.1); on it with hens, a give prompt bobs over the fox. */
export class GateView {
  private glow: Phaser.GameObjects.Image;
  private prompt: Phaser.GameObjects.Image;
  constructor(scene: Phaser.Scene, world: World) {
    const g = world.map.spots.gate;
    const p = toScreen(g.x, g.y);
    this.glow = scene.add.image(p.x, p.y, 'ph-gate-glow').setOrigin(0.5, 0).setDepth(-999_999);
    this.prompt = scene.add.image(0, 0, 'ph-give').setOrigin(0.5, 1).setDepth(D_BOARD);
  }
  update(world: World, time: number) {
    const give = world.canGive();
    const hasHens = world.fox.sack > 0 && !world.delivery;
    this.glow.setAlpha((hasHens ? 0.45 : 0.15) + (hasHens ? 0.35 : 0.1) * Math.sin(time / 220));
    const f = toScreen(world.fox.x, world.fox.y);
    this.prompt.setVisible(give).setPosition(Math.round(f.x), Math.round(f.y - 22 - Math.abs(Math.sin(time / 200)) * 3));
  }
}

/** The hens returned today, pecking in the coop yard (§3.6.2). */
export class CoopView {
  private scene: Phaser.Scene;
  private spots: { x: number; y: number }[] = [];
  private hens: { body: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image }[] = [];
  constructor(scene: Phaser.Scene, world: World) {
    this.scene = scene;
    const { map } = world;
    const run: { x: number; y: number }[] = [];
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) if (map.tiles[y][x].ch === 'Y') run.push({ x, y });
    // Three places per tile of the run, spread out.
    for (const [ox, oy] of [[0.5, 0.5], [0.25, 0.8], [0.8, 0.25]]) for (const t of run) this.spots.push({ x: t.x + ox, y: t.y + oy });
  }
  update(world: World, now: number) {
    const n = Math.min(world.progress.coopHens, this.spots.length);
    while (this.hens.length < n) {
      this.hens.push({ shadow: this.scene.add.image(0, 0, 'shadow-hen', 0), body: this.scene.add.sprite(0, 0, 'hen', 0) });
    }
    const facings: Facing8[] = ['S', 'SE', 'SW', 'E', 'W', 'NE', 'NW', 'N'];
    this.hens.forEach((h, i) => {
      const s = this.spots[i];
      const on = i < n;
      h.body.setVisible(on); h.shadow.setVisible(on);
      if (!on) return;
      const p = toScreen(s.x, s.y), d = depthKey(s.x, s.y);
      // Each hen pecks in its own rhythm and turns now and then.
      const cycle = 1600 + (i % 4) * 230, k = (now + i * 613) % cycle;
      const facing = facings[(i * 3 + Math.floor((now + i * 977) / 5200)) % facings.length];
      showFrame(h.body, 'hen', k < 300 ? pickFrame('hen', 'peck', k, facing) : pickFrame('hen', 'idle', now + i * 211, facing));
      h.body.setPosition(Math.round(p.x), Math.round(p.y)).setDepth(d);
      h.shadow.setPosition(Math.round(p.x), Math.round(p.y)).setDepth(d - 0.002);
    });
  }
}
