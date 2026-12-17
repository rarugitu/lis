/**
 * The farm scene (PRD §4): draws the farm map and the characters in 2:1 isometric with placeholder shapes, with a
 * camera that follows the fox. Things are drawn in order of their ground position (depth key, src/render/iso.ts),
 * so the fox passes behind trees and fences. With ?debug it shows tiles, collision, cover and spots.
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';
import type { FarmMap } from '../sim/map.ts';
import type { World } from '../sim/world.ts';
import { FollowCamera } from './camera.ts';
import { depthKey, mapBounds, toGround, toScreen, type Bounds, type Point } from './iso.ts';
import { BOXES, GROUND_COLORS, makeActorTextures, makeGlyphTextures, makeHudTextures, makePlaceholderTextures, makeTouchTextures } from './placeholders.ts';
import { TouchControls } from './touch.ts';
import { touchRects } from '../input/touch.ts';
import { FOX_BODY_LIFT, FoxView, HEN_BODY_LIFT, HenViews } from './actors.ts';
import { hiddenBehind } from './neverlost.ts';
import { T } from '../sim/tuning.ts';
import type { Tile } from '../sim/map.ts';
import { Hud } from './hud.ts';
import { BoardView, CoopView, FarmerView, GateView } from './board.ts';
import type { WorldEvent } from '../sim/types.ts';

/** How tall a tile's prop stands, pixels, for hiding what is behind it (§4): the blocking props only. */
export const propHeight = (t: Tile) => (t.blocked && t.prop ? BOXES[t.prop]?.h ?? 0 : 0);

/** Ground tiles sit below everything; the debug overlay above everything. */
export const D_GROUND = -1_000_000;
export const D_DEBUG = 1_000_000;

export class FarmScene extends Phaser.Scene {
  readonly cam = new FollowCamera();
  /** The ?debug overlay, or null when it's off. */
  debugLayer: Phaser.GameObjects.Container | null = null;
  /** The point the camera follows, in screen pixels (world space): the fox. */
  target: Point = { x: 0, y: 0 };
  /** The fox's direction of travel on the screen, for the camera's look-ahead. */
  private targetDir: Point = { x: 0, y: 0 };
  private bounds!: Bounds;
  private hover: Phaser.GameObjects.Text | null = null;
  private foxView!: FoxView;
  private henViews!: HenViews;
  /** The screen overlays and the farmer's board (public for the end-to-end tests). */
  hud!: Hud;
  board!: BoardView;
  /** The on-screen controls, on a tablet or with ?touch (task T09); null otherwise. */
  touch: TouchControls | null = null;
  private farmer!: FarmerView;
  private gate!: GateView;
  private coop!: CoopView;
  /** Is the fox hidden behind a prop (it shows as an outline, §4)? And which hens near it are. */
  foxHidden = false;
  readonly hiddenHens = new Set<number>();

  constructor() { super('farm'); }

  get app(): App { return this.registry.get('app') as App; }
  get world(): World { return this.app.world; }
  get map(): FarmMap { return this.world.map; }

  create() {
    this.cameras.main.setBackgroundColor(GROUND_COLORS.forest[0]);
    makePlaceholderTextures(this);
    makeActorTextures(this);
    makeGlyphTextures(this);
    makeHudTextures(this);
    makeTouchTextures(this);
    this.bounds = mapBounds(this.map.cols, this.map.rows);
    this.buildGround();
    this.buildProps();
    this.foxView = new FoxView(this);
    this.henViews = new HenViews(this, this.map);
    this.farmer = new FarmerView(this, this.world);
    this.gate = new GateView(this, this.world);
    this.coop = new CoopView(this, this.world);
    this.board = new BoardView(this, this.world);
    // On an iPad (or with ?touch): the wheel, the buttons and tap-to-move (§5, task T09). The HUD keeps clear of them.
    const touch = this.app.platform.touchControls;
    this.hud = new Hud(this, { rightInset: touch ? 26 : 0, avoid: () => (this.touch ? touchRects(this.touch.layout) : []) });
    if (touch) this.touch = new TouchControls(this, this.app);
    if (new URLSearchParams(location.search).has('debug')) this.buildDebug();
    const { fox } = this.world;
    this.target = toScreen(fox.x, fox.y);
    this.cam.snap(this.target, this.scale.width, this.scale.height, this.bounds);
    this.applyCamera();
  }

  private buildGround() {
    const { map } = this;
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
      const t = map.tiles[y][x];
      const kind = t.ch === 'G' ? 'gate' : t.prop === 'flowers' ? 'flowers' : t.ground;
      const p = toScreen(x, y);
      this.add.image(p.x, p.y, `ground-${kind}-${(x + y) & 1}`).setOrigin(0.5, 0).setDepth(D_GROUND);
    }
  }

  /** One upright box per blocking or cover tile, sorted by the depth key of the tile's centre. */
  private buildProps() {
    const { map } = this;
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
      const t = map.tiles[y][x];
      const kind = t.prop && t.prop !== 'flowers' ? t.prop : t.ground === 'bush' || t.ground === 'wheat' ? t.ground : null;
      if (!kind || !BOXES[kind]) continue;
      const foot = toScreen(x + 1, y + 1); // the tile's bottom corner
      this.add.image(foot.x, foot.y, `box-${kind}`).setOrigin(0.5, 1).setDepth(depthKey(x + 0.5, y + 0.5));
    }
  }

  /** ?debug: tile grid and coordinates, collision (red), cover (green), spots, and the tile under the pointer. */
  private buildDebug() {
    const { map } = this;
    const layer = this.add.container(0, 0).setDepth(D_DEBUG);
    const g = this.add.graphics();
    layer.add(g);
    const diamond = (x: number, y: number) => [toScreen(x, y), toScreen(x + 1, y), toScreen(x + 1, y + 1), toScreen(x, y + 1)].map((p) => new Phaser.Math.Vector2(p.x, p.y));
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
      const t = map.tiles[y][x];
      const pts = diamond(x, y);
      if (t.blocked) g.fillStyle(0xe03030, 0.35).fillPoints(pts, true);
      else if (t.cover) g.fillStyle(0x30e060, 0.35).fillPoints(pts, true);
      g.lineStyle(1, 0x000000, 0.18).strokePoints(pts, true);
    }
    const spot = (s: { x: number; y: number }, color: number, label: string) => {
      g.fillStyle(color, 0.85).fillPoints(diamond(s.x, s.y), true);
      const c = toScreen(s.x + 0.5, s.y + 0.5);
      layer.add(this.add.text(c.x, c.y, label, { fontFamily: 'monospace', fontSize: '8px', color: '#000000' }).setOrigin(0.5).setResolution(1));
    };
    spot(map.spots.gate, 0xffe14d, 'G');
    spot(map.spots.farmer, 0x4d8cff, 'F');
    spot(map.spots.start, 0xff8c1a, '@');
    for (const h of map.spots.henSpawns) spot(h, 0xffffff, 'h');
    for (let y = 0; y < map.rows; y += 4) for (let x = 0; x < map.cols; x += 4) {
      const c = toScreen(x + 0.5, y + 0.5);
      layer.add(this.add.text(c.x, c.y - 2, `${x},${y}`, { fontFamily: 'monospace', fontSize: '8px', color: '#ffffff' }).setOrigin(0.5).setResolution(1));
    }
    this.hover = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '8px', color: '#ffffff', backgroundColor: '#000000a0' })
      .setScrollFactor(0).setDepth(D_DEBUG + 1).setResolution(1);
    layer.add(this.hover);
    this.debugLayer = layer;
  }

  update(time: number, delta: number) {
    this.app.frame(time, delta);
    for (const e of this.app.takeEvents()) this.onEvent(e);
    const { fox } = this.world;
    // Never lost (§4): the fox, and hens near it, show as outlines when a prop in front hides them.
    this.foxHidden = hiddenBehind(this.map, fox.x, fox.y, FOX_BODY_LIFT + fox.z * 16, propHeight);
    this.hiddenHens.clear();
    for (const h of this.world.hens) {
      if (Math.hypot(h.x - fox.x, h.y - fox.y) <= T.outlineHenRange && hiddenBehind(this.map, h.x, h.y, HEN_BODY_LIFT, propHeight)) this.hiddenHens.add(h.id);
    }
    this.foxView.update(fox, time, this.foxHidden);
    this.henViews.update(this.world.hens, time, this.hiddenHens);
    this.farmer.update(this.world, time);
    this.gate.update(this.world, time);
    this.coop.update(this.world, time);
    this.board.update(this.world, time);
    this.hud.update(this.world, time);
    this.touch?.update(time);
    this.target = toScreen(fox.x, fox.y);
    const a = toScreen(0, 0), v = toScreen(fox.vx, fox.vy);
    this.targetDir = { x: v.x - a.x, y: v.y - a.y };
    if (this.debugLayer) {
      const p = this.input.activePointer;
      const gp = toGround(p.worldX, p.worldY);
      this.hover?.setText(`tile ${Math.floor(gp.x)},${Math.floor(gp.y)}  ground ${gp.x.toFixed(2)},${gp.y.toFixed(2)}`).setPosition(2, 2);
    }
    this.cam.update(delta, this.target, this.targetDir, this.scale.width, this.scale.height, this.bounds);
    this.applyCamera();
  }

  /** Placeholder effects for world events (the real ones come with the art and sound, T11, T13). */
  private onEvent(e: WorldEvent) {
    switch (e.type) {
      case 'catch': this.feathers(e.x, e.y); break;
      case 'sack-full': this.foxView.bulge = 18; break;
      case 'exactly': this.feathers(this.world.farmer.x, this.world.farmer.y); break;
      default: break;
    }
  }

  /** A puff of feathers (§3.3.4). */
  private feathers(x: number, y: number) {
    const p = toScreen(x, y, 0.3);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const f = this.add.image(p.x, p.y, 'ph-feather').setDepth(depthKey(x, y) + 0.5);
      this.tweens.add({ targets: f, x: p.x + Math.cos(a) * 10, y: p.y + Math.sin(a) * 6 - 4, alpha: 0, angle: 90, duration: 450, onComplete: () => f.destroy() });
    }
  }

  private applyCamera() {
    this.cameras.main.setScroll(this.cam.scroll.x, this.cam.scroll.y);
  }
}
