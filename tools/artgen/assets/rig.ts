/**
 * A tiny 3D rig for the characters (T11, PRD Appendix B.5): each character is a handful of rounded solids
 * (ellipsoids and round cones) posed per frame in its own space, turned to the facing, and ray-cast into a pixel
 * frame with the light from the top-left (AT-06). One model gives all five drawn facings (AT-04) and every pose,
 * so the fox looks the same from every side. Faces, combs and other small details are painted on afterwards at
 * projected points, only where they are visible.
 *
 * Model space, in pixels: f forward, s to the character's right, u up; the feet stand at u = 0 round the origin.
 * World space: X screen right, Y toward the viewer along the ground, Z up. The projection keeps heights at full
 * size and squashes the ground 2:1 like the map (AT-01): screen x = X, screen y = −Z + Y/2.
 */
import { Pix, type Color } from '../lib/pixel.ts';
import type { Facing } from '../../../src/assets/spec.ts';

export type V3 = [number, number, number];

/** A colour ramp, darkest first, and the light levels at which each next colour starts. */
export interface Ramp { colors: Color[]; at: number[] }
export const ramp = (colors: Color[], at?: number[]): Ramp =>
  ({ colors, at: at ?? (colors.length === 4 ? [-0.2, 0.28, 0.78] : colors.length === 3 ? [-0.15, 0.55] : [0]) });

export interface Ellipsoid { kind: 'ell'; c: V3; r: V3; pitch?: number; yaw?: number; roll?: number }
export interface RoundCone { kind: 'cone'; a: V3; b: V3; ra: number; rb: number }
export type Shape = Ellipsoid | RoundCone;

export interface Part {
  name: string;
  shape: Shape;
  /** The ramp, or a function of the hit point in model space choosing one. */
  ramp: Ramp | ((p: V3) => Ramp);
  /** Not drawn with the occlusion edge against these parts (they blend, like a head and its muzzle). */
  blend?: string[];
}

export const ell = (c: V3, r: V3, o: { pitch?: number; yaw?: number; roll?: number } = {}): Ellipsoid => ({ kind: 'ell', c, r, ...o });
export const cone = (a: V3, b: V3, ra: number, rb: number): RoundCone => ({ kind: 'cone', a, b, ra, rb });

// ---------------------------------------------------------------- vector helpers

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Rotate a model-space vector by yaw (about u), then pitch (about s, nose up for +), then roll (about f). */
function rotate(p: V3, pitch = 0, yaw = 0, roll = 0): V3 {
  let [f, s, u] = p;
  if (roll) { const c = Math.cos(roll), n = Math.sin(roll); [s, u] = [s * c - u * n, s * n + u * c]; }
  if (pitch) { const c = Math.cos(pitch), n = Math.sin(pitch); [f, u] = [f * c - u * n, f * n + u * c]; }
  if (yaw) { const c = Math.cos(yaw), n = Math.sin(yaw); [f, s] = [f * c - s * n, f * n + s * c]; }
  return [f, s, u];
}
function unrotate(p: V3, pitch = 0, yaw = 0, roll = 0): V3 {
  let [f, s, u] = p;
  if (yaw) { const c = Math.cos(-yaw), n = Math.sin(-yaw); [f, s] = [f * c - s * n, f * n + s * c]; }
  if (pitch) { const c = Math.cos(-pitch), n = Math.sin(-pitch); [f, u] = [f * c - u * n, f * n + u * c]; }
  if (roll) { const c = Math.cos(-roll), n = Math.sin(-roll); [s, u] = [s * c - u * n, s * n + u * c]; }
  return [f, s, u];
}

/** Signed distance (approximate for ellipsoids) from a model-space point to a shape. */
function sdf(sh: Shape, p: V3): number {
  if (sh.kind === 'ell') {
    const q = unrotate(sub(p, sh.c), sh.pitch, sh.yaw, sh.roll);
    const k0 = Math.hypot(q[0] / sh.r[0], q[1] / sh.r[1], q[2] / sh.r[2]);
    const k1 = Math.hypot(q[0] / (sh.r[0] * sh.r[0]), q[1] / (sh.r[1] * sh.r[1]), q[2] / (sh.r[2] * sh.r[2]));
    return k1 < 1e-9 ? -Math.min(...sh.r) : (k0 * (k0 - 1)) / k1;
  }
  // Round cone between a (radius ra) and b (radius rb): exact sphere-swept distance along the segment.
  const ba = sub(sh.b, sh.a), pa = sub(p, sh.a);
  const l2 = dot(ba, ba);
  if (l2 < 1e-9) return len(pa) - Math.max(sh.ra, sh.rb);
  // Nearest point on the axis, radius interpolated along it (close enough to exact at these sizes).
  const t = Math.max(0, Math.min(1, dot(pa, ba) / l2));
  const closest: V3 = [sh.a[0] + ba[0] * t, sh.a[1] + ba[1] * t, sh.a[2] + ba[2] * t];
  return len(sub(p, closest)) - (sh.ra + (sh.rb - sh.ra) * t);
}

// ---------------------------------------------------------------- facing and projection

/** Forward direction on the ground (world X, Y) of each drawn facing (AT-04). */
const FORWARD: Record<Facing, [number, number]> = {
  S: [0, 1], SE: [Math.SQRT1_2, Math.SQRT1_2], E: [1, 0], NE: [Math.SQRT1_2, -Math.SQRT1_2], N: [0, -1],
};

/** The light, in world space: from the top-left, a little toward the viewer (AT-06). */
const LIGHT = norm([-0.55, 0.45, 0.75]);
/** The view ray into the scene (keeps screen x and y fixed with the projection above). */
const VIEW = norm([0, -1, -0.5]);

export interface Rig {
  facing: Facing;
  /** Model space → world space. */
  toWorld(p: V3): V3;
  /** Model direction → world direction. */
  dirToWorld(d: V3): V3;
  /** World → model space. */
  toModel(w: V3): V3;
}

export function rigFor(facing: Facing): Rig {
  const [fx, fy] = FORWARD[facing];
  // The character's right, on the ground: facing the viewer, it is screen left.
  const rx = -fy, ry = fx;
  return {
    facing,
    toWorld: ([f, s, u]) => [f * fx + s * rx, f * fy + s * ry, u],
    dirToWorld: ([f, s, u]) => [f * fx + s * rx, f * fy + s * ry, u],
    toModel: ([x, y, z]) => [x * fx + y * fy, x * rx + y * ry, z],
  };
}

/** Screen position (frame pixels, fractional) of a world point, with the feet origin at `anchor`. */
export const project = (w: V3, anchor: [number, number]): [number, number] => [anchor[0] + w[0], anchor[1] - w[2] + w[1] / 2];
/** How near a world point is to the viewer (larger = nearer). */
const depthOf = (w: V3) => -dot(w, VIEW);

export interface Render {
  pix: Pix;
  /** Depth per pixel (−Infinity where empty), the part index hit, and the world normal. */
  depth: Float32Array;
  part: Int16Array;
  w: number;
  h: number;
  anchor: [number, number];
  rig: Rig;
  scale: number;
  /** Frame pixel of a model point, and whether it is visible (not hidden behind another part). */
  at(p: V3, slack?: number): { x: number; y: number; visible: boolean };
  /** Paint a pixel at a model point if it is visible. */
  dab(p: V3, c: Color, slack?: number): boolean;
}

export interface RenderOpts {
  w: number;
  h: number;
  anchor: [number, number];
  /** Occlusion edges: a pixel next to a nearer, different part by more than this depth gets a darker tone. */
  edge?: number;
  /** Draw the model this much smaller or larger (1 = model pixels are frame pixels). */
  scale?: number;
}

/**
 * Ray-cast the parts into a frame. Each pixel takes the nearest surface; its colour is the part's ramp at the
 * light level n·L. Pixels next to a part much nearer to the viewer drop one tone, so legs and ears read against
 * the body. No outline yet: call `finish` after painting details.
 */
export function render(parts: Part[], facing: Facing, o: RenderOpts): Render {
  const rig = rigFor(facing);
  const { w, h, anchor } = o;
  const pix = new Pix(w, h);
  const depth = new Float32Array(w * h).fill(-Infinity);
  const partIx = new Int16Array(w * h).fill(-1);
  const level = new Float32Array(w * h);
  const ramps: (Ramp | null)[] = new Array(w * h).fill(null);
  const k = o.scale ?? 1;
  const model = (wp: V3) => scale3(rig.toModel(wp), 1 / k);
  const field = (p: V3) => {
    let best = Infinity, bi = -1;
    for (let i = 0; i < parts.length; i++) {
      const d = sdf(parts[i].shape, p);
      if (d < best) { best = d; bi = i; }
    }
    return { d: best * k, i: bi };
  };
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    // Start the ray well in front of the character, on the line of pixels that project to (px, py).
    const X = px + 0.5 - anchor[0];
    const Y0 = 40;
    const Z0 = Y0 / 2 - (py + 0.5 - anchor[1]);
    let t = 0;
    let hit = -1;
    let wp: V3 = [X, Y0, Z0];
    for (let k = 0; k < 160 && t < 140; k++) {
      wp = [X + VIEW[0] * t, Y0 + VIEW[1] * t, Z0 + VIEW[2] * t];
      const { d, i } = field(model(wp));
      if (d < 0.02) { hit = i; break; }
      t += Math.max(0.04, d * 0.8);
    }
    if (hit < 0) continue;
    const mp = model(wp);
    // Normal of the hit part (its own field, so creases between parts stay crisp).
    const e = 0.05, sh = parts[hit].shape;
    const gn: V3 = norm([
      sdf(sh, [mp[0] + e, mp[1], mp[2]]) - sdf(sh, [mp[0] - e, mp[1], mp[2]]),
      sdf(sh, [mp[0], mp[1] + e, mp[2]]) - sdf(sh, [mp[0], mp[1] - e, mp[2]]),
      sdf(sh, [mp[0], mp[1], mp[2] + e]) - sdf(sh, [mp[0], mp[1], mp[2] - e]),
    ]);
    const n = rig.dirToWorld(gn);
    const i = py * w + px;
    depth[i] = depthOf(wp);
    partIx[i] = hit;
    level[i] = dot(n, LIGHT);
    const r = parts[hit].ramp;
    ramps[i] = typeof r === 'function' ? r(mp) : r;
  }
  // Light levels → tone index per pixel.
  const tone = new Int8Array(w * h).fill(-1);
  for (let i = 0; i < w * h; i++) {
    const r = ramps[i];
    if (!r) continue;
    let k = 0;
    while (k < r.at.length && level[i] > r.at[k]) k++;
    tone[i] = Math.min(k, r.colors.length - 1);
  }
  // Clean-up: a lone pixel whose tone none of its four neighbours of the same part share takes their usual tone.
  const cleaned = tone.slice();
  for (let py = 1; py < h - 1; py++) for (let px = 1; px < w - 1; px++) {
    const i = py * w + px;
    if (tone[i] < 0) continue;
    const ns = [i - 1, i + 1, i - w, i + w].filter((j) => partIx[j] === partIx[i] && ramps[j] === ramps[i]);
    if (ns.length < 3 || ns.some((j) => tone[j] === tone[i])) continue;
    const count = new Map<number, number>();
    for (const j of ns) count.set(tone[j], (count.get(tone[j]) ?? 0) + 1);
    cleaned[i] = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  }
  // Colours, with occlusion edges.
  const edge = o.edge ?? 2.5;
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const i = py * w + px;
    const r = ramps[i];
    if (!r) continue;
    let k = cleaned[i];
    const me = partIx[i];
    let occluded = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const j = y * w + x;
      if (partIx[j] < 0 || partIx[j] === me) continue;
      if (parts[me].blend?.includes(parts[partIx[j]].name) || parts[partIx[j]].blend?.includes(parts[me].name)) continue;
      if (depth[j] - depth[i] > edge) occluded = true;
    }
    if (occluded) k = Math.max(0, k - 1);
    pix.set(px, py, r.colors[k]);
  }
  const at = (p: V3, slack = 1.2) => {
    const wp = scale3(rig.toWorld(p), k);
    const [sx, sy] = project(wp, anchor);
    const x = Math.floor(sx), y = Math.floor(sy);
    const i = y * w + x;
    const visible = x >= 0 && y >= 0 && x < w && y < h && depth[i] > -Infinity && depthOf(wp) >= depth[i] - slack;
    return { x, y, visible };
  };
  const dab = (p: V3, c: Color, slack?: number) => {
    const q = at(p, slack);
    if (q.visible) pix.set(q.x, q.y, c);
    return q.visible;
  };
  return { pix, depth, part: partIx, w, h, anchor, rig, at, dab, scale: k };
}

/** The 1 px ink outline round the whole character (AT-06). */
export function finish(r: Render, ink: Color = 'ink'): Pix {
  return r.pix.outline(ink);
}

/** Frame pixel of a model point (for attachment points), clamped inside the frame. */
export function pointOf(r: Render, p: V3): [number, number] {
  const [sx, sy] = project(scale3(r.rig.toWorld(p), r.scale), r.anchor);
  return [Math.max(0, Math.min(r.w - 1, Math.floor(sx))), Math.max(0, Math.min(r.h - 1, Math.floor(sy)))];
}

/** Rotate a model-space offset (for posing parts relative to each other). */
export const turn = (p: V3, pitch = 0, yaw = 0, roll = 0) => rotate(p, pitch, yaw, roll);
export const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** The point on an ellipsoid's surface in model direction `dir` from its centre (for placing eyes and noses). */
export function surf(e: Ellipsoid, dir: V3): V3 {
  const d = unrotate(norm(dir), e.pitch, e.yaw, e.roll);
  const k = 1 / Math.hypot(d[0] / e.r[0], d[1] / e.r[1], d[2] / e.r[2]);
  return add3(e.c, rotate(scale3(d, k), e.pitch, e.yaw, e.roll));
}

/** How much the surface of ellipsoid `e` at model point `p` faces the viewer (−1 … 1). */
export function facesViewer(r: Render, e: Ellipsoid, p: V3): number {
  const q = unrotate(sub(p, e.c), e.pitch, e.yaw, e.roll);
  const n = norm(rotate([q[0] / (e.r[0] * e.r[0]), q[1] / (e.r[1] * e.r[1]), q[2] / (e.r[2] * e.r[2])], e.pitch, e.yaw, e.roll));
  return -dot(r.rig.dirToWorld(n), VIEW);
}
