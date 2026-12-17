/**
 * Text for the parent screens (task T15) in the generated pixel font (T12, src/render/text.ts): every Polish letter,
 * no font file from elsewhere (CLAUDE.md "Privacy"). One drawn size (D59): `size` is kept for the callers and only
 * picks the line spacing; titles are bold (drawn twice, a pixel apart). Text is crisp at every scale (AT-05).
 */
import type Phaser from 'phaser';
import palette from '../../art/palette.json';
import { FONT_KEY } from './text.ts';

/** Text sizes of T15's layout. The pixel font has one size; they stay so the layout code reads the same. */
export const SIZE = { small: 8, body: 9, label: 10, title: 12 } as const;
/** Line height of body text. */
export const LINE_H = 12;
export const INK = palette.colors.ink;
export const CREAM = palette.colors.cream;

interface FontJson { chars: string; advance: number[]; cellW: number }
let advances: Map<string, number> | null = null;
let fallback = 6;

/** The font's advances, read once from `font.json` (loaded by src/render/ui-art.ts). */
function advanceTable(scene?: Phaser.Scene): Map<string, number> {
  if (advances) return advances;
  const json = (scene ?? lastScene)?.cache.json.get('font.json') as FontJson | undefined;
  if (!json) return new Map();
  fallback = json.cellW;
  advances = new Map([...json.chars].map((ch, i) => [ch, json.advance[i] ?? json.cellW]));
  return advances;
}
let lastScene: Phaser.Scene | null = null;

/** Width in game pixels of a string (bold is one pixel wider). */
export function textWidth(s: string, _size: number = SIZE.label, bold = false): number {
  const a = advanceTable();
  let w = 0;
  for (const ch of s) w += a.get(ch) ?? fallback;
  // The last glyph's advance includes the 1 px gap after it.
  return Math.max(0, w - 1) + (bold ? 1 : 0);
}

/** Break text into lines of at most `maxW` pixels; `\n` breaks a line and a blank line stays blank. */
export function wrap(s: string, maxW: number, size: number = SIZE.body): string[] {
  const out: string[] = [];
  for (const para of s.split('\n')) {
    if (para.trim() === '') { out.push(''); continue; }
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (line && textWidth(test, size) > maxW) { out.push(line); line = word; } else line = test;
    }
    out.push(line);
  }
  return out;
}

export interface TextOpts { size?: number; color?: string; bold?: boolean; align?: 'left' | 'center' | 'right'; shadow?: boolean }

const tint = (css: string) => parseInt(css.replace('#', ''), 16);

/**
 * A line of text with its top-left (or top-centre, top-right) at whole pixels: a container of bitmap texts (the
 * shadow, the letters, and for bold the letters again one pixel to the right).
 */
export function addText(scene: Phaser.Scene, x: number, y: number, s: string, o: TextOpts = {}): Phaser.GameObjects.Container {
  lastScene = scene;
  advanceTable(scene);
  const w = textWidth(s, o.size, o.bold);
  const left = o.align === 'center' ? Math.round(x - w / 2) : o.align === 'right' ? Math.round(x - w) : Math.round(x);
  // The font's cell keeps two rows above the capitals for accents, so the letters start about 2 px below `y`.
  const c = scene.add.container(left, Math.round(y));
  const offsets = o.bold ? [0, 1] : [0];
  if (o.shadow) for (const dx of offsets) c.add(scene.add.bitmapText(dx + 1, 1, FONT_KEY, s).setTint(tint(INK)));
  for (const dx of offsets) c.add(scene.add.bitmapText(dx, 0, FONT_KEY, s).setTint(tint(o.color ?? INK)));
  c.setSize(w, LINE_H);
  return c;
}
