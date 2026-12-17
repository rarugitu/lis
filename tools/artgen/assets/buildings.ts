/**
 * Farm buildings, fences and the coop gate (PRD Appendix B.4), drawn with the ray caster in ground coordinates so
 * every edge is an exact 2:1 line. Light from the top-left: tops are lightest, left (+y) faces lit, right (+x)
 * faces in shade. No outlines on scenery (AT-06).
 */
import { Pix, bayer, type Color } from '../lib/pixel.ts';
import { box, flat, gableRoof, leftFace, raycast, rightFace, type Hit, type Surface } from '../lib/iso.ts';
import type { GeneratorModule } from '../lib/types.ts';
import { frac } from './lib.ts';

type Shade = (h: Hit, px: number, py: number) => Color;

/** Roof tiles in rows down the slope, staggered; `light` on the upper lip of each row. */
function roofTiles(base: Color, lip: Color, gap: Color, rows = 4.5): Shade {
  return (h) => {
    const r = h.b * rows, row = Math.floor(r), f = frac(r);
    const off = row % 2 ? 0.5 : 0;
    if (f > 0.8) return gap;
    if (f < 0.22) return lip;
    if (frac(h.a * 3 + off) < 0.09) return gap;
    return base;
  };
}

/** Planks: vertical boards across `a` with seams, a darker bottom row. */
function planks(base: Color, seam: Color, per = 5): Shade {
  return (h) => (frac(h.a * per) < 0.14 ? seam : base);
}

/** Inside a rectangle of face coordinates. */
const inR = (h: Hit, a0: number, a1: number, b0: number, b1: number) => h.a >= a0 && h.a <= a1 && h.b >= b0 && h.b <= b1;

// ---------- Farmhouse (footprint 4×3) ----------

function window4(h: Hit, a0: number, b0: number, w: number, hh: number, px: number, py: number): Color | undefined {
  if (!inR(h, a0 - 0.06, a0 + w + 0.06, b0 - 0.08, b0 + hh + 0.06)) return undefined;
  if (!inR(h, a0, a0 + w, b0, b0 + hh)) return 'white';
  const ca = (h.a - a0) / w, cb = (h.b - b0) / hh;
  if (Math.abs(ca - 0.5) < 0.09 || Math.abs(cb - 0.5) < 0.1) return 'white';
  if (ca < 0.45 && cb > 0.55 && (px + py) % 2 === 0) return 'water-3';
  return cb > 0.5 ? 'water-2' : 'water-1';
}

/** A flower box under a window: wood with little red and pink flowers on top. */
function flowerBox(h: Hit, a0: number, b0: number, w: number, px: number): Color | undefined {
  if (inR(h, a0 - 0.05, a0 + w + 0.05, b0 - 0.2, b0 - 0.08)) return 'wood-2';
  if (inR(h, a0 - 0.02, a0 + w + 0.02, b0 - 0.08, b0 + 0.02)) return px % 3 === 0 ? 'red-2' : px % 3 === 1 ? 'grass-2' : 'pink';
  return undefined;
}

function house(): Pix {
  const p = new Pix(128, 128);
  const ox = 56, oy = 68; // ground (0, 0) = the footprint's N corner
  const x0 = 0.12, x1 = 3.88, y0 = 0.12, y1 = 2.88, zw = 1.9;
  const plinth = 0.22;
  const left: Shade = (h, px, py) => {
    const w = window4(h, 0.45, 0.75, 0.55, 0.62, px, py) ?? window4(h, 2.75, 0.75, 0.55, 0.62, px, py);
    if (w) return w;
    const fb = flowerBox(h, 0.45, 0.75, 0.55, px) ?? flowerBox(h, 2.75, 0.75, 0.55, px);
    if (fb) return fb;
    // Door with a little porch step.
    if (inR(h, 1.55, 2.25, 0, 1.28)) {
      if (!inR(h, 1.62, 2.18, 0, 1.2)) return 'wood-1';
      if (h.a > 2.02 && h.a < 2.1 && h.b > 0.55 && h.b < 0.68) return 'yellow';
      return frac((h.a - 1.62) * 7) < 0.14 ? 'wood-1' : 'wood-2';
    }
    if (h.b < plinth) return h.b < 0.07 ? 'stone-1' : (frac(h.a * 4 + (h.b > 0.14 ? 0.5 : 0)) < 0.08 ? 'stone-1' : 'stone-2');
    if (h.a < 0.1 || h.a > x1 - x0 - 0.1) return 'wood-2';
    if (h.b > zw - 0.12) return 'wood-2';
    return bayer(px, py) < 0.06 ? 'sand-2' : 'cream';
  };
  const right: Shade = (h, px, py) => {
    if (inR(h, 1.0, 1.75, 0.75, 1.37)) {
      const w = window4(h, 1.1, 0.78, 0.55, 0.55, px, py);
      if (w) return w === 'white' ? 'stone-3' : w === 'water-3' ? 'water-2' : 'water-1';
    }
    if (inR(h, 1.05, 1.7, 0.56, 0.68)) return 'wood-1';
    if (h.b < plinth) return h.b < 0.07 ? 'stone-0' : (frac(h.a * 4 + (h.b > 0.14 ? 0.5 : 0)) < 0.08 ? 'stone-0' : 'stone-1');
    if (h.a > y1 - y0 - 0.1) return 'wood-1';
    if (h.b > zw - 0.12) return 'wood-1';
    return 'sand-1';
  };
  const walls = box(x0, x1, y0, y1, 0, zw, { top: flat('cream'), left, right });
  const yr = 1.5, zr = 3.45, s = (zr - zw) / (yr - y0);
  const ov = 0.18;
  const roofFront = roofTiles('red-1', 'red-2', 'red-0');
  const roof = gableRoof(
    { x0: x0 - ov, x1: x1 + ov, y0: y0 - ov, y1: y1 + ov, yr, zr, s, gx1: x1, gy0: y0, gy1: y1, zw },
    {
      front: (h, px, py) => {
        if (h.x > x1 + ov - 0.07 || h.x < x0 - ov + 0.05) return 'red-0';
        if (h.b < 0.06) return 'red-2';
        if (h.y > y1 + ov - 0.06) return 'red-0';
        return roofFront(h, px, py);
      },
      back: flat('red-0'),
      gable: (h, px, py) => {
        // Wooden gable with a round attic window.
        const da = h.a - (y1 - y0) / 2 - 0, db = h.b - 0.72;
        if (da * da * 3 + db * db * 6 < 0.12) return da * da * 3 + db * db * 6 < 0.07 ? ((px + py) % 3 ? 'water-1' : 'water-2') : 'stone-3';
        return frac(h.a * 7) < 0.13 ? 'wood-1' : 'wood-2';
      },
    },
  );
  // Overhang underside: dark strip under the eaves on the right-hand gable end.
  const eave = rightFace(y0 - ov, y1 + ov, x1 + ov, zw - 0.05, zw + 0.02, flat('red-0'));
  const chimney = box(2.75, 3.2, 0.55, 1.0, 2.5, 4.05, {
    top: (h) => (h.a > 0.1 && h.a < 0.35 && h.b > 0.1 && h.b < 0.35 ? 'ink-2' : 'stone-2'),
    left: (h) => (frac(h.b * 5 + (Math.floor(h.b * 5) % 2 ? 0.5 : 0) * 0) < 0.15 ? 'stone-1' : 'stone-2'),
    right: (h) => (frac(h.b * 5) < 0.15 ? 'stone-0' : 'stone-1'),
  });
  // A step in front of the door.
  const step = box(1.5, 2.3, y1, y1 + 0.28, 0, 0.12, { top: flat('stone-3'), left: flat('stone-2'), right: flat('stone-1') });
  const surfaces: Surface[] = [...walls, ...roof, eave, ...chimney, ...step];
  raycast(p, surfaces, ox, oy, (gx, gy) => {
    // Shadow cast to the lower right (light from the top-left).
    if (gx > x1 && gx < x1 + 0.55 && gy > y0 + 0.35 && gy < y1 + 0.1) return 'shadow';
    return null;
  });
  return p;
}

// ---------- Coop (footprint 3×2) ----------

/** A barn-red hen house on short legs, white trim, a wooden shingle roof, and a ramp down into the run. */
function coop(): Pix {
  const p = new Pix(96, 80);
  const ox = 40, oy = 36;
  const x0 = 0.15, x1 = 2.85, y0 = 0.15, y1 = 1.85, z0 = 0.2, zw = 1.2;
  const wallH = zw - z0;
  const legs: Surface[] = [];
  for (const [lx, ly] of [[x0 + 0.05, y1 - 0.2], [x1 - 0.2, y1 - 0.2], [x1 - 0.2, y0 + 0.05]]) {
    legs.push(...box(lx, lx + 0.15, ly, ly + 0.15, 0, z0, { top: flat('wood-1'), left: flat('wood-1'), right: flat('wood-0') }));
  }
  const glass = (h: Hit, a0: number, b0: number, w: number, hh: number, px: number, py: number, frame: Color): Color | undefined => {
    if (!inR(h, a0 - 0.06, a0 + w + 0.06, b0 - 0.06, b0 + hh + 0.06)) return undefined;
    if (!inR(h, a0, a0 + w, b0, b0 + hh)) return frame;
    return (px + py) % 4 === 0 ? 'water-3' : 'water-2';
  };
  const left: Shade = (h, px, py) => {
    // Arched hen door: white frame, dark inside.
    const da = h.a - 1.35, db = h.b - 0.42;
    const arch = (r: number) => Math.abs(da) < r && h.b > 0.02 && (db < 0 || da * da + db * db < r * r);
    if (arch(0.3)) return arch(0.22) ? 'ink-2' : 'white';
    const w = glass(h, 0.45, 0.38, 0.36, 0.3, px, py, 'white') ?? glass(h, 2.0, 0.38, 0.36, 0.3, px, py, 'white');
    if (w) return w;
    if (h.a < 0.07 || h.a > x1 - x0 - 0.07 || h.b < 0.06 || h.b > wallH - 0.07) return 'white';
    return planks('red-1', 'red-0', 8)(h, px, py);
  };
  const right: Shade = (h, px, py) => {
    const w = glass(h, 0.65, 0.38, 0.4, 0.3, px, py, 'stone-3');
    if (w) return w === 'water-3' ? 'water-2' : w === 'water-2' ? 'water-1' : w;
    if (h.a > y1 - y0 - 0.07 || h.b < 0.06 || h.b > wallH - 0.07) return 'stone-3';
    return planks('red-0', 'wood-0', 8)(h, px, py);
  };
  const walls = box(x0, x1, y0, y1, z0, zw, { top: flat('red-1'), left, right });
  const yr = 1.0, zr = zw + 0.7, s = (zr - zw) / (yr - y0);
  const ov = 0.16;
  const shingles = roofTiles('wood-2', 'wood-3', 'wood-1', 3);
  const roof = gableRoof(
    { x0: x0 - ov, x1: x1 + ov, y0: y0 - ov, y1: y1 + ov, yr, zr, s, gx1: x1, gy0: y0, gy1: y1, zw },
    {
      front: (h, px, py) => {
        if (h.x > x1 + ov - 0.07 || h.x < x0 - ov + 0.05 || h.y > y1 + ov - 0.06) return 'wood-1';
        if (h.b < 0.05) return 'wood-4';
        return shingles(h, px, py);
      },
      back: (h) => (h.b < 0.05 ? 'wood-4' : frac(h.b * 3) < 0.2 ? 'wood-1' : 'wood-2'),
      gable: (h) => {
        // Red boards with a white round window.
        const da = h.a - (y1 - y0) / 2, db = h.b - 0.3;
        const r = da * da * 2.2 + db * db * 5;
        if (r < 0.05) return r < 0.028 ? 'water-1' : 'white';
        return frac(h.a * 8) < 0.15 ? 'wood-0' : 'red-0';
      },
    },
  );
  const eave = rightFace(y0 - ov, y1 + ov, x1 + ov, zw - 0.05, zw + 0.02, flat('wood-1'));
  // Ramp from the door down into the run, with cleats.
  const ramp: Surface = {
    hit(gx, gy) {
      const k = z0 / 0.55;
      const t = (z0 - k * (gy - y1)) / (1 + k), x = gx + t, y = gy + t;
      return x >= 1.2 && x <= 1.5 && y >= y1 && y <= y1 + 0.55 ? { t, a: x - 1.2, b: y - y1, x, y, z: t } : null;
    },
    color: (h) => (frac(h.b * 6) < 0.3 ? 'wood-1' : h.a < 0.1 ? 'wood-3' : 'wood-2'),
  };
  raycast(p, [...legs, ...walls, ...roof, eave, ramp], ox, oy, (gx, gy) => {
    if (gx > x0 && gx < x1 && gy > y0 && gy < y1) return 'shadow'; // under the raised floor
    if (gx > x1 && gx < x1 + 0.5 && gy > y0 + 0.3 && gy < y1 + 0.05) return 'shadow';
    return null;
  });
  return p;
}

// ---------- Fences and the gate ----------

/** Frame 32×32 with the tile's centre at (16, 24): ground (0, 0) is at pixel corner (16, 16). */
const FOX = 16, FOY = 16;
const POST = { top: flat('wood-4'), left: flat('wood-3'), right: flat('wood-2') };
const RAIL_X = { top: flat('wood-4'), left: flat('wood-3'), right: flat('wood-2') };
const RAIL_Y = { top: flat('wood-4'), left: flat('wood-2'), right: flat('wood-3') };

function fence(mask: number): Pix {
  const p = new Pix(32, 32);
  const s: Surface[] = [];
  const r0 = 0.47, r1 = 0.54;
  for (const [z0, z1] of [[0.22, 0.32], [0.5, 0.6]]) {
    if (mask & 2) s.push(...box(0.5, 1.0, r0, r1, z0, z1, RAIL_X)); // SE: +x
    if (mask & 8) s.push(...box(0.0, 0.5, r0, r1, z0, z1, RAIL_X)); // NW: −x
    if (mask & 4) s.push(...box(r0, r1, 0.5, 1.0, z0, z1, RAIL_Y)); // SW: +y
    if (mask & 1) s.push(...box(r0, r1, 0.0, 0.5, z0, z1, RAIL_Y)); // NE: −y
  }
  s.push(...box(0.43, 0.57, 0.43, 0.57, 0, 0.75, POST));
  raycast(p, s, FOX, FOY, (gx, gy) => {
    // A short soft shadow to the lower right of the post.
    if (gx > 0.57 && gx < 0.74 && gy > 0.45 && gy < 0.6) return 'shadow';
    return null;
  });
  return p;
}

/** The coop gate, painted white so the delivery spot stands out (§3.5). Variant x: the gate runs along ground x. */
function gate(variant: string, open: boolean): Pix {
  const p = new Pix(32, 32);
  const s: Surface[] = [];
  const panelColor = (light: Color, dark: Color, len: number): Shade => (h) => {
    // Three boards, two stiles and a diagonal brace, in face coordinates (a along the gate, b up).
    const { a, b } = h;
    if (b < 0.1 || (b > 0.27 && b < 0.37) || b > 0.54) return b < 0.025 || (b > 0.27 && b < 0.3) || (b > 0.54 && b < 0.57) ? dark : light;
    if (a < 0.07 || a > len - 0.07) return light;
    if (Math.abs(b - 0.1 - (a / len) * 0.44) < 0.05) return light;
    return null;
  };
  const postC = { top: flat('white'), left: flat('cream'), right: flat('stone-2') };
  if (variant === 'x') {
    s.push(...box(0.02, 0.17, 0.43, 0.58, 0, 0.88, postC), ...box(0.83, 0.98, 0.43, 0.58, 0, 0.88, postC));
    if (!open) {
      s.push(leftFace(0.18, 0.82, 0.54, 0.08, 0.72, panelColor('white', 'stone-2', 0.64)));
    } else {
      s.push(rightFace(-0.1, 0.42, 0.22, 0.08, 0.72, panelColor('cream', 'stone-1', 0.52)));
    }
  } else {
    s.push(...box(0.43, 0.58, 0.02, 0.17, 0, 0.88, postC), ...box(0.43, 0.58, 0.83, 0.98, 0, 0.88, postC));
    if (!open) {
      s.push(rightFace(0.18, 0.82, 0.54, 0.08, 0.72, panelColor('cream', 'stone-1', 0.64)));
    } else {
      s.push(leftFace(-0.1, 0.42, 0.22, 0.08, 0.72, panelColor('white', 'stone-2', 0.52)));
    }
  }
  raycast(p, s, FOX, FOY);
  return p;
}

export const buildingGenerators: GeneratorModule['generators'] = {
  'prop-house': () => house(),
  'prop-coop': () => coop(),
  'prop-fence': ({ variant }) => fence(Number(variant)),
  'prop-gate': ({ variant, anim }) => gate(variant ?? 'x', anim === 'open'),
};
