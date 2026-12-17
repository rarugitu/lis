/** A row of placeholder pixel digits and signs (glyph-* textures, src/render/placeholders.ts). */
import type Phaser from 'phaser';
import { GLYPH_H, GLYPH_W } from './placeholders.ts';

export class Digits {
  private imgs: Phaser.GameObjects.Image[] = [];
  private scene: Phaser.Scene;
  private scale: number;
  private depth: number;
  private fixed: boolean;

  constructor(scene: Phaser.Scene, scale: number, depth: number, fixed = false) {
    this.scene = scene; this.scale = scale; this.depth = depth; this.fixed = fixed;
  }

  /** Width in pixels of a text at this scale (glyphs share their outline column). */
  width(text: string): number { return text.length ? ((GLYPH_W - 1) * text.length + 1) * this.scale : 0; }
  get height(): number { return GLYPH_H * this.scale; }

  /** Show `text` (digits, + and -) with its top-left, top-centre or top-right at (x, y). */
  show(text: string, x: number, y: number, align: 'left' | 'center' | 'right' = 'left', tint = 0xffffff, alpha = 1) {
    while (this.imgs.length < text.length) {
      const img = this.scene.add.image(0, 0, 'glyph-0').setOrigin(0, 0).setScale(this.scale).setDepth(this.depth);
      if (this.fixed) img.setScrollFactor(0);
      this.imgs.push(img);
    }
    const w = this.width(text);
    const x0 = Math.round(align === 'left' ? x : align === 'center' ? x - w / 2 : x - w);
    this.imgs.forEach((img, i) => {
      if (i >= text.length) { img.setVisible(false); return; }
      img.setTexture(`glyph-${text[i]}`).setVisible(true).setTint(tint).setAlpha(alpha)
        .setPosition(x0 + i * (GLYPH_W - 1) * this.scale, Math.round(y));
    });
  }

  hide() { for (const img of this.imgs) img.setVisible(false); }
}
