# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Lis voice clip generator (task T14; PRD §6, §7 voice clips, D2, D14, D40–D44).

Run by hand on the owner's Mac with uv; it is not part of npm or CI. See README.md next to this file.

    uv run voicegen.py sample                       # listening test (§10): both engines, 3 takes each -> sample/
    uv run voicegen.py generate --engine voxcpm     # every line, both languages, 4 takes -> out/
    uv run voicegen.py preview                      # rebuild out/preview.html
    uv run voicegen.py promote                      # chosen.json -> public/assets/voice/{pl,en}/<id>.m4a + manifest

This script only needs the standard library and ffmpeg. Each engine runs in its own uv environment
(engines/*_engine.py), because their pinned dependencies clash.
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
LINES_FILE = HERE / "lines.json"
CHOSEN_FILE = HERE / "chosen.json"
PUBLIC_VOICE = REPO / "public" / "assets" / "voice"
LANGS = ("pl", "en")
ENGINES = {
    "voxcpm": {"script": HERE / "engines" / "voxcpm_engine.py", "name": "VoxCPM2", "model": "openbmb/VoxCPM2",
               "licence": "Apache-2.0", "url": "https://huggingface.co/openbmb/VoxCPM2"},
    "chatterbox": {"script": HERE / "engines" / "chatterbox_engine.py", "name": "Chatterbox Multilingual",
                   "model": "ResembleAI/chatterbox", "licence": "MIT",
                   "url": "https://github.com/resemble-ai/chatterbox"},
}

# Audio processing (D41). Loudness target as for speech on the web; true peak kept below -1.5 dBTP.
TARGET_LUFS = -16.0
TARGET_TP = -1.5
LEAD_S = 0.03     # silence kept before the voice starts: clips start almost at once (counting along, §6)
TAIL_S = 0.08     # silence kept after the voice ends
TRIM_BELOW_PEAK_DB = 40.0  # anything quieter than (peak - 40 dB) at either end counts as silence
# Engines sometimes keep "talking" after the line: a pause, then babble or noise (Chatterbox on one-word lines). Every
# line is one breath, so the take ends at the first pause this long (quieter than peak - 30 dB in 20 ms windows).
PAUSE_CUT_S = 0.4
PAUSE_BELOW_PEAK_DB = 30.0
OUT_RATE = 44100
OUT_BITRATE = "64k"
CLIP_EXT = "m4a"   # AAC in MP4: plays in Safari, Chrome and Firefox via Web Audio and <audio>
BUDGET_BYTES = 1_500_000  # T14: all clips together under 1.5 MB


# ---------------------------------------------------------------------------------------------- helpers

def load_lines() -> dict:
    return json.loads(LINES_FILE.read_text(encoding="utf-8"))


def line_map(doc: dict) -> dict[str, dict]:
    return {ln["id"]: ln for ln in doc["lines"]}


def need_ffmpeg() -> None:
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"{tool} not found. On a Mac: brew install ffmpeg. On Debian/Ubuntu: sudo apt-get install -y ffmpeg")


def ff(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *args], capture_output=True, text=True)


def ff_ok(*args: str) -> str:
    r = ff(*args)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg {' '.join(args)} failed:\n{r.stderr[-2000:]}")
    return r.stderr


def probe_duration(path: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def peak_db(path: Path) -> float:
    err = ff_ok("-i", str(path), "-af", "astats=measure_perchannel=0:measure_overall=Peak_level", "-f", "null", "-")
    m = re.findall(r"Peak level dB:\s*(-?[\d.]+|-inf)", err)
    return -math.inf if not m or m[-1] == "-inf" else float(m[-1])


def loudness(path: Path) -> tuple[float, float]:
    """Integrated loudness (LUFS) and true peak (dBTP). Short clips are padded with silence so the measurement
    always has a full window; silence is gated out of the integrated value (EBU R128)."""
    err = ff_ok("-i", str(path), "-af", f"apad=pad_dur=3,loudnorm=I={TARGET_LUFS}:TP={TARGET_TP}:print_format=json",
                "-f", "null", "-")
    js = json.loads(err[err.rindex("{"): err.rindex("}") + 1])
    return float(js["input_i"]), float(js["input_tp"])


def rel(path: Path, base: Path = HERE) -> str:
    return Path(os.path.relpath(path.resolve(), base.resolve())).as_posix()


def take_name(n: int) -> str:
    return f"{n:02d}"


# ---------------------------------------------------------------------------------------------- processing

def cut_at_pause(wav: Path) -> float:
    """Cuts `wav` (mono float, already trimmed) at the first long pause after the voice starts; returns seconds cut."""
    import array
    rate = 24000
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(wav), "-ac", "1", "-ar", str(rate), "-f", "f32le",
                          "-"], capture_output=True, check=True).stdout
    x = array.array("f", pcm)
    win = rate // 50  # 20 ms
    levels = [math.sqrt(sum(v * v for v in x[i:i + win]) / win) for i in range(0, len(x) - win + 1, win)]
    if not levels:
        return 0.0
    loud = max(levels) * 10 ** (-PAUSE_BELOW_PEAK_DB / 20)
    need = round(PAUSE_CUT_S * 50)
    started, quiet = False, 0
    for i, lv in enumerate(levels):
        if lv >= loud:
            started, quiet = True, 0
        elif started:
            quiet += 1
            if quiet >= need:
                end = (i - quiet + 1) / 50 + TAIL_S
                total = len(x) / rate
                if total - end < 0.05:
                    return 0.0
                tmp = wav.with_name(wav.stem + ".cut.wav")
                ff_ok("-i", str(wav), "-af", f"atrim=end={end:.3f}", "-c:a", "pcm_f32le", str(tmp))
                tmp.replace(wav)
                return total - end
    return 0.0


def process_take(raw: Path, force: bool = False) -> dict | None:
    """raw .raw.wav -> trimmed, loudness-normalized mono AAC .m4a next to it. Returns the take's stats."""
    stem = raw.name[: -len(".raw.wav")]
    out = raw.with_name(f"{stem}.{CLIP_EXT}")
    stats_file = raw.with_name(f"{stem}.stats.json")
    if out.exists() and stats_file.exists() and not force and out.stat().st_mtime >= raw.stat().st_mtime:
        return json.loads(stats_file.read_text(encoding="utf-8"))
    tmp = raw.with_name(f"{stem}.trim.tmp.wav")
    raw_peak = peak_db(raw)
    if raw_peak == -math.inf:
        print(f"  {rel(raw)}: silent, skipped")
        return None
    thr = max(-70.0, raw_peak - TRIM_BELOW_PEAK_DB)
    trim = (f"silenceremove=start_periods=1:start_threshold={thr:.1f}dB:start_silence={LEAD_S}:detection=peak,"
            f"areverse,silenceremove=start_periods=1:start_threshold={thr:.1f}dB:start_silence={TAIL_S}:detection=peak,"
            "areverse")
    ff_ok("-i", str(raw), "-af", trim, "-ac", "1", "-c:a", "pcm_f32le", str(tmp))
    cut_s = cut_at_pause(tmp)
    li, ltp = loudness(tmp)
    gain = min(TARGET_LUFS - li, TARGET_TP - ltp)
    chain = (f"volume={gain:.2f}dB,afade=t=in:d=0.008,areverse,afade=t=in:d=0.03,areverse,"
             f"aresample={OUT_RATE}:resampler=soxr")
    r = ff("-i", str(tmp), "-af", chain, "-ac", "1", "-c:a", "aac", "-b:a", OUT_BITRATE, "-movflags", "+faststart",
           str(out))
    if r.returncode != 0:  # ffmpeg builds without soxr
        ff_ok("-i", str(tmp), "-af", chain.replace(":resampler=soxr", ""), "-ac", "1", "-c:a", "aac",
              "-b:a", OUT_BITRATE, "-movflags", "+faststart", str(out))
    raw_s = probe_duration(raw)
    trimmed_s = probe_duration(tmp)
    tmp.unlink(missing_ok=True)
    out_li, out_tp = loudness(out)
    stats = {
        "raw_seconds": round(raw_s, 3), "seconds": round(probe_duration(out), 3),
        "trimmed_seconds": round(raw_s - trimmed_s, 3), "cut_after_pause_seconds": round(cut_s, 3),
        "raw_peak_db": round(raw_peak, 2), "raw_clipped": raw_peak > -0.1,
        "input_lufs": round(li, 1), "gain_db": round(gain, 2), "lufs": round(out_li, 1), "true_peak_db": round(out_tp, 1),
        "bytes": out.stat().st_size,
    }
    stats_file.write_text(json.dumps(stats, indent=2) + "\n", encoding="utf-8")
    return stats


def process_root(root: Path, force: bool = False) -> list[dict]:
    """Processes every raw take under root/<engine>/<lang>/<id>/ and writes root/takes.json."""
    need_ffmpeg()
    lines = line_map(load_lines())
    takes = []
    for raw in sorted(root.glob("*/*/*/*.raw.wav")):
        tag, lang, lid = raw.parent.parent.parent.name, raw.parent.parent.name, raw.parent.name
        stats = process_take(raw, force)
        if stats is None:
            continue
        stem = raw.name[: -len(".raw.wav")]
        gen_file = raw.with_name(f"{stem}.gen.json")
        gen = json.loads(gen_file.read_text(encoding="utf-8")) if gen_file.exists() else {}
        text = gen.get("text") or lines.get(lid, {}).get(lang, "")
        long_limit = 1.0 + 0.2 * len(text)
        takes.append({
            "tag": tag, "engine": gen.get("engine", tag.split("-")[0]), "lang": lang, "id": lid, "take": stem,
            "file": f"{tag}/{lang}/{lid}/{stem}.{CLIP_EXT}", "text": text, "seed": gen.get("seed"),
            "device": gen.get("device"), "gen_seconds": gen.get("gen_seconds"), "rtf": gen.get("rtf"),
            "reference": gen.get("reference"), "suspiciously_long": stats["seconds"] > long_limit, **stats,
        })
    # Keep sidecars for takes processed earlier even if their raw wav is gone (raw wavs aren't committed).
    seen = {t["file"] for t in takes}
    for stats_file in sorted(root.glob("*/*/*/*.stats.json")):
        stem = stats_file.name[: -len(".stats.json")]
        tag, lang, lid = stats_file.parent.parent.parent.name, stats_file.parent.parent.name, stats_file.parent.name
        f = f"{tag}/{lang}/{lid}/{stem}.{CLIP_EXT}"
        if f in seen or not (root / f).exists():
            continue
        gen_file = stats_file.with_name(f"{stem}.gen.json")
        gen = json.loads(gen_file.read_text(encoding="utf-8")) if gen_file.exists() else {}
        stats = json.loads(stats_file.read_text(encoding="utf-8"))
        text = gen.get("text") or lines.get(lid, {}).get(lang, "")
        takes.append({"tag": tag, "engine": gen.get("engine", tag.split("-")[0]), "lang": lang, "id": lid,
                      "take": stem, "file": f, "text": text, "seed": gen.get("seed"), "device": gen.get("device"),
                      "gen_seconds": gen.get("gen_seconds"), "rtf": gen.get("rtf"), "reference": gen.get("reference"),
                      "suspiciously_long": stats["seconds"] > 1.0 + 0.2 * len(text), **stats})
    takes.sort(key=lambda t: (t["lang"], t["id"], t["tag"], t["take"]))
    (root / "takes.json").write_text(json.dumps(takes, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return takes


# ---------------------------------------------------------------------------------------------- generation

def voice_reference(lang: str, args, root: Path) -> str | None:
    """A designed take the owner starred as 'the farmer's voice' (D42), converted to wav for the engine."""
    explicit = dict(kv.split("=", 1) for kv in (args.voice_ref or []))
    src = explicit.get(lang)
    if src is None and not args.no_voice_ref and CHOSEN_FILE.exists():
        src = json.loads(CHOSEN_FILE.read_text(encoding="utf-8")).get("voice", {}).get(lang)
    if not src:
        return None
    src_path = (HERE / src).resolve()
    raw = src_path.with_name(src_path.name.replace(f".{CLIP_EXT}", ".raw.wav"))
    if raw.exists():
        return str(raw)
    if not src_path.exists():
        sys.exit(f"voice reference for {lang} not found: {src}")
    ref_dir = root / "refs"
    ref_dir.mkdir(parents=True, exist_ok=True)
    wav = ref_dir / f"{lang}.wav"
    ff_ok("-i", str(src_path), "-ac", "1", "-ar", "48000", str(wav))
    return str(wav)


def generate(engine: str, line_ids: list[str] | None, langs: list[str], takes: int, root: Path, args) -> int:
    need_ffmpeg()
    if not shutil.which("uv"):
        sys.exit("uv not found: https://docs.astral.sh/uv/getting-started/installation/")
    doc = load_lines()
    lines = line_map(doc)
    items = []
    tags = set()
    for lang in langs:
        ref = voice_reference(lang, args, root) if engine in ENGINES else None
        tag = args.tag or (f"{engine}-voice" if ref else engine)
        tags.add(tag)
        ids = line_ids if line_ids is not None else list(lines)
        if isinstance(ids, dict):
            ids = ids.get(lang, [])
        for lid in ids:
            if lid not in lines:
                sys.exit(f"unknown line id: {lid}")
            for k in range(1, takes + 1):
                items.append({
                    "lang": lang, "id": lid, "text": lines[lid][lang],
                    "description": doc["voice"]["description"][lang], "reference": ref,
                    "seed": args.seed + k,
                    "out": str((root / tag / lang / lid / f"{take_name(k)}.raw.wav").resolve()),
                })
    if args.force:
        for it in items:
            raw = Path(it["out"])
            stem = raw.name[: -len(".raw.wav")]
            for f in (raw, *(raw.with_name(f"{stem}.{x}") for x in (CLIP_EXT, "stats.json", "gen.json"))):
                f.unlink(missing_ok=True)
    params = dict(kv.split("=", 1) for kv in (args.param or []))
    jobs = root / "jobs"
    jobs.mkdir(parents=True, exist_ok=True)
    job = jobs / f"{engine}-{dt.datetime.now():%Y%m%d-%H%M%S}.json"
    job.write_text(json.dumps({"device": args.device, "params": params, "items": items}, ensure_ascii=False,
                              indent=1), encoding="utf-8")
    todo = sum(not Path(it["out"]).exists() for it in items)
    print(f"{ENGINES[engine]['name']}: {len(items)} takes ({todo} to generate) -> {rel(root)}/{'|'.join(sorted(tags))}")
    rc = 0
    if todo:
        rc = subprocess.run(["uv", "run", "--script", str(ENGINES[engine]["script"]), str(job)], cwd=HERE).returncode
        if rc:
            print(f"{engine}: worker exited with code {rc}; processing whatever it finished")
    process_root(root)
    write_preview(root)
    return rc


# ---------------------------------------------------------------------------------------------- preview

PREVIEW_TEMPLATE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lis voice takes: __TITLE__</title>
<style>
  :root { color-scheme: light dark; --line: #8884; --pick: #2a7; --voice: #d90; }
  body { font: 15px/1.4 system-ui, sans-serif; margin: 0 1.2rem 4rem; }
  header { position: sticky; top: 0; background: Canvas; padding: .6rem 0; border-bottom: 1px solid var(--line); z-index: 1; }
  header button, header label { margin-right: .4rem; }
  h1 { font-size: 1.2rem; margin: .2rem 0 .4rem; }
  table { border-collapse: collapse; width: 100%; margin-top: .8rem; }
  th, td { border-bottom: 1px solid var(--line); padding: .45rem .4rem; vertical-align: top; text-align: left; }
  th.line { width: 13rem; }
  .text { font-size: 1.1rem; font-weight: 600; }
  .id { font-family: ui-monospace, monospace; opacity: .7; font-size: .85rem; }
  .takes { display: flex; flex-wrap: wrap; gap: .4rem; }
  .take { border: 2px solid var(--line); border-radius: .5rem; padding: .3rem .45rem; min-width: 8.5rem; }
  .take.picked { border-color: var(--pick); background: color-mix(in srgb, var(--pick) 14%, transparent); }
  .take.voice { box-shadow: 0 0 0 3px var(--voice); }
  .take button.play { font-size: 1.1rem; width: 2.4rem; }
  .meta { font-size: .78rem; opacity: .75; }
  .warn { color: #c33; font-weight: 600; }
  .tag { font-size: .8rem; font-weight: 600; }
  .status { margin-left: .6rem; font-size: .9rem; }
  .missing { opacity: .5; font-style: italic; }
  kbd { font: .8rem ui-monospace, monospace; border: 1px solid var(--line); padding: 0 .25rem; border-radius: .2rem; }
</style>
</head>
<body>
<header>
  <h1>Lis voice takes: __TITLE__</h1>
  <label>Language <select id="lang"></select></label>
  <label><input type="checkbox" id="onlyOpen"> only lines without a pick</label>
  <button id="download">Download chosen.json</button>
  <label>Load chosen.json <input type="file" id="load" accept=".json,application/json"></label>
  <button id="clear">Clear picks</button>
  <span class="status" id="status"></span>
  <div class="meta">Click ▶ to listen, <b>Pick</b> to choose the take for the game, ★ to mark a take as the
  farmer's voice for that language (the engine then reuses it for every line, see README). Picks are kept in this
  browser; download <kbd>chosen.json</kbd> and save it as <kbd>tools/voicegen/chosen.json</kbd>.</div>
</header>
<table><thead><tr><th class="line">Line</th><th>Takes</th></tr></thead><tbody id="rows"></tbody></table>
<script>
const ROOT = __ROOT__;          // this page's folder, relative to tools/voicegen
const LINES = __LINES__;
const TAKES = __TAKES__;
const KEY = "lis-voicegen-chosen";
let chosen = JSON.parse(localStorage.getItem(KEY) || "null") || {};
chosen.picks ??= {}; chosen.voice ??= {};
for (const l of ["pl", "en"]) chosen.picks[l] ??= {};
const save = () => { localStorage.setItem(KEY, JSON.stringify(chosen)); status(); };
const pathOf = t => ROOT + "/" + t.file;  // how chosen.json names a take; the page itself plays t.file
const langs = ["pl", "en"].filter(l => TAKES.some(t => t.lang === l));
const sel = document.getElementById("lang");
for (const l of (langs.length ? langs : ["pl", "en"])) sel.add(new Option(l === "pl" ? "Polski" : "English", l));
let current = null;
function play(t) {
  if (current) { current.pause(); current.currentTime = 0; }
  current = new Audio(t.file); current.play();
}
function status() {
  const l = sel.value, ids = LINES.map(x => x.id);
  const done = ids.filter(id => chosen.picks[l]?.[id]).length;
  document.getElementById("status").textContent =
    `${l}: ${done}/${ids.length} picked` + (chosen.voice[l] ? ` · voice ★ ${chosen.voice[l]}` : "");
}
function render() {
  const l = sel.value, tb = document.getElementById("rows"); tb.innerHTML = "";
  for (const line of LINES) {
    if (document.getElementById("onlyOpen").checked && chosen.picks[l]?.[line.id]) continue;
    const takes = TAKES.filter(t => t.lang === l && t.id === line.id);
    const tr = tb.insertRow();
    const c1 = tr.insertCell();
    c1.innerHTML = `<div class="text"></div><div class="id"></div>`;
    c1.querySelector(".text").textContent = line[l];
    c1.querySelector(".id").textContent = line.id;
    if (takes.length) {
      const all = document.createElement("button"); all.textContent = "▶ all"; c1.append(all);
      all.onclick = async () => { for (const t of takes) { await new Promise(r => { play(t); current.onended = r; current.onerror = r; }); await new Promise(r => setTimeout(r, 350)); } };
    }
    const c2 = tr.insertCell(); const box = document.createElement("div"); box.className = "takes"; c2.append(box);
    if (!takes.length) { box.innerHTML = `<span class="missing">no takes yet</span>`; continue; }
    let lastTag = null;
    for (const t of takes) {
      if (t.tag !== lastTag) { const s = document.createElement("div"); s.className = "tag"; s.style.flexBasis = "100%"; s.textContent = t.tag; box.append(s); lastTag = t.tag; }
      const p = pathOf(t), d = document.createElement("div");
      d.className = "take" + (chosen.picks[l][line.id] === p ? " picked" : "") + (chosen.voice[l] === p ? " voice" : "");
      const warn = [t.raw_clipped ? "clipped" : "", t.suspiciously_long ? "long?" : ""].filter(Boolean).join(", ");
      d.innerHTML = `<button class="play" title="Play">▶</button> <button class="pick">Pick</button> <button class="star" title="Use as the farmer's voice">★</button>
        <div class="meta">#${t.take} · ${t.seconds.toFixed(2)} s · ${Math.round(t.bytes / 1024)} kB${warn ? ` · <span class="warn">${warn}</span>` : ""}</div>`;
      d.querySelector(".play").onclick = () => play(t);
      d.querySelector(".pick").onclick = () => { chosen.picks[l][line.id] = chosen.picks[l][line.id] === p ? undefined : p; save(); render(); };
      d.querySelector(".star").onclick = () => { chosen.voice[l] = chosen.voice[l] === p ? undefined : p; save(); render(); };
      d.title = `seed ${t.seed} · gen ${t.gen_seconds ?? "?"} s on ${t.device ?? "?"} · ${t.input_lufs} LUFS in → ${t.lufs} LUFS out, gain ${t.gain_db} dB · trimmed ${t.trimmed_seconds} s`;
      box.append(d);
    }
  }
  status();
}
sel.onchange = render; document.getElementById("onlyOpen").onchange = render;
document.getElementById("download").onclick = () => {
  const out = { _comment: "Owner's picks from the voicegen preview page (T14). Paths are relative to tools/voicegen.", voice: chosen.voice, picks: chosen.picks };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2) + "\n"], { type: "application/json" }));
  a.download = "chosen.json"; a.click();
};
document.getElementById("load").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const j = JSON.parse(await f.text());
  chosen = { voice: j.voice || {}, picks: Object.assign({ pl: {}, en: {} }, j.picks || {}) }; save(); render();
};
document.getElementById("clear").onclick = () => { if (confirm("Clear every pick in this browser?")) { chosen = { voice: {}, picks: { pl: {}, en: {} } }; save(); render(); } };
render();
</script>
</body>
</html>
"""


def write_preview(root: Path) -> Path:
    takes_file = root / "takes.json"
    takes = json.loads(takes_file.read_text(encoding="utf-8")) if takes_file.exists() else []
    lines = load_lines()["lines"]
    present = {t["id"] for t in takes}
    if root.resolve() != (HERE / "out").resolve():  # sample pages list only the lines they have
        lines = [ln for ln in lines if ln["id"] in present]
    page = (PREVIEW_TEMPLATE
            .replace("__TITLE__", html.escape(rel(root)))
            .replace("__ROOT__", json.dumps(rel(root)))
            .replace("__LINES__", json.dumps([{k: ln[k] for k in ("id", "pl", "en")} for ln in lines],
                                             ensure_ascii=False))
            .replace("__TAKES__", json.dumps(takes, ensure_ascii=False)))
    out = root / "preview.html"
    out.write_text(page, encoding="utf-8")
    print(f"preview: {out}")
    return out


# ---------------------------------------------------------------------------------------------- promote

def promote(args) -> None:
    need_ffmpeg()
    chosen_path = Path(args.chosen).resolve() if args.chosen else CHOSEN_FILE
    if not chosen_path.exists():
        sys.exit(f"{chosen_path} not found: pick takes on the preview page and save its chosen.json there")
    chosen = json.loads(chosen_path.read_text(encoding="utf-8"))
    lines = load_lines()["lines"]
    picks = chosen.get("picks", {})
    missing = [f"{lang}/{ln['id']}" for lang in LANGS for ln in lines if not picks.get(lang, {}).get(ln["id"])]
    if missing and not args.partial:
        sys.exit(f"no pick for {len(missing)} line(s): {', '.join(missing)}\n(use --partial to promote anyway)")
    clips: dict[str, dict] = {lang: {} for lang in LANGS}
    engines_used = set()
    total = 0
    for lang in LANGS:
        dest_dir = PUBLIC_VOICE / lang
        dest_dir.mkdir(parents=True, exist_ok=True)
        for ln in lines:
            src_rel = picks.get(lang, {}).get(ln["id"])
            if not src_rel:
                continue
            src = (HERE / src_rel).resolve()
            if not src.exists():
                sys.exit(f"picked file missing: {src_rel}")
            gen_file = src.with_name(src.name.replace(f".{CLIP_EXT}", ".gen.json"))
            gen = json.loads(gen_file.read_text(encoding="utf-8")) if gen_file.exists() else {}
            engine = gen.get("engine") or next((e for e in ENGINES if f"/{e}" in "/" + src_rel), "unknown")
            engines_used.add(engine)
            dest = dest_dir / f"{ln['id']}.{CLIP_EXT}"
            shutil.copyfile(src, dest)
            size = dest.stat().st_size
            total += size
            clips[lang][ln["id"]] = {"file": f"{lang}/{ln['id']}.{CLIP_EXT}", "text": ln[lang],
                                     "durationMs": round(probe_duration(dest) * 1000), "bytes": size,
                                     "engine": engine}
        keep = {f"{lid}.{CLIP_EXT}" for lid in clips[lang]}
        for old in dest_dir.glob(f"*.{CLIP_EXT}"):
            if old.name not in keep:
                old.unlink()
    manifest = {
        "_comment": "Generated by tools/voicegen/voicegen.py promote (T14). Do not edit by hand. Clips are CC0.",
        "version": 1,
        "format": CLIP_EXT, "mime": "audio/mp4", "codec": "aac", "channels": 1, "sampleRate": OUT_RATE,
        "loudnessLufs": TARGET_LUFS,
        "languages": list(LANGS),
        "lines": [ln["id"] for ln in lines],
        "clips": clips,
        "credits": [{"engine": ENGINES[e]["name"], "model": ENGINES[e]["model"], "licence": ENGINES[e]["licence"],
                     "url": ENGINES[e]["url"]} for e in sorted(engines_used) if e in ENGINES],
    }
    (PUBLIC_VOICE / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                                                encoding="utf-8")
    n = sum(len(c) for c in clips.values())
    print(f"promoted {n} clips to {rel(PUBLIC_VOICE, REPO)}/ ({total / 1000:.0f} kB of {BUDGET_BYTES / 1000:.0f} kB)")
    if missing:
        print(f"WARNING: {len(missing)} line(s) have no clip: {', '.join(missing)}")
    if total > BUDGET_BYTES:
        print(f"WARNING: over the 1.5 MB budget (T14); lower OUT_BITRATE in voicegen.py and rerun process/promote")


# ---------------------------------------------------------------------------------------------- CLI

def main() -> None:
    sys.stdout.reconfigure(line_buffering=True)  # keep our lines in order with the engine worker's output
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def gen_opts(p):
        p.add_argument("--takes", type=int, default=None, help="takes per line (takes 01..N; existing ones are kept)")
        p.add_argument("--device", default="auto", help="auto (mps on a Mac, cuda, else cpu), mps, cuda or cpu")
        p.add_argument("--seed", type=int, default=1000, help="take N uses seed SEED+N")
        p.add_argument("--param", action="append", metavar="KEY=VALUE", help="engine setting, see engines/*.py")
        p.add_argument("--voice-ref", action="append", metavar="LANG=PATH",
                       help="a take to reuse as the farmer's voice (default: the ★ in chosen.json)")
        p.add_argument("--no-voice-ref", action="store_true", help="ignore the ★ voice in chosen.json")
        p.add_argument("--tag", help="output folder name (default: engine, or engine-voice with a voice reference)")
        p.add_argument("--force", action="store_true", help="regenerate takes that already exist")

    p = sub.add_parser("sample", help="listening test (§10): a few lines with both engines into sample/")
    p.add_argument("--engines", default="voxcpm,chatterbox")
    p.add_argument("--root", default="sample")
    gen_opts(p)

    p = sub.add_parser("generate", help="generate takes for every line (or --lines) into out/")
    p.add_argument("--engine", choices=list(ENGINES), default="voxcpm")
    p.add_argument("--lines", help="comma-separated line ids (default: all)")
    p.add_argument("--lang", default="pl,en")
    p.add_argument("--root", default="out")
    gen_opts(p)

    p = sub.add_parser("process", help="re-run trimming, loudness and encoding on existing raw takes")
    p.add_argument("--root", default="out")
    p.add_argument("--force", action="store_true")

    p = sub.add_parser("preview", help="rebuild the preview page")
    p.add_argument("--root", default="out")

    p = sub.add_parser("promote", help="copy the picked takes into public/assets/voice and write the manifest")
    p.add_argument("--chosen", help="path to chosen.json (default: tools/voicegen/chosen.json)")
    p.add_argument("--partial", action="store_true", help="allow lines without a pick")

    args = ap.parse_args()
    if args.cmd == "promote":
        return promote(args)
    root = (HERE / args.root).resolve()
    root.mkdir(parents=True, exist_ok=True)
    if args.cmd == "preview":
        write_preview(root)
    elif args.cmd == "process":
        process_root(root, args.force)
        write_preview(root)
    elif args.cmd == "generate":
        ids = [s.strip() for s in args.lines.split(",")] if args.lines else None
        langs = [s.strip() for s in args.lang.split(",")]
        sys.exit(generate(args.engine, ids, langs, args.takes or 4, root, args))
    elif args.cmd == "sample":
        sample_ids = load_lines()["sample"]
        langs = [lang for lang in LANGS if sample_ids.get(lang)]
        rc = 0
        for engine in [e.strip() for e in args.engines.split(",") if e.strip()]:
            if engine not in ENGINES:
                sys.exit(f"unknown engine {engine}")
            rc |= generate(engine, sample_ids, langs, args.takes or 3, root, args)
        sys.exit(rc)


if __name__ == "__main__":
    main()
