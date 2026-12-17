/**
 * Draws the generated scenery (T10, PRD §4, Appendix B): loads the sheets from public/assets/gen (made by
 * `npm run assets`) and places the ground and props listed by src/render/scenery-plan.ts, sorted by depth key.
 * Anything without generated art keeps its placeholder box (src/render/placeholders.ts).
 *
 * Use from a scene: `preloadScenery(this)` in preload(), then `drawScenery(this, map)` in create(); it returns
 * null when the sheets are missing (e.g. `npm run dev` before `npm run assets`), so the caller can fall back to
 * placeholders. Characters sort against props with `depthKey(x, y)` of their feet (src/render/iso.ts).
 */
import type Phaser from 'phaser';
import palette from '../../art/palette.json';
import { animKey, frameIndex, getSpec, type AssetSpec } from '../assets/spec.ts';
import type { FarmMap, TilePos } from '../sim/map.ts';
import { depthKey, toScreen } from './iso.ts';
import { BOXES } from './placeholders.ts';
import { SCENERY_ASSETS, planScenery, type SceneryItem, type SceneryPlan } from './scenery-plan.ts';

/** Where the generator writes the sheets, relative to the page. */
export const ASSET_BASE = 'assets/gen/';

/** The colour round the map's diamond (D17): the forest floor seen between the edge trees. */
export const BACKGROUND = palette.colors['forest-1'];

/** Queue every scenery sheet in the scene's loader. Call from preload(). */
export function preloadScenery(scene: Phaser.Scene): void {
  for (const id of SCENERY_ASSETS) {
    if (scene.textures.exists(id)) continue;
    const s = getSpec(id);
    scene.load.spritesheet(id, `${ASSET_BASE}${id}.png`, { frameWidth: s.w, frameHeight: s.h });
  }
}

/** Are all scenery sheets loaded? */
export function sceneryLoaded(scene: Phaser.Scene): boolean {
  return SCENERY_ASSETS.every((id) => scene.textures.exists(id));
}

/** Create (once per game) the Phaser animation for `<id>/<variant>:<anim>:-` and return its key. */
export function ensureAnim(scene: Phaser.Scene, spec: AssetSpec, anim: string, variant: string | null): string {
  const key = animKey(spec.id, anim, null, variant);
  if (scene.anims.exists(key)) return key;
  const a = spec.anims.find((x) => x.name === anim);
  if (!a) throw new Error(`${spec.id} has no animation ${anim}`);
  const frames = Array.from({ length: a.frames }, (_, f) => ({ key: spec.id, frame: frameIndex(spec, anim, f, null, variant) }));
  scene.anims.create({ key, frames, frameRate: a.ms ? 1000 / a.ms : 1, repeat: a.loop === true ? -1 : 0 });
  return key;
}

export type SceneryObject = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

export interface PlacedProp { item: SceneryItem; obj: SceneryObject }

/** World rectangle a placed item covers (its frame, or its crop). */
function rectOf(item: SceneryItem): { x: number; y: number; w: number; h: number } {
  const s = getSpec(item.id);
  const [cx, cy, cw, ch] = item.crop ?? [0, 0, s.w, s.h];
  return { x: item.x - s.anchor[0] + cx, y: item.y - s.anchor[1] + cy, w: cw, h: ch };
}

/** The drawn scenery of one scene, for later tasks: rustling cover, hens hiding in bushes, outlines (T05, T08). */
export class Scenery {
  readonly ground: SceneryObject[] = [];
  readonly props: PlacedProp[] = [];
  private readonly byTile = new Map<string, PlacedProp[]>();
  /** Props that can hide things, bucketed by 64 px screen cells. */
  private readonly hiders = new Map<string, PlacedProp[]>();

  private readonly scene: Phaser.Scene;
  readonly plan: SceneryPlan;

  constructor(scene: Phaser.Scene, plan: SceneryPlan) {
    this.scene = scene;
    this.plan = plan;
  }

  /** @internal */
  addProp(p: PlacedProp) {
    this.props.push(p);
    if (p.item.tile) {
      const k = `${p.item.tile.x},${p.item.tile.y}`;
      (this.byTile.get(k) ?? this.byTile.set(k, []).get(k)!).push(p);
    }
    if (p.item.hides) {
      const r = rectOf(p.item);
      for (let cy = Math.floor(r.y / 64); cy <= Math.floor((r.y + r.h - 1) / 64); cy++) {
        for (let cx = Math.floor(r.x / 64); cx <= Math.floor((r.x + r.w - 1) / 64); cx++) {
          const k = `${cx},${cy}`;
          (this.hiders.get(k) ?? this.hiders.set(k, []).get(k)!).push(p);
        }
      }
    }
  }

  /** The props standing on a tile (a building's are found at its footprint's top-left tile). */
  propsAt(t: TilePos): PlacedProp[] {
    return this.byTile.get(`${t.x},${t.y}`) ?? [];
  }

  /** Show another variant of a tile's prop, e.g. the bush with a hen peeking out: `setVariant(t, 'hen')`. */
  setVariant(t: TilePos, variant: string, anim = 'still'): void {
    for (const p of this.propsAt(t)) {
      const spec = getSpec(p.item.id);
      if (!spec.variants?.includes(variant)) continue;
      p.obj.setFrame(frameIndex(spec, anim, 0, null, variant));
    }
  }

  /** Play a one-off animation on a tile's prop (a bush's or the wheat's rustle), then return to its still frame. */
  play(t: TilePos, anim: string, variant: string | null = null): void {
    for (const p of this.propsAt(t)) {
      const spec = getSpec(p.item.id);
      if (!spec.anims.some((a) => a.name === anim) || !('play' in p.obj)) continue;
      const v = variant ?? p.item.variant;
      const sprite = p.obj as Phaser.GameObjects.Sprite;
      const still = p.item.frame;
      sprite.play(ensureAnim(this.scene, spec, anim, v));
      sprite.once('animationcomplete', () => sprite.setFrame(still));
    }
  }

  /**
   * Is something standing at ground point (x, y) with a sprite covering the world rectangle `r` behind a prop
   * that can hide it? (Its depth key is lower than the prop's and their pictures overlap.) T08 draws the outline then.
   */
  hides(x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean {
    const depth = depthKey(x, y);
    const seen = new Set<PlacedProp>();
    for (let cy = Math.floor(r.y / 64); cy <= Math.floor((r.y + r.h - 1) / 64); cy++) {
      for (let cx = Math.floor(r.x / 64); cx <= Math.floor((r.x + r.w - 1) / 64); cx++) {
        for (const p of this.hiders.get(`${cx},${cy}`) ?? []) {
          if (seen.has(p)) continue;
          seen.add(p);
          if (p.item.depth <= depth) continue;
          const q = rectOf(p.item);
          if (q.x < r.x + r.w && r.x < q.x + q.w && q.y < r.y + r.h && r.y < q.y + q.h) return true;
        }
      }
    }
    return false;
  }
}

const sceneries = new WeakMap<Phaser.Scene, Scenery>();

/** The scenery drawn in a scene, if any. */
export function sceneryOf(scene: Phaser.Scene): Scenery | null {
  return sceneries.get(scene) ?? null;
}

function place(scene: Phaser.Scene, item: SceneryItem): SceneryObject {
  const spec = getSpec(item.id);
  const animated = !!item.anim || spec.anims.some((a) => a.frames > 1);
  const obj: SceneryObject = animated ? scene.add.sprite(item.x, item.y, item.id, item.frame) : scene.add.image(item.x, item.y, item.id, item.frame);
  obj.setOrigin(spec.anchor[0] / spec.w, spec.anchor[1] / spec.h).setDepth(item.depth);
  if (item.crop) obj.setCrop(...item.crop);
  if (item.anim) (obj as Phaser.GameObjects.Sprite).play(ensureAnim(scene, spec, item.anim, item.variant));
  return obj;
}

/**
 * Draw the farm's ground and props from the generated art. Returns null (and draws nothing) when the sheets are
 * not loaded. Tiles without generated art get the placeholder boxes (makePlaceholderTextures must have run).
 */
export function drawScenery(scene: Phaser.Scene, map: FarmMap): Scenery | null {
  if (!sceneryLoaded(scene)) return null;
  const plan = planScenery(map);
  const s = new Scenery(scene, plan);
  scene.cameras.main.setBackgroundColor(BACKGROUND);
  for (const item of plan.ground) s.ground.push(place(scene, item));
  for (const item of plan.props) s.addProp({ item, obj: place(scene, item) });
  for (const t of plan.missing) {
    const kind = map.tiles[t.y][t.x].prop;
    if (!kind || !BOXES[kind] || !scene.textures.exists(`box-${kind}`)) continue;
    const foot = toScreen(t.x + 1, t.y + 1);
    scene.add.image(foot.x, foot.y, `box-${kind}`).setOrigin(0.5, 1).setDepth(depthKey(t.x + 0.5, t.y + 0.5));
  }
  sceneries.set(scene, s);
  return s;
}
