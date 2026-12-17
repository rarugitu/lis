# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = [
#   "voxcpm==2.0.3",
#   "torch>=2.6,<2.9",  # VoxCPM2 2.0.3 uses torch.jit.script, which newer PyTorch removed
#   "torchaudio>=2.6,<2.9",
#   "soundfile>=0.12",
#   "numpy",
# ]
# ///
"""VoxCPM2 worker (D14, first choice): voice designed from a text description, no reference recording.

Run by voicegen.py as `uv run --script engines/voxcpm_engine.py <job.json>`; see engines/common.py for the job format.

Voice design: the description goes in parentheses before the text, "(A warm, friendly farmer ...)Trzy kury!".
If an item has a `reference`, it is one of VoxCPM2's own designed takes picked by the owner, passed as
`reference_wav_path` so every line keeps the same farmer voice. It is never a recording of a real person.

Params (voicegen.py --param key=value): cfg (guidance, default 2.0), steps (diffusion steps, default 10).
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402

MODEL = "openbmb/VoxCPM2"


def load(device: str, params: dict):
    from voxcpm import VoxCPM

    # torch.compile only applies on CUDA; the denoiser is only for reference audio from microphones.
    return VoxCPM.from_pretrained(MODEL, load_denoiser=False, optimize=device.startswith("cuda"), device=device)


def synth(model, item: dict, params: dict):
    desc = (item.get("description") or "").strip()
    prompt = f"({desc}){item['text']}" if desc else item["text"]
    kwargs = dict(
        text=prompt,
        cfg_value=float(params.get("cfg", 2.0)),
        inference_timesteps=int(params.get("steps", 10)),
    )
    if item.get("reference"):
        kwargs["reference_wav_path"] = item["reference"]
    wav = model.generate(**kwargs)
    return wav, int(model.tts_model.sample_rate), prompt


if __name__ == "__main__":
    common.run("voxcpm", MODEL, load, synth)
