import { describe, expect, it } from 'vitest';
import { isBlocked, isCover, outOfSightOfFarm, parseMap, reachableFrom, validateMap } from '../../src/sim/map.ts';
import { FARM_LAYOUT } from '../../src/data/farm.ts';
import { T } from '../../src/sim/tuning.ts';

describe('the farm map (PRD §4, task T03)', () => {
  const map = parseMap(FARM_LAYOUT);
  it('is 48 × 48 tiles and parses cleanly', () => {
    expect(map.cols).toBe(48);
    expect(map.rows).toBe(48);
    expect(map.errors).toEqual([]);
  });
  it('passes every map check', () => {
    expect(validateMap(map)).toEqual([]);
  });
  it('has every §4 zone', () => {
    const grounds = new Set(map.tiles.flat().map((t) => t.ground));
    const props = new Set(map.tiles.flat().map((t) => t.prop));
    for (const g of ['grass', 'path', 'yard', 'wheat', 'bush', 'forest', 'water', 'run']) expect(grounds).toContain(g);
    for (const p of ['tree', 'rock', 'fence', 'house', 'coop', 'forest', 'flowers']) expect(props).toContain(p);
    expect(map.layout.join('')).toContain('+'); // fence gaps
  });
  it('blocks the forest, trees, rocks, fences, buildings, the pond and the hens\' run; wheat and bushes are cover', () => {
    const at = (ch: string) => { for (let y = 0; y < map.rows; y++) { const x = map.layout[y].indexOf(ch); if (x >= 0) return { x, y }; } throw new Error(ch); };
    for (const ch of '^Tr~#HCY') { const p = at(ch); expect(isBlocked(map, p.x + 0.5, p.y + 0.5), ch).toBe(true); }
    for (const ch of ',*h.:wb+GF@') { const p = at(ch); expect(isBlocked(map, p.x + 0.5, p.y + 0.5), ch).toBe(false); }
    for (const ch of 'wb') { const p = at(ch); expect(isCover(map, p.x, p.y), ch).toBe(true); }
    expect(isCover(map, at(',').x, at(',').y)).toBe(false);
    expect(isBlocked(map, -0.1, 5)).toBe(true);
    expect(isBlocked(map, 5, 48)).toBe(true);
  });
  it('names the spots: gate, farmer, start, and hen spawns out of sight of the farm', () => {
    const { gate, farmer, start, henSpawns } = map.spots;
    expect(map.layout[gate.y][gate.x]).toBe('G');
    expect(map.layout[farmer.y][farmer.x]).toBe('F');
    expect(map.layout[start.y][start.x]).toBe('@');
    expect(henSpawns.length).toBeGreaterThanOrEqual(T.henSpawnsMin);
    for (const h of henSpawns) expect(outOfSightOfFarm(map, h)).toBe(true);
  });
  it('can walk from the start to the gate and to every hen spawn', () => {
    const reach = reachableFrom(map, map.spots.start);
    expect(reach.has(`${map.spots.gate.x},${map.spots.gate.y}`)).toBe(true);
    for (const h of map.spots.henSpawns) expect(reach.has(`${h.x},${h.y}`)).toBe(true);
  });
});

describe('validateMap catches broken layouts', () => {
  const edit = (f: (rows: string[][]) => void) => {
    const rows = FARM_LAYOUT.map((r) => r.split(''));
    f(rows);
    return validateMap(parseMap(rows.map((r) => r.join(''))));
  };
  it('an open border', () => {
    expect(edit((r) => { r[0][10] = ','; }).some((p) => p.includes('border open at 10,0'))).toBe(true);
    expect(edit((r) => { r[20][47] = ','; }).some((p) => p.includes('border open at 47,20'))).toBe(true);
  });
  it('a walkable pocket nobody can reach', () => {
    // A grass tile walled in by forest.
    const problems = edit((r) => { for (const [x, y] of [[9, 6], [10, 6], [11, 6], [9, 7], [11, 7], [9, 8], [10, 8], [11, 8]]) r[y][x] = '^'; r[7][10] = ','; });
    expect(problems).toContain("tile 10,7 can't be reached from the start");
  });
  it('a gate fenced off from the start', () => {
    const problems = edit((r) => {
      const gy = r.findIndex((row) => row.includes('G')), gx = r[gy].indexOf('G');
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [-1, 1], [1, 1]]) if (r[gy + dy][gx + dx] !== '#') r[gy + dy][gx + dx] = '#';
    });
    expect(problems).toContain("the coop gate can't be reached");
  });
  it('missing spots, unknown symbols and ragged rows', () => {
    const problems = edit((r) => {
      for (const row of r) for (let x = 0; x < row.length; x++) if (row[x] === '@') row[x] = ':';
      r[10][10] = '?';
      r[11].pop();
    });
    expect(problems).toContain('the map has no start spot');
    expect(problems.some((p) => p.includes('unknown symbol "?"'))).toBe(true);
    expect(problems.some((p) => p.includes('row 11 has 47 columns'))).toBe(true);
  });
  it('hen spawns in sight of the farm, or too few of them', () => {
    const problems = edit((r) => {
      for (const row of r) for (let x = 0; x < row.length; x++) if (row[x] === 'h') row[x] = ',';
    });
    expect(problems.some((p) => p.startsWith('only 0 hen spawn tiles'))).toBe(true);
    const near = edit((r) => { const fy = r.findIndex((row) => row.includes('F')); r[fy + 3][r[fy + 3].indexOf(':')] = 'h'; });
    expect(near.some((p) => p.includes('is in sight of the farm'))).toBe(true);
  });
});
