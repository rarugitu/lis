/**
 * First-download check (PRD §7 "PWA and offline", task T16), run by `npm run build` after Vite.
 *
 * - Everything in dist/ that a player needs is in the service worker's precache list (dist/sw.js), so the game plays
 *   offline after one visit. Only sw.js itself (and the manifest's screenshots, which only install dialogs show) may
 *   stay out.
 * - The first visit downloads the page plus that list plus sw.js: it must stay at most 10 MB. Sizes are counted
 *   uncompressed, the worst case; GitHub Pages sends the script and the JSON compressed, so the real transfer is
 *   smaller.
 *
 *   node tools/check-size.ts            check dist/ (fails with a non-zero exit code)
 *   node tools/check-size.ts --json     print the numbers as JSON
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** PRD §7: first download at most 10 MB. */
export const FIRST_DOWNLOAD_LIMIT = 10_000_000;
/** dist/ files that are fine outside the precache list. */
const NOT_PRECACHED = [/^sw\.js$/, /^screenshots\//];

export interface SizeReport {
  /** Bytes the first visit downloads: the precache list plus sw.js. */
  total: number;
  /** The same by kind: script, art, voice, icons, other. */
  groups: Record<string, number>;
  precached: number;
  /** dist/ files that the service worker would not store (should be empty). */
  missing: string[];
  /** Precache entries with no file in dist/ (should be empty). */
  dangling: string[];
}

function files(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name), root) : [relative(root, join(dir, d.name)).split('\\').join('/')]));
}

const groupOf = (url: string) =>
  url.endsWith('.js') ? 'script' : url.startsWith('assets/gen/') ? 'art' : url.startsWith('assets/voice/') ? 'voice' : url.startsWith('icons/') ? 'icons' : 'other';

/** The precache list the build injected into sw.js. */
export function precacheList(swSource: string): string[] {
  return [...swSource.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1]);
}

export function measure(dist: string): SizeReport {
  const all = files(dist);
  const list = precacheList(readFileSync(join(dist, 'sw.js'), 'utf8'));
  const inList = new Set(list);
  const size = (f: string) => statSync(join(dist, f)).size;
  const groups: Record<string, number> = {};
  let total = size('sw.js');
  groups.script = total;
  const dangling: string[] = [];
  for (const url of list) {
    if (!all.includes(url)) { dangling.push(url); continue; }
    const g = groupOf(url);
    groups[g] = (groups[g] ?? 0) + size(url);
    total += size(url);
  }
  const missing = all.filter((f) => !inList.has(f) && !NOT_PRECACHED.some((re) => re.test(f)));
  return { total, groups, precached: list.length, missing, dangling };
}

const mb = (n: number) => `${(n / 1_000_000).toFixed(2)} MB`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  const r = measure(dist);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    const parts = Object.entries(r.groups).sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${mb(n)}`).join(', ');
    console.log(`first download: ${mb(r.total)} of ${mb(FIRST_DOWNLOAD_LIMIT)} (${r.precached} files precached; ${parts})`);
  }
  let ok = true;
  if (r.total > FIRST_DOWNLOAD_LIMIT) { console.error(`first download ${mb(r.total)} is over the ${mb(FIRST_DOWNLOAD_LIMIT)} limit (PRD §7)`); ok = false; }
  if (r.missing.length) { console.error(`not precached, so missing offline (vite.config.ts globPatterns): ${r.missing.join(', ')}`); ok = false; }
  if (r.dangling.length) { console.error(`precached but not built: ${r.dangling.join(', ')}`); ok = false; }
  if (!ok) process.exit(1);
}
