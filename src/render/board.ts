/**
 * The farm's furniture for tasks and deliveries, drawn from the generated art (T11, T12): the farmer, his wooden
 * task board on a post with the digit and the ten-frame of dots (§3.1.2), the count playing hen by hen with extras
 * glowing beside the board (§3.5.2, §3.5.3), the outcome over the board (a star and the egg, the difference as a
 * sign, a digit and hens, or level 3's arrow), the glowing gate spot and the give bubble (§3.5.1), and the hens in
 * the coop yard (§3.6.2). Reads the world; never changes it. What each counting level shows follows
 * src/sim/levels.ts (§6, T08).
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
import type { Prompts } from '../input/input.ts';
import { deliverySackHens, farmerAnim, sackVariant } from './anims.ts';
import { pickFrame, pointOf, showFrame } from './sheets.ts';
import { panel, promptFrame, promptVariant, setUi, sizePanel, uiFrame, uiImage } from './ui-art.ts';
import { calm } from './fx.ts';
import { D_DECAL } from './scenery-plan.ts';

/** World-space overlays: above every character, below the screen HUD. */
export const D_BOARD = 900_000;

/** A ten-frame cell (the ui-slot frame) and the room round the board's contents. */
const CELL = 12;
const PAD = 6;

/**
 * The empty slots of a "too few" blink this long on and this long off: 2 flashes a second, under the 3 that is the
 * limit for anything flashing (task T16).
 */
export const BLINK_MS = 250;

export class BoardView {
  private panel: Phaser.GameObjects.NineSlice;
  private post: Phaser.GameObjects.Image;
  private digit: Digits;
  private slots: Phaser.GameObjects.Image[] = [];
  private marks: Phaser.GameObjects.Image[] = [];
  private extras: Phaser.GameObjects.Image[] = [];
  private star: Phaser.GameObjects.Image;
  private egg: Phaser.GameObjects.Image;
  private sign: Phaser.GameObjects.Image;
  private diff: Digits;
  private diffHens: Phaser.GameObjects.Image[] = [];
  /** Level 3's "too many" / "too few" (§6). */
  private mark: Phaser.GameObjects.Image;
  /** What the board shows for the current wrong delivery, if any (for tests and the voice, T14). */
  feedback: WrongFeedback | null = null;
  /** Top-left of the board, world pixels. */
  private x0: number;
  private y0: number;
  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene, world: World) {
    this.scene = scene;
    const f = toScreen(world.farmer.x, world.farmer.y);
    this.x0 = Math.round(f.x + 10);
    this.y0 = Math.round(f.y - 64);
    const add = <O extends Phaser.GameObjects.Components.Depth>(o: O, dz = 0) => { o.setDepth(D_BOARD + dz); return o; };
    this.post = add(uiImage(scene, this.x0 + 8, Math.round(f.y + 2), 'ui-post'), -1);
    this.panel = add(panel(scene, this.x0, this.y0, 16, 16, 'ui-board'));
    this.digit = new Digits(scene, 'mid', D_BOARD + 1);
    for (let i = 0; i < 10; i++) this.slots.push(add(uiImage(scene, 0, 0, 'ui-slot', 'empty'), 1));
    for (let i = 0; i < T.sack_capacity; i++) this.marks.push(add(uiImage(scene, 0, 0, 'ui-dot', 'on'), 2));
    for (let i = 0; i < T.sack_capacity; i++) this.extras.push(add(uiImage(scene, 0, 0, 'ui-hen', 'glow'), 2));
    this.star = add(uiImage(scene, 0, 0, 'ui-star'), 3);
    this.egg = add(uiImage(scene, 0, 0, 'ui-egg-big', 'egg'), 3);
    this.sign = add(uiImage(scene, 0, 0, 'ui-sign', 'minus'), 3);
    this.diff = new Digits(scene, 'mid', D_BOARD + 3);
    for (let i = 0; i < T.sack_capacity; i++) this.diffHens.push(add(uiImage(scene, 0, 0, 'ui-hen', 'plain'), 3));
    this.mark = add(uiImage(scene, 0, 0, 'ui-mark', 'many'), 3);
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
    const digitW = this.digit.width('10');
    const gridX = this.x0 + PAD + digitW + PAD;
    const rows = slots ? (n > 5 ? 2 : 1) : Math.max(1, Math.ceil(counted / 5));
    const cols = slots || d ? 5 : 0;
    const w = cols ? gridX - this.x0 + cols * CELL + PAD : digitW + 2 * PAD;
    const h = Math.max(this.digit.height, rows * CELL) + 2 * PAD;
    sizePanel(this.panel, w, h).setVisible(visible);
    this.post.setVisible(visible);
    if (visible) this.digit.show(digitText, this.x0 + PAD + digitW / 2, this.y0 + (h - this.digit.height) / 2, 'center');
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
        this.slots[i]?.setVisible(on).setPosition(Math.round(cx), Math.round(cy));
        setUi(this.marks[i], hen ? 'ui-hen' : 'ui-dot', hen ? 'plain' : blink ? 'off' : 'on')
          .setVisible(on && (!hen || back > 0)).setAlpha(hen ? back : 1).setPosition(Math.round(cx), Math.round(cy));
      } else {
        this.slots[i]?.setVisible(false);
        setUi(this.marks[i], 'ui-hen', 'plain').setVisible(visible && hen && back > 0).setAlpha(back).setPosition(Math.round(cx), Math.round(cy));
      }
    }
    // Extra hens stand beside the board, glowing (§3.5.3).
    const extra = d && slots ? Math.max(0, counted - n) : 0;
    this.extras.forEach((e, i) => {
      const on = visible && i < extra;
      const x = this.x0 + w + 9 + Math.floor(i / 3) * 13, y = this.y0 + 7 + (i % 3) * 12;
      const glow = d?.phase === 'verdict' && Math.floor(time / 300) % 2 === 0;
      e.setVisible(on).setPosition(x, y).setAlpha(back).setFrame(uiFrame('ui-hen', glow ? 'glow' : 'plain'));
    });

    // The outcome over the board: a star and the egg for exactly N. A wrong one shows the difference as a sign, a
    // digit and hens on levels 1 and 2, only "too many" (arrow up) or "too few" (arrow down) on level 3 (§6).
    const cx = Math.round(this.x0 + w / 2), top = this.y0 - 14;
    // The star, the egg and level 3's arrow bob; reduce motion keeps them still (D63, D66).
    const bob = calm(this.scene) ? 0 : 1;
    const verdict = d && (d.phase === 'verdict' || d.phase === 'celebrate' || d.phase === 'back');
    const exact = verdict && d!.outcome.kind === 'exact';
    this.star.setVisible(!!exact).setPosition(cx - 14, top - Math.round(Math.abs(Math.sin(time / 220)) * 2 * bob));
    const reward = d?.phase === 'celebrate' ? d.reward : null;
    this.egg.setVisible(!!reward).setFrame(uiFrame('ui-egg-big', reward === 'golden' ? 'golden' : 'egg'))
      .setPosition(cx + 14, top - 4 - Math.round(Math.abs(Math.sin(time / 180)) * 4 * bob));
    const fb = verdict && !exact && d!.phase !== 'celebrate' ? wrongFeedback(world.level, d!.outcome) : null;
    this.feedback = fb;
    if (fb?.kind === 'difference') {
      const k = fb.count, text = String(k);
      const tw = this.diff.width(text), iw = k * CELL;
      const x = Math.round(cx - (12 + 2 + tw + 2 + iw) / 2);
      this.sign.setVisible(true).setFrame(uiFrame('ui-sign', fb.sign === '-' ? 'minus' : 'plus')).setPosition(x + 6, top).setAlpha(back);
      this.diff.show(text, x + 14, top - 8, 'left', back);
      this.diffHens.forEach((img, i) => img.setVisible(i < k).setPosition(x + 14 + tw + 2 + i * CELL + CELL / 2, top).setAlpha(back));
    } else {
      this.sign.setVisible(false);
      this.diff.hide();
      for (const img of this.diffHens) img.setVisible(false);
    }
    const bounce = Math.round(Math.abs(Math.sin(time / 160)) * 3 * bob) * (fb?.kind === 'mark' && fb.tooMany ? -1 : 1);
    this.mark.setVisible(fb?.kind === 'mark').setFrame(uiFrame('ui-mark', fb?.kind === 'mark' && fb.tooMany ? 'many' : 'few'))
      .setPosition(cx, top - 6 + bounce).setAlpha(back);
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

/**
 * The gate spot and the open tiles beside the farmer glow, since the sack can be given on any side of him (§3.5.1,
 * D71); on it with hens, a give bubble bobs over the fox: the sack going to the farmer and,
 * with a controller or the keyboard, the button that gives it in that controller's own shapes or letters (§5). On
 * touch the big button shows the give picture instead (D29), so the bubble has no button.
 */
export class GateView {
  private glows: Phaser.GameObjects.Image[] = [];
  private bubble: Phaser.GameObjects.Image;
  private button: Phaser.GameObjects.Image;
  private prompts: () => Prompts;
  private scene: Phaser.Scene;
  /** The prompt shown (tests): the family, or null when hidden or on touch. */
  shown: { family: string | null } | null = null;
  constructor(scene: Phaser.Scene, world: World, prompts: () => Prompts = () => 'keys') {
    const { gate, farmer } = world.map.spots;
    const tiles = [gate];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = { x: farmer.x + dx, y: farmer.y + dy };
      const tile = world.map.tiles[t.y]?.[t.x];
      if (tile && !tile.blocked && (t.x !== gate.x || t.y !== gate.y)) tiles.push(t);
    }
    this.prompts = prompts;
    this.scene = scene;
    for (const t of tiles) {
      const p = toScreen(t.x + 0.5, t.y + 0.5);
      this.glows.push(uiImage(scene, Math.round(p.x), Math.round(p.y), 'ui-gate').setDepth(D_DECAL - 1)); // above the ground layers, under the mat
    }
    this.bubble = uiImage(scene, 0, 0, 'ui-give', 'prompt').setDepth(D_BOARD);
    this.button = uiImage(scene, 0, 0, 'ui-prompt', 'keys', 'south').setDepth(D_BOARD + 0.5);
  }
  update(world: World, time: number) {
    const give = world.canGive();
    const hasHens = world.fox.sack > 0 && !world.delivery;
    const alpha = (hasHens ? 0.6 : 0.25) + (hasHens ? 0.35 : 0.1) * Math.sin(time / 220);
    for (const g of this.glows) g.setAlpha(alpha);
    const f = toScreen(world.fox.x, world.fox.y);
    const family = promptVariant(this.prompts());
    const x = Math.round(f.x), y = Math.round(f.y - 24 - (calm(this.scene) ? 0 : Math.abs(Math.sin(time / 200)) * 3));
    this.bubble.setVisible(give).setPosition(x, y).setFrame(uiFrame('ui-give', family ? 'prompt' : 'plain'));
    // The button sits in the bubble's round spot: (9, 10) in the 44×24 frame anchored at (22, 23).
    this.button.setVisible(give && !!family).setPosition(x - 13, y - 13);
    if (family) this.button.setFrame(promptFrame(family, 'south'));
    this.shown = give ? { family } : null;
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
