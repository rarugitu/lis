/**
 * The farm's furniture for tasks and deliveries, as placeholders (milestone M1; art in T11, T12): the farmer, his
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

/** World-space overlays: above every character, below the screen HUD. */
export const D_BOARD = 900_000;

const CELL = 10;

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
    const blink = slots && d?.phase === 'verdict' && d.outcome.kind === 'too-few' && Math.floor(time / 250) % 2 === 0;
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

/** The farmer: hops for joy on an exact delivery, sways while explaining a wrong one. */
export class FarmerView {
  private img: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Image;
  constructor(scene: Phaser.Scene, world: World) {
    const p = toScreen(world.farmer.x, world.farmer.y);
    this.shadow = scene.add.image(p.x, p.y, 'ph-shadow').setDepth(depthKey(world.farmer.x, world.farmer.y) - 0.002);
    this.img = scene.add.image(p.x, p.y, 'ph-farmer').setOrigin(0.5, 1).setDepth(depthKey(world.farmer.x, world.farmer.y));
  }
  update(world: World, time: number) {
    const p = toScreen(world.farmer.x, world.farmer.y);
    const d = world.delivery;
    const hop = d?.phase === 'celebrate' ? Math.round(Math.abs(Math.sin(time / 120)) * 5) : 0;
    const sway = d?.phase === 'verdict' && d.outcome.kind !== 'exact' ? Math.round(Math.sin(time / 160) * 2) : 0;
    const counting = d?.phase === 'count' ? Math.round(Math.abs(Math.sin(time / 100))) : 0;
    this.img.setPosition(Math.round(p.x) + sway, Math.round(p.y) - hop - counting);
    this.shadow.setScale(hop ? 0.8 : 1);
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
  private hens: Phaser.GameObjects.Image[] = [];
  constructor(scene: Phaser.Scene, world: World) {
    this.scene = scene;
    const { map } = world;
    const run: { x: number; y: number }[] = [];
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) if (map.tiles[y][x].ch === 'Y') run.push({ x, y });
    // Three places per tile of the run, spread out.
    for (const [ox, oy] of [[0.5, 0.5], [0.25, 0.8], [0.8, 0.25]]) for (const t of run) this.spots.push({ x: t.x + ox, y: t.y + oy });
  }
  update(world: World, time: number) {
    const n = Math.min(world.progress.coopHens, this.spots.length);
    while (this.hens.length < n) this.hens.push(this.scene.add.image(0, 0, 'ph-hen').setOrigin(0.5, 1));
    this.hens.forEach((img, i) => {
      const s = this.spots[i];
      if (i >= n) { img.setVisible(false); return; }
      const p = toScreen(s.x, s.y);
      const peck = Math.floor(time / 400 + i * 1.7) % 5 === 0;
      img.setVisible(true).setTexture(peck ? 'ph-hen-peck' : 'ph-hen').setFlipX(i % 2 === 1).setPosition(Math.round(p.x), Math.round(p.y)).setDepth(depthKey(s.x, s.y));
    });
  }
}
