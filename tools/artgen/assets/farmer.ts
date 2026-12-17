/**
 * The farmer (T11, PRD §3.1, §3.5, Appendix B.5): blue overalls over a red shirt, a straw hat with a red band,
 * a brown moustache and rosy cheeks, on the same rig as the fox (rig.ts). He counts the hens onto his board, points
 * at the extras (too many), opens his hands (too few), cheers, hands the sack back and waves in the evening.
 * Attachment points: `hand` (his board-side hand, where he holds the hen he is counting) and `head`.
 */
import type { Facing } from '../../../src/assets/spec.ts';
import type { FrameCtx, FrameResult } from '../lib/types.ts';
import { add3, cone, ell, facesViewer, finish, pointOf, ramp, render, surf, turn, type Part, type Ramp, type V3 } from './rig.ts';

const BLUE = ramp(['blue-0', 'blue-1', 'blue-2'], [-0.25, 0.55]);
const SHIRT = ramp(['red-0', 'red-1', 'red-2'], [-0.25, 0.5]);
const SKIN = ramp(['skin-0', 'skin-1', 'skin-2'], [-0.3, 0.45]);
const HAT = ramp(['wheat-0', 'wheat-1', 'wheat-2', 'wheat-3'], [-0.35, 0.2, 0.75]);
const BOOT = ramp(['wood-0', 'wood-1', 'wood-2'], [-0.2, 0.6]);
const HAIR = ramp(['earth-0', 'earth-1', 'earth-2'], [-0.2, 0.6]);

type Eyes = 'open' | 'happy' | 'closed';

export interface FarmerPose {
  /** Whole body raised (a hop) and bent forward at the hips (radians). */
  lift: number; bend: number;
  /** Feet (f, lift) left and right. */
  feet: [[number, number], [number, number]];
  /** Hands in model space, relative to the shoulder: board side (s < 0) and the other (s > 0). */
  handA: V3; handB: V3;
  headYaw: number; headRoll: number;
  eyes: Eyes;
  mouth: boolean;
}

const DOWN_A: V3 = [0.4, -0.8, -7.6];
const DOWN_B: V3 = [0.4, 0.8, -7.6];
const BASE: FarmerPose = { lift: 0, bend: 0, feet: [[0, 0], [0, 0]], handA: DOWN_A, handB: DOWN_B, headYaw: 0, headRoll: 0, eyes: 'open', mouth: false };
const pose = (o: Partial<FarmerPose>): FarmerPose => ({ ...BASE, ...o });

function poseFor(anim: string, frame: number): FarmerPose {
  switch (anim) {
    case 'idle':
      return frame === 0 ? pose({}) : pose({ lift: 0.4, handA: [0.4, -1, -8.1], handB: [0.4, 1, -8.1] });
    case 'walk': {
      const a = (frame / 4) * Math.PI * 2, c = Math.cos(a);
      return pose({
        lift: Math.abs(Math.sin(a)) * 0.6, feet: [[c * 1.5 - 0.4, Math.max(0, Math.sin(a)) * 1.4], [-c * 1.5 - 0.4, Math.max(0, -Math.sin(a)) * 1.4]],
        handA: [-c * 2.6, -0.8, -8.1], handB: [c * 2.6, 0.8, -8.1],
      });
    }
    case 'count':
      // Takes a hen from the sack at his feet, then lifts it up to the board.
      return frame === 0
        ? pose({ bend: 0.35, handA: [5.4, -1.2, -9.2], handB: [3, 1.6, -7.6], headRoll: 0.08 })
        : pose({ bend: 0.05, handA: [2.6, -5.2, 3.2], handB: [0.6, 1.4, -7.8], eyes: 'open', mouth: true, headYaw: -0.25 });
    case 'point':
      // "Too many": points at the extra hens beside the board, the other hand on his hip.
      return frame === 0
        ? pose({ handA: [3, -4.6, -1.6], handB: [-0.8, 3.6, -5.2], headYaw: -0.3 })
        : pose({ handA: [3.6, -5.6, 2.6], handB: [-0.8, 3.6, -5.2], headYaw: -0.45, mouth: true });
    case 'shrug':
      // "Too few": both hands open, palms up: where are the others?
      return frame === 0
        ? pose({ handA: [3.4, -3.8, -5], handB: [3.4, 3.8, -5], headRoll: 0.1 })
        : pose({ handA: [3.8, -5.4, -3.2], handB: [3.8, 5.4, -3.2], headRoll: 0.18, mouth: true, lift: 0.4 });
    case 'cheer': {
      // Both arms up and a hop: "Exactly!"
      const up = [0, 2.2, 3, 1][frame];
      return pose({ lift: up, handA: [0.8, -3.6, 8.4 - (frame === 0 ? 4 : 0)], handB: [0.8, 3.6, 8.4 - (frame === 0 ? 4 : 0)], eyes: 'happy', mouth: true, feet: [[0, up > 0 ? 0.8 : 0], [0, up > 0 ? 0.8 : 0]] });
    }
    case 'give-back':
      // Holds the sack out to the fox with both hands.
      return [
        pose({ bend: 0.2, handA: [3.6, -2.4, -6.4], handB: [3.6, 2.4, -6.4] }),
        pose({ bend: 0.25, handA: [5, -2.2, -4], handB: [5, 2.2, -4] }),
        pose({ bend: 0.1, handA: [4.6, -2.4, -3], handB: [4.6, 2.4, -3], eyes: 'happy', mouth: true }),
      ][frame];
    case 'wave': {
      // The evening wave, a big friendly arm over the head.
      const sway = [-1.4, 0, 1.4, 0][frame];
      return pose({ handA: [1.2, -4.2 + sway, 7], handB: [0.4, 0.8, -8.2], eyes: frame === 2 ? 'happy' : 'open', mouth: true, headRoll: -sway * 0.04 });
    }
    default:
      throw new Error(`No farmer pose for "${anim}"`);
  }
}

function build(p: FarmerPose) {
  const hip: V3 = [0, 0, 11.5 + p.lift];
  const bodyAt = (o: V3) => add3(hip, turn(o, -p.bend));
  const T = bodyAt([0, 0, 5]);
  // Overalls: trousers, the bib in front and the straps; the shirt shows at the sides and sleeves.
  const torsoRamp = (q: V3): Ramp => {
    const l = turn([q[0] - hip[0], q[1] - hip[1], q[2] - hip[2]], p.bend);
    const s = Math.abs(l[1]);
    if (l[2] < 2.4) return BLUE;
    if (l[0] > 0.6 && s < 2.6 && l[2] < 7.4) return BLUE;
    if (s > 1.4 && s < 2.4) return BLUE;
    return SHIRT;
  };
  const parts: Part[] = [
    { name: 'torso', shape: ell(T, [3.6, 4.7, 5.6], { pitch: -p.bend }), ramp: torsoRamp, blend: ['hips'] },
    { name: 'hips', shape: ell(bodyAt([0, 0, 0.6]), [3.2, 4.2, 2.8], { pitch: -p.bend }), ramp: BLUE, blend: ['torso'] },
  ];
  // Legs and boots.
  p.feet.forEach(([f, lift], i) => {
    const side = i === 0 ? -1 : 1;
    const foot: V3 = [f, side * 2, 1.4 + lift];
    parts.push({ name: `leg${i}`, shape: cone(add3(hip, [0, side * 2, -0.5]), add3(foot, [0, 0, 1.2]), 1.9, 1.6), ramp: BLUE, blend: ['hips'] });
    parts.push({ name: `boot${i}`, shape: ell(add3(foot, [0.5, 0, -0.2]), [2.2, 1.6, 1.3]), ramp: BOOT });
  });
  // Arms: shoulder → elbow → hand, the elbow bent outward and down.
  const shoulders: V3[] = [bodyAt([0, -4.5, 8.6]), bodyAt([0, 4.5, 8.6])];
  const hands: V3[] = [add3(shoulders[0], p.handA), add3(shoulders[1], p.handB)];
  shoulders.forEach((sh, i) => {
    const side = i === 0 ? -1 : 1;
    const h = hands[i];
    const mid: V3 = [(sh[0] + h[0]) / 2 - 0.4, (sh[1] + h[1]) / 2 + side * 1.1, (sh[2] + h[2]) / 2 - 0.6];
    parts.push({ name: `upper${i}`, shape: cone(sh, mid, 1.55, 1.35), ramp: SHIRT, blend: ['torso'] });
    parts.push({ name: `lower${i}`, shape: cone(mid, h, 1.35, 1.2), ramp: SHIRT, blend: [`upper${i}`] });
    parts.push({ name: `hand${i}`, shape: ell(h, [1.35, 1.25, 1.35]), ramp: SKIN, blend: [`lower${i}`] });
  });
  // Head and hat.
  const H = bodyAt([0.4, 0, 14.6]);
  const hd = (o: V3) => add3(H, turn(o, 0, p.headYaw, p.headRoll));
  const head = ell(H, [4, 4.2, 4.2], { yaw: p.headYaw, roll: p.headRoll });
  parts.push(
    { name: 'head', shape: head, ramp: SKIN, blend: ['nose', 'ear0', 'ear1'] },
    { name: 'nose', shape: ell(hd([4, 0, -1]), [1.1, 1, 1]), ramp: SKIN, blend: ['head'] },
    { name: 'hair', shape: ell(hd([-1.4, 0, 0.6]), [3, 4.3, 2.9], { yaw: p.headYaw, roll: p.headRoll }), ramp: HAIR },
    { name: 'brim', shape: ell(hd([-0.8, 0, 3.6]), [5.6, 6.2, 0.7], { yaw: p.headYaw, roll: p.headRoll, pitch: 0.32 }), ramp: HAT },
    { name: 'crown', shape: ell(hd([-0.9, 0, 5]), [3.4, 3.6, 2.4], { yaw: p.headYaw, roll: p.headRoll, pitch: 0.2 }), ramp: HAT },
  );
  return { parts, head, hd, H, hands };
}

const cache = new Map<string, FrameResult>();

export function drawFarmer(anim: string, facing: Facing, frame: number): FrameResult {
  const key = `${anim}|${facing}|${frame}`;
  let res = cache.get(key);
  if (!res) {
    const p = poseFor(anim, frame);
    const { parts, head, H, hands } = build(p);
    const r = render(parts, facing, { w: 24, h: 40, anchor: [12, 37], edge: 2, scale: 0.9 });
    for (const side of [-1, 1]) {
      const pt = surf(head, turn([0.75, side * 0.4, 0.3], 0, p.headYaw, p.headRoll));
      const q = r.at(pt, 2);
      if (!q.visible || facesViewer(r, head, pt) < 0.15) continue;
      if (p.eyes === 'open') { r.pix.set(q.x, q.y, 'ink'); r.pix.set(q.x, q.y + 1, 'ink'); }
      else if (p.eyes === 'happy') { r.pix.set(q.x, q.y, 'ink'); r.pix.set(q.x - 1, q.y + 1, 'ink'); r.pix.set(q.x + 1, q.y + 1, 'ink'); }
      else r.pix.set(q.x, q.y + 1, 'ink');
      // Rosy cheeks below and outside the eyes.
      const c = r.at(surf(head, turn([0.62, side * 0.62, -0.05], 0, p.headYaw, p.headRoll)), 2);
      if (c.visible) r.pix.set(c.x, c.y, 'pink');
    }
    // A brown moustache under the nose, and an open mouth below it when he talks or cheers.
    const ms = surf(head, turn([1, 0, -0.42], 0, p.headYaw, p.headRoll));
    const mv = facesViewer(r, head, ms);
    if (mv > 0.2) {
      const q = r.at(ms, 3);
      if (q.visible) {
        const span = mv > 0.6 ? [-1, 0, 1] : [0, 1];
        for (const dx of span) if (r.pix.get(q.x + dx, q.y) !== null) r.pix.set(q.x + dx, q.y, 'earth-1');
        if (p.mouth && r.pix.get(q.x, q.y + 1) !== null) r.pix.set(q.x, q.y + 1, 'red-0');
      }
    }
    res = { pix: finish(r), points: { hand: pointOf(r, hands[0]), head: pointOf(r, add3(H, [0, 0, 7])) } };
    cache.set(key, res);
  }
  return { pix: res.pix.clone(), points: { ...res.points } };
}

export const farmerGenerators = {
  farmer: (ctx: FrameCtx) => drawFarmer(ctx.anim, ctx.facing ?? 'S', ctx.frame),
};
