"""Shared worker plumbing for the speech engines (T14, PRD §7 voice clips).

Each engine script runs in its own uv environment (their pinned dependencies clash), loads its model once and
works through a job file written by voicegen.py:

    {"device": "auto", "params": {...}, "items": [
        {"lang": "pl", "id": "num-3", "text": "Trzy.", "description": "...", "reference": null,
         "seed": 1001, "out": "/abs/path/01.raw.wav"}, ...]}

For every item it writes the raw waveform to `out` and a sidecar `<out minus .raw.wav>.gen.json` with timings.
Items whose `out` already exists are skipped, so an interrupted run can be resumed.
"""

from __future__ import annotations

import json
import random
import sys
import time
from pathlib import Path
from typing import Callable

import numpy as np
import soundfile as sf


def pick_device(requested: str) -> str:
    import torch

    if requested and requested != "auto":
        return requested
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def seed_everything(seed: int) -> None:
    import torch

    random.seed(seed)
    np.random.seed(seed % (2**32))
    torch.manual_seed(seed)


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def run(engine: str, model_name: str, load: Callable[[str, dict], object],
        synth: Callable[[object, dict, dict], tuple[np.ndarray, int, str]]) -> None:
    """load(device, params) -> model; synth(model, item, params) -> (mono float waveform, sample rate, prompt)."""
    job = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    params = job.get("params", {})
    todo = [it for it in job["items"] if not Path(it["out"]).exists()]
    if not todo:
        log(f"{engine}: nothing to do")
        return
    device = pick_device(job.get("device", "auto"))
    log(f"{engine}: loading {model_name} on {device}")
    t0 = time.perf_counter()
    model = load(device, params)
    load_s = time.perf_counter() - t0
    log(f"{engine}: model loaded in {load_s:.1f} s; {len(todo)} takes to generate")

    failures = 0
    for n, item in enumerate(todo, 1):
        out = Path(item["out"])
        out.parent.mkdir(parents=True, exist_ok=True)
        seed_everything(int(item["seed"]))
        t1 = time.perf_counter()
        try:
            wav, sr, prompt = synth(model, item, params)
        except Exception as e:  # keep going: one bad line shouldn't lose the rest of the run
            failures += 1
            log(f"{engine}: FAILED {item['lang']}/{item['id']} seed {item['seed']}: {e!r}")
            continue
        gen_s = time.perf_counter() - t1
        wav = np.asarray(wav, dtype=np.float32).reshape(-1)
        tmp = out.with_name(out.name + ".part.wav")
        sf.write(tmp, wav, sr, subtype="FLOAT")
        tmp.replace(out)
        audio_s = len(wav) / sr
        meta = {
            "engine": engine, "model": model_name, "device": device, "lang": item["lang"], "id": item["id"],
            "text": item["text"], "prompt": prompt, "seed": item["seed"], "reference": item.get("reference"),
            "params": params, "sample_rate": sr, "raw_seconds": round(audio_s, 3),
            "gen_seconds": round(gen_s, 2), "rtf": round(gen_s / audio_s, 2) if audio_s else None,
            "model_load_seconds": round(load_s, 1),
        }
        out.with_name(out.name.replace(".raw.wav", ".gen.json")).write_text(
            json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        log(f"{engine}: [{n}/{len(todo)}] {item['lang']}/{item['id']} seed {item['seed']}: "
            f"{audio_s:.2f} s audio in {gen_s:.1f} s (RTF {meta['rtf']})")
    if failures:
        log(f"{engine}: {failures} take(s) failed")
        sys.exit(2)
