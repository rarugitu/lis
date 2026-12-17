/**
 * The sack, the shadows and the small effects (T11, PRD §3.3.4, §3.4, Appendix B.5), ported in spirit from Żaba's
 * fx.ts. Shadows use only the see-through shadow tone (AT-06); effects are short one-shot animations, and nothing
 * here blinks: the heart's beat swaps two sizes at 2.5 per second, under the 3 per second limit (T11).
 */
import { Pix, type Color } from '../lib/pixel.ts';
import type { FrameCtx, FrameResult } from '../lib/types.ts';
import { cone, ell, finish, ramp, render, type Part } from './rig.ts';

// ---------------------------------------------------------------- the sack (fox-sack, 20×20, anchor 10,18)

const BURLAP = ramp(['wood-1', 'wood-2', 'wood-3', 'wood-4'], [-0.35, 0.2, 0.75]);
const ROPE = ramp(['wood-0', 'wood-1', 'wood-2'], [-0.2, 0.5]);

/** Body radii [front-back, side, up] of the sack per size; empty lies flat and folded. */
const SACK: Record<string, { r: [number, number, number]; heads: [number, number, boolean][] }> = {
  empty: { r: [3.2, 4.2, 1.5], heads: [] },
  few: { r: [2.6, 2.9, 2.8], heads: [[0, 0.5, false]] },
  many: { r: [3.3, 3.7, 3.6], heads: [[-2.2, 1.2, true], [2, -0.6, false]] },
  full: { r: [4, 4.6, 4.4], heads: [[-3.2, 1.6, true], [0, -1.4, false], [3.2, 1.2, false]] },
};

/** A hen's head peeking out of the sack: white, a red comb, an orange beak, an ink eye (outlined later). */
const HEN_HEAD = ['.rr.', 'wwww', 'wkwo', 'cww.'];
const HEN_KEY: Record<string, Color> = { r: 'red-1', w: 'white', k: 'ink', o: 'orange', c: 'cream' };

function sack(variant: string, frame: number): FrameResult {
  const v = SACK[variant] ?? SACK.few;
  const [rf, rs, ru] = v.r;
  // Wriggling: the sack leans and its hens bob; the empty sack just lies there.
  const lean = variant === 'empty' ? 0 : frame === 1 ? 0.16 : 0;
  const parts: Part[] = [
    { name: 'sack', shape: ell([0, 0, ru + (variant === 'empty' ? 1 : 0)], [rf, rs, ru], { roll: lean }), ramp: BURLAP, blend: ['neck'] },
  ];
  if (variant === 'empty') {
    parts.push({ name: 'neck', shape: cone([0, -3.2, 2.2], [0, -5.6, 2.4], 1.4, 1.1), ramp: BURLAP, blend: ['sack'] });
    parts.push({ name: 'rope', shape: cone([0, -4.2, 2.3], [0, -4.3, 2.3], 1.6, 1.6), ramp: ROPE });
  } else {
    const top = ru * 2 - 0.6;
    const sx = Math.sin(lean) * top;
    parts.push({ name: 'neck', shape: cone([0, -sx * 0.5, top - 0.6], [0, -sx, top + 1.2], rs * 0.55, rs * 0.65), ramp: BURLAP, blend: ['sack'] });
    parts.push({ name: 'rope', shape: ell([0, -sx * 0.5, top - 0.4], [rf * 0.6, rs * 0.6, 0.6]), ramp: ROPE });
  }
  const r = render(parts, 'S', { w: 20, h: 20, anchor: [10, 18], edge: 1.5 });
  // Hen heads in the opening (drawn before the outline so they get one too).
  const top = Math.round(18 - ru * 2 - 0.8);
  v.heads.forEach(([dx, dy, flip], i) => {
    const bob = frame === 1 ? (i % 2 === 0 ? -1 : 0) : (i % 2 === 1 ? -1 : 0);
    r.pix.stamp(HEN_HEAD, Math.round(10 + dx - 2 + (frame === 1 && i === 0 ? -1 : 0)), Math.round(top - 3 + dy + bob), HEN_KEY, frame === 1 && i === 1 ? !flip : flip);
  });
  return { pix: finish(r) };
}

// ---------------------------------------------------------------- shadows

/** A pixel ellipse exactly w×h, centred in a W×H frame (from Żaba). */
function shadow(W: number, H: number, w: number, h: number): Pix {
  const p = new Pix(W, H);
  const x0 = Math.round((W - w) / 2), y0 = Math.round((H - h) / 2);
  for (let j = 0; j < h; j++) {
    const dy = (j + 0.5 - h / 2) / (h / 2);
    const half = (w / 2) * Math.sqrt(Math.max(0, 1 - dy * dy)) + 0.5;
    for (let i = 0; i < w; i++) if (Math.abs(i + 0.5 - w / 2) <= half) p.set(x0 + i, y0 + j, 'shadow');
  }
  return p;
}

const FOX_SHADOW: Record<string, [number, number]> = { l: [18, 6], m: [14, 4], s: [10, 3] };
const HEN_SHADOW: Record<string, [number, number]> = { l: [10, 4], s: [6, 2] };

// ---------------------------------------------------------------- effects

/** Feathers: a white puff, then four feathers drifting out and down (§3.3.4). 16×16, anchor 8,12. */
function feathers(frame: number): Pix {
  const p = new Pix(16, 16);
  if (frame === 0) {
    p.ellipse(7.5, 9, 3.5, 2.6, 'white');
    p.ellipse(6.5, 8, 1.6, 1.2, 'cream');
    p.outline('stone-2');
    return p;
  }
  // Each feather: a 3-px quill, white with a cream edge, tumbling.
  const t = frame / 4;
  const paths: [number, number, number, number][] = [[-5, -4, 0, 1], [5, -5, 1, 0], [-3, 2, 1, 1], [4, 1, 0, 0]];
  for (const [vx, vy, a, b] of paths) {
    const x = Math.round(7.5 + vx * t * 0.85), y = Math.round(7.5 + vy * t * 0.9 + t * t * 2.4);
    const tilt = (frame + a) % 2 === 0;
    if (tilt) { p.set(x - 1, y, 'white'); p.set(x, y, 'white'); p.set(x + 1, y - 1, b ? 'cream' : 'white'); p.set(x - 1, y + 1, 'cream'); }
    else { p.set(x, y - 1, 'white'); p.set(x, y, 'white'); p.set(x + 1, y + 1, 'cream'); p.set(x - 1, y - 1, b ? 'cream' : 'white'); }
  }
  if (frame === 1) { p.ellipse(7.5, 9, 2.2, 1.6, 'white'); }
  p.outline('stone-2');
  return p;
}

/** A dust puff on landing: a little cloud that grows and breaks up. 8×6, anchor 4,5. */
function dust(frame: number): Pix {
  const p = new Pix(8, 6);
  const C = 'yard-2', D = 'yard-1';
  if (frame === 0) { p.ellipse(3.5, 4, 1.8, 1, C); }
  else if (frame === 1) { p.ellipse(2.5, 3.5, 1.6, 1.3, C); p.ellipse(5, 3.8, 1.5, 1.1, C); p.set(2, 4, D); p.set(5, 4, D); }
  else if (frame === 2) { p.ellipse(1.8, 3, 1.3, 1.1, C); p.ellipse(5.8, 3.2, 1.3, 1.1, C); p.set(1, 3, D); p.set(6, 4, D); }
  else { p.set(1, 2, C); p.set(0, 3, D); p.set(6, 2, C); p.set(7, 3, D); }
  return p;
}

/** A sparkle: a star that opens and closes once. 7×7, anchor 3,3. */
function sparkle(frame: number): Pix {
  const p = new Pix(7, 7);
  const n = [1, 3, 2, 1][frame];
  for (let i = 1; i <= n; i++) {
    const c = i === n ? 'yellow' : 'white';
    p.set(3 + i, 3, c); p.set(3 - i, 3, c); p.set(3, 3 + i, c); p.set(3, 3 - i, c);
  }
  if (frame === 1) { p.set(2, 2, 'yellow'); p.set(4, 2, 'yellow'); p.set(2, 4, 'yellow'); p.set(4, 4, 'yellow'); }
  p.set(3, 3, 'white');
  return p;
}

/** A small heart that beats (celebrations). 7×6, anchor 3,5. */
function heart(frame: number): Pix {
  const p = new Pix(7, 6);
  const big = ['.rr.rr.', 'rqrrrrr', 'rqrrrrr', '.rrrrr.', '..rrr..', '...r...'];
  const small = ['.......', '.rr.rr.', '.qrrrr.', '..rrr..', '...r...', '.......'];
  p.stamp(frame === 0 ? big : small, 0, 0, { r: 'red-2', q: 'pink' });
  return p;
}

export const fxGenerators = {
  'fox-sack': (ctx: FrameCtx) => sack(ctx.variant ?? 'few', ctx.anim === 'wriggle' ? ctx.frame : 0),
  'shadow-fox': (ctx: FrameCtx) => { const [w, h] = FOX_SHADOW[ctx.variant ?? 'l']; return shadow(20, 6, w, h); },
  'shadow-hen': (ctx: FrameCtx) => { const [w, h] = HEN_SHADOW[ctx.variant ?? 'l']; return shadow(10, 4, w, h); },
  'shadow-farmer': () => shadow(16, 5, 14, 5),
  'fx-feathers': (ctx: FrameCtx) => feathers(ctx.frame),
  'fx-dust': (ctx: FrameCtx) => dust(ctx.frame),
  'fx-sparkle': (ctx: FrameCtx) => sparkle(ctx.frame),
  'fx-heart': (ctx: FrameCtx) => heart(ctx.frame),
};
