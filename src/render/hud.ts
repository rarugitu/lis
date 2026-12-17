/**
 * Screen-space overlays drawn over the farm with the generated UI art (T08, T12, PRD Appendix B.6):
 * - the corner task board (§3.1.3) by counting level (§6): digit and N dots in a ten-frame on levels 1 and 2, the
 *   digit only on level 3; on level 1 the cells fill with each catch and extras stand beside it (task T08),
 * - the eggs and the day's progress (§3.6),
 * - the sack view (§3.4.4) by level: a tidy ten-frame of nests counted hen by hen (levels 1, 2) or a jumble
 *   (level 3),
 * - "never lost" (§4): pointers at the screen edge toward the nearest free hens off screen, and the house,
 * - the evening scene (§3.6.3), with the button that goes on.
 * Kids never read: only pictures, digits and dots. Reads the world; never changes it.
 */
import type Phaser from 'phaser';
import type { World } from '../sim/world.ts';
import { T } from '../sim/tuning.ts';
import { cornerBoard, frameCell, frameRows, jumble, levelRules, type CornerBoard } from '../sim/levels.ts';
import type { Prompts } from '../input/input.ts';
import { Digits } from './digits.ts';
import { calm } from './fx.ts';
import { edgeHens, houseIcon, type EdgeIcon, type Rect, type View } from './neverlost.ts';
import { panel, pointerVariant, promptFrame, promptVariant, setUi, sizePanel, uiFrame, uiFrameAt, uiImage } from './ui-art.ts';

/** Above the farm and its characters. */
export const D_HUD = 2_000_000;

type Fixed = Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth;

/** Corner board cells (game pixels): the ui-slot frame. */
const CELL = 12;
/** Room between a board's edge and what is on it. */
const PAD = 6;
/** Sack view cells (game pixels): a nest each. */
const SACK_CELL = 30;
/** Hens in the jumble sit, stand, peck and look about. */
const JUMBLE_POSES = ['stand', 'sit', 'peck', 'look'];

export interface HudOptions {
  /** Room to leave free at the top right (the touch controls' pause button, task T09), game pixels. */
  rightInset?: number;
  /** Screen areas the edge badges keep clear of (the touch controls), view pixels; called every frame. */
  avoid?: () => Rect[];
  /** Which button pictures to show (the evening's "go on"); none on touch. */
  prompts?: () => Prompts;
}

export class Hud {
  private scene: Phaser.Scene;
  private opts: HudOptions;
  // Corner board
  private corner: Phaser.GameObjects.NineSlice;
  private cornerDigit: Digits;
  private cornerSlots: Phaser.GameObjects.Image[] = [];
  private cornerMarks: Phaser.GameObjects.Image[] = [];
  private extraPanel: Phaser.GameObjects.NineSlice;
  private extraSlots: Phaser.GameObjects.Image[] = [];
  private extraHens: Phaser.GameObjects.Image[] = [];
  /** What the corner board shows (null when hidden), for tests. */
  cornerShown: CornerBoard | null = null;
  /** What the sack view shows (null when closed): its layout and the count above it (0 when none). */
  sackShown: { layout: 'frame' | 'jumble'; count: number } | null = null;
  /** Where the corner board (and its extras) is, view pixels: the edge badges keep clear of it. */
  cornerRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  // Eggs and the day
  private eggIcon: Phaser.GameObjects.Image;
  private eggDigits: Digits;
  private goldIcon: Phaser.GameObjects.Image;
  private goldDigits: Digits;
  private dayEggs: Phaser.GameObjects.Image[] = [];
  eggsRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  // Never lost
  private edgeBadges: Phaser.GameObjects.Image[] = [];
  private house: Phaser.GameObjects.Image;
  /** The edge icons shown this frame (for tests). */
  edges: EdgeIcon[] = [];
  houseAt: EdgeIcon | null = null;
  // Sack view
  private dim: Phaser.GameObjects.Rectangle;
  private sackPanel: Phaser.GameObjects.NineSlice;
  private sackCells: Phaser.GameObjects.Image[] = [];
  private sackHens: Phaser.GameObjects.Image[] = [];
  private sackDigits: Digits;
  // Evening
  private night: Phaser.GameObjects.Rectangle;
  private nightEggs: Phaser.GameObjects.Image[] = [];
  private nightDigits: Digits;
  private next: Phaser.GameObjects.Image;
  private nextPrompt: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, opts: HudOptions = {}) {
    this.scene = scene;
    this.opts = opts;
    const fixed = <O extends Fixed>(o: O, depth = 0) => { o.setScrollFactor(0); o.setDepth(D_HUD + depth); return o; };
    this.corner = fixed(panel(scene, 4, 4, 16, 16, 'ui-board'));
    this.cornerDigit = new Digits(scene, 'mid', D_HUD + 1, true);
    for (let i = 0; i < 10; i++) {
      this.cornerSlots.push(fixed(uiImage(scene, 0, 0, 'ui-slot', 'empty'), 1));
      this.cornerMarks.push(fixed(uiImage(scene, 0, 0, 'ui-dot', 'on'), 2));
    }
    this.extraPanel = fixed(panel(scene, 0, 4, 16, 16, 'ui-board'));
    for (let i = 0; i < T.sack_capacity; i++) {
      this.extraSlots.push(fixed(uiImage(scene, 0, 0, 'ui-slot', 'extra'), 1));
      this.extraHens.push(fixed(uiImage(scene, 0, 0, 'ui-hen', 'plain'), 2));
    }
    this.eggIcon = fixed(uiImage(scene, 0, 0, 'ui-egg', 'egg'));
    this.eggDigits = new Digits(scene, 'small', D_HUD, true);
    this.goldIcon = fixed(uiImage(scene, 0, 0, 'ui-egg', 'golden'));
    this.goldDigits = new Digits(scene, 'small', D_HUD, true);
    for (let i = 0; i < T.tasks_per_day; i++) this.dayEggs.push(fixed(uiImage(scene, 0, 0, 'ui-egg', 'empty')));

    for (let i = 0; i < T.edgeHens; i++) this.edgeBadges.push(fixed(uiImage(scene, 0, 0, 'ui-pointer', 'hen-e', 'bob'), 6));
    this.house = fixed(uiImage(scene, 0, 0, 'ui-pointer', 'house-e', 'bob'), 6);

    this.dim = fixed(scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.55).setOrigin(0, 0), 10);
    this.sackPanel = fixed(panel(scene, 0, 0, 16, 16, 'ui-sack'), 11);
    for (let i = 0; i < 15; i++) this.sackCells.push(fixed(uiImage(scene, 0, 0, 'ui-cell'), 12));
    for (let i = 0; i < T.sack_capacity; i++) this.sackHens.push(fixed(uiImage(scene, 0, 0, 'ui-sack-hen', 'stand'), 13));
    this.sackDigits = new Digits(scene, 'big', D_HUD + 13, true);

    this.night = fixed(scene.add.rectangle(0, 0, 10, 10, 0x101838, 0.72).setOrigin(0, 0), 20);
    for (let i = 0; i < T.tasks_per_day; i++) this.nightEggs.push(fixed(uiImage(scene, 0, 0, 'ui-egg-big', 'egg'), 21));
    this.nightDigits = new Digits(scene, 'big', D_HUD + 21, true);
    this.next = fixed(uiImage(scene, 0, 0, 'ui-next', null, 'pulse'), 21);
    this.nextPrompt = fixed(uiImage(scene, 0, 0, 'ui-prompt', 'keys', 'south'), 21);
  }

  /** `menu`: a menu is open over the farm (T15); the corner board makes room for its back button. */
  update(world: World, time: number, menu = false) {
    const w = this.scene.scale.width, h = this.scene.scale.height;
    this.updateCorner(world, menu);
    this.updateEggs(world, w);
    this.updateEdges(world, w, h, time);
    this.updateSackView(world, w, h);
    this.updateEvening(world, w, h, time);
  }

  /**
   * The task in the corner while hunting (§3.1.3, §6): the digit, with N dots in a ten-frame on levels 1 and 2.
   * On level 1 each catch puts a hen on a cell, and hens beyond N stand beside the board on yellow cells.
   */
  private updateCorner(world: World, menu = false) {
    const n = world.task?.n ?? world.delivery?.task.n ?? 0;
    const on = n > 0 && !world.evening && !menu;
    const c = cornerBoard(world.level, n, world.fox.sack);
    this.cornerShown = on ? c : null;
    const rows = c.cells > 5 ? 2 : 1;
    const digitW = this.cornerDigit.width('10');
    const gx = 4 + PAD + digitW + PAD;
    const hgt = Math.max(this.cornerDigit.height, rows * CELL) + 2 * PAD;
    const width = c.cells > 0 ? gx - 4 + 5 * CELL + PAD : digitW + 2 * PAD;
    sizePanel(this.corner, width, hgt).setVisible(on);
    if (on) this.cornerDigit.show(String(n), 4 + PAD + digitW / 2, 4 + (hgt - this.cornerDigit.height) / 2, 'center');
    else this.cornerDigit.hide();
    const gy = 4 + (hgt - rows * CELL) / 2;
    for (let i = 0; i < 10; i++) {
      const vis = on && i < c.cells;
      const x = gx + (i % 5) * CELL + CELL / 2, y = gy + Math.floor(i / 5) * CELL + CELL / 2;
      this.cornerSlots[i].setVisible(vis).setPosition(x, y);
      const hen = i < c.filled;
      setUi(this.cornerMarks[i], hen ? 'ui-hen' : 'ui-dot', hen ? 'plain' : 'on').setVisible(vis).setPosition(x, y);
    }
    // Extras beside the board, in rows of five like the frame.
    const ex = on ? c.extras : 0;
    const px = 4 + width + 3, cols = Math.min(5, ex), erows = Math.ceil(ex / 5);
    const eh = Math.max(hgt, erows * CELL + 2 * PAD);
    sizePanel(this.extraPanel, cols * CELL + 2 * PAD, eh).setPosition(px, 4).setVisible(ex > 0);
    for (let i = 0; i < this.extraHens.length; i++) {
      const x = px + PAD + (i % 5) * CELL + CELL / 2, y = 4 + (eh - erows * CELL) / 2 + Math.floor(i / 5) * CELL + CELL / 2;
      this.extraSlots[i].setVisible(i < ex).setPosition(x, y);
      this.extraHens[i].setVisible(i < ex).setPosition(x, y);
    }
    const right = ex > 0 ? px + cols * CELL + 2 * PAD : 4 + width;
    this.cornerRect = on ? { x: 0, y: 0, w: right + 2, h: eh + 6 } : { x: 0, y: 0, w: 0, h: 0 };
  }

  /** Egg totals in the top-right corner, and today's eggs as a row below them (§3.6). */
  private updateEggs(world: World, w: number) {
    const p = world.progress;
    const right = w - 6 - (this.opts.rightInset ?? 0);
    const eggText = String(p.eggs), goldText = String(p.golden);
    const top = 6, mid = top + 4;
    this.goldDigits.show(goldText, right, top, 'right');
    this.goldIcon.setPosition(right - this.goldDigits.width(goldText) - 8, mid);
    const ex = right - this.goldDigits.width(goldText) - 20;
    this.eggDigits.show(eggText, ex, top, 'right');
    const left = ex - this.eggDigits.width(eggText) - 8;
    this.eggIcon.setPosition(left, mid);
    const step = 11;
    this.dayEggs.forEach((d, i) => {
      const egg = p.dayEggs[i];
      setUi(d, 'ui-egg', egg ?? 'empty').setPosition(right - 5 - (T.tasks_per_day - 1 - i) * step, 28);
    });
    const l = Math.min(left - 7, right - 5 - (T.tasks_per_day - 1) * step - 7);
    this.eggsRect = { x: l, y: 0, w: right + 2 - l, h: 38 };
  }

  /**
   * Never lost (§4): a pointer at the screen edge with a hen for each of the nearest free hens off screen, and one
   * with the house while the sack holds hens and the farm is off screen. Each points its nub toward what it shows.
   */
  private updateEdges(world: World, w: number, h: number, time: number) {
    const cam = this.scene.cameras.main;
    const view: View = { x: cam.scrollX, y: cam.scrollY, w, h };
    const show = !world.evening && !world.sackView;
    const avoid = [this.cornerRect, this.eggsRect, ...(this.opts.avoid?.() ?? [])];
    this.edges = show ? edgeHens(view, world.fox, world.hens, avoid) : [];
    this.houseAt = show ? houseIcon(view, world.fox, world.fox.sack, world.gate, [...avoid, ...this.edges.map((e) => ({ x: e.x - 8, y: e.y - 8, w: 16, h: 16 }))]) : null;
    const place = (img: Phaser.GameObjects.Image, e: EdgeIcon | null, kind: 'hen' | 'house', i: number) => {
      img.setVisible(!!e);
      if (!e) return;
      // The nub bobs toward what it shows; reduce motion keeps it still (D63, D66).
      const v = pointerVariant(kind, e.angle);
      img.setFrame(calm(this.scene) ? uiFrame('ui-pointer', v, 'bob', 0) : uiFrameAt('ui-pointer', v, 'bob', time + i * 170)).setPosition(e.x, e.y);
    };
    this.edgeBadges.forEach((b, i) => place(b, this.edges[i] ?? null, 'hen', i));
    place(this.house, this.houseAt, 'house', 3);
  }

  /**
   * The sack view (§3.4.4, §6). Levels 1 and 2: a tidy ten-frame of nests (rows of five, a third row for 11–12),
   * the hens lighting up one by one as they are counted aloud, with the count above. Level 3: the hens in a jumble,
   * no count.
   */
  private updateSackView(world: World, w: number, h: number) {
    const v = world.sackView;
    const open = !!v;
    this.dim.setVisible(open).setSize(w, h);
    const n = world.fox.sack;
    const rules = levelRules(world.level);
    const tidy = rules.sackLayout === 'frame';
    const rows = tidy ? frameRows(n) : 3;
    const pw = 5 * SACK_CELL + 16, ph = rows * SACK_CELL + 16;
    const cx = Math.round(w / 2), cy = Math.round(h / 2 + 14);
    sizePanel(this.sackPanel, pw, ph).setPosition(Math.round(cx - pw / 2), Math.round(cy - ph / 2)).setVisible(open);
    const x0 = cx - (5 * SACK_CELL) / 2 + SACK_CELL / 2, y0 = cy - (rows * SACK_CELL) / 2 + SACK_CELL / 2;
    this.sackCells.forEach((img, i) => {
      const c = frameCell(i);
      img.setVisible(open && tidy && i < rows * 5).setPosition(Math.round(x0 + c.x * SACK_CELL), Math.round(y0 + c.y * SACK_CELL));
    });
    const spots = !open ? [] : tidy ? [...Array(n)].map((_, i) => frameCell(i)) : jumble(n, v.seed);
    const counted = v?.counted ?? 0;
    this.sackHens.forEach((img, i) => {
      const c = spots[i];
      img.setVisible(open && i < n);
      if (!c) return;
      // The hen just counted hops; those not counted yet wait in the shade.
      const hop = tidy && rules.sackCount && i === counted - 1 && v!.t - counted * T.count_step < 10 ? 3 : 0;
      img.setFrame(uiFrame('ui-sack-hen', tidy ? 'stand' : JUMBLE_POSES[i % JUMBLE_POSES.length]))
        .setPosition(Math.round(x0 + c.x * SACK_CELL), Math.round(y0 + c.y * SACK_CELL - hop - 2))
        .setAlpha(!rules.sackCount || i < counted ? 1 : 0.45).setFlipX(!tidy && i % 3 === 1);
    });
    this.sackShown = open ? { layout: rules.sackLayout, count: rules.sackCount ? counted : 0 } : null;
    if (open && rules.sackCount && counted > 0) this.sackDigits.show(String(counted), cx, cy - ph / 2 - this.sackDigits.height - 6, 'center');
    else this.sackDigits.hide();
  }

  /** The evening (§3.6.3): the day's eggs appear one by one with their count; then a button goes on (D22). */
  private updateEvening(world: World, w: number, h: number, time: number) {
    const e = world.evening;
    this.night.setVisible(!!e).setSize(w, h);
    const n = e?.eggs.length ?? 0;
    this.nightEggs.forEach((img, i) => {
      img.setVisible(!!e && i < (e?.shown ?? 0)).setFrame(uiFrame('ui-egg-big', e?.eggs[i] === 'golden' ? 'golden' : 'egg'))
        .setPosition(Math.round(w / 2 + (i - (n - 1) / 2) * 34), Math.round(h / 2 + 10));
    });
    if (e && e.shown > 0) this.nightDigits.show(String(e.shown), w / 2, h / 2 - 62, 'center');
    else this.nightDigits.hide();
    const ready = !!e && e.done && e.t >= world.eveningDoneAt() + T.eveningHoldTicks;
    const x = Math.round(w / 2), y = Math.round(h - 40);
    this.next.setVisible(ready).setPosition(x, y).setFrame(uiFrameAt('ui-next', null, 'pulse', time));
    // With a controller or the keyboard, its pounce button beside it; on touch any tap goes on.
    const family = promptVariant(this.opts.prompts?.() ?? 'keys');
    this.nextPrompt.setVisible(ready && !!family).setPosition(x + 22, y);
    if (family) this.nextPrompt.setFrame(promptFrame(family, 'south'));
  }
}
