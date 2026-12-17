/**
 * The farm map (PRD §4): parses the text layout (src/data/farm.ts) into ground, a collision grid, cover tiles and
 * named spots, and checks that a layout is playable. Ported from Żaba's map parser and validation pattern.
 *
 * Coordinates are ground tiles: tile (x, y) covers x..x+1, y..y+1, so its centre is (x + 0.5, y + 0.5).
 * Only the renderer knows how the ground grid is projected to the screen (CLAUDE.md, src/render/iso.ts).
 */
import { T } from './tuning.ts';

/** What the ground of a tile is, for drawing and for the hens (PRD §4 zones). */
export type Ground = 'grass' | 'path' | 'yard' | 'wheat' | 'bush' | 'forest' | 'water' | 'run';

/** What stands on a tile. Blocking props are drawn as upright shapes sorted by depth. */
export type PropKind = 'tree' | 'rock' | 'fence' | 'house' | 'coop' | 'forest' | 'flowers';

export interface Tile {
  ch: string;
  ground: Ground;
  prop: PropKind | null;
  /** The fox can't enter it (forest edge, trees, rocks, fences, buildings, the pond, the hens' run). */
  blocked: boolean;
  /** Tall wheat or a bush: hens hide here (§3.3.3). Never blocked. */
  cover: boolean;
}

export interface TilePos { x: number; y: number }

export interface FarmSpots {
  /** Where the fox stands to give the sack (§3.5.1). */
  gate: TilePos;
  /** Where the farmer stands with the task board (§3.1). */
  farmer: TilePos;
  /** Where the fox starts. */
  start: TilePos;
  /** Where hens appear: next to the forest edge, out of sight of the farm (§3.3.1, D16). */
  henSpawns: TilePos[];
}

export interface FarmMap {
  layout: readonly string[];
  cols: number;
  rows: number;
  /** tiles[y][x] */
  tiles: Tile[][];
  /** blocked[y][x]: the collision grid. */
  blocked: boolean[][];
  /** cover[y][x]: where hens hide. */
  cover: boolean[][];
  spots: FarmSpots;
  /** Problems found while parsing (unknown symbols, missing or repeated spots). */
  errors: string[];
}

interface Legend { ground: Ground; prop?: PropKind; blocked?: boolean; cover?: boolean; spot?: 'gate' | 'farmer' | 'start' | 'hen' }

/** The layout symbols; keep in step with the legend comment in src/data/farm.ts. */
export const LEGEND: Record<string, Legend> = {
  ',': { ground: 'grass' },
  '*': { ground: 'grass', prop: 'flowers' },
  'h': { ground: 'grass', spot: 'hen' },
  '.': { ground: 'path' },
  ':': { ground: 'yard' },
  'w': { ground: 'wheat', cover: true },
  'b': { ground: 'bush', cover: true },
  'T': { ground: 'grass', prop: 'tree', blocked: true },
  'r': { ground: 'grass', prop: 'rock', blocked: true },
  '^': { ground: 'forest', prop: 'forest', blocked: true },
  '~': { ground: 'water', blocked: true },
  '#': { ground: 'yard', prop: 'fence', blocked: true },
  '+': { ground: 'path' },
  'H': { ground: 'yard', prop: 'house', blocked: true },
  'C': { ground: 'run', prop: 'coop', blocked: true },
  'Y': { ground: 'run', blocked: true },
  'G': { ground: 'yard', spot: 'gate' },
  'F': { ground: 'yard', spot: 'farmer' },
  '@': { ground: 'yard', spot: 'start' },
};

export const tileCenter = (t: TilePos): { x: number; y: number } => ({ x: t.x + 0.5, y: t.y + 0.5 });

export function parseMap(layout: readonly string[]): FarmMap {
  const errors: string[] = [];
  const rows = layout.length;
  const cols = layout[0]?.length ?? 0;
  layout.forEach((r, i) => { if (r.length !== cols) errors.push(`row ${i} has ${r.length} columns, expected ${cols}`); });
  const tiles: Tile[][] = [];
  const found: Partial<Record<'gate' | 'farmer' | 'start', TilePos>> = {};
  const henSpawns: TilePos[] = [];
  for (let y = 0; y < rows; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < cols; x++) {
      const ch = layout[y][x] ?? '^';
      let l = LEGEND[ch];
      if (!l) { errors.push(`unknown symbol "${ch}" at ${x},${y}`); l = LEGEND['^']; }
      row.push({ ch, ground: l.ground, prop: l.prop ?? null, blocked: !!l.blocked, cover: !!l.cover });
      if (l.spot === 'hen') henSpawns.push({ x, y });
      else if (l.spot) {
        if (found[l.spot]) errors.push(`more than one ${l.spot} spot ("${ch}") at ${x},${y}`);
        found[l.spot] = { x, y };
      }
    }
    tiles.push(row);
  }
  for (const s of ['gate', 'farmer', 'start'] as const) if (!found[s]) errors.push(`the map has no ${s} spot`);
  const none = { x: 0, y: 0 };
  return {
    layout, cols, rows, tiles,
    blocked: tiles.map((r) => r.map((t) => t.blocked)),
    cover: tiles.map((r) => r.map((t) => t.cover)),
    spots: { gate: found.gate ?? none, farmer: found.farmer ?? none, start: found.start ?? none, henSpawns },
    errors,
  };
}

/** Is the tile at (x, y) blocked? Anything outside the map is. Works for float positions too. */
export function isBlocked(map: FarmMap, x: number, y: number): boolean {
  const tx = Math.floor(x), ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= map.cols || ty >= map.rows) return true;
  return map.blocked[ty][tx];
}

/** Is the tile at (x, y) cover (wheat or a bush)? */
export function isCover(map: FarmMap, x: number, y: number): boolean {
  const tx = Math.floor(x), ty = Math.floor(y);
  return tx >= 0 && ty >= 0 && tx < map.cols && ty < map.rows && map.cover[ty][tx];
}

/**
 * Out of sight of the farm (D16): at least `henSpawnMinDistance` tiles from the farmer's spot, which is beyond the
 * reference iPad's picture when the camera is at the farm.
 */
export function outOfSightOfFarm(map: FarmMap, t: TilePos): boolean {
  return Math.hypot(t.x - map.spots.farmer.x, t.y - map.spots.farmer.y) >= T.henSpawnMinDistance;
}

/** Tiles reachable on foot from a tile (4-neighbour flood fill over unblocked tiles), as "x,y" keys. */
export function reachableFrom(map: FarmMap, from: TilePos): Set<string> {
  const seen = new Set<string>();
  if (isBlocked(map, from.x, from.y)) return seen;
  seen.add(`${from.x},${from.y}`);
  const q: TilePos[] = [from];
  while (q.length) {
    const { x, y } = q.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (!seen.has(k) && !isBlocked(map, nx, ny)) { seen.add(k); q.push({ x: nx, y: ny }); }
    }
  }
  return seen;
}

/**
 * Validation rules for any farm layout (task T03). Returns a list of problems; empty means the map is playable:
 * - a closed border (every edge tile blocks),
 * - every walkable tile reachable from the fox's start,
 * - the coop gate reachable and the farmer standing on open ground,
 * - at least `henSpawnsMin` hen spawn tiles, all walkable, reachable and out of sight of the farm (D16).
 */
export function validateMap(map: FarmMap): string[] {
  const problems = [...map.errors];
  if (map.cols < 2 || map.rows < 2) return [...problems, 'the map is too small'];
  for (let x = 0; x < map.cols; x++) for (const y of [0, map.rows - 1]) if (!map.blocked[y][x]) problems.push(`border open at ${x},${y}`);
  for (let y = 1; y < map.rows - 1; y++) for (const x of [0, map.cols - 1]) if (!map.blocked[y][x]) problems.push(`border open at ${x},${y}`);
  const { start, gate, farmer, henSpawns } = map.spots;
  if (isBlocked(map, start.x, start.y)) problems.push('the fox starts on a blocked tile');
  const reach = reachableFrom(map, start);
  for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
    if (!map.blocked[y][x] && !reach.has(`${x},${y}`)) problems.push(`tile ${x},${y} can't be reached from the start`);
  }
  if (!reach.has(`${gate.x},${gate.y}`)) problems.push('the coop gate can\'t be reached');
  if (isBlocked(map, farmer.x, farmer.y)) problems.push('the farmer stands on a blocked tile');
  const good = henSpawns.filter((h) => reach.has(`${h.x},${h.y}`) && outOfSightOfFarm(map, h));
  for (const h of henSpawns) if (!good.includes(h)) problems.push(`hen spawn ${h.x},${h.y} is ${reach.has(`${h.x},${h.y}`) ? 'in sight of the farm' : 'unreachable'}`);
  if (good.length < T.henSpawnsMin) problems.push(`only ${good.length} hen spawn tiles out of sight of the farm, need ${T.henSpawnsMin}`);
  return problems;
}
