/**
 * The fox (T11, PRD §3.2, Appendix B.5): orange with a cream chest, muzzle and tail tip, dark socks and ear tips,
 * built from rounded solids on the rig (rig.ts) and posed per frame. Big head, big ears and a big tail, so it reads
 * as a fox at ×1 from every side. Attachment points: `sack` (the middle of its back, where the sack sits) and
 * `head` (the top of the head).
 */
import type { Facing } from '../../../src/assets/spec.ts';
import type { FrameCtx, FrameResult } from '../lib/types.ts';
import { add3, cone, ell, finish, pointOf, ramp, render, surf, turn, type Ellipsoid, type Part, type Ramp, type Render, type V3 } from './rig.ts';

const FOX = ramp(['fox-0', 'fox-1', 'fox-2', 'fox-3'], [-0.3, 0.3, 0.92]);
const CREAM = ramp(['fox-3', 'cream', 'white'], [-0.2, 0.45]);
const SOCK = ramp(['wood-0', 'fox-0', 'fox-1'], [-0.1, 0.7]);
const EAR_TIP = ramp(['ink', 'wood-0', 'wood-1'], [-0.1, 0.6]);

type Eyes = 'open' | 'happy' | 'closed' | 'down';

interface Leg { f: number; u: number; s?: number }

export interface FoxPose {
  /** Body centre: forward offset, height, pitch (nose up +). */
  bf: number; bu: number; bp: number;
  /** Head centre relative to the body centre, and its turn. */
  hf: number; hu: number; hyaw: number; hpitch: number; hroll: number;
  /** Ears tipped back (radians). */
  ears: number;
  /** Feet: front left, front right, back left, back right, in model space (f, u). */
  legs: [Leg, Leg, Leg, Leg];
  /** Tail: pitch (up +), yaw (to its right +), length scale. */
  tp: number; ty: number; tl: number;
  eyes: Eyes;
  mouth: boolean;
  /** Sitting: the back legs fold under the hips. */
  sit: boolean;
}

const BASE: FoxPose = {
  bf: 0, bu: 7.4, bp: 0.05, hf: 6.6, hu: 5.6, hyaw: 0, hpitch: 0, hroll: 0, ears: 0,
  legs: [{ f: 4, u: 0 }, { f: 4, u: 0 }, { f: -4.2, u: 0 }, { f: -4.2, u: 0 }],
  tp: 0.35, ty: 0.8, tl: 1, eyes: 'open', mouth: false, sit: false,
};
const pose = (o: Partial<FoxPose>): FoxPose => ({ ...BASE, ...o });
const stand = (df = 0, du = 0): [Leg, Leg, Leg, Leg] => [{ f: 4 + df, u: du }, { f: 4 + df, u: du }, { f: -4.2 + df, u: du }, { f: -4.2 + df, u: du }];

/** Every animation's poses, frame by frame. */
function poseFor(anim: string, frame: number): FoxPose {
  switch (anim) {
    case 'idle': {
      const breathe = [0, 0.35, 0.5, 0.35][frame];
      return pose({ bu: BASE.bu + breathe * 0.5, hu: BASE.hu + breathe, ty: BASE.ty + [-0.12, 0, 0.12, 0][frame], eyes: frame === 3 ? 'closed' : 'open', ears: frame === 2 ? 0.15 : 0 });
    }
    case 'run': {
      // A bouncy trot: diagonal pairs of legs swing together, the body bobs twice per cycle.
      const a = (frame / 6) * Math.PI * 2;
      const sw = 3.2;
      const lift = (ph: number) => Math.max(0, Math.sin(a + ph)) * 2.2;
      return pose({
        bu: BASE.bu + 0.9 + Math.abs(Math.sin(a)) * 0.9, bp: 0.02, hu: 5, hf: 6.8, ears: 0.12, tp: 0.25 + Math.sin(a * 2) * 0.08, ty: Math.sin(a) * 0.2,
        legs: [
          { f: 4 + Math.cos(a) * sw, u: lift(0) }, { f: 4 + Math.cos(a + Math.PI) * sw, u: lift(Math.PI) },
          { f: -4.2 + Math.cos(a + Math.PI) * sw, u: lift(Math.PI) }, { f: -4.2 + Math.cos(a) * sw, u: lift(0) },
        ],
      });
    }
    case 'pounce-crouch':
      return frame === 0
        ? pose({ bu: 5.6, bp: -0.12, hu: 3.6, hf: 6.8, ears: -0.1, tp: 0.8, legs: stand() })
        : pose({ bu: 4.8, bp: -0.22, hu: 2.6, hf: 7, hpitch: 0.1, ears: -0.15, tp: 0.95, legs: [{ f: 5, u: 0 }, { f: 5, u: 0 }, { f: -3.4, u: 0 }, { f: -3.4, u: 0 }] });
    case 'pounce-air':
      // Stretched out: front paws reaching forward, back legs trailing, tail straight back.
      return pose({
        bu: 9, bp: frame === 0 ? 0.12 : -0.05, hf: 6.2, hu: 4.2, hpitch: -0.1, ears: 0.5, tp: frame === 0 ? 0.35 : 0.25, ty: frame === 0 ? 0.1 : -0.1, tl: 0.85,
        legs: frame === 0
          ? [{ f: 9.2, u: 5.2 }, { f: 8.4, u: 4.4 }, { f: -8.6, u: 5.6 }, { f: -7.8, u: 4.8 }]
          : [{ f: 9, u: 4.2 }, { f: 8.6, u: 3.4 }, { f: -8.2, u: 6.2 }, { f: -7.6, u: 5.4 }],
      });
    case 'pounce-land':
      return frame === 0
        ? pose({ bu: 5.2, bp: -0.15, hu: 3.6, hf: 7, ears: 0.3, tp: 0.4, legs: [{ f: 6, u: 0 }, { f: 6, u: 0 }, { f: -4, u: 0 }, { f: -4, u: 0 }] })
        : pose({ bu: 6.6, bp: -0.05, hu: 4.8, ears: 0.15, tp: 0.5, legs: stand(0.5) });
    case 'catch':
      // Paws down on the hen, then up with a happy face.
      return [
        pose({ bu: 5.6, bp: -0.2, hu: 3.2, hf: 7, hpitch: -0.15, ears: 0.1, tp: 0.7, legs: [{ f: 6.5, u: 0 }, { f: 6.5, u: 0 }, { f: -3.8, u: 0 }, { f: -3.8, u: 0 }] }),
        pose({ bu: 7.6, bp: 0.12, hu: 6, eyes: 'happy', mouth: true, tp: 0.85, ty: 0.3, legs: stand() }),
        pose({ bu: 7.6, bp: 0.08, hu: 5.8, eyes: 'happy', tp: 0.8, ty: -0.2, legs: stand() }),
      ][frame];
    case 'give':
      // Sits down and holds still while the farmer counts (§3.5).
      return [
        pose({ bu: 7, bp: 0.15, hu: 5.8, legs: stand() }),
        pose({ bu: 6.4, bp: 0.4, hu: 6.6, hf: 5.4, tp: 0.2, sit: true, legs: [{ f: 3.6, u: 0 }, { f: 3.6, u: 0 }, { f: -2.6, u: 0 }, { f: -2.6, u: 0 }] }),
        pose({ bu: 6.2, bp: 0.62, hu: 7, hf: 4.4, hpitch: 0.1, tp: -0.05, ty: 0.6, sit: true, legs: [{ f: 3, u: 0 }, { f: 3, u: 0 }, { f: -2, u: 0 }, { f: -2, u: 0 }] }),
        pose({ bu: 6.2, bp: 0.62, hu: 7, hf: 4.4, hpitch: 0.05, tp: -0.05, ty: 0.8, sit: true, eyes: 'happy', legs: [{ f: 3, u: 0 }, { f: 3, u: 0 }, { f: -2, u: 0 }, { f: -2, u: 0 }] }),
      ][frame];
    case 'release':
      // A look back over its shoulder and a little hop of the hips: one hen hops out.
      return [
        pose({ hyaw: -0.9, hf: 5.6, ears: 0.1, tp: 0.8, ty: 0.3 }),
        pose({ hyaw: -1.1, hf: 5.4, bu: 7.8, bp: -0.12, tp: 1.0, ty: -0.2, legs: [{ f: 4, u: 0 }, { f: 4, u: 0 }, { f: -4.2, u: 1.2 }, { f: -4.2, u: 1.2 }] }),
        pose({ hyaw: -0.5, hf: 6, tp: 0.6, eyes: 'happy' }),
      ][frame];
    case 'look':
      // Turns its head back toward the sack and peeks in.
      return [
        pose({ hyaw: -0.7, hf: 5.8 }),
        pose({ hyaw: -1.3, hf: 4.4, hu: 6.4, hpitch: -0.2, ears: 0.2 }),
        pose({ hyaw: -1.5, hf: 3.6, hu: 6.6, hpitch: -0.35, ears: 0.25, eyes: 'down' }),
      ][frame];
    case 'happy': {
      // Hops for joy, tail wagging.
      const up = [0, 2.6, 3.4, 1.2][frame];
      return pose({
        bu: BASE.bu + up, bp: 0.1, hu: 5.8, eyes: 'happy', mouth: frame === 1 || frame === 2, ears: frame === 2 ? 0.2 : 0, tp: 0.45, ty: [1.1, 0.3, 1.1, 0.4][frame],
        legs: up > 0 ? [{ f: 4.6, u: up + 1 }, { f: 4.6, u: up + 1 }, { f: -4.6, u: up }, { f: -4.6, u: up }] : stand(),
      });
    }
    case 'oops':
      // A sheepish tilt of the head, ears down: "let's try again".
      return [
        pose({ hroll: 0.25, ears: 0.6, tp: 0.35, eyes: 'down' }),
        pose({ hroll: 0.35, ears: 0.7, tp: 0.3, ty: 0.2, eyes: 'closed', hu: 5 }),
        pose({ hroll: 0.2, ears: 0.5, tp: 0.4, ty: -0.2, eyes: 'open' }),
      ][frame];
    default:
      throw new Error(`No fox pose for "${anim}"`);
  }
}

/** Build the fox's parts for a pose. Returns the parts and the solids that details are painted on. */
function build(p: FoxPose) {
  const B: V3 = [p.bf, 0, p.bu];
  const at = (o: V3) => add3(B, turn(o, p.bp));
  const body = ell(B, [6.4, 4.5, 3.9], { pitch: p.bp });
  const chest = ell(at([3.6, 0, -0.6]), [3.4, 3.8, 3.7], { pitch: p.bp + 0.3 });
  const H: V3 = add3(B, [p.hf, 0, p.hu]);
  const hd = (o: V3) => add3(H, turn(o, p.hpitch, p.hyaw, p.hroll));
  const head = ell(H, [5, 5.9, 4.7], { pitch: p.hpitch, yaw: p.hyaw, roll: p.hroll });
  const muzzleTip = hd([7.8, 0, -1.7]);
  const muzzle = cone(hd([2.8, 0, -0.9]), muzzleTip, 2.6, 1.1);
  const cheekL = ell(hd([1.3, -3.6, -1.9]), [2.4, 2.2, 1.9], { yaw: p.hyaw, roll: p.hroll });
  const cheekR = ell(hd([1.3, 3.6, -1.9]), [2.4, 2.2, 1.9], { yaw: p.hyaw, roll: p.hroll });
  const ear = (side: number) => cone(hd([-0.8, side * 3.4, 2.8]), hd([-1 - p.ears * 4, side * (5.6 + p.ears * 1.5), 9.4 - p.ears * 2.2]), 2.4, 0.3);
  // Tail: a bushy ellipsoid from the hips, pitched up; the last third is cream.
  const tailBase = at([-5.8, 0, 1.2]);
  const tdir = turn([-1, 0, 0], -p.tp, p.ty);
  const tailC = add3(tailBase, [tdir[0] * 4.6 * p.tl, tdir[1] * 4.6 * p.tl, tdir[2] * 4.6 * p.tl]);
  const tail = ell(tailC, [5.2 * p.tl, 2.9, 2.9], { pitch: -p.tp, yaw: p.ty });
  const tailRamp = (q: V3): Ramp => {
    const t = (q[0] - tailBase[0]) * tdir[0] + (q[1] - tailBase[1]) * tdir[1] + (q[2] - tailBase[2]) * tdir[2];
    return t > 7.3 * p.tl ? CREAM : FOX;
  };
  // Legs: from shoulder or hip to the foot; the lower part is a dark sock.
  const sockRamp = (q: V3): Ramp => (q[2] < 3.2 ? SOCK : FOX);
  const legParts: Part[] = p.legs.map((l, i) => {
    const front = i < 2, side = i % 2 === 0 ? -1 : 1;
    const top = at([front ? 3.6 : -4, side * 2.4, -1.5]);
    const foot: V3 = [l.f, side * 2.4, l.u + 1.1];
    if (!front && p.sit) {
      // Folded haunch: a round thigh at the hip and the paw in front of it.
      return { name: `leg${i}`, shape: cone(top, [l.f, side * 2.3, 1.2], 2.2, 1.2), ramp: sockRamp, blend: ['body'] };
    }
    return { name: `leg${i}`, shape: cone(top, foot, 1.5, 1.15), ramp: sockRamp };
  });
  const thighs: Part[] = p.sit ? [-1, 1].map((side) => ({ name: `thigh${side}`, shape: ell(at([-3.6, side * 2.4, -1.4]), [3, 1.6, 2.8]), ramp: FOX, blend: ['body'] })) : [];
  const earRamp = (side: number) => (q: V3): Ramp => (q[2] > hd([0, side * 3, 6.6])[2] ? EAR_TIP : FOX);
  const parts: Part[] = [
    { name: 'body', shape: body, ramp: FOX, blend: ['chest', 'tail'] },
    { name: 'chest', shape: chest, ramp: (q) => ((q[0] - B[0]) > 1.2 && q[2] < B[2] + 2.6 ? CREAM : FOX), blend: ['body', 'head', 'cheekL', 'cheekR'] },
    ...thighs,
    ...legParts,
    { name: 'tail', shape: tail, ramp: tailRamp, blend: ['body'] },
    { name: 'head', shape: head, ramp: FOX, blend: ['muzzle', 'cheekL', 'cheekR', 'chest'] },
    { name: 'muzzle', shape: muzzle, ramp: (q) => (q[2] < hd([0, 0, -1.5])[2] ? CREAM : FOX), blend: ['head', 'cheekL', 'cheekR'] },
    { name: 'cheekL', shape: cheekL, ramp: CREAM, blend: ['head', 'muzzle', 'chest'] },
    { name: 'cheekR', shape: cheekR, ramp: CREAM, blend: ['head', 'muzzle', 'chest'] },
    { name: 'earL', shape: ear(-1), ramp: earRamp(-1) },
    { name: 'earR', shape: ear(1), ramp: earRamp(1) },
  ];
  return { parts, head, muzzleTip, hd, at, H };
}

function eyes(r: Render, head: Ellipsoid, kind: Eyes) {
  for (const side of [-1, 1]) {
    const local = turn([0.5, side * 0.56, 0.34], head.pitch, head.yaw, head.roll);
    const pt = surf(head, local);
    const q = r.at(pt, 1.5);
    if (!q.visible) continue;
    const P = r.pix;
    if (kind === 'open') { P.set(q.x, q.y, 'ink'); P.set(q.x, q.y + 1, 'ink'); }
    else if (kind === 'down') { P.set(q.x, q.y + 1, 'ink'); }
    else if (kind === 'closed') { P.set(q.x, q.y + 1, 'ink'); P.set(q.x + 1, q.y + 1, 'ink'); }
    else { P.set(q.x, q.y, 'ink'); P.set(q.x - 1, q.y + 1, 'ink'); P.set(q.x + 1, q.y + 1, 'ink'); }
  }
}

const cache = new Map<string, FrameResult>();

export function drawFox(anim: string, facing: Facing, frame: number): FrameResult {
  const key = `${anim}|${facing}|${frame}`;
  const hit = cache.get(key);
  if (hit) return { pix: hit.pix.clone(), points: { ...hit.points } };
  const p = poseFor(anim, frame);
  const { parts, head, muzzleTip, hd, at, H } = build(p);
  const r = render(parts, facing, { w: 32, h: 32, anchor: [16, 27], scale: 0.86 });
  eyes(r, head, p.eyes);
  // The nose: an ink dot at the muzzle tip; a mouth line when it grins.
  r.dab(muzzleTip, 'ink', 2.5);
  if (p.mouth) r.dab(hd([5.4, 0, -2.9]), 'red-0', 1.5);
  const pix = finish(r);
  const res: FrameResult = { pix, points: { sack: pointOf(r, at([-3, 0, 2.2])), head: pointOf(r, add3(H, [0, 0, 4.5])) } };
  cache.set(key, res);
  return { pix: pix.clone(), points: { ...res.points } };
}

export const foxGenerators = {
  fox: (ctx: FrameCtx) => drawFox(ctx.anim, ctx.facing ?? 'S', ctx.frame),
};
