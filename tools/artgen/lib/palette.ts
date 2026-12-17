/** The palette (PRD Appendix C, AT-06), read from art/palette.json, and PNG encoding (ported from Żaba). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import type { Pix } from './pixel.ts';

export const PALETTE_PATH = fileURLToPath(new URL('../../../art/palette.json', import.meta.url));

export interface Palette {
  colors: Record<string, string>;
  shadow: { color: string; alpha: number };
}

export const palette: Palette = JSON.parse(readFileSync(PALETTE_PATH, 'utf8'));

export type RGBA = [number, number, number, number];

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16),
];

/** Resolve a palette name to RGBA. 'shadow' is the one see-through tone. */
export function rgba(name: string): RGBA {
  if (name === 'shadow') return [...hex(palette.shadow.color), Math.round(palette.shadow.alpha * 255)];
  const h = palette.colors[name];
  if (!h) throw new Error(`Colour "${name}" is not in art/palette.json`);
  return [...hex(h), 255];
}

/** All allowed RGBA values (for validating overrides and outputs). */
export function allowedRGBA(): Set<string> {
  const s = new Set<string>();
  for (const name of Object.keys(palette.colors)) s.add(rgba(name).join(','));
  s.add(rgba('shadow').join(','));
  return s;
}

/** Encode a palette canvas as PNG bytes. */
export function encodePNG(p: Pix): Buffer {
  const png = new PNG({ width: p.w, height: p.h });
  for (let i = 0; i < p.data.length; i++) {
    const c = p.data[i];
    const v: RGBA = c === null ? [0, 0, 0, 0] : rgba(c);
    png.data[i * 4] = v[0]; png.data[i * 4 + 1] = v[1]; png.data[i * 4 + 2] = v[2]; png.data[i * 4 + 3] = v[3];
  }
  return PNG.sync.write(png, { colorType: 6 });
}

/** Encode raw RGBA bytes as PNG (templates, previews). */
export function encodeRGBA(w: number, h: number, data: Uint8Array): Buffer {
  const png = new PNG({ width: w, height: h });
  png.data.set(data);
  return PNG.sync.write(png, { colorType: 6 });
}

export function decodePNG(buf: Buffer): { w: number; h: number; data: Uint8Array } {
  const png = PNG.sync.read(buf);
  return { w: png.width, h: png.height, data: new Uint8Array(png.data) };
}

/** Problems with raw RGBA pixels: any pixel that is neither transparent nor a palette colour (AG-05). */
export function offPalette(data: Uint8Array, w: number): string[] {
  const allowed = allowedRGBA();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const key = `${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`;
    if (!allowed.has(key)) return [`colour rgba(${key}) at ${(i / 4) % w},${Math.floor(i / 4 / w)} is not in the palette`];
  }
  return [];
}
