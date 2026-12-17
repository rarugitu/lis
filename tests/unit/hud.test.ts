import { describe, expect, it } from 'vitest';
import { coveredAt, EDGE_INSET, EDGE_R, edgeHens, edgePoint, hiddenBehind, houseIcon, onScreen, slideClear, type View } from '../../src/render/neverlost.ts';
import { toScreen } from '../../src/render/iso.ts';
import { T } from '../../src/sim/tuning.ts';
import { parseMap, type Tile } from '../../src/sim/map.ts';
import { FARM_LAYOUT } from '../../src/data/farm.ts';
import { BOXES } from '../../src/render/placeholders.ts';
import { room } from './helpers.ts';

/** A 480×270 view centred on the ground point (x, y). */
const viewAt = (x: number, y: number, w = 480, h = 270): View => { const p = toScreen(x, y); return { x: p.x - w / 2, y: p.y - h / 2, w, h }; };
const fox = { x: 24, y: 24 };
const hen = (id: number, x: number, y: number) => ({ id, x, y });
const onEdge = (v: View, p: { x: number; y: number }) =>
  [Math.abs(p.x - EDGE_INSET), Math.abs(p.x - (v.w - EDGE_INSET)), Math.abs(p.y - EDGE_INSET), Math.abs(p.y - (v.h - EDGE_INSET))].some((d) => d < 1);

describe('edge icons for free hens off screen (§4)', () => {
  const view = viewAt(fox.x, fox.y);
  it('on screen means the body is inside the picture', () => {
    expect(onScreen(view, fox.x, fox.y)).toBe(true);
    expect(onScreen(view, fox.x + 20, fox.y)).toBe(false);
    expect(onScreen(view, fox.x - 7, fox.y - 7)).toBe(true); // 112 px up the screen: inside 135
    expect(onScreen(view, fox.x - 9, fox.y - 9)).toBe(false);
  });
  it('points at the 3 nearest off-screen hens, none on screen', () => {
    const hens = [hen(1, 25, 25), hen(2, 40, 24), hen(3, 24, 8), hen(4, 34, 34), hen(5, 10, 10), hen(6, 4, 44), hen(7, 23, 24)];
    const icons = edgeHens(view, fox, hens);
    expect(icons.map((i) => i.id)).toEqual([4, 2, 3]); // distances 14.1, 16, 16 (ties by id); 1 and 7 are on screen
    expect(icons).toHaveLength(T.edgeHens);
    for (const i of icons) {
      expect(onEdge(view, i)).toBe(true);
      const h = hens.find((x) => x.id === i.id)!;
      // The arrow turns toward the hen.
      const s = toScreen(h.x, h.y), at = { x: view.x + i.x, y: view.y + i.y + 5 };
      const want = Math.atan2(s.y - at.y, s.x - at.x);
      expect(Math.abs(Math.atan2(Math.sin(want - i.angle), Math.cos(want - i.angle)))).toBeLessThan(0.05);
    }
  });
  it('places each badge where the line from the fox to the hen leaves the picture', () => {
    // Straight down the screen: ground +x +y.
    const [down] = edgeHens(view, fox, [hen(1, 34, 34)]);
    expect(down.x).toBeCloseTo(240, 0);
    expect(down.y).toBe(270 - EDGE_INSET);
    // Straight right on the screen: ground +x −y.
    const [right] = edgeHens(view, fox, [hen(2, 40, 8)]);
    expect(right.x).toBe(480 - EDGE_INSET);
    expect(right.y).toBe(135 - 5); // level with the fox's body
    expect(edgePoint(view, { x: 240, y: 135 }, { x: -1000, y: 135 })).toEqual({ x: EDGE_INSET, y: 135 });
  });
  it('disappears when the hen comes on screen; fewer hens off screen, fewer badges', () => {
    expect(edgeHens(view, fox, [hen(1, 40, 24)])).toHaveLength(1);
    expect(edgeHens(view, fox, [hen(1, 27, 24)])).toEqual([]);
    expect(edgeHens(view, fox, [])).toEqual([]);
  });
  it('keeps clear of the HUD and of each other', () => {
    const corner = { x: 0, y: 0, w: 120, h: 40 };
    // Three hens far off toward the top-left corner, where the corner board is.
    const icons = edgeHens(view, fox, [hen(1, -13.5, 20.25), hen(2, -13, 20.5), hen(3, -14, 20)], [corner]);
    expect(icons).toHaveLength(3);
    for (const i of icons) {
      expect(onEdge(view, i)).toBe(true);
      expect(i.x - EDGE_R >= corner.w || i.y - EDGE_R >= corner.h).toBe(true);
    }
    icons.forEach((a, k) => icons.slice(k + 1).forEach((b) => expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(2 * EDGE_R - 1)));
    expect(slideClear(view, { x: 240, y: EDGE_INSET }, EDGE_R, [])).toEqual({ x: 240, y: EDGE_INSET });
  });
});

describe('the house icon (§4)', () => {
  const gate = { x: 24.5, y: 24.5 };
  it('shows only while the sack holds a hen and the farm is off screen', () => {
    const far = viewAt(8, 40);
    expect(houseIcon(far, { x: 8, y: 40 }, 0, gate)).toBeNull();
    const icon = houseIcon(far, { x: 8, y: 40 }, 1, gate)!;
    expect(icon).not.toBeNull();
    expect(onEdge(far, icon)).toBe(true);
    // At the farm it goes away, sack or not.
    expect(houseIcon(viewAt(24, 26), { x: 24, y: 26 }, 5, gate)).toBeNull();
  });
});

describe('outlines for hidden characters (§4)', () => {
  const height = (t: Tile) => (t.blocked && t.prop ? BOXES[t.prop]?.h ?? 0 : 0);
  it('behind a tree a character is hidden; in front of it or beside it, not', () => {
    const m = room(21, [[10, 10, 'T']]);
    // The tree's tile is 10,10; up the screen behind it is ground (−1, −1).
    expect(hiddenBehind(m, 9.6, 9.6, 7, height)).toBe(true);
    expect(hiddenBehind(m, 9.2, 9.2, 7, height)).toBe(true);
    expect(hiddenBehind(m, 11.5, 11.5, 7, height)).toBe(false); // in front
    expect(hiddenBehind(m, 12.5, 8.5, 7, height)).toBe(false); // beside it on the screen
    expect(hiddenBehind(m, 7.5, 7.5, 7, height)).toBe(false); // well behind: the tree is too short
    // A rock is short: only the feet are covered.
    const r = room(21, [[10, 10, 'r']]);
    expect(coveredAt(r, 9.7, 9.7, 1, height)).toBe(true);
    expect(hiddenBehind(r, 9.4, 9.4, 7, height)).toBe(false);
  });
  it('behind the farmhouse on the farm map', () => {
    const m = parseMap(FARM_LAYOUT);
    // The house covers tiles 16–19 × 18–20; the fox walks behind it at row 17 on the yard.
    expect(hiddenBehind(m, 17.5, 17.5, 7, height)).toBe(true);
    expect(hiddenBehind(m, 17.5, 22.5, 7, height)).toBe(false); // in front of it
    expect(hiddenBehind(m, m.spots.start.x + 0.5, m.spots.start.y + 0.5, 7, height)).toBe(false);
  });
});
