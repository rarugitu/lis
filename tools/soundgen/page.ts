/** Builds art/preview/sounds.html: the sound preview page (task T13, from Żaba). It drives the real engine. */
import { MUSIC_IDS, SFX_IDS } from '../../src/audio/ids.ts';

export interface PageInfo { genMs: number; sfxSeconds: Record<string, number>; musicSeconds: Record<string, number> }

const GROUPS: [string, (id: string) => boolean][] = [
  ['Fox', (id) => /^sfx-(pounce|land|shake|step)/.test(id)],
  ['Hens', (id) => /^sfx-(cluck|alert|flutter|rustle)/.test(id)],
  ['Sack', (id) => /^sfx-(catch|sack-|release)/.test(id)],
  ['Farmer, count and rewards', (id) => /^sfx-(task|give|count|exactly|too-|egg|golden|sparkle|evening|day)/.test(id)],
  ['Menus (T15)', (id) => id.startsWith('ui-')],
];

export function buildPage(info: PageInfo): string {
  const grouped = new Set<string>();
  const sfxRows = GROUPS.map(([name, test]) => {
    const ids = SFX_IDS.filter(test);
    ids.forEach((id) => grouped.add(id));
    return `<h3>${name}</h3><div class="grid">${ids.map((id) => `
      <div class="snd"><button data-sfx="${id}">▶ ${id}</button>
        <small>${info.sfxSeconds[id].toFixed(2)} s</small>
        <audio controls preload="none" src="sounds/${id}.wav"></audio></div>`).join('')}</div>`;
  }).join('');
  const missing = SFX_IDS.filter((id) => !grouped.has(id));
  if (missing.length) throw new Error(`Preview page groups miss: ${missing.join(', ')}`);
  const musicRows = MUSIC_IDS.map((id) => `
      <div class="snd"><button data-music="${id}">▶ ${id}</button>
        <small>${info.musicSeconds[id].toFixed(1)} s loop</small>
        <audio controls preload="none" src="sounds/${id}.wav"></audio></div>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Lis: sound preview</title>
<style>
  body { font: 14px/1.4 system-ui, sans-serif; background: #f6f0e2; color: #3a2d1e; margin: 24px; }
  h1 { margin: 0 0 4px; } h2 { margin-top: 28px; border-bottom: 2px solid #d9b98a; }
  .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; background: #efe0c4; padding: 10px; border-radius: 8px; position: sticky; top: 0; z-index: 1; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 8px; }
  .snd { background: #fffdf7; border-radius: 6px; padding: 6px 8px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .snd audio { height: 28px; width: 100%; }
  button { font: inherit; padding: 4px 10px; border-radius: 6px; border: 1px solid #b5895a; background: #fff; cursor: pointer; }
  button:hover { background: #fbeed6; } small { color: #7a6650; }
  #state.off { color: #b0502a; font-weight: bold; } #state.on { color: #3c8a2e; font-weight: bold; }
  progress { width: 160px; }
</style></head><body>
<h1>Lis: sound preview</h1>
<p>Every sound is synthesized by <code>src/audio</code> (CC0, no recordings). Buttons use the real in-game engine (with
the limiter and reverb); the players below each button are the offline WAV renders (<code>npm run sounds:preview</code>).
Node generation time for everything: <b>${info.genMs.toFixed(0)} ms</b>. Browser generation time: <b id="gen">…</b></p>
<div class="bar">
  <progress id="prog" max="1" value="0"></progress>
  <span>Sound: <span id="state" class="off">off: click anywhere</span></span>
  <label>Music <input id="music" type="range" min="0" max="1" step="0.05" value="0.5"></label>
  <label>Effects <input id="sfx" type="range" min="0" max="1" step="0.05" value="0.8"></label>
  <label><input id="paused" type="checkbox"> paused</label>
  <label><input id="hidden" type="checkbox"> hidden</label>
  <button data-music="">■ stop music</button>
</div>
<h2>Music</h2>
<p>Switching tracks crossfades (1.5 s). In the game the farm theme and its variation take turns task by task; the
evening theme plays while the day's eggs are counted.</p>
<div class="grid">${musicRows}</div>
<h2>Scenes (engine API, as the game plays them)</h2>
<div class="grid"><div class="snd">
  <button data-scene="exact">a delivery of 4, exactly</button>
  <button data-scene="many">5 for 4: too many</button>
  <button data-scene="few">3 for 4: too few</button>
  <button data-scene="count12">count to 12</button>
  <button data-scene="evening">evening: 5 eggs</button>
</div><div class="snd">
  <button data-scene="grass">running on grass</button>
  <button data-scene="path">running on the path</button>
  <button data-scene="hunt">pounce, catch</button>
  <button data-scene="flood">voice cap: 30 clucks</button>
</div></div>
<h2>Sound effects</h2>
${sfxRows}
<script type="module">
  import { AudioEngine } from '/src/audio/engine.ts';
  const engine = new AudioEngine();
  window.engine = engine;
  const $ = (id) => document.getElementById(id);
  const t0 = performance.now();
  engine.init((p) => { $('prog').value = p; }).then(() => {
    $('gen').textContent = engine.genMs.toFixed(0) + ' ms (init ' + (performance.now() - t0).toFixed(0) + ' ms)';
    refresh();
  });
  const refresh = () => {
    $('state').textContent = engine.running ? 'on' : 'off: click anywhere';
    $('state').className = engine.running ? 'on' : 'off';
  };
  setInterval(refresh, 300);
  const settings = () => engine.setSettings({ music: +$('music').value, sfx: +$('sfx').value, voice: 1 });
  for (const id of ['music', 'sfx']) $(id).addEventListener('input', settings);
  $('paused').addEventListener('change', (e) => engine.setPaused(e.target.checked));
  $('hidden').addEventListener('change', (e) => engine.setHidden(e.target.checked));
  const seq = (steps) => { let t = 0; for (const [dt, f] of steps) { t += dt; setTimeout(f, t); } };
  const play = (id, o) => () => engine.play(id, o);
  const count = (n, step = 600) => Array.from({ length: n }, (_, i) => [i ? step : 400, play('sfx-count-' + (i + 1))]);
  const scenes = {
    exact: () => seq([[0, play('sfx-give')], ...count(4), [700, play('sfx-exactly')], [1600, play('sfx-golden-egg')]]),
    many: () => seq([[0, play('sfx-give')], ...count(5), [700, play('sfx-too-many')], [1800, play('sfx-sack-back')]]),
    few: () => seq([[0, play('sfx-give')], ...count(3), [700, play('sfx-too-few')], [1800, play('sfx-sack-back')]]),
    count12: () => seq(count(12)),
    evening: () => { engine.setMusic('mus-evening', 2500); seq([...[1, 2, 3, 4, 5].map((n) => [900, () => { engine.play('sfx-count-' + n, { volume: 0.9 }); if (n === 2) engine.play('sfx-sparkle'); }]), [1400, play('sfx-evening-total')]]); },
    grass: () => seq(Array.from({ length: 15 }, (_, i) => [200, play('sfx-step-grass', { pan: i % 2 ? 0.08 : -0.08 })])),
    path: () => seq(Array.from({ length: 15 }, (_, i) => [200, play('sfx-step-path', { pan: i % 2 ? 0.08 : -0.08 })])),
    hunt: () => seq([[0, play('sfx-alert', { pan: 0.4 })], [500, play('sfx-flutter', { pan: 0.5 })], [700, play('sfx-pounce')], [500, play('sfx-land')], [10, play('sfx-catch', { pan: 0.2 })]]),
    flood: () => seq(Array.from({ length: 30 }, (_, i) => [40, play('sfx-cluck', { pan: Math.sin(i) })])),
  };
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    await engine.resume();
    refresh();
    if (!b) return;
    const d = b.dataset;
    if (d.sfx) engine.play(d.sfx);
    if (d.music !== undefined) engine.setMusic(d.music || null);
    if (d.scene) scenes[d.scene]();
  });
</script>
</body></html>
`;
}
