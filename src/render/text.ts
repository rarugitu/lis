/**
 * The generated pixel font (T12, FONT in src/assets/spec.ts) as a Phaser bitmap font with proportional spacing,
 * ported from Żaba's src/render/text.ts. Text is for the parent screens only (kids never read); it is white and
 * tinted, with an optional 1 px shadow. Every Polish letter is in it (tests/unit/ui-art.test.ts).
 *
 *   preloadFont(scene) in preload(), registerFont(scene) in create() (src/render/ui-art.ts does both),
 *   then addText(scene, x, y, 'Zażółć gęślą jaźń'), textWidth(scene, s), wrap(scene, s, maxW).
 */
import type Phaser from 'phaser';
import palette from '../../art/palette.json';
import { ASSET_BASE } from './scenery.ts';

export const FONT_KEY = 'lis-font';

interface FontJson { cellW: number; cellH: number; lineHeight?: number; perRow: number; chars: string; advance: number[] }

const hex = (name: keyof typeof palette.colors) => parseInt(palette.colors[name].slice(1), 16);
/** Text colours from the palette (Appendix C). */
export const TEXT = { ink: hex('ink'), white: hex('white'), cream: hex('cream'), yellow: hex('yellow'), shadow: hex('ink') } as const;

export function preloadFont(scene: Phaser.Scene): void {
  if (!scene.textures.exists('font')) scene.load.image('font', `${ASSET_BASE}font.png`);
  if (!scene.cache.json.exists('font.json')) scene.load.json('font.json', `${ASSET_BASE}font.json`);
}

/**
 * Register the font as a fixed-cell bitmap font with each glyph's own advance (what Phaser's RetroFont parser builds,
 * done here so this module needs no Phaser at import time and stays usable from unit-tested code).
 */
export function registerFont(scene: Phaser.Scene): void {
  if (scene.cache.bitmapFont.exists(FONT_KEY)) return;
  const json = scene.cache.json.get('font.json') as FontJson;
  const frame = scene.textures.getFrame('font');
  const tw = frame.source.width, th = frame.source.height;
  const w = json.cellW, h = json.cellH;
  const chars: Record<number, unknown> = {};
  [...json.chars].forEach((ch, i) => {
    const x = (i % json.perRow) * w, y = Math.floor(i / json.perRow) * h;
    chars[ch.charCodeAt(0)] = {
      x, y, width: w, height: h, centerX: Math.floor(w / 2), centerY: Math.floor(h / 2), xOffset: 0, yOffset: 0,
      xAdvance: json.advance[i] ?? w, data: {}, kerning: {},
      u0: (frame.cutX + x) / tw, v0: 1 - (frame.cutY + y) / th, u1: (frame.cutX + x + w) / tw, v1: 1 - (frame.cutY + y + h) / th,
    };
  });
  const data = { retroFont: true, font: 'font', size: w, lineHeight: json.lineHeight ?? h + 1, chars };
  scene.cache.bitmapFont.add(FONT_KEY, { data, frame: null, texture: 'font' });
}

/** Line height of the font in pixels. */
export function lineHeight(scene: Phaser.Scene): number {
  const json = scene.cache.json.get('font.json') as FontJson;
  return json.lineHeight ?? json.cellH + 1;
}

/** Pixel width of one line of text. */
export function textWidth(scene: Phaser.Scene, s: string): number {
  const json = scene.cache.json.get('font.json') as FontJson;
  let w = 0;
  for (const ch of s) { const i = [...json.chars].indexOf(ch); w += i >= 0 ? json.advance[i] : json.cellW; }
  return w;
}

/** Characters of `s` the font can't draw (for tests and translation checks). */
export function missingGlyphs(scene: Phaser.Scene, s: string): string[] {
  const json = scene.cache.json.get('font.json') as FontJson;
  const have = new Set([...json.chars, '\n']);
  return [...new Set([...s].filter((ch) => !have.has(ch)))];
}

/** Wrap text to a pixel width; keeps blank lines. */
export function wrap(scene: Phaser.Scene, s: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of s.split('\n')) {
    if (para.trim() === '') { out.push(''); continue; }
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (textWidth(scene, test) > maxW && line) { out.push(line); line = word; }
      else line = test;
    }
    out.push(line);
  }
  return out;
}

/**
 * Text with its top-left at (x, y), in `color` (a 0xRRGGBB tint), with a 1 px ink shadow below and to the right.
 * A container, so it moves, fades and sets its depth as one; `.setScrollFactor(0)` for screen text.
 */
export function addText(scene: Phaser.Scene, x: number, y: number, s: string, color: number = TEXT.white, shadow = true): Phaser.GameObjects.Container {
  const c = scene.add.container(Math.round(x), Math.round(y));
  if (shadow) c.add(scene.add.bitmapText(1, 1, FONT_KEY, s).setTint(TEXT.shadow));
  c.add(scene.add.bitmapText(0, 0, FONT_KEY, s).setTint(color));
  return c;
}

/** Change the text of an `addText` container. */
export function setText(c: Phaser.GameObjects.Container, s: string): void {
  for (const t of c.list) (t as Phaser.GameObjects.BitmapText).setText(s);
}
