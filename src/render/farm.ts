/**
 * The farm scene (PRD §4): draws the farm map in 2:1 isometric with placeholder shapes, with a camera that follows
 * a point. Things are drawn in order of their ground position (depth key, src/render/iso.ts), so later the fox
 * passes behind trees and fences. With ?debug it shows tiles, collision, cover and spots, and (until the fox
 * exists, task T04) the arrow keys pan the camera.
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';
import { tileCenter, type FarmMap } from '../sim/map.ts';
import { FollowCamera } from './camera.ts';
import { depthKey, mapBounds, toGround, toScreen, type Bounds, type Point } from './iso.ts';
import { BOXES, GROUND_COLORS, makePlaceholderTextures } from './placeholders.ts';
import { drawScenery, preloadScenery } from './scenery.ts';

/** Ground tiles sit below everything; the debug overlay above everything. */
export const D_GROUND = -1_000_000;
export const D_DEBUG = 1_000_000;

/** Camera pan speed with the arrow keys in ?debug, in screen pixels per second. */
const DEBUG_PAN_SPEED = 360;

export class FarmScene extends Phaser.Scene {
  readonly cam = new FollowCamera();
  /** The ?debug overlay, or null when it's off. */
  debugLayer: Phaser.GameObjects.Container | null = null;
  /** The point the camera follows, in screen pixels (world space). The fox takes this over in task T04. */
  target: Point = { x: 0, y: 0 };
  private targetDir: Point = { x: 0, y: 0 };
  private bounds!: Bounds;
  private hover: Phaser.GameObjects.Text | null = null;

  constructor() { super('farm'); }

  get app(): App { return this.registry.get('app') as App; }
  get map(): FarmMap { return this.app.map; }

  preload() { preloadScenery(this); }

  create() {
    this.cameras.main.setBackgroundColor(GROUND_COLORS.forest[0]);
    makePlaceholderTextures(this);
    this.bounds = mapBounds(this.map.cols, this.map.rows);
    // Generated art (T10, src/render/scenery.ts); the placeholder shapes stay as the fallback without it.
    if (!drawScenery(this, this.map)) { this.buildGround(); this.buildProps(); }
    if (new URLSearchParams(location.search).has('debug')) this.buildDebug();
    const start = tileCenter(this.map.spots.start);
    this.target = toScreen(start.x, start.y);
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
    if (this.debugLayer) {
      // Until the fox exists (task T04), movement input pans the camera in ?debug.
      const { mx, my } = this.app.lastInput;
      this.targetDir = { x: mx, y: my };
      this.target = {
        x: Math.max(this.bounds.left, Math.min(this.bounds.right, this.target.x + mx * DEBUG_PAN_SPEED * delta / 1000)),
        y: Math.max(this.bounds.top, Math.min(this.bounds.bottom, this.target.y + my * DEBUG_PAN_SPEED * delta / 1000)),
      };
      const p = this.input.activePointer;
      const gp = toGround(p.worldX, p.worldY);
      this.hover?.setText(`tile ${Math.floor(gp.x)},${Math.floor(gp.y)}  ground ${gp.x.toFixed(2)},${gp.y.toFixed(2)}`).setPosition(2, 2);
    }
    this.cam.update(delta, this.target, this.targetDir, this.scale.width, this.scale.height, this.bounds);
    this.applyCamera();
  }

  private applyCamera() {
    this.cameras.main.setScroll(this.cam.scroll.x, this.cam.scroll.y);
  }
}
