/**
 * The art generator (PRD Appendix B, ported from Żaba): sheets match the templates in src/assets/spec.ts, the
 * templates match the PRD appendix, every pixel is a palette colour, output is deterministic, and artist overrides
 * are validated.
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { ASSETS, DRAWN_ASSETS, sheetSize } from '../../src/assets/spec.ts';
import { offPalette } from '../../tools/artgen/lib/palette.ts';

const gen = (args: string[]) => {
  try { return { ok: true, out: execFileSync('node', ['tools/artgen/main.ts', ...args], { encoding: 'utf8', stdio: 'pipe' }) }; }
  catch (e) { const x = e as { stdout?: string; stderr?: string }; return { ok: false, out: `${x.stdout}${x.stderr}` }; }
};
const OV_DIR = 'art/override';
const OV = `${OV_DIR}/decal-gate.png`;
const ovDirExisted = existsSync(OV_DIR);

describe('art generator (Appendix B)', () => {
  beforeAll(() => { if (!existsSync('public/assets/gen/index.json')) gen([]); }, 120_000);
  afterAll(() => {
    if (existsSync(OV)) rmSync(OV);
    if (!ovDirExisted && existsSync(OV_DIR) && readdirSync(OV_DIR).length === 0) rmdirSync(OV_DIR);
    gen(['--only=decal-gate']);
  }, 60_000);

  it('every generated sheet matches its template size and uses only palette colours', () => {
    for (const spec of DRAWN_ASSETS) {
      const png = PNG.sync.read(readFileSync(`public/assets/gen/${spec.id}.png`));
      const size = sheetSize(spec);
      expect([spec.id, png.width, png.height]).toEqual([spec.id, size.w, size.h]);
      expect([spec.id, ...offPalette(new Uint8Array(png.data), png.width)]).toEqual([spec.id]);
    }
  });

  it('the PRD appendix lists every template with the same frame, anchor and footprint', () => {
    const prd = readFileSync('docs/PRD.md', 'utf8');
    const appendix = prd.slice(prd.indexOf('## Appendix B: Asset specification'), prd.indexOf('## Appendix C'));
    expect(appendix.length).toBeGreaterThan(1000);
    for (const spec of ASSETS) {
      const row = appendix.split('\n').find((l) => l.startsWith(`| \`${spec.id}\``));
      expect(row, `Appendix B has no row for ${spec.id}`).toBeDefined();
      const cells = row!.split('|').map((c) => c.trim());
      expect([spec.id, cells[2]]).toEqual([spec.id, `${spec.w}×${spec.h}`]);
      expect([spec.id, cells[3]]).toEqual([spec.id, `(${spec.anchor[0]}, ${spec.anchor[1]})`]);
      if (spec.footprint) expect(row).toContain(`${spec.footprint[0]}×${spec.footprint[1]} tiles`);
    }
  });

  it('is deterministic: regenerating changes nothing', () => {
    const r = gen(['--check']);
    expect(r.out).toContain('Checked');
    expect(r.ok).toBe(true);
  }, 120_000);

  it('uses a valid artist override instead of the generated sheet', () => {
    mkdirSync(OV_DIR, { recursive: true });
    copyFileSync('public/assets/gen/decal-gate.png', OV);
    const r = gen(['--only=decal-gate']);
    expect(r.ok).toBe(true);
    expect(JSON.parse(readFileSync('public/assets/gen/decal-gate.json', 'utf8')).source).toBe('override');
  }, 60_000);

  it('rejects an override of the wrong size', () => {
    mkdirSync(OV_DIR, { recursive: true });
    const png = new PNG({ width: 5, height: 5 });
    png.data.fill(255);
    writeFileSync(OV, PNG.sync.write(png));
    const r = gen(['--only=decal-gate']);
    expect(r.ok).toBe(false);
    expect(r.out).toContain('rejected');
  }, 60_000);

  it('rejects an override with a colour that is not in the palette', () => {
    mkdirSync(OV_DIR, { recursive: true });
    const png = PNG.sync.read(readFileSync('public/assets/gen/decal-gate.png'));
    png.data.set([1, 2, 3, 255], (8 * png.width + 16) * 4);
    writeFileSync(OV, PNG.sync.write(png));
    const r = gen(['--only=decal-gate']);
    expect(r.ok).toBe(false);
    expect(r.out).toContain('not in the palette');
  }, 60_000);
});
