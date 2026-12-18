/**
 * The farm scene (PRD §4): draws the farm map and the characters in 2:1 isometric with placeholder shapes, with a
 * camera that follows the fox. Things are drawn in order of their ground position (depth key, src/render/iso.ts),
 * so the fox passes behind trees and fences. With ?debug it shows tiles, collision, cover, spots and the
 * fox's grab circle.
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';
import type { FarmMap } from '../sim/map.ts';
import { T } from '../sim/tuning.ts';
import type { World } from '../sim/world.ts';
import { FollowCamera } from './camera.ts';
import { depthKey, mapBounds, toGround, toScreen, type Bounds, type Point } from './iso.ts';
import { BOXES, GROUND_COLORS, makePlaceholderTextures } from './placeholders.ts';
import { createUi } from './ui-art.ts';
import type { Prompts } from '../input/input.ts';
import { drawScenery, preloadScenery, sceneryOf } from './scenery.ts';
import { Effects } from './fx.ts';
import { retryDelay } from './load.ts';
import { TouchControls } from './touch.ts';
import { touchRects } from '../input/touch.ts';
import { FOX_BODY_LIFT, FoxView, HEN_BODY_LIFT, HenViews } from './actors.ts';
import { hiddenBehind } from './neverlost.ts';
import type { Tile } from '../sim/map.ts';
import { Hud } from './hud.ts';
import { BoardView, CoopView, D_BOARD, FarmerView, GateView } from './board.ts';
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
  /** ?debug: the circle round the fox within which the pounce button grabs a hen (`grabRadius`, D70, D74). */
  grabCircle: Phaser.GameObjects.Graphics | null = null;
  private foxView!: FoxView;
  private henViews!: HenViews;
  /** The screen overlays and the farmer's board (public for the end-to-end tests). */
  hud!: Hud;
  board!: BoardView;
  /** The on-screen controls, on a tablet or with ?touch (task T09); null otherwise. */
  touch: TouchControls | null = null;
  private farmer!: FarmerView;
  gate!: GateView;
  private coop!: CoopView;
  /** Is the fox hidden behind a prop (it shows as an outline, §4)? And which hens are. */
  foxHidden = false;
  readonly hiddenHens = new Set<number>();
  private fx!: Effects;

  constructor() { super('farm'); }

  get app(): App { return this.registry.get('app') as App; }
  get world(): World { return this.app.world; }
  get map(): FarmMap { return this.world.map; }

  /** Button pictures to show: on a tablet with the touch controls, none until a controller or key is used (D57). */
  private prompts(): Prompts {
    return this.touch && !this.app.input.active ? 'touch' : this.app.input.prompts;
  }

  create() {
    this.cameras.main.setBackgroundColor(GROUND_COLORS.forest[0]);
    makePlaceholderTextures(this);
    createUi(this);
    this.bounds = mapBounds(this.map.cols, this.map.rows);
    // Generated art (T10, src/render/scenery.ts), loaded by LoadScene; placeholder shapes until all of it is there.
    if (!drawScenery(this, this.map)) this.retryScenery([...this.buildGround(), ...this.buildProps()]);
    this.foxView = new FoxView(this);
    this.henViews = new HenViews(this, this.map);
    this.farmer = new FarmerView(this, this.world);
    this.gate = new GateView(this, this.world, () => this.prompts());
    this.coop = new CoopView(this, this.world);
    this.board = new BoardView(this, this.world);
    this.fx = new Effects(this);
    // On an iPad (or with ?touch): the wheel, the buttons and tap-to-move (§5, task T09). The HUD keeps clear of them.
    const touch = this.app.platform.touchControls;
    this.hud = new Hud(this, { rightInset: touch ? 26 : 0, avoid: () => (this.touch ? touchRects(this.touch.layout) : []), prompts: () => this.prompts() });
    if (touch) this.touch = new TouchControls(this, this.app);
    if (new URLSearchParams(location.search).has('debug')) this.buildDebug();
    const { fox } = this.world;
    this.target = toScreen(fox.x, fox.y);
    this.cam.snap(this.target, this.scale.width, this.scale.height, this.bounds);
    this.applyCamera();
  }

  /** Keep loading the missing scenery while the game runs on placeholders, then swap the real art in (D75). */
  private retryScenery(placeholders: Phaser.GameObjects.Image[], tries = 0) {
    this.time.delayedCall(retryDelay(tries), () => {
      preloadScenery(this);
      this.load.once(Phaser.Loader.Events.COMPLETE, () => {
        if (drawScenery(this, this.map)) for (const p of placeholders) p.destroy();
        else this.retryScenery(placeholders, tries + 1);
      });
      this.load.start();
    });
  }

  private buildGround(): Phaser.GameObjects.Image[] {
    const { map } = this;
    const out: Phaser.GameObjects.Image[] = [];
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
      const t = map.tiles[y][x];
      const kind = t.ch === 'G' ? 'gate' : t.prop === 'flowers' ? 'flowers' : t.ground;
      const p = toScreen(x, y);
      out.push(this.add.image(p.x, p.y, `ground-${kind}-${(x + y) & 1}`).setOrigin(0.5, 0).setDepth(D_GROUND));
    }
    return out;
  }

  /** One upright box per blocking or cover tile, sorted by the depth key of the tile's centre. */
  private buildProps(): Phaser.GameObjects.Image[] {
    const { map } = this;
    const out: Phaser.GameObjects.Image[] = [];
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
      const t = map.tiles[y][x];
      const kind = t.prop && t.prop !== 'flowers' ? t.prop : t.ground === 'bush' || t.ground === 'wheat' ? t.ground : null;
      if (!kind || !BOXES[kind]) continue;
      const foot = toScreen(x + 1, y + 1); // the tile's bottom corner
      out.push(this.add.image(foot.x, foot.y, `box-${kind}`).setOrigin(0.5, 1).setDepth(depthKey(x + 0.5, y + 0.5)));
    }
    return out;
  }

  /** ?debug: tile grid and coordinates, collision (red), cover (green), spots, the grab circle, and the tile under the pointer. */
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
    // A circle on the ground is a 2:1 ellipse on the screen; a hen is grabbed when its feet (its centre) are inside.
    const edge = Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2;
      const p = toScreen(Math.cos(a) * T.grabRadius, Math.sin(a) * T.grabRadius);
      return new Phaser.Math.Vector2(p.x, p.y);
    });
    this.grabCircle = this.add.graphics();
    this.grabCircle.fillStyle(0xffe14d, 0.15).fillPoints(edge, true).lineStyle(1, 0xffe14d, 1).strokePoints(edge, true);
    layer.add(this.grabCircle);
    this.debugLayer = layer;
  }

  update(time: number, delta: number) {
    this.app.frame(time, delta);
    for (const e of this.app.takeEvents()) this.onEvent(e, time);
    const { fox } = this.world;
    // Never lost (§4): the fox and every hen show as outlines when a prop in front hides them, however far a hen is
    // from the fox (D72: a hen behind the forest edge vanished when it was more than 4 tiles away).
    this.foxHidden = hiddenBehind(this.map, fox.x, fox.y, FOX_BODY_LIFT + fox.z * 16, propHeight);
    this.hiddenHens.clear();
    for (const h of this.world.hens) {
      if (hiddenBehind(this.map, h.x, h.y, HEN_BODY_LIFT, propHeight)) this.hiddenHens.add(h.id);
    }
    this.foxView.update(this.world, time, this.foxHidden);
    this.henViews.update(this.world.hens, time, this.hiddenHens);
    this.farmer.update(this.world, time);
    this.gate.update(this.world, time);
    this.coop.update(this.world, time);
    this.board.update(this.world, time);
    this.fx.update(time);
    this.hud.update(this.world, time, this.app.screen !== 'play' && this.app.screen !== 'title');
    this.touch?.update(time);
    this.target = toScreen(fox.x, fox.y);
    const a = toScreen(0, 0), v = toScreen(fox.vx, fox.vy);
    this.targetDir = { x: v.x - a.x, y: v.y - a.y };
    if (this.debugLayer) {
      this.grabCircle?.setPosition(Math.round(this.target.x), Math.round(this.target.y));
      const p = this.input.activePointer;
      const gp = toGround(p.worldX, p.worldY);
      this.hover?.setText(`tile ${Math.floor(gp.x)},${Math.floor(gp.y)}  ground ${gp.x.toFixed(2)},${gp.y.toFixed(2)}`).setPosition(2, 2);
    }
    this.cam.update(delta, this.target, this.targetDir, this.scale.width, this.scale.height, this.bounds);
    this.applyCamera();
  }

  /** Effects for world events (T11): feathers, dust, sparkles and hearts; the sack wriggles, bushes rustle. */
  private onEvent(e: WorldEvent, now: number) {
    const { world, fx } = this;
    switch (e.type) {
      case 'pounce': fx.dust(e.x, e.y, now); break;
      case 'land': fx.dust(e.x, e.y, now); break;
      case 'catch': fx.feathers(e.x, e.y, now); this.foxView.jiggle(now); break;
      case 'sack-full': fx.feathers(e.x, e.y, now); this.foxView.jiggle(now); break;
      case 'release': fx.feathers(e.x, e.y, now); this.foxView.released(now); break;
      case 'hide': {
        const h = world.hen(e.henId);
        const t = h?.cover ?? { x: Math.floor(e.x), y: Math.floor(e.y) };
        sceneryOf(this)?.play({ x: Math.floor(t.x), y: Math.floor(t.y) }, 'rustle');
        break;
      }
      case 'count': this.farmer.counted(now); break;
      case 'exactly': {
        const f = world.farmer;
        fx.hearts(f.x, f.y, 40, now);
        fx.hearts(world.fox.x, world.fox.y, 28, now + 400, 2);
        this.sparkles(now, 4);
        break;
      }
      case 'golden-egg': this.sparkles(now, 5); break;
      case 'egg': this.sparkles(now, 2); break;
      case 'evening-egg': this.sparkles(now, 1); break;
      default: break;
    }
  }

  /** Sparkles round the farmer's board, spaced in time (no flashing, T11). */
  private sparkles(now: number, n: number) {
    const f = toScreen(this.world.farmer.x, this.world.farmer.y);
    const d = D_BOARD + 5;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + now / 1000;
      this.fx.sparkle(f.x + 22 + Math.cos(a) * 20, f.y - 56 + Math.sin(a) * 12, d, now);
    }
  }

  private applyCamera() {
    this.cameras.main.setScroll(this.cam.scroll.x, this.cam.scroll.y);
  }
}
