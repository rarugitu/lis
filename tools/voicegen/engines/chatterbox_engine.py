# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = [
#   "chatterbox-tts==0.1.7",
#   "setuptools<81",  # its watermarker (resemble-perth) still imports pkg_resources
#   "soundfile>=0.12",
#   "numpy",
# ]
# ///
"""Chatterbox Multilingual worker (D14, fallback).

Run by voicegen.py as `uv run --script engines/chatterbox_engine.py <job.json>`; see engines/common.py.

Chatterbox can't design a voice from a description: without a reference it speaks in its built-in default voice
(the model's `conds.pt`). If an item has a `reference`, it is a take the owner picked from this tool's own output
(for example a VoxCPM2 designed voice), never a recording of a real person. Appendix A: a reference in another
language carries its accent into Polish. Every clip carries Chatterbox's inaudible watermark.

Params (voicegen.py --param key=value): exaggeration (default 0.5), cfg_weight (default 0.4; lower is slower and
calmer), temperature (default 0.8).
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402

MODEL = "ResembleAI/chatterbox (multilingual, t3_mtl23ls_v2)"


def load(device: str, params: dict):
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    return ChatterboxMultilingualTTS.from_pretrained(device=device)


def synth(model, item: dict, params: dict):
    wav = model.generate(
        item["text"],
        language_id=item["lang"],
        audio_prompt_path=item.get("reference") or None,
        exaggeration=float(params.get("exaggeration", 0.5)),
        cfg_weight=float(params.get("cfg_weight", 0.4)),
        temperature=float(params.get("temperature", 0.8)),
    )
    return wav.squeeze(0).numpy(), int(model.sr), item["text"]


if __name__ == "__main__":
    common.run("chatterbox", MODEL, load, synth)
