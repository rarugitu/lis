/**
 * The generated UI art in the game (T12, PRD Appendix B.6): loads the UI sheets and the font, and gives the
 * renderers (HUD, board, touch controls and the menus of T15) small helpers to pick frames, draw 9-slice panels and
 * show button prompts. Like the characters (D50), the UI needs the generated sheets (`npm run assets`); there are
 * no placeholder pictures for it (D55).
 *
 * Texture keys are the asset IDs of src/assets/spec.ts (`ui-board`, `ui-digit`, `ui-icon`, …); the font's are
 * `font` and `font.json` (src/render/text.ts). Frames of a sheet are numbered row by row (AT-07); use `uiFrame`.
 */
import type Phaser from 'phaser';
import { UI_ICONS, frameIndex, getSpec, type PromptFamily, type UiIcon } from '../assets/spec.ts';
import type { Prompts } from '../input/input.ts';
import { ASSET_BASE } from './scenery.ts';
import { FONT_KEY, preloadFont, registerFont } from './text.ts';

/** Every UI sheet (Appendix B.6). */
export const UI_ASSETS = [
  'ui-board', 'ui-post', 'ui-digit', 'ui-digit-big', 'ui-digit-small', 'ui-sign', 'ui-slot', 'ui-dot', 'ui-hen', 'ui-mark',
  'ui-star', 'ui-egg', 'ui-egg-big', 'ui-sack', 'ui-cell', 'ui-sack-hen', 'ui-pointer', 'ui-alert', 'ui-gate', 'ui-tap',
  'ui-give', 'ui-prompt', 'ui-next', 'ui-panel', 'ui-focus', 'ui-touch-wheel', 'ui-touch-pounce', 'ui-touch-small',
  'ui-touch-pause', 'ui-icon', 'logo',
  // The menus (T15): big versions and the menu pieces.
  'ui-icon-big', 'ui-prompt-big', 'logo-big', 'ui-key', 'ui-pip', 'ui-switch', 'ui-press', 'ui-press-small', 'ui-act',
  'ui-touch-mini', 'ui-gate-spot',
] as const;
export type UiAsset = (typeof UI_ASSETS)[number];

/** 9-slice corner size of the panels (ui-board, ui-sack, ui-panel, ui-focus); the keycap `ui-key` uses 4. */
export const SLICE = 8;

/** Queue the UI sheets and the font in a scene's loader. Call from preload(). */
export function preloadUi(scene: Phaser.Scene): void {
  for (const id of UI_ASSETS) {
    if (scene.textures.exists(id)) continue;
    const s = getSpec(id);
    scene.load.spritesheet(id, `${ASSET_BASE}${id}.png`, { frameWidth: s.w, frameHeight: s.h });
  }
  preloadFont(scene);
}

/** Make the font usable (once per game). Call from create(). */
export function createUi(scene: Phaser.Scene): void {
  if (!scene.cache.bitmapFont.exists(FONT_KEY) && scene.cache.json.exists('font.json')) registerFont(scene);
}

/** Are the files of the UI loaded (the font may not be registered yet, see createUi)? */
export function uiFilesLoaded(scene: Phaser.Scene): boolean {
  return UI_ASSETS.every((id) => scene.textures.exists(id)) && scene.textures.exists('font') && scene.cache.json.exists('font.json');
}

/** Are the UI sheets and the font loaded and ready to draw? */
export function uiLoaded(scene: Phaser.Scene): boolean {
  return UI_ASSETS.every((id) => scene.textures.exists(id)) && scene.cache.bitmapFont.exists(FONT_KEY);
}

/**
 * The frame of a UI sheet: its variant, animation (`still` by default) and frame. For animated pictures pass the
 * time in ms instead of a frame with `uiFrameAt`.
 */
export function uiFrame(id: UiAsset, variant: string | null = null, anim = 'still', frame = 0): number {
  const spec = getSpec(id);
  const a = spec.anims.find((x) => x.name === anim) ? anim : spec.anims[0].name;
  return frameIndex(spec, a, frame, null, variant);
}

/** The frame of a looping UI animation `ms` after it started. */
export function uiFrameAt(id: UiAsset, variant: string | null, anim: string, ms: number): number {
  const a = getSpec(id).anims.find((x) => x.name === anim)!;
  const f = a.ms > 0 ? Math.floor(Math.max(0, ms) / a.ms) % a.frames : 0;
  return uiFrame(id, variant, anim, f);
}

/** Origin of a UI picture: its anchor (AT-02). */
export function uiOrigin(id: UiAsset): [number, number] {
  const s = getSpec(id);
  return [s.anchor[0] / s.w, s.anchor[1] / s.h];
}

/** An image of a UI picture with its origin on the anchor. */
export function uiImage(scene: Phaser.Scene, x: number, y: number, id: UiAsset, variant: string | null = null, anim = 'still'): Phaser.GameObjects.Image {
  const [ox, oy] = uiOrigin(id);
  return scene.add.image(x, y, id, uiFrame(id, variant, anim)).setOrigin(ox, oy);
}

/** Point an image at another picture of the same sheet. */
export function setUi(img: Phaser.GameObjects.Image, id: UiAsset, variant: string | null = null, anim = 'still', frame = 0): Phaser.GameObjects.Image {
  if (img.texture.key !== id) { const [ox, oy] = uiOrigin(id); img.setTexture(id).setOrigin(ox, oy); }
  return img.setFrame(uiFrame(id, variant, anim, frame));
}

/**
 * A 9-slice panel with its top-left at (x, y): `ui-panel` (menus), `ui-board` (the task board), `ui-sack` (the
 * sack view) or `ui-focus` (the chosen item's frame; animate it with `pulseFocus`). Edges stretch, corners don't.
 */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, key: 'ui-panel' | 'ui-board' | 'ui-sack' | 'ui-focus' = 'ui-panel'): Phaser.GameObjects.NineSlice {
  return scene.add.nineslice(x, y, key, 0, Math.max(w, 2 * SLICE), Math.max(h, 2 * SLICE), SLICE, SLICE, SLICE, SLICE).setOrigin(0, 0);
}

/** Resize a panel; keeps its top-left. */
export function sizePanel(p: Phaser.GameObjects.NineSlice, w: number, h: number): Phaser.GameObjects.NineSlice {
  const W = Math.max(Math.round(w), 2 * SLICE), H = Math.max(Math.round(h), 2 * SLICE);
  if (p.width !== W || p.height !== H) p.setSize(W, H);
  return p;
}

/** The focus frame's pulse (2 frames × 250 ms). */
export function pulseFocus(f: Phaser.GameObjects.NineSlice, ms: number): void {
  const frame = uiFrameAt('ui-focus', null, 'pulse', ms);
  if (f.frame.name !== String(frame)) f.setFrame(frame);
}

/** A parent-screen pictogram (`ui-icon`): level, language, music, effects, voice, rumble, motion, … */
export function icon(scene: Phaser.Scene, x: number, y: number, name: UiIcon): Phaser.GameObjects.Image {
  return uiImage(scene, x, y, 'ui-icon', name);
}
export const ICONS = UI_ICONS;

/** The button prompt's sheet variant for the input that drives the fox (null on touch: no prompt). */
export function promptVariant(p: Prompts): PromptFamily | null {
  return p === 'touch' ? null : p;
}

/** The frame of a button prompt: `south` (pounce, give, confirm), `east` (back), `west`, `north`, `start` (pause). */
export function promptFrame(family: PromptFamily, button: 'south' | 'east' | 'west' | 'north' | 'start'): number {
  return uiFrame('ui-prompt', family, button);
}

export { pointerVariant } from './neverlost.ts';
