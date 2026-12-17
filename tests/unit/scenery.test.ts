/** Where the generated scenery goes (src/render/scenery-plan.ts, D32–D34) and the facing helpers (D31). */
import { describe, expect, it } from 'vitest';
import { FARM_LAYOUT } from '../../src/data/farm.ts';
import { parseMap } from '../../src/sim/map.ts';
import { depthKey, toScreen } from '../../src/render/iso.ts';
import { D_GROUND, SCENERY_ASSETS, planScenery, stripsFor, tileHash } from '../../src/render/scenery-plan.ts';
import { ASSETS, facingFromGround, facingFromScreen, frameIndex, getSpec, sheetSize, toDrawn } from '../../src/assets/spec.ts';

const map = parseMap(FARM_LAYOUT);
const plan = planScenery(map);

describe('scenery plan (T10)', () => {
  it('draws every prop of the farm from generated art: nothing is left to placeholders', () => {
    expect(plan.missing).toEqual([]);
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
      const t = map.tiles[y][x];
      if (!t.prop && t.ground !== 'bush' && t.ground !== 'wheat') continue;
      if (t.prop === 'house' || t.prop === 'coop') continue;
      const here = plan.props.filter((p) => p.tile?.x === x && p.tile?.y === y);
      expect(here.length, `tile ${x},${y} (${t.ch})`).toBe(1);
    }
  });

  it('covers every grid point with ground, and only uses frames that exist', () => {
    const points = new Set(plan.ground.map((g) => `${g.x},${g.y}`));
    expect(points.size).toBe((map.cols + 1) * (map.rows + 1));
    for (const it of [...plan.ground, ...plan.props]) {
      const s = getSpec(it.id);
      const { cols, rows } = sheetSize(s);
      expect(it.frame).toBeGreaterThanOrEqual(0);
      expect(it.frame).toBeLessThan(cols * rows);
      expect(SCENERY_ASSETS).toContain(it.id);
    }
    for (const g of plan.ground) expect(g.depth).toBeLessThan(D_GROUND + 100);
  });

  it('puts every one-tile prop at its tile centre with the centre\'s depth key', () => {
    for (const p of plan.props) {
      if (p.crop || !p.tile || p.depth < 0) continue;
      const c = toScreen(p.tile.x + 0.5, p.tile.y + 0.5);
      expect([p.x, p.y, p.depth]).toEqual([c.x, c.y, depthKey(p.tile.x + 0.5, p.tile.y + 0.5)]);
    }
  });

  it('cuts the farmhouse into 16 px strips sorted by the front edge of its footprint (D33)', () => {
    const house = plan.props.filter((p) => p.id === 'prop-house');
    expect(house.length).toBe(4 + 3);
    const { x, y } = house[0].tile!;
    expect(map.tiles[y][x].prop).toBe('house');
    // The strips cover the frame exactly, left to right.
    let left = 0;
    for (const s of house) { expect(s.crop![0]).toBe(left); left += s.crop![2]; }
    expect(left).toBe(getSpec('prop-house').w);
    // Depths rise from the west corner to the south corner, then fall to the east corner.
    const kW = depthKey(x, y + 3);
    expect(house.map((s) => s.depth)).toEqual([kW, kW + 1, kW + 2, kW + 3, kW + 3, kW + 2, kW + 1]);
    // A fox just in front of the house's left wall sorts in front of the strip it stands at; one behind, behind it.
    const strips = stripsFor('prop-house', x, y);
    const stripAt = (sx: number) => strips.find((s) => {
      const left0 = s.x - getSpec('prop-house').anchor[0] + s.crop![0];
      return sx >= left0 && sx < left0 + s.crop![2];
    })!;
    const front = { x: x + 1.5, y: y + 3.3 }, back = { x: x + 1.5, y: y - 0.3 };
    expect(depthKey(front.x, front.y)).toBeGreaterThan(stripAt(toScreen(front.x, front.y).x).depth);
    expect(depthKey(back.x, back.y)).toBeLessThan(stripAt(toScreen(back.x, back.y).x).depth);
  });

  it('draws the run fence tile next to the gate spot as the gate, and connects fence rails to their neighbours', () => {
    const g = map.spots.gate;
    const gate = plan.props.find((p) => p.id === 'prop-gate')!;
    expect(Math.abs(gate.tile!.x - g.x) + Math.abs(gate.tile!.y - g.y)).toBe(1);
    const fence = (x: number, y: number) => plan.props.find((p) => p.id === 'prop-fence' && p.tile?.x === x && p.tile?.y === y)!;
    // The field fence runs along ground y at x = 30: rails NE and SW (mask 1 | 4) in the middle of a run.
    const spec = getSpec('prop-fence');
    expect(fence(30, 5).frame).toBe(frameIndex(spec, 'still', 0, null, '5'));
    // Its end next to the gap at (30, 8) only connects NE.
    expect(fence(30, 7).frame).toBe(frameIndex(spec, 'still', 0, null, '1'));
  });

  it('is deterministic', () => {
    expect(planScenery(map)).toEqual(plan);
    expect(tileHash(3, 4, 5)).toBe(tileHash(3, 4, 5));
    expect(tileHash(3, 4, 5)).not.toBe(tileHash(4, 3, 5));
  });
});

describe('templates (Appendix B)', () => {
  it('asset ids are unique, lowercase with dashes, and anchors lie inside their frames', () => {
    const ids = ASSETS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ASSETS) {
      expect(a.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(a.anchor[0]).toBeGreaterThanOrEqual(0);
      expect(a.anchor[0]).toBeLessThanOrEqual(a.w);
      expect(a.anchor[1]).toBeGreaterThanOrEqual(0);
      expect(a.anchor[1]).toBeLessThanOrEqual(a.h);
      for (const an of a.anims) if (an.ms) expect(Math.abs(an.ms / (1000 / 60) - Math.round(an.ms / (1000 / 60)))).toBeLessThan(0.05);
    }
  });

  it('characters are drawn in 5 facings and mirrored for the other 3 (D31)', () => {
    expect(toDrawn('W')).toEqual({ facing: 'E', flip: true });
    expect(toDrawn('SW')).toEqual({ facing: 'SE', flip: true });
    expect(toDrawn('NW')).toEqual({ facing: 'NE', flip: true });
    expect(toDrawn('N')).toEqual({ facing: 'N', flip: false });
    expect(facingFromGround(1, 0)).toBe('SE');
    expect(facingFromGround(0, 1)).toBe('SW');
    expect(facingFromGround(1, 1)).toBe('S');
    expect(facingFromGround(-1, -1)).toBe('N');
    expect(facingFromGround(1, -1)).toBe('E');
    expect(facingFromGround(-1, 0)).toBe('NW');
    expect(facingFromScreen(0, 0)).toBe('S');
    for (const id of ['fox', 'hen', 'farmer']) {
      const s = getSpec(id);
      expect(s.anims.find((a) => a.name === 'idle')!.facings).toEqual(['S', 'SE', 'E', 'NE', 'N']);
    }
  });
});
