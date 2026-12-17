/**
 * Text for the parent screens (task T15). A placeholder: the device's own sans-serif font through Phaser's canvas
 * text, so no font file is downloaded (CLAUDE.md "Privacy"). T12's pixel font with the Polish letters replaces it;
 * keep this module's three functions (`addText`, `textWidth`, `wrap`) and swap what they draw with.
 */
import type Phaser from 'phaser';

export const UI_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
/** Text sizes in game pixels: labels, body text of the parent pages, titles. */
export const SIZE = { small: 8, body: 9, label: 10, title: 12 } as const;
/** Line height of body text. */
export const LINE_H = 12;
export const INK = '#2a1a10';
export const CREAM = '#fbf1e0';

let measureCtx: CanvasRenderingContext2D | null = null;
const fontOf = (size: number, bold: boolean) => `${bold ? 'bold ' : ''}${size}px ${UI_FONT}`;

/** Width in game pixels of a string at a size. */
export function textWidth(s: string, size: number = SIZE.label, bold = false): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * size * 0.55;
  measureCtx.font = fontOf(size, bold);
  return Math.ceil(measureCtx.measureText(s).width);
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

/** A line of text with its top-left (or top-centre, top-right) at whole pixels. */
export function addText(scene: Phaser.Scene, x: number, y: number, s: string, o: TextOpts = {}): Phaser.GameObjects.Text {
  const t = scene.add.text(0, 0, s, {
    fontFamily: UI_FONT, fontSize: `${o.size ?? SIZE.label}px`, fontStyle: o.bold ? 'bold' : 'normal', color: o.color ?? INK,
    ...(o.shadow ? { shadow: { offsetX: 1, offsetY: 1, color: INK, blur: 0, fill: true } } : {}),
  }).setResolution(1);
  const ox = o.align === 'center' ? 0.5 : o.align === 'right' ? 1 : 0;
  t.setOrigin(ox, 0);
  t.setPosition(Math.round(x), Math.round(y));
  return t;
}
