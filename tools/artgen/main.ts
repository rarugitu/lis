/**
 * Lis art generator (PRD Appendix B), ported from Żaba.
 *
 *   npm run assets          regenerate every asset into public/assets/gen (+ templates, preview gallery)
 *   npm run assets:check    regenerate in memory, validate, and fail if files on disk differ (determinism)
 *   node tools/artgen/main.ts --only=prop-house,prop-coop   just these assets (no gallery)
 *
 * Steps: draw every frame of every asset (tools/artgen/assets/*), assemble sheets (AT-07), apply artist overrides
 * from art/override (AG-07), validate everything against src/assets/spec.ts (AG-05), write JSON, export artist
 * templates (AG-08) and the preview gallery (AG-06), plus the font and the app icons (T12). Assets marked `planned`
 * only get a template.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS, sheetRows, sheetSize, type AssetSpec } from '../../src/assets/spec.ts';
import { Pix } from './lib/pixel.ts';
import { PALETTE_PATH, decodePNG, encodePNG, encodeRGBA, offPalette, rgba } from './lib/palette.ts';
import type { FrameResult, GeneratorModule } from './lib/types.ts';
import { modules } from './assets/index.ts';
import { buildGallery } from './lib/gallery.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OVERRIDE = join(ROOT, 'art/override');
const CHECK = process.argv.includes('--check');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');

interface Output { path: string; bytes: Buffer }
const outputs: Output[] = [];
const errors: string[] = [];
const warnings: string[] = [];

function emit(path: string, bytes: Buffer | string) {
  outputs.push({ path, bytes: typeof bytes === 'string' ? Buffer.from(bytes) : bytes });
}

const allGenerators: GeneratorModule['generators'] = {};
const allExtras: NonNullable<GeneratorModule['extras']> = {};
for (const m of modules) {
  Object.assign(allExtras, m.extras ?? {});
  for (const [id, fn] of Object.entries(m.generators)) {
    if (allGenerators[id]) errors.push(`Two generators for "${id}"`);
    allGenerators[id] = fn;
  }
}

/** Sprites keep a transparent 1 px border so nothing is clipped; ground tiles fill their diamond (AG-05). */
function needsBorder(spec: AssetSpec): boolean {
  if (spec.tile || spec.group === 'shadow') return false;
  if (spec.group === 'ui' && ['ui-panel', 'ui-focus', 'ui-board', 'ui-sack', 'ui-key'].includes(spec.id)) return false;
  return spec.w >= 8 && spec.h >= 8;
}

function buildAsset(spec: AssetSpec): { sheet: Pix; json: Record<string, unknown> } | null {
  const gen = allGenerators[spec.id];
  if (!gen) {
    errors.push(`No generator for asset "${spec.id}"`);
    return null;
  }
  const size = sheetSize(spec);
  const sheet = new Pix(size.w, size.h);
  const points: Record<string, Record<string, [number, number]>[]> = {};
  const rowIndex: Record<string, number> = {};
  for (const r of sheetRows(spec)) {
    rowIndex[`${r.variant ?? '-'}|${r.anim.name}|${r.facing ?? '-'}`] = r.row;
    for (let f = 0; f < r.anim.frames; f++) {
      let res: FrameResult;
      const where = `${spec.id} [${r.variant ?? '-'}|${r.anim.name}|${r.facing ?? '-'}|${f}]`;
      try {
        const out = gen({ spec, variant: r.variant, anim: r.anim.name, facing: r.facing, frame: f, frames: r.anim.frames });
        res = out instanceof Pix ? { pix: out } : out;
      } catch (e) {
        errors.push(`${where}: ${(e as Error).message}`);
        continue;
      }
      if (res.pix.w !== spec.w || res.pix.h !== spec.h) {
        errors.push(`${where}: frame is ${res.pix.w}×${res.pix.h}, template says ${spec.w}×${spec.h}`);
        continue;
      }
      for (const c of res.pix.data) if (c !== null) { try { rgba(c); } catch (e) { errors.push(`${where}: ${(e as Error).message}`); break; } }
      if (needsBorder(spec)) {
        let touching = false;
        for (let x = 0; x < spec.w; x++) if (res.pix.get(x, 0) !== null || res.pix.get(x, spec.h - 1) !== null) touching = true;
        for (let y = 0; y < spec.h; y++) if (res.pix.get(0, y) !== null || res.pix.get(spec.w - 1, y) !== null) touching = true;
        if (touching) errors.push(`${where}: drawing touches the frame edge (may be clipped)`);
      }
      if (res.pix.bounds() === null) errors.push(`${where}: frame is empty`);
      if (spec.points) {
        for (const pt of spec.points) {
          const v = res.points?.[pt];
          if (!v) { errors.push(`${where}: missing attachment point "${pt}"`); continue; }
          if (v[0] < 0 || v[1] < 0 || v[0] >= spec.w || v[1] >= spec.h) errors.push(`${where}: point "${pt}" outside the frame`);
        }
        const key = `${r.anim.name}:${r.facing ?? '-'}`;
        if (r.variant === (spec.variants?.[0] ?? null)) (points[key] ??= [])[f] = res.points ?? {};
      }
      sheet.blit(res.pix, f * spec.w, r.row * spec.h);
    }
  }
  const json = {
    id: spec.id,
    w: spec.w, h: spec.h, anchor: spec.anchor,
    cols: size.cols, rows: size.rows,
    sheet: { w: size.w, h: size.h },
    anims: spec.anims, variants: spec.variants ?? null, footprint: spec.footprint ?? null, hitbox: spec.hitbox ?? null,
    rowIndex,
    points: spec.points ? points : null,
    license: 'CC0-1.0',
    source: 'generated',
  };
  return { sheet, json };
}

/** Validate a sheet PNG against the template: size and palette (AG-05, AG-07). */
function checkSheet(spec: AssetSpec, buf: Buffer): string[] {
  const img = decodePNG(buf);
  const size = sheetSize(spec);
  const problems: string[] = [];
  if (img.w !== size.w || img.h !== size.h) problems.push(`size ${img.w}×${img.h}, expected ${size.w}×${size.h}`);
  return [...problems, ...offPalette(img.data, img.w)];
}

/** Artist template: frame grid, anchors, footprint corners, palette strip (AG-08). */
function buildTemplate(spec: AssetSpec, paletteNames: string[]): { png: Buffer; legend: string } {
  const size = sheetSize(spec);
  const stripH = 6;
  const w = Math.max(size.w, paletteNames.length * 4);
  const h = size.h + stripH;
  const data = new Uint8Array(w * h * 4);
  const put = (x: number, y: number, c: [number, number, number, number]) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    data.set(c, (y * w + x) * 4);
  };
  const [fw, fd] = spec.footprint ?? [1, 1];
  for (let r = 0; r < size.rows; r++) for (let c = 0; c < size.cols; c++) {
    const x0 = c * spec.w, y0 = r * spec.h;
    for (let i = 0; i < spec.w; i++) put(x0 + i, y0, [200, 200, 200, 90]);
    for (let j = 0; j < spec.h; j++) put(x0, y0 + j, [200, 200, 200, 90]);
    const [ax, ay] = spec.anchor;
    if (spec.group === 'prop' || spec.group === 'ground' || spec.group === 'decal') {
      // The ground footprint's diamond outline (2:1), centred on the anchor.
      const cx = ax - (fw - fd) * 8, cy = ay - (fw + fd) * 4; // the N corner
      const edge = (gx: number, gy: number) => put(Math.floor(x0 + cx + (gx - gy) * 16), Math.floor(y0 + cy + (gx + gy) * 8), [0, 160, 255, 160]);
      for (let t = 0; t <= 64; t++) {
        const k = t / 64;
        edge(k * fw, 0); edge(k * fw, fd); edge(0, k * fd); edge(fw, k * fd);
      }
    }
    put(x0 + ax, y0 + ay, [255, 0, 0, 255]);
  }
  paletteNames.forEach((n, i) => {
    const v = rgba(n);
    for (let x = 0; x < 4; x++) for (let y = 0; y < stripH - 1; y++) put(i * 4 + x, size.h + 1 + y, v);
  });
  const legend = [
    `Template for "${spec.id}"${spec.planned ? ` (to be drawn in ${spec.planned})` : ''}: frames ${spec.w}×${spec.h}, anchor (${spec.anchor[0]}, ${spec.anchor[1]}) in red.`,
    spec.footprint || spec.group === 'prop' ? `Ground footprint ${fw}×${fd} tiles, outlined in blue; the anchor is its centre.` : '',
    `Sheet ${size.w}×${size.h}: ${size.cols} columns (frames) × ${size.rows} rows. Use only palette colours (strip at the bottom, see art/palette.json).`,
    `Keep a transparent 1 px border in every frame unless the asset is a ground tile. Save the finished sheet WITHOUT the grid as art/override/${spec.id}.png.`,
    spec.points ? `Attachment points (${spec.points.join(', ')}) are stored per frame in the JSON.` : '',
    'Rows:',
    ...sheetRows(spec).map((r) => `  row ${r.row}: ${r.variant ? `variant ${r.variant}, ` : ''}${r.anim.name}${r.facing ? ` facing ${r.facing}` : ''}: ${r.anim.frames} frame(s), ${r.anim.ms} ms, ${r.anim.loop === true ? 'loops' : r.anim.loop === 'hold' ? 'holds the last frame' : 'plays once'}`),
  ].filter(Boolean).join('\n');
  return { png: encodeRGBA(w, h, data), legend };
}

// ---------- Run ----------
const paletteNames = Object.keys(JSON.parse(readFileSync(PALETTE_PATH, 'utf8')).colors);
const specs = ASSETS.filter((s) => !ONLY || ONLY.includes(s.id));
const index: { id: string; group: string; source: string }[] = [];
for (const spec of specs) {
  const t = buildTemplate(spec, paletteNames);
  emit(`art/templates/${spec.id}-template.png`, t.png);
  emit(`art/templates/${spec.id}-template.txt`, t.legend + '\n');
  if (spec.planned) continue;
  const built = buildAsset(spec);
  if (!built) continue;
  const overridePath = join(OVERRIDE, `${spec.id}.png`);
  let png = encodePNG(built.sheet);
  if (existsSync(overridePath)) {
    const buf = readFileSync(overridePath);
    const problems = checkSheet(spec, buf);
    if (problems.length) errors.push(`Override art/override/${spec.id}.png rejected: ${problems.join('; ')}`);
    else { png = buf; built.json.source = 'override'; }
  }
  const problems = checkSheet(spec, png);
  if (problems.length) errors.push(`${spec.id}.png: ${problems.join('; ')}`);
  emit(`public/assets/gen/${spec.id}.png`, png);
  emit(`public/assets/gen/${spec.id}.json`, JSON.stringify(built.json, null, 1));
  index.push({ id: spec.id, group: spec.group, source: String(built.json.source) });
}

if (!ONLY) {
  // The font and the app icons (T12): not sheets, but checked for palette colours and determinism all the same.
  for (const [name, fn] of Object.entries(allExtras)) {
    try {
      for (const f of fn()) {
        if (f.png) {
          const png = encodePNG(f.png);
          const problems = offPalette(decodePNG(png).data, f.png.w);
          if (problems.length) errors.push(`${f.path}: ${problems.join('; ')}`);
          emit(f.path, png);
        }
        if (f.bytes) emit(f.path, f.bytes);
        if (f.json !== undefined) emit(f.path.replace(/\.png$/, '.json'), JSON.stringify(f.json, null, 1));
      }
    } catch (e) {
      errors.push(`extra "${name}": ${(e as Error).message}`);
    }
  }
  emit('public/assets/gen/index.json', JSON.stringify({ assets: index }, null, 1));
  emit('art/preview/index.html', buildGallery(index.map((a) => a.id)));
}

for (const id of Object.keys(allGenerators)) {
  const spec = ASSETS.find((a) => a.id === id);
  if (!spec) warnings.push(`Generator "${id}" has no template in spec.ts`);
  else if (spec.planned) warnings.push(`Generator "${id}" exists but the template is still marked planned`);
}

if (CHECK) {
  const differ = outputs.filter((o) => {
    const p = join(ROOT, o.path);
    return !existsSync(p) || !readFileSync(p).equals(o.bytes);
  });
  for (const d of differ) errors.push(`Not up to date or not deterministic: ${d.path} (run npm run assets)`);
} else {
  for (const o of outputs) {
    const p = join(ROOT, o.path);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, o.bytes);
  }
}

for (const w of warnings) console.warn('warning:', w);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const e of errors.slice(0, 60)) console.error(' -', e);
  if (errors.length > 60) console.error(` … and ${errors.length - 60} more`);
  process.exit(1);
}
// The whole farm drawn from the new sheets, for the gallery (art/preview/farm.png).
if (!CHECK && !ONLY) await import('./farm-preview.ts');
const overrides = existsSync(OVERRIDE) ? readdirSync(OVERRIDE).filter((f) => f.endsWith('.png')).length : 0;
console.log(`${CHECK ? 'Checked' : 'Generated'} ${index.length} assets (${specs.length - index.length} planned, templates only), ${outputs.length} files${overrides ? `, overrides: ${overrides}` : ''}.`);
