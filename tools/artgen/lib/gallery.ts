/**
 * Preview gallery (AG-06), ported from Żaba. Written to art/preview/index.html; open it through the dev server:
 *   npm run dev  →  http://localhost:5173/art/preview/index.html
 * Shows every generated sheet and animation at ×4 on grass, path, yard, wheat and bush colours, the whole farm as
 * drawn by the game's scenery plan with the characters on it (art/preview/farm.png, from
 * tools/artgen/farm-preview.ts), and colour-blindness simulations.
 */
import { palette } from './palette.ts';

export function buildGallery(ids: string[]): string {
  const bg = { grass: palette.colors['grass-2'], path: palette.colors['sand-1'], yard: palette.colors['yard-1'], wheat: palette.colors['wheat-1'], bush: palette.colors['grass-1'] };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Lis: asset preview gallery</title>
<style>
  body { font: 14px system-ui, sans-serif; background: #2a2238; color: #fffbf2; margin: 16px; }
  h1 { font-size: 20px; } h2 { font-size: 15px; margin: 24px 0 6px; }
  .bar { position: sticky; top: 0; background: #2a2238; padding: 8px 0; z-index: 2; display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
  .asset { background: #4b405c; border-radius: 6px; padding: 10px; margin: 10px 0; }
  .anims { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
  .anim { text-align: center; font-size: 11px; color: #dfe2e6; }
  canvas, img { image-rendering: pixelated; display: block; }
  .sheet { margin-top: 8px; background: repeating-conic-gradient(#5a4f6b 0 25%, #4b405c 0 50%) 0 0 / 16px 16px; }
  .farm { overflow: auto; max-height: 80vh; border-radius: 6px; }
  label { cursor: pointer; }
  #cvd-wrap.deut { filter: url(#deut); } #cvd-wrap.prot { filter: url(#prot); } #cvd-wrap.trit { filter: url(#trit); }
</style></head>
<body>
<svg width="0" height="0" style="position:absolute">
  <filter id="deut"><feColorMatrix type="matrix" values="0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0"/></filter>
  <filter id="prot"><feColorMatrix type="matrix" values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"/></filter>
  <filter id="trit"><feColorMatrix type="matrix" values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"/></filter>
</svg>
<h1>Lis: asset preview gallery</h1>
<div class="bar">
  Background:
  <label><input type="radio" name="bg" value="grass" checked> grass</label>
  <label><input type="radio" name="bg" value="path"> path</label>
  <label><input type="radio" name="bg" value="yard"> yard</label>
  <label><input type="radio" name="bg" value="wheat"> wheat</label>
  <label><input type="radio" name="bg" value="bush"> bush</label>
  &nbsp; Scale: <select id="scale"><option selected>4</option><option>3</option><option>6</option></select>
  &nbsp; Vision: <select id="cvd"><option value="">normal</option><option value="deut">deuteranopia</option><option value="prot">protanopia</option><option value="trit">tritanopia</option></select>
  &nbsp; <label><input type="checkbox" id="showSheets"> show full sheets</label>
</div>
<div id="cvd-wrap">
<h2>The farm with its characters, drawn from the generated art (art/preview/farm.png, ×2)</h2>
<div class="farm"><img id="farm" src="farm.png" alt="" onerror="this.parentElement.textContent='Run: node tools/artgen/farm-preview.ts'"></div>
<div id="list"></div>
</div>
<script type="module">
const IDS = ${JSON.stringify(ids)};
const BASE = '/assets/gen/';
const BG = ${JSON.stringify(bg)};
let bg = 'grass', scale = 4;
const loaded = {};
document.getElementById('farm').onload = (e) => { e.target.style.width = e.target.naturalWidth * 2 + 'px'; };
async function load(id) {
  if (loaded[id]) return loaded[id];
  const json = await (await fetch(BASE + id + '.json')).json();
  const img = new Image(); img.src = BASE + id + '.png'; await img.decode();
  return (loaded[id] = { json, img });
}
function makeAnim(a, variant, anim, facing) {
  const { json, img } = a;
  const c = document.createElement('canvas');
  c.width = json.w; c.height = json.h;
  const ctx = c.getContext('2d');
  const spec = json.anims.find((x) => x.name === anim);
  const row = json.rowIndex[(variant ?? '-') + '|' + anim + '|' + (facing ?? '-')];
  const start = performance.now();
  function draw(t) {
    const n = spec.frames, ms = spec.ms || 1e9;
    let f = Math.floor((t - start) / ms);
    f = spec.loop === true ? f % n : Math.min(n - 1, f % (n + 4));
    ctx.fillStyle = BG[bg]; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, f * json.w, row * json.h, json.w, json.h, 0, 0, json.w, json.h);
    // The anchor, as a 1 px mark.
    ctx.fillStyle = 'rgba(255,0,0,0.6)'; ctx.fillRect(json.anchor[0], json.anchor[1], 1, 1);
    c.style.width = json.w * scale + 'px';
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  return c;
}
async function render() {
  const list = document.getElementById('list'); list.innerHTML = '';
  for (const id of IDS) {
    let a; try { a = await load(id); } catch { continue; }
    const box = document.createElement('div'); box.className = 'asset';
    box.innerHTML = '<b>' + id + '</b>: ' + a.json.w + '×' + a.json.h + ', anchor ' + a.json.anchor.join(',') + (a.json.footprint ? ', footprint ' + a.json.footprint.join('×') : '') + ', source: ' + a.json.source;
    const anims = document.createElement('div'); anims.className = 'anims';
    for (const variant of a.json.variants ?? [null]) for (const s of a.json.anims) for (const facing of (s.facings.length ? s.facings : [null])) {
      const cell = document.createElement('div'); cell.className = 'anim';
      cell.append(makeAnim(a, variant, s.name, facing));
      cell.append((variant ? variant + ' ' : '') + s.name + (facing ? ' ' + facing : ''));
      anims.append(cell);
    }
    box.append(anims);
    if (document.getElementById('showSheets').checked) {
      const sc = document.createElement('canvas'); sc.className = 'sheet';
      sc.width = a.img.width; sc.height = a.img.height; sc.getContext('2d').drawImage(a.img, 0, 0);
      sc.style.width = a.img.width * 3 + 'px'; box.append(sc);
    }
    list.append(box);
  }
}
document.querySelectorAll('input[name=bg]').forEach((r) => r.onchange = () => { bg = r.value; });
document.getElementById('scale').onchange = (e) => { scale = +e.target.value; };
document.getElementById('cvd').onchange = (e) => { document.getElementById('cvd-wrap').className = e.target.value; };
document.getElementById('showSheets').onchange = render;
render();
</script>
</body></html>
`;
}
