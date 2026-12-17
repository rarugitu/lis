/**
 * Which generated scenery goes where (PRD §4, Appendix B, D32–D34): a plain list of sprites with world positions
 * and depths, computed from the farm map. No Phaser here, so it is unit-tested, and the generator's farm preview
 * (tools/artgen/farm-preview.ts) draws exactly what the game draws. src/render/scenery.ts turns it into images.
 *
 * - Ground: the grass base and the transition layers sit on the "dual grid" (D32): dual tile (i, j) is centred
 *   on the map's grid point (i, j), so its four corners are the centres of map tiles (i−1, j−1) N, (i, j−1) E,
 *   (i, j) S and (i−1, j) W. Each layer draws the corner tile for the corners that are that layer.
 * - Props stand on their tile's centre and sort by its depth key (src/render/iso.ts). Props bigger than one tile
 *   are cut into 16 px wide vertical strips, each sorted by the front edge of the footprint under it (D33).
 */
import { ASSETS, FULL_VARIANTS, GROUND_LAYERS, GROUND_UNDER, frameIndex, getSpec, type AssetSpec, type GroundLayer } from '../assets/spec.ts';
import type { FarmMap, Ground, TilePos } from '../sim/map.ts';
import { TILE_W, depthKey, toScreen } from './iso.ts';

/** Ground draws below everything (the same value as FarmScene's D_GROUND); layers and decals stack on it. */
export const D_GROUND = -1_000_000;
/** Flat things on the ground (the straw mat, lily pads), above every ground layer. */
export const D_DECAL = D_GROUND + 50;

export interface SceneryItem {
  /** Asset id, which is also the texture key. */
  id: string;
  /** Variant shown (ground mask, tree kind, …), or null. */
  variant: string | null;
  /** Frame index in the sheet (the first frame when animated). */
  frame: number;
  /** World pixel where the asset's anchor goes. */
  x: number;
  y: number;
  depth: number;
  /** Animation to loop from the start (water ripples, reeds), by name. */
  anim?: string;
  /** Part of the frame to show, in frame pixels [x, y, w, h] (strips of big props). */
  crop?: [number, number, number, number];
  /** The map tile a prop stands on (the footprint's top-left for big props). */
  tile?: TilePos;
  /** The prop can hide the fox or a hen (T08 outline). */
  hides?: boolean;
}

export interface SceneryPlan {
  ground: SceneryItem[];
  props: SceneryItem[];
  /** Tiles whose prop has no generated art (e.g. a building whose footprint doesn't match): draw placeholders. */
  missing: TilePos[];
}

/** Which ground layer a map ground kind is drawn with; null = the grass base (D32). */
export const LAYER_OF: Record<Ground, GroundLayer | null> = {
  grass: null, bush: null, wheat: 'soil', forest: 'forest', yard: 'yard', run: 'run', path: 'path', water: 'water',
};

/** Small deterministic hash in [0, 1) of a tile and a salt, for picking variants. */
export function tileHash(x: number, y: number, salt: number): number {
  let h = Math.imul(x + 0x9e37, 0x85ebca6b) ^ Math.imul(y + 0x7f4a, 0xc2b2ae35) ^ Math.imul(salt + 1, 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))];

const specOf = (id: string): AssetSpec => getSpec(id);

/** The drawn ground of a map tile: fences take the ground around them (yard next to the farm, grass in the fields). */
function groundOf(map: FarmMap, x: number, y: number): Ground {
  if (x < 0 || y < 0 || x >= map.cols || y >= map.rows) return 'forest';
  const t = map.tiles[y][x];
  if (t.prop !== 'fence') return t.ground;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= map.cols || ny >= map.rows) continue;
    const n = map.tiles[ny][nx];
    if (n.prop !== 'fence' && (n.ground === 'yard' || n.ground === 'run')) return 'yard';
  }
  return 'grass';
}

function planGround(map: FarmMap): SceneryItem[] {
  const out: SceneryItem[] = [];
  const layerAt = (x: number, y: number) => LAYER_OF[groundOf(map, x, y)];
  const covers = (corner: GroundLayer | null, layer: GroundLayer) => corner === layer || (!!corner && !!GROUND_UNDER[corner]?.includes(layer));
  for (let j = 0; j <= map.rows; j++) for (let i = 0; i <= map.cols; i++) {
    const corners = [layerAt(i - 1, j - 1), layerAt(i, j - 1), layerAt(i, j), layerAt(i - 1, j)]; // N, E, S, W
    const p = toScreen(i, j);
    const layers: SceneryItem[] = [];
    let full = -1;
    GROUND_LAYERS.forEach((layer, li) => {
      const mask = corners.reduce((m, c, k) => (covers(c, layer) ? m | (1 << k) : m), 0);
      if (!mask) return;
      const id = `ground-${layer}`;
      const spec = specOf(id);
      const variant = mask === 15 ? pick(FULL_VARIANTS, tileHash(i, j, 20 + li)) : String(mask);
      const anim = spec.anims[0].frames > 1 ? spec.anims[0].name : undefined;
      layers.push({ id, variant, frame: frameIndex(spec, spec.anims[0].name, 0, null, variant), x: p.x, y: p.y, depth: D_GROUND + 1 + li, anim });
      if (mask === 15) full = layers.length - 1;
    });
    if (full < 0) {
      const grass = specOf('ground-grass');
      const v = pick(grass.variants!, tileHash(i, j, 1));
      out.push({ id: 'ground-grass', variant: v, frame: frameIndex(grass, 'still', 0, null, v), x: p.x, y: p.y, depth: D_GROUND });
    }
    // Layers under a full layer are hidden: skip them.
    out.push(...layers.slice(Math.max(0, full)));
  }
  return out;
}

/** Fence connection mask: bit 1 NE (−y), 2 SE (+x), 4 SW (+y), 8 NW (−x). */
function fenceMask(isFence: (x: number, y: number) => boolean, x: number, y: number): number {
  return (isFence(x, y - 1) ? 1 : 0) | (isFence(x + 1, y) ? 2 : 0) | (isFence(x, y + 1) ? 4 : 0) | (isFence(x - 1, y) ? 8 : 0);
}

/** A one-tile prop on tile (x, y), standing on the tile's centre. */
function oneTile(id: string, variant: string | null, x: number, y: number, anim = 'still'): SceneryItem {
  const spec = specOf(id);
  const c = toScreen(x + 0.5, y + 0.5);
  return { id, variant, frame: frameIndex(spec, anim, 0, null, variant), x: c.x, y: c.y, depth: depthKey(x + 0.5, y + 0.5), tile: { x, y }, hides: !!spec.hides };
}

/** A prop with a footprint of w×d tiles from (x0, y0), cut into strips (D33). */
export function stripsFor(id: string, x0: number, y0: number, variant: string | null = null): SceneryItem[] {
  const spec = specOf(id);
  const [w, d] = spec.footprint ?? [1, 1];
  const c = toScreen(x0 + w / 2, y0 + d / 2);
  const frameLeft = c.x - spec.anchor[0];
  const westX = toScreen(x0, y0 + d).x;
  const keyW = depthKey(x0, y0 + d);
  const frame = frameIndex(spec, 'still', 0, null, variant);
  const out: SceneryItem[] = [];
  const n = w + d;
  for (let k = 0; k < n; k++) {
    const left = k === 0 ? 0 : westX + k * (TILE_W / 2) - frameLeft;
    const right = k === n - 1 ? spec.w : westX + (k + 1) * (TILE_W / 2) - frameLeft;
    const depth = k < w ? keyW + k : keyW + w - (k - w + 1);
    out.push({ id, variant, frame, x: c.x, y: c.y, depth, crop: [left, 0, right - left, spec.h], tile: { x: x0, y: y0 }, hides: !!spec.hides });
  }
  return out;
}

function planProps(map: FarmMap): { props: SceneryItem[]; missing: TilePos[] } {
  const props: SceneryItem[] = [];
  const missing: TilePos[] = [];
  const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < map.cols && y < map.rows;
  const gate = map.spots.gate;
  const gateFence = [[0, -1], [1, 0], [0, 1], [-1, 0]]
    .map(([dx, dy]) => ({ x: gate.x + dx, y: gate.y + dy }))
    .find((t) => inMap(t.x, t.y) && map.tiles[t.y][t.x].prop === 'fence') ?? null;
  const isFence = (x: number, y: number) => inMap(x, y) && map.tiles[y][x].prop === 'fence';
  const done = new Set<string>();
  for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
    const t = map.tiles[y][x];
    const h = (salt: number) => tileHash(x, y, salt);
    if (t.prop === 'house' || t.prop === 'coop') {
      if (done.has(`${x},${y}`)) continue;
      // The building's footprint: the rectangle of its tiles starting here (top-left in map order).
      const id = `prop-${t.prop}`;
      let w = 0, d = 0;
      while (inMap(x + w, y) && map.tiles[y][x + w].prop === t.prop) w++;
      while (inMap(x, y + d) && map.tiles[y + d][x].prop === t.prop) d++;
      const [fw, fd] = specOf(id).footprint ?? [1, 1];
      for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) done.add(`${x + i},${y + j}`);
      if (w === fw && d === fd) props.push(...stripsFor(id, x, y));
      else for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) missing.push({ x: x + i, y: y + j });
      continue;
    }
    if (t.prop === 'fence') {
      if (gateFence && gateFence.x === x && gateFence.y === y) {
        const along = isFence(x - 1, y) || isFence(x + 1, y) ? 'x' : 'y';
        props.push(oneTile('prop-gate', along, x, y, 'closed'));
      } else props.push(oneTile('prop-fence', String(fenceMask(isFence, x, y)), x, y));
      continue;
    }
    if (t.prop === 'tree') props.push(oneTile('prop-tree', h(2) < 0.5 ? 'apple' : h(2) < 0.75 ? 'pear' : 'blossom', x, y));
    else if (t.prop === 'rock') props.push(oneTile('prop-rock', pick(['a', 'b'], h(3)), x, y));
    else if (t.prop === 'flowers') props.push(oneTile('prop-flowers', pick(specOf('prop-flowers').variants!, h(4)), x, y));
    else if (t.prop === 'forest') props.push(oneTile('prop-forest-tree', pick(specOf('prop-forest-tree').variants!, h(5)), x, y));
    else if (t.ground === 'bush') props.push(oneTile('prop-bush', pick(['a', 'b', 'berry'], h(6)), x, y));
    else if (t.ground === 'wheat') props.push(oneTile('prop-wheat', h(7) < 0.12 ? 'c' : h(7) < 0.56 ? 'a' : 'b', x, y));
    else if (t.ground === 'water') {
      const shore = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inMap(x + dx, y + dy) && map.tiles[y + dy][x + dx].ground !== 'water');
      if (shore && h(8) < 0.3) props.push({ ...oneTile('prop-reeds', null, x, y, 'sway'), anim: 'sway' });
      else if (!shore && h(9) < 0.14) props.push({ ...oneTile('prop-lily', h(10) < 0.4 ? 'flower' : 'pad', x, y), depth: D_DECAL + 1 });
    } else if (t.prop && !ASSETS.some((a) => a.id === `prop-${t.prop}`)) missing.push({ x, y });
  }
  // The give spot: a straw mat in front of the gate.
  const decal = specOf('decal-gate');
  const g = toScreen(gate.x + 0.5, gate.y + 0.5);
  props.push({ id: decal.id, variant: null, frame: 0, x: g.x, y: g.y, depth: D_DECAL, tile: { ...gate } });
  return { props, missing };
}

export function planScenery(map: FarmMap): SceneryPlan {
  const { props, missing } = planProps(map);
  return { ground: planGround(map), props, missing };
}

/** Every asset the plan can use (what the game must load). */
export const SCENERY_ASSETS: readonly string[] = ASSETS.filter((a) => !a.planned && (a.group === 'ground' || a.group === 'decal' || a.group === 'prop')).map((a) => a.id);
