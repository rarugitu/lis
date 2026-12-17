/**
 * The hen (T11, PRD §3.3, Appendix B.5): a round white hen with a red comb and wattle, an orange beak and feet,
 * on the same rig as the fox (rig.ts). Hens are white so they stand out on every ground (AT-10). The `hide`
 * animation is only the head and neck: the game draws it on top of the bush or the wheat the hen is hiding in.
 * Attachment point: `head`.
 */
import type { Facing } from '../../../src/assets/spec.ts';
import type { FrameCtx, FrameResult } from '../lib/types.ts';
import { add3, cone, ell, facesViewer, finish, pointOf, ramp, render, surf, turn, type Part, type V3 } from './rig.ts';

const WHITE = ramp(['stone-2', 'cream', 'white'], [-0.4, 0.12]);
const WING = ramp(['stone-2', 'cream', 'white'], [-0.15, 0.45]);
const RED = ramp(['red-0', 'red-1', 'red-2'], [-0.3, 0.5]);
const BEAK = ramp(['wheat-0', 'orange', 'yellow'], [-0.65, 0.7]);

export interface HenPose {
  /** Body height and pitch (tail up +... nose up +). */
  bu: number; bp: number;
  /** Head centre relative to the body centre. */
  hf: number; hu: number; hyaw: number;
  /** Wings: 0 folded, 1 spread up, −1 spread down. */
  wing: number;
  /** Feet (f, lift) left and right; null = tucked under (sitting). */
  feet: [[number, number], [number, number]] | null;
  beakOpen: boolean;
  blink: boolean;
  /** Only the head and neck (hiding). */
  headOnly: boolean;
}

const BASE: HenPose = { bu: 4.1, bp: 0.12, hf: 2.7, hu: 3.5, hyaw: 0, wing: 0, feet: [[0.2, 0], [0.2, 0]], beakOpen: false, blink: false, headOnly: false };
const pose = (o: Partial<HenPose>): HenPose => ({ ...BASE, ...o });

function poseFor(anim: string, frame: number): HenPose {
  switch (anim) {
    case 'idle':
      return frame === 0 ? pose({}) : pose({ hu: 3.7, hyaw: 0.25, bu: 4.2 });
    case 'peck':
      // Head down to the ground and back up.
      return [pose({ hf: 3.4, hu: 2.2, bp: -0.15 }), pose({ hf: 3.9, hu: 0.2, bp: -0.35, bu: 4.2 }), pose({ hf: 3.2, hu: 2.6, bp: -0.1 })][frame];
    case 'walk': {
      const a = (frame / 4) * Math.PI * 2;
      return pose({ hf: 2.7 + Math.cos(a * 2) * 0.5, bu: 4.1 + Math.abs(Math.sin(a)) * 0.4, feet: [[Math.cos(a) * 1.6, Math.max(0, Math.sin(a)) * 1.2], [-Math.cos(a) * 1.6, Math.max(0, -Math.sin(a)) * 1.2]] });
    }
    case 'run': {
      // Leaning forward, wings half out, legs a blur.
      const a = (frame / 4) * Math.PI * 2;
      return pose({
        bp: -0.15, bu: 4.4 + Math.abs(Math.sin(a)) * 0.6, hf: 3.2, hu: 2.8, wing: frame % 2 ? 0.5 : 0.2, beakOpen: frame % 2 === 0,
        feet: [[Math.cos(a) * 2, Math.max(0, Math.sin(a)) * 1.6], [-Math.cos(a) * 2, Math.max(0, -Math.sin(a)) * 1.6]],
      });
    }
    case 'flap':
      // Wings up and down with a little hop (a fright, or hopping out of the sack).
      return frame === 0
        ? pose({ wing: 1, bu: 4.8, bp: 0.25, hu: 3.3, beakOpen: true, feet: [[0.6, 1], [-0.2, 1]] })
        : pose({ wing: -1, bu: 4.6, bp: 0.15, hu: 3.4, beakOpen: true, feet: [[0.2, 0.4], [0.2, 0.4]] });
    case 'hide':
      return pose({ headOnly: true, hyaw: frame === 0 ? 0 : 0.45, hu: frame === 0 ? 3.5 : 3.8 });
    case 'sit':
      // Sits down and pants (§3.3.2).
      return pose({ bu: 3.3, bp: 0.05, hu: 3.6, feet: null, beakOpen: frame === 1, wing: frame === 1 ? -0.25 : 0 });
    default:
      throw new Error(`No hen pose for "${anim}"`);
  }
}

function build(p: HenPose) {
  const B: V3 = [0, 0, p.bu];
  const at = (o: V3) => add3(B, turn(o, p.bp));
  const H = add3(B, [p.hf, 0, p.hu]);
  const hd = (o: V3) => add3(H, turn(o, 0, p.hyaw));
  const head = ell(H, [2.3, 3, 2.4], { yaw: p.hyaw });
  const parts: Part[] = [
    { name: 'head', shape: head, ramp: WHITE, blend: ['neck', 'body', 'breast'] },
    { name: 'neck', shape: cone(at([1.6, 0, 0.6]), H, 1.9, 1.5), ramp: WHITE, blend: ['head', 'body', 'breast'] },
    { name: 'comb', shape: ell(hd([-0.1, 0, 2.15]), [1.4, 0.8, 1.05], { yaw: p.hyaw, pitch: 0.2 }), ramp: RED },
    { name: 'wattle', shape: ell(hd([1.55, 0, -1.4]), [0.55, 0.45, 0.8], { yaw: p.hyaw }), ramp: RED },
    { name: 'beak', shape: cone(hd([1.5, 0, 0.1]), hd([3, 0, p.beakOpen ? 0.3 : -0.25]), 0.75, 0.22), ramp: BEAK },
  ];
  if (p.beakOpen) parts.push({ name: 'beak2', shape: cone(hd([1.5, 0, -0.35]), hd([2.7, 0, -1]), 0.55, 0.18), ramp: BEAK });
  if (!p.headOnly) {
    parts.push(
      { name: 'body', shape: ell(B, [3.4, 2.7, 2.8], { pitch: p.bp }), ramp: WHITE, blend: ['breast', 'neck', 'tail'] },
      { name: 'breast', shape: ell(at([1.4, 0, -0.2]), [2.3, 2.5, 2.5]), ramp: WHITE, blend: ['body', 'neck', 'head'] },
      { name: 'tail', shape: ell(at([-3, 0, 1.6]), [1.3, 1.5, 2.3], { pitch: p.bp - 0.55 }), ramp: WHITE, blend: ['body'] },
    );
    for (const side of [-1, 1]) {
      // Folded, a wing lies along the side; spread, it swings up (or down) about its front edge.
      const lift = p.wing;
      const c = at([-0.2, side * (2.35 + Math.abs(lift) * 0.8), 0.2 + lift * 1.6]);
      parts.push({ name: `wing${side}`, shape: ell(c, [2.3, 0.7, 1.6 + Math.abs(lift) * 0.3], { pitch: p.bp - 0.2, roll: side * lift * 0.9 }), ramp: WING });
    }
    if (p.feet) {
      p.feet.forEach(([f, lift], i) => {
        const side = i === 0 ? -1 : 1;
        parts.push({ name: `leg${i}`, shape: cone(at([0.3, side * 1.1, -2]), [f + 0.4, side * 1.1, 0.35 + lift], 0.45, 0.4), ramp: BEAK });
        parts.push({ name: `foot${i}`, shape: cone([f - 0.2, side * 1.1, 0.3 + lift], [f + 1.1, side * 1.1, 0.3 + lift], 0.35, 0.35), ramp: BEAK });
      });
    }
  }
  return { parts, head, hd, H, B };
}

const cache = new Map<string, FrameResult>();

/** Frame size, anchor and drawing scale; the game's sheet by default, larger for the sack view's hens (T12). */
export interface HenFrame { w: number; h: number; anchor: [number, number]; scale: number }
const SHEET: HenFrame = { w: 16, h: 16, anchor: [8, 13], scale: 0.9 };

export function drawHen(anim: string, facing: Facing, frame: number, at: HenFrame = SHEET): FrameResult {
  const key = `${anim}|${facing}|${frame}|${at.w}|${at.h}|${at.anchor}|${at.scale}`;
  let res = cache.get(key);
  if (!res) {
    const p = poseFor(anim, frame);
    const { parts, head, H } = build(p);
    const r = render(parts, facing, { w: at.w, h: at.h, anchor: at.anchor, edge: 1.6, scale: at.scale });
    const big = at.scale > 1.3;
    // The face is painted on where the head faces the viewer: eyes, and seen from the front the beak and wattle,
    // which are too small for the ray caster at this size.
    for (const side of [-1, 1]) {
      const pt = surf(head, turn([facing === 'S' ? 0.62 : 0.12, side * 0.62, 0.32], 0, p.hyaw));
      const q = r.at(pt, 2);
      if (q.visible && facesViewer(r, head, pt) > 0.12 && !p.blink) {
        r.pix.set(q.x, q.y, 'ink');
        // A bigger hen gets a taller eye, so it reads as friendly rather than as a speck.
        if (big) r.pix.set(q.x, q.y + 1, 'ink');
      }
    }
    const front = surf(head, turn([1, 0, -0.1], 0, p.hyaw));
    if (facesViewer(r, head, front) > 0.55) {
      const q = r.at(front, 3);
      r.pix.set(q.x, q.y, 'orange');
      if (p.beakOpen) r.pix.set(q.x, q.y + 1, 'red-0');
      else r.pix.set(q.x, q.y + 1, 'red-1');
    }
    res = { pix: finish(r), points: { head: pointOf(r, add3(H, [0, 0, 2.6])) } };
    cache.set(key, res);
  }
  return { pix: res.pix.clone(), points: { ...res.points } };
}

export const henGenerators = {
  hen: (ctx: FrameCtx) => drawHen(ctx.anim, ctx.facing ?? 'S', ctx.frame),
};
