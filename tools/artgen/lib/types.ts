import type { AssetSpec, Facing } from '../../../src/assets/spec.ts';
import type { Pix } from './pixel.ts';

export interface FrameCtx {
  spec: AssetSpec;
  variant: string | null;
  anim: string;
  facing: Facing | null;
  /** 0-based frame within the animation. */
  frame: number;
  /** Number of frames in this animation. */
  frames: number;
}

/** A frame is a canvas of exactly spec.w × spec.h, optionally with attachment points (AT-03). */
export interface FrameResult {
  pix: Pix;
  points?: Record<string, [number, number]>;
}

/** Draws one frame. Must be deterministic: use rng()/hashSeed() from pixel.ts, never Math.random (AG-01). */
export type FrameFn = (ctx: FrameCtx) => Pix | FrameResult;

export interface GeneratorModule {
  generators: Record<string, FrameFn>;
}
