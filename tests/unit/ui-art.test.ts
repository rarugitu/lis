import { describe, expect, it } from 'vitest';
import { ALPHABET, APP_ICONS, FONT, PROMPT_FAMILIES, getSpec } from '../../src/assets/spec.ts';
import { advanceOf, glyphOf, renderText } from '../../tools/artgen/assets/ui-font.ts';
import { foxFace } from '../../tools/artgen/assets/ui-appicon.ts';
import { prompt } from '../../tools/artgen/assets/ui-prompt.ts';
import { pointerVariant } from '../../src/render/neverlost.ts';
import { promptsFor, KEYBOARD_KEY, TOUCH_KEY } from '../../src/input/input.ts';
import { wheelVariant } from '../../src/input/touch.ts';
import type { Pix } from '../../tools/artgen/lib/pixel.ts';

const key = (p: Pix) => { const rows: string[] = []; for (let y = 0; y < p.h; y++) { let r = ''; for (let x = 0; x < p.w; x++) r += p.get(x, y) === null ? '.' : '#'; rows.push(r); } return rows.join('/'); };
const inked = (p: Pix) => key(p).replace(/[./]/g, '').length;

describe('pixel font (T12, D59)', () => {
  const both = [...ALPHABET, ...ALPHABET.toLowerCase()];

  it('has every Polish letter in both cases, and renders the full alphabet', () => {
    for (const ch of both) expect(FONT.chars, ch).toContain(ch);
    for (const s of [ALPHABET, ALPHABET.toLowerCase()]) {
      const p = renderText(s);
      expect(p.w).toBe([...s].reduce((a, ch) => a + advanceOf(ch), 0));
      expect(inked(p)).toBeGreaterThan(s.length * 8);
    }
  });

  it('draws every glyph, and no two letters alike', () => {
    const seen = new Map<string, string>();
    for (const ch of both) {
      const g = glyphOf(ch);
      expect(inked(g), ch).toBeGreaterThan(3);
      const k = key(g);
      expect(seen.get(k), `${ch} looks like ${seen.get(k)}`).toBeUndefined();
      seen.set(k, ch);
    }
  });

  it('marks each Polish letter differently from its base letter', () => {
    const base: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
    for (const [pl, b] of Object.entries(base)) for (const [x, y] of [[pl, b], [pl.toUpperCase(), b.toUpperCase()]]) {
      expect(key(glyphOf(x)), `${x} vs ${y}`).not.toBe(key(glyphOf(y)));
    }
    expect(key(glyphOf('ź'))).not.toBe(key(glyphOf('ż')));
  });

  it('draws what the parent screens need beyond letters', () => {
    for (const ch of '0123456789.,:;!?()-–—…„”‹›✕○→←↑↓·©') expect(FONT.chars, ch).toContain(ch);
  });
});

describe('app icons (D58)', () => {
  it('keep the fox face inside the maskable icon\'s safe zone (the middle 80 % circle)', () => {
    const ic = APP_ICONS.find((i) => i.file === 'icon-maskable-512.png')!;
    const face = foxFace(32);
    const off = (ic.size - face.w * ic.scale) / 2;
    const c = ic.size / 2, r = ic.size * 0.4;
    for (let y = 0; y < face.h; y++) for (let x = 0; x < face.w; x++) {
      if (face.get(x, y) === null) continue;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const px = off + (x + dx) * ic.scale, py = off + (y + dy) * ic.scale;
        expect(Math.hypot(px - c, py - c), `pixel ${x},${y}`).toBeLessThanOrEqual(r);
      }
    }
  });

  it('fill the plain icons exactly by whole-number scaling', () => {
    for (const ic of APP_ICONS) if (!('background' in ic)) {
      const art = 'simplified' in ic ? foxFace(16) : foxFace(32);
      expect(art.w * ic.scale, ic.file).toBe(ic.size);
    }
  });
});

describe('button prompts by controller family (§5, D57)', () => {
  it('look different for every family', () => {
    for (const b of ['south', 'east', 'west', 'north']) {
      const seen = new Set(PROMPT_FAMILIES.map((f) => key(prompt(f, b)) + JSON.stringify([...Array(13)].map((_, i) => prompt(f, b).get(6, i)))));
      expect(seen.size, b).toBe(PROMPT_FAMILIES.length);
    }
    expect(getSpec('ui-prompt').variants).toEqual([...PROMPT_FAMILIES]);
  });

  it('follow whoever drives the fox', () => {
    const pad = (family: string, k = `pad:0:${family}`) => ({ key: k, family: family as never, connected: true });
    const kb = { key: KEYBOARD_KEY, family: 'generic' as never, connected: true };
    const touch = { key: TOUCH_KEY, family: 'generic' as never, connected: true };
    expect(promptsFor(null, [])).toBe('keys');
    expect(promptsFor(null, [pad('xbox')])).toBe('xbox');
    expect(promptsFor('pad:0:ps', [pad('ps'), kb])).toBe('ps');
    expect(promptsFor('pad:0:nintendo', [pad('nintendo')])).toBe('nintendo');
    expect(promptsFor('pad:0:generic', [pad('generic')])).toBe('neutral');
    expect(promptsFor(KEYBOARD_KEY, [pad('ps'), kb])).toBe('keys');
    expect(promptsFor(TOUCH_KEY, [pad('ps'), touch])).toBe('touch');
  });
});

describe('pictures picked by the game', () => {
  it('points the edge pointer in one of 8 drawn directions (D56)', () => {
    expect(pointerVariant('hen', 0)).toBe('hen-e');
    expect(pointerVariant('hen', Math.PI / 2)).toBe('hen-s');
    expect(pointerVariant('house', Math.PI)).toBe('house-w');
    expect(pointerVariant('house', -Math.PI / 2)).toBe('house-n');
    expect(pointerVariant('hen', -Math.PI / 4 + 0.1)).toBe('hen-ne');
    expect(pointerVariant('hen', 3 * Math.PI / 4)).toBe('hen-sw');
  });

  it('lights the wheel by the held quarters; opposite ones cancel out', () => {
    expect(wheelVariant(new Set())).toBe('none');
    expect(wheelVariant(new Set(['up']))).toBe('up');
    expect(wheelVariant(new Set(['up', 'right']))).toBe('up-right');
    expect(wheelVariant(new Set(['up', 'down', 'left']))).toBe('left');
    expect(getSpec('ui-touch-wheel').variants).toContain(wheelVariant(new Set(['down', 'left'])));
  });
});
