/**
 * A row of the generated digits (T12, Appendix B.6), for the task board, the HUD, the sack view and the evening:
 * `mid` (ui-digit, 12×16 with its outline: the board, the corner, the difference), `big` (ui-digit-big, 24×32: the
 * sack view's count and the evening) and `small` (ui-digit-small, 7×9: the egg totals). Kids read digits, not words.
 * Positions are of the digits' outlined shapes (each sheet frame keeps a clear 1 px border round them).
 */
import type Phaser from 'phaser';
import { uiFrame, type UiAsset } from './ui-art.ts';

export type DigitSize = 'small' | 'mid' | 'big';

const SIZES: Record<DigitSize, { id: UiAsset; adv: number; h: number; pad: number }> = {
  small: { id: 'ui-digit-small', adv: 7, h: 9, pad: 1 },
  mid: { id: 'ui-digit', adv: 12, h: 16, pad: 1 },
  big: { id: 'ui-digit-big', adv: 24, h: 32, pad: 1 },
};

export class Digits {
  private imgs: Phaser.GameObjects.Image[] = [];
  private scene: Phaser.Scene;
  private size: (typeof SIZES)[DigitSize];
  private depth: number;
  private fixed: boolean;

  constructor(scene: Phaser.Scene, size: DigitSize, depth: number, fixed = false) {
    this.scene = scene; this.size = SIZES[size]; this.depth = depth; this.fixed = fixed;
  }

  /** Width in pixels of a number's digits. */
  width(text: string): number { return text.length * this.size.adv; }
  get height(): number { return this.size.h; }

  /** Show `text` (digits only) with its top-left, top-centre or top-right at (x, y). */
  show(text: string, x: number, y: number, align: 'left' | 'center' | 'right' = 'left', alpha = 1) {
    const { id, adv, pad } = this.size;
    while (this.imgs.length < text.length) {
      const img = this.scene.add.image(0, 0, id, 0).setOrigin(0, 0).setDepth(this.depth);
      if (this.fixed) img.setScrollFactor(0);
      this.imgs.push(img);
    }
    const w = this.width(text);
    const x0 = Math.round(align === 'left' ? x : align === 'center' ? x - w / 2 : x - w);
    this.imgs.forEach((img, i) => {
      if (i >= text.length) { img.setVisible(false); return; }
      img.setFrame(uiFrame(id, text[i])).setVisible(true).setAlpha(alpha).setPosition(x0 + i * adv - pad, Math.round(y) - pad);
    });
  }

  hide() { for (const img of this.imgs) img.setVisible(false); }

  /** The images (tests). */
  get images(): readonly Phaser.GameObjects.Image[] { return this.imgs; }
}
