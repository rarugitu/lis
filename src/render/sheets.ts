/**
 * Frame lookup for the character, shadow and effect sheets (T11, PRD Appendix B AT-04, AT-07, AT-08), adapted from
 * Żaba's src/render/sheets.ts. The views pick an animation from the sim's state and events and ask here for the
 * frame, the drawn facing (mirrored for NW, W and SW, D31) and the attachment points from the sheet's JSON.
 * No game rules here: it only reads.
 */
import type Phaser from 'phaser';
import { frameIndex, getSpec, toDrawn, type AssetSpec, type Facing, type Facing8 } from '../assets/spec.ts';
import { ASSET_BASE } from './scenery.ts';

/** The sheets the characters and effects use (T11). */
export const CHARACTER_ASSETS = [
  'fox', 'fox-sack', 'hen', 'farmer', 'shadow-fox', 'shadow-hen', 'shadow-farmer', 'fx-feathers', 'fx-dust', 'fx-sparkle', 'fx-heart',
] as const;
export type CharacterAsset = (typeof CHARACTER_ASSETS)[number];

/** Sheets whose JSON carries attachment points (AT-03). */
const WITH_POINTS = ['fox', 'hen', 'farmer'];

type Points = Record<string, Record<string, [number, number]>[]>;
const points = new Map<string, Points>();

/** Queue the character sheets (and the JSON of those with attachment points). Call from preload(). */
export function preloadCharacters(scene: Phaser.Scene): void {
  for (const id of CHARACTER_ASSETS) {
    if (!scene.textures.exists(id)) {
      const s = getSpec(id);
      scene.load.spritesheet(id, `${ASSET_BASE}${id}.png`, { frameWidth: s.w, frameHeight: s.h });
    }
    if (WITH_POINTS.includes(id) && !points.has(id)) {
      scene.load.json(`${id}-json`, `${ASSET_BASE}${id}.json`);
      scene.load.once(`filecomplete-json-${id}-json`, (_key: string, _type: string, data: { points: Points }) => points.set(id, data.points));
    }
  }
}

/** Are the character sheets and their attachment points loaded? */
export function charactersLoaded(scene: Phaser.Scene): boolean {
  return CHARACTER_ASSETS.every((id) => scene.textures.exists(id)) && WITH_POINTS.every((id) => points.has(id));
}

const FACING_ANGLE: Record<Facing8, number> = { N: 0, NE: 1, E: 2, SE: 3, S: 4, SW: 5, W: 6, NW: 7 };
const MIRROR: Record<Facing, Facing8> = { N: 'N', NE: 'NW', E: 'W', SE: 'SW', S: 'S' };

/**
 * The drawn facing for an animation and whether to mirror it: the wanted one if it is drawn (D31), else the
 * nearest drawn one, mirrored or not (give, look and the farmer's gestures are drawn only facing S and SE).
 * Animations without facings give null.
 */
export function facingFor(spec: AssetSpec, anim: string, want: Facing8): { facing: Facing | null; flip: boolean } {
  const a = spec.anims.find((x) => x.name === anim);
  if (!a || a.facings.length === 0) return { facing: null, flip: false };
  const d = toDrawn(want);
  if (a.facings.includes(d.facing)) return d;
  let best: { facing: Facing; flip: boolean } = { facing: a.facings[0], flip: false }, bestD = 9;
  for (const f of a.facings) {
    for (const flip of [false, true]) {
      const as8 = flip ? MIRROR[f] : f;
      const k = Math.abs(FACING_ANGLE[as8] - FACING_ANGLE[want]), dist = Math.min(k, 8 - k);
      if (dist < bestD) { bestD = dist; best = { facing: f, flip }; }
    }
  }
  return best;
}

/** Frame number within an animation `ms` after it started: loops wrap, the others stop on their last frame. */
export function animFrame(spec: AssetSpec, anim: string, ms: number): number {
  const a = spec.anims.find((x) => x.name === anim);
  if (!a) throw new Error(`${spec.id} has no animation ${anim}`);
  if (a.frames <= 1 || a.ms === 0) return 0;
  const f = Math.floor(Math.max(0, ms) / a.ms);
  return a.loop === true ? f % a.frames : Math.min(a.frames - 1, f);
}

/** How long a one-shot animation plays, in ms. */
export function animLength(id: string, anim: string): number {
  const a = getSpec(id).anims.find((x) => x.name === anim)!;
  return a.frames * a.ms;
}

export interface FramePick { frame: number; index: number; facing: Facing | null; flip: boolean }

/** The sheet frame of `anim` at `ms`, facing `want` (any of the 8), for a variant. */
export function pickFrame(id: string, anim: string, ms: number, want: Facing8 = 'S', variant: string | null = null, frame?: number): FramePick {
  const spec = getSpec(id);
  const { facing, flip } = facingFor(spec, anim, want);
  const f = frame ?? animFrame(spec, anim, ms);
  return { frame: f, index: frameIndex(spec, anim, f, facing, variant), facing, flip };
}

/** An attachment point of a picked frame, in pixels from the sprite's anchor (mirrored when flipped). */
export function pointOf(id: string, anim: string, pick: FramePick, name: string): { x: number; y: number } | null {
  const spec = getSpec(id);
  const p = points.get(id)?.[`${anim}:${pick.facing ?? '-'}`]?.[pick.frame]?.[name];
  if (!p) return null;
  // Phaser mirrors a sprite about its origin, which is the anchor.
  return { x: pick.flip ? spec.anchor[0] - p[0] - 1 : p[0] - spec.anchor[0], y: p[1] - spec.anchor[1] };
}

/** Set a sprite to a picked frame, mirrored as needed, with its origin on the asset's anchor. */
export function showFrame(obj: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image, id: string, pick: FramePick): void {
  const spec = getSpec(id);
  // The origin is the anchor (AT-02); Phaser mirrors about the origin, so the feet stay put.
  obj.setFrame(pick.index).setFlipX(pick.flip).setOrigin(spec.anchor[0] / spec.w, spec.anchor[1] / spec.h);
}

/**
 * A ring-and-fill silhouette of a whole character sheet, with the same frames, for the "never lost" outlines (§4,
 * D27): an outline sprite shows the body's current frame through `showFrame`. The ring stays inside each frame's
 * cell; characters keep a clear margin there (AT-03), so it never bleeds into a neighbour.
 */
export function outlineSheet(scene: Phaser.Scene, key: string, ring: string, fill: string): string {
  const out = `${key}-outline`;
  const tex = scene.textures;
  if (tex.exists(out)) return out;
  const srcTex = tex.get(key);
  const src = srcTex.getSourceImage() as HTMLCanvasElement | HTMLImageElement;
  const w = src.width, h = src.height;
  const t = tex.createCanvas(out, w, h);
  if (!t) return key;
  const ctx = t.context;
  ctx.drawImage(src, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 200;
  ctx.clearRect(0, 0, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (solid(x, y)) { ctx.fillStyle = fill; ctx.fillRect(x, y, 1, 1); continue; }
    if (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1)) { ctx.fillStyle = ring; ctx.fillRect(x, y, 1, 1); }
  }
  t.refresh();
  for (const name of srcTex.getFrameNames()) {
    const f = srcTex.get(name);
    t.add(name, 0, f.cutX, f.cutY, f.cutWidth, f.cutHeight);
  }
  return out;
}
