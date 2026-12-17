/**
 * Screen-space overlays drawn over the farm with placeholder shapes (milestone M1; the UI art replaces them in T12):
 * - the corner task board (§3.1.3) by counting level (§6): digit and N dots in a ten-frame on levels 1 and 2, the
 *   digit only on level 3; on level 1 the cells fill with each catch and extras stand beside it (task T08),
 * - the eggs and the day's progress (§3.6),
 * - the sack view (§3.4.4) by level: a tidy ten-frame counted hen by hen (levels 1, 2) or a jumble (level 3),
 * - "never lost" (§4): badges at the screen edge pointing at the nearest free hens off screen, and the house,
 * - the evening scene (§3.6.3).
 * Kids never read: only pictures, digits and dots. Reads the world; never changes it.
 */
import type Phaser from 'phaser';
import type { World } from '../sim/world.ts';
import { T } from '../sim/tuning.ts';
import { cornerBoard, frameCell, frameRows, jumble, levelRules, type CornerBoard } from '../sim/levels.ts';
import { Digits } from './digits.ts';
import { edgeHens, houseIcon, type EdgeIcon, type Rect, type View } from './neverlost.ts';

/** Above the farm and its characters. */
export const D_HUD = 2_000_000;

type Fixed = Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth;

/** Corner board cells (game pixels). */
const CELL = 10;
/** Sack view cells (game pixels). */
const SACK_CELL = 30;
/** Hens in the jumble sit, stand and peck every which way. */
const JUMBLE_POSES = ['ph-hen', 'ph-hen-tired', 'ph-hen-peck', 'ph-hen'];

interface Badge { badge: Phaser.GameObjects.Image; icon: Phaser.GameObjects.Image; arrow: Phaser.GameObjects.Image }

export interface HudOptions {
  /** Room to leave free at the top right (the touch controls' pause button, task T09), game pixels. */
  rightInset?: number;
  /** Screen areas the edge badges keep clear of (the touch controls), view pixels; called every frame. */
  avoid?: () => Rect[];
}

export class Hud {
  private scene: Phaser.Scene;
  private opts: HudOptions;
  // Corner board
  private corner: Phaser.GameObjects.Rectangle;
  private cornerDigit: Digits;
  private cornerSlots: Phaser.GameObjects.Image[] = [];
  private cornerMarks: Phaser.GameObjects.Image[] = [];
  private extraPanel: Phaser.GameObjects.Rectangle;
  private extraHens: Phaser.GameObjects.Image[] = [];
  /** What the corner board shows (null when hidden), for tests and T12. */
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
  private dayDots: Phaser.GameObjects.Image[] = [];
  eggsRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  // Never lost
  private edgeBadges: Badge[] = [];
  private house: Badge;
  /** The edge icons shown this frame (for tests and T12). */
  edges: EdgeIcon[] = [];
  houseAt: EdgeIcon | null = null;
  // Sack view
  private dim: Phaser.GameObjects.Rectangle;
  private panel: Phaser.GameObjects.Rectangle;
  private sackCells: Phaser.GameObjects.Image[] = [];
  private sackHens: Phaser.GameObjects.Image[] = [];
  private sackDigits: Digits;
  // Evening
  private night: Phaser.GameObjects.Rectangle;
  private nightEggs: Phaser.GameObjects.Image[] = [];
  private nightDigits: Digits;
  private next: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, opts: HudOptions = {}) {
    this.scene = scene;
    this.opts = opts;
    const fixed = <O extends Fixed>(o: O, depth = 0) => { o.setScrollFactor(0); o.setDepth(D_HUD + depth); return o; };
    this.corner = fixed(scene.add.rectangle(4, 4, 10, 10, 0xc89a5a).setOrigin(0, 0).setStrokeStyle(2, 0x6a4420));
    this.cornerDigit = new Digits(scene, 2, D_HUD + 1, true);
    for (let i = 0; i < 10; i++) {
      this.cornerSlots.push(fixed(scene.add.image(0, 0, 'ph-slot'), 1));
      this.cornerMarks.push(fixed(scene.add.image(0, 0, 'ph-dot'), 2));
    }
    this.extraPanel = fixed(scene.add.rectangle(0, 4, 10, 10, 0xf0d878).setOrigin(0, 0).setStrokeStyle(2, 0x9a6a10));
    for (let i = 0; i < T.sack_capacity; i++) this.extraHens.push(fixed(scene.add.image(0, 0, 'ph-hen-icon'), 1));
    this.eggIcon = fixed(scene.add.image(0, 0, 'ph-egg'));
    this.eggDigits = new Digits(scene, 2, D_HUD, true);
    this.goldIcon = fixed(scene.add.image(0, 0, 'ph-egg-gold'));
    this.goldDigits = new Digits(scene, 2, D_HUD, true);
    for (let i = 0; i < T.tasks_per_day; i++) this.dayDots.push(fixed(scene.add.image(0, 0, 'ph-egg').setScale(0.75)));

    const badge = (icon: string): Badge => ({
      arrow: fixed(scene.add.image(0, 0, 'ph-arrow').setOrigin(0, 0.5), 5),
      badge: fixed(scene.add.image(0, 0, 'ph-badge'), 6),
      icon: fixed(scene.add.image(0, 0, icon), 7),
    });
    for (let i = 0; i < T.edgeHens; i++) this.edgeBadges.push(badge('ph-hen-icon'));
    this.house = badge('ph-house-icon');

    this.dim = fixed(scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.55).setOrigin(0, 0), 10);
    this.panel = fixed(scene.add.rectangle(0, 0, 10, 10, 0xa8743c).setStrokeStyle(2, 0x5c3a1a), 11);
    for (let i = 0; i < 15; i++) this.sackCells.push(fixed(scene.add.image(0, 0, 'ph-cell'), 12));
    for (let i = 0; i < T.sack_capacity; i++) this.sackHens.push(fixed(scene.add.image(0, 0, 'ph-hen').setScale(2), 13));
    this.sackDigits = new Digits(scene, 3, D_HUD + 13, true);

    this.night = fixed(scene.add.rectangle(0, 0, 10, 10, 0x101838, 0.72).setOrigin(0, 0), 20);
    for (let i = 0; i < T.tasks_per_day; i++) this.nightEggs.push(fixed(scene.add.image(0, 0, 'ph-egg').setScale(3), 21));
    this.nightDigits = new Digits(scene, 5, D_HUD + 21, true);
    this.next = fixed(scene.add.image(0, 0, 'ph-next').setScale(2), 21);
  }

  update(world: World, time: number) {
    const w = this.scene.scale.width, h = this.scene.scale.height;
    this.updateCorner(world);
    this.updateEggs(world, w);
    this.updateEdges(world, w, h);
    this.updateSackView(world, w, h);
    this.updateEvening(world, w, h, time);
  }

  /**
   * The task in the corner while hunting (§3.1.3, §6): the digit, with N dots in a ten-frame on levels 1 and 2.
   * On level 1 each catch puts a hen on a cell, and hens beyond N stand beside the board on a yellow patch.
   */
  private updateCorner(world: World) {
    const n = world.task?.n ?? world.delivery?.task.n ?? 0;
    const on = n > 0 && !world.evening;
    const c = cornerBoard(world.level, n, world.fox.sack);
    this.cornerShown = on ? c : null;
    const rows = c.cells > 5 ? 2 : 1;
    const digitW = this.cornerDigit.width('10');
    const gx = 8 + digitW + 5;
    const hgt = Math.max(this.cornerDigit.height + 8, rows * CELL + 8);
    const width = c.cells > 0 ? gx - 4 + 5 * CELL + 3 : digitW + 8;
    this.corner.setVisible(on).setSize(width, hgt);
    if (on) this.cornerDigit.show(String(n), 8 + digitW / 2, 4 + (hgt - this.cornerDigit.height) / 2, 'center');
    else this.cornerDigit.hide();
    const gy = 4 + (hgt - rows * CELL) / 2;
    for (let i = 0; i < 10; i++) {
      const vis = on && i < c.cells;
      const x = gx + (i % 5) * CELL + CELL / 2, y = gy + Math.floor(i / 5) * CELL + CELL / 2;
      this.cornerSlots[i].setVisible(vis).setPosition(x, y);
      this.cornerMarks[i].setVisible(vis).setTexture(i < c.filled ? 'ph-hen-icon' : 'ph-dot').setPosition(x, y);
    }
    // Extras beside the board, in rows of five like the frame.
    const ex = on ? c.extras : 0;
    const px = 4 + width + 3, cols = Math.min(5, ex), erows = Math.ceil(ex / 5);
    this.extraPanel.setVisible(ex > 0).setPosition(px, 4).setSize(cols * CELL + 6, Math.max(hgt, erows * CELL + 6));
    this.extraHens.forEach((img, i) => img.setVisible(i < ex).setPosition(px + 3 + (i % 5) * CELL + CELL / 2, 4 + (Math.max(hgt, erows * CELL + 6) - erows * CELL) / 2 + Math.floor(i / 5) * CELL + CELL / 2));
    const right = ex > 0 ? px + cols * CELL + 6 : 4 + width;
    this.cornerRect = on ? { x: 0, y: 0, w: right + 2, h: Math.max(hgt, erows * CELL + 6) + 6 } : { x: 0, y: 0, w: 0, h: 0 };
  }

  /** Egg totals in the top-right corner, and today's eggs as a row below them (§3.6). */
  private updateEggs(world: World, w: number) {
    const p = world.progress;
    const right = w - 6 - (this.opts.rightInset ?? 0);
    const eggText = String(p.eggs), goldText = String(p.golden);
    this.goldDigits.show(goldText, right, 6, 'right');
    this.goldIcon.setPosition(right - this.goldDigits.width(goldText) - 8, 13);
    const ex = right - this.goldDigits.width(goldText) - 20;
    this.eggDigits.show(eggText, ex, 6, 'right');
    const left = ex - this.eggDigits.width(eggText) - 8;
    this.eggIcon.setPosition(left, 13);
    this.dayDots.forEach((d, i) => {
      const egg = p.dayEggs[i];
      d.setPosition(right - 4 - (T.tasks_per_day - 1 - i) * 9, 30).setTexture(egg === 'golden' ? 'ph-egg-gold' : 'ph-egg').setAlpha(egg ? 1 : 0.25).setTint(egg ? 0xffffff : 0x000000);
    });
    const l = Math.min(left - 6, right - 4 - (T.tasks_per_day - 1) * 9 - 6);
    this.eggsRect = { x: l, y: 0, w: right + 2 - l, h: 38 };
  }

  /**
   * Never lost (§4): a badge with a hen at the screen edge for each of the nearest free hens off screen, and one
   * with the house while the sack holds hens and the farm is off screen. A small arrow on each turns toward it.
   */
  private updateEdges(world: World, w: number, h: number) {
    const cam = this.scene.cameras.main;
    const view: View = { x: cam.scrollX, y: cam.scrollY, w, h };
    const show = !world.evening && !world.sackView;
    const avoid = [this.cornerRect, this.eggsRect, ...(this.opts.avoid?.() ?? [])];
    this.edges = show ? edgeHens(view, world.fox, world.hens, avoid) : [];
    this.houseAt = show ? houseIcon(view, world.fox, world.fox.sack, world.gate, [...avoid, ...this.edges.map((e) => ({ x: e.x - 8, y: e.y - 8, w: 16, h: 16 }))]) : null;
    const place = (b: Badge, e: EdgeIcon | null) => {
      for (const o of [b.badge, b.icon, b.arrow]) o.setVisible(!!e);
      if (!e) return;
      b.badge.setPosition(e.x, e.y);
      b.icon.setPosition(e.x, e.y);
      b.arrow.setPosition(Math.round(e.x + Math.cos(e.angle) * 7), Math.round(e.y + Math.sin(e.angle) * 7)).setRotation(e.angle);
    };
    this.edgeBadges.forEach((b, i) => place(b, this.edges[i] ?? null));
    place(this.house, this.houseAt);
  }

  /**
   * The sack view (§3.4.4, §6). Levels 1 and 2: a tidy ten-frame (rows of five, a third row for 11–12), the hens
   * lighting up one by one as they are counted aloud, with the count above. Level 3: the hens in a jumble, no count.
   */
  private updateSackView(world: World, w: number, h: number) {
    const v = world.sackView;
    const open = !!v;
    this.dim.setVisible(open).setSize(w, h);
    this.panel.setVisible(open);
    const n = world.fox.sack;
    const rules = levelRules(world.level);
    const tidy = rules.sackLayout === 'frame';
    const rows = tidy ? frameRows(n) : 3;
    const pw = 5 * SACK_CELL + 12, ph = rows * SACK_CELL + 12;
    const cx = Math.round(w / 2), cy = Math.round(h / 2 + 10);
    this.panel.setSize(pw, ph).setPosition(cx, cy);
    const x0 = cx - (5 * SACK_CELL) / 2 + SACK_CELL / 2, y0 = cy - (rows * SACK_CELL) / 2 + SACK_CELL / 2;
    this.sackCells.forEach((img, i) => {
      const c = frameCell(i);
      img.setVisible(open && tidy && i < rows * 5).setPosition(x0 + c.x * SACK_CELL, y0 + c.y * SACK_CELL);
    });
    const spots = !open ? [] : tidy ? [...Array(n)].map((_, i) => frameCell(i)) : jumble(n, v.seed);
    const counted = v?.counted ?? 0;
    this.sackHens.forEach((img, i) => {
      const c = spots[i];
      img.setVisible(open && i < n);
      if (!c) return;
      // The hen just counted hops; those not counted yet wait in the shade.
      const hop = tidy && rules.sackCount && i === counted - 1 && v!.t - counted * T.count_step < 10 ? 3 : 0;
      img.setPosition(Math.round(x0 + c.x * SACK_CELL), Math.round(y0 + c.y * SACK_CELL - hop))
        .setAlpha(!rules.sackCount || i < counted ? 1 : 0.45).setFlipX(!tidy && i % 2 === 1)
        .setTexture(tidy ? 'ph-hen' : JUMBLE_POSES[i % JUMBLE_POSES.length]);
    });
    this.sackShown = open ? { layout: rules.sackLayout, count: rules.sackCount ? counted : 0 } : null;
    if (open && rules.sackCount && counted > 0) this.sackDigits.show(String(counted), cx, cy - ph / 2 - this.sackDigits.height - 4, 'center');
    else this.sackDigits.hide();
  }

  /** The evening (§3.6.3): the day's eggs appear one by one with their count; then a button goes on. */
  private updateEvening(world: World, w: number, h: number, time: number) {
    const e = world.evening;
    this.night.setVisible(!!e).setSize(w, h);
    const n = e?.eggs.length ?? 0;
    this.nightEggs.forEach((img, i) => {
      img.setVisible(!!e && i < (e?.shown ?? 0)).setTexture(e?.eggs[i] === 'golden' ? 'ph-egg-gold' : 'ph-egg')
        .setPosition(Math.round(w / 2 + (i - (n - 1) / 2) * 34), Math.round(h / 2 + 10));
    });
    if (e && e.shown > 0) this.nightDigits.show(String(e.shown), w / 2, h / 2 - 60, 'center');
    else this.nightDigits.hide();
    const ready = !!e && e.done && e.t >= world.eveningDoneAt() + T.eveningHoldTicks;
    this.next.setVisible(ready).setPosition(Math.round(w / 2), Math.round(h - 40)).setScale(2 + 0.2 * Math.sin(time / 200));
  }
}
