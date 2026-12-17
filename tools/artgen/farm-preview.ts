/**
 * Draw the whole farm from the generated sheets, with the game's own scenery plan (src/render/scenery-plan.ts),
 * into one PNG for reviewing the art in place (AG-06). Run `npm run assets` first. The characters stand at their
 * spots and on every kind of ground, so their readability can be checked in place (T11): the farmer at his board,
 * the fox at its start, hens at the spawn spots, and a fox and hens on the path, the grass, in the wheat and
 * hiding in a bush.
 *
 *   node tools/artgen/farm-preview.ts [--out=art/preview/farm.png] [--scale=1] [--crop=x,y,w,h]
 *
 * --crop is in world pixels relative to the map's top-left corner of its bounding rectangle.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FARM_LAYOUT } from '../../src/data/farm.ts';
import { parseMap } from '../../src/sim/map.ts';
import { mapBounds } from '../../src/render/iso.ts';
import { planScenery } from '../../src/render/scenery-plan.ts';
import { frameIndex, getSpec, sheetCols, type Facing } from '../../src/assets/spec.ts';
import { toScreen } from '../../src/render/iso.ts';
import { decodePNG, encodeRGBA, palette } from './lib/palette.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const out = resolve(ROOT, arg('out') ?? 'art/preview/farm.png');
const scale = Number(arg('scale') ?? 1);

const map = parseMap(FARM_LAYOUT);
const plan = planScenery(map);
const b = mapBounds(map.cols, map.rows);
const [cx, cy, cw, ch] = (arg('crop')?.split(',').map(Number) ?? [0, 0, b.right - b.left, b.bottom - b.top]);
const W = cw, H = ch;
const img = new Float32Array(W * H * 3);
const bg = palette.colors['forest-1'];
for (let i = 0; i < W * H; i++) img.set([parseInt(bg.slice(1, 3), 16), parseInt(bg.slice(3, 5), 16), parseInt(bg.slice(5, 7), 16)], i * 3);

const sheets = new Map<string, { w: number; data: Uint8Array }>();
const sheet = (id: string) => {
  let s = sheets.get(id);
  if (!s) {
    const d = decodePNG(readFileSync(join(ROOT, 'public/assets/gen', `${id}.png`)));
    s = { w: d.w, data: d.data };
    sheets.set(id, s);
  }
  return s;
};

// Characters (T11), with their shadows, on their spots and on each kind of ground.
type Placed = { id: string; frame: number; x: number; y: number; depth: number; crop?: [number, number, number, number] };
const chars: Placed[] = [];
const put = (id: string, anim: string, facing: Facing | null, gx: number, gy: number, frame = 0, dy = 0, shadow: string | null = null) => {
  const q = toScreen(gx, gy), p = { x: Math.round(q.x), y: Math.round(q.y) };
  const s = getSpec(id);
  if (shadow) chars.push({ id: shadow, frame: frameIndex(getSpec(shadow), 'still', 0, null, getSpec(shadow).variants?.[0] ?? null), x: p.x, y: p.y, depth: gx + gy - 0.002 });
  chars.push({ id, frame: frameIndex(s, anim, frame, facing), x: p.x, y: p.y + dy, depth: gx + gy + (dy ? 0.05 : 0) });
};
const sp = map.spots;
put('farmer', 'idle', 'S', sp.farmer.x + 0.5, sp.farmer.y + 0.5, 0, 0, 'shadow-farmer');
put('fox', 'idle', 'SE', sp.start.x + 0.5, sp.start.y + 0.5, 0, 0, 'shadow-fox');
sp.henSpawns.forEach((h, i) => put('hen', i % 3 === 0 ? 'peck' : i % 3 === 1 ? 'walk' : 'idle', (['S', 'SE', 'E', 'NE', 'N'] as Facing[])[i % 5], h.x + 0.5, h.y + 0.5, 1, 0, 'shadow-hen'));
const first = (ok: (x: number, y: number) => boolean) => {
  for (let y = 2; y < map.rows - 2; y++) for (let x = 2; x < map.cols - 2; x++) if (ok(x, y)) return { x, y };
  return null;
};
const ground = (x: number, y: number) => map.tiles[y]?.[x]?.ground;
const wheat = first((x, y) => ground(x, y) === 'wheat' && ground(x + 1, y + 1) === 'wheat' && ground(x + 2, y + 2) === 'wheat');
if (wheat) { put('fox', 'run', 'E', wheat.x + 1.6, wheat.y + 1.4, 2); put('hen', 'hide', 'S', wheat.x + 2.5, wheat.y + 0.5, 0, -7); }
const bush = first((x, y) => ground(x, y) === 'bush' && ground(x, y + 1) !== 'bush' && ground(x + 1, y + 1) === 'grass');
if (bush) { put('hen', 'hide', 'SE', bush.x + 0.5, bush.y + 0.5, 1, -9); put('fox', 'idle', 'S', bush.x + 1.5, bush.y + 1.5, 0, 0, 'shadow-fox'); put('hen', 'run', 'SE', bush.x + 2.5, bush.y + 1.5, 1, 0, 'shadow-hen'); }
const path = first((x, y) => ground(x, y) === 'path' && ground(x + 1, y) === 'path' && ground(x - 1, y) === 'path');
if (path) { put('fox', 'pounce-air', 'SE', path.x + 0.5, path.y + 0.5, 0, -12); put('hen', 'flap', 'S', path.x + 1.4, path.y + 1.2, 0, 0, 'shadow-hen'); put('hen', 'sit', 'S', path.x - 0.4, path.y + 1.4, 0, 0, 'shadow-hen'); }

const items = [...plan.ground, ...plan.props, ...chars].map((it, i) => ({ it, i })).sort((a, b2) => a.it.depth - b2.it.depth || a.i - b2.i);
for (const { it } of items) {
  const spec = getSpec(it.id);
  const s = sheet(it.id);
  const cols = sheetCols(spec);
  const fx = (it.frame % cols) * spec.w, fy = Math.floor(it.frame / cols) * spec.h;
  const [x0, y0, w, h] = it.crop ?? [0, 0, spec.w, spec.h];
  const left = it.x - spec.anchor[0] - b.left - cx, top = it.y - spec.anchor[1] - b.top - cy;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const dx = left + x, dy = top + y;
    if (dx < 0 || dy < 0 || dx >= W || dy >= H) continue;
    const si = ((fy + y) * s.w + fx + x) * 4;
    const a = s.data[si + 3] / 255;
    if (!a) continue;
    const di = (dy * W + dx) * 3;
    for (let k = 0; k < 3; k++) img[di + k] = s.data[si + k] * a + img[di + k] * (1 - a);
  }
}

const OW = W * scale, OH = H * scale;
const rgba = new Uint8Array(OW * OH * 4);
for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
  const si = (Math.floor(y / scale) * W + Math.floor(x / scale)) * 3, di = (y * OW + x) * 4;
  rgba[di] = Math.round(img[si]); rgba[di + 1] = Math.round(img[si + 1]); rgba[di + 2] = Math.round(img[si + 2]); rgba[di + 3] = 255;
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, encodeRGBA(OW, OH, rgba));
console.log(`${out} (${OW}×${OH}, ${plan.ground.length} ground and ${plan.props.length} prop sprites, ${chars.length} characters${plan.missing.length ? `, ${plan.missing.length} tiles left to placeholders` : ''})`);
